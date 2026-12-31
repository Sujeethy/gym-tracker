import { references } from './vitaminData';
import { calculate, defaultDay, type Item } from './diet';
import { dayKey } from './training';
import type { Profile } from './athlete';
import type { Menu } from './menu';

// FDA Daily Values for adults and children aged 4+, not individualized requirements.
// https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels
export const vitamins = [
	['A', 'µg RAE', 900],
	['B1 · Thiamin', 'mg', 1.2],
	['B2 · Riboflavin', 'mg', 1.3],
	['B3 · Niacin', 'mg', 16],
	['B5 · Pantothenic acid', 'mg', 5],
	['B6', 'mg', 1.7],
	['B7 · Biotin', 'µg', 30],
	['B9 · Folate', 'µg DFE', 400],
	['B12', 'µg', 2.4],
	['C', 'mg', 90],
	['D', 'µg', 20],
	['E', 'mg', 15],
	['K', 'µg', 120],
] as const;
export function reference(item: Item) {
	const key = item.vitaminSource;
	return key && Object.hasOwn(references, key) && item.grams
		? references[key as keyof typeof references]
		: undefined;
}
export function reportDays(date: Date, week: boolean, p: Profile, menu: Menu) {
	return Array.from({ length: week ? 7 : 1 }, (_, i) => {
		const stamp = dayKey(date, week ? i - 6 : 0);
		const d = new Date(stamp + 'T12:00');
		return {
			stamp,
			...calculate(p.diet?.[stamp] ?? defaultDay(d, p.diet), d, p.dietMenus?.[stamp] ?? menu),
		};
	});
}
export function summarize(days: ReturnType<typeof reportDays>, actual: boolean) {
	const meals = days.flatMap((d) =>
		d.meals.filter((m) => (actual ? m.status === 'eaten' : !m.skipped))
	);
	const items = meals.flatMap((m) => m.items.filter((i) => i.values.some((x) => x > 0)));
	const missing = [...new Set(items.filter((x) => !reference(x)).map((i) => i.name))];
	const rows = vitamins.map(([name, unit, dv], i) => {
		const values = items.flatMap((x) => {
			const value = reference(x)?.values[i];
			return value == null ? [] : [(value * x.grams!) / 100];
		});
		const total = values.reduce((a, b) => a + b, 0);
		const goal = dv * days.length;
		return {
			name,
			unit,
			total,
			goal,
			percent: (100 * total) / goal,
			known: values.length,
			partial: values.length < items.length,
		};
	});
	return {
		rows,
		missing,
		items,
		meals: meals.length,
		logged: days.reduce((n, d) => n + d.logged, 0),
	};
}
