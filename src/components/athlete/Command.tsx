import { buildMyProgramSeed } from '../../lib/myProgramSeed';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../lib/db';
import { audit, coverage, series } from '../../lib/coach';
import { dayKey } from '../../lib/training';
import { gear, mapping, taper, group, type Muscle } from '../../lib/athlete';
import { scheduleKey, type Schedule } from '../../lib/planner';
import { type AthleteData, updateProfile } from '../../hooks/useAthlete';
import { Share } from './Rewards';
import { muscleReport } from '../../lib/muscleReport';
import { computeMesocycleState, computeReadiness } from '../../lib/coachingEngine';
import { appConfirm } from '../common/DialogHost';

function Radar({ values, progress }: { values: number[]; progress: boolean }) {
	const point = (i: number, r: number) =>
		[110 + Math.sin((i * 2 * Math.PI) / 5) * r, 98 - Math.cos((i * 2 * Math.PI) / 5) * r].join(',');
	const ring = (r: number) => values.map((_, i) => point(i, r)).join(' ');
	return (
		<svg
			viewBox="0 0 220 192"
			className="radar"
			role="img"
			aria-label={
				progress
					? 'Fraction of comparable lifts improving'
					: 'V-taper weekly plan completion, capped at 100%'
			}
		>
			{[20, 40, 60, 80].map((r) => (
				<polygon key={r} points={ring(r)} stroke="#ffffff26" fill="none" />
			))}
			<polygon
				points={values.map((v, i) => point(i, Math.min(1, v) * 80)).join(' ')}
				fill="var(--accent)"
				fillOpacity=".24"
				stroke="var(--accent)"
				strokeWidth="2"
			/>
			{values.map((_, i) => {
				const [x, y] = point(i, 89).split(',');
				return (
					<text key={i} x={x} y={+y + 4} fill="white" textAnchor="middle" fontSize="10">
						{i + 1}
					</text>
				);
			})}
		</svg>
	);
}
export function Command({ data }: { data: AthleteData }) {
	const { uid, p, exercises, sessions, sets, today, stats } = data;
	const plans = useLiveQuery(
		() =>
			db.splits
				.where('user_id')
				.equals(uid)
				.filter((s) => s.is_active)
				.sortBy('sort_order'),
		[uid],
		[]
	);
	const key = scheduleKey(uid);
	const schedule = useLiveQuery(
		async () => JSON.parse((await db.appMeta.get(key))?.value || '{}') as Schedule,
		[uid],
		{}
	);
	const [progress, toggle] = useState(false);
	const [offset, week] = useState(0),
		[msg, say] = useState(''),
		[muscle, pick] = useState<Muscle>('Lats');
	const now = dayKey(today),
		date = new Date(dayKey(today, -offset * 7) + 'T12:00');
	const sample = useMemo(
		() => (plans.length ? null : buildMyProgramSeed(uid)),
		[plans.length, uid]
	);
	const { rows, start, days } = coverage(
		sample?.splits || plans,
		schedule,
		sample?.exercises || exercises,
		sessions,
		sets,
		p,
		date
	);
	const end = days[6].day > now ? today : new Date(days[6].day + 'T12:00');
	const until = dayKey(end);
	const { report, weak, sides } = audit(
		sessions,
		sets.filter((s) => dayKey(new Date(s.completed_at)) <= until),
		p,
		end
	);
	const focus = taper.map((m) => rows.find((r) => r.name === m)!);
	const direct = (names: Muscle[]) =>
		rows.filter((r) => names.includes(r.name)).reduce((n, r) => n + r.done, 0);
	const wins = stats.events.filter((e) => e.day >= start && e.day <= until).flatMap((e) => e.wins);
	const due = focus.map((r) => ({
		...r,
		scheduled: r.counts.reduce((sum, c, i) => (days[i].day <= until ? sum + c.direct : sum), 0),
	}));
	const behind = due
		.filter((r) => r.scheduled > r.done)
		.sort((a, b) => a.done / a.scheduled - b.done / b.scheduled);
	const measures = Object.entries(p.measurements || {})
		.filter(([d, m]) => d <= until && m.Shoulders && m.Waist)
		.sort();
	const ratio = (m: Record<string, number>) => (m.Shoulders / m.Waist).toFixed(2);
	const summary = [
		wins.length + ' records · ' + days.flatMap((d) => d.work).length + ' sets',
		behind.length
			? 'Plan gap · ' + behind[0].name + ' · ' + (behind[0].scheduled - behind[0].done) + ' sets'
			: 'No plan gap through this date',
		weak.length ? 'Review · ' + weak.map((r) => r.name).join(', ') : 'No repeated stalls detected',
	];
	const unplanned = days.filter(
		(d) =>
			d.day < now &&
			d.split &&
			!days.some((v) => v.logs.some((l) => l.split_id === d.split?.id && v.day === d.day))
	);
	const free = days.filter((d) => d.day >= now && !d.split && !d.logs.length);
	const lifts = days.flatMap((d) => d.lifts);
	const chosen = report.rows.find((r) => r.name === muscle)!;
	const trend = muscleReport(sessions, sets, p, end, 7).rows;
	const readiness = useMemo(
		() => computeReadiness(sessions, sets, data.checks, p, today),
		[sessions, sets, data.checks, p, today]
	);
	const mesocycle = useMemo(
		() => computeMesocycleState(p, today, readiness),
		[p, today, readiness]
	);
	return (
		<div className="lab">
			<section className="surface space-y-2">
				<div className="kpi-grid">
					<div className="kpi-card">
						<small>Readiness</small>
						<b>{readiness.score}/100</b>
						<span>{readiness.tier}</span>
					</div>
					<div className="kpi-card">
						<small>Mesocycle</small>
						<b>W{mesocycle.week}/{mesocycle.totalWeeks}</b>
						<span>
							{mesocycle.isDeload ? 'Deload week' : `${mesocycle.targetRir} RIR target`}
						</span>
					</div>
					<div className="kpi-card">
						<small>ACWR Load</small>
						<b>{readiness.acwr !== null ? `${readiness.acwr}×` : '—'}</b>
						<span>{readiness.acuteSets} sets / 7d</span>
					</div>
				</div>
			</section>
			<section className="surface panorama">
				<div className="line">
					<h2>Project V-taper</h2>
					<span>{start}</span>
				</div>
				{sample && <p>Preview · default five-day program. Start training to save it.</p>}
				<div className="duo">
					<Radar
						progress={progress}
						values={focus.map((r) => {
							const v = report.rows.find((a) => a.name === r.name)!;
							return progress ? v.up / (v.compared || 1) : r.target ? r.done / r.target : 0;
						})}
					/>
					<div>
						{focus.map((r, i) => (
							<button
								key={r.name}
								className="ledger"
								onClick={() => pick(r.name)}
								aria-pressed={r.name === muscle}
							>
								<span>
									{i + 1} {r.name}
								</span>
								<b>
									{progress
										? report.rows.find((v) => v.name === r.name)!.up +
											'/' +
											(report.rows.find((v) => v.name === r.name)!.compared || '–')
										: r.done + '/' + (r.target || '–')}
								</b>
							</button>
						))}
					</div>
				</div>
				<div className="switcher">
					<button aria-pressed={!progress} onClick={() => toggle(false)}>
						Set coverage
					</button>
					<button aria-pressed={progress} onClick={() => toggle(true)}>
						Progress balance
					</button>
				</div>
				<p>
					{progress ? 'Improving / comparable lifts' : 'Direct sets against plan'} · {muscle} ·{' '}
					{chosen.status} over 8 weeks
				</p>
				{!p.privacy && measures.length > 0 && (
					<p>
						Shoulder / waist · {ratio(measures[0][1])} → {ratio(measures.at(-1)![1])} ·{' '}
						{measures.at(-1)![0]}
					</p>
				)}
				<label>
					Explore week · {start}
					<input
						type="range"
						min="-52"
						max="0"
						value={-offset}
						onChange={(e) => week(-Number(e.target.value))}
					/>
				</label>
				<div className="line">
					<button className="link" onClick={() => week(1)}>
						Last week
					</button>
					<button className="link" onClick={() => week(0)}>
						This week
					</button>
				</div>
			</section>
			<section className="surface space-y-2.5">
				<h2>Weekly review</h2>
				<div className="kpi-grid">
					<div className="kpi-card">
						<small>Records</small>
						<b>{wins.length}</b>
						<span>{days.flatMap((d) => d.work).length} sets logged</span>
					</div>
					<div className="kpi-card">
						<small>Plan Gap</small>
						<b>{behind.length ? `${behind[0].scheduled - behind[0].done}` : '0'}</b>
						<span>{behind.length ? behind[0].name : 'on schedule'}</span>
					</div>
					<div className="kpi-card">
						<small>Watchlist</small>
						<b>{weak.length}</b>
						<span>{weak.length ? weak.map((r) => r.name).join(', ') : 'no stalls'}</span>
					</div>
				</div>
				{wins.slice(0, 3).map((w) => (
					<p key={w.set.id}>
						{w.set.exercise_name} · {w.detail}
					</p>
				))}
				<p>
					{weak.length
						? 'Compare exercise order, rest and effort before changing volume. Two declines or three identical top sets trigger review.'
						: 'Use the same equipment and log effort to sharpen comparisons.'}
				</p>
				{weak.filter((r) => r.down > 0).length >= 2 && (
					<p>Several repeated declines. Consider reviewing your lighter week in Profile.</p>
				)}
				<p>Open sets are planning gaps. No catch-up required.</p>
				<Share title={'Week of ' + start} lines={summary} />
				{!sample && !offset && unplanned.length > 0 && (
					<details>
						<summary>Reschedule missed workouts</summary>
						{unplanned.map((d) => (
							<div key={d.day}>
								<p>
									{d.split?.name} · {d.day}
								</p>
								{free.map((v) => (
									<button
										key={v.day}
										className="secondary"
										onClick={async () => {
											if (
												!(await appConfirm({
													title: 'Reschedule workout?',
													description: `Move ${d.split!.name} to rest day ${v.day} for this week only?`,
													confirmLabel: 'Reschedule',
													destructive: false,
												}))
											)
												return;
											try {
												await db.transaction('rw', db.appMeta, async () => {
													const live = JSON.parse((await db.appMeta.get(key))?.value || '{}');
													if (JSON.stringify(live) !== JSON.stringify(schedule)) throw Error();
													await db.appMeta.put({
														key,
														value: JSON.stringify({
															...live,
															[d.day]: 'rest',
															[v.day]: d.split!.id,
														}),
													});
												});
												say('Calendar updated');
											} catch {
												say('Calendar changed. Check it before retrying.');
											}
										}}
									>
										Move to {v.day}
									</button>
								))}
								{!free.length && <p>No open days this week.</p>}
							</div>
						))}
					</details>
				)}
				{msg}
			</section>
			<section className="surface space-y-2.5">
				<div className="line">
					<h2>Program analytics</h2>
					<span className="text-xs text-zinc-400">
						{muscle} · {chosen.status}
					</span>
				</div>
				<div className="kpi-grid">
					<div className="kpi-card">
						<small>Comparable</small>
						<b>
							{chosen.up}/{chosen.compared}
						</b>
						<span>improving (56d)</span>
					</div>
					<div className="kpi-card">
						<small>7d Direct</small>
						<b>{trend.find((r) => r.name === muscle)?.direct ?? 0}</b>
						<span>{muscle} sets</span>
					</div>
					<div className="kpi-card">
						<small>Push / Pull</small>
						<b>
							{direct(['Chest', 'Upper chest', 'Front delts', 'Triceps'])} /{' '}
							{direct(['Upper back', 'Lats', 'Rear delts', 'Biceps', 'Traps'])}
						</b>
						<span>direct sets (7d)</span>
					</div>
				</div>
				<details open>
					<summary>Exercise comparison · {muscle}</summary>
					<div className="space-y-1.5 pt-2">
						{chosen.lifts.map((l) => {
							const suffix =
								l.previous?.weight_kg === l.latest.weight_kg
									? 'reps'
									: l.previous?.reps === l.latest.reps
										? 'load'
										: 'e1RM';
							const goodRatings = sets.filter(
								(s) =>
									group(p, s) === l.key &&
									p.feedback?.[s.id] === 'Good stimulus' &&
									dayKey(new Date(s.completed_at)) <= until
							).length;
							return (
								<div
									key={l.key}
									className="rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
								>
									<div className="min-w-0">
										<b className="text-zinc-100 block truncate">{l.name}</b>
										<span className="text-[11px] text-zinc-500">
											{l.sets.length} sessions · {goodRatings} positive ratings
											{l.flat ? ' · stalled' : ''}
										</span>
									</div>
									<span className="font-bold text-emerald-300 shrink-0">
										{l.delta === null
											? 'Need sets'
											: `${l.delta > 0 ? '+' : ''}${l.delta.toFixed(1)}% ${suffix}`}
									</span>
								</div>
							);
						})}
						{!chosen.lifts.length && <p>No direct lifts in this window.</p>}
					</div>
				</details>
				<details>
					<summary>Frequency &amp; volume · all muscles</summary>
					<p>
						Monday through Sunday · filled cells show sets logged, outlined cells show scheduled
						work. Plan uses your current split.
					</p>
					{rows.map((r) => (
						<button
							className="ledger"
							key={r.name}
							onClick={() => pick(r.name)}
							aria-pressed={muscle === r.name}
						>
							<span>
								{r.name}
								<small>
									Direct {r.done}/{r.target} · support {r.help}/{r.support}
								</small>
							</span>
							<span className="days">
								{r.counts.map((d, i) => (
									<i key={i} data-plan={!!d.direct} data-done={!!d.done}>
										{d.done || '·'}
									</i>
								))}
							</span>
						</button>
					))}
				</details>
				<details>
					<summary>Program audit</summary>
					<div className="space-y-2 pt-2 text-xs">
						<div className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5 space-y-1">
							<b className="text-zinc-200 block">No direct work planned</b>
							<div className="flex flex-wrap gap-1">
								{rows.filter((r) => !r.target).length > 0 ? (
									rows
										.filter((r) => !r.target)
										.map((r) => (
											<span
												key={r.name}
												className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300"
											>
												{r.name}
											</span>
										))
								) : (
									<span className="text-zinc-500">None</span>
								)}
							</div>
						</div>
						<div className="rounded-lg bg-zinc-950 border border-zinc-800 p-2.5 space-y-1">
							<b className="text-zinc-200 block">Unmapped exercises</b>
							<span className="text-zinc-400">
								{Array.from(
									new Set([
										...report.unknown,
										...lifts
											.filter((e) => !mapping(e.name, gear(p, e.name).primary).length)
											.map((e) => e.name),
									])
								).join(', ') || 'None'}
							</span>
						</div>
						{days.flatMap((d) =>
							rows.flatMap((r) => {
								const list = d.lifts.filter(
									(e) => mapping(e.name, gear(p, e.name).primary)[0] === r.name
								);
								return list.length > 1
									? [
											<div
												key={d.day + r.name}
												className="rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-2 flex items-center justify-between gap-2"
											>
												<span className="text-zinc-400 shrink-0">{d.day}</span>
												<b className="text-zinc-200 shrink-0">{r.name}</b>
												<span className="text-zinc-400 truncate text-right">
													{list.map((e) => e.name).join(' / ')}
												</span>
											</div>,
										]
									: [];
							})
						)}
					</div>
				</details>
				<details>
					<summary>Left vs right</summary>
					<p>
						Best reps at the same load, session, equipment and set type. Log both sides separately.
					</p>
					<div className="space-y-1.5 pt-2">
						{sides.slice(0, 20).map((r, i) => (
							<div
								key={i}
								className="rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
							>
								<div className="min-w-0">
									<b className="text-zinc-100 block truncate">{r.name}</b>
									<span className="text-[11px] text-zinc-500">
										{r.kg} kg · L {r.left} / R {r.right}
									</span>
								</div>
								<span
									className={`font-bold shrink-0 ${
										Math.abs(r.left - r.right) >= 2 ? 'text-amber-300' : 'text-emerald-300'
									}`}
								>
									{Math.abs(r.left - r.right)} rep gap
								</span>
							</div>
						))}
					</div>
				</details>
			</section>
			<Analysis data={data} until={until} />
		</div>
	);
}

