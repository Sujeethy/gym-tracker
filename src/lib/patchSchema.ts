import { z } from 'zod';
import type { Split, SplitExercise } from '../types/domain';

const SwapExerciseOpSchema = z.object({
	op: z.literal('swap_exercise'),
	split: z.string().min(1),
	target_exercise: z.string().min(1),
	new_exercise: z.string().min(1),
	target_sets: z.number().int().min(1).max(12).optional(),
	target_rep_range: z.string().min(1).max(20).optional(),
	target_rest_sec: z.number().int().min(0).max(600).optional(),
	backups: z.array(z.string().min(1)).optional(),
	notes: z.string().optional(),
});

const UpdateExerciseOpSchema = z.object({
	op: z.literal('update_exercise'),
	split: z.string().min(1),
	exercise: z.string().min(1),
	new_name: z.string().min(1).optional(),
	target_sets: z.number().int().min(1).max(12).optional(),
	target_rep_range: z.string().min(1).max(20).optional(),
	target_rest_sec: z.number().int().min(0).max(600).optional(),
	backups: z.array(z.string().min(1)).optional(),
	notes: z.string().optional(),
});

const AddExerciseOpSchema = z.object({
	op: z.literal('add_exercise'),
	split: z.string().min(1),
	exercise: z.string().min(1),
	target_sets: z.number().int().min(1).max(12).default(3),
	target_rep_range: z.string().min(1).max(20).default('8-12'),
	target_rest_sec: z.number().int().min(0).max(600).default(120),
	backups: z.array(z.string().min(1)).default([]),
	notes: z.string().default(''),
	insert_at: z.number().int().min(0).optional(),
});

const RemoveExerciseOpSchema = z.object({
	op: z.literal('remove_exercise'),
	split: z.string().min(1),
	exercise: z.string().min(1),
});

export const SplitPatchOpSchema = z.discriminatedUnion('op', [
	SwapExerciseOpSchema,
	UpdateExerciseOpSchema,
	AddExerciseOpSchema,
	RemoveExerciseOpSchema,
]);

export const SplitPatchSchema = z.object({
	version: z.literal(1).optional(),
	reason: z.string().optional(),
	ops: z.array(SplitPatchOpSchema).min(1),
});

export type SplitPatch = z.infer<typeof SplitPatchSchema>;

export interface PatchDiffItem {
	op: string;
	splitName: string;
	exerciseName: string;
	before: string;
	after: string;
}

export interface PatchPreviewResult {
	ok: boolean;
	reason: string | null;
	errors: string[];
	diffs: PatchDiffItem[];
	upserts: SplitExercise[];
}

export const PATCH_SCHEMA_PROMPT = `Return ONLY valid JSON matching this split patch schema (no markdown explanation needed):
{
  "version": 1,
  "reason": "short summary of adjustments",
  "ops": [
    {
      "op": "swap_exercise",
      "split": "Push",
      "target_exercise": "Incline Dumbbell Press",
      "new_exercise": "Machine Chest Press",
      "target_sets": 3,
      "target_rep_range": "8-12",
      "target_rest_sec": 150,
      "backups": ["Incline Dumbbell Press", "Push-Ups"],
      "notes": "Shoulder-friendly swap"
    },
    {
      "op": "update_exercise",
      "split": "Pull",
      "exercise": "Lat Pulldown",
      "target_rep_range": "10-12",
      "target_rest_sec": 120,
      "backups": ["Pull-Ups", "Single-Arm Cable Pulldown"]
    },
    {
      "op": "add_exercise",
      "split": "Legs",
      "exercise": "Seated Leg Curl",
      "target_sets": 3,
      "target_rep_range": "10-15",
      "target_rest_sec": 90,
      "backups": ["Lying Leg Curl"]
    },
    {
      "op": "remove_exercise",
      "split": "Legs",
      "exercise": "Standing Calf Raise"
    }
  ]
}`;

function describeExercise(ex: SplitExercise): string {
	const backupsPart = ex.backups.length > 0 ? ` | backups: [${ex.backups.join(', ')}]` : '';
	const notesPart = ex.notes ? ` | "${ex.notes}"` : '';
	return `${ex.name}: ${ex.target_sets}x${ex.target_rep_range}, ${ex.target_rest_sec}s rest${backupsPart}${notesPart}`;
}

