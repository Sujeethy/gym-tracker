import { dayKey } from './training';
import type { Menu } from './menu';
import type { DietDay, Macros, Meal, Slot, Protein } from './dietSchema';
export const metrics = ['Calories', 'Protein', 'Carbs', 'Fat'] as const;

const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
export const fmt = (n: number) => format.format(n);
export const dayType = (date: Date) => ([0, 3].includes(date.getDay()) ? 'rest' : 'workout');
export const timetable = {
	workout: [
		['breakfast', '9:45 AM', 'Breakfast'],
		['snack', '1:30 PM', 'Pre-workout carbs'],
		['shake', '3:15–3:45 PM', 'Pre-workout shake'],
		['oats', '6:00–6:30 PM', 'Post-workout oats'],
		['dinner', '9:45 PM', 'Dinner'],
	],
	rest: [
		['breakfast', '9:45 AM', 'Breakfast'],
		['oats', '1:30 PM', 'Oats lunch'],
		['snack', '4:00 PM', 'Afternoon snack'],
		['shake', '6:15 PM', 'Evening shake'],
		['dinner', '9:45 PM', 'Dinner'],
	],
} as const;
export function sum(rows: Macros[]): Macros {
	return [0, 1, 2, 3].map((i) => Number(rows.reduce((a, r) => a + r[i], 0).toFixed(6))) as Macros;
}
export function riceFor(slot: Slot, m: Meal, { ricePortions }: Menu) {
	const base = m.base || 'soya',
		curry = m.curry || 'veg';
	const key =
		slot === 'breakfast'
			? curry
			: base === 'chicken'
				? 'chicken'
				: base === 'soya'
					? curry === 'dal'
						? 'soyaDal'
						: 'soyaVeg'
					: curry === 'dal'
						? 'paneerDal'
						: 'paneerVeg';
	const [raw, cooked, ...values] = ricePortions[key];
	if (!m.rice || m.rice.g === (m.rice.unit === 'cooked' ? cooked : raw))
		return { raw, cooked, values: values as Macros };
	const scale = m.rice.g / (m.rice.unit === 'cooked' ? 100 : 34);
	return {
		raw: 34 * scale,
		cooked: 100 * scale,
		values: [120 * scale, 2.5 * scale, 27 * scale, 0.2 * scale] as Macros,
	};
}
export const riceText = (r: { raw: number; cooked: number }) =>
	'≈' + fmt(r.raw) + ' g raw / ' + fmt(r.cooked) + ' g cooked';
