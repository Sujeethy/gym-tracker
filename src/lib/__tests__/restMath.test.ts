import { describe, expect, it } from 'vitest';
import {
	computeElapsedSec,
	computeSessionSummary,
	computeSetRestDrift,
	formatHumanDuration,
	formatMmSs,
	getRestPhase,
} from '../restMath';
import type { ActiveExerciseDraft } from '../../types/domain';

describe('restMath', () => {
	it('computes timestamp-based elapsed seconds accurately', () => {
		expect(computeElapsedSec(null, 5000)).toBe(0);
		expect(computeElapsedSec(1000, 1000)).toBe(0);
		expect(computeElapsedSec(1000, 91_500)).toBe(90);
		expect(computeElapsedSec(5000, 1000)).toBe(0);
	});

	it('classifies green (under), amber (target), and red (drift > +45s) phases', () => {
		expect(getRestPhase(0, 120)).toBe('under');
		expect(getRestPhase(119, 120)).toBe('under');
		expect(getRestPhase(120, 120)).toBe('target');
		expect(getRestPhase(165, 120)).toBe('target');
		expect(getRestPhase(166, 120)).toBe('drift');
	});

	it('computes per-set rest drift only when exceeding target', () => {
		expect(computeSetRestDrift(null, 120)).toBe(0);
		expect(computeSetRestDrift(90, 120)).toBe(0);
		expect(computeSetRestDrift(120, 120)).toBe(0);
		expect(computeSetRestDrift(185, 120)).toBe(65);
	});

	it('computes session duration, volume, completed sets, and total rest drift', () => {
		const exercises: ActiveExerciseDraft[] = [
			{
				id: 'e1',
				splitExerciseId: 'se1',
				exerciseName: 'Incline DB Press',
				plannedExerciseName: 'Incline DB Press',
				targetSets: 2,
				targetRepRange: '8-10',
				targetRestSec: 180,
				backups: [],
				notes: '',
				swappedFor: null,
				swapReason: null,
				sets: [
					{
						id: 's1',
						setNumber: 1,
						weightKg: 25,
						reps: 10,
						rir: null,
						lastWeightKg: null,
						lastReps: null,
						completed: true,
						completedAt: '2026-12-08T10:05:00Z',
						actualRestSec: null,
						note: '',
					},
					{
						id: 's2',
						setNumber: 2,
						weightKg: 25,
						reps: 9,
						rir: null,
						lastWeightKg: null,
						lastReps: null,
						completed: true,
						completedAt: '2026-12-08T10:09:00Z',
						actualRestSec: 240,
						note: '',
					},
					{
						id: 's3',
						setNumber: 3,
						weightKg: 25,
						reps: 8,
						rir: null,
						lastWeightKg: null,
						lastReps: null,
						completed: false,
						completedAt: null,
						actualRestSec: null,
						note: '',
					},
				],
			},
		];

		const summary = computeSessionSummary(
			'2026-12-08T10:00:00Z',
			'2026-12-08T10:35:00Z',
			exercises
		);

		expect(summary.totalDurationSec).toBe(2100);
		expect(summary.totalVolumeKg).toBe(475);
		expect(summary.completedSetsCount).toBe(2);
		expect(summary.totalRestDriftSec).toBe(60);
	});

	it('formats mm:ss and human duration strings', () => {
		expect(formatMmSs(95)).toBe('1:35');
		expect(formatHumanDuration(380)).toBe('6m 20s');
		expect(formatHumanDuration(3660)).toBe('1h 1m');
	});
});
