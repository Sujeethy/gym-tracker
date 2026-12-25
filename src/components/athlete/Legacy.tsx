import { useState } from 'react';
import { type AthleteData, updateProfile } from '../../hooks/useAthlete';
import { dayKey } from '../../lib/training';
import { gear, mapping, muscles, group, type Career, type Profile } from '../../lib/athlete';
import { Share } from './Rewards';
import { Body } from './Body';
import { appConfirm } from '../common/DialogHost';

export function rarity(i: number) {
	return ['Mythic', 'Legendary', 'Epic', 'Rare', 'Common'][
		i < 2 ? 0 : i < 5 ? 1 : i < 10 ? 2 : i < 16 ? 3 : 4
	];
}
const skins = ['Iron', 'Jade', 'Cobalt', 'Solar', 'Nebula'];
export function Avatar({ s, p }: { s: Career; p: Profile }) {
	const tier = Math.max(0, skins.indexOf(p.armor || 'Iron'));
	const color = ['#b9b5ff', '#69edcb', '#75aaff', '#ffce70', '#ffa4f6'][tier];
	return (
		<div className="avatar" style={{ color }}>
			<Body
				stage={s.stage}
				paint={(m) =>
					['Lats', 'Chest', 'Upper chest', 'Side delts', 'Biceps'].includes(m) ? color : '#777499'
				}
			/>
			<svg viewBox="-6 0 112 184" aria-hidden>
				{[1, -1].map((n) => (
					<g
						key={n}
						transform={'translate(50 0) scale(' + n + ' 1) translate(-50 0)'}
						fill="currentColor"
					>
						<path d="M50 9L38 4L42 14 50 17L45 12Z" />
						{tier > 0 && <path d="M33 32L12 24 17 41 27 40Z" />}
						{tier > 1 && <path d="M11 64L1 57 5 81 14 87Z" />}
						{tier > 2 && <path d="M29 36L49 49V60L38 54Z" />}
						{tier > 3 && <path d="M17 45L0 1 2 40 13 54Z" />}
					</g>
				))}
			</svg>
		</div>
	);
}
function wallpaper(year: string, events: Career['events']) {
	const c = document.createElement('canvas');
	c.width = 1080;
	c.height = 2160;
	const ctx = c.getContext('2d')!,
		gradient = ctx.createLinearGradient(0, 0, 1080, 2160);
	gradient.addColorStop(0, '#281d50');
	gradient.addColorStop(1, '#090a12');
	ctx.fillStyle = gradient;
	ctx.fillRect(0, 0, 1080, 2160);
	ctx.fillStyle = '#ddd9ff';
	ctx.font = 'bold 88px sans-serif';
	ctx.fillText('IRONLOG  /  ' + year, 84, 455);
	ctx.font = '38px sans-serif';
	ctx.fillText(
		events.length + ' workouts     ' + events.flatMap((e) => e.wins).length + ' records',
		84,
		540
	);
	for (let m = 0; m < 12; m++) {
		const x = 84 + (m % 3) * 320,
			y = 695 + Math.floor(m / 3) * 286;
		ctx.font = 'bold 29px sans-serif';
		ctx.fillStyle = '#e1dfff';
		ctx.fillText(new Date(+year, m, 1).toLocaleDateString('en', { month: 'long' }), x, y);
		for (let i = 1; i <= 31; i++) {
			const d = new Date(+year, m, i);
			if (d.getMonth() !== m) break;
			const cell = ((new Date(+year, m, 1).getDay() + 6) % 7) + i - 1;
			ctx.fillStyle = events.some((e) => e.day === dayKey(d)) ? '#7ff6cc' : '#433963';
			ctx.fillRect(x + (cell % 7) * 37, y + 26 + Math.floor(cell / 7) * 34, 27, 24);
		}
	}
	const a = document.createElement('a');
	a.download = 'ironlog-' + year + '.png';
	a.href = c.toDataURL();
	a.click();
}
export function Legacy({ data }: { data: AthleteData }) {
	const { stats: s, p, today, uid } = data;
	const now = dayKey(today),
		[year, select] = useState(now.slice(0, 4)),
		[boss, challenge] = useState('');
	const events = s.events.filter((e) => e.day.startsWith(year));
	const latest = s.events.at(-1);
	const old =
		s.events.find((e) => e.session.id === boss) ||
		s.events
			.slice()
			.reverse()
			.find((e) => e.day <= dayKey(today, -90)) ||
		s.events.at(-2);
	const rematch =
		old &&
		s.events
			.slice()
			.reverse()
			.find((e) => e.day > old.day && e.session.split_name === old.session.split_name);
	const season = p.season;
	const end = season ? dayKey(new Date(season.start + 'T12:00'), season.weeks * 7) : '';
	const seasonEvents = season ? s.events.filter((e) => e.day >= season.start && e.day < end) : [];
	const skills = muscles.map((name) => {
		const logs = s.events.filter((e) =>
			e.work.some(
				(w) =>
					mapping(
						w.exercise_name,
						gear(p, w.exercise_name, p.tags?.[w.id]?.gym || 'Home gym').primary
					)[0] === name
			)
		);
		const wins = logs
			.flatMap((e) => e.wins)
			.filter(
				(w) =>
					mapping(
						w.set.exercise_name,
						gear(p, w.set.exercise_name, p.tags?.[w.set.id]?.gym || 'Home gym').primary
					)[0] === name
			);
		return {
			name,
			n: logs.length,
			records: wins.length,
			variants: new Set(wins.map((w) => w.set.exercise_name)).size,
		};
	});
	const attributes = [
		['Strength', new Set(s.wins.map((w) => w.set.exercise_name)).size, 10],
		['Consistency', s.completedWeeks, 8],
		['Endurance', s.events.filter((e) => e.work.some((w) => w.reps >= 12)).length, 30],
		['Discipline', s.events.filter((e) => p.perfect?.includes(e.session.id)).length, 20],
		['Mastery', skills.filter((v) => v.records > 0).length, 19],
	] as const;
	const chain = [
		s.days >= 1,
		s.days >= 5,
		s.completedWeeks >= 1,
		s.wins.length >= 3,
		s.completedWeeks >= 4,
	];
	const milestones: [string, boolean, string][] = [
		[
			'Wings awakened',
			skills.find((v) => v.name === 'Lats')!.variants >= 2,
			'Records on two lat lifts',
		],
		[
			'Titan shoulders',
			new Set(
				s.wins
					.filter((w) => /lateral raise/i.test(w.set.exercise_name))
					.map((w) => w.set.exercise_name)
			).size >= 3,
			'Three lateral raise variants with records',
		],
		[
			'King of the incline',
			s.events.some((e) =>
				e.work.some((w) => {
					const g = gear(p, w.exercise_name, p.tags?.[w.id]?.gym || 'Home gym');
					return (
						/incline.*press/i.test(w.exercise_name) &&
						g.target > 0 &&
						w.weight_kg >= g.target &&
						w.reps >= g.reps
					);
				})
			),
			'Reach your incline press goal',
		],
		['Unbreakable', s.streak >= 4, 'Four consecutive goal weeks'],
		[
			'Perfect execution',
			s.events.some(
				(e) => p.perfect?.includes(e.session.id) && e.work.every((w) => w.rir !== null)
			),
			'Full workout with all effort entries',
		],
		[
			'Evolution',
			new Set(seasonEvents.flatMap((e) => e.wins.map((w) => w.set.exercise_name))).size >= 5,
			'Records on five lifts in one season',
		],
		[
			'Limit breaker',
			s.wins.some(({ set }) => {
				const prev = (s.history.get(group(p, set)) || [])
					.filter((v) => v.session_id !== set.session_id && v.completed_at < set.completed_at)
					.slice(-3);
				return (
					prev.length === 3 &&
					prev.every((v) => v.weight_kg === prev[0].weight_kg && v.reps === prev[0].reps)
				);
			}),
			'Record after three matching efforts',
		],
		[
			'Ascendant',
			!!season && now >= end && seasonEvents.length >= season.weeks,
			'Complete your season with one session per week on average',
		],
	];
	const lines = [
		events.length + ' workouts · ' + events.flatMap((e) => e.wins).length + ' records',
		events.reduce((a, e) => a + e.xp, 0) +
			' XP · ' +
			events.reduce((a, e) => a + e.work.length, 0) +
			' sets',
		Math.round(events.reduce((a, e) => a + e.session.total_duration_sec, 0) / 3600) + ' hours',
		Math.round(
			events.flatMap((e) => e.work).reduce((n, w) => n + w.weight_kg * w.reps, 0)
		).toLocaleString() + ' kg lifted',
	];
	const trial = chain.findIndex((ok) => !ok);
	const title = ['Initiate', 'Iron scout', 'Challenger', 'Sentinel', 'Vanguard', 'Mythic'][
		trial < 0 ? 5 : trial
	];
	const comeback = latest && latest.day <= dayKey(today, -14);
	return (
		<div className="lab">
			<section className="surface panorama">
				<h2>Ascension trials</h2>
				<div className="line">
					<b className="shine">Trial rank · {title}</b>
					<button
						className="link"
						onClick={() => void updateProfile(uid, (v) => ({ ...v, title }))}
					>
						{p.title === title ? 'Equipped' : 'Equip title'}
					</button>
				</div>
				{trial >= 0 && (
					<p>
						Next ·{' '}
						{
							[
								'Save a workout',
								'Train on five separate days',
								'Complete a goal week',
								'Earn three records',
								'Complete four goal weeks',
							][trial]
						}
					</p>
				)}
				<p>
					{comeback
						? 'Return mission · log a comfortable session.'
						: latest?.comeback
							? 'Welcome back · comeback mission complete.'
							: 'Chain · complete a step to reveal the next trial.'}
				</p>
				<div className="nodes">
					{['Start', '5 days', '1 week', '3 PRs', '4 weeks'].map((t, i) => (
						<span key={t} data-on={chain.slice(0, i + 1).every(Boolean)}>
							{t}
						</span>
					))}
				</div>
				<p>
					{chain.every(Boolean)
						? 'Mythic path cleared'
						: 'Build your training days, goal weeks and personal records. Rest days are free.'}
				</p>
				<details>
					<summary>Character stats</summary>
					<p>
						Game milestones for distinct record lifts, goal weeks, sessions with 12+ reps, complete
						workouts and muscles with records.
					</p>
					{attributes.map(([k, n, max]) => (
						<div key={k}>
							<div className="line">
								{k}
								<b>
									{n} / {max}
								</b>
							</div>
							<progress max={max} value={n} />
						</div>
					))}
				</details>
				<details>
					<summary>Armory · {p.armor || 'Iron'}</summary>
					{skins.map((name, i) => (
						<button
							key={name}
							className="ledger"
							disabled={s.days < [0, 3, 10, 25, 60][i]}
							onClick={() => void updateProfile(uid, (v) => ({ ...v, armor: name }))}
						>
							{name} set <span>{[0, 3, 10, 25, 60][i]} days</span>
						</button>
					))}
				</details>
				<details>
					<summary>Skill trees · 19 muscles</summary>
					<p>Unlock at 1, 5 and 12 sessions, then 3 and 10 records.</p>
					{skills.map((v) => (
						<div key={v.name}>
							<p>
								{v.name} · {v.n} sessions · {v.records} records
							</p>
							<div className="nodes">
								{[
									v.n >= 1,
									v.n >= 5,
									v.n >= 12,
									v.n >= 12 && v.records >= 3,
									v.n >= 12 && v.records >= 10,
								].map((ok, i) => (
									<span key={i} data-on={ok}>
										{i + 1}
									</span>
								))}
							</div>
						</div>
					))}
				</details>
				<details>
					<summary>Legendary missions</summary>
					{milestones.map(([t, ok, desc]) => (
						<div key={t} className={ok ? 'shine' : ''}>
							<b>
								{ok ? '◆ ' : '◇ '}
								{t}
							</b>
							<p>{desc}</p>
						</div>
					))}
				</details>
				<details>
					<summary>Season · {season?.theme || 'Choose challenge'}</summary>
					{season && (
						<>
							<p>
								{season.start} → {end} · {seasonEvents.length} sessions
							</p>
							<p>
								{season.theme === 'Wings'
									? seasonEvents
											.flatMap((e) => e.wins)
											.filter((w) => mapping(w.set.exercise_name)[0] === 'Lats').length +
										' lat records · aim for 3'
									: season.theme === 'Precision'
										? seasonEvents.filter((e) => e.work.every((w) => w.rir !== null)).length +
											' effort-logged sessions · aim for ' +
											season.weeks
										: seasonEvents.length + ' sessions · aim for ' + season.weeks}
							</p>
						</>
					)}
					<form
						onSubmit={async (e) => {
							e.preventDefault();
							const f = new FormData(e.currentTarget);
							if (
								season &&
								!(await appConfirm({
									title: 'Replace active challenge?',
									description: 'Your workout history stays intact, but the active season challenge will reset.',
									confirmLabel: 'Replace',
									destructive: false,
								}))
							)
								return;
							await updateProfile(uid, (v) => ({
								...v,
								season: {
									start: now,
									weeks: Number(f.get('weeks')),
									theme: String(f.get('theme')),
								},
							}));
						}}
					>
						<label>
							Challenge
							<select name="theme">
								<option>Wings</option>
								<option>Precision</option>
								<option>Consistency</option>
							</select>
						</label>
						<label>
							Weeks
							<select name="weeks">
								{[8, 9, 10, 11, 12].map((i) => (
									<option key={i}>{i}</option>
								))}
							</select>
						</label>
						<button className="cta">Start season</button>
					</form>
				</details>
			</section>
			<section className="surface">
				<h2>Boss battle</h2>
				<p>
					Select a previous workout to challenge. Your most recent repeat is scored at matching
					loads. Defaults to a 90-day rival when available.
				</p>
				<select
					aria-label="Historical rival"
					value={old?.session.id || ''}
					onChange={(e) => challenge(e.target.value)}
				>
					<option value="">Choose opponent</option>
					{s.events
						.slice()
						.reverse()
						.map((e) => (
							<option key={e.session.id} value={e.session.id}>
								{e.day} · {e.session.split_name}
							</option>
						))}
				</select>
				{old && (
					<details open>
						<summary>
							{rematch ? 'Rematch · ' + rematch.day : 'Next repeat · match clean reps'}
						</summary>
						{old.work.map((w) => {
							const other = rematch?.work.find(
								(o) =>
									group(p, o) === group(p, w) &&
									o.weight_kg === w.weight_kg &&
									o.set_number === w.set_number
							);
							return (
								<p key={w.id}>
									{w.exercise_name} #{w.set_number} · {w.weight_kg} × {w.reps}{' '}
									{other ? ' → ' + other.reps + (other.reps > w.reps ? ' ◆ Win' : '') : ''}
								</p>
							);
						})}
					</details>
				)}
			</section>
			<section className="surface">
				<div className="line">
					<h2>IronLog Wrapped</h2>
					<select aria-label="Year" value={year} onChange={(e) => select(e.target.value)}>
						{[...new Set([now.slice(0, 4), ...s.events.map((e) => e.day.slice(0, 4))])].map((y) => (
							<option key={y}>{y}</option>
						))}
					</select>
				</div>
				{lines.map((l) => (
					<p key={l}>{l}</p>
				))}
				<Share title={year + ' · IronLog'} lines={lines} />
				<button className="link" onClick={() => wallpaper(year, events)}>
					Download calendar wallpaper
				</button>
				<details>
					<summary>Record museum · {year}</summary>
					{events
						.filter((e) => e.wins.length)
						.map((e) => (
							<div key={e.session.id} className="museum">
								<b>
									{e.day} · {e.session.split_name}
								</b>
								{e.wins.map((w) => (
									<p key={w.set.id}>
										{w.set.exercise_name} · {w.title} · {w.detail}
									</p>
								))}
							</div>
						))}
				</details>
				<p>
					Lifetime · {s.days} days · {s.wins.length} records · {s.xp} XP
				</p>
			</section>
		</div>
	);
}
