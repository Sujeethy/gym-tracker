import type {
	RecentWorkoutSummaryRow,
	Split,
	SplitExercise,
	WorkoutSession,
	WorkoutSet,
} from '../types/domain';

function formatWeight(w: number): string {
	return Number.isInteger(w) ? String(w) : String(Math.round(w * 100) / 100);
}

function csvCell(value: string | number | null | undefined): string {
	if (value === null || value === undefined) return '';
	const s = String(value);
	if (s.includes(',') || s.includes('"') || s.includes('\n')) {
		return `"${s.replace(/"/g, '""')}"`;
	}
	return s;
}

/**
 * Mirrors Postgres `v_recent_workout_summary` locally for offline / un-synced fallback.
 */
export function buildRecentSummaryFromLocal(
	sessions: WorkoutSession[],
	sets: WorkoutSet[],
	nowMs: number = Date.now()
): RecentWorkoutSummaryRow[] {
	const cutoffMs = nowMs - 28 * 24 * 60 * 60 * 1000;
	const recentSessions = sessions
		.filter((s) => new Date(s.started_at).getTime() >= cutoffMs)
		.sort((a, b) => b.started_at.localeCompare(a.started_at));

	const sessionMap = new Map(recentSessions.map((s) => [s.id, s]));
	const groups = new Map<
		string,
		{
			sessionStartedAt: string;
			date: string;
			split: string;
			exercise: string;
			sets: WorkoutSet[];
		}
	>();

	for (const setRow of sets) {
		const session = sessionMap.get(setRow.session_id);
		if (!session) continue;
		const dateStr = session.started_at.slice(0, 10);
		const key = `${session.id}::${setRow.exercise_name}`;
		let group = groups.get(key);
		if (!group) {
			group = {
				sessionStartedAt: session.started_at,
				date: dateStr,
				split: session.split_name,
				exercise: setRow.exercise_name,
				sets: [],
			};
			groups.set(key, group);
		}
		group.sets.push(setRow);
	}

	const orderedGroups = Array.from(groups.values()).sort((a, b) => {
		const sessionCmp = b.sessionStartedAt.localeCompare(a.sessionStartedAt);
		if (sessionCmp !== 0) return sessionCmp;
		const minA = a.sets[0]?.completed_at ?? '';
		const minB = b.sets[0]?.completed_at ?? '';
		return minA.localeCompare(minB);
	});

	return orderedGroups.map((g) => {
		const sortedSets = [...g.sets].sort((a, b) => a.set_number - b.set_number);
		const setsCompact = sortedSets
			.map((s) => `${formatWeight(s.weight_kg)}x${s.reps}`)
			.join('|');

		const targetRestS = Math.max(...sortedSets.map((s) => s.target_rest_sec));
		const actualRests = sortedSets
			.map((s) => s.actual_rest_sec)
			.filter((v): v is number => v !== null);
		const avgRestS =
			actualRests.length > 0
				? Math.round(actualRests.reduce((sum, v) => sum + v, 0) / actualRests.length)
				: null;
		const restDriftS = sortedSets.reduce(
			(sum, s) =>
				sum +
				(s.actual_rest_sec !== null
					? Math.max(0, s.actual_rest_sec - s.target_rest_sec)
					: 0),
			0
		);

		const swappedFor = sortedSets.find((s) => s.swapped_for)?.swapped_for ?? null;
		const notes = Array.from(
			new Set(sortedSets.map((s) => s.note?.trim() ?? '').filter(Boolean))
		).join('; ');

		return {
			date: g.date,
			split: g.split,
			exercise: g.exercise,
			sets_compact: setsCompact,
			target_rest_s: targetRestS,
			avg_rest_s: avgRestS,
			rest_drift_s: restDriftS,
			swapped_for: swappedFor,
			note: notes || null,
		};
	});
}

export function buildCompactDigest(
	splits: Split[],
	exercises: SplitExercise[],
	summaryRows: RecentWorkoutSummaryRow[]
): string {
	const activeSplits = splits
		.filter((s) => s.is_active)
		.sort((a, b) => a.sort_order - b.sort_order);

	const compactSplits = activeSplits.map((s) => ({
		split: s.name,
		ex: exercises
			.filter((e) => e.is_active && e.split_id === s.id)
			.sort((a, b) => a.sort_order - b.sort_order)
			.map((e) => ({
				n: e.name,
				s: `${e.target_sets}x${e.target_rep_range}`,
				r: e.target_rest_sec,
				b: e.backups,
			})),
	}));

	const csvHeader = 'date,split,exercise,sets,target_rest_s,avg_rest_s,swapped_for,note';
	const csvRows = summaryRows.map((row) =>
		[
			csvCell(row.date),
			csvCell(row.split),
			csvCell(row.exercise),
			csvCell(row.sets_compact),
			csvCell(row.target_rest_s),
			csvCell(row.avg_rest_s),
			csvCell(row.swapped_for),
			csvCell(row.note),
		].join(',')
	);

	return [
		'SPLITS_JSON:',
		JSON.stringify(compactSplits),
		'',
		'LOGS_4W_CSV:',
		csvHeader,
		...csvRows,
	].join('\n');
}

export function estimateTokens(text: string): number {
	if (!text) return 0;
	return Math.ceil(text.length / 4);
}
