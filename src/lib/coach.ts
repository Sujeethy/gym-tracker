import type {
	Split,
	SplitExercise,
	WorkoutSet,
	WorkoutSession,
	ActiveExerciseDraft,
} from '../types/domain';
import {
	mapping,
	gear,
	monday,
	group,
	muscles,
	comparable,
	nextGoal,
	type Profile,
} from './athlete';
import { planned, type Schedule } from './planner';
import { dayKey } from './training';
import { muscleReport } from './muscleReport';
import { getExerciseStimulusSignal } from './coachingEngine';

export function coverage(
	plan: Split[],
	schedule: Schedule,
	exercises: SplitExercise[],
	sessions: WorkoutSession[],
	sets: WorkoutSet[],
	p: Profile,
	date: Date
) {
	const start = monday(date);
	const days = Array.from({ length: 7 }, (_, i) => {
		const day = dayKey(new Date(start + 'T12:00'), i);
		const split = planned(plan, schedule, new Date(day + 'T12:00'));
		const lifts = exercises.filter((e) => e.split_id === split?.id && e.is_active);
		const logs = sessions.filter((s) => dayKey(new Date(s.started_at)) === day);
		const ids = new Set(logs.map((s) => s.id));
		return {
			day,
			split,
			lifts,
			logs,
			work: sets.filter((s) => ids.has(s.session_id) && s.reps > 0),
		};
	});
	const rows = muscles.map((name) => {
		const counts = days.map((d) => {
			let direct = 0,
				support = 0,
				done = 0,
				help = 0;
			for (const e of d.lifts) {
				const i = mapping(e.name, gear(p, e.name).primary).indexOf(name);
				if (!i) direct += e.target_sets;
				else if (i > 0) support += e.target_sets;
			}
			for (const s of d.work) {
				const i = mapping(
					s.exercise_name,
					gear(p, s.exercise_name, p.tags?.[s.id]?.gym || 'Home gym').primary
				).indexOf(name);
				if (!i) done++;
				else if (i > 0) help++;
			}
			return { direct, support, done, help };
		});
		const sum = (k: keyof (typeof counts)[number]) => counts.reduce((a, b) => a + b[k], 0);
		return {
			name,
			counts,
			done: sum('done'),
			target: sum('direct'),
			support: sum('support'),
			help: sum('help'),
		};
	});
	return { days, rows, start };
}
export function audit(sessions: WorkoutSession[], sets: WorkoutSet[], p: Profile, date: Date) {
	const report = muscleReport(sessions, sets, p, date, 56);
	const sides = new Map<string, { name: string; left: number; right: number; kg: number }>();
	for (const s of sets) {
		const tag = p.tags?.[s.id];
		if (!tag || !['Left', 'Right'].includes(tag.side)) continue;
		const key = JSON.stringify([
			s.session_id,
			tag.gym,
			tag.kind,
			tag.unit,
			s.exercise_name,
			s.weight_kg,
		]);
		const row = sides.get(key) ?? { name: s.exercise_name, left: 0, right: 0, kg: s.weight_kg };
		if (tag.side === 'Right') row.right = Math.max(row.right, s.reps);
		else row.left = Math.max(row.left, s.reps);
		sides.set(key, row);
	}
	const weak = report.rows.filter((r) =>
		r.lifts.some(
			(l) =>
				l.flat ||
				(l.sets.length >= 3 &&
					l.sets.slice(0, 2).every((s, i) => {
						const old = l.sets[i + 1];
						return (
							(s.weight_kg === old.weight_kg && s.reps < old.reps) ||
							(s.reps === old.reps && s.weight_kg < old.weight_kg)
						);
					}))
		)
	);
	return { report, weak, sides: [...sides.values()].filter((v) => v.left && v.right).reverse() };
}
export function series(sets: WorkoutSet[], p: Profile, example: WorkoutSet) {
	const key = group(p, example);
	const bySession = new Map<string, WorkoutSet[]>();
	for (const s of sets)
		if (group(p, s) === key) {
			const list = bySession.get(s.session_id) ?? [];
			list.push(s);
			bySession.set(s.session_id, list);
		}
	return [...bySession.values()].map((list) => {
		const first = list[0],
			date = new Date(first.completed_at),
			day = dayKey(date);
		const order =
			new Set(
				sets
					.filter((s) => s.session_id === first.session_id && s.completed_at < first.completed_at)
					.map((s) => s.exercise_name)
			).size + 1;
		return {
			day,
			order,
			time: date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
			energy: p.diary?.[day]?.energy,
			rest: first.actual_rest_sec,
			load: first.weight_kg,
			reps: first.reps,
			list,
		};
	});
}
export function prescription(
	ex: Pick<ActiveExerciseDraft, 'exerciseName' | 'targetSets' | 'targetRepRange'> & {
		sets: (Pick<
			ActiveExerciseDraft['sets'][number],
			'id' | 'reps' | 'weightKg' | 'completed' | 'kind' | 'side' | 'coachTarget'
		> & { rir?: number | null })[];
	},
	sets: WorkoutSet[],
	p: Profile,
	step: number,
	light: boolean,
	today: Date,
	options?: { targetRir?: number; isDeload?: boolean; readinessScore?: number }
) {
	const info = gear(p, ex.exerciseName);
	const diary = p.diary?.[dayKey(today)];
	const isDeload = Boolean(light || options?.isDeload);
	const tired =
		(!!diary && (diary.soreness >= 4 || (!!diary.energy && diary.energy <= 2))) ||
		(options?.readinessScore != null && options.readinessScore < 50);
	const cache = new Map<string, WorkoutSet[]>();
	const result = ex.sets.map((s, i) => {
		const key = JSON.stringify([s.kind, s.side]);
		if (!cache.has(key))
			cache.set(
				key,
				sets.filter((w) => comparable(p, w, ex.exerciseName, s.kind, s.side)).reverse()
			);
		const history = cache.get(key)!;
		const count = new Set(history.map((w) => w.session_id)).size;
		const same = ex.sets.filter(
			(v) =>
				(v.side || 'Both') === (s.side || 'Both') && (v.kind || 'Working') === (s.kind || 'Working')
		);
		const n = same.findIndex((v) => v.id === s.id);
		const prev = history
			.filter((w) => w.session_id === history[0]?.session_id)
			.sort((a, b) => a.set_number - b.set_number);
		const last = prev[n];
		const done = same.filter((v) => v.completed);
		const match = ex.targetRepRange.match(/^(\d+)\s*[-–]\s*(\d+)$/);
		const limit = done.some((v) => v.rir === 0 || (match && v.reps < +match[1]));
		const goal = nextGoal(
			{
				...ex,
				targetSets:
					same.length === ex.sets.length ? Math.max(ex.targetSets, same.length) : same.length,
			},
			history,
			info.step || step
		);
		const stack = (info.stack || '')
			.split(',')
			.map(Number)
			.filter((w) => w > 0)
			.sort((a, b) => a - b);
		const stable = !!last && history.filter((w) => w.set_number === last.set_number).slice(0, 3);
		const falling =
			stable &&
			stable.length === 3 &&
			stable
				.slice(1)
				.every((w, j) => w.weight_kg === stable[j].weight_kg && w.reps > stable[j].reps);
		const feedback = p.feedback?.[prev[0]?.id];
		const stim = getExerciseStimulusSignal(p, ex.exerciseName, today);
		const cautious = feedback === 'Too demanding' || feedback === 'Uncomfortable' || stim.jointPain;
		const hold =
			cautious ||
			isDeload ||
			tired ||
			falling ||
			limit ||
			!info.available ||
			!goal ||
			(s.kind && s.kind !== 'Working');
		const inc = info.step || step || 2.5;
		let weight = last?.weight_kg ?? s.weightKg,
			reps = last?.reps ?? s.reps;
		let why = !last
			? 'Log a baseline'
			: !info.available
				? 'Unavailable here'
				: stim.jointPain && stim.note
					? stim.note
					: cautious
						? 'Review prior feedback · ' + feedback
						: isDeload
							? 'Deload week · ~85–90% load @ 3–4 RIR'
							: tired
								? 'Readiness · review before progressing'
								: limit
									? 'Effort or reps · hold'
									: falling
										? 'Two declines · review recovery'
										: !goal
											? 'Repeat · incomplete history'
											: stim.lowStimulusStreak && stim.note
												? stim.note
												: 'Match last time';
		if (isDeload && last && last.weight_kg > 0 && (!s.kind || s.kind === 'Working')) {
			const scaled = Math.max(0, Math.round((last.weight_kg * 0.875) / inc) * inc);
			weight = +scaled.toFixed(2);
		}
		if (!hold && last && goal && match) {
			const top = prev[0].weight_kg;
			const lag = prev.findIndex((v) => v.weight_kg < top);
			const catchUp =
				p.minimal &&
				lag > 0 &&
				prev.length === same.length &&
				prev.every(
					(v, j) =>
						v.reps >= +match[2] &&
						v.rir !== 0 &&
						v.weight_kg > 0 &&
						(j < lag ? v.weight_kg === top : v.weight_kg === prev[lag].weight_kg)
				) &&
				top <= +(prev[lag].weight_kg + (info.step || step)).toFixed(2) &&
				(!stack.length || stack.includes(top));
			if (catchUp && n === lag) {
				weight = top;
				reps = +match[1];
				why = 'Smallest change · bring one set up';
			} else if (
				goal.w > prev[0].weight_kg &&
				prev.every((v) => v.reps >= +match[2] && v.weight_kg === weight && v.rir !== 0)
			) {
				const next = stack.length ? stack.find((w) => w > weight) : goal.w;
				if (p.minimal && n > 0) why = 'Smallest change · first set only';
				else if (next && next <= goal.w) {
					weight = next;
					reps = +match[1];
					why = 'All sets at ceiling';
				} else why = 'No small stack increase';
			} else if (
				last.rir != null &&
				last.rir >= 3 &&
				!options?.isDeload &&
				last.set_number === goal.number
			) {
				if (reps >= +match[2]) {
					const next = stack.length ? stack.find((w) => w > weight) : +(weight + inc).toFixed(2);
					if (next) {
						weight = next;
						reps = +match[1];
					}
				} else {
					reps = Math.min(+match[2], reps + 2);
				}
				why = `High RIR (${last.rir}) · ready to progress`;
			} else if (
				last.set_number === goal.number &&
				goal.r === reps + 1 &&
				goal.w === weight &&
				!done.some((v, j) => v.reps > (prev[j]?.reps ?? v.reps))
			) {
				reps++;
				why = 'One more rep';
			}
		}
		if (s.coachTarget && !s.completed) {
			weight = s.weightKg;
			reps = s.reps;
			why = 'Live coach · ' + weight + ' kg × ' + reps;
		}
		return {
			index: i,
			weight,
			reps,
			why,
			count,
			targetRir: options?.targetRir ?? null,
			apply:
				!s.coachTarget &&
				!!last &&
				!s.completed &&
				info.available &&
				!cautious &&
				((isDeload && (!s.kind || s.kind === 'Working')) || (!limit && !tired && !falling)),
			last,
		};
	});
	return result;
}

