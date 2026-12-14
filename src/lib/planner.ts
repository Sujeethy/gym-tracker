import type { Split, WorkoutSet, ActiveExerciseDraft } from '../types/domain';
import { dayKey } from './training';

export const weekdays = [
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday',
	'Sunday',
];
export function mondayIndex(date: Date) {
	return (date.getDay() + 6) % 7;
}
export type Schedule = Record<string, string>;
export const scheduleKey = (userId: string) => 'planner:' + userId;

export function defaultWeek(plan: Split[]) {
	const slots: (Split | null)[] = Array(7).fill(null);
	const floating: Split[] = [];
	for (const s of plan) {
		const day = Number(s.name.match(/^\s*day\s*0?([1-7])\b/i)?.[1]);
		if (day && !slots[day - 1]) slots[day - 1] = s;
		else floating.push(s);
	}
	// Keep unnumbered custom routines in the user's chosen order.
	return slots.map((slot) => slot ?? floating.shift() ?? null);
}

export function planned(plan: Split[], schedule: Schedule, date: Date) {
	const index = mondayIndex(date);
	for (const key of [dayKey(date), weekdays[index]]) {
		if (schedule[key] === 'rest') return null;
		const split = plan.find((s) => s.id === schedule[key]);
		if (split) return split;
	}
	return defaultWeek(plan)[index];
}

export function upcoming(plan: Split[], schedule: Schedule, date: Date) {
	for (let offset = 1; offset <= 365; offset++) {
		const day = dayKey(date, offset);
		const split = planned(plan, schedule, new Date(day + 'T12:00'));
		if (split) return { split, day };
	}
	return null;
}

export function personalBest(ex: ActiveExerciseDraft, history: WorkoutSet[]) {
	if (!history.length) return null;
	const prior = Math.max(...history.map((s) => s.weight_kg));
	const best = ex.sets
		.filter((s) => s.completed && s.reps > 0)
		.sort((a, b) => b.weightKg - a.weightKg || b.reps - a.reps)[0];
	if (!best) return null;
	if (best.weightKg > prior) return 'Weight PR · ' + best.weightKg + ' kg';
	const comparable = history.filter((s) => s.weight_kg === best.weightKg);
	if (comparable.length && best.reps > Math.max(...comparable.map((s) => s.reps)))
		return 'Rep PR · ' + best.reps + ' at ' + best.weightKg + ' kg';
	return null;
}

export function progression(ex: ActiveExerciseDraft, history: WorkoutSet[]) {
	const previous = history.filter((s) => s.session_id === history[0]?.session_id);
	const match = ex.targetRepRange.match(/^\s*(\d+)\s*[-–]\s*(\d+)\s*$/);
	if (!previous.length || !match) return null;
	const ceiling = Number(match[2]);
	const work = previous.slice(0, ex.targetSets);
	if (work.length < ex.targetSets)
		return 'Last time · ' + work.length + ' of ' + ex.targetSets + ' sets logged';
	if (work.every((s) => s.reps >= ceiling))
		return 'Top of range reached on all ' + work.length + ' sets last time';
	const next = work.find((s) => s.reps < ceiling)!;
	return (
		'Rep target · Set ' + next.set_number + ' at ' + next.weight_kg + ' kg × ' + (next.reps + 1)
	);
}
