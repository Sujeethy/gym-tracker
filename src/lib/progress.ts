import type { WorkoutSession, WorkoutSet } from '../types/domain';
import { group, type Profile } from './athlete';
import { estimateRir1RM } from './coachingEngine';

export interface ExerciseDayEntry {
	sessionId: string;
	date: string;
	startedAt: string;
	splitName: string;
	setsCompact: string;
	topWeightKg: number;
	topSetReps: number;
	totalReps: number;
	totalVolumeKg: number;
	est1RM: number;
	estRir1RM: number;
	swappedFor: string | null;
}

export type ProgressTrend = 'up' | 'down' | 'same' | 'new';

export interface ExerciseProgressSummary {
	key: string;
	exerciseName: string;
	sessionCount: number;
	bestWeightKg: number;
	bestWeightReps: number;
	bestEst1RM: number;
	latest: ExerciseDayEntry;
	previous: ExerciseDayEntry | null;
	deltaWeightKg: number;
	deltaReps: number;
	deltaEst1RM: number;
	deltaEst1RMPct: number;
	trend: ProgressTrend;
	entries: ExerciseDayEntry[];
}

export interface OverallProgressStats {
	totalSessions: number;
	uniqueExercises: number;
	totalSets: number;
	totalVolumeKg: number;
}

function formatWeight(w: number): string {
	return Number.isInteger(w) ? String(w) : String(Math.round(w * 100) / 100);
}

export function estimate1RM(weightKg: number, reps: number): number {
	if (weightKg <= 0 || reps <= 0) return 0;
	if (reps === 1) return Math.round(weightKg * 10) / 10;
	return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export function buildOverallProgressStats(
	sessions: WorkoutSession[],
	sets: WorkoutSet[]
): OverallProgressStats {
	const uniqueNames = new Set(sets.map((s) => s.exercise_name.trim().toLowerCase()));
	const totalVolumeKg = sets.reduce((sum, s) => sum + s.weight_kg * s.reps, 0);

	return {
		totalSessions: sessions.length,
		uniqueExercises: uniqueNames.size,
		totalSets: sets.length,
		totalVolumeKg: Math.round(totalVolumeKg),
	};
}

export function buildExerciseProgressList(
	sessions: WorkoutSession[],
	sets: WorkoutSet[],
	profile?: Profile
): ExerciseProgressSummary[] {
	const sessionMap = new Map(sessions.map((s) => [s.id, s]));

	const exerciseMap = new Map<
		string,
		{
			displayName: string;
			bySession: Map<string, WorkoutSet[]>;
		}
	>();

	for (const s of sets) {
		const session = sessionMap.get(s.session_id);
		if (!session) continue;

		const key = profile ? group(profile, s) : s.exercise_name.trim().toLowerCase();
		let exGroup = exerciseMap.get(key);
		if (!exGroup) {
			const tag = profile?.tags?.[s.id];
			const suffix =
				profile && tag && (tag.gym !== (profile.gym || 'Home gym') || tag.side !== 'Both')
					? ` · ${tag.gym}${tag.side !== 'Both' ? ` (${tag.side})` : ''}`
					: '';
			exGroup = {
				displayName: s.exercise_name.trim() + suffix,
				bySession: new Map(),
			};
			exerciseMap.set(key, exGroup);
		}

		const list = exGroup.bySession.get(session.id) ?? [];
		list.push(s);
		exGroup.bySession.set(session.id, list);
	}

	const summaries: ExerciseProgressSummary[] = [];

	for (const [key, exGroup] of exerciseMap.entries()) {
		const entries: ExerciseDayEntry[] = [];

		for (const [sessionId, sessionSets] of exGroup.bySession.entries()) {
			const session = sessionMap.get(sessionId);
			if (!session) continue;

			const sortedSets = [...sessionSets].sort((a, b) => a.set_number - b.set_number);
			const setsCompact = sortedSets
				.map((st) => `${formatWeight(st.weight_kg)}×${st.reps}`)
				.join(' | ');

			let topWeightKg = 0;
			let topSetReps = 0;
			let totalReps = 0;
			let totalVolumeKg = 0;
			let maxEst1RM = 0;
			let maxEstRir1RM = 0;

			for (const st of sortedSets) {
				totalReps += st.reps;
				totalVolumeKg += st.weight_kg * st.reps;
				const rm = estimate1RM(st.weight_kg, st.reps);
				const rirRm = estimateRir1RM(st.weight_kg, st.reps, st.rir);
				if (rm > maxEst1RM) maxEst1RM = rm;
				if (rirRm > maxEstRir1RM) maxEstRir1RM = rirRm;

				if (
					st.weight_kg > topWeightKg ||
					(st.weight_kg === topWeightKg && st.reps > topSetReps)
				) {
					topWeightKg = st.weight_kg;
					topSetReps = st.reps;
				}
			}

			const swappedFor = sortedSets.find((st) => st.swapped_for)?.swapped_for ?? null;

			entries.push({
				sessionId,
				date: session.started_at.slice(0, 10),
				startedAt: session.started_at,
				splitName: session.split_name,
				setsCompact,
				topWeightKg,
				topSetReps,
				totalReps,
				totalVolumeKg: Math.round(totalVolumeKg * 10) / 10,
				est1RM: maxEst1RM,
				estRir1RM: maxEstRir1RM,
				swappedFor,
			});
		}

		if (entries.length === 0) continue;

		entries.sort((a, b) => b.startedAt.localeCompare(a.startedAt));

		const latest = entries[0];
		const previous = entries[1] ?? null;

		let bestWeightKg = 0;
		let bestWeightReps = 0;
		let bestEst1RM = 0;

		for (const e of entries) {
			if (
				e.topWeightKg > bestWeightKg ||
				(e.topWeightKg === bestWeightKg && e.topSetReps > bestWeightReps)
			) {
				bestWeightKg = e.topWeightKg;
				bestWeightReps = e.topSetReps;
			}
			if (e.est1RM > bestEst1RM) {
				bestEst1RM = e.est1RM;
			}
		}

		const deltaWeightKg = previous
			? Math.round((latest.topWeightKg - previous.topWeightKg) * 100) / 100
			: 0;
		const deltaReps = previous ? latest.totalReps - previous.totalReps : 0;
		const deltaEst1RM = previous ? Math.round((latest.est1RM - previous.est1RM) * 10) / 10 : 0;
		const deltaEst1RMPct =
			previous && previous.est1RM > 0
				? Math.round(((latest.est1RM - previous.est1RM) / previous.est1RM) * 1000) / 10
				: 0;

		let trend: ProgressTrend = 'new';
		if (previous) {
			if (latest.est1RM > 0 && previous.est1RM > 0) {
				if (deltaEst1RM > 0.05) trend = 'up';
				else if (deltaEst1RM < -0.05) trend = 'down';
				else trend = 'same';
			} else if (deltaReps > 0) {
				trend = 'up';
			} else if (deltaReps < 0) {
				trend = 'down';
			} else {
				trend = 'same';
			}
		}

		summaries.push({
			key,
			exerciseName: exGroup.displayName,
			sessionCount: entries.length,
			bestWeightKg,
			bestWeightReps,
			bestEst1RM,
			latest,
			previous,
			deltaWeightKg,
			deltaReps,
			deltaEst1RM,
			deltaEst1RMPct,
			trend,
			entries,
		});
	}

	summaries.sort((a, b) => b.latest.startedAt.localeCompare(a.latest.startedAt));
	return summaries;
}
