import type { ActiveWorkoutSession, SplitExercise } from '../types/domain';
import { parseWarmupsFromNotes } from './warmups';

// Only the WU rows follow the template. Feelers and user-created ramps stay local.
export function refreshWarmups(session: ActiveWorkoutSession, rows: SplitExercise[]) {
	let changed = false;
	const exercises = session.exercises.map((ex) => {
		const row = rows.find(
			(r) =>
				r.id === ex.splitExerciseId &&
				r.is_active &&
				r.user_id === session.userId &&
				r.split_id === session.splitId &&
				r.name === ex.exerciseName
		);
		if (!row || ex.swappedFor || ex.sets.some((s) => s.completed)) return ex;
		const current = ex.warmups ?? [];
		if (current.some((w) => w.completed)) return ex;
		const isWU = (w: { label: string }) => /^WU \d+$/.test(w.label);
		const previous = current.filter(isWU);
		const { warmups, cleanNotes } = parseWarmupsFromNotes(row.notes);
		const next = warmups.filter(isWU);
		if (
			!next.length ||
			(previous.length === next.length &&
				next.every(
					(w, i) =>
						w.prescription === previous[i].prescription &&
						w.targetRestSec === previous[i].targetRestSec
				))
		)
			return ex;
		changed = true;
		const updated = next.map((w) => ({
			...w,
			id: crypto.randomUUID(),
			completed: false,
			completedAt: null,
		}));
		return {
			...ex,
			warmups: [...updated, ...current.filter((w) => !isWU(w))],
			notes:
				cleanNotes && (!ex.notes || cleanNotes.startsWith(ex.notes + ' | '))
					? cleanNotes
					: ex.notes,
		};
	});
	return changed ? { ...session, exercises } : session;
}
