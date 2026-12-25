import { describe, expect, it } from 'vitest';
import {
	buildExerciseProgressList,
	buildOverallProgressStats,
	estimate1RM,
} from '../progress';
import type { WorkoutSession, WorkoutSet } from '../../types/domain';

describe('progress', () => {
	it('computes Epley 1RM accurately', () => {
		expect(estimate1RM(0, 10)).toBe(0);
		expect(estimate1RM(60, 1)).toBe(60);
		expect(estimate1RM(60, 10)).toBe(80);
	});

	it('aggregates all-time progression, PRs, trends, and bodyweight lifts', () => {
		const sessions: WorkoutSession[] = [
			{
				id: 'sess-1',
				user_id: 'u1',
				split_id: 'sp1',
				split_name: 'Day 1',
				started_at: '2026-11-10T10:00:00Z',
				ended_at: '2026-11-10T10:50:00Z',
				total_duration_sec: 3000,
				total_rest_drift_sec: 0,
				session_note: '',
				synced_at: null,
			},
			{
				id: 'sess-2',
				user_id: 'u1',
				split_id: 'sp1',
				split_name: 'Day 1',
				started_at: '2026-12-07T10:00:00Z',
				ended_at: '2026-12-07T10:50:00Z',
				total_duration_sec: 3000,
				total_rest_drift_sec: 0,
				session_note: '',
				synced_at: null,
			},
		];

		const sets: WorkoutSet[] = [
			{
				id: 'a1',
				user_id: 'u1',
				session_id: 'sess-1',
				exercise_name: 'Incline Smith Machine Press',
				set_number: 1,
				weight_kg: 15,
				reps: 10,
				rir: null,
				target_rest_sec: 150,
				actual_rest_sec: null,
				swapped_for: null,
				swap_reason: null,
				note: null,
				completed_at: '2026-11-10T10:10:00Z',
			},
			{
				id: 'a2',
				user_id: 'u1',
				session_id: 'sess-2',
				exercise_name: 'Incline Smith Machine Press',
				set_number: 1,
				weight_kg: 17.5,
				reps: 12,
				rir: null,
				target_rest_sec: 150,
				actual_rest_sec: 150,
				swapped_for: null,
				swap_reason: null,
				note: null,
				completed_at: '2026-12-07T10:10:00Z',
			},
			{
				id: 'b1',
				user_id: 'u1',
				session_id: 'sess-1',
				exercise_name: 'Bench Reverse Crunch',
				set_number: 1,
				weight_kg: 0,
				reps: 15,
				rir: null,
				target_rest_sec: 75,
				actual_rest_sec: null,
				swapped_for: null,
				swap_reason: null,
				note: null,
				completed_at: '2026-11-10T10:20:00Z',
			},
			{
				id: 'b2',
				user_id: 'u1',
				session_id: 'sess-2',
				exercise_name: 'Bench Reverse Crunch',
				set_number: 1,
				weight_kg: 0,
				reps: 20,
				rir: null,
				target_rest_sec: 75,
				actual_rest_sec: null,
				swapped_for: null,
				swap_reason: null,
				note: null,
				completed_at: '2026-12-07T10:20:00Z',
			},
		];

		const stats = buildOverallProgressStats(sessions, sets);
		expect(stats.totalSessions).toBe(2);
		expect(stats.uniqueExercises).toBe(2);
		expect(stats.totalSets).toBe(4);
		expect(stats.totalVolumeKg).toBe(360);

		const list = buildExerciseProgressList(sessions, sets);
		expect(list).toHaveLength(2);

		const press = list.find((x) => x.exerciseName === 'Incline Smith Machine Press')!;
		expect(press.sessionCount).toBe(2);
		expect(press.bestWeightKg).toBe(17.5);
		expect(press.bestWeightReps).toBe(12);
		expect(press.deltaWeightKg).toBe(2.5);
		expect(press.trend).toBe('up');
		expect(press.entries[0].date).toBe('2026-12-07');
		expect(press.entries[1].date).toBe('2026-11-10');

		const crunch = list.find((x) => x.exerciseName === 'Bench Reverse Crunch')!;
		expect(crunch.trend).toBe('up');
		expect(crunch.deltaReps).toBe(5);
	});

	it('reports upward trend when lower weight yields a higher estimated 1RM', () => {
		const sessions: WorkoutSession[] = [
			{
				id: 's1',
				user_id: 'u1',
				split_id: 'sp1',
				split_name: 'Push',
				started_at: '2026-12-01T10:00:00Z',
				ended_at: '2026-12-01T11:00:00Z',
				total_duration_sec: 3600,
				total_rest_drift_sec: 0,
				session_note: '',
				synced_at: null,
			},
			{
				id: 's2',
				user_id: 'u1',
				split_id: 'sp1',
				split_name: 'Push',
				started_at: '2026-12-08T10:00:00Z',
				ended_at: '2026-12-08T11:00:00Z',
				total_duration_sec: 3600,
				total_rest_drift_sec: 0,
				session_note: '',
				synced_at: null,
			},
		];
		const sets: WorkoutSet[] = [
			{
				id: 'w1',
				user_id: 'u1',
				session_id: 's1',
				exercise_name: 'Bench Press',
				set_number: 1,
				weight_kg: 100,
				reps: 5, // e1RM = 116.7
				rir: 1,
				target_rest_sec: 180,
				actual_rest_sec: 180,
				swapped_for: null,
				swap_reason: null,
				note: null,
				completed_at: '2026-12-01T10:15:00Z',
			},
			{
				id: 'w2',
				user_id: 'u1',
				session_id: 's2',
				exercise_name: 'Bench Press',
				set_number: 1,
				weight_kg: 95,
				reps: 8, // e1RM = 120.3
				rir: 1,
				target_rest_sec: 180,
				actual_rest_sec: 180,
				swapped_for: null,
				swap_reason: null,
				note: null,
				completed_at: '2026-12-08T10:15:00Z',
			},
		];
		const [bench] = buildExerciseProgressList(sessions, sets);
		expect(bench.trend).toBe('up');
		expect(bench.deltaWeightKg).toBe(-5);
		expect(bench.deltaEst1RM).toBeGreaterThan(0);
	});
});
