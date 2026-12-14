import { useState } from 'react';
import { Body, colors } from './Body';
import { muscleReport } from '../../lib/muscleReport';
import {
	gear,
	mapping,
	taper,
	muscles,
	equipmentKey,
	type Muscle,
	nextGoal,
	comparable,
} from '../../lib/athlete';
import { type AthleteData, updateProfile } from '../../hooks/useAthlete';
import { Sheet } from '../workout/Tools';
import { dayKey } from '../../lib/training';

export function Muscles({ data }: { data: AthleteData }) {
	const { p, sessions, sets, today, uid, exercises, checks } = data;
	const [selected, choose] = useState<Muscle>('Lats');
	const [days, setDays] = useState(28);
	const [volume, mode] = useState(false);
	const [edit, open] = useState(false);
	const { rows, unknown } = muscleReport(sessions, sets, p, today, days);
	const active = rows.find((r) => r.name === selected)!;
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
			<section className="surface">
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
					<p>
						Mastery {Math.floor(active.sessions.size / 4)} · {4 - (active.sessions.size % 4)} more
						sessions in this window for the next emblem
					</p>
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
												(l.previous?.weight_kg === l.latest.weight_kg ? 'reps' : 'load')}
									</span>
								</div>
								{bw && !p.privacy && l.latest.weight_kg > 0 && (
									<p>{(l.latest.weight_kg / bw).toFixed(2)}× latest body weight in logged load</p>
								)}
								{l.flat && (
									<p>Three identical top sets. Review effort, rest and your target range.</p>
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
								const past = sets.filter((s) => comparable(p, s, e.name)).reverse();
								const goal = nextGoal(
									{ targetSets: e.target_sets, targetRepRange: e.target_rep_range },
									past,
									gear(p, e.name).step || 2.5
								);
								return (
									<p key={e.id}>
										<b>{e.name}</b> · {e.target_sets} × {e.target_rep_range}
										<br />
										{goal
											? 'Set ' + goal.number + ' · ' + goal.w + ' kg × ' + goal.r + ' · ' + goal.why
											: 'Log a full comparable session for a target.'}
									</p>
								);
							})}
						</details>
					)}
				</div>
				<p>
					Performance reflects logged lifts, not muscle size. Compare the heaviest working set of
					each movement and setup with its previous session. If both reps and load changed, no
					percentage is assigned.
				</p>
			</section>
			<section className="surface">
				<h2>Where you’re progressing</h2>
				<p>
					Below your 7-day set goals ·{' '}
					{pickedTargets.length
						? low
								.map((r) => r.name + ' ' + (totals.get(r.name) || 0) + '/' + p.targets![r.name])
								.join(', ') || 'None'
						: 'Tap a muscle to set your goals'}
				</p>
				<p>More lifts improving · {best.map((r) => r.name).join(', ') || 'No clear lead yet'}</p>
				<p>More lifts down · {behind.map((r) => r.name).join(', ') || 'None detected'}</p>
				<p>
					Repeated top sets ·{' '}
					{rows
						.filter((r) => r.plateau)
						.map((r) => r.name)
						.join(', ') || 'None yet'}
				</p>
				<div className="switcher">
					<button aria-pressed={!order} onClick={() => sort(false)}>
						Head to toe
					</button>
					<button aria-pressed={order} onClick={() => sort(true)}>
						By progress
					</button>
				</div>
				<p>
					Bars show direct sets. Arrows count matched lifts that rose or fell. Stars mark V-taper
					priorities.
				</p>
				{(order ? ranked : rows).map((row) => (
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
						<progress max={max} value={row.direct} />
						<span>{row.direct}</span>
						<span style={{ color: colors[row.status] }}>
							{row.compared ? '↑ ' + row.up + ' ↓ ' + row.down : '—'}
						</span>
					</button>
				))}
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
