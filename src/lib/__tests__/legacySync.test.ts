import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { db } from '../db';
import { buildMyProgramSeed } from '../myProgramSeed';
import { enqueueMutation, pullFromSupabase } from '../sync';

const range = vi.fn();
vi.mock('../supabase', () => ({
	isSupabaseConfigured: true,
	supabase: {
		from(table: string) {
			return {
				select() { return this; },
				eq() { return this; },
				gte() { return this; },
				order() { return this; },
				range: (start: number, end: number) => range(table, start, end),
			};
		},
	},
}));

it('pulls paginated legacy logs without a check-in table and preserves unsynced weights', async () => {
	vi.stubGlobal('navigator', { onLine: true });
	const seed = buildMyProgramSeed('existing');
	const remote = Array.from({ length: 501 }, (_, i) => ({
		...seed.sets[0], id: String(i), weight_kg: 10,
	}));
	const local = { ...remote[0], weight_kg: 32.5 };
	await db.workoutSets.put(local);
	await enqueueMutation('upsert', 'workout_sets', local.id, local);
	range.mockImplementation((table: string, start: number, end: number) => {
		if (table === 'check_ins') return { error: { code: 'PGRST205' } };
		if (table === 'workout_sets') return { data: remote.slice(start, end + 1) };
		if (table === 'workout_sessions') return { data: seed.sessions };
		return { data: [] };
	});
	expect(await pullFromSupabase('existing')).toEqual({ ok: true });
	expect(await db.workoutSets.count()).toBe(501);
	expect(await db.workoutSets.get('0')).toEqual(local);
	expect(await db.workoutSessions.count()).toBe(seed.sessions.length);
	expect(await db.syncQueue.count()).toBe(1);
	vi.unstubAllGlobals();
	db.close();
});
