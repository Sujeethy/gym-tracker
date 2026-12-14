import { profileSchema, profileKey } from './athlete';
import { z } from 'zod';
import { db, LOCAL_USER_ID } from './db';
import { scheduleKey } from './planner';

const id = z.string().uuid(),
	str = z.string(),
	flag = z.boolean(),
	num = z.number().finite().nonnegative(),
	int = num.int();
const date = str.datetime({ offset: true });
const row = { id, user_id: z.literal(LOCAL_USER_ID) };
const reason = z.enum(['injury', 'busy', 'time']).nullable();
const common = { ...row, name: str, sort_order: z.number().int(), is_active: flag };
const snapshot = z.object({
	version: z.literal(1),
	versions: z
		.array(
			z.object({
				key: str.regex(
					/^recovery:00000000-0000-0000-0000-000000000000:[\da-f-]{36}:[a-z]+:[\da-f-]{36}$/i
				),
				value: str,
			})
		)
		.optional(),
	media: z
		.array(
			z.object({
				key: str.regex(/^(pose|machine):00000000-0000-0000-0000-000000000000:.+$/),
				value: str.refine(
					(v) =>
						/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(v) ||
						(v.startsWith('locked:') && JSON.parse(v.slice(7)).ironlogEncrypted === 1)
				),
			})
		)
		.optional(),
	athlete: profileSchema.optional(),
	exportedAt: date,
	splits: z.array(z.object({ ...common, updated_at: date })),
	exercises: z.array(
		z.object({
			...common,
			split_id: id,
			target_sets: int.min(1).max(100),
			target_rep_range: str,
			target_rest_sec: int,
			backups: str.array(),
			notes: str,
		})
	),
	sessions: z.array(
		z.object({
			...row,
			split_id: id.nullable(),
			split_name: str,
			started_at: date,
			ended_at: date,
			total_duration_sec: int,
			total_rest_drift_sec: z.number().finite(),
			session_note: str,
			synced_at: date.nullable(),
		})
	),
	sets: z.array(
		z.object({
			...row,
			session_id: id,
			exercise_name: str,
			set_number: int.positive(),
			weight_kg: num,
			reps: int,
			rir: num.nullable(),
			target_rest_sec: int,
			actual_rest_sec: int.nullable(),
			note: str.nullable(),
			swapped_for: str.nullable(),
			swap_reason: reason,
			completed_at: date,
		})
	),
	checkIns: z.array(
		z
			.object({
				...row,
				id: str,
				day: str.date(),
				kg: num.positive(),
				waist_cm: num.nullable(),
				protein_g: num.nullable(),
				calories: int.nullable(),
				sleep_hours: num.nullable(),
			})
			.refine((r) => r.id === LOCAL_USER_ID + ':' + r.day)
	),
	schedule: z.record(z.union([id, z.literal('rest')])).optional(),
	goals: z.record(num).optional(),
	activeSession: z
		.object({
			id: z.literal('current'),
			sessionId: id,
			pausedMs: num.optional(),
			pausedAt: num.optional(),
			pairs: z.record(id).optional(),
			shortened: flag.optional(),
			userId: z.literal(LOCAL_USER_ID),
			splitId: id.nullable(),
			splitName: str,
			startedAt: date,
			restTimer: z.object({
				startedAt: num.nullable(),
				targetSec: num,
				exerciseName: str,
				alerted: flag,
				muted: flag,
				isWarmup: flag.optional(),
			}),
			exercises: z.array(
				z.object({
					id,
					splitExerciseId: id.nullable(),
					exerciseName: str,
					plannedExerciseName: str,
					targetSets: int,
					targetRepRange: str,
					targetRestSec: int,
					backups: str.array(),
					notes: str,
					swappedFor: str.nullable(),
					swapReason: reason,
					warmups: z
						.array(
							z.object({
								id,
								label: str,
								prescription: str,
								targetRestSec: num,
								completed: flag,
								completedAt: date.nullable(),
							})
						)
						.optional(),
					sets: z.array(
						z.object({
							id,
							setNumber: int,
							kind: str.optional(),
							side: str.optional(),
							weightKg: num,
							reps: int,
							rir: num.nullable(),
							lastWeightKg: num.nullable(),
							lastReps: int.nullable(),
							completed: flag,
							completedAt: date.nullable(),
							actualRestSec: num.nullable(),
							note: str,
						})
					),
				})
			),
		})
		.nullable(),
});
export type Snapshot = z.infer<typeof snapshot>;

