import { useState } from 'react';
import type { AthleteData } from '../../hooks/useAthlete';
import { gear } from '../../lib/athlete';
import { dayKey } from '../../lib/training';
export function Insights({ data }: { data: AthleteData }) {
	const { p, stats, today } = data;
	const groups = [...stats.history.entries()];
	const [chosen, select] = useState('');
	const [rival, setRival] = useState(28);
	const work = stats.history.get(chosen) ?? groups[0]?.[1] ?? [];
	const name = work.at(-1)?.exercise_name ?? '';
	const info = gear(p, name, p.tags?.[work.at(-1)?.id ?? '']?.gym || 'Home gym');
	const date = dayKey(today, -rival);
	const latest = work.at(-1);
	const prev = work.filter((s) => dayKey(new Date(s.completed_at)) <= date).at(-1);
	const atTarget = work.filter((s) => s.reps >= info.reps);
	const best = Math.max(0, ...atTarget.map((s) => s.weight_kg));
	const series = work.filter(
		(s) => s.weight_kg === latest?.weight_kg && s.actual_rest_sec !== null
	);
	const prior = stats.events.filter((e) => e.day >= dayKey(today, -27));
	const minutes = prior.reduce((n, e) => n + e.session.total_duration_sec / 60, 0);
	const totalWorkSets = prior.reduce((n, e) => n + e.work.length, 0);
	const density = minutes ? Math.round((totalWorkSets * 60) / minutes) : 0;
	const totalWins = prior.reduce((n, e) => n + e.wins.length, 0);
	const restBuckets = [0, 60, 120, 180].map((low, i) => {
		const list = series.filter(
			(s) => s.actual_rest_sec! >= low && (i === 3 || s.actual_rest_sec! < low + 60)
		);
		return {
			label: `${low}${i === 3 ? '+' : `–${low + 59}`} s`,
			count: list.length,
			avgReps: list.length ? +(list.reduce((n, s) => n + s.reps, 0) / list.length).toFixed(1) : 0,
		};
	});
	const maxBucketSets = Math.max(1, ...restBuckets.map((b) => b.count));
	return (
		<>
			<section className="surface space-y-3">
				<h2>Last 28 days</h2>
				<div className="kpi-grid">
					<div className="kpi-card">
						<small>Sessions</small>
						<b>{prior.length}</b>
						<span>{Math.round(minutes)} total min</span>
					</div>
					<div className="kpi-card">
						<small>Density</small>
						<b>{density}</b>
						<span>sets / hour</span>
					</div>
					<div className="kpi-card">
						<small>New Records</small>
						<b>{totalWins}</b>
						<span>{stats.completedWeeks} goal wks total</span>
					</div>
					<div className="kpi-card">
						<small>Working Sets</small>
						<b>{totalWorkSets}</b>
						<span>trailing 4 weeks</span>
					</div>
				</div>
				{prior.length > 0 && (
					<div className="rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-zinc-300">
						Latest: <b className="text-zinc-100">{prior.at(-1)!.session.split_name}</b> ·{' '}
						{prior.at(-1)!.work.length} working sets saved
					</div>
				)}
			</section>
			<section className="surface">
				<h2>Personal rival</h2>
				{!latest ? (
					<p>Finish a workout to start comparing your lifts.</p>
				) : (
					<>
						<label>
							Lift and setup
							<select value={chosen || groups[0][0]} onChange={(e) => select(e.target.value)}>
								{groups.map(([k, list]) => (
									<option key={k} value={k}>
										{list.at(-1)?.exercise_name} · {JSON.parse(k).slice(1).join(' · ')}
									</option>
								))}
							</select>
						</label>
						<div className="switcher">
							{[7, 28, 90].map((n) => (
								<button key={n} aria-pressed={rival === n} onClick={() => setRival(n)}>
									{n} days ago
								</button>
							))}
						</div>
						<div className="duo">
							{[prev, latest].map((set, i) => (
								<div key={i} className="inset">
									<p>{i ? 'Latest set' : 'Last by ' + date}</p>
									<strong>{set ? set.weight_kg + ' × ' + set.reps : 'No log'}</strong>
									{set && <p>{dayKey(new Date(set.completed_at))}</p>}
								</div>
							))}
						</div>
						<h3>Rep crowns · best load for at least</h3>
						<div className="crowns">
							{[5, 8, 10, 12].map((n) => {
								const loads = work.filter((s) => s.reps >= n).map((s) => s.weight_kg);
								return (
									<div key={n}>
										{n} reps<b>{loads.length ? Math.max(...loads) + ' kg' : '—'}</b>
									</div>
								);
							})}
						</div>
						{info.target > 0 ? (
							<>
								<h3>Goal ladder · {info.reps} reps</h3>
								<progress max={info.target} value={best} />
								<p>
									Best {best} kg · Target {info.target} kg ·{' '}
									{best >= info.target
										? 'Achieved'
										: 'Next milestone ' + Math.min(best + (info.step || 2.5), info.target) + ' kg'}
								</p>
							</>
						) : (
							<p>Set a goal inside Equipment during your next session.</p>
						)}
						<h3>Rest and reps at {latest.weight_kg} kg</h3>
						<div className="space-y-2 mt-2">
							{restBuckets.map((b) => (
								<div key={b.label} className="space-y-1 text-xs">
									<div className="flex items-center justify-between tabular-nums">
										<span className="font-semibold text-zinc-200">{b.label}</span>
										<span className="text-zinc-400">
											{b.count} sets{b.count > 0 ? ` · ${b.avgReps} avg reps` : ''}
										</span>
									</div>
									<div className="zone-bar">
										<span
											style={{
												width: `${(b.count / maxBucketSets) * 100}%`,
												background: 'var(--accent)',
											}}
										/>
									</div>
								</div>
							))}
						</div>
						<p className="mt-2">
							Observed rest is time between logged completions and can include lifting time.
							Differences don’t establish cause.
						</p>
						<details>
							<summary>Attempt history and readiness</summary>
							{work
								.slice()
								.reverse()
								.map((s) => {
									const d = dayKey(new Date(s.completed_at));
									const entry = p.diary?.[d];
									return (
										<p key={s.id}>
											{d} · {s.weight_kg} × {s.reps}
											{entry && !p.privacy
												? ' · Energy ' +
													(entry.energy || '—') +
													' · Soreness ' +
													(entry.soreness || '—') +
													' · Motivation ' +
													(entry.motivation || '—')
												: ''}
										</p>
									);
								})}
						</details>
					</>
				)}
			</section>
		</>
	);
}
