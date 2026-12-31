import { menuSchema } from './menu';
import { dietDay, macros } from './dietSchema';
import { z } from 'zod';
import type { WorkoutSet, WorkoutSession, ActiveExerciseDraft } from '../types/domain';
import { dayKey } from './training';

export const muscles = [
	'Traps',
	'Front delts',
	'Side delts',
	'Rear delts',
	'Upper chest',
	'Chest',
	'Upper back',
	'Lats',
	'Biceps',
	'Triceps',
	'Forearms',
	'Abs',
	'Obliques',
	'Lower back',
	'Glutes',
	'Quads',
	'Adductors',
	'Hamstrings',
	'Calves',
] as const;
export type Muscle = (typeof muscles)[number];
export const taper: Muscle[] = ['Side delts', 'Lats', 'Rear delts', 'Upper back', 'Upper chest'];
const patterns: [RegExp, Muscle, ...Muscle[]][] = [
	[/rear.?delt|face pull|reverse pec/, 'Rear delts', 'Upper back'],
	[/lateral raise|side raise/, 'Side delts', 'Traps'],
	[/shrug/, 'Traps', 'Upper back'],
	[/jm |close.grip press|tricep|pushdown|skullcrusher/, 'Triceps'],
	[
		/shoulder press|overhead press|military press|front raise/,
		'Front delts',
		'Side delts',
		'Triceps',
	],
	[/incline.*(press|fly)|low.to.high/, 'Upper chest', 'Front delts', 'Chest', 'Triceps'],
	[/chest|bench press|pec de|fly|dip|push.up/, 'Chest', 'Front delts', 'Triceps'],
	[/pulldown|pull.down|pull.up|chin.up|pullover|lat pull/, 'Lats', 'Biceps', 'Upper back'],
	[/row/, 'Upper back', 'Lats', 'Biceps', 'Rear delts'],
	[/wrist|reverse.*curl|forearm/, 'Forearms'],
	[/leg curl|hamstring|romanian|\brdl\b/, 'Hamstrings', 'Glutes', 'Lower back'],
	[/curl/, 'Biceps', 'Forearms'],
	[/woodchop|twist|side plank/, 'Obliques', 'Abs'],
	[/crunch|plank|leg raise|sit.up/, 'Abs'],
	[/deadlift|back extension/, 'Lower back', 'Glutes', 'Hamstrings'],
	[/adduct/, 'Adductors'],
	[/glute|hip thrust|kickback/, 'Glutes', 'Hamstrings'],
	[/calf|calves/, 'Calves'],
	[/leg extension/, 'Quads'],
	[/squat|lunge|leg press/, 'Quads', 'Glutes', 'Adductors'],
];
const text = z.string(),
	n = z.number().finite().nonnegative(),
	flag = z.boolean();
const setup = z.object({
	cue: text,
	step: n,
	unit: text,
	alias: text,
	stack: text.optional(),
	url: text.optional(),
	seat: text.optional(),
	pin: text.optional(),
	grip: text.optional(),
	primary: z.enum(muscles).optional(),
	target: n,
	reps: n,
	pinned: flag,
	available: flag,
});
export const profileSchema = z.object({
	menu: menuSchema.optional(),
	dietMenus: z.record(z.string().date(), menuSchema).optional(),
	dietSync: z
		.record(
			z.string().date(),
			z.object({ revision: z.string().uuid().optional(), pending: z.string().uuid().optional() })
		)
		.optional(),
	quickMeals: z
		.record(
			z.string().date(),
			z.array(z.object({ id: z.string(), name: z.string().trim().min(1).max(100), values: macros }))
		)
		.optional(),
	priority: z
		.object({
			name: z.string(),
			gym: z.string(),
			unit: z.string(),
			created: z.string().datetime(),
			before: z.string().optional(),
		})
		.optional(),
	diet: z.record(z.string().date(), dietDay).optional(),
	name: text.optional(),
	silent: flag.optional(),
	battery: flag.optional(),
	reminders: flag.optional(),
	widgets: text.array().optional(),
	armor: text.optional(),
	season: z.object({ start: text.date(), weeks: n.min(8).max(12), theme: text }).optional(),
	goals: z.record(n).optional(),
	feedback: z.record(text).optional(),
	minimal: flag.optional(),
	title: text.optional(),
	theme: text.optional(),
	quiet: flag.optional(),
	sound: flag.optional(),
	vibrate: flag.optional(),
	privacy: flag.optional(),
	simple: flag.optional(),
	height: n.optional(),
	gym: text.optional(),
	effect: text.optional(),
	setups: z.record(setup).optional(),
	measurements: z.record(z.record(n)).optional(),
	diary: z
		.record(
			z.object({
				energy: n,
				soreness: n,
				motivation: n,
				joints: n.optional(),
				note: text,
			})
		)
		.optional(),
	block: z
		.object({
			start: text.date(),
			weeks: n.int().min(4).max(8),
			goal: n.int().min(1).max(56),
			lift: text,
			notes: text,
			light: flag,
			type: z.enum(['hypertrophy', 'strength', 'cut']).optional(),
			deloadWeek: n.int().min(1).max(8).optional(),
		})
		.optional(),
	deloadUntil: text.date().optional(),
	nutritionCoach: z
		.object({
			phase: z.enum(['lean_bulk', 'aggressive_bulk', 'maintain', 'cut']),
			targetRatePct: z.number().finite().min(-1.5).max(1.0).optional(),
			lastCheckInDay: text.date().optional(),
			customFoods: z
				.array(
					z.object({
						id: text,
						name: text.trim().min(1).max(100),
						serving: text.trim().min(1).max(60),
						kcal: n,
						protein: n,
						carbs: n,
						fat: n,
					})
				)
				.optional(),
		})
		.optional(),
	stimulusLog: z
		.record(
			z.object({
				pump: n.min(1).max(3),
				joints: n.min(1).max(3),
				day: text.date(),
			})
		)
		.optional(),
	breaks: text.array().optional(),
	targets: z.record(n).optional(),
	goal: n.optional(),
	tags: z.record(z.object({ kind: text, side: text, gym: text, unit: text })).optional(),
	perfect: text.array().optional(),
});
export type Profile = z.infer<typeof profileSchema>;