export function computePatchPreview(
	rawJson: string,
	splits: Split[],
	exercises: SplitExercise[],
	userId: string
): PatchPreviewResult {
	let parsedRaw: unknown;
	try {
		const cleaned = rawJson
			.trim()
			.replace(/^```(?:json)?\s*/i, '')
			.replace(/```$/, '')
			.trim();
		parsedRaw = JSON.parse(cleaned);
	} catch (err) {
		return {
			ok: false,
			reason: null,
			errors: [
				`Invalid JSON: ${err instanceof Error ? err.message : 'Unable to parse input'}`,
			],
			diffs: [],
			upserts: [],
		};
	}

	const zodResult = SplitPatchSchema.safeParse(parsedRaw);
	if (!zodResult.success) {
		const errors = zodResult.error.issues.map((issue) => {
			const path = issue.path.length > 0 ? issue.path.join('.') : 'root';
			return `${path}: ${issue.message}`;
		});
		return {
			ok: false,
			reason: null,
			errors,
			diffs: [],
			upserts: [],
		};
	}

	const patch = zodResult.data;
	const activeSplits = splits.filter((s) => s.is_active);
	const workingExercises = exercises.map((e) => ({ ...e, backups: [...e.backups] }));
	const changedIds = new Set<string>();
	const diffs: PatchDiffItem[] = [];
	const errors: string[] = [];

	const findSplit = (name: string) =>
		activeSplits.find((s) => s.name.trim().toLowerCase() === name.trim().toLowerCase());

	const findExerciseInSplit = (splitId: string, exName: string) =>
		workingExercises.find(
			(e) =>
				e.is_active &&
				e.split_id === splitId &&
				e.name.trim().toLowerCase() === exName.trim().toLowerCase()
		);

	patch.ops.forEach((op, idx) => {
		const split = findSplit(op.split);
		if (!split) {
			errors.push(`ops[${idx}]: Split "${op.split}" not found`);
			return;
		}

		if (op.op === 'swap_exercise') {
			const target = findExerciseInSplit(split.id, op.target_exercise);
			if (!target) {
				errors.push(
					`ops[${idx}]: Exercise "${op.target_exercise}" not found in "${split.name}"`
				);
				return;
			}
			const before = describeExercise(target);
			target.name = op.new_exercise.trim();
			if (op.target_sets !== undefined) target.target_sets = op.target_sets;
			if (op.target_rep_range !== undefined) target.target_rep_range = op.target_rep_range;
			if (op.target_rest_sec !== undefined) target.target_rest_sec = op.target_rest_sec;
			if (op.backups !== undefined) target.backups = op.backups;
			if (op.notes !== undefined) target.notes = op.notes;
			changedIds.add(target.id);
			diffs.push({
				op: 'Swap',
				splitName: split.name,
				exerciseName: `${op.target_exercise} → ${target.name}`,
				before,
				after: describeExercise(target),
			});
			return;
		}

		if (op.op === 'update_exercise') {
			const target = findExerciseInSplit(split.id, op.exercise);
			if (!target) {
				errors.push(
					`ops[${idx}]: Exercise "${op.exercise}" not found in "${split.name}"`
				);
				return;
			}
			const before = describeExercise(target);
			if (op.new_name !== undefined) target.name = op.new_name.trim();
			if (op.target_sets !== undefined) target.target_sets = op.target_sets;
			if (op.target_rep_range !== undefined) target.target_rep_range = op.target_rep_range;
			if (op.target_rest_sec !== undefined) target.target_rest_sec = op.target_rest_sec;
			if (op.backups !== undefined) target.backups = op.backups;
			if (op.notes !== undefined) target.notes = op.notes;
			changedIds.add(target.id);
			diffs.push({
				op: 'Update',
				splitName: split.name,
				exerciseName: target.name,
				before,
				after: describeExercise(target),
			});
			return;
		}

		if (op.op === 'add_exercise') {
			const existingInSplit = workingExercises
				.filter((e) => e.is_active && e.split_id === split.id)
				.sort((a, b) => a.sort_order - b.sort_order);

			const insertAt =
				op.insert_at !== undefined
					? Math.min(op.insert_at, existingInSplit.length)
					: existingInSplit.length;

			const created: SplitExercise = {
				id: crypto.randomUUID(),
				user_id: userId,
				split_id: split.id,
				name: op.exercise.trim(),
				sort_order: insertAt,
				target_sets: op.target_sets,
				target_rep_range: op.target_rep_range,
				target_rest_sec: op.target_rest_sec,
				backups: op.backups,
				notes: op.notes,
				is_active: true,
			};

			// Shift subsequent items
			existingInSplit.forEach((ex, i) => {
				if (i >= insertAt) {
					ex.sort_order = i + 1;
					changedIds.add(ex.id);
				}
			});

			workingExercises.push(created);
			changedIds.add(created.id);
			diffs.push({
				op: 'Add',
				splitName: split.name,
				exerciseName: created.name,
				before: '(not in split)',
				after: describeExercise(created),
			});
			return;
		}

		if (op.op === 'remove_exercise') {
			const target = findExerciseInSplit(split.id, op.exercise);
			if (!target) {
				errors.push(
					`ops[${idx}]: Exercise "${op.exercise}" not found in "${split.name}"`
				);
				return;
			}
			const before = describeExercise(target);
			target.is_active = false;
			changedIds.add(target.id);
			diffs.push({
				op: 'Remove',
				splitName: split.name,
				exerciseName: target.name,
				before,
				after: '(archived from split)',
			});
		}
	});

	if (errors.length > 0) {
		return {
			ok: false,
			reason: patch.reason ?? null,
			errors,
			diffs: [],
			upserts: [],
		};
	}

	const upserts = workingExercises.filter((e) => changedIds.has(e.id));
	return {
		ok: true,
		reason: patch.reason ?? null,
		errors: [],
		diffs,
		upserts,
	};
}
