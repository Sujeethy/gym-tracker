import { db, LOCAL_USER_ID as uid } from './db';
import { readSnapshot } from './restore';
import type { WorkoutSession, WorkoutSet } from '../types/domain';
import { enqueueMutation } from './sync';

// Detect accidental damage, independent of the encrypted export's authentication.
function checksum(text: string) {
	let h = 2166136261;
	for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
	return h >>> 0;
}
export const prefix = 'recovery:' + uid + ':';
export function decodeCopy(value: string) {
	const { body, sum } = JSON.parse(value);
	if (typeof body !== 'string' || checksum(body) !== sum) throw Error('Damaged copy');
	const data = readSnapshot(body);
	if (data.sessions.length !== 1 || !data.sets.length) throw Error('Incomplete copy');
	return { session: data.sessions[0], sets: data.sets, date: data.exportedAt };
}
export async function checkpoint(session: WorkoutSession, sets: WorkoutSet[], reason: string) {
	if (session.user_id !== uid || !sets.length) return;
	const body = JSON.stringify({
		version: 1,
		exportedAt: new Date().toISOString(),
		sessions: [session],
		sets,
		splits: [],
		exercises: [],
		checkIns: [],
		activeSession: null,
	});
	const value = JSON.stringify({ body, sum: checksum(body) });
	await db.appMeta.add({
		key: prefix + session.id + ':' + reason + ':' + crypto.randomUUID(),
		value,
	});
	return value;
}
export function moveWorkout(id: string, copy?: string) {
	return db.transaction(
		'rw',
		[db.workoutSets, db.workoutSessions, db.appMeta, db.syncQueue, db.activeSession],
		async () => {
			const current = await db.workoutSessions.get(id);
			const live = await db.workoutSets.where('session_id').equals(id).toArray();
			if ((current && current.user_id !== uid) || live.some((s) => s.user_id !== uid))
				throw Error('Owner changed');
			if ((await db.activeSession.get('current'))?.sessionId === id) throw Error('Active workout');
			if (copy) {
				if (!copy.startsWith(prefix + id + ':')) throw Error('Wrong version');
				const { session, sets } = decodeCopy((await db.appMeta.get(copy))!.value);
				if (
					session.id !== id ||
					(!current && live.length) ||
					(current &&
						(current.started_at !== session.started_at ||
							live.length !== sets.length ||
							live.some((s) => !sets.some((r) => r.id === s.id))))
				)
					throw Error('Conflicting records');
				if (current) await checkpoint(current, live, 'before');
				else {
					if (
						await db.workoutSessions
							.where('started_at')
							.equals(session.started_at)
							.filter((s) => s.user_id === uid)
							.count()
					)
						throw Error('Duplicate session');
					await db.workoutSessions.add(session);
					await enqueueMutation('upsert', 'workout_sessions', id, { ...session });
				}
				if (current) await db.workoutSets.bulkPut(sets);
				else await db.workoutSets.bulkAdd(sets);
				for (const s of sets) await enqueueMutation('upsert', 'workout_sets', s.id, { ...s });
				await checkpoint(session, sets, 'restored');
			} else {
				if (!current || !live.length) throw Error('Missing workout');
				const archive = await checkpoint(current, live, 'bin');
				if (!archive || decodeCopy(archive).session.id !== id)
					throw Error('Could not verify archive');
				const ids = new Set(live.map((s) => s.id));
				await db.syncQueue
					.filter(
						(q) =>
							q.payload.user_id === uid &&
							((q.table === 'workout_sessions' && q.recordId === id) ||
								(q.table === 'workout_sets' && ids.has(q.recordId)))
					)
					.delete();
				await db.workoutSets.bulkDelete([...ids]);
				await db.workoutSessions.delete(id);
			}
		}
	);
}
export async function seedRecovery() {
	await db.transaction('rw', db.appMeta, db.workoutSessions, db.workoutSets, async () => {
		const known = new Set(
			(await db.appMeta.where('key').startsWith(prefix).primaryKeys()).map((k) => k.split(':')[2])
		);
		for (const s of await db.workoutSessions.where('user_id').equals(uid).toArray())
			if (!known.has(s.id))
				await checkpoint(
					s,
					await db.workoutSets.where('session_id').equals(s.id).toArray(),
					'initial'
				);
	});
}
