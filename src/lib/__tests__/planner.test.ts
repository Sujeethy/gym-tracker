import { it, expect } from 'vitest';
import { buildMyProgramSeed } from '../myProgramSeed';
import { planned, upcoming, personalBest, progression } from '../planner';
import type { ActiveExerciseDraft } from '../../types/domain';
import { LOCAL_USER_ID } from '../db';
import { readSnapshot } from '../restore';

const seed = buildMyProgramSeed(LOCAL_USER_ID);
const days = seed.splits;
it('anchors the original numbered split to Monday in local time, including at week boundaries', () => {
	const names = Array.from(
		{ length: 8 },
		(_, i) => planned([...days].reverse(), {}, new Date(2026, 11, 14 + i, 0, 1))?.name ?? 'Rest'
	);
	expect(names).toEqual([
		days[0].name,
		days[1].name,
		'Rest',
		days[2].name,
		days[3].name,
		days[4].name,
		'Rest',
		days[0].name,
	]);
	expect(names[0]).toContain('Chest');
	expect(upcoming(days, {}, new Date(2026, 11, 20, 23, 59))?.day).toBe('2026-12-21');
});
it('date changes win without shifting following weeks, and removed splits fall back safely', () => {
	const schedule = { Monday: days[1].id, '2026-12-14': 'rest', Tuesday: 'missing' };
	expect(planned(days, schedule, new Date(2026, 11, 14))).toBeNull();
	expect(planned(days, schedule, new Date(2026, 11, 21))).toEqual(days[1]);
	expect(planned(days, schedule, new Date(2026, 11, 15))).toEqual(days[1]);
});
it('distinguishes rep and weight records and ignores drafts', () => {
	const ex = {
		targetSets: 1,
		targetRepRange: '8-12',
		sets: [{ completed: true, weightKg: 20, reps: 10 }],
	} as ActiveExerciseDraft;
	const history = [{ ...seed.sets[0], weight_kg: 20, reps: 9 }];
	expect(progression(ex, history)).toContain('20 kg × 10');
	expect(personalBest(ex, history)).toContain('Rep PR');
	ex.sets[0].weightKg = 22.5;
	expect(personalBest(ex, history)).toContain('Weight PR');
	ex.sets[0].completed = false;
	expect(personalBest(ex, history)).toBeNull();
});
it('validates legacy backup ownership and session references', () => {
	const saved = {
		...seed,
		version: 1,
		exportedAt: new Date().toISOString(),
		checkIns: [],
		activeSession: null,
	};
	expect(readSnapshot(JSON.stringify(saved)).sets).toEqual(seed.sets);
	expect(() => readSnapshot(JSON.stringify({ ...saved, sessions: [] }))).toThrow();
	expect(() =>
		readSnapshot(JSON.stringify({ ...saved, splits: [{ ...days[0], user_id: 'other' }] }))
	).toThrow();
});