function Analysis({ data, until }: { data: AthleteData; until: string }) {
	const { sets, p, uid, stats } = data;
	const past = sets.filter((s) => dayKey(new Date(s.completed_at)) <= until);
	const groups = [...new Map(past.map((s) => [group(p, s), s]))];
	const [choice, change] = useState(''),
		[back, go] = useState(0);
	const ex = groups.find(([k]) => k === choice)?.[1] ?? groups[0]?.[1];
	if (!ex)
		return <section className="surface">Save your first workout for exercise analysis.</section>;
	const rows = series(past, p, ex),
		curr = rows[Math.max(0, rows.length - 1 - back)],
		first = rows[0];
	const same = rows.filter((r) => r.load === curr.load);
	const best = same.reduce((a, b) => (a.reps > b.reps ? a : b));
	const max = Math.max(...curr.list.map((s) => s.reps), 1);
	const reps = curr.list.at(-1)!;
	const days = Math.round((Date.parse(curr.day) - Date.parse(first.day)) / 86400000);
	const rate =
		days >= 7 && first.load === curr.load
			? (((curr.reps - first.reps) * 7) / days).toFixed(1) + ' reps/week'
			: days >= 7 && first.reps === curr.reps
				? (((curr.load - first.load) * 7) / days).toFixed(2) + ' kg/week'
				: 'Match first-set load or reps across weeks';
	const density = stats.events
		.filter((e) => e.day <= until && e.session.total_duration_sec > 0)
		.slice(-8);
	const id = curr.list[0].id;
	return (
		<section className="surface">
			<h2>Exercise lab</h2>
			<select
				aria-label="Exercise comparison"
				value={group(p, ex)}
				onChange={(e) => {
					change(e.target.value);
					go(0);
				}}
			>
				{groups.map(([k, s]) => (
					<option value={k} key={k}>
						{s.exercise_name} · {JSON.parse(k).slice(1).join(' · ')}
					</option>
				))}
			</select>
			<p>
				{curr.day} · Lift #{curr.order} · {curr.time} · Energy {curr.energy || '–'}/5
			</p>
			<label>
				Session timeline
				<input
					type="range"
					min={1}
					max={rows.length}
					value={Math.max(1, rows.length - back)}
					onChange={(e) => go(rows.length - Number(e.target.value))}
				/>
			</label>
			<div className="bars">
				{curr.list.map((s) => (
					<div key={s.id}>
						<b>{s.reps}</b>
						<i style={{ height: (72 * s.reps) / max }} />
						{s.weight_kg} kg
					</div>
				))}
			</div>
			<p>
				{reps.weight_kg === curr.load
					? 'First to last set · ' + (reps.reps - curr.reps) + ' reps'
					: 'Load changed across sets'}{' '}
				· {rate}
			</p>
			<p>
				Best first set at {curr.load} kg · {best.reps} reps · lift #{best.order} · {best.time} ·
				Energy {best.energy || '–'}/5
			</p>
			<label>
				How did it feel?
				<select
					value={p.feedback?.[id] || ''}
					onChange={(e) => {
						const value = e.target.value;
						void updateProfile(uid, (v) => ({ ...v, feedback: { ...v.feedback, [id]: value } }));
					}}
				>
					<option value="">Unrated</option>
					<option>Good stimulus</option>
					<option>Too easy</option>
					<option>Too demanding</option>
					<option>Uncomfortable</option>
				</select>
			</label>
			<details>
				<summary>Consistency, order & rep ranges</summary>
				<p>
					{Math.round((100 * same.length) / rows.length)}% of starts at this load ·{' '}
					{Math.round(
						(100 * rows.filter((r) => r.list.every((s) => s.rir !== null)).length) / rows.length
					)}
					% fully effort-logged
				</p>
				{[
					[1, 5],
					[6, 12],
					[13, Infinity],
				].map(([a, b]) => {
					const list = rows.flatMap((r) => r.list).filter((s) => s.reps >= a && s.reps <= b);
					const comparable = list.filter((s) => s.weight_kg === list.at(-1)?.weight_kg);
					return (
						<p key={a}>
							{a}–{b === Infinity ? '∞' : b} reps · {list.length} sets ·{' '}
							{list.length ? Math.max(...list.map((s) => s.weight_kg)) + ' kg peak' : '—'}{' '}
							{comparable.length > 1 && comparable[0].session_id !== comparable.at(-1)?.session_id
								? ' · ' +
									comparable[0].reps +
									' → ' +
									comparable.at(-1)?.reps +
									' reps at ' +
									comparable[0].weight_kg +
									' kg'
								: ''}
						</p>
					);
				})}
				{same
					.slice(-12)
					.reverse()
					.map((r) => (
						<p key={r.list[0].id}>
							{r.day} · #{r.order} · {r.reps} reps · {r.time} · {p.feedback?.[r.list[0].id]}
						</p>
					))}
				<p>Patterns are descriptive. Order, effort and equipment can change the result.</p>
			</details>
			<details>
				<summary>Workout density · sets/hour</summary>
				{density.map((e) => (
					<p key={e.session.id}>
						{e.day} · {e.session.split_name} ·{' '}
						{Math.round((3600 * e.work.length) / e.session.total_duration_sec)}
					</p>
				))}
			</details>
		</section>
	);
}
