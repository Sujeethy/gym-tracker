import { z } from 'zod';
const n = z.number().finite().min(0).max(30000);
const name = z.string().trim().min(1).max(300);
const food = z.tuple([name, name, n, n, n, n]);
const rice = z.tuple([n, n, n, n, n, n]);
const range = z.tuple([n, n.positive()]).refine(([a, b]) => a <= b);
export const menuSchema = z.object({
	version: z.literal(1),
	cloud: z
		.object({
			slug: name,
			updated: name,
			grams: z.record(n),
			schedule: z.record(
				z.array(z.tuple([z.enum(['breakfast', 'snack', 'shake', 'oats', 'dinner']), name, name]))
			),
			swaps: z.array(
				z.object({
					title: name,
					slot: z.enum(['snack', 'oats', 'dinner']),
					values: z.tuple([n, n, n, n]),
				})
			),
		})
		.optional(),
	foods: z.object({
		chicken: food,
		soya: food,
		paneer: food,
		veg: food,
		dal: food,
		chana: food,
		banana: food,
		seeds: food,
		pea: food,
		dates: food,
		creatine: food,
		salt: food,
		oats: food,
		curd: food,
		peanuts: food,
	}),
	ricePortions: z.object({
		plain: rice,
		veg: rice,
		dal: rice,
		chicken: rice,
		soyaVeg: rice,
		soyaDal: rice,
		paneerVeg: rice,
		paneerDal: rice,
	}),
	bands: z.tuple([range, range, range, range]),
	target: z.tuple([n, n, n, n]),
	reference: z.object({ kg: n, maintenance: n, minGain: n, maxGain: n }),
	notes: name.array().max(10),
});
export type Menu = z.infer<typeof menuSchema>;
export function parseMenu(raw: string) {
	if (raw.length > 24000) throw Error('Invalid file');
	return menuSchema.parse(JSON.parse(raw.replace(/^\uFEFF/, '')));
}
export async function unpackMenu(encoded: string) {
	if (encoded.length > 20000) throw Error('Too large');
	const body = Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
		c.charCodeAt(0)
	);
	const reader = new Blob([body]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
	const decoder = new TextDecoder();
	let raw = '';
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		raw += decoder.decode(value, { stream: true });
		if (raw.length > 24000) {
			await reader.cancel();
			throw Error('Too large');
		}
	}
	return parseMenu(raw + decoder.decode());
}
