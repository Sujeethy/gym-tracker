import { useMemo, useState } from 'react';
import { Photos, Shape } from './Studio';

import { type AthleteData, updateProfile } from '../../hooks/useAthlete';
import { dayKey } from '../../lib/training';
import { monday } from '../../lib/athlete';
import { computeMesocycleState, computeReadiness } from '../../lib/coachingEngine';
import { appConfirm } from '../common/DialogHost';
import { Share } from './Rewards';

const fields = ['Shoulders', 'Chest', 'Waist', 'Arm', 'Thigh', 'Calf'];
export function ProfileView({ data }: { data: AthleteData }) {
	const { p, uid, today, stats: s, checks, sessions, sets } = data;
	const readiness = useMemo(
		() => computeReadiness(sessions, sets, checks, p, today),
		[sessions, sets, checks, p, today]
	);
	const mesocycle = useMemo(
		() => computeMesocycleState(p, today, readiness),
		[p, today, readiness]
	);
	const now = dayKey(today);
	const [date, change] = useState(now);
	const [saved, message] = useState('');
	const journal = p.diary?.[date];
	const months = [...new Set([now.slice(0, 7), ...s.events.map((e) => e.day.slice(0, 7))])]
		.sort()
		.reverse();
	const [month, select] = useState(months[0]);
	const logs = s.events.filter((e) => e.day.startsWith(month));
	const counts = new Map<string, number>();
	for (const e of logs)
		for (const set of e.work)
			counts.set(set.exercise_name, (counts.get(set.exercise_name) ?? 0) + 1);
	const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
	const lines = [
		logs.length + ' workouts · ' + logs.reduce((n, e) => n + e.wins.length, 0) + ' records',
		Math.round(
			logs.reduce((n, e) => n + e.work.reduce((v, w) => v + w.reps * w.weight_kg, 0), 0)
		).toLocaleString() + ' kg lifted',
		top ? 'Most sets · ' + top[0] : 'No sets',
		...logs
			.flatMap((e) => e.wins)
			.slice(-3)
			.map((w) => w.set.exercise_name + ' · ' + w.detail),
	];
	const measures = Object.entries(p.measurements ?? {}).sort(([a], [b]) => b.localeCompare(a));
	return (
		<>
			<section className="surface">
				<h2>Profile & rewards</h2>
				<form
					onSubmit={async (e) => {
						e.preventDefault();
						const f = new FormData(e.currentTarget);
						await updateProfile(uid, (v) => ({
							...v,
							name: String(f.get('name')),
							height: Number(f.get('height')),
							gym: String(f.get('gym')).trim() || 'Home gym',
							theme: String(f.get('theme')),
							effect: String(f.get('effect')),
							vibrate: f.has('vibrate'),
							sound: f.has('sound'),
							privacy: f.has('privacy'),
							quiet: f.has('quiet'),
							simple: f.has('simple'),
							minimal: f.has('minimal'),
							silent: f.has('silent'),
							battery: f.has('battery'),
							reminders: f.has('reminders'),
							widgets: f.getAll('widgets').map(String),
						}));
						message('Preferences saved');
					}}
				>
					<div className="duo">
						<label>
							Display name
							<input name="name" defaultValue={p.name} placeholder="Athlete" />
						</label>
						<label>
							Height (cm)
							<input type="number" min="50" max="280" name="height" defaultValue={p.height || ''} />
						</label>
					</div>
					<label>
						Current gym · separates equipment records
						<input name="gym" list="gyms" defaultValue={p.gym || 'Home gym'} />
					</label>
					<datalist id="gyms">
						{[
							...new Set([
								'Home gym',
								...Object.keys(p.setups ?? {}).map((k) => {
									try {
										return JSON.parse(k)[0];
									} catch {
										return '';
									}
								}),
							]),
						].map((g) => (
							<option key={g}>{g}</option>
						))}
					</datalist>
					<div className="duo">
						<label>
							Theme
							<select name="theme" defaultValue={p.theme}>
								{[
									'Moonstone',
									'Glacier',
									'Ember',
									'Royal gold',
									'Obsidian',
									'Royal Ascension',
									'Olympus',
									'Crimson',
									'Stealth',
								].map((n, i) => (
									<option key={n} value={n} disabled={s.level < [1, 1, 5, 10, 1, 1, 1, 1, 1][i]}>
										{n} · Lv {[1, 1, 5, 10, 1, 1, 1, 1, 1][i]}
									</option>
								))}
							</select>
						</label>
						<label>
							Celebration
							<select name="effect" defaultValue={p.effect}>
								<option>Confetti</option>
								<option>Stars</option>
								<option>Minimal</option>
							</select>
						</label>
					</div>
					{(
						[
							['minimal', 'Smallest progression · raise only the first set'],
							['silent', 'Silent gym · mute all chimes'],
							['battery', 'Reduce motion and conserve battery'],
							['reminders', 'Remind me to back up new records'],
							['vibrate', 'Haptics where supported'],
							['sound', 'Record sound'],
							['quiet', 'Quiet awards · no effects'],
							['simple', 'Large controls and reduced distractions'],
							['privacy', 'Hide body data, notes and photos on screen'],
						] as const
					).map(([key, label]) => (
						<label className="checkline" key={key}>
							<input type="checkbox" name={key} defaultChecked={p[key]} />
							{label}
						</label>
					))}
					<details className="lab">
						<summary>Home widgets</summary>
						{['Rank', 'Briefing', 'Last win', 'Week'].map((k) => (
							<label key={k} className="checkline">
								<input
									name="widgets"
									type="checkbox"
									value={k}
									defaultChecked={(p.widgets || ['Rank', 'Briefing']).includes(k)}
								/>
								{k}
							</label>
						))}
					</details>
					<button className="cta">Save preferences</button>
				</form>
				<p role="status">{saved}</p>
			</section>
			{!p.privacy && (
				<>
					<section className="surface">
						<h2>Shape & readiness</h2>
						<p>
							{p.height ? p.height + ' cm · ' : ''}
							{checks.at(-1)?.kg ? checks.at(-1)!.kg + ' kg · ' : ''}Use circumference trends for
							proportions. Height and weight alone cannot set a safe or ideal lifting load.
						</p>
						<label>
							Entry date
							<input
								type="date"
								value={date}
								max={now}
								onChange={(e) => {
									change(e.target.value);
									message('');
								}}
							/>
						</label>
						<form
							key={date}
							onSubmit={async (e) => {
								e.preventDefault();
								if (!date) return;
								const f = new FormData(e.currentTarget);
								const entry = Object.fromEntries(
									fields.filter((k) => f.get(k)).map((k) => [k, Number(f.get(k))])
								);
								const log = {
									energy: Number(f.get('Energy')),
									soreness: Number(f.get('Soreness')),
									motivation: Number(f.get('Motivation')),
									note: String(f.get('note')),
								};
								await updateProfile(uid, (v) => ({
									...v,
									measurements: { ...v.measurements, [date]: entry },
									diary: { ...v.diary, [date]: log },
								}));
								message('Entry saved · ' + date);
							}}
						>
							<div className="duo">
								{fields.map((field) => (
									<label key={field}>
										{field} (cm)
										<input
											type="number"
											step=".1"
											min="1"
											max="350"
											name={field}
											defaultValue={
												p.measurements?.[date]?.[field] ??
												(field === 'Waist'
													? (checks.find((c) => c.day === date)?.waist_cm ?? '')
													: '')
											}
										/>
									</label>
								))}
							</div>
							<div className="trio">
								{['Energy', 'Soreness', 'Motivation'].map((k, i) => (
									<label key={k}>
										{k}
										<select
											name={k}
											defaultValue={[journal?.energy, journal?.soreness, journal?.motivation][i]}
										>
											<option value="0">—</option>
											{[1, 2, 3, 4, 5].map((n) => (
												<option key={n}>{n}</option>
											))}
										</select>
									</label>
								))}
							</div>
							<label>
								Journal · 1 low to 5 high
								<textarea name="note" defaultValue={journal?.note} />
							</label>
							<button className="cta">Save entry</button>
							<p role="status">{saved}</p>
						</form>
						{measures.map(([d, m]) => (
							<details key={d} open={d === measures[0][0]}>
								<summary>
									{d}{' '}
									{m.Shoulders && m.Waist
										? '· Shoulder / waist ' + (m.Shoulders / m.Waist).toFixed(2)
										: ''}{' '}
									{m.Chest && m.Waist ? '· Chest / waist ' + (m.Chest / m.Waist).toFixed(2) : ''}
								</summary>
								<div className="flex flex-wrap gap-1.5 pt-2">
									{Object.entries(m).map(([k, v]) => (
										<span
											key={k}
											className="px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-200 tabular-nums"
										>
											<span className="text-zinc-500">{k}:</span> <b>{v} cm</b>
										</span>
									))}
								</div>
								{(p.diary?.[d]?.note || s.events.some((e) => e.day === d)) && (
									<div className="pt-1.5 text-xs text-zinc-400 space-y-0.5">
										{p.diary?.[d]?.note && <p>{p.diary[d].note}</p>}
										{s.events.some((e) => e.day === d) && (
											<p className="text-[11px] text-zinc-500">
												{s.events
													.filter((e) => e.day === d)
													.map((e) => e.session.split_name)
													.join(', ')}
											</p>
										)}
									</div>
								)}
							</details>
						))}
					</section>
					<Shape data={data} />
					<Photos data={data} />
				</>
			)}
			<section className="surface space-y-3">
				<div className="line">
					<h2>Mesocycle &amp; Auto-Deload Planner</h2>
					<span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-zinc-950 border border-zinc-800 text-zinc-200">
						{mesocycle.label}
					</span>
				</div>
				{p.block && (
					<div className="inset space-y-2">
						<div className="line">
							<b>
								{p.block.lift} · {(p.block.type ?? 'hypertrophy').toUpperCase()}
							</b>
							<span className="text-xs text-zinc-400">
								{p.block.weeks} wks from {p.block.start}
							</span>
						</div>
						{p.block.notes && <p>{p.block.notes}</p>}
						{(() => {
							const totalW = p.block!.weeks;
							const dWeek = p.block!.deloadWeek ?? totalW;
							const rampW = Math.max(1, dWeek - 1);
							return (
								<div className="flex flex-wrap gap-1.5 pt-1">
									{Array.from({ length: totalW }, (_, idx) => {
										const wk = idx + 1;
										const isDeloadWk = Boolean(p.block!.light && wk >= dWeek);
										const rir = isDeloadWk
											? 3.5
											: wk === 1
												? 3
												: wk === rampW
													? 0.5
													: wk >= rampW - 1
														? 1
														: 2;
										const isCurrent = wk === mesocycle.week;
										return (
											<div
												key={wk}
												className={`px-2 py-1 rounded-lg border text-[10px] font-bold tabular-nums ${
													isCurrent
														? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
														: isDeloadWk
															? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
															: 'bg-zinc-950 border-zinc-800 text-zinc-400'
												}`}
											>
												W{wk}: {isDeloadWk ? 'Deload 3.5' : `${rir}`} RIR
											</div>
										);
									})}
								</div>
							);
						})()}
						{(() => {
							const count = s.events.filter(
								(e) =>
									e.day >= p.block!.start &&
									e.day < dayKey(new Date(p.block!.start + 'T12:00'), 7 * p.block!.weeks)
							).length;
							return (
								<>
									<progress max={p.block.goal} value={count} />
									<p>
										{count} / {p.block.goal} workouts{' '}
										{count >= p.block.goal ? '★ Season champion' : ''}{' '}
										{p.block.light ? `· Deload week ${p.block.deloadWeek ?? p.block.weeks}` : ''}
									</p>
								</>
							);
						})()}
					</div>
				)}
				<details>
					<summary>Plan or edit mesocycle</summary>
					<form
						onSubmit={async (e) => {
							e.preventDefault();
							const f = new FormData(e.currentTarget);
							if (
								p.block &&
								!(await appConfirm({
									title: 'Replace active mesocycle?',
									description:
										'Replacing the current training block recalculates its weekly RIR ramp and season bonus. Continue?',
									confirmLabel: 'Replace Block',
									destructive: false,
								}))
							)
								return;
							const weeks = Number(f.get('weeks'));
							const rawDeload = Number(f.get('deloadWeek')) || weeks;
							await updateProfile(uid, (v) => ({
								...v,
								block: {
									start: String(f.get('start')),
									weeks,
									lift: String(f.get('lift')),
									goal: Number(f.get('goal')),
									notes: String(f.get('notes')),
									light: f.has('light'),
									type: (String(f.get('type')) || 'hypertrophy') as
										| 'hypertrophy'
										| 'strength'
										| 'cut',
									deloadWeek: Math.max(1, Math.min(weeks, rawDeload)),
								},
							}));
							message('Mesocycle saved');
						}}
					>
						<div className="duo">
							<label>
								Focus
								<input required name="lift" defaultValue={p.block?.lift || 'V-taper'} />
							</label>
							<label>
								Block type
								<select name="type" defaultValue={p.block?.type ?? 'hypertrophy'}>
									<option value="hypertrophy">Hypertrophy</option>
									<option value="strength">Strength</option>
									<option value="cut">Cut / Maintain</option>
								</select>
							</label>
						</div>
						<label>
							Start
							<input
								required
								type="date"
								name="start"
								defaultValue={p.block?.start ?? monday(today)}
							/>
						</label>
						<div className="trio">
							<label>
								Weeks
								<input
									required
									name="weeks"
									type="number"
									min="4"
									max="8"
									defaultValue={p.block?.weeks || 5}
								/>
							</label>
							<label>
								Deload wk
								<input
									name="deloadWeek"
									type="number"
									min="1"
									max="8"
									defaultValue={p.block?.deloadWeek ?? p.block?.weeks ?? 5}
								/>
							</label>
							<label>
								Workouts
								<input
									required
									name="goal"
									type="number"
									min="1"
									max="56"
									defaultValue={p.block?.goal || 20}
								/>
							</label>
						</div>
						<label>
							Phases and rep targets
							<textarea name="notes" defaultValue={p.block?.notes} />
						</label>
						<label className="checkline">
							<input type="checkbox" name="light" defaultChecked={p.block?.light ?? true} />
							Enable scheduled deload week (~87.5% load @ 3.5 RIR)
						</label>
						<button className="cta">Save mesocycle</button>
					</form>
				</details>
			</section>
			<section className="surface">
				<div className="line">
					<h2>Monthly rewind</h2>
					<select value={month} onChange={(e) => select(e.target.value)}>
						{months.map((m) => (
							<option key={m}>{m}</option>
						))}
					</select>
				</div>
				{lines.map((l, i) => (
					<p key={i}>{l}</p>
				))}
				<Share title={'Month · ' + month} lines={lines} />
			</section>
		</>
	);
}
