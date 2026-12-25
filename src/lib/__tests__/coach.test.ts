import { priorityState, prioritize } from '../priority';
import 'fake-indexeddb/auto';
import { it, expect } from 'vitest';
import { buildMyProgramSeed } from '../myProgramSeed';
import { coverage, prescription, audit } from '../coach';
import { db, LOCAL_USER_ID as uid } from '../db';
import { checkpoint, moveWorkout, decodeCopy, prefix } from '../recovery';
import { gear, equipmentKey, type Profile } from '../athlete';
import type { ActiveExerciseDraft } from '../../types/domain';
const { splits, exercises, sessions, sets } = buildMyProgramSeed(uid);
const today = new Date('2026-12-14T12:00');
const s = sessions[0],
	work = sets.filter((v) => v.session_id === s.id);
const ex = {
	exerciseName: sets[0].exercise_name,
	targetRepRange: '8-12',
	targetSets: 3,
	sets: [0, 1, 2].map((i) => ({ id: String(i), reps: 10, weightKg: 15, completed: false })),
} as ActiveExerciseDraft;
it('respects Monday plans and one-off rest overrides', () => {
	const calc = (schedule: Record<string, string>) =>
		coverage(splits, schedule, exercises, sessions, sets, {}, today);
	expect(calc({}).rows.find((r) => r.name === 'Side delts')?.target).toBe(9);
	expect(calc({ '2026-12-14': 'rest' }).rows.find((r) => r.name === 'Side delts')?.target).toBe(6);
	expect(calc({}).days[0].split?.name).toContain('Chest');
});
it('advances one rep only and holds on fatigue or unavailable equipment', () => {
	const target = (p: Profile) => prescription(ex, sets, p, 2.5, false, today);
	expect(target({}).map((r) => r.reps)).toEqual([12, 12, 10]);
	expect(
		target({ diary: { '2026-12-14': { energy: 1, soreness: 0, motivation: 5, note: '' } } })[1]
			.apply
	).toBe(false);
	const k = equipmentKey({}, ex.exerciseName);
	expect(
		target({ setups: { [k]: { ...gear({}, ex.exerciseName), available: false } } })[1].apply
	).toBe(false);
	expect(
		prescription(
			ex,
			sets.map((v) => ({ ...v, reps: 12 })),
			{ setups: { [k]: { ...gear({}, ex.exerciseName), stack: '17.5,22' } } },
			2.5,
			false,
			today
		)[1].weight
	).toBe(17.5);
});
it('only compares left and right at matched load', () => {
	const a = sets[0],
		b = { ...a, id: crypto.randomUUID(), reps: 7 };
	const tag = { kind: 'Working', unit: 'Total', gym: 'A' };
	const p = { tags: { [a.id]: { ...tag, side: 'Left' }, [b.id]: { ...tag, side: 'Right' } } };
	expect(audit(sessions, [a, b], p, today).sides).toHaveLength(1);
	expect(audit(sessions, [a, { ...b, weight_kg: 50 }], p, today).sides).toHaveLength(0);
});
it('recovers the same IDs from the bin and blocks a damaged copy', async () => {
	await db.workoutSessions.add(s);
	await db.workoutSets.bulkAdd(work);
	await checkpoint(s, work, 'saved');
	await moveWorkout(s.id);
	expect(await db.workoutSets.count()).toBe(0);
	const copy = (await db.appMeta
		.where('key')
		.startsWith(prefix + s.id + ':bin')
		.first())!;
	expect(() => decodeCopy(copy.value.replace('split_name', 'changed'))).toThrow();
	await moveWorkout(s.id, copy.key);
	expect(await db.workoutSessions.get(s.id)).toEqual(s);
	expect((await db.workoutSets.toArray()).map((v) => v.id).sort()).toEqual(
		work.map((v) => v.id).sort()
	);
});

it('advances one trailing set at a time after a partial load increase', () => {
	const plan = (weights: number[], reps = 12) =>
		prescription(
			ex,
			weights.map((weight_kg, i) => ({
				...sets[0],
				set_number: i + 1,
				weight_kg,
				reps: i ? 12 : reps,
				rir: 1,
			})),
			{ minimal: true },
			2.5,
			false,
			today
		).map((r) => [r.weight, r.reps]);
	expect(plan([22.5, 20, 20])).toEqual([
		[22.5, 12],
		[22.5, 8],
		[20, 12],
	]);
	expect(plan([22.5, 22.5, 20])[2]).toEqual([22.5, 8]);
	expect(plan([22.5, 20, 20], 10)[1]).toEqual([20, 12]);
	expect(plan([30, 20, 20])[1]).toEqual([20, 12]);
});

it('keeps priority until a comparable working set and preserves the saved order', () => {
	const name = exercises[1].name;
	const priority = {
		name,
		gym: 'Home gym',
		unit: 'Logged kg',
		created: '2026-12-21T08:00:00.000Z',
		before: 'a',
	};
	const before = {
		...sets[0],
		id: 'a',
		exercise_name: name,
		completed_at: '2026-12-14T08:00:00.000Z',
	};
	const after = { ...before, id: 'b', session_id: 'new', completed_at: '2026-12-22T08:00:00.000Z' };
	const p = { priority };
	expect(priorityState(p, [before])?.active).toBe(name);
	expect(priorityState({ ...p, gym: 'Elsewhere' }, [before, after])?.paused).toBe(true);
	expect(
		priorityState(
			{ ...p, tags: { b: { gym: 'Home gym', unit: 'Logged kg', side: 'Left', kind: 'Working' } } },
			[before, after]
		)?.active
	).toBe(name);
	expect(priorityState(p, [after, before])).toMatchObject({ before, after, active: undefined });
	const original = exercises[0];
	expect(prioritize(exercises, name)[0]).toBe(exercises[1]);
	expect(exercises[0]).toBe(original);
});

it('applies scaled 87.5% load during deload even when fatigued or at RIR limit', () => {
	const heavyEx = {
		exerciseName: sets[0].exercise_name,
		targetRepRange: '8-12',
		targetSets: 3,
		sets: [0, 1, 2].map((i) => ({ id: String(i), reps: 10, weightKg: 80, completed: false })),
	} as ActiveExerciseDraft;
	const history = [0, 1, 2].map((i) => ({
		...sets[0],
		id: 'dl-' + i,
		set_number: i + 1,
		weight_kg: 80,
		reps: 10,
		rir: 0,
	}));
	const plan = prescription(
		heavyEx,
		history,
		{ diary: { '2026-12-14': { energy: 1, soreness: 5, motivation: 1, note: '' } } },
		2.5,
		false,
		today,
		{ isDeload: true, targetRir: 3.5 }
	);
	expect(plan.every((r) => r.apply)).toBe(true);
	expect(plan[0].weight).toBe(70);
	expect(plan[0].targetRir).toBe(3.5);
});
