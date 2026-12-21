import { comparable, gear, type Profile } from './athlete';
import type { WorkoutSet, SplitExercise } from '../types/domain';
export function firstSets(p: Profile, name: string, sets: WorkoutSet[]) {
	const seen = new Set<string>();
	return sets
		.filter((s) => comparable(p, s, name))
		.sort((a, b) => a.completed_at.localeCompare(b.completed_at) || a.set_number - b.set_number)
		.filter((s) => {
			if (seen.has(s.session_id)) return false;
			seen.add(s.session_id);
			return true;
		});
}
export function priorityState(p: Profile, sets: WorkoutSet[]) {
	const pick = p.priority;
	if (!pick) return;
	const info = gear(p, pick.name);
	if ((p.gym || 'Home gym') !== pick.gym || info.unit !== pick.unit) return { paused: true };
	const history = firstSets(p, pick.name, sets);
	const before = history.find((s) => s.id === pick.before);
	const after = history.find(
		(s) => s.completed_at > pick.created && s.session_id !== before?.session_id
	);
	return {
		before,
		after,
		paused: !info.available,
		active: !after && info.available ? pick.name : undefined,
	};
}
export function prioritize(rows: SplitExercise[], name?: string) {
	const i = rows.findIndex((r) => r.name === name);
	return i > 0 ? [rows[i], ...rows.slice(0, i), ...rows.slice(i + 1)] : rows;
}
