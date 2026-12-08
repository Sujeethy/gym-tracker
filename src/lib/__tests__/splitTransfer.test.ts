import { describe, expect, it } from 'vitest';
import { parseImportedSplits, serializeSplitsForExport } from '../splitTransfer';
import type { Split, SplitExercise } from '../../types/domain';

describe('splitTransfer', () => {
	it('serializes active splits and re-imports modified JSON cleanly', () => {
		const splits: Split[] = [
			{
				id: 's1',
				user_id: 'u1',
				name: 'Push',
				sort_order: 0,
				is_active: true,
				updated_at: '2026-12-08T00:00:00Z',
			},
			{
				id: 's2',
				user_id: 'u1',
				name: 'Archived Old',
				sort_order: 1,
				is_active: false,
				updated_at: '2026-12-08T00:00:00Z',
			},
		];

		const exercises: SplitExercise[] = [
			{
				id: 'e1',
				user_id: 'u1',
				split_id: 's1',
				name: 'Incline Smith Machine Press',
				sort_order: 0,
				target_sets: 3,
				target_rep_range: '8-12',
				target_rest_sec: 150,
				backups: ['Incline Dumbbell Press'],
				notes: 'WU: Empty bar x10 (60s)',
				is_active: true,
			},
		];

		const json = serializeSplitsForExport(splits, exercises);
		expect(json).not.toContain('Archived Old');
		expect(json).not.toContain('u1');

		const fenced = `\`\`\`json\n${json}\n\`\`\``;
		const parsed = parseImportedSplits(fenced);
		expect(parsed.ok).toBe(true);
		if (parsed.ok) {
			expect(parsed.data.splits).toHaveLength(1);
			expect(parsed.data.splits[0].exercises[0].name).toBe('Incline Smith Machine Press');
		}
	});

	it('rejects invalid JSON or empty splits array', () => {
		const badJson = parseImportedSplits('{oops');
		expect(badJson.ok).toBe(false);

		const emptySplits = parseImportedSplits(JSON.stringify({ version: 1, splits: [] }));
		expect(emptySplits.ok).toBe(false);
	});
});
