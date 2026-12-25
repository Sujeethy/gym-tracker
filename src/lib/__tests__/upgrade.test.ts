import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it, vi } from 'vitest';
import { db, LOCAL_USER_ID } from '../db';
import { buildMyProgramSeed } from '../myProgramSeed';
import { enqueueMutation, flushSyncQueue, migrateLocalDataToUser } from '../sync';
import { dayKey, weightTrend, plates } from '../training';

const { upsert } = vi.hoisted(() => ({ upsert: vi.fn(async () => ({ error: null })) }));
vi.mock('../supabase', () => ({
	isSupabaseConfigured: true,
	supabase: { from: () => ({ upsert }) },
}));

it('keeps every v1 row, active draft and pending mutation across an upgrade', async () => {
	const old = new Dexie('IronLogDB');
	old.version(1).stores({
		splits: 'id, user_id, sort_order, is_active',
		splitExercises: 'id, user_id, split_id, sort_order, is_active',
		workoutSessions: 'id, user_id, split_id, started_at',
		workoutSets:
			'id, user_id, session_id, exercise_name, completed_at, [user_id+exercise_name+completed_at]',
		activeSession: 'id',
		syncQueue: '++seq, table, recordId, createdAt',
		appMeta: 'key',
	});
	const seed = buildMyProgramSeed('owner');
	const records = {
		splits: seed.splits,
		splitExercises: seed.exercises,
		workoutSessions: seed.sessions,
		workoutSets: seed.sets,
		activeSession: [
			{
				id: 'current',
				userId: 'owner',
				sessionId: 'existing',
				exercises: [{ sets: [{ weightKg: 27.5, reps: 9 }] }],
			},
		],
		syncQueue: [
			{
				seq: 1,
				table: 'workout_sets',
				op: 'upsert',
				recordId: seed.sets[0].id,
				payload: seed.sets[0],
				retries: 0,
				createdAt: 1,
			},
		],
		appMeta: [{ key: 'cachedUserId', value: 'owner' }],
	};
	for (const [table, rows] of Object.entries(records)) await old.table(table).bulkPut(rows);
	old.close();
	await db.open();
	for (const [table, rows] of Object.entries(records))
		expect(await db.table(table).toArray()).toEqual(expect.arrayContaining<unknown>(rows));
	expect(await db.checkIns.count()).toBe(0);
	const check = {
		id: LOCAL_USER_ID + ':2026-12-01',
		day: '2026-12-01',
		kg: 80,
		user_id: LOCAL_USER_ID,
		protein_g: null,
		waist_cm: null,
		calories: null,
		sleep_hours: null,
	};
	await db.checkIns.put(check);
	await enqueueMutation('upsert', 'check_ins', check.id, check);
	await migrateLocalDataToUser('other');
	vi.stubGlobal('navigator', { onLine: true });
	await flushSyncQueue('other', false);
	expect(upsert).toHaveBeenCalledTimes(1);
	expect(upsert).toHaveBeenCalledWith(
		{ ...check, id: 'other:2026-12-01', user_id: 'other' },
		{ onConflict: 'id' }
	);
	expect(await db.syncQueue.toArray()).toEqual(records.syncQueue);
	expect(await db.activeSession.toArray()).toEqual(records.activeSession);
	vi.unstubAllGlobals();
	db.close();
});

it('uses local calendar days and available weigh-ins, without filling gaps', () => {
	const now = new Date(2026, 0, 1, 0, 1);
	expect(dayKey(now, -1)).toBe('2025-12-31');
	const rows = [80, 82, 79].map((kg, i) => ({
		id: String(i),
		day: dayKey(now, [0, -6, -7][i]),
		kg,
		user_id: 'me',
		protein_g: null,
		calories: null,
		sleep_hours: null,
		waist_cm: null,
	}));
	expect(weightTrend(rows, now)).toEqual({ current: 81, change: 2 });
	expect(weightTrend([], now)).toEqual({ current: null, change: null });
	expect(plates(102.5, 20)).toBe('1 × 25  +  1 × 15  +  1 × 1.25');
	expect(plates(21, 20)).toBeNull();
});

it('salvages valid profile keys and migrates appMeta on sign-in', async () => {
	const { parseProfileSafe } = await import('../athlete');
	const salvaged = parseProfileSafe({
		name: 'Sujeeth',
		gym: 'Iron Gym',
		theme: 'Glacier',
		height: 'not-a-number',
		block: { start: 'bad-date' },
	});
	expect(salvaged.name).toBe('Sujeeth');
	expect(salvaged.gym).toBe('Iron Gym');
	expect(salvaged.height).toBeUndefined();
	expect(salvaged.block).toBeUndefined();

	await db.open();
	await db.appMeta.put({ key: 'athlete:' + LOCAL_USER_ID, value: JSON.stringify({ name: 'Local' }) });
	await db.appMeta.put({ key: 'goals:' + LOCAL_USER_ID, value: JSON.stringify({ calories: 2900 }) });
	await migrateLocalDataToUser('signed-in-user');
	expect((await db.appMeta.get('athlete:signed-in-user'))?.value).toContain('Local');
	expect((await db.appMeta.get('goals:signed-in-user'))?.value).toContain('2900');
	db.close();
});