export function readSnapshot(text: string) {
	const data = snapshot.parse(JSON.parse(text));
	const sessions = new Set(data.sessions.map((s) => s.id));
	const splits = new Set(data.splits.map((s) => s.id));
	for (const rows of [data.splits, data.exercises, data.checkIns, data.sessions, data.sets]) {
		if (new Set(rows.map((r) => r.id)).size !== rows.length) throw Error('Duplicate IDs');
	}
	if (data.activeSession) {
		const ids = new Set(data.sets.map((s) => s.id));
		if (
			sessions.has(data.activeSession.sessionId) ||
			data.activeSession.exercises.some((e) => e.sets.some((s) => ids.has(s.id)))
		)
			throw Error('Already completed draft');
	}
	if (
		data.sets.some((s) => !sessions.has(s.session_id)) ||
		data.exercises.some((e) => !splits.has(e.split_id))
	)
		throw Error('Missing parent record');
	return data;
}

export async function restorePreview(data: Snapshot) {
	const stores = [db.splits, db.splitExercises, db.workoutSessions, db.workoutSets, db.checkIns];
	return db.transaction('r', [...stores, db.activeSession, db.syncQueue, db.appMeta], async () => {
		const counts = await Promise.all(
			stores.map((t) => t.where('user_id').equals(LOCAL_USER_ID).count())
		);
		const blockers = [];
		if (counts.some(Boolean)) blockers.push('existing training records');
		if (await db.activeSession.count()) blockers.push('active workout');
		if (await db.syncQueue.filter((q) => q.payload.user_id === LOCAL_USER_ID).count())
			blockers.push('pending changes');
		const keys = [...(data.media || []), ...(data.versions || [])].map((m) => m.key);
		if (new Set(keys).size !== keys.length || (await db.appMeta.bulkGet(keys)).some(Boolean))
			blockers.push('conflicting photos or versions');
		return blockers.length
			? 'Full restore blocked by ' + blockers.join(', ') + '.'
			: 'Full restore preview · no local conflicts found. Storage is checked on save.';
	});
}
export async function restoreSnapshot(data: Snapshot) {
	const { splits, splitExercises, workoutSessions, workoutSets, checkIns, activeSession, appMeta } =
		db;
	const stores = [splits, splitExercises, workoutSessions, workoutSets, checkIns];
	await db.transaction('rw', [...stores, activeSession, appMeta, db.syncQueue], async () => {
		for (const store of stores)
			if (await store.where('user_id').equals(LOCAL_USER_ID).count()) throw Error('Existing data');
		if (
			(await activeSession.count()) ||
			(await db.syncQueue.filter((item) => item.payload.user_id === LOCAL_USER_ID).count())
		)
			throw Error('Pending workout');
		if (data.versions?.length) await appMeta.bulkAdd(data.versions);
		if (data.media?.length) await appMeta.bulkAdd(data.media);
		await splits.bulkAdd(data.splits);
		await splitExercises.bulkAdd(data.exercises);
		await workoutSessions.bulkAdd(data.sessions);
		await workoutSets.bulkAdd(data.sets);
		await checkIns.bulkAdd(data.checkIns);
		if (data.activeSession) await activeSession.add(data.activeSession);
		for (const [key, value] of [
			[profileKey(LOCAL_USER_ID), data.athlete],
			[scheduleKey(LOCAL_USER_ID), data.schedule],
			['goals:' + LOCAL_USER_ID, data.goals],
		] as const) {
			if (value && !(await appMeta.get(key)))
				await appMeta.add({ key, value: JSON.stringify(value) });
		}
	});
}
