import { prescription } from '../../lib/coach';
import { Machine } from './Coach';
import { useState } from 'react';
import { Sheet } from './Tools';
import type { ActiveExerciseDraft, ActiveWorkoutSession, WorkoutSet } from '../../types/domain';
import { gear, equipmentKey, type Profile } from '../../lib/athlete';
import { updateProfile } from '../../hooks/useAthlete';

export function Equipment({ name, p, uid }: { name: string; p: Profile; uid: string }) {
	const info = gear(p, name);
	const [open, show] = useState(false);
	return (
		<>
			<button className="link" onClick={() => show(true)}>
				Equipment
			</button>
			{open && (
				<Sheet title={name} close={() => show(false)}>
					<p className="fine">
						{p.gym || 'Home gym'} · Change gym in Athlete → Profile. A different load convention
						starts a separate comparison group.
					</p>
					<form
						className="surface mt-3"
						onSubmit={async (e) => {
							e.preventDefault();
							const f = new FormData(e.currentTarget);
							await updateProfile(uid, (v) => ({
								...v,
								setups: {
									...v.setups,
									[equipmentKey(v, name)]: {
										...info,
										...Object.fromEntries(
											['pin', 'seat', 'grip', 'stack', 'url'].map((k) => [
												k,
												String(f.get(k) || ''),
											])
										),
										cue: String(f.get('cue')),
										unit: String(f.get('unit')),
										step: Number(f.get('step')),
										target: Number(f.get('target')),
										reps: Number(f.get('reps')),
										alias: String(f.get('alias')).trim(),
										pinned: f.has('pinned'),
										available: !f.has('unavailable'),
									},
								},
							}));
							show(false);
						}}
					>
						<label>
							Seat, grip, cable or technique cue
							<input name="cue" defaultValue={info.cue} />
						</label>
						<Machine uid={uid} p={p} name={name} />
						<div className="duo">
							<label>
								Weight convention
								<select name="unit" defaultValue={info.unit}>
									{['Logged kg', 'Per hand', 'Total', 'Added weight', 'Machine stack'].map((s) => (
										<option key={s}>{s}</option>
									))}
								</select>
							</label>
							<label>
								Increment (kg)
								<input
									name="step"
									type="number"
									min=".01"
									step=".01"
									max="100"
									placeholder="Global"
									defaultValue={info.step || ''}
								/>
							</label>
						</div>
						<div className="duo">
							<label>
								Goal (kg)
								<input
									name="target"
									type="number"
									min="0"
									step=".01"
									defaultValue={info.target || ''}
								/>
							</label>
							<label>
								Goal reps
								<input name="reps" type="number" min="1" defaultValue={info.reps || 8} />
							</label>
						</div>
						<label>
							Compare as · identical exercise only
							<input name="alias" placeholder="Original exercise name" defaultValue={info.alias} />
						</label>
						<label className="checkline">
							<input type="checkbox" name="pinned" defaultChecked={info.pinned} />
							Pin for short workouts
						</label>
						<label className="checkline">
							<input type="checkbox" name="unavailable" defaultChecked={!info.available} />
							Unavailable at this gym
						</label>
						<button className="cta">Save equipment</button>
					</form>
				</Sheet>
			)}
		</>
	);
}

export function Target({
	exercise: ex,
	p,
	history,
	step,
	apply,
	light,
}: {
	exercise: ActiveExerciseDraft;
	p: Profile;
	history: WorkoutSet[];
	step: number;
	apply: (id: string, w: number, r: number) => void;
	light: boolean;
}) {
	const suggestion = prescription(ex, [...history].reverse(), p, step, light, new Date()).find(
		(r) => r.apply && r.last && (r.weight !== r.last.weight_kg || r.reps !== r.last.reps)
	);
	if (!suggestion) return null;
	const goal = {
		w: suggestion.weight,
		r: suggestion.reps,
		why: suggestion.why,
		number: ex.sets[suggestion.index].setNumber,
	};
	const set = ex.sets.find((s) => s.setNumber === goal.number);
	if (
		!set ||
		set.completed ||
		(set.kind && set.kind !== 'Working') ||
		(set.side && set.side !== 'Both')
	)
		return null;
	return (
		<div className="inset text-xs">
			<b>
				Optional · Set {goal.number} · {goal.w} kg × {goal.r}
			</b>
			<p className="fine">{goal.why}</p>
			{set.weightKg !== goal.w || set.reps !== goal.r ? (
				<button className="link" onClick={() => apply(set.id, goal.w, goal.r)}>
					Use for this set
				</button>
			) : (
				<span>Target loaded</span>
			)}
		</div>
	);
}

