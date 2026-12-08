import type { ActiveExerciseDraft } from '../types/domain';

export type RestPhase = 'under' | 'target' | 'drift';

export function computeElapsedSec(startedAtMs: number | null, nowMs: number): number {
	if (startedAtMs === null) return 0;
	return Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
}

export function getRestPhase(elapsedSec: number, targetSec: number): RestPhase {
	if (elapsedSec < targetSec) return 'under';
	if (elapsedSec <= targetSec + 45) return 'target';
	return 'drift';
}

export function computeSetRestDrift(
	actualRestSec: number | null,
	targetRestSec: number
): number {
	if (actualRestSec === null) return 0;
	return Math.max(0, actualRestSec - targetRestSec);
}

export interface SessionSummaryMetrics {
	totalDurationSec: number;
	totalVolumeKg: number;
	completedSetsCount: number;
	totalRestDriftSec: number;
}

export function computeSessionSummary(
	startedAtIso: string,
	endedAtIso: string,
	exercises: ActiveExerciseDraft[]
): SessionSummaryMetrics {
	const startMs = new Date(startedAtIso).getTime();
	const endMs = new Date(endedAtIso).getTime();
	const totalDurationSec = Math.max(0, Math.floor((endMs - startMs) / 1000));

	let totalVolumeKg = 0;
	let completedSetsCount = 0;
	let totalRestDriftSec = 0;

	for (const ex of exercises) {
		for (const s of ex.sets) {
			if (!s.completed) continue;
			completedSetsCount += 1;
			totalVolumeKg += s.weightKg * s.reps;
			totalRestDriftSec += computeSetRestDrift(s.actualRestSec, ex.targetRestSec);
		}
	}

	return {
		totalDurationSec,
		totalVolumeKg: Math.round(totalVolumeKg * 10) / 10,
		completedSetsCount,
		totalRestDriftSec,
	};
}

export function formatMmSs(totalSec: number): string {
	const clamped = Math.max(0, Math.floor(totalSec));
	const mins = Math.floor(clamped / 60);
	const secs = clamped % 60;
	return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatHumanDuration(totalSec: number): string {
	const clamped = Math.max(0, Math.floor(totalSec));
	const hrs = Math.floor(clamped / 3600);
	const mins = Math.floor((clamped % 3600) / 60);
	const secs = clamped % 60;
	if (hrs > 0) return `${hrs}h ${mins}m`;
	if (mins > 0) return `${mins}m ${secs}s`;
	return `${secs}s`;
}
