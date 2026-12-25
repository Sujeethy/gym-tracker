import { describe, expect, it } from 'vitest';
import {
	computeMesocycleState,
	computeMuscleLandmarks,
	computeReadiness,
	computeSessionAttribution,
	diagnosePlateaus,
	estimateRir1RM,
	getExerciseStimulusSignal,
} from '../coachingEngine';
import { dayKey } from '../training';
import type {
	ActiveWorkoutSession,
	CheckIn,
	WorkoutSession,
	WorkoutSet,
} from '../../types/domain';
import type { Profile } from '../athlete';

const uid = 'u1';
const today = new Date('2026-12-25T12:00:00');

function makeSession(id: string, daysAgo: number, opts?: Partial<WorkoutSession>): WorkoutSession {
	const d = dayKey(today, -daysAgo);
	return {
		id,
		user_id: uid,
		split_id: 'sp-push',
		split_name: 'Push',
		started_at: `${d}T10:00:00.000Z`,
		ended_at: `${d}T11:00:00.000Z`,
		total_duration_sec: 3600,
		total_rest_drift_sec: 120,
		session_note: '',
		synced_at: null,
		...opts,
	};
}

function makeSet(
	id: string,
	sessionId: string,
	daysAgo: number,
	exerciseName: string,
	weightKg: number,
	reps: number,
	opts?: Partial<WorkoutSet>
): WorkoutSet {
	const d = dayKey(today, -daysAgo);
	return {
		id,
		user_id: uid,
		session_id: sessionId,
		exercise_name: exerciseName,
		set_number: 1,
		weight_kg: weightKg,
		reps,
		rir: 1,
		target_rest_sec: 120,
		actual_rest_sec: 125,
		swapped_for: null,
		swap_reason: null,
		note: null,
		completed_at: `${d}T10:20:00.000Z`,
		...opts,
	};
}