export function SessionTools({
	session,
	p,
	step,
	apply,
}: {
	session: ActiveWorkoutSession;
	p: Profile;
	step: number;
	apply: (before: ActiveWorkoutSession, draft: ActiveWorkoutSession) => void;
}) {
	const [open, show] = useState(false);
	const [snapshot, capture] = useState(session);
	const [items, setItems] = useState(session.exercises);
	const [pairs, setPairs] = useState(session.pairs ?? {});
	const [warm, select] = useState('');
	function move(i: number, dir: number) {
		const list = items.slice();
		list.splice(i + dir, 0, ...list.splice(i, 1));
		setItems(list);
	}
	return (
		<>
			<button
				className="link"
				onClick={() => {
					capture(session);
					select('');
					setItems(session.exercises);
					setPairs(session.pairs ?? {});
					show(true);
				}}
			>
				Organize
			</button>
			{open && (
				<Sheet title="Session order" close={() => show(false)}>
					<p className="fine">
						Pair two exercises to alternate focus. Rest starts after both sets. These edits apply to
						this session only.
					</p>
					{items.map((ex, i) => (
						<div key={ex.id} className="lift-line">
							<div className="line text-sm">
								<b>{ex.exerciseName}</b>
								<div className="flex gap-1 shrink-0">
									<button
										className="minor"
										disabled={!i}
										aria-label={'Move up ' + ex.exerciseName}
										onClick={() => move(i, -1)}
									>
										↑
									</button>
									<button
										className="minor"
										disabled={i === items.length - 1}
										aria-label={'Move down ' + ex.exerciseName}
										onClick={() => move(i, 1)}
									>
										↓
									</button>
								</div>
							</div>
							<select
								aria-label={'Pair ' + ex.exerciseName}
								value={pairs[ex.id] || ''}
								onChange={(e) => {
									const next = { ...pairs },
										other = e.target.value;
									delete next[next[ex.id]];
									delete next[ex.id];
									if (other) {
										delete next[next[other]];
										next[ex.id] = other;
										next[other] = ex.id;
									}
									setPairs(next);
								}}
							>
								<option value="">No superset</option>
								{items
									.filter((o) => o.id !== ex.id)
									.map((o) => (
										<option key={o.id} value={o.id}>
											{o.exerciseName}
										</option>
									))}
							</select>
						</div>
					))}
					<label className="block mt-4">
						Append warm-ups to
						<select value={warm} onChange={(e) => select(e.target.value)}>
							<option value="">Choose a lift</option>
							{items
								.filter((e) => e.sets[0]?.weightKg > 0)
								.map((e) => (
									<option key={e.id} value={e.id}>
										{e.exerciseName}
									</option>
								))}
						</select>
					</label>
					{warm && (
						<p className="fine">
							Adds editable 40%, 60% and 80% steps from set 1. Check the actual bar and minimum
							equipment weight.
						</p>
					)}
					<button
						className="cta w-full mt-4"
						onClick={() => {
							const exercises = items.map((ex) => {
								if (ex.id !== warm) return ex;
								const increment = gear(p, ex.exerciseName).step || step;
								const loads = [
									...new Set(
										[0.4, 0.6, 0.8].map(
											(f) =>
												+(Math.round((f * ex.sets[0].weightKg) / increment) * increment).toFixed(2)
										)
									),
								].filter((n) => n > 0 && n < ex.sets[0].weightKg);
								return {
									...ex,
									warmups: [
										...(ex.warmups ?? []),
										...loads.map((n, i) => ({
											id: crypto.randomUUID(),
											label: 'Ramp ' + (i + 1),
											prescription: n + ' kg × ' + [8, 5, 3][i],
											targetRestSec: 60,
											completed: false,
											completedAt: null,
										})),
									],
								};
							});
							apply(snapshot, { ...snapshot, pairs, exercises });
							select('');
							show(false);
						}}
					>
						Apply to session
					</button>
				</Sheet>
			)}
		</>
	);
}
