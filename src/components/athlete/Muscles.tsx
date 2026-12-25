import { previewLift } from '../../lib/coach';
import { useMemo, useState } from 'react';
import { Body, colors } from './Body';
import { muscleReport } from '../../lib/muscleReport';
import { computeMuscleLandmarks, type VolumeZone } from '../../lib/coachingEngine';
import { gear, mapping, taper, muscles, equipmentKey, type Muscle } from '../../lib/athlete';
import { type AthleteData, updateProfile } from '../../hooks/useAthlete';
import { Sheet } from '../workout/Tools';
import { dayKey } from '../../lib/training';

const ZONE_COLORS: Record<VolumeZone, string> = {
	'Below MEV': '#94a3b8',
	'Productive MAV': '#4ade80',
	'High MAV': '#fbbf24',
	'Over MRV': '#f87171',
};

export function Muscles({ data }: { data: AthleteData }) {
	const { p, sessions, sets, today, uid, exercises, checks } = data;
	const [selected, choose] = useState<Muscle>('Lats');
	const [days, setDays] = useState(28);
	const [volume, mode] = useState(false);
	const [edit, open] = useState(false);
	const { rows, unknown } = muscleReport(sessions, sets, p, today, days);
	const { rows: landmarkRows, symmetry } = useMemo(
		() => computeMuscleLandmarks(sessions, sets, p, today, days),
		[sessions, sets, p, today, days]
	);
	const landmarkMap = useMemo(
		() => new Map(landmarkRows.map((r) => [r.name, r])),
		[landmarkRows]
	);
	const active = rows.find((r) => r.name === selected)!;
	const activeLandmark = landmarkMap.get(selected)!;
	const max = Math.max(1, ...rows.map((r) => r.direct));
	const paint = (m: Muscle) => {
		const row = rows.find((r) => r.name === m)!;
		return volume
			? row.direct
				? 'hsl(254 72% ' + (32 + (row.direct / max) * 44) + '%)'
				: '#303142'
			: colors[row.status];
	};
	const [order, sort] = useState(false);
	const assigned = Object.keys(p.setups ?? {}).flatMap((k) => {
		try {
			const [gym, name] = JSON.parse(k);
			return gym === (p.gym || 'Home gym') && typeof name === 'string' ? [name] : [];
		} catch {
			return [];
		}
	});
	const allNames = [
		...new Set([...unknown, ...exercises.map((e) => e.name), ...sets.map((s) => s.exercise_name)]),
	];
	const names = [
		...allNames,
		...assigned.filter((n) => !allNames.some((a) => a.toLowerCase() === n)),
	];
	const ranked = [...rows].sort(
		(a, b) =>
			Number(!a.compared) - Number(!b.compared) ||
			(b.up - b.down) / Math.max(b.compared, 1) - (a.up - a.down) / Math.max(a.compared, 1)
	);
	const planned = exercises.filter((e) => mapping(e.name, gear(p, e.name).primary)[0] === selected);
	const best = ranked.filter((r) => r.up > r.down),
		behind = ranked.filter((r) => r.down > r.up);
	const bw = checks.at(-1)?.kg;
	const pickedTargets = rows.filter((r) => p.targets?.[r.name]);
	const totals = new Map<Muscle, number>();
	for (const set of sets) {
		const day = dayKey(new Date(set.completed_at));
		if (day < dayKey(today, -6) || day > dayKey(today)) continue;
		const primary = mapping(
			set.exercise_name,
			gear(p, set.exercise_name, p.tags?.[set.id]?.gym || 'Home gym').primary
		)[0];
		if (primary) totals.set(primary, (totals.get(primary) || 0) + 1);
	}
	const low = pickedTargets.filter((r) => (totals.get(r.name) || 0) < p.targets![r.name]);
	const todayKey = dayKey(today);
	const weekly = sets.filter(
		(s) =>
			mapping(
				s.exercise_name,
				gear(p, s.exercise_name, p.tags?.[s.id]?.gym || 'Home gym').primary
			)[0] === selected &&
			dayKey(new Date(s.completed_at)) >= dayKey(today, -6) &&
			dayKey(new Date(s.completed_at)) <= todayKey
	).length;
	return (
		<>
			<section className="surface space-y-3">
				<div className="kpi-grid">
					<div className="kpi-card">
						<small>Push : Pull</small>
						<b>{symmetry.pushPullRatio !== null ? `${symmetry.pushPullRatio} : 1` : '—'}</b>
						<span>
							{symmetry.pushSets} / {symmetry.pullSets} eff. sets/wk
						</span>
					</div>
					<div className="kpi-card">
						<small>Quad : Ham</small>
						<b>{symmetry.quadHamRatio !== null ? `${symmetry.quadHamRatio} : 1` : '—'}</b>
						<span>
							{symmetry.quadSets} / {symmetry.hamSets} eff. sets/wk
						</span>
					</div>
					<div className="kpi-card">
						<small>V-Taper MEV</small>
						<b>{symmetry.vTaperCoveragePct}%</b>
						<span>priority muscles ≥ MEV</span>
					</div>
				</div>
				<div className="line">
					<h2>V-taper focus</h2>
					<select
						aria-label="Analysis window"
						value={days}
						onChange={(e) => setDays(+e.target.value)}
					>
						{[7, 28, 56, 90, 365].map((n) => (
							<option key={n} value={n}>
								{n} days
							</option>
						))}
					</select>
				</div>
				<div className="switcher">
					<button aria-pressed={!volume} onClick={() => mode(false)}>
						Performance
					</button>
					<button aria-pressed={volume} onClick={() => mode(true)}>
						Direct sets
					</button>
				</div>
				<div className="body-pair">
					{[false, true].map((rear) => (
						<Body
							key={String(rear)}
							rear={rear}
							selected={selected}
							choose={choose}
							paint={paint}
						/>
					))}
				</div>
				{volume ? (
					<p>Brighter areas have more direct sets in this window.</p>
				) : (
					<div className="legend">
						{Object.entries(colors).map(([k, c]) => (
							<span key={k}>
								<i style={{ background: c }} />
								{k}
							</span>
						))}
					</div>
				)}
				<div className="chips">
					{taper.map((m) => (
						<button key={m} aria-pressed={selected === m} onClick={() => choose(m)}>
							{m}
						</button>
					))}
				</div>
				<div className="inset">
					<div className="line">
						<h3>{selected}</h3>
						<b style={{ color: colors[active.status] }}>{active.status}</b>
					</div>
					<p>
						{active.direct} direct · {active.support} supporting sets · {active.sessions.size}{' '}
						sessions {active.last && '· Last ' + active.last}
					</p>
					<div className="space-y-1.5 my-2.5 p-2.5 rounded-xl bg-zinc-950 border border-zinc-800">
						<div className="flex items-center justify-between gap-2 text-xs">
							<span className="font-semibold text-zinc-200 tabular-nums">
								{activeLandmark.weeklyEffectiveSets} eff. sets/wk
							</span>
							<span
								className="px-2 py-0.5 rounded-full text-[10px] font-bold"
								style={{
									color: ZONE_COLORS[activeLandmark.zone],
									background: `color-mix(in srgb, ${ZONE_COLORS[activeLandmark.zone]} 16%, transparent)`,
								}}
							>
								{activeLandmark.zone}
							</span>
						</div>
						<div className="zone-bar">
							<span
								style={{
									width: `${activeLandmark.pctOfMrv}%`,
									background: ZONE_COLORS[activeLandmark.zone],
								}}
							/>
							<i
								className="tick"
								title={`MEV ${activeLandmark.landmark.mev}`}
								style={{
									left: `${Math.min(100, (activeLandmark.landmark.mev / Math.max(1, activeLandmark.landmark.mrv)) * 100)}%`,
								}}
							/>
							<i
								className="tick mav"
								title={`MAV high ${activeLandmark.landmark.mavHigh}`}
								style={{
									left: `${Math.min(100, (activeLandmark.landmark.mavHigh / Math.max(1, activeLandmark.landmark.mrv)) * 100)}%`,
								}}
							/>
						</div>
						<div className="flex items-center justify-between text-[10px] text-zinc-400 tabular-nums">
							<span>MEV {activeLandmark.landmark.mev}</span>
							<span>
								MAV {activeLandmark.landmark.mavLow}–{activeLandmark.landmark.mavHigh}
							</span>
							<span>MRV {activeLandmark.landmark.mrv}</span>
						</div>
					</div>
					<button className="link" onClick={() => open(true)}>
						Last 7 days · {weekly} / {p.targets?.[selected] || '—'} direct sets · Edit goal
					</button>
					{p.targets?.[selected] && weekly < p.targets[selected] && (
						<p>Below your chosen weekly target. Check remaining planned sessions.</p>
					)}
					{active.lifts.map((l) => {
						const t = p.tags?.[l.latest.id];
						return (
							<div className="lift-line" key={l.key}>
								<b>{l.name}</b>
								<p>
									{t?.gym || 'Home gym'} · {t?.unit || 'Logged kg'} · {t?.kind || 'Working'} ·{' '}
									{t?.side || 'Both'}
								</p>
								<div className="line">
									<strong>
										{l.previous ? l.previous.weight_kg + ' × ' + l.previous.reps + ' → ' : ''}
										{l.latest.weight_kg} × {l.latest.reps}
									</strong>
									<span>
										{l.delta === null
											? l.previous
												? 'Changed both'
												: 'Baseline'
											: (l.delta > 0 ? '+' : '') +
												l.delta.toFixed(1) +
												'% ' +
												(l.previous?.weight_kg === l.latest.weight_kg
													? 'reps'
													: l.previous?.reps === l.latest.reps
														? 'load'
														: 'e1RM')}
									</span>
								</div>
								{bw && !p.privacy && l.latest.weight_kg > 0 && (
									<p>{(l.latest.weight_kg / bw).toFixed(2)}× latest body weight in logged load</p>
								)}
								{l.flat && (
									<p>e1RM stalled across 3 sessions — review effort, rest, or rotate variation.</p>
								)}
								<details>
									<summary>Compare attempts</summary>
									{l.sets.map((s) => (
										<p key={s.id}>
											{dayKey(new Date(s.completed_at))} · {s.weight_kg} kg × {s.reps} · RIR{' '}
											{s.rir ?? '—'} · Rest {s.actual_rest_sec ?? '—'} s
										</p>
									))}
								</details>
							</div>
						);
					})}
					{!active.lifts.length && (
						<p>No direct lifts logged here. Supporting work is counted separately.</p>
					)}
					{planned.length > 0 && (
						<details open>
							<summary>Next session · {p.gym || 'Home gym'}</summary>
							{planned.map((e) => {
								const { goal, option } = previewLift(e, sets, p, today, uid);
								return (
									<p key={e.id}>
										<b>{e.name}</b> · {e.target_sets} × {e.target_rep_range}
										<br />
										{goal
											? 'Set ' + goal.number + ' · ' + goal.w + ' kg × ' + goal.r + ' · ' + goal.why
											: option?.why || 'Log a full comparable session for a target.'}
									</p>
								);
							})}
						</details>
					)}
				</div>
				<p>
					Performance compares the best comparable working set against the previous session. When
					both load and reps change on the same gym and unit, progress is evaluated via estimated
					1RM (Epley) while effective volume counts direct sets + 0.5× supporting sets.
				</p>
			</section>
			<section className="surface space-y-3">
				<h2>Where you’re progressing</h2>
				<div className="kpi-grid">
					<div className="kpi-card">
						<small>Below 7d Goal</small>
						<b>{pickedTargets.length ? low.length : '—'}</b>
						<span>
							{pickedTargets.length
								? low
										.map((r) => `${r.name} ${totals.get(r.name) || 0}/${p.targets![r.name]}`)
										.join(', ') || 'All hit'
								: 'Set muscle goals'}
						</span>
					</div>
					<div className="kpi-card">
						<small>Improving</small>
						<b>{best.length}</b>
						<span>{best.map((r) => r.name).join(', ') || 'No lead yet'}</span>
					</div>
					<div className="kpi-card">
						<small>Declining</small>
						<b>{behind.length}</b>
						<span>{behind.map((r) => r.name).join(', ') || 'None'}</span>
					</div>
					<div className="kpi-card">
						<small>Stalled e1RM</small>
						<b>{rows.filter((r) => r.plateau).length}</b>
						<span>
							{rows
								.filter((r) => r.plateau)
								.map((r) => r.name)
								.join(', ') || 'None'}
						</span>
					</div>
				</div>
				<div className="switcher">
					<button aria-pressed={!order} onClick={() => sort(false)}>
						Head to toe
					</button>
					<button aria-pressed={order} onClick={() => sort(true)}>
						By progress
					</button>
				</div>
				<p>
					Bars show weekly effective sets against MRV with MEV &amp; MAV ticks. Stars mark V-taper
					priorities.
				</p>
				{(order ? ranked : rows).map((row) => {
					const lm = landmarkMap.get(row.name)!;
					return (
						<button
							key={row.name}
							className="muscle-row"
							aria-pressed={row.name === selected}
							onClick={() => {
								choose(row.name);
								document.querySelector('.body-pair')?.scrollIntoView({ block: 'center' });
							}}
						>
							<b>
								{row.name}
								{taper.includes(row.name) ? ' ✦' : ''}
							</b>
							<div className="zone-bar">
								<span
									style={{
										width: `${lm.pctOfMrv}%`,
										background: ZONE_COLORS[lm.zone],
									}}
								/>
								<i
									className="tick"
									style={{
										left: `${Math.min(100, (lm.landmark.mev / Math.max(1, lm.landmark.mrv)) * 100)}%`,
									}}
								/>
								<i
									className="tick mav"
									style={{
										left: `${Math.min(100, (lm.landmark.mavHigh / Math.max(1, lm.landmark.mrv)) * 100)}%`,
									}}
								/>
							</div>
							<span className="tabular-nums">{lm.weeklyEffectiveSets}</span>
							<span style={{ color: ZONE_COLORS[lm.zone] }} className="text-[10px] font-bold">
								{lm.zone.replace('Productive ', '').replace('Below ', '<')}
							</span>
						</button>
					);
				})}
				<details>
					<summary>Review muscle assignments · {unknown.length} unmatched</summary>
					<p>
						Estimates use exercise names. Choose a primary muscle to override the default for this
						gym. Custom assignments count direct sets only.
					</p>
					{names.map((name) => (
						<label key={name}>
							{name}
							<select
								value={gear(p, name).primary ?? ''}
								onChange={async (e) => {
									const primary = e.target.value as Muscle;
									await updateProfile(uid, (v) => ({
										...v,
										setups: {
											...v.setups,
											[equipmentKey(v, name)]: { ...gear(v, name), primary: primary || undefined },
										},
									}));
								}}
							>
								<option value="">Auto · {mapping(name).join(' + ') || 'Unmatched'}</option>
								{muscles.map((m) => (
									<option key={m}>{m}</option>
								))}
							</select>
						</label>
					))}
				</details>
			</section>
			{edit && (
				<Sheet title={selected + ' · Weekly goal'} close={() => open(false)}>
					<form
						onSubmit={async (e) => {
							e.preventDefault();
							const goal = Number(new FormData(e.currentTarget).get('goal'));
							await updateProfile(uid, (v) => ({
								...v,
								targets: { ...v.targets, [selected]: goal },
							}));
							open(false);
						}}
					>
						<label>
							Direct sets per seven days
							<input
								name="goal"
								type="number"
								min="0"
								max="200"
								defaultValue={p.targets?.[selected]}
							/>
						</label>
						<button className="cta mt-3">Save goal</button>
					</form>
				</Sheet>
			)}
		</>
	);
}
