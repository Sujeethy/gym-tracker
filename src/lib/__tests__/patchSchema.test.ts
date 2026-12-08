import { describe, expect, it } from 'vitest';
import { computePatchPreview } from '../patchSchema';
import type { Split, SplitExercise } from '../../types/domain';

const SPLITS: Split[] = [
	{
		id: 'sp-push',
		user_id: 'u1',
		name: 'Push',
		sort_order: 0,
		is_active: true,
		updated_at: '2026-12-01T00:00:00Z',
	},
];

const EXERCISES: SplitExercise[] = [
	{
		id: 'ex-1',
		user_id: 'u1',
		split_id: 'sp-push',
		name: 'Incline Dumbbell Press',
		sort_order: 0,
		target_sets: 3,
		target_rep_range: '8-10',
		target_rest_sec: 180,
		backups: ['Machine Chest Press'],
		notes: '',
		is_active: true,
	},
];

describe('patchSchema', () => {
	it('validates and builds before/after diffs for swap, update, add, and remove ops', () => {
		const raw = JSON.stringify({
			version: 1,
			reason: 'Shoulder tweak adjustment',
			ops: [
				{
					op: 'swap_exercise',
					split: 'push',
					target_exercise: 'incline dumbbell press',
					new_exercise: 'Machine Chest Press',
					target_rest_sec: 150,
				},
				{
					op: 'add_exercise',
					split: 'Push',
					exercise: 'Cable Lateral Raise',
					target_sets: 4,
					target_rep_range: '12-15',
					target_rest_sec: 90,
				},
			],
		});

		const res = computePatchPreview(raw, SPLITS, EXERCISES, 'u1');
		expect(res.ok).toBe(true);
		expect(res.errors).toEqual([]);
		expect(res.diffs).toHaveLength(2);
		expect(res.diffs[0].before).toContain('Incline Dumbbell Press');
		expect(res.diffs[0].after).toContain('Machine Chest Press');
		expect(res.diffs[0].after).toContain('150s rest');
		expect(res.upserts).toHaveLength(2);
	});

	it('rejects malformed JSON and missing split/exercise targets cleanly', () => {
		const badJson = computePatchPreview('{not valid json', SPLITS, EXERCISES, 'u1');
		expect(badJson.ok).toBe(false);
		expect(badJson.errors[0]).toContain('Invalid JSON');

		const missingTarget = computePatchPreview(
			JSON.stringify({
				version: 1,
				ops: [
					{
						op: 'remove_exercise',
						split: 'Pull',
						exercise: 'Lat Pulldown',
					},
				],
			}),
			SPLITS,
			EXERCISES,
			'u1'
		);
		expect(missingTarget.ok).toBe(false);
		expect(missingTarget.errors[0]).toContain('Split "Pull" not found');
	});
});
