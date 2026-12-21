import { useState } from 'react';
import { Sheet } from './Tools';
import { updateProfile } from '../../hooks/useAthlete';
import { gear, mapping, taper, baseline, type Profile } from '../../lib/athlete';
import { firstSets, priorityState } from '../../lib/priority';
import { dayKey } from '../../lib/training';
import { calculate } from '../../lib/diet';
import type { WorkoutSession, WorkoutSet, SplitExercise } from '../../types/domain';
export default function WeeklyReview({
	uid,
	p,
	today,
	exercises,
	sessions,
	sets,
	close,
}: {
	uid: string;
	p: Profile;
	today: Date;
	exercises: SplitExercise[];
	sessions: WorkoutSession[];
	sets: WorkoutSet[];
	close: () => void;
}) {
	const [selected, choose] = useState(''),
		[message, say] = useState('');
	const days = Array.from({ length: 7 }, (_, i) => dayKey(today, i - 6));
	const week = sessions.filter(
		(s) => !baseline(s) && days.includes(dayKey(new Date(s.started_at)))
	);
	const ids = new Set(week.map((s) => s.id)),
		work = sets.filter((s) => ids.has(s.session_id));
	function primary(name: string, gym?: string) {
		return mapping(name, gear(p, name, gym).primary)[0];
	}
	const muscleCounts = taper.map((m) => ({
		m,
		n: work.filter((s) => primary(s.exercise_name, p.tags?.[s.id]?.gym || 'Home gym') === m).length,
	}));
	const options = [...new Set(exercises.map((e) => e.name))].filter((n) => gear(p, n).available);
	const suggested = [...muscleCounts]
		.sort((a, b) => a.n - b.n)
		.find((r) => options.some((n) => primary(n) === r.m));
	const name = selected || options.find((n) => primary(n) === suggested?.m) || options[0];
	const previous = name ? firstSets(p, name, sets).at(-1) : undefined;
	const state = priorityState(p, sets);
	const result = (s?: WorkoutSet) =>
		s ? s.weight_kg + ' kg × ' + s.reps + ' reps' : 'No baseline';
	const nutrition = days.flatMap((stamp) => {
		const d = p.diet?.[stamp];
		if (!d || !p.menu) return [];
		const plan = calculate(d, new Date(stamp + 'T12:00'), p.menu);
		return plan.meals.every((m) => m.status !== 'planned') ? [plan.actual] : [];
	});
	async function save(priority?: Profile['priority']) {
		try {
			await updateProfile(uid, (v) => {
				if (
					JSON.stringify(v.priority) !== JSON.stringify(p.priority) ||
					v.gym !== p.gym ||
					(priority &&
						(!gear(v, priority.name).available || gear(v, priority.name).unit !== priority.unit))
				)
					throw Error();
				return { ...v, priority };
			});
			close();
		} catch {
			say('Settings changed or storage unavailable. Reopen the review.');
		}
	}
	return (
		<Sheet title="Weekly review" close={close}>
			<div className="focus-review">
				<div className="weekly-total">
					<small>
						LAST 7 DAYS ·{' '}
						{new Date(days[0] + 'T12:00').toLocaleDateString('en-GB', {
							month: 'short',
							day: 'numeric',
						})}{' '}
						– {today.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' })}
					</small>
					<div>
						<strong>{week.length}</strong> workouts <strong>{work.length}</strong> sets
					</div>
				</div>
				{p.priority && (
					<section className="surface">
						<small>{state?.after ? 'RESULT' : state?.paused ? 'PAUSED' : 'NEXT PRIORITY'}</small>
						<h2>{p.priority.name}</h2>
						<p>
							{p.priority.gym} · {p.priority.unit}
						</p>
						{state?.paused && !state.after ? (
							<p>Check your gym, load units and equipment availability.</p>
						) : (
							<>
								<b>
									{result(state?.before)} →{' '}
									{state?.after ? result(state.after) : 'Awaiting next set'}
								</b>
								<p>
									{state?.after && state.before && state.before.weight_kg === state.after.weight_kg
										? 'Rep change at the same load · ' + (state.after.reps - state.before.reps)
										: 'First comparable two-sided working set in each session.'}
								</p>
							</>
						)}
						<button className="link" onClick={() => void save()}>
							{state?.after ? 'Close result' : 'Clear priority'}
						</button>
					</section>
				)}
				<h2>V-taper coverage</h2>
				<p>
					Primary sets logged over seven days. The bars compare training volume by set count. They
					cannot measure muscle size.
				</p>
				{muscleCounts.map(({ m, n }) => (
					<div className="focus-meter" key={m}>
						<span>{m}</span>
						<meter
							value={n}
							min={0}
							max={Math.max(1, ...muscleCounts.map((r) => r.n))}
							aria-label={m}
						/>
						<b>{n}</b>
					</div>
				))}
				{p.menu && (
					<p>
						{nutrition.length
							? nutrition.length +
								' complete menu days · ' +
								[0, 1]
									.map((i) =>
										Math.round(nutrition.reduce((sum, v) => sum + v[i], 0) / nutrition.length)
									)
									.join(' kcal · ') +
								' g protein per day'
							: 'Mark each menu meal eaten or skipped to see daily averages.'}
					</p>
				)}
				{options.length ? (
					<>
						<h2>Prioritize one lift</h2>
						<p>
							{suggested
								? 'Suggested for ' +
									suggested.m +
									' · ' +
									suggested.n +
									' primary sets, the fewest among available V-taper lifts.'
								: 'Select an available lift from your program.'}
						</p>
						<select
							aria-label="Priority lift"
							value={name}
							onChange={(e) => choose(e.target.value)}
						>
							{options.map((n) => (
								<option key={n}>{n}</option>
							))}
						</select>
						<b>Previous opening set · {result(previous)}</b>
						<p>
							Start with this lift next time it appears, including short sessions. Keep your usual
							warm-up. Your split and loads stay unchanged. Return here after logging a two-sided
							working set to compare.
						</p>
						<button
							className="cta"
							disabled={!options.includes(name)}
							onClick={() =>
								void save({
									name,
									created: new Date().toISOString(),
									gym: p.gym || 'Home gym',
									unit: gear(p, name).unit,
									before: previous?.id,
								})
							}
						>
							{p.priority ? 'Replace priority' : 'Put first next time'}
						</button>
					</>
				) : (
					<p>Add an available lift to your program to set a priority.</p>
				)}
				{message && <p role="alert">{message}</p>}
			</div>
		</Sheet>
	);
}
