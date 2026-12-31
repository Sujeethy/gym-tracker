import { menuSchema, type Menu } from './menu';
import { supabase } from './supabase';
import type { Slot } from './dietSchema';

type RecordRow = Record<string, string | number | null>;
const templates: Record<string, Slot> = {
	breakfast: 'breakfast',
	carb_fill: 'snack',
	protein_shake: 'shake',
	oats_meal: 'oats',
	dinner: 'dinner',
};
function num(v: RecordRow[string]) {
	if (v == null || v === '' || !Number.isFinite(Number(v))) throw Error('Missing menu value');
	return Number(v);
}
export function buildMenu(
	p: RecordRow,
	rows: RecordRow[],
	times: RecordRow[],
	adjustments: RecordRow[]
): Menu {
	const from = (template: string, option: string, pattern: RegExp) => {
		const row = rows.find(
			(x) =>
				x.template_key === template && x.option_key === option && pattern.test(String(x.item_name))
		);
		if (!row) throw Error('Missing serving ' + template);
		return row;
	};
	const grams: Record<string, number> = {};
	const macros = (r: RecordRow) => [r.kcal, r.protein_g, r.carbs_g, r.fat_g].map(num);
	const foods: Record<string, unknown> = {
		salt: ['Salt', '¼ tsp', 0, 0, 0, 0],
		dates: ['Dates', 'Not included', 0, 0, 0, 0],
	};
	function add(key: string, r: RecordRow) {
		const g = num(key === 'chicken' ? r.cooked_g : (r.raw_g ?? r.cooked_g));
		grams[key] = g;
		foods[key] = [
			String(r.item_name).replace(/\s*\(\+1\/4 tsp salt.*$/i, ''),
			r.raw_g && r.cooked_g ? r.raw_g + ' g raw / ' + r.cooked_g + ' g cooked' : g + ' g',
			...macros(r),
		];
	}
	for (const k of ['chicken', 'soya', 'paneer'])
		add(k, from('breakfast', k, /chicken|soya|paneer/i));
	for (const k of ['veg', 'dal']) add(k, from('breakfast', k + '_curry', /curry/i));
	for (const [t, patterns] of Object.entries({
		carb_fill: { chana: /chana/i, banana: /banana/i, seeds: /pomegranate/i },
		oats_meal: { oats: /oats/i, curd: /curd/i, peanuts: /peanuts/i },
		protein_shake: { pea: /protein/i, creatine: /creatine/i },
	})) {
		for (const [key, re] of Object.entries(patterns)) add(key, from(t, 'default', re));
	}
	const dates = rows.find(
		(r) => r.template_key === 'protein_shake' && /dates/i.test(String(r.item_name))
	);
	if (dates) add('dates', dates);
	const ricePortions: Record<string, number[]> = {};
	for (const [key, o] of Object.entries({
		plain: 'plain_rice',
		veg: 'veg_curry',
		dal: 'dal_curry',
		chicken: 'chicken_night',
		soyaVeg: 'soya_veg',
		soyaDal: 'soya_dal',
		paneerVeg: 'paneer_veg',
		paneerDal: 'paneer_dal',
	})) {
		const r = from(['plain', 'veg', 'dal'].includes(key) ? 'breakfast' : 'dinner', o, /rice/i);
		ricePortions[key] = [num(r.raw_g), num(r.cooked_g), ...macros(r)];
	}
	const schedule: Record<string, unknown> = {};
	for (const type of ['rest', 'workout']) {
		const slots = times
			.filter((r) => r.day_type === type)
			.sort((a, b) => num(a.slot_number) - num(b.slot_number))
			.map((r) => [templates[String(r.template_key)], r.target_time, r.slot_label]);
		if (slots.length !== 5 || new Set(slots.map((x) => x[0])).size !== 5)
			throw Error('Incomplete schedule');
		schedule[type] = slots;
	}
	const bands = ['kcal', 'protein', 'carbs', 'fat'].map((k) =>
		['min', 'max'].map((b) => num(p[k + '_' + b + (k === 'kcal' ? '' : '_g')]))
	);
	const swaps = adjustments
		.filter((x) => x.category === 'food_swap')
		.map((x) => ({
			title: x.title,
			slot: ({ 2: 'snack', 4: 'oats', 5: 'dinner' } as Record<number, string>)[
				num(x.applies_to_slot)
			],
			values: [x.kcal_delta, x.protein_delta_g, x.carbs_delta_g, x.fat_delta_g].map(num),
		}));
	return menuSchema.parse({
		version: 1,
		cloud: { slug: p.slug, updated: p.updated_at, grams, schedule, swaps },
		foods,
		ricePortions,
		bands,
		target: bands.map(([l, h], i) => (i ? Math.round((l + h) * 5) / 10 : num(p.kcal_avg))),
		reference: { kg: 0, maintenance: 0, minGain: 0, maxGain: 0 },
		notes: [p.notes, p.weekly_gain_target_kg].filter(Boolean),
	});
}
export async function getMenu(uid: string) {
	const client = supabase!;
	const { data: p, error } = await client
		.from('diet_plans')
		.select('*')
		.eq('user_id', uid)
		.eq('is_active', true)
		.maybeSingle();
	if (error) throw error;
	if (!p) return;
	const [rows, times, adjustments] = await Promise.all(
		['diet_template_items', 'diet_day_schedules', 'diet_adjustments'].map(async (table) => {
			const r = await client.from(table).select('*').eq('user_id', uid).eq('plan_slug', p.slug);
			if (r.error) throw r.error;
			return r.data;
		})
	);
	return buildMenu(p, rows, times, adjustments);
}
