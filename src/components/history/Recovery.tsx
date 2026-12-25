import { revise } from '../../lib/logbook';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, LOCAL_USER_ID } from '../../lib/db';
import { decodeCopy, moveWorkout, prefix, seedRecovery } from '../../lib/recovery';
import type { WorkoutSession, WorkoutSet } from '../../types/domain';
import { appConfirm } from '../common/DialogHost';
export function Bin({ session }: { session: WorkoutSession }) {
	const [error, msg] = useState('');
	return session.user_id === LOCAL_USER_ID ? (
		<div>
			<button
				className="link"
				onClick={async () => {
					if (
						await appConfirm({
							title: 'Move to recycle bin?',
							description: 'This workout and its sets will be moved to the on-device recycle bin.',
							confirmLabel: 'Move to bin',
						})
					)
						try {
							await moveWorkout(session.id);
						} catch {
							msg('Could not archive. Check storage and try again.');
						}
				}}
			>
				Move to recycle bin
			</button>
			{error}
		</div>
	) : null;
}
export function Recovery({ sessions, sets }: { sessions: WorkoutSession[]; sets: WorkoutSet[] }) {
	const [msg, set] = useState('');
	useEffect(() => {
		seedRecovery().catch(() => set('Automatic copy unavailable. Download a backup.'));
	}, [sessions.length]);
	const copies = useLiveQuery(() => db.appMeta.where('key').startsWith(prefix).toArray(), [], []);
	const bySet = new Map(sets.map((v) => [v.id, v]));
	const ids = new Set(sessions.map((s) => s.id));
	const rows = copies
		.flatMap(({ key, value }) => {
			try {
				return [{ key, ...decodeCopy(value) }];
			} catch {
				return [];
			}
		})
		.sort((a, b) => b.date.localeCompare(a.date));
	const missing = new Set(rows.filter((r) => !ids.has(r.session.id)).map((r) => r.session.id));
	const gaps = sessions.filter((s) => !rows.some((r) => r.session.id === s.id)).length;
	const orphan = sets.filter((s) => !ids.has(s.session_id)).length;
	return (
		<details className="surface lab">
			<summary>Recovery · {missing.size} in bin</summary>
			<p>
				{rows.length} verified versions · {copies.length - rows.length} damaged · {orphan} orphan
				sets · {gaps} workouts without a copy
			</p>
			<p>Snapshots live in this browser. Keep a separate download before clearing site data.</p>
			<div role="status">{msg}</div>
			{['Recycle bin', 'Version history'].map((title, i) => (
				<details key={title} open={!i}>
					<summary>{title}</summary>
					{rows
						.filter((r) => missing.has(r.session.id) === !i)
						.map((r) => (
							<details key={r.key}>
								<summary>
									{r.session.split_name} · {new Date(r.session.started_at).toLocaleDateString()}
								</summary>
								<p>
									{r.key.split(':')[3]} · {new Date(r.date).toLocaleString()}
								</p>
								<p>
									{r.sets.length} sets · {r.session.session_note || 'No workout notes'}
								</p>
								{r.sets.map((s) => {
									const old = bySet.get(s.id);
									return (
										<p key={s.id}>
											{s.exercise_name} #{s.set_number} ·{' '}
											{old && (old.weight_kg !== s.weight_kg || old.reps !== s.reps)
												? old.weight_kg + ' × ' + old.reps + ' → '
												: ''}
											{s.weight_kg} × {s.reps}
										</p>
									);
								})}
								<button
									className="secondary"
									onClick={async () => {
										if (
											await appConfirm({
												title: i ? 'Restore this version?' : 'Return workout to history?',
												description: i
													? 'Replace the workout notes and all sets with this version? Extra sets will be removed. A copy of the current version will be saved.'
													: 'This workout and its sets will be restored back into your history.',
												confirmLabel: 'Restore',
												destructive: false,
											})
										)
											try {
												const live = sessions.find((s) => s.id === r.session.id);
												if (i) {
													if (!live || live.started_at !== r.session.started_at)
														throw Error('Changed');
													await revise(
														live,
														sets.filter((s) => s.session_id === live.id),
														r.sets,
														r.session.session_note,
														true
													);
												} else await moveWorkout(r.session.id, r.key);
												set('Version restored');
											} catch {
												set('Unable to restore. Check storage and conflicting records.');
											}
									}}
								>
									Restore version
								</button>
							</details>
						))}
				</details>
			))}
		</details>
	);
}
