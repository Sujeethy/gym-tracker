import { describe, it, expect } from 'vitest';
import {
	calculate,
	reschedule,
	dayType,
	defaultDay,
	meal,
	riceFor,
	rebalance,
	changeBase,
} from '../diet';
import { menuSchema } from '../menu';
import type { DietDay } from '../dietSchema';
// Synthetic reference values keep the personal menu out of test fixtures.
const food = ['Ingredient', '1 portion', 100, 10, 12, 2];
const rice = [68, 200, 240, 5, 54, 0.4];
const menu = menuSchema.parse({
	version: 1,
	foods: Object.fromEntries(
		Object.keys(menuSchema.shape.foods.shape).map((k) => [
			k,
			['salt', 'creatine'].includes(k) ? ['Mix', 'portion', 0, 0, 0, 0] : food,
		])
	),
	ricePortions: Object.fromEntries(
		Object.keys(menuSchema.shape.ricePortions.shape).map((k) => [k, rice])
	),
	target: [1800, 120, 230, 40],
	bands: [
		[1700, 1900],
		[80, 170],
		[180, 270],
		[25, 55],
	],
	notes: [],
	reference: { maintenance: 1600, kg: 70, minGain: 0.1, maxGain: 0.3 },
});
const date = new Date('2026-12-14T12:00');
describe('Device menu', () => {
	it('keeps ingredients from the logged shake through schedule changes', () => {
		const d: DietDay = { meals: { shake: { status: 'eaten' } } };
		const rest = reschedule(d, date, 'rest');
		expect(
			calculate(rest, date, menu)
				.meals.find((m) => m.slot === 'shake')!
				.items.map((i) => i.key)
		).toContain('salt');
		expect(
			calculate({ ...rest, meals: { shake: { status: 'planned' } } }, date, menu).meals.flatMap(
				(m) => m.items.map((i) => i.key)
			)
		).not.toContain('salt');
	});
	it('reorders food by local weekday with a per-day override', () => {
		const days = Array.from({ length: 7 }, (_, i) => dayType(new Date(2026, 11, 14 + i)));
		expect(days).toEqual(['workout', 'workout', 'rest', 'workout', 'workout', 'workout', 'rest']);
		const d = defaultDay(date);
		const a = calculate(d, date, menu),
			b = calculate({ ...d, schedule: 'rest' }, date, menu);
		expect(a.meals.map((r) => r.slot)).toEqual(['breakfast', 'snack', 'shake', 'oats', 'dinner']);
		expect(b.meals.map((r) => r.slot)).toEqual(['breakfast', 'oats', 'snack', 'shake', 'dinner']);
		expect(a.total).toEqual(b.total);
		expect(a.actual).toEqual([0, 0, 0, 0]);
		expect(b.meals.flatMap((r) => r.items).some((i) => i.key === 'salt')).toBe(false);
	});
	it('uses supplied rice values and converts adjusted servings both ways', () => {
		expect(riceFor('dinner', { rice: { unit: 'raw', g: 34 } }, menu)).toEqual({
			raw: 34,
			cooked: 100,
			values: [120, 2.5, 27, 0.2],
		});
		expect(riceFor('breakfast', { rice: { unit: 'cooked', g: 300 } }, menu).raw).toBe(102);
		expect(riceFor('breakfast', {}, menu).cooked).toBe(200);
	});
	it('counts each oil share once and keeps batch suggestions separate from saved logs', () => {
		const day: DietDay = {
			meals: {
				breakfast: { base: 'soya', curryOil: 1 },
				dinner: { base: 'chicken', status: 'eaten' },
			},
		};
		const plan = calculate(day, date, menu);
		expect(plan.oil).toBe(6);
		expect(plan.actual).toEqual([362.5, 15, 66, 4.9]);
		expect(defaultDay(new Date(2026, 11, 15), { '2026-12-14': day }).meals.breakfast?.base).toBe(
			'chicken'
		);
		expect(meal('dinner', changeBase(day.meals.dinner!, 'paneer', true), true, menu).oil).toBe(0);
	});
	it('respects skips and replacements without changing completed meals', () => {
		const day: DietDay = {
			meals: {
				...defaultDay(date).meals,
				breakfast: { base: 'soya', status: 'eaten' },
				snack: { status: 'skipped' },
				shake: {
					extras: [
						{ name: 'Swap', portion: '1 bowl', replace: 'meal', values: [200, 20, 22, 2], oil: 1 },
					],
				},
			},
		};
		const plan = calculate(day, date, menu);
		expect(plan.meals[1].counted[0]).toBe(0);
		expect(plan.meals[2].values).toEqual([200, 20, 22, 2]);
		const suggestion = rebalance(day, date, menu);
		expect(suggestion?.slot).toBe('dinner');
		expect(suggestion?.plan.actual).toEqual(plan.actual);
		expect(day.meals.dinner?.rice).toBeUndefined();
	});
	it('rejects incomplete imports', () =>
		expect(() => menuSchema.parse({ ...menu, foods: {} })).toThrow());
});
