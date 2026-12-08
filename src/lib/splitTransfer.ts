import { z } from 'zod';
import { db } from './db';
import { enqueueMutation } from './sync';
import type { Split, SplitExercise } from '../types/domain';

const ExportedExerciseSchema = z.object({
	name: z.string().trim().min(1, 'Exercise name is required'),
	target_sets: z.number().int().min(1).max(20).default(3),
	target_rep_range: z.string().trim().min(1).max(30).default('8-12'),
	target_rest_sec: z.number().int().min(0).max(900).default(120),
	backups: z.array(z.string().trim().min(1)).default([]),
	notes: z.string().default(''),
});

const ExportedSplitSchema = z.object({
	name: z.string().trim().min(1, 'Split name is required'),
	exercises: z.array(ExportedExerciseSchema),
});

export const SplitExportSchema = z.object({
	version: z.literal(1).default(1),
	exported_at: z.string().optional(),
	splits: z.array(ExportedSplitSchema).min(1, 'At least one split is required'),
});

export type SplitExportPayload = z.infer<typeof SplitExportSchema>;

export type ParseImportResult =
	| { ok: true; data: SplitExportPayload }
	| { ok: false; errors: string[] };

export function serializeSplitsForExport(
	splits: Split[],
	exercises: SplitExercise[]
): string {
	const activeSplits = splits
		.filter((s) => s.is_active)
		.sort((a, b) => a.sort_order - b.sort_order);

	const payload: SplitExportPayload = {
		version: 1,
		exported_at: new Date().toISOString(),
		splits: activeSplits.map((s) => ({
			name: s.name,
			exercises: exercises
				.filter((e) => e.is_active && e.split_id === s.id)
				.sort((a, b) => a.sort_order - b.sort_order)
				.map((e) => ({
					name: e.name,
					target_sets: e.target_sets,
					target_rep_range: e.target_rep_range,
					target_rest_sec: e.target_rest_sec,
					backups: e.backups,
					notes: e.notes,
				})),
		})),
	};

	return JSON.stringify(payload, null, 2);
}

export function parseImportedSplits(rawText: string): ParseImportResult {
	let parsed: unknown;
	try {
		const cleaned = rawText
			.trim()
			.replace(/^```(?:json)?\s*/i, '')
			.replace(/```$/, '')
			.trim();
		parsed = JSON.parse(cleaned);
	} catch (err) {
		return {
			ok: false,
			errors: [
				`Invalid JSON: ${err instanceof Error ? err.message : 'Unable to parse input'}`,
			],
		};
	}

	const res = SplitExportSchema.safeParse(parsed);
	if (!res.success) {
		return {
			ok: false,
			errors: res.error.issues.map((issue) => {
				const path = issue.path.length > 0 ? issue.path.join('.') : 'root';
				return `${path}: ${issue.message}`;
			}),
		};
	}

	return { ok: true, data: res.data };
}

export async function applyImportedSplitsToDb(
	userId: string,
	data: SplitExportPayload,
	mode: 'replace' | 'merge'
): Promise<string | null> {
	const nowIso = new Date().toISOString();
	const existingSplits = await db.splits
		.where('user_id')
		.equals(userId)
		.filter((s) => s.is_active)
		.sortBy('sort_order');

	const existingExercises = await db.splitExercises
		.where('user_id')
		.equals(userId)
		.filter((e) => e.is_active)
		.toArray();

	let firstSplitId: string | null = null;

	await db.transaction('rw', db.splits, db.splitExercises, db.syncQueue, async () => {
		if (mode === 'replace') {
			for (const oldSplit of existingSplits) {
				const archived: Split = {
					...oldSplit,
					is_active: false,
					updated_at: nowIso,
				};
				await db.splits.put(archived);
				await enqueueMutation('upsert', 'splits', archived.id, { ...archived });
			}

			for (const [splitIdx, sp] of data.splits.entries()) {
				const splitId = crypto.randomUUID();
				if (!firstSplitId) firstSplitId = splitId;

				const newSplit: Split = {
					id: splitId,
					user_id: userId,
					name: sp.name,
					sort_order: splitIdx,
					is_active: true,
					updated_at: nowIso,
				};
				await db.splits.put(newSplit);
				await enqueueMutation('upsert', 'splits', newSplit.id, { ...newSplit });

				for (const [exIdx, ex] of sp.exercises.entries()) {
					const newEx: SplitExercise = {
						id: crypto.randomUUID(),
						user_id: userId,
						split_id: splitId,
						name: ex.name,
						sort_order: exIdx,
						target_sets: ex.target_sets,
						target_rep_range: ex.target_rep_range,
						target_rest_sec: ex.target_rest_sec,
						backups: ex.backups,
						notes: ex.notes,
						is_active: true,
					};
					await db.splitExercises.put(newEx);
					await enqueueMutation('upsert', 'split_exercises', newEx.id, { ...newEx });
				}
			}
			return;
		}

		// Merge mode: match existing active splits by case-insensitive name
		let nextSortOrder = existingSplits.length;
		for (const sp of data.splits) {
			const match = existingSplits.find(
				(s) => s.name.trim().toLowerCase() === sp.name.trim().toLowerCase()
			);

			let targetSplitId: string;
			if (match) {
				targetSplitId = match.id;
				const updatedSplit: Split = {
					...match,
					name: sp.name,
					updated_at: nowIso,
				};
				await db.splits.put(updatedSplit);
				await enqueueMutation('upsert', 'splits', updatedSplit.id, {
					...updatedSplit,
				});

				// Archive old exercises for the matched split before inserting the imported list
				const oldExs = existingExercises.filter((e) => e.split_id === match.id);
				for (const oldEx of oldExs) {
					const archivedEx: SplitExercise = { ...oldEx, is_active: false };
					await db.splitExercises.put(archivedEx);
					await enqueueMutation('upsert', 'split_exercises', archivedEx.id, {
						...archivedEx,
					});
				}
			} else {
				targetSplitId = crypto.randomUUID();
				const createdSplit: Split = {
					id: targetSplitId,
					user_id: userId,
					name: sp.name,
					sort_order: nextSortOrder++,
					is_active: true,
					updated_at: nowIso,
				};
				await db.splits.put(createdSplit);
				await enqueueMutation('upsert', 'splits', createdSplit.id, {
					...createdSplit,
				});
			}

			if (!firstSplitId) firstSplitId = targetSplitId;

			for (const [exIdx, ex] of sp.exercises.entries()) {
				const newEx: SplitExercise = {
					id: crypto.randomUUID(),
					user_id: userId,
					split_id: targetSplitId,
					name: ex.name,
					sort_order: exIdx,
					target_sets: ex.target_sets,
					target_rep_range: ex.target_rep_range,
					target_rest_sec: ex.target_rest_sec,
					backups: ex.backups,
					notes: ex.notes,
					is_active: true,
				};
				await db.splitExercises.put(newEx);
				await enqueueMutation('upsert', 'split_exercises', newEx.id, { ...newEx });
			}
		}
	});

	return firstSplitId;
}
