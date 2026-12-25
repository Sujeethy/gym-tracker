import type { WorkoutSession, WorkoutSet, Split, SplitExercise } from '../types/domain';
import { dayKey } from './training';
import { gear, parseProfileSafe, profileKey } from './athlete';
import { db } from './db';
import { enqueueMutation } from './sync';
import { checkpoint } from './recovery';
export type HistoryData = {
	sessions: WorkoutSession[];
	sets: WorkoutSet[];
	splits: Split[];
	exercises: SplitExercise[];
};
export const splitKey = (s: WorkoutSession) => s.split_id || 'past:' + s.split_name;
export function compareSets(sessions: WorkoutSession[], sets: WorkoutSet[]) {
	const columns = new Map(sessions.map((s, i) => [s.id, i]));
	const rows = new Map<string, WorkoutSet[][]>();
	for (const s of [...sets].sort(
		(a, b) => Date.parse(a.completed_at) - Date.parse(b.completed_at) || a.set_number - b.set_number
	)) {
		const i = columns.get(s.session_id);
		if (i === undefined) continue;
		const key = s.swapped_for || s.exercise_name;
		if (!rows.has(key))
			rows.set(
				key,
				sessions.map(() => [])
			);
		rows.get(key)![i].push(s);
	}
	return Array.from(rows, ([name, cells]) => ({
		name,
		cells,
		count: Math.max(...cells.map((c) => c.length)),
	}));
}
export const dateLabel = (s: WorkoutSession) =>
	dayKey(new Date(s.started_at)) + ' ' + new Date(s.started_at).toTimeString().slice(0, 5);
const canonical = (sets: WorkoutSet[]) =>
	JSON.stringify([...sets].sort((a, b) => a.id.localeCompare(b.id)));
export async function revise(
	session: WorkoutSession,
	before: WorkoutSet[],
	rows: WorkoutSet[],
	note: string,
	restoring = false
) {
	if (
		!rows.length ||
		new Set(rows.map((r) => r.id)).size !== rows.length ||
		rows.some(
			(r) =>
				r.session_id !== session.id ||
				r.user_id !== session.user_id ||
				!r.exercise_name.trim() ||
				!Number.isFinite(r.weight_kg) ||
				r.weight_kg < 0 ||
				!Number.isInteger(r.reps) ||
				r.reps < 1 ||
				(r.rir !== null && (!Number.isInteger(r.rir) || r.rir < 0))
		)
	)
		throw Error('Invalid sets');
	await db.transaction(
		'rw',
		[db.workoutSessions, db.workoutSets, db.activeSession, db.appMeta, db.syncQueue],
		async () => {
			const live = await db.workoutSessions.get(session.id);
			const prior = await db.workoutSets.where('session_id').equals(session.id).toArray();
			if (
				!live ||
				JSON.stringify(live) !== JSON.stringify(session) ||
				canonical(prior) !== canonical(before) ||
				prior.some((r) => r.user_id !== session.user_id) ||
				(await db.activeSession.get('current'))?.sessionId === session.id
			)
				throw Error('Changed');
			await checkpoint(session, prior, 'before');
			const fresh = rows.filter((r) => !prior.some((old) => old.id === r.id));
			if (fresh.length && !restoring) {
				const key = profileKey(session.user_id);
				const raw = JSON.parse((await db.appMeta.get(key))?.value ?? '{}');
				const profile = parseProfileSafe(raw);
				const gym =
					prior.map((v) => profile.tags?.[v.id]?.gym).find(Boolean) || profile.gym || 'Home gym';
				const tags = { ...profile.tags };
				for (const r of fresh)
					tags[r.id] = {
						kind: 'Working',
						side: 'Both',
						gym,
						unit: gear(profile, r.exercise_name, gym).unit,
					};
				await db.appMeta.put({ key, value: JSON.stringify({ ...raw, tags }) });
			}

			const updated = { ...session, session_note: note };
			if (note !== session.session_note) {
				await db.workoutSessions.put(updated);
				await enqueueMutation('upsert', 'workout_sessions', session.id, { ...updated });
			}
			for (const r of prior)
				if (!rows.some((v) => v.id === r.id)) {
					await db.workoutSets.delete(r.id);
					await enqueueMutation('delete', 'workout_sets', r.id, { ...r });
				}
			const numbers = new Map<string, number>();
			const revised = rows.map((r) => {
				if (restoring) return r;
				const n = (numbers.get(r.exercise_name) || 0) + 1;
				numbers.set(r.exercise_name, n);
				const sameLift = (list: WorkoutSet[]) =>
					list
						.filter((v) => v.exercise_name === r.exercise_name)
						.map((v) => v.id)
						.sort()
						.join(',');
				return sameLift(rows) === sameLift(before) ? r : { ...r, set_number: n };
			});
			for (const row of revised) {
				const old = prior.find((r) => r.id === row.id);
				if (JSON.stringify(old) === JSON.stringify(row)) continue;
				if (old) await db.workoutSets.put(row);
				else await db.workoutSets.add(row);
				await enqueueMutation('upsert', 'workout_sets', row.id, { ...row });
			}
			await checkpoint(updated, revised, restoring ? 'restored' : 'edit');
		}
	);
}
