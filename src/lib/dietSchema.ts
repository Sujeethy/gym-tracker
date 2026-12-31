import { z } from 'zod';
const amount = z.number().finite().nonnegative().max(30000);
export const macros = z.tuple([amount, amount, amount, amount]);
const extra = z.object({
	name: z.string().trim().min(1).max(100),
	portion: z.string().trim().min(1).max(100),
	values: macros,
	oil: amount,
	replace: z.string().optional(),
	vitaminSource: z.string().optional(),
	grams: amount.optional(),
});
export const slots = ['breakfast', 'snack', 'shake', 'oats', 'dinner'] as const;
export const proteins = ['chicken', 'soya', 'paneer'] as const;
export const settings = z.object({
	loggedSchedule: z.enum(['workout', 'rest']).optional(),
	status: z.enum(['planned', 'eaten', 'skipped']).optional(),
	base: z.enum(proteins).optional(),
	curry: z.enum(['plain', 'veg', 'dal']).optional(),
	rice: z.object({ unit: z.enum(['raw', 'cooked']), g: amount }).optional(),
	oil: amount.optional(),
	curryOil: amount.optional(),
	omit: z.array(z.string()).optional(),
	portions: z.record(amount.max(10)).optional(),
	extras: z.array(extra).optional(),
});
export const dietDay = z.object({
	schedule: z.enum(['workout', 'rest']).optional(),
	meals: z.record(z.enum(slots), settings),
});
export type DietDay = z.infer<typeof dietDay>;
export type Meal = z.infer<typeof settings>;
export type FoodExtra = z.infer<typeof extra>;
export type Macros = z.infer<typeof macros>;
export type Slot = (typeof slots)[number];
export type Protein = (typeof proteins)[number];
