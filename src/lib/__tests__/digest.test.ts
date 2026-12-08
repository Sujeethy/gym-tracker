import { describe, expect, it } from 'vitest';
import {
	buildCompactDigest,
	buildRecentSummaryFromLocal,
	estimateTokens,
} from '../digest';
import type { Split, SplitExercise, WorkoutSession, WorkoutSet } from '../../types/domain';

describe('digest', () => {
	it('aggregates last 28 days of sets into compact pipe-delimited strings and CSV', () => {
		const nowMs = new Date('2026-12-08T12:00:00Z').getTime();

		const splits: Split[] = [
			{
				id: 'sp1',
				user_id: 'u1',
				name: 'Push',
				sort_order: 0,
				is_active: true,
				updated_at: '2026-12-01T00:00:00Z',
			},
		];

		const exercises: SplitExercise[] = [
			{
				id: 'ex1',
				user_id: 'u1',
				split_id: 'sp1',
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

		const sessions: WorkoutSession[] = [
			{
				id: 'sess-recent',
				user_id: 'u1',
				split_id: 'sp1',
				split_name: 'Push',
				started_at: '2026-12-06T10:00:00Z',
				ended_at: '2026-12-06T10:45:00Z',
				total_duration_sec: 2700,
				total_rest_drift_sec: 30,
				session_note: '',
				synced_at: null,
			},
			{
				id: 'sess-old',
				user_id: 'u1',
				split_id: 'sp1',
				split_name: 'Push',
				started_at: '2026-10-01T10:00:00Z',
				ended_at: '2026-10-01T10:45:00Z',
				total_duration_sec: 2700,
				total_rest_drift_sec: 0,
				session_note: '',
				synced_at: null,
			},
		];

		const sets: WorkoutSet[] = [
			{
				id: 'w1',
				user_id: 'u1',
				session_id: 'sess-recent',
				exercise_name: 'Machine Chest Press',
				set_number: 1,
				weight_kg: 17.5,
				reps: 10,
				rir: null,
				target_rest_sec: 180,
				actual_rest_sec: null,
				swapped_for: 'Incline Dumbbell Press',
				swap_reason: 'busy',
				note: 'bench taken',
				completed_at: '2026-12-06T10:05:00Z',
			},
			{
				id: 'w2',
				user_id: 'u1',
				session_id: 'sess-recent',
				exercise_name: 'Machine Chest Press',
				set_number: 2,
				weight_kg: 17.5,
				reps: 9,
				rir: null,
				target_rest_sec: 180,
				actual_rest_sec: 195,
				swapped_for: 'Incline Dumbbell Press',
				swap_reason: 'busy',
				note: null,
				completed_at: '2026-12-06T10:09:00Z',
			},
			{
				id: 'w-old',
				user_id: 'u1',
				session_id: 'sess-old',
				exercise_name: 'Incline Dumbbell Press',
				set_number: 1,
				weight_kg: 15,
				reps: 10,
				rir: null,
				target_rest_sec: 180,
				actual_rest_sec: null,
				swapped_for: null,
				swap_reason: null,
				note: null,
				completed_at: '2026-10-01T10:05:00Z',
			},
		];

		const rows = buildRecentSummaryFromLocal(sessions, sets, nowMs);
		expect(rows).toHaveLength(1);
		expect(rows[0].sets_compact).toBe('17.5x10|17.5x9');
		expect(rows[0].avg_rest_s).toBe(195);
		expect(rows[0].rest_drift_s).toBe(15);
		expect(rows[0].swapped_for).toBe('Incline Dumbbell Press');

		const digest = buildCompactDigest(splits, exercises, rows);
		expect(digest).toContain('date,split,exercise,sets,target_rest_s,avg_rest_s,swapped_for,note');
		expect(digest).toContain(
			'2026-12-06,Push,Machine Chest Press,17.5x10|17.5x9,180,195,Incline Dumbbell Press,bench taken'
		);
		expect(estimateTokens(digest)).toBeLessThan(1500);
	});
});
