import { useState } from 'react';
import { Sheet } from '../workout/Tools';
import { revise, dateLabel } from '../../lib/logbook';
import type { WorkoutSession, WorkoutSet, SplitExercise } from '../../types/domain';
import { appConfirm } from '../common/DialogHost';
export default function EditWorkout({
	session,
	sets,
	exercises,
	close,
	sync,
}: {
	session: WorkoutSession;
	sets: WorkoutSet[];
	exercises: SplitExercise[];
	close: () => void;
	sync: () => void;
}) {
	const [original] = useState(() =>
		sets
			.filter((s) => s.session_id === session.id)
			.sort(
				(a, b) =>
					Date.parse(a.completed_at) - Date.parse(b.completed_at) || a.set_number - b.set_number
			)
	);
	const [rows, set] = useState(original),
		[note, write] = useState(session.session_note),
		[error, say] = useState(''),
		[busy, lock] = useState(false);
	const plan = exercises.filter((e) => e.split_id === session.split_id);
	function change(id: string, patch: Partial<WorkoutSet>) {
		set(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
	}
	function add(name: string) {
		const prev = rows.filter((r) => r.exercise_name === name).at(-1);
		set([
			...rows,
			{
				id: crypto.randomUUID(),
				session_id: session.id,
				user_id: session.user_id,
				exercise_name: name,
				weight_kg: prev?.weight_kg ?? 0,
				reps: prev?.reps ?? 10,
				rir: null,
				set_number: 1,
				completed_at: session.ended_at,
				actual_rest_sec: null,
				target_rest_sec: plan.find((e) => e.name === name)?.target_rest_sec ?? 120,
				note: null,
				swap_reason: null,
				swapped_for: prev?.swapped_for ?? null,
			},
		]);
	}
	const removed = original.filter((o) => !rows.some((r) => r.id === o.id)).length;
	return (
		<Sheet title="Edit workout" close={close}>
			<form
				className="log-edit"
				onSubmit={async (e) => {
					e.preventDefault();
					if (
						removed &&
						!(await appConfirm({
							title: `Remove ${removed} saved set${removed === 1 ? '' : 's'}?`,
							description: 'Removed sets will be deleted from this workout after saving.',
							confirmLabel: 'Remove & Save',
						}))
					)
						return;
					lock(true);
					try {
						await revise(session, original, rows, note);
						sync();
						close();
					} catch {
						say('Could not save. Check the values or reopen the workout if it changed.');
						lock(false);
					}
				}}
			>
				<b>
					{session.split_name} · {dateLabel(session)}
				</b>
				<p>Correct a set or add missed work. The original workout time stays the same.</p>
				<datalist id="ex-list">
					{[...new Set(exercises.map((e) => e.name))].map((n) => (
						<option key={n}>{n}</option>
					))}
				</datalist>
				{rows.map((r, i) => (
					<fieldset key={r.id}>
						<legend>
							Set {rows.slice(0, i + 1).filter((v) => v.exercise_name === r.exercise_name).length}{' '}
							{r.swapped_for ? ' · for ' + r.swapped_for : ''}
						</legend>
						<input
							list="ex-list"
							aria-label="Exercise name"
							value={r.exercise_name}
							required
							pattern=".*\S.*"
							onChange={(e) => change(r.id, { exercise_name: e.target.value })}
						/>
						<div className="trio">
							{(['weight_kg', 'reps', 'rir'] as const).map((k, j) => (
								<label key={k}>
									{['kg', 'Reps', 'RIR'][j]}
									<input
										type="number"
										required={j !== 2}
										min={j === 1 ? 1 : 0}
										step={j === 0 ? 'any' : 1}
										defaultValue={r[k] ?? ''}
										onChange={(e) =>
											change(r.id, { [k]: e.target.value === '' ? null : +e.target.value })
										}
									/>
								</label>
							))}
						</div>
						<div className="line">
							<button type="button" className="link" onClick={() => add(r.exercise_name)}>
								+ Same lift
							</button>
							<button
								type="button"
								className="link"
								onClick={() => set(rows.filter((v) => v.id !== r.id))}
							>
								Remove set
							</button>
						</div>
					</fieldset>
				))}
				<select aria-label="Add planned exercise" value="" onChange={(e) => add(e.target.value)}>
					<option value="" disabled>
						Add a missed exercise…
					</option>
					{plan.map((e) => (
						<option key={e.id}>{e.name}</option>
					))}
				</select>
				<button className="secondary" type="button" onClick={() => add('')}>
					+ Custom exercise
				</button>
				<label>
					Workout notes
					<textarea value={note} onChange={(e) => write(e.target.value)} />
				</label>
				{error && <p role="alert">{error}</p>}
				<button className="cta" disabled={!rows.length || busy}>
					Save changes · {rows.length} sets
				</button>
			</form>
		</Sheet>
	);
}