export function defaultDay(date: Date, days: Record<string, DietDay> = {}): DietDay {
	const prior = days[dayKey(date, -1)]?.meals.dinner;
	const batch =
		prior &&
		prior.status === 'eaten' &&
		prior.base &&
		prior.base !== 'paneer' &&
		!prior.omit?.includes(prior.base) &&
		!(prior.extras || []).some((e) => e.replace === prior.base || e.replace === 'meal') &&
		(prior.portions?.[prior.base] ?? 1) === 1;
	const breakfast = batch
		? prior.base
		: prior?.status === 'skipped' || prior?.status === 'eaten'
			? 'paneer'
			: 'soya';
	return {
		meals: {
			breakfast: { base: breakfast, curry: 'veg', oil: batch ? prior.oil : undefined },
			dinner: { base: breakfast === 'paneer' ? 'soya' : 'paneer', curry: 'veg' },
		},
	};
}
export type Item = {
	key: string;
	name: string;
	portion: string;
	values: Macros;
	oil: number;
	custom?: boolean;
	vitaminSource?: string;
	grams?: number;
};
const fixed = {
	snack: ['chana', 'banana', 'seeds'],
	shake: ['pea', 'dates', 'creatine'],
	oats: ['oats', 'curd', 'peanuts'],
} as const;
export function meal(slot: Slot, m: Meal, workout: boolean, menu: Menu) {
	const { foods } = menu;
	const original: Item[] = [];
	function add(key: keyof typeof foods) {
		const [name, portion, ...v] = foods[key];
		if (key === 'dates' && menu.cloud && !menu.cloud.grams.dates) return;
		const n = m.portions?.[key] ?? 1;
		original.push({
			key,
			name,
			portion: n === 1 ? portion : fmt(n * 100) + '% of ' + portion,
			vitaminSource: key,
			grams: menu.cloud?.grams[key] ? menu.cloud.grams[key] * n : undefined,
			values: v.map((x) => x * n) as Macros,
			oil: key === 'veg' || key === 'dal' ? m.curryOil || 0 : 0,
		});
	}
	const base = m.base || 'soya',
		curry = m.curry || 'veg';
	let rice;
	if (slot === 'breakfast' || slot === 'dinner') {
		add(base);
		const oil = base === 'paneer' ? 0 : (m.oil ?? 2.5);
		original.push({
			key: 'oil',
			name: 'Cooking oil',
			portion: fmt(oil) + ' g' + (oil ? ' · your share' : ' · dry tossed'),
			values: [9 * oil, 0, 0, oil],
			oil,
		});
		rice = riceFor(slot, m, menu);
		original.push({
			key: 'rice',
			vitaminSource: 'rice',
			grams: rice.cooked,
			name: 'White rice',
			portion: riceText(rice),
			values: rice.values,
			oil: 0,
		});
		if (curry !== 'plain' && (slot === 'breakfast' || base !== 'chicken')) add(curry);
	} else {
		for (const k of fixed[slot]) add(k);
		if (workout && slot === 'shake') add('salt');
	}
	const extras = m.extras || [];
	const excluded = new Set([...extras.map((x) => x.replace), ...(m.omit ?? [])]);
	const items = original.filter((i) => !excluded.has(i.key) && !excluded.has('meal'));
	items.push(...extras.map((e, i) => ({ ...e, key: 'extra' + i, custom: true })));
	const values = sum(items.map((i) => i.values));
	const skipped = m.status === 'skipped';
	const counted = skipped ? ([0, 0, 0, 0] as Macros) : values;
	const oil = skipped ? 0 : items.reduce((n, v) => n + v.oil, 0);
	return {
		slot,
		values,
		counted,
		original,
		items,
		oil,
		skipped,
		rice: items.some((i) => i.key === 'rice') ? rice : undefined,
	};
}
export function reschedule(day: DietDay, date: Date, schedule: DietDay['schedule']): DietDay {
	const shake = day.meals.shake;
	if (shake?.status !== 'eaten' || shake.loggedSchedule) return { ...day, schedule };
	return {
		...day,
		schedule,
		meals: { ...day.meals, shake: { ...shake, loggedSchedule: day.schedule ?? dayType(date) } },
	};
}
export function calculate(day: DietDay, date: Date, menu: Menu) {
	const type = day.schedule ?? dayType(date);
	const meals = (menu.cloud?.schedule[type] ?? timetable[type]).map(([slot, time, title]) => {
		const m = day.meals[slot] || {};
		return {
			...meal(
				slot,
				m,
				(m.status === 'eaten' ? (m.loggedSchedule ?? type) : type) === 'workout',
				menu
			),
			time,
			title,
			status: m.status || 'planned',
		};
	});
	const eaten = meals.filter((m) => m.status === 'eaten');
	const rice = meals.reduce(
		(a, m) =>
			m.skipped || !m.rice ? a : { raw: a.raw + m.rice.raw, cooked: a.cooked + m.rice.cooked },
		{ raw: 0, cooked: 0 }
	);
	return {
		type,
		meals,
		oil: meals.reduce((a, m) => a + m.oil, 0),
		rice,
		logged: eaten.length,
		actual: sum(eaten.map((m) => m.values)),
		total: sum(meals.map((m) => m.counted)),
	};
}
export function changeBase(m: Meal, base: Protein, dinner: boolean): Meal {
	return {
		...m,
		base,
		curry: dinner && base === 'chicken' ? 'plain' : dinner && m.curry === 'plain' ? 'veg' : m.curry,
		oil: undefined,
		rice: undefined,
		portions: undefined,
		curryOil: undefined,
	};
}
// Only change a pending serving. Keep prior meals and user-entered foods intact.
export function rebalance(day: DietDay, date: Date, menu: Menu) {
	const { target, bands } = menu;
	const dayPlan = calculate(day, date, menu);
	let best:
		{ day: DietDay; slot: Slot; plan: ReturnType<typeof calculate>; score: number } | undefined;
	for (const slot of ['dinner', 'breakfast'] as const) {
		const m = day.meals[slot];
		const row = dayPlan.meals.find((r) => r.slot === slot)!;
		if (!m || row.status !== 'planned' || !row.rice || m.extras?.some((x) => x.replace)) continue;
		const base = m.base || 'soya';
		for (const factor of [m.portions?.[base] ?? 1, 0.75, 1, 1.25, 1.5]) {
			const adjust = { ...m, portions: { ...m.portions, [base]: factor } };
			const delta = meal(slot, adjust, false, menu).values[0] - row.values[0];
			const g = Math.round((row.rice.values[0] + target[0] - dayPlan.total[0] - delta) / 1.2);
			if (g < 50 || g > 650) continue;
			const candidate: DietDay = {
				...day,
				meals: { ...day.meals, [slot]: { ...adjust, rice: { unit: 'cooked', g } } },
			};
			const plan = calculate(candidate, date, menu);
			if (
				plan.oil > 5 ||
				plan.total[3] > bands[3][1] ||
				Math.abs(plan.total[0] - target[0]) > 25 ||
				plan.total[1] < bands[1][0] ||
				plan.total[1] > bands[1][1]
			)
				continue;
			const score =
				Math.abs(plan.total[1] - target[1]) +
				Math.abs(plan.total[2] - target[2]) * 0.2 +
				Math.abs(plan.total[3] - target[3]) * 0.4 +
				Math.abs(1 - factor) * 12;
			if (!best || score < best.score) best = { day: candidate, slot, plan, score };
		}
	}
	return best;
}
