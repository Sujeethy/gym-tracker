import { describe, expect, it } from 'vitest';
import { buildMyProgramSeed } from '../myProgramSeed';

describe('myProgramSeed', () => {
	it('builds all 5 days with exact working set totals and baseline logs', () => {
		const seed = buildMyProgramSeed('user-1');

		expect(seed.splits).toHaveLength(5);
		expect(seed.sessions).toHaveLength(5);

		// Expected working sets per day: Day 1=19, Day 2=20, Day 4=19, Day 5=16, Day 6=19
		const setsPerDay = seed.splits.map((sp) =>
			seed.exercises
				.filter((e) => e.split_id === sp.id)
				.reduce((acc, e) => acc + e.target_sets, 0)
		);
		expect(setsPerDay).toEqual([19, 20, 19, 16, 19]);

		// Total baseline sets logged should match total target sets (93)
		expect(seed.sets).toHaveLength(93);

		// Every exercise must have valid rest and positive target sets
		for (const ex of seed.exercises) {
			expect(ex.target_sets).toBeGreaterThan(0);
			expect(ex.target_rest_sec).toBeGreaterThan(0);
			expect(ex.backups.length).toBeGreaterThan(0);
		}
	});
});
