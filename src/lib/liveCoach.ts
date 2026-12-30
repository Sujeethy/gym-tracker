import { z } from 'zod';
import type { ActiveExerciseDraft, ActiveWorkoutSession } from '../types/domain';

const updateSchema = z.object({
	id: z.string().uuid(),
	user_id: z.string(),
	session_id: z.string(),
	expected: z.object({ id: z.string() }).passthrough().nullable(),
	plan: z
		.object({
			name: z.string().trim().min(1).max(120),
			sets: z
				.array(
					z
						.object({
							weightKg: z.number().finite().min(0).max(1000),
							reps: z.number().int().min(1).max(200),
						})
						.strict()
				)
				.min(1)
				.max(12),
			restSec: z.number().int().min(15).max(600).optional(),
			note: z.string().trim().max(400).optional(),
		})
		.strict(),
});

// JSONB changes object key order. Compare the actual exercise, including any local edits.
function snapshot(value: unknown) {
	return JSON.stringify(value, (_, v) =>
		v && typeof v === 'object' && !Array.isArray(v)
			? Object.fromEntries(
					Object.keys(v)
						.sort()
						.map((k) => [k, v[k]])
				)
			: v
	);
}

export function receivePlans(session: ActiveWorkoutSession, rows: unknown[]) {
	let exercises = session.exercises;
	const seen = new Set(session.coachReceipts);
	const messages: string[] = [];
	let focus: string | undefined;
	for (const row of rows) {
		const result = updateSchema.safeParse(row);
		if (!result.success) continue;
		const { id, user_id, session_id, expected, plan } = result.data;
		if (user_id !== session.userId || session_id !== session.sessionId || seen.has(id)) continue;
		seen.add(id);
		const old = exercises.find((e) => e.id === expected?.id);
		if (
			expected &&
			(!old || snapshot(old) !== snapshot(expected) || old.sets.every((s) => s.completed))
		) {
			messages.push('Skipped an outdated change for ' + plan.name + '. Your entries were kept.');
			continue;
		}
		if (
			!expected &&
			exercises.some((e) => e.exerciseName.toLowerCase() === plan.name.toLowerCase())
		) {
			messages.push(plan.name + ' already exists. Kept your entries.');
			continue;
		}
		const done = old?.sets.filter((s) => s.completed) ?? [];
		const pending = old?.sets.filter((s) => !s.completed) ?? [];
		const swap = !!old && old.exerciseName !== plan.name;
		const rest = plan.restSec ?? old?.targetRestSec ?? 90;
		const split = !!old && done.length > 0 && (swap || rest !== old.targetRestSec);
		const kept = split ? [] : done;
		const reps = plan.sets.map((s) => s.reps);
		const next: ActiveExerciseDraft = {
			id: old?.id ?? id,
			exerciseName: plan.name,
			plannedExerciseName: old?.plannedExerciseName ?? plan.name,
			splitExerciseId: old?.splitExerciseId ?? null,
			targetSets: kept.length + plan.sets.length,
			targetRepRange: [...new Set([Math.min(...reps), Math.max(...reps)])].join('-'),
			targetRestSec: rest,
			backups: old?.backups ?? [],
			notes: [swap ? '' : old?.notes, plan.note].filter(Boolean).join(' · '),
			swappedFor: swap ? old.plannedExerciseName : (old?.swappedFor ?? null),
			swapReason: swap ? null : (old?.swapReason ?? null),
			warmups: split ? [] : swap ? old.warmups?.filter((w) => w.completed) : old?.warmups,
			sets: [
				...kept,
				...plan.sets.map((target, i) => {
					const previous = swap ? undefined : pending[i];
					return {
						lastWeightKg: null,
						lastReps: null,
						rir: null,
						note: '',
						...previous,
						...target,
						coachTarget: true,
						id: previous?.id ?? crypto.randomUUID(),
						setNumber: kept.length + i + 1,
						completed: false,
						completedAt: null,
						actualRestSec: null,
					};
				}),
			],
		};
		const prior = split
			? [{ ...old, id, splitExerciseId: null, sets: done, targetSets: done.length }]
			: [];
		exercises = old
			? exercises.flatMap((e) => (e === old ? [...prior, next] : [e]))
			: [...exercises, next];
		focus = next.id;
		messages.push(
			(swap ? old.exerciseName + ' → ' : '') +
				plan.name +
				' · ' +
				plan.sets.map((s) => s.weightKg + ' kg × ' + s.reps).join(', ') +
				(plan.note ? ' · ' + plan.note : '')
		);
	}
	if (!messages.length) return null;
	// Undo restores the plan but keeps receipts so reconnects cannot replay the same edits.
	const before = { ...session, coachReceipts: [...seen] };
	return { before, after: { ...before, exercises }, messages, focus };
}
