import { it, expect } from 'vitest';
import type { ActiveWorkoutSession, SplitExercise } from '../../types/domain';
import { refreshWarmups } from '../refreshWarmups';
const row = {
	id: 'lift',
	user_id: 'u',
	split_id: 's',
	is_active: true,
	name: 'Fly',
	notes:
		'WU: Thoracic extension x10 (15s), Wall slide x12 (15s), Face pull x15 (15s), Cable ER x12 (15s) | Feeler: light | Cue | Prep',
} as SplitExercise;
function fixture() {
	return {
		userId: 'u',
		splitId: 's',
		exercises: [
			{
				splitExerciseId: 'lift',
				exerciseName: 'Fly',
				notes: 'Cue',
				sets: [{ weightKg: 27.5, completed: false }],
				warmups: [
					{ label: 'WU 1', prescription: 'Face pull x12', completed: false },
					{ label: 'WU 2', prescription: 'Ext rot x10', completed: false },
					{ label: 'Feeler', prescription: 'light', completed: false },
				],
			},
		],
	} as ActiveWorkoutSession;
}
it('updates open warmups once and preserves the feeler and working sets', () => {
	const before = fixture(),
		after = refreshWarmups(before, [row]),
		ex = after.exercises[0];
	expect(ex.warmups).toHaveLength(5);
	expect(ex.warmups?.[0].targetRestSec).toBe(15);
	expect(ex.warmups?.[4]).toBe(before.exercises[0].warmups?.[2]);
	expect(ex.sets).toBe(before.exercises[0].sets);
	expect(ex.notes).toBe('Cue | Prep');
	expect(refreshWarmups(after, [row])).toBe(after);
});
it('protects started exercises, swaps and other users', () => {
	const session = fixture(),
		ex = session.exercises[0];
	expect(refreshWarmups(session, [{ ...row, user_id: 'other' }])).toBe(session);
	ex.warmups![0].completed = true;
	expect(refreshWarmups(session, [row])).toBe(session);
	ex.warmups![0].completed = false;
	ex.sets[0].completed = true;
	expect(refreshWarmups(session, [row])).toBe(session);
	ex.sets[0].completed = false;
	ex.swappedFor = 'Other';
	expect(refreshWarmups(session, [row])).toBe(session);
});