describe('coachingEngine', () => {
	it('computes RIR-adjusted Epley 1RM accurately', () => {
		expect(estimateRir1RM(0, 10, 2)).toBe(0);
		expect(estimateRir1RM(100, 5, 0)).toBe(116.7);
		expect(estimateRir1RM(100, 5, 2)).toBeGreaterThan(estimateRir1RM(100, 5, 0));
		expect(estimateRir1RM(100, 5, 9)).toBe(estimateRir1RM(100, 5, 5));
	});

	it('scores readiness and recommends deload under high fatigue or declining lifts', () => {
		const checks: CheckIn[] = [0, 1, 2].map((d) => ({
			id: `${uid}:${dayKey(today, -d)}`,
			user_id: uid,
			day: dayKey(today, -d),
			kg: 78,
			waist_cm: null,
			protein_g: 160,
			calories: 2800,
			sleep_hours: 5.5,
		}));
		const p: Profile = {
			diary: {
				[dayKey(today)]: { energy: 1, soreness: 5, motivation: 2, joints: 2, note: 'Beat up' },
			},
		};
		const sessions = [
			makeSession('s1', 2, { total_rest_drift_sec: 900 }),
			makeSession('s2', 5, { total_rest_drift_sec: 800 }),
		];
		const sets = Array.from({ length: 10 }, (_, i) =>
			makeSet(`st-${i}`, 's1', 2, 'Bench Press', 80, 8, { rir: 0 })
		);
		const readiness = computeReadiness(sessions, sets, checks, p, today);
		expect(readiness.score).toBeLessThan(55);
		expect(readiness.tier).toBe('Fatigued');
		expect(readiness.deloadRecommended).toBe(true);
	});

	it('ramps mesocycle RIR across weeks and triggers scheduled deload', () => {
		const baseReadiness = computeReadiness([], [], [], {}, today);
		const wk1: Profile = {
			block: {
				start: dayKey(today, -1),
				weeks: 5,
				goal: 20,
				lift: 'Bench Press',
				notes: '',
				light: true,
				type: 'hypertrophy',
			},
		};
		expect(computeMesocycleState(wk1, today, baseReadiness)).toMatchObject({
			week: 1,
			targetRir: 3,
			isDeload: false,
		});

		const deload: Profile = {
			block: {
				...wk1.block!,
				start: dayKey(today, -30),
			},
		};
		expect(computeMesocycleState(deload, today, baseReadiness)).toMatchObject({
			week: 5,
			isDeload: true,
			scheduledDeload: true,
			volumeMultiplier: 0.55,
			loadMultiplier: 0.875,
		});
	});

	it('computes MEV/MAV/MRV landmarks and fractional supporting-set stimulus', () => {
		const sessions = [makeSession('s1', 1)];
		const sets = [
			...Array.from({ length: 10 }, (_, i) =>
				makeSet(`bp-${i}`, 's1', 1, 'Bench Press', 80, 10)
			),
		];
		const { rows, symmetry } = computeMuscleLandmarks(sessions, sets, {}, today, 7);
		const chest = rows.find((r) => r.name === 'Chest')!;
		const triceps = rows.find((r) => r.name === 'Triceps')!;
		expect(chest.direct).toBe(10);
		expect(chest.zone).toBe('Productive MAV');
		expect(triceps.support).toBe(10);
		expect(triceps.effectiveSets).toBe(5);
		expect(symmetry.pushSets).toBeGreaterThan(0);
	});

	it('diagnoses stalled lifts with actionable coaching interventions', () => {
		const sessions = [makeSession('s1', 14), makeSession('s2', 7), makeSession('s3', 1)];
		const sets = [
			makeSet('a', 's1', 14, 'Lat Pulldown', 60, 10, { rir: 1 }),
			makeSet('b', 's2', 7, 'Lat Pulldown', 60, 10, { rir: 1 }),
			makeSet('c', 's3', 1, 'Lat Pulldown', 60, 10, { rir: 1 }),
		];
		const plateaus = diagnosePlateaus(sessions, sets, {}, today);
		expect(plateaus).toHaveLength(1);
		expect(plateaus[0].exerciseName).toBe('Lat Pulldown');
		expect(plateaus[0].recommendations.map((r) => r.kind)).toEqual([
			'reset',
			'swap',
			'volume',
			'deload',
		]);
	});

	it('attributes overload, volume delta, and rest discipline for finished sessions', () => {
		const pastSessions = [makeSession('old', 7)];
		const pastSets = [makeSet('p1', 'old', 7, 'Bench Press', 80, 8, { rir: 1 })];
		const active: ActiveWorkoutSession = {
			id: 'current',
			sessionId: 'new',
			userId: uid,
			splitId: 'sp-push',
			splitName: 'Push',
			startedAt: `${dayKey(today)}T10:00:00.000Z`,
			restTimer: { startedAt: null, targetSec: 120, exerciseName: '', alerted: false, muted: false },
			exercises: [
				{
					id: 'ex1',
					splitExerciseId: null,
					exerciseName: 'Bench Press',
					plannedExerciseName: 'Bench Press',
					targetSets: 1,
					targetRepRange: '8-10',
					targetRestSec: 120,
					backups: [],
					notes: '',
					swappedFor: null,
					swapReason: null,
					sets: [
						{
							id: 'n1',
							setNumber: 1,
							weightKg: 82.5,
							reps: 8,
							rir: 1,
							lastWeightKg: 80,
							lastReps: 8,
							completed: true,
							completedAt: `${dayKey(today)}T10:15:00.000Z`,
							actualRestSec: 120,
							note: '',
						},
					],
				},
			],
		};
		const attr = computeSessionAttribution(active, pastSessions, pastSets, {});
		expect(attr.overloadedLifts).toBe(1);
		expect(attr.comparableLifts).toBe(1);
		expect(attr.volumeDeltaPct).toBeGreaterThan(0);
		expect(attr.restDisciplinePct).toBe(100);
		expect(attr.prs).toHaveLength(1);
	});

	it('marks completed mesocycles inactive without locking into deload', () => {
		const baseReadiness = computeReadiness([], [], [], {}, today);
		const finished: Profile = {
			block: {
				start: dayKey(today, -40),
				weeks: 5,
				goal: 20,
				lift: 'V-taper',
				notes: '',
				light: true,
				type: 'hypertrophy',
				deloadWeek: 5,
			},
		};
		expect(computeMesocycleState(finished, today, baseReadiness)).toMatchObject({
			active: false,
			completed: true,
			isDeload: false,
			label: 'Mesocycle Complete',
		});
	});

	it('activates immediate deload when deloadUntil covers today', () => {
		const baseReadiness = computeReadiness([], [], [], {}, today);
		const withoutBlock: Profile = { deloadUntil: dayKey(today, 3) };
		expect(computeMesocycleState(withoutBlock, today, baseReadiness)).toMatchObject({
			isDeload: true,
			scheduledDeload: true,
			volumeMultiplier: 0.55,
			loadMultiplier: 0.875,
		});

		const inWeek1: Profile = {
			deloadUntil: dayKey(today, 3),
			block: {
				start: dayKey(today, -1),
				weeks: 5,
				goal: 20,
				lift: 'Upper',
				notes: '',
				light: false,
				type: 'hypertrophy',
				deloadWeek: 5,
			},
		};
		expect(computeMesocycleState(inWeek1, today, baseReadiness)).toMatchObject({
			week: 1,
			isDeload: true,
			scheduledDeload: true,
			volumeMultiplier: 0.55,
			loadMultiplier: 0.875,
		});
	});

	it('flags joint pain and 2x low pump streaks from stimulusLog', () => {
		const painProfile: Profile = {
			stimulusLog: {
				's1:Bench Press': { pump: 2, joints: 1, day: dayKey(today, -2) },
			},
		};
		expect(getExerciseStimulusSignal(painProfile, 'Bench Press', today)).toMatchObject({
			jointPain: true,
			jointWarning: true,
		});

		const lowPumpProfile: Profile = {
			stimulusLog: {
				's1:Bench Press': { pump: 1, joints: 3, day: dayKey(today, -7) },
				's2:Bench Press': { pump: 1, joints: 3, day: dayKey(today, -1) },
			},
		};
		expect(getExerciseStimulusSignal(lowPumpProfile, 'Bench Press', today)).toMatchObject({
			lowStimulusStreak: true,
			jointWarning: false,
		});
	});
});
