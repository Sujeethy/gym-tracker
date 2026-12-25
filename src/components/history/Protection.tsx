import { Bin } from './Recovery';
import { checkpoint } from '../../lib/recovery';
import { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../lib/db';
import { Sheet } from '../workout/Tools';
import { saveFile, csvCell } from '../../lib/vault';
import type { WorkoutSet, WorkoutSession } from '../../types/domain';
import { enqueueMutation } from '../../lib/sync';
import { dayKey } from '../../lib/training';
import { career } from '../../lib/athlete';
import { useProfile } from '../../hooks/useAthlete';

export function Protection({
	uid,
	sets,
	sessions,
	backup,
}: {
	uid: string;
	sets: WorkoutSet[];
	sessions: WorkoutSession[];
	backup: (pw: string, include?: boolean) => Promise<void>;
}) {
	const last = useLiveQuery(() => db.appMeta.get('backup:' + uid), [uid]);
	const [storage, setStorage] = useState('');
	const [open, show] = useState(false);
	const [msg, message] = useState('');
	const p = useProfile(uid);
	useEffect(() => {
		void (async () => {
			try {
				const estimate = await navigator.storage.estimate();
				setStorage(
					Math.round((estimate.usage || 0) / 1048576) +
						' MB used of ~' +
						Math.round((estimate.quota || 0) / 1048576) +
						' MB · ' +
						((await navigator.storage.persisted()) ? 'Persistent' : 'Browser managed')
				);
			} catch {
				setStorage('Storage estimate unavailable');
			}
		})();
	}, []);
	function csv() {
		const keys = [
			'exercise_name',
			'set_number',
			'weight_kg',
			'reps',
			'rir',
			'actual_rest_sec',
			'target_rest_sec',
			'completed_at',
		] as const;
		const text = [
			['date', 'split', ...keys, 'type', 'side', 'gym', 'convention'],
			...sets.map((s) => {
				const session = sessions.find((r) => r.id === s.session_id);
				const tag = p.tags?.[s.id];
				return [
					dayKey(new Date(session?.started_at || s.completed_at)),
					session?.split_name,
					...keys.map((k) => s[k]),
					tag?.kind,
					tag?.side,
					tag?.gym,
					tag?.unit,
				];
			}),
		]
			.map((row) => row.map(csvCell).join(','))
			.join('\r\n');
		saveFile('\ufeff' + text, 'IronLog-sets.csv', 'text/csv');
	}
	return (
		<div className="surface">
			<h2>Device protection</h2>
			<p>
				Last export requested · {last ? new Date(last.value).toLocaleString() : 'Never'}
				<br />
				{sessions.filter((s) => !last || s.ended_at > last.value).length} newer sessions. Check the
				file before clearing storage.
			</p>
			<p>{storage}</p>
			<div className="chips">
				<button onClick={() => void backup('')}>Download device backup (.json)</button>
				<button onClick={() => show(true)}>Encrypted backup</button>
				<button onClick={csv}>Export CSV</button>
				{navigator.storage?.persist && (
					<button
						onClick={async () =>
							message(
								(await navigator.storage.persist())
									? 'Storage persistence granted'
									: 'Browser did not grant persistence'
							)
						}
					>
						Request persistence
					</button>
				)}
			</div>
			{msg && <p role="status">{msg}</p>}
			{open && (
				<Sheet title="Encrypted backup" close={() => show(false)}>
					<form
						onSubmit={async (e) => {
							e.preventDefault();
							const f = new FormData(e.currentTarget);
							const pw = String(f.get('pw'));
							if (pw !== f.get('again')) {
								message('Passphrases do not match');
								return;
							}
							try {
								await backup(pw, f.has('include'));
								show(false);
								message('Encrypted download requested');
							} catch {
								message('Couldn’t create backup');
							}
						}}
					>
						<p className="fine">
							Choose a unique passphrase. You’ll need it to restore this file. Locked photos still
							need their own passphrase.
						</p>
						<label>
							Passphrase
							<input
								name="pw"
								required
								type="password"
								minLength={12}
								autoComplete="new-password"
							/>
						</label>
						<label>
							Confirm passphrase
							<input
								name="again"
								required
								type="password"
								minLength={12}
								autoComplete="new-password"
							/>
						</label>
						{uid === '00000000-0000-0000-0000-000000000000' && (
							<label>
								<input type="checkbox" name="include" /> Full device transfer including progress
								photos, equipment photos, workout versions and recycle bin
							</label>
						)}
						<button className="cta w-full mt-4">Encrypt and download</button>
						<p>{msg}</p>
					</form>
				</Sheet>
			)}
		</div>
	);
}

export function Correct({
	uid,
	session,
	sets,
	all,
	sessions,
	sync,
}: {
	uid: string;
	session: WorkoutSession;
	sets: WorkoutSet[];
	all: WorkoutSet[];
	sessions: WorkoutSession[];
	sync: () => void;
}) {
	const [editing, edit] = useState(false);
	const [patch, preview] = useState<WorkoutSet>();
	const [msg, message] = useState('');
	const p = useProfile(uid);
	const key = 'corrections:' + uid + ':' + session.id;
	const log = useLiveQuery(
		async () =>
			JSON.parse((await db.appMeta.get(key))?.value || '[]') as {
				before: WorkoutSet;
				after: WorkoutSet;
				date: string;
			}[],
		[key],
		[]
	);
	async function commit(before: WorkoutSet, after: WorkoutSet) {
		try {
			await db.transaction('rw', db.workoutSets, db.appMeta, db.syncQueue, async () => {
				const current = await db.workoutSets.get(before.id);
				if (
					current?.user_id !== uid ||
					current.weight_kg !== before.weight_kg ||
					current.reps !== before.reps
				)
					throw Error('Stale');
				const updated = { ...current, weight_kg: after.weight_kg, reps: after.reps };
				const live = await db.workoutSets.where('session_id').equals(session.id).toArray();
				await checkpoint(session, live, 'before');
				await db.workoutSets.put(updated);
				await checkpoint(
					session,
					live.map((s) => (s.id === updated.id ? updated : s)),
					'edit'
				);
				await enqueueMutation('upsert', 'workout_sets', updated.id, { ...updated });
				const records = JSON.parse((await db.appMeta.get(key))?.value || '[]');
				await db.appMeta.put({
					key,
					value: JSON.stringify([
						{ before: current, after: updated, date: new Date().toISOString() },
						...records,
					]),
				});
			});
			sync();
			preview(undefined);
			message('Correction saved');
		} catch {
			message('Record changed or storage unavailable. Reopen and try again.');
		}
	}
	const projection = patch
		? career(
				sessions,
				all.map((s) => (s.id === patch.id ? patch : s)),
				p,
				new Date()
			)
		: null;
	const original = patch ? sets.find((s) => s.id === patch.id) : null;
	return (
		<>
			<button className="link mt-3" onClick={() => edit(true)}>
				Correct sets & view changes
			</button>
			<Bin session={session} />
			{editing && (
				<Sheet
					title="Correct workout"
					close={() => {
						edit(false);
						preview(undefined);
					}}
				>
					{msg && <p className="fine">{msg}</p>}
					{patch && original && projection ? (
						<>
							<p>
								{patch.exercise_name} · {original.weight_kg} × {original.reps} → {patch.weight_kg} ×{' '}
								{patch.reps}
							</p>
							<p className="fine mt-3">
								After correction · {projection.wins.length} records and {projection.xp} XP. This
								updates the original set and its future comparisons.
							</p>
							<button className="cta mt-4" onClick={() => commit(original, patch)}>
								Confirm correction
							</button>
							<button className="link mt-3" onClick={() => preview(undefined)}>
								Cancel
							</button>
						</>
					) : (
						<>
							{log.length > 0 && (
								<details>
									<summary>Change history · {log.length}</summary>
									{log.map((l, i) => (
										<p key={i} className="fine">
											{new Date(l.date).toLocaleString()} · {l.before.exercise_name} ·{' '}
											{l.before.weight_kg} × {l.before.reps} → {l.after.weight_kg} × {l.after.reps}
										</p>
									))}
									<button className="link" onClick={() => commit(log[0].after, log[0].before)}>
										Undo latest change
									</button>
								</details>
							)}
							{sets.map((s) => (
								<form
									className="lift-line"
									key={s.id + s.weight_kg + '-' + s.reps}
									onSubmit={(e) => {
										e.preventDefault();
										const f = new FormData(e.currentTarget);
										preview({
											...s,
											weight_kg: Number(f.get('weight')),
											reps: Number(f.get('reps')),
										});
									}}
								>
									<b>
										{s.exercise_name} · Set {s.set_number}
									</b>
									<div className="trio">
										<label>
											kg
											<input
												type="number"
												name="weight"
												defaultValue={s.weight_kg}
												step=".01"
												min="0"
												required
											/>
										</label>
										<label>
											Reps
											<input name="reps" type="number" min="1" required defaultValue={s.reps} />
										</label>
										<button className="link">Preview</button>
									</div>
								</form>
							))}
						</>
					)}
				</Sheet>
			)}
		</>
	);
}
