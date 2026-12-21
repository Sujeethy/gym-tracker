import { useEffect, useState } from 'react';
import { Award, Shield, Trophy, LockKeyhole } from 'lucide-react';
import { Legacy, Avatar, rarity } from './Legacy';
import { Body } from './Body';
import { Sheet } from '../workout/Tools';
import { type AthleteData, updateProfile } from '../../hooks/useAthlete';
import { gear, group, mapping, monday, rank, type Career, type Profile } from '../../lib/athlete';
import { dayKey } from '../../lib/training';
import { playRestCompleteChime } from '../../lib/audio';

export function feedback(p: Profile) {
	if (p.quiet) return;
	if (p.vibrate) navigator.vibrate?.([45, 50, 65]);
	if (p.sound && !p.silent) playRestCompleteChime();
}
export function Shower({ p }: { p: Profile }) {
	if (p.battery || p.quiet || p.effect === 'Minimal') return null;
	return (
		<div aria-hidden className="shower">
			{Array.from({ length: 36 }, (_, i) => (
				<i
					key={i}
					style={{
						left: ((i * 73) % 100) + '%',
						animationDelay: (i % 7) * 0.07 + 's',
						background: ['#ffd786', '#fff4b2', '#caa8ff', '#7feada'][i % 4],
						borderRadius: p.effect === 'Stars' ? '50%' : 2,
					}}
				/>
			))}
		</div>
	);
}
export function Celebration({
	message,
	p,
	clear,
}: {
	message: string;
	p: Profile;
	clear: () => void;
}) {
	useEffect(() => {
		const timer = setTimeout(clear, 2000);
		return () => clearTimeout(timer);
	}, [message]);
	if (message.startsWith('Enter '))
		return (
			<div className="win-toast" role="alert">
				{message}
			</div>
		);
	return (
		<div className="win-toast" data-rare={message.includes('Weight PR')} role="status">
			<Shower p={p} />
			<Trophy size={25} />
			<div>{message}</div>
		</div>
	);
}
export function Share({ title, lines }: { title: string; lines: string[] }) {
	const [txt, setTxt] = useState('');
	function card() {
		const canvas = document.createElement('canvas');
		canvas.width = 1080;
		canvas.height = 1350;
		const c = canvas.getContext('2d')!;
		const g = c.createLinearGradient(0, 0, 1080, 1350);
		g.addColorStop(0, '#44336c');
		g.addColorStop(1, '#12141d');
		c.fillStyle = g;
		c.fillRect(0, 0, 1080, 1350);
		c.strokeStyle = '#bda5ff44';
		c.lineWidth = 6;
		for (let i = 0; i < 13; i++) {
			c.beginPath();
			c.arc(980, 60, 100 + i * 35, 0, Math.PI * 2);
			c.stroke();
		}
		c.fillStyle = '#ddcbff';
		c.font = 'bold 48px system-ui';
		c.fillText('◆  IronLog', 80, 130);
		c.fillStyle = 'white';
		c.font = 'bold 88px system-ui';
		c.fillText(title, 80, 405, 920);
		lines.slice(0, 7).forEach((l, i) => {
			c.font = (i ? '42' : 'bold 54') + 'px system-ui';
			c.fillStyle = i ? '#e1dcf6' : '#ffdc8e';
			c.fillText(l, 80, 555 + i * 104, 920);
		});
		const a = document.createElement('a');
		a.download = 'IronLog-card.png';
		a.href = canvas.toDataURL();
		a.click();
	}
	return (
		<div className="line">
			<button className="link" onClick={card}>
				Save share card
			</button>
			<button
				className="link"
				onClick={async () => {
					const msg = [title, ...lines].join('\n');
					try {
						await navigator.clipboard.writeText(msg);
						setTxt('Copied');
					} catch {
						setTxt(msg);
					}
				}}
			>
				Copy highlights
			</button>
			{txt && <p>{txt}</p>}
		</div>
	);
}
function CountUp({ xp }: { xp: number }) {
	const [amount, show] = useState(0);
	useEffect(() => {
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			show(xp);
			return;
		}
		const start = performance.now();
		let id = 0;
		const tick = () => {
			const t = Math.min(1, (performance.now() - start) / 700);
			show(Math.round(xp * (1 - (1 - t) ** 3)));
			if (t < 1) id = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(id);
	}, [xp]);
	return <>+{amount} XP</>;
}
export function Recap({
	edit,
	stats,
	eventId,
	p,
	close,
}: {
	stats: Career;
	eventId: string;
	edit: () => void;
	p: Profile;
	close: () => void;
}) {
	const event = stats.events.find((e) => e.session.id === eventId);
	if (!event) return null;
	const old = rank(stats.xp - event.xp);
	const headline =
		old.stage < stats.stage
			? 'Rank up · ' + stats.rank
			: old.level < stats.level
				? 'Level up · ' + stats.level
				: 'Session saved';
	const lines = [
		event.session.split_name,
		event.work.length +
			' sets · ' +
			Math.round(event.work.reduce((n, s) => n + s.weight_kg * s.reps, 0)) +
			' kg lifted',
		...event.wins.slice(0, 3).map((w) => w.set.exercise_name + ' · ' + w.detail),
		event.day,
	];
	return (
		<Sheet title={headline} close={close}>
			<div className="recap">
				<Shower p={p} />
				<Trophy size={52} />
				<strong aria-label={'+' + event.xp + ' XP'}>
					<CountUp xp={event.xp} />
				</strong>
				{old.stage < stats.stage && (
					<div className="evolution ascension">
						<Body stage={stats.stage} paint={() => 'var(--accent)'} />
						<b>{stats.name} unlocked</b>
					</div>
				)}
				<div>
					Rank {stats.rank} · Level {stats.level}
				</div>
				<progress max={300} value={stats.progress} />
				<small>
					{300 - stats.progress} XP to level {stats.level + 1}
				</small>
				{lines.map((line, i) => (
					<p key={i}>{line}</p>
				))}
			</div>
			<Share title={headline} lines={lines} />
			<button className="link" onClick={edit}>
				Edit workout
			</button>
			<button className="cta w-full mt-5" onClick={close}>
				Continue
			</button>
		</Sheet>
	);
}
export function RankCard({ stats: s, p, open }: { stats: Career; p: Profile; open?: () => void }) {
	return (
		<button className="rank-card" onClick={open} disabled={!open} aria-label="Open athlete profile">
			<span className="crest">{s.rank}</span>
			<span className="grow min-w-0">
				<b>
					{p.title || s.name} · Lv. {s.level}
				</b>
				<progress max={300} value={s.progress} />
			</span>
			<span>{s.progress}/300 XP</span>
		</button>
	);
}
export function Rewards({ data }: { data: AthleteData }) {
	const { stats: s, p, uid, today } = data;
	const [filter, select] = useState('Lifetime');
	const [badge, inspect] = useState<number>();
	const now = dayKey(today);
	const wins = s.wins
		.slice()
		.reverse()
		.filter(
			(w) =>
				filter === 'Lifetime' ||
				dayKey(new Date(w.set.completed_at)).startsWith(now.slice(0, filter === 'Year' ? 4 : 7))
		);
	const days = s.events;
	const achievements = days.flatMap((e) =>
		e.wins.map((w) => {
			const history = (s.history.get(group(p, w.set)) ?? []).filter(
				(set) => set.session_id !== w.set.session_id && set.completed_at < w.set.completed_at
			);
			return {
				w,
				prior: history,
				flat:
					history.length >= 3 &&
					history
						.slice(-3)
						.every(
							(s) => s.weight_kg === history.at(-1)?.weight_kg && s.reps === history.at(-1)?.reps
						),
			};
		})
	);
	const fullMonths = [...new Set(days.map((e) => e.day.slice(0, 7)))].filter((m) => {
		if (m === now.slice(0, 7)) return false;
		const weeks = new Set<string>();
		for (let i = 1; i <= 31; i++) {
			const d = new Date(m + '-01T12:00');
			d.setDate(i);
			if (dayKey(d).slice(0, 7) === m && d.getDay() === 1) weeks.add(dayKey(d));
		}
		return [...weeks].every(
			(w) =>
				new Set(days.filter((e) => monday(new Date(e.day + 'T12:00')) === w).map((e) => e.day))
					.size >= s.weekly
		);
	});
	const badges: [string, string, number, number][] = [
		['Season champion', 'Sessions in your block', s.seasonCount, p.block?.goal ?? 20],
		[
			'Giant slayer',
			'Weight PRs after 30 days',
			achievements.filter(
				(a) =>
					a.w.title === 'Weight PR' &&
					a.prior.length &&
					Date.parse(a.w.set.completed_at) -
						Date.parse(
							a.prior.reduce((x, y) => (x.weight_kg >= y.weight_kg ? x : y)).completed_at
						) >=
						30 * 86400000
			).length,
			1,
		],
		[
			'Plateau breaker',
			'Records after three matching sets',
			achievements.filter((a) => a.flat).length,
			1,
		],
		['Perfect month', 'Goal met each Monday week starting in a closed month', fullMonths.length, 1],
		[
			'Heavy hitter',
			'Exercise goals reached',
			new Set(
				days
					.flatMap((e) => e.work)
					.filter((w) => {
						const tag = p.tags?.[w.id];
						const target = gear(p, w.exercise_name, tag?.gym || 'Home gym');
						return (
							(tag?.unit || 'Logged kg') === target.unit &&
							target.target > 0 &&
							w.weight_kg >= target.target &&
							w.reps >= target.reps
						);
					})
					.map((w) => w.exercise_name)
			).size,
			1,
		],
		['First blood', 'Sessions saved', days.length, 1],
		['Stronger', 'Weight PRs', s.wins.filter((w) => w.title === 'Weight PR').length, 1],
		['One more rep', 'Rep PRs', s.wins.filter((w) => w.title === 'Rep PR').length, 1],
		['Unbreakable', 'Weeks meeting the goal', s.completedWeeks, 4],
		['On fire', 'Most records in one session', Math.max(0, ...days.map((e) => e.wins.length)), 3],
		[
			'Perfect execution',
			'Full planned sessions',
			days.filter((e) => p.perfect?.includes(e.session.id)).length,
			1,
		],
		['Century club', 'Workouts', days.length, 100],
		['The return', 'Returns after 14 days', days.filter((e) => e.comeback).length, 1],
		[
			'Calculated',
			'Sets with effort logged',
			days.flatMap((e) => e.work).filter((w) => w.rir !== null).length,
			50,
		],
		[
			'Chest specialist',
			'Sessions with chest work',
			days.filter((e) =>
				e.work.some(
					(w) =>
						mapping(w.exercise_name)[0]?.includes('chest') ||
						mapping(w.exercise_name)[0] === 'Chest'
				)
			).length,
			25,
		],
		['Million club', 'Kilograms logged', Math.floor(s.volume), 1000000],
		[
			'Ascending',
			'Different record lifts',
			new Set(s.wins.map((w) => w.set.exercise_name)).size,
			5,
		],
		['Personal legend', 'Records', s.wins.length, 100],
		[
			'Vanguard',
			'Sessions with direct lat work',
			days.filter((e) => e.work.some((w) => mapping(w.exercise_name)[0] === 'Lats')).length,
			10,
		],
		[
			'Iron legs',
			'Sessions with direct quad work',
			days.filter((e) => e.work.some((w) => mapping(w.exercise_name)[0] === 'Quads')).length,
			10,
		],
		['Crowned', 'Rep-range bests', s.wins.filter((w) => w.title.includes('best')).length, 5],
		['Dedicated', 'Distinct training days', s.days, 30],
		['Four in a row', 'Current weekly streak', s.streak, 4],
	];
	const unlocked = badges.filter(([, , n, goal]) => n >= goal);
	const timeline = days.slice().reverse();
	const current = days.filter((e) => e.day >= monday(today));
	const next = badges.filter(([, , n, g]) => n < g).sort((a, b) => b[2] / b[3] - a[2] / a[3])[0];
	const quests = [
		['Log a session today', current.some((e) => e.day === now)],
		['Log effort on a working set', current.some((e) => e.work.some((w) => w.rir !== null))],
		[
			'Train lats and side delts this week',
			['Lats', 'Side delts'].every((m) =>
				current.some((e) => e.work.some((w) => mapping(w.exercise_name)[0] === m))
			),
		],
		['Reach ' + s.weekly + ' training days · +150 XP', s.weekCount >= s.weekly],
	] as const;
	return (
		<>
			<section className="surface profile-hero">
				<div>
					<span className="crest">{s.rank}</span>
					<h2>{p.privacy ? 'Athlete' : p.name || 'Athlete'}</h2>
					<p>
						{p.title || s.name} · Level {s.level}
					</p>
					<progress max={300} value={s.progress} />
					<p>
						{s.xp} XP · {300 - s.progress} to level {s.level + 1}
					</p>
					<p>{s.next ? 'Next rank at level ' + s.next : 'Highest rank unlocked'}</p>
				</div>
				<Avatar s={s} p={p} />
			</section>
			<Legacy data={data} />
			<section className="surface">
				<div className="line">
					<h2>Training rhythm</h2>
					<small>12 weeks</small>
				</div>
				<div className="rhythm">
					{Array.from({ length: 84 }, (_, i) => {
						const d = dayKey(new Date(monday(today) + 'T12:00'), i - 77);
						const log = days.filter((e) => e.day === d);
						const count = log.reduce((n, e) => n + e.work.length, 0);
						return (
							<span
								key={d}
								title={d + ' · ' + count + ' sets'}
								style={{
									background: count ? 'var(--accent)' : '#434353',
									opacity: d > now ? 0.12 : count ? Math.min(1, 0.5 + count / 40) : 0.6,
								}}
							/>
						);
					})}
				</div>
				<p>
					{s.days} training days · {s.wins.length} records · {Math.round(s.volume).toLocaleString()}{' '}
					kg lifetime
				</p>
			</section>
			<section className="surface">
				<div className="line">
					<h2>Weekly quests</h2>
					<b>{s.streak} week streak</b>
				</div>
				{quests.map(([text, done]) => (
					<div className="quest" key={text}>
						<Shield size={17} color={done ? '#65e5bd' : '#828394'} />
						{text}
						{done ? ' ✓' : ''}
					</div>
				))}
				<p>Optional challenges. Planned rest is part of the program.</p>
				<button
					className="link"
					onClick={() =>
						updateProfile(uid, (v) => ({
							...v,
							breaks: v.breaks?.includes(monday(today))
								? v.breaks.filter((d) => d !== monday(today))
								: [...(v.breaks ?? []), monday(today)],
						}))
					}
				>
					{p.breaks?.includes(monday(today))
						? 'Remove streak break'
						: 'Protect this week · travel or rest'}
				</button>
				<details>
					<summary>Ranks and scoring</summary>
					<p>
						First workout each day +100. All planned sets +25 on the first session. Weight +50, rep
						+15, rep-range +25, capped at 100 PR points per workout. Weekly training-day goal +150.
						Active season goal +500. Updating the current block recalculates its bonus. Baselines
						establish comparisons only. Rewards recalculate after edits. Avatar changes are
						cosmetic.
					</p>
					{[1, 10, 25, 40, 60, 80, 100].map((level) => {
						const tier = rank((level - 1) * 300);
						return (
							<p key={level}>
								{tier.rank} · {tier.name} · Level {level} {s.level >= level ? '✓' : ''}
							</p>
						);
					})}
				</details>
			</section>
			<section className="surface">
				<div className="line">
					<h2>Trophy room</h2>
					<b>
						{unlocked.length} / {badges.length}
					</b>
				</div>
				{next && (
					<p>
						Closest unlock · {next[0]} · {next[3] - next[2]} to go
					</p>
				)}
				<div className="trophy-grid">
					{badges.map(([name, desc, n, target], i) => (
						<button key={name} className={n >= target ? 'earned' : ''} onClick={() => inspect(i)}>
							{n >= target ? <Award /> : <LockKeyhole />}
							<b>{name}</b>
							<small data-rarity={rarity(i)}>{rarity(i)}</small>
							<small>{desc}</small>
							<progress value={n} max={target} />
						</button>
					))}
				</div>
				{badge !== undefined && (
					<Sheet title={badges[badge][0]} close={() => inspect(undefined)}>
						<div className="surface">
							<h2>
								{badges[badge][2]} / {badges[badge][3]}
							</h2>
							<p>{badges[badge][1]}</p>
							{badges[badge][2] >= badges[badge][3] && (
								<>
									<button
										className="cta"
										onClick={async () => {
											await updateProfile(uid, (v) => ({ ...v, title: badges[badge][0] }));
											inspect(undefined);
										}}
									>
										Equip title
									</button>
									<Share
										title={badges[badge][0]}
										lines={[
											badges[badge][1] + ' · ' + badges[badge][2],
											'Rank ' + s.rank + ' · Level ' + s.level,
										]}
									/>
								</>
							)}
						</div>
					</Sheet>
				)}
			</section>
			<section className="surface">
				<h2>XP timeline</h2>
				{!days.length && (
					<p>Save your first workout to begin. Imported baselines are comparison data.</p>
				)}
				{timeline.slice(0, 20).map((e) => (
					<details key={e.session.id}>
						<summary>
							{e.day} · {e.session.split_name} · +{e.xp} XP
						</summary>
						<p>
							{e.work.length} working sets · {e.wins.length} records
						</p>
						{e.wins.map((w) => (
							<p key={w.set.id}>
								{w.set.exercise_name} · {w.detail}
							</p>
						))}
					</details>
				))}
			</section>
			<section className="surface">
				<h2>Record archive · {wins.length}</h2>
				<div className="switcher">
					{['Month', 'Year', 'Lifetime'].map((f) => (
						<button key={f} aria-pressed={filter === f} onClick={() => select(f)}>
							{f}
						</button>
					))}
				</div>
				{!wins.length && <p>Your first lift establishes the baseline. Beat it to earn a record.</p>}
				{wins.map((w) => (
					<details key={w.set.id}>
						<summary>
							{w.set.exercise_name} · {w.title}
						</summary>
						<p>
							{w.detail} · {dayKey(new Date(w.set.completed_at))} · Set {w.set.set_number}
						</p>
						<p>
							{w.set.weight_kg} kg × {w.set.reps} ·{' '}
							{days.find((d) => d.session.id === w.set.session_id)?.session.split_name}
						</p>
						<Share
							title={w.title}
							lines={[w.set.exercise_name, w.detail, dayKey(new Date(w.set.completed_at))]}
						/>
					</details>
				))}
			</section>
		</>
	);
}
