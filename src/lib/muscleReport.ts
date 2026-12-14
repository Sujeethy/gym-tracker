import { type Profile, type Muscle, muscles, group, gear, mapping } from './athlete';
import type { WorkoutSet, WorkoutSession } from '../types/domain';
import { dayKey } from './training';

export function muscleReport(
	sessions: WorkoutSession[],
	sets: WorkoutSet[],
	p: Profile,
	today: Date,
	days: number
) {
	const dates = new Map(sessions.map((s) => [s.id, dayKey(new Date(s.started_at))]));
	const start = dayKey(today, 1 - days),
		end = dayKey(today);
	const buckets = new Map<string, WorkoutSet[]>(),
		unknown = new Set<string>();
	const rows = muscles.map((name) => ({
		name,
		direct: 0,
		support: 0,
		last: '',
		sessions: new Set<string>(),
		lifts: [] as {
			name: string;
			key: string;
			sets: WorkoutSet[];
			previous: WorkoutSet | undefined;
			latest: WorkoutSet;
			delta: number | null;
			flat: boolean;
		}[],
	}));
	for (const s of sets) {
		const date = dates.get(s.session_id);
		if (!date || date < start || date > end || s.reps <= 0) continue;
		const info = gear(p, s.exercise_name, p.tags?.[s.id]?.gym || 'Home gym');
		const map = mapping(s.exercise_name, info.primary);
		if (!map.length) unknown.add(s.exercise_name);
		for (const [i, muscle] of map.entries()) {
			const row = rows.find((r) => r.name === muscle)!;
			if (i) {
				row.support++;
				continue;
			}
			row.direct++;
			row.sessions.add(s.session_id);
			if (date > row.last) row.last = date;
			const key = JSON.stringify([muscle, group(p, s)]);
			const list = buckets.get(key) ?? [];
			list.push(s);
			buckets.set(key, list);
		}
	}
	for (const [key, list] of buckets) {
		const [muscle] = JSON.parse(key) as [Muscle, string];
		const row = rows.find((r) => r.name === muscle)!;
		const best = new Map<string, WorkoutSet>();
		// Compare identical loads or reps, never kilograms across machines.
		for (const s of list) {
			const old = best.get(s.session_id);
			if (
				!old ||
				s.weight_kg > old.weight_kg ||
				(s.weight_kg === old.weight_kg && s.reps > old.reps)
			)
				best.set(s.session_id, s);
		}
		const attempts = [...best.values()].sort(
			(a, b) => Date.parse(b.completed_at) - Date.parse(a.completed_at)
		);
		const latest = attempts[0],
			previous = attempts[1];
		const delta = !previous
			? null
			: latest.weight_kg === previous.weight_kg
				? 100 * (latest.reps / previous.reps - 1)
				: latest.reps === previous.reps && previous.weight_kg > 0
					? 100 * (latest.weight_kg / previous.weight_kg - 1)
					: null;
		row.lifts.push({
			name: latest.exercise_name,
			key,
			sets: attempts,
			previous,
			latest,
			delta,
			flat:
				attempts.length >= 3 &&
				attempts
					.slice(0, 3)
					.every((a) => a.reps === latest.reps && a.weight_kg === latest.weight_kg),
		});
	}
	return {
		unknown: [...unknown],
		rows: rows.map((r) => {
			const deltas = r.lifts.flatMap((l) => (l.delta === null ? [] : [l.delta]));
			const up = deltas.filter((d) => d > 0).length,
				down = deltas.filter((d) => d < 0).length;
			const status = !deltas.length
				? 'Need history'
				: up && down
					? 'Mixed'
					: up
						? 'Improving'
						: down
							? 'Below previous'
							: 'Steady';
			return {
				...r,
				up,
				down,
				status,
				compared: deltas.length,
				plateau: r.lifts.filter((l) => l.flat).length,
			};
		}),
	};
}
