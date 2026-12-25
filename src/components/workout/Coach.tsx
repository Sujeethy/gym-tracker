import { useState, useMemo } from 'react';
import { db } from '../../lib/db';
import { Sheet } from './Tools';
import { equipmentKey, gear, mapping, taper, type Profile } from '../../lib/athlete';
import { prescription } from '../../lib/coach';
import type { ActiveWorkoutSession as Draft, WorkoutSet } from '../../types/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import { plates } from '../../lib/training';
import { updateProfile } from '../../hooks/useAthlete';
import { appConfirm } from '../common/DialogHost';

export async function resizeImage(file: File) {
	const img = await createImageBitmap(file);
	const ratio = Math.min(1, 1080 / Math.max(img.width, img.height));
	const canvas = document.createElement('canvas');
	canvas.width = img.width * ratio;
	canvas.height = img.height * ratio;
	canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
	img.close();
	return canvas.toDataURL('image/jpeg', 0.84);
}
export function Machine({ p, name, uid }: { p: Profile; name: string; uid: string }) {
	const key = 'machine:' + uid + ':' + equipmentKey(p, name);
	const photo = useLiveQuery(() => db.appMeta.get(key), [key]);
	const [error, set] = useState('');
	const info = gear(p, name);
	return (
		<details className="lab private">
			<summary>Machine setup & technique</summary>
			{photo?.key === key && (
				<>
					<img className="shot" src={photo.value} alt="Equipment setup" />
					<button
						type="button"
						className="link"
						onClick={async () => {
							if (
								await appConfirm({
									title: 'Remove equipment photo?',
									description: 'This saved setup photo will be removed from this device.',
									confirmLabel: 'Remove',
								})
							)
								void db.appMeta.delete(key);
						}}
					>
						Remove photo
					</button>
				</>
			)}
			<label>
				Equipment photo · saved immediately on this device
				<input
					type="file"
					accept="image/jpeg,image/webp,image/png"
					onChange={async (e) => {
						const file = e.target.files?.[0];
						if (file)
							try {
								await db.appMeta.put({ key, value: await resizeImage(file) });
								set('');
							} catch {
								set('Could not store photo');
							}
					}}
				/>
			</label>
			{error}
			<svg viewBox="0 0 280 94" className="setup">
				<path
					stroke="currentColor"
					strokeWidth="5"
					fill="none"
					d="M25 80H132M51 81V64H90V80M45 61L33 19M104 80V9H132V80M57 20H91V32"
				/>
				{[0, 1, 2, 3, 4].map((i) => (
					<rect key={i} x="111" y={36 + i * 8} width="15" height="5" fill="var(--accent)" />
				))}
				{['Grip', 'Pin', 'Seat'].map((s, i) => (
					<g key={s}>
						<path
							d={'M' + [75, 120, 65][i] + ' ' + (20 + 23 * i) + 'H173'}
							stroke="var(--accent)"
							strokeDasharray="2 3"
						/>
						<text x="180" y={24 + 23 * i} fill="white" fontSize="11">
							{s} · {String([info.grip, info.pin, info.seat][i] || '–').slice(0, 10)}
						</text>
					</g>
				))}
			</svg>
			{(['seat', 'pin', 'grip'] as const).map((k) => (
				<label key={k}>
					{k}
					<input name={k} defaultValue={info[k]} />
				</label>
			))}
			<label>
				Available kg · comma separated
				<input
					name="stack"
					placeholder="5, 7.5, 10, 12.5"
					pattern="[0-9., ]*"
					defaultValue={info.stack}
				/>
			</label>
			<label>
				Technique reference
				<input
					name="url"
					type="url"
					pattern="https://.*"
					placeholder="https://"
					defaultValue={info.url}
				/>
			</label>
			{info.url?.startsWith('https://') && (
				<a href={info.url} target="_blank" rel="noreferrer">
					Open reference ↗
				</a>
			)}
		</details>
	);
}
function PlateChange({ from, to }: { from: number; to: number }) {
	const [bar, set] = useState(20);
	function split(w: number) {
		const result = new Map<string, number>();
		for (const entry of (plates(w, bar) || '').split('  +  ')) {
			const [n, kg] = entry.split(' × ');
			if (kg) result.set(kg, +n);
		}
		return result;
	}
	const a = split(from),
		b = split(to);
	const diff = [...new Set([...a.keys(), ...b.keys()])].flatMap((k) => {
		const n = (b.get(k) || 0) - (a.get(k) || 0);
		return n ? [(n > 0 ? 'Add ' : 'Remove ') + Math.abs(n) + ' × ' + k + ' kg'] : [];
	});
	return (
		<details>
			<summary>
				Barbell changes · {from} → {to} kg
			</summary>
			<label>
				Bar (kg)
				<input type="number" value={bar} onChange={(e) => set(+e.target.value)} />
			</label>
			<p>
				{plates(from, bar) && plates(to, bar)
					? 'Per side · ' + (diff.join(' · ') || 'no change')
					: 'Enter total loads compatible with a 1.25 kg plate minimum.'}
			</p>
		</details>
	);
}
export function Coach({
	session: s,
	p,
	history,
	step,
	light,
	today,
	current,
	undo,
	focus,
	swap,
	coachingOptions,
}: {
	session: Draft;
	p: Profile;
	history: WorkoutSet[];
	step: number;
	light: boolean;
	today: Date;
	current?: string;
	undo: (s: { before: Draft; after: Draft } | null) => void;
	focus: (v: string | null) => void;
	swap: (id: string, name: string, reason: 'busy', perm: boolean) => Promise<void>;
	coachingOptions?: { targetRir?: number; isDeload?: boolean; readinessScore?: number };
}) {
	const [panel, open] = useState(''),
		[mins, time] = useState(15),
		[error, say] = useState('');
	const lifts = s.exercises,
		ex = lifts.find((v) => v.id === current),
		next = ex?.sets.find((v) => !v.completed),
		last = ex?.sets.filter((v) => v.completed).at(-1);
	const plans = useMemo(
		() => lifts.map((e) => prescription(e, history, p, step, light, today, coachingOptions)),
		[lifts, history, p, step, light, today.getTime(), coachingOptions?.targetRir, coachingOptions?.isDeload, coachingOptions?.readinessScore]
	);
	const upcoming = plans[lifts.findIndex((e) => e.id === current)]?.find(
		(r) => r.index === ex?.sets.indexOf(next!)
	);
	async function apply(change: (d: Draft) => void, record = true) {
		try {
			const after = await db.transaction('rw', db.activeSession, async () => {
				const d = await db.activeSession.get('current');
				if (!d || JSON.stringify(d) !== JSON.stringify(s)) throw Error();
				change(d);
				await db.activeSession.put(d);
				return d;
			});
			undo(record ? { before: s, after } : null);
			say('');
			open('');
			return true;
		} catch {
			say('Workout changed or storage unavailable. Review and retry.');
			return false;
		}
	}
	function accept(replica: boolean) {
		void apply((d) => {
			d.exercises.forEach((lift, i) => {
				plans[i].forEach((r) => {
					const set = lift.sets[r.index];
					if (set.completed || !r.last || (!replica && !r.apply)) return;
					set.weightKg = replica ? r.last.weight_kg : r.weight;
					set.reps = replica ? r.last.reps : r.reps;
				});
			});
		});
	}
	const priority = (name: string) => {
		const info = gear(p, name);
		return info.pinned ? 2 : taper.includes(mapping(name, info.primary)[0]) ? 1 : 0;
	};
	let budget = mins * 60;
	const keep = new Set<string>();
	for (const e of [...lifts].sort((a, b) => priority(b.exerciseName) - priority(a.exerciseName)))
		for (const set of e.sets) {
			if (set.completed) keep.add(set.id);
			else if (budget >= e.targetRestSec + 35) {
				budget -= e.targetRestSec + 35;
				keep.add(set.id);
			}
		}
	const short = lifts
		.map((e) => ({ ...e, sets: e.sets.filter((v) => keep.has(v.id)) }))
		.filter((e) => e.sets.length || e.warmups?.some((w) => w.completed));
	const alternatives =
		ex?.backups
			.filter((n) => gear(p, n).available)
			.sort(
				(a, b) =>
					Number(mapping(b)[0] === mapping(ex.exerciseName)[0]) -
					Number(mapping(a)[0] === mapping(ex.exerciseName)[0])
			) ?? [];
	return (
		<div className="lab">
			<div className="line">
				<button className="link" onClick={() => open('Session plan')}>
					Session plan ↗
				</button>
				<button className="link" onClick={() => open('Gym tools')}>
					Gym tools
				</button>
				<button className="link" onClick={() => open('Touch lock')}>
					Lock
				</button>
			</div>
			{upcoming && (
				<p>
					Plan · {upcoming.apply ? upcoming.weight + ' kg × ' + upcoming.reps + ' · ' : ''}
					{upcoming.why}
				</p>
			)}
			{error && <p>{error}</p>}
			{(panel || s.pausedAt) && (
				<Sheet
					locked={Boolean(s.pausedAt) || panel === 'Touch lock'}
					title={s.pausedAt ? 'Workout paused' : panel}
					close={() => open('')}
				>
					<div className="lab">
						{error}
						{s.pausedAt ? (
							<>
								<p>Time away is excluded from training duration. Rest timer cleared.</p>
								<button
									className="cta"
									onClick={() =>
										void apply((d) => {
											d.pausedMs = (d.pausedMs || 0) + Math.max(0, Date.now() - d.pausedAt!);
											delete d.pausedAt;
										}, false)
									}
								>
									Resume training
								</button>
							</>
						) : panel === 'Touch lock' ? (
							<button className="cta" onClick={() => open('')}>
								Unlock workout
							</button>
						) : panel === 'Session plan' ? (
							<>
								<p>
									Working sets by equipment, side and set type. Fewer than three comparable sessions
									is early evidence. Effort and readiness can pause increases. Review every change.
								</p>
								{lifts.map((lift, i) => (
									<details key={lift.id} open={lift.id === current}>
										<summary>{lift.exerciseName}</summary>
										<div className="space-y-1.5 pt-2">
											{plans[i].map((r) => (
												<div
													key={r.index}
													className="rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
												>
													<div className="min-w-0">
														<b className="text-zinc-100 block">
															Set {r.index + 1}{' '}
															{r.last && (
																<span className="font-normal text-zinc-400">
																	(last {r.last.weight_kg}×{r.last.reps})
																</span>
															)}
														</b>
														<span className="text-[11px] text-zinc-500">
															{r.why} · {r.count} sessions
														</span>
													</div>
													<span className="font-bold text-emerald-300 shrink-0">
														{lift.sets[r.index].completed
															? 'Logged'
															: r.apply
																? `${r.weight}×${r.reps}`
																: 'Keep'}
													</span>
												</div>
											))}
										</div>
									</details>
								))}
								<p>
									Accept updates eligible unfinished sets. Repeat copies matching sets from your
									previous session, including on lighter days. Both replace pending inputs only.
								</p>
								<button className="cta" onClick={() => accept(false)}>
									Accept targets
								</button>{' '}
								<button className="secondary" onClick={() => accept(true)}>
									Repeat last sets
								</button>
								<button className="link" onClick={() => open('')}>
									Customize in workout
								</button>
							</>
						) : (
							<>
								<button
									className="secondary"
									onClick={() =>
										void apply((d) => {
											d.pausedAt = Date.now();
											d.restTimer.startedAt = null;
										}, false)
									}
								>
									Pause workout
								</button>
								<button
									className="secondary"
									onClick={() => void updateProfile(s.userId, (v) => ({ ...v, silent: !v.silent }))}
								>
									{p.silent ? 'Leave silent mode' : 'Silent gym mode'}
								</button>
								{ex && (
									<>
										<h3>{ex.exerciseName}</h3>
										<button
											className="secondary"
											disabled={!lifts.some((v) => v !== ex && v.sets.some((w) => !w.completed))}
											onClick={async () => {
												if (
													await apply((d) => {
														d.exercises = [...lifts.filter((e) => e !== ex), ex];
													})
												)
													focus(
														lifts.find((v) => v !== ex && v.sets.some((w) => !w.completed))?.id ??
															null
													);
											}}
										>
											Machine busy · move to end
										</button>
										{alternatives.map((n) => (
											<button
												key={n}
												className="ledger"
												onClick={async () => {
													await swap(ex.id, n, 'busy', false);
													open('');
												}}
											>
												Swap today · {n}
											</button>
										))}
										{next && (
											<PlateChange
												from={last?.weightKg ?? next.lastWeightKg ?? next.weightKg}
												to={next.weightKg}
											/>
										)}
									</>
								)}
								<details>
									<summary>Shorten remaining work</summary>
									<label>
										Minutes left
										<input
											type="number"
											min="1"
											value={mins}
											onChange={(e) => time(+e.target.value)}
										/>
									</label>
									<p>
										Pinned first, then V-taper lifts. Assumes 35 seconds plus rest per set.
										Completed work stays. Pairing resets for this workout.
									</p>
									{short.map((e) => (
										<p key={e.id}>
											{e.exerciseName} · {e.sets.filter((v) => !v.completed).length} remaining
										</p>
									))}
									<button
										className="secondary"
										disabled={!short.some((e) => e.sets.some((v) => !v.completed))}
										onClick={async () => {
											if (
												await apply((d) => {
													d.exercises = short;
													d.pairs = {};
													d.shortened = true;
												})
											)
												focus(null);
										}}
									>
										Use short plan
									</button>
								</details>
								<details className="private">
									<summary>Technique library</summary>
									{Object.entries(p.setups ?? {})
										.filter(([, v]) => v.cue || v.url)
										.map(([k, v]) => (
											<p key={k}>
												{k} · {v.cue}{' '}
												{v.url?.startsWith('https://') && (
													<a href={v.url} target="_blank" rel="noreferrer">
														Reference ↗
													</a>
												)}
											</p>
										))}
									<p>Save cues and links via Equipment.</p>
								</details>
							</>
						)}
					</div>
				</Sheet>
			)}
		</div>
	);
}
