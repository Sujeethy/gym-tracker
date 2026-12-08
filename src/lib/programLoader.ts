import { db } from './db';
import { buildMyProgramSeed } from './myProgramSeed';
import { enqueueMutation } from './sync';

export async function loadMyProgramIntoDb(
	userId: string,
	options: { replaceExistingSplits?: boolean } = {}
): Promise<string | null> {
	const existingSplits = await db.splits
		.where('user_id')
		.equals(userId)
		.filter((s) => s.is_active)
		.toArray();

	const existingSessions = await db.workoutSessions
		.where('user_id')
		.equals(userId)
		.toArray();

	const hasImportedBaseline = existingSessions.some((s) =>
		s.session_note.startsWith('Imported baseline log')
	);

	const startOrder = options.replaceExistingSplits ? 0 : existingSplits.length;
	const seed = buildMyProgramSeed(userId, startOrder);

	await db.transaction(
		'rw',
		db.splits,
		db.splitExercises,
		db.workoutSessions,
		db.workoutSets,
		db.syncQueue,
		async () => {
			if (options.replaceExistingSplits && existingSplits.length > 0) {
				const nowIso = new Date().toISOString();
				for (const oldSplit of existingSplits) {
					const archived = { ...oldSplit, is_active: false, updated_at: nowIso };
					await db.splits.put(archived);
					await enqueueMutation('upsert', 'splits', archived.id, { ...archived });
				}
			}

			await db.splits.bulkPut(seed.splits);
			await db.splitExercises.bulkPut(seed.exercises);

			for (const s of seed.splits) {
				await enqueueMutation('upsert', 'splits', s.id, { ...s });
			}
			for (const ex of seed.exercises) {
				await enqueueMutation('upsert', 'split_exercises', ex.id, { ...ex });
			}

			if (!hasImportedBaseline) {
				await db.workoutSessions.bulkPut(seed.sessions);
				await db.workoutSets.bulkPut(seed.sets);
				for (const sess of seed.sessions) {
					await enqueueMutation('upsert', 'workout_sessions', sess.id, { ...sess });
				}
				for (const wset of seed.sets) {
					await enqueueMutation('upsert', 'workout_sets', wset.id, { ...wset });
				}
			}
		}
	);

	return seed.splits[0]?.id ?? null;
}