export function parseProfileSafe(raw: unknown): Profile {
	const full = profileSchema.safeParse(raw);
	if (full.success) return full.data;
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
	const source = raw as Record<string, unknown>;
	const shape = profileSchema.shape as Record<string, z.ZodTypeAny>;
	const salvaged: Record<string, unknown> = {};
	for (const [key, validator] of Object.entries(shape)) {
		if (!(key in source)) continue;
		const parsed = validator.safeParse(source[key]);
		if (parsed.success) salvaged[key] = parsed.data;
	}
	const checked = profileSchema.safeParse(salvaged);
	return checked.success ? checked.data : {};
}
export const profileKey = (uid: string) => 'athlete:' + uid;
export const norm = (s: string) => s.trim().toLowerCase();
export const equipmentKey = (p: Profile, name: string, gym = p.gym || 'Home gym') =>
	JSON.stringify([gym, norm(name)]);
export function gear(p: Profile, name: string, gym?: string) {
	return (
		p.setups?.[equipmentKey(p, name, gym)] ?? {
			cue: '',
			step: 0,
			unit: 'Logged kg',
			alias: '',
			target: 0,
			reps: 0,
			pinned: false,
			available: true,
			primary: undefined,
		}
	);
}
export function mapping(name: string, override?: Muscle): Muscle[] {
	if (override) return [override];
	const [, primary, ...secondary] = patterns.find(([test]) => test.test(norm(name))) ?? [];
	if (!primary) return [];
	return [
		primary,
		...secondary.filter(
			(m) =>
				!(/fly|pec de/i.test(name) && m === 'Triceps') &&
				!(/leg curl/i.test(name) && ['Glutes', 'Lower back'].includes(m))
		),
	];
}
export function group(p: Profile, s: WorkoutSet) {
	const tag = p.tags?.[s.id];
	const gym = tag?.gym || 'Home gym';
	const info = gear(p, s.exercise_name, gym);
	return JSON.stringify([
		norm(info.alias || s.exercise_name),
		gym,
		tag?.unit || 'Logged kg',
		tag?.side || 'Both',
		tag?.kind || 'Working',
	]);
}
export function comparable(
	p: Profile,
	s: WorkoutSet,
	name: string,
	kind = 'Working',
	side = 'Both'
) {
	const info = gear(p, name);
	return (
		group(p, s) ===
		JSON.stringify([norm(info.alias || name), p.gym || 'Home gym', info.unit, side, kind])
	);
}
export function setRecord(w: number, r: number, history: WorkoutSet[]) {
	if (!history.length || r <= 0) return null;
	const max = Math.max(...history.map((s) => s.weight_kg));
	if (w > max) return { title: 'Weight PR', detail: max + ' → ' + w + ' kg', xp: 50 };
	const reps = Math.max(0, ...history.filter((s) => s.weight_kg === w).map((s) => s.reps));
	if (reps && r > reps)
		return { title: 'Rep PR', detail: reps + ' → ' + r + ' reps at ' + w + ' kg', xp: 15 };
	const crown = [12, 10, 8, 5].find(
		(count) =>
			count <= r &&
			history.some((s) => s.reps >= count) &&
			history.filter((s) => s.reps >= count).every((s) => s.weight_kg < w)
	);
	if (crown) return { title: crown + '-rep best', detail: w + ' kg × ' + r, xp: 25 };
	return null;
}
export function nextGoal(
	ex: Pick<ActiveExerciseDraft, 'targetRepRange' | 'targetSets'>,
	prior: WorkoutSet[],
	step: number
) {
	const range = ex.targetRepRange.match(/^(\d+)\s*[-–]\s*(\d+)$/);
	const last = prior
		.filter((s) => s.session_id === prior[0]?.session_id)
		.sort((a, b) => a.set_number - b.set_number)
		.slice(0, ex.targetSets);
	if (!range || !last.length) return null;
	const low = +range[1],
		high = +range[2];
	if (!low || low > high || last.length < ex.targetSets) return null;
	const limit = last.some((s) => s.rir === 0 || s.reps < low);
	const ready =
		!limit &&
		last.every((s) => s.reps >= high && s.weight_kg > 0 && s.weight_kg === last[0].weight_kg);
	const row = last.find((s) => s.reps < high) ?? last[0];
	const w = ready ? +(row.weight_kg + step).toFixed(2) : row.weight_kg;
	const r = ready ? low : limit ? row.reps : Math.min(high, row.reps + 1);
	return {
		w,
		r,
		number: ready ? 1 : row.set_number,
		why: ready
			? 'All sets reached the ceiling. Optional next increment.'
			: limit
				? 'Below range or zero reps in reserve. Repeat if comfortable.'
				: 'Same load, one more rep within your range.',
	};
}
export const monday = (d: Date) => dayKey(d, -((d.getDay() + 6) % 7));
export const baseline = (s: WorkoutSession) => s.session_note.startsWith('Imported baseline log');
export function rank(xp: number) {
	const level = Math.floor(xp / 300) + 1;
	const limits = [1, 10, 25, 40, 60, 80, 100];
	const stage = limits.filter((n) => level >= n).length - 1;
	return {
		level,
		stage,
		rank: ['E', 'D', 'C', 'B', 'A', 'S', 'S+'][stage],
		name: [
			'Initiate',
			'Iron Challenger',
			'Vanguard',
			'Elite',
			'Champion',
			'Ascendant',
			'Eternal Legend',
		][stage],
		xp,
		progress: xp % 300,
		next: limits[stage + 1],
	};
}
export function career(sessions: WorkoutSession[], sets: WorkoutSet[], p: Profile, today: Date) {
	const history = new Map<string, WorkoutSet[]>(),
		byId = new Map<string, WorkoutSet[]>();
	for (const s of sets)
		if (s.reps > 0) {
			const group = byId.get(s.session_id) ?? [];
			group.push(s);
			byId.set(s.session_id, group);
		}
	const seen = new Set<string>(),
		weeks = new Map<string, Set<string>>();
	const events = [] as {
		session: WorkoutSession;
		day: string;
		xp: number;
		wins: { title: string; detail: string; xp: number; set: WorkoutSet }[];
		work: WorkoutSet[];
		comeback: boolean;
	}[];
	let xp = 0,
		volume = 0,
		lastDay = '';
	const weekly = p.goal || 5;
	let seasonCount = 0;
	const blockEnd = p.block ? dayKey(new Date(p.block.start + 'T12:00'), 7 * p.block.weeks) : '';
	for (const session of [...sessions].sort(
		(a, b) => Date.parse(a.started_at) - Date.parse(b.started_at) || a.id.localeCompare(b.id)
	)) {
		const work = byId.get(session.id) ?? [];
		if (!work.length) continue;
		const date = new Date(session.started_at),
			day = dayKey(date),
			week = monday(date);
		const wins = [] as (typeof events)[number]['wins'];
		for (const s of [...work].sort((a, b) => a.completed_at.localeCompare(b.completed_at))) {
			const key = group(p, s),
				past = history.get(key) ?? [];
			const hit = setRecord(s.weight_kg, s.reps, past);
			if (hit && past.some((x) => x.session_id !== session.id)) wins.push({ ...hit, set: s });
			past.push(s);
			history.set(key, past);
		}
		if (baseline(session)) continue;
		const days = weeks.get(week) ?? new Set<string>();
		const first = !seen.has(day);
		seen.add(day);
		days.add(day);
		weeks.set(week, days);
		const comeback = !!lastDay && Date.parse(day) - Date.parse(lastDay) >= 14 * 86400000;
		lastDay = day;
		volume += work.reduce((v, s) => v + s.weight_kg * s.reps, 0);
		const seasonBonus =
			p.block && day >= p.block.start && day < blockEnd && ++seasonCount === p.block.goal ? 500 : 0;
		const award =
			seasonBonus +
			(first ? 100 : 0) +
			Math.min(
				100,
				wins.reduce((v, w) => v + w.xp, 0)
			) +
			(first && days.size === weekly ? 150 : 0) +
			(first && p.perfect?.includes(session.id) ? 25 : 0);
		events.push({ session, day, work, xp: award, wins, comeback });
		xp += award;
	}
	const current = monday(today);
	let streak = 0;
	for (let i = 0; i <= weeks.size + (p.breaks?.length ?? 0) + 1; i++) {
		const week = dayKey(new Date(current + 'T12:00'), -7 * i);
		if ((weeks.get(week)?.size ?? 0) >= weekly) streak++;
		else if (i && !p.breaks?.includes(week)) break;
	}
	return {
		...rank(xp),
		seasonCount,
		events,
		volume,
		streak,
		weekly,
		weekCount: weeks.get(current)?.size ?? 0,
		history,
		wins: events.flatMap((e) => e.wins),
		days: seen.size,
		completedWeeks: [...weeks.values()].filter((w) => w.size >= weekly).length,
	};
}
export type Career = ReturnType<typeof career>;
