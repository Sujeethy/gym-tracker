import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { buildMyProgramSeed } from '../myProgramSeed';
import { LOCAL_USER_ID, db } from '../db';
import { career, gear, mapping, nextGoal, rank, setRecord, profileKey } from '../athlete';
import { muscleReport } from '../muscleReport';
import { readSnapshot } from '../restore';
import { seal, unseal, compareBackup } from '../vault';
import { personalBest } from '../planner';
import type { ActiveExerciseDraft } from '../../types/domain';

const seed = buildMyProgramSeed(LOCAL_USER_ID);
const s = seed.sessions[0],
	w = seed.sets[0],
	today = new Date('2026-12-14T12:00');
const other = {
	...s,
	id: crypto.randomUUID(),
	started_at: '2026-12-14T05:00:00Z',
	session_note: '',
};
const hit = {
	...w,
	id: crypto.randomUUID(),
	session_id: other.id,
	completed_at: other.started_at,
	reps: w.reps + 1,
};
describe('Scoped athlete history', () => {
	it('covers each built-in exercise and separates primary from supporting work', () => {
		expect(seed.exercises.filter((e) => !mapping(e.name).length).map((e) => e.name)).toEqual([]);
		expect(mapping('Incline Smith Machine Press')).toEqual([
			'Upper chest',
			'Front delts',
			'Chest',
			'Triceps',
		]);
		expect(mapping('Machine Lateral Raise')[0]).toBe('Side delts');
		expect(mapping('Single-Arm Cable Rear-Delt Pull')[0]).toBe('Rear delts');
		expect(mapping('High-to-Low Cable Fly')[0]).toBe('Chest');
	});
	it('does not award imported sessions, duplicate rewards, or score warmups', () => {
		expect(career(seed.sessions, seed.sets, {}, today).xp).toBe(0);
		const data = career([other, s], [hit, w], {}, today);
		expect(data.wins).toHaveLength(1);
		expect(data.xp).toBe(115);
		expect(career([other, s], [w, { ...hit, reps: w.reps }], {}, today).xp).toBe(100);
		expect(rank(2700).rank).toBe('D');
		expect(rank(29700).rank).toBe('S+');
	});
	it('does not mistake initial records or equipment changes for growth', () => {
		const read = (set: typeof hit, otherGym = false) =>
			muscleReport(
				[s, other],
				[w, set],
				otherGym
					? {
							tags: { [hit.id]: { gym: 'Away', kind: 'Working', unit: 'Logged kg', side: 'Both' } },
						}
					: {},
				today,
				28
			).rows.find((r) => r.name === 'Upper chest');
		expect(read(hit)?.status).toBe('Improving');
		expect(read({ ...hit, reps: w.reps - 2 })?.status).toBe('Below previous');
		expect(read({ ...hit, weight_kg: 20 })?.status).toBe('Need history');
		expect(read(hit, true)?.status).toBe('Need history');
		expect(setRecord(20, 10, [])).toBeNull();
	});
	it('spots a rep record below the highest set and a rep-range record', () => {
		const history = [
			{ ...w, weight_kg: 40, reps: 6 },
			{ ...w, weight_kg: 32, reps: 10 },
		];
		const ex = {
			sets: [
				{ weightKg: 40, reps: 5, completed: true },
				{ weightKg: 32, reps: 11, completed: true },
			],
		} as ActiveExerciseDraft;
		expect(personalBest(ex, history)).toContain('Rep PR');
		expect(setRecord(35, 10, history)?.title).toBe('10-rep best');
	});
	it('gives an optional next rep before increasing the load and respects effort', () => {
		const previous = seed.sets.filter((x) => x.exercise_name === w.exercise_name);
		const plan = { targetSets: 3, targetRepRange: '8-12' };
		expect(nextGoal(plan, previous, 2.5)).toMatchObject({ number: 2, w: 17.5, r: 12 });
		expect(
			nextGoal(
				plan,
				previous.map((x) => ({ ...x, reps: 12 })),
				1.25
			)
		).toMatchObject({ w: 18.75, r: 8 });
		expect(
			nextGoal(
				plan,
				previous.map((x) => ({ ...x, reps: 12, rir: 0 })),
				1.25
			)?.w
		).toBe(17.5);
		expect(gear({}, 'new').step).toBe(0);
	});
	it('round-trips encrypted snapshots, rejects tampering and prevents accidental duplication', async () => {
		const raw = JSON.stringify({
			...seed,
			version: 1,
			exportedAt: today.toISOString(),
			checkIns: [],
			activeSession: null,
			athlete: { height: 180 },
		});
		const encrypted = await seal(raw, 'long-test-password');
		expect(encrypted).not.toContain('height');
		await expect(unseal(encrypted, 'different-password')).rejects.toThrow();
		const backup = readSnapshot(await unseal(encrypted, 'long-test-password'));
		expect(backup.athlete?.height).toBe(180);
		const first = await compareBackup(backup);
		expect(first.newSessions).toBe(seed.sessions.length);
		await compareBackup(backup, first.token);
		expect((await compareBackup(backup)).newSessions).toBe(0);
		await expect(compareBackup(backup, first.token)).rejects.toThrow();
		expect(await db.workoutSets.count()).toBe(seed.sets.length);
		expect(await db.appMeta.get(profileKey(LOCAL_USER_ID))).toBeUndefined();
	});
});