export function previewLift(
	e: SplitExercise,
	sets: WorkoutSet[],
	p: Profile,
	today: Date,
	uid: string,
	coachingOptions?: { targetRir?: number; isDeload?: boolean; readinessScore?: number }
) {
	const todayKey = dayKey(today);
	const past = sets
		.filter((s) => comparable(p, s, e.name))
		.sort((a, b) => a.completed_at.localeCompare(b.completed_at));
	const manualDeload = Boolean(p.deloadUntil && todayKey <= p.deloadUntil);
	const deloadWeek = p.block ? (p.block.deloadWeek ?? p.block.weeks) : 0;
	const light =
		coachingOptions?.isDeload ??
		(manualDeload ||
			(!!p.block?.light &&
				todayKey >= dayKey(new Date(p.block.start + 'T12:00'), (deloadWeek - 1) * 7) &&
				todayKey < dayKey(new Date(p.block.start + 'T12:00'), p.block.weeks * 7)));
	const options = prescription(
		{
			exerciseName: e.name,
			targetSets: e.target_sets,
			targetRepRange: e.target_rep_range,
			sets: Array.from({ length: e.target_sets }, (_, i) => ({
				id: String(i),
				weightKg: 0,
				reps: 0,
				completed: false,
			})),
		},
		past,
		p,
		Number(localStorage.getItem('step:' + uid)) || 2.5,
		light,
		today,
		coachingOptions
	);
	const option =
		options.find(
			(r) => r.apply && r.last && (r.weight !== r.last.weight_kg || r.reps !== r.last.reps)
		) ?? options[0];
	const goal =
		option?.apply && option.last
			? { number: option.index + 1, w: option.weight, r: option.reps, why: option.why }
			: null;

	return { option, goal, past };
}
