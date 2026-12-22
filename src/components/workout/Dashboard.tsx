import { useEffect, lazy, Suspense, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
	ArrowRight,
	CalendarDays,
	Check,
	ChevronLeft,
	ChevronRight,
	Dumbbell,
	Layers3,
	Pencil,
	Play,
	Plus,
	Scale,
	Sparkles,
	Target,
	Timer,
} from 'lucide-react';
import { previewLift } from '../../lib/coach';
import { gear } from '../../lib/athlete';
import { useAthlete, updateProfile } from '../../hooks/useAthlete';
import { RankCard } from '../athlete/Rewards';
import { Planner, useToday } from './Planner';
import { priorityState, prioritize } from '../../lib/priority';
const WeeklyReview = lazy(() => import('./WeeklyReview'));
const Nutrition = lazy(() => import('./Nutrition'));
import { Fuel } from './Fuel';
import { planned, upcoming, scheduleKey, type Schedule } from '../../lib/planner';
import { db } from '../../lib/db';
import { buildMyProgramSeed } from '../../lib/myProgramSeed';
import { dayKey, weightTrend } from '../../lib/training';
import type { Split, SplitExercise } from '../../types/domain';
import { CheckForm, PlateTool, Sheet } from './Tools';

function WeightChart({ rows }: { rows: { kg: number; day: string }[] }) {
	const recent = rows.slice(-28);
	if (recent.length < 2) return null;
	const weights = recent.map((r) => r.kg);
	const low = Math.min(...weights);
	const high = Math.max(...weights);
	const start = Date.parse(recent[0].day);
	const duration = Date.parse(recent[recent.length - 1].day) - start;
	const points = recent.map((r) => ({
		x: 5 + (290 * (Date.parse(r.day) - start)) / duration,
		y: high === low ? 35 : 63 - (56 * (r.kg - low)) / (high - low),
		...r,
	}));
	return (
		<figure className="mb-4">
			<svg
				viewBox="0 0 300 70"
				role="img"
				aria-label={'Last ' + points.length + ' weigh-ins, ' + low + ' to ' + high + ' kilograms'}
			>
				<path d="M5 7H295 M5 35H295 M5 63H295" stroke="#363541" strokeDasharray="4 4" />
				<polyline
					points={points.map((p) => p.x + ',' + p.y).join(' ')}
					fill="none"
					stroke="var(--accent)"
					strokeWidth="2"
				/>
				{points.map((p) => (
					<circle key={p.day} cx={p.x} cy={p.y} r="3" fill="var(--accent)">
						<title>
							{p.day} · {p.kg} kg
						</title>
					</circle>
				))}
			</svg>
			<figcaption className="line text-xs text-zinc-400">
				<span>{points[0].day}</span>
				{points[points.length - 1].day}
			</figcaption>
		</figure>
	);
}

interface Props {
	onAthlete: () => void;
	userId: string;
	splits: Split[];
	exercises: SplitExercise[];
	start: (
		s: Split,
		list: SplitExercise[],
		install: { splits: Split[]; exercises: SplitExercise[] } | null,
		shortened?: boolean
	) => Promise<void>;
	edit: () => void;
	sync: () => void;
	review: () => void;
}

export function Dashboard({
	onAthlete,
	userId,
	splits,
	exercises,
	start,
	edit,
	sync,
	review,
}: Props) {
	const { p, stats } = useAthlete(userId);
	const sessions = useLiveQuery(
		() => db.workoutSessions.where('user_id').equals(userId).reverse().sortBy('started_at'),
		[userId],
		[]
	);
	const sets = useLiveQuery(
		() => db.workoutSets.where('user_id').equals(userId).toArray(),
		[userId],
		[]
	);
	const rows = useLiveQuery(
		() => db.checkIns.where('user_id').equals(userId).sortBy('day'),
		[userId],
		[]
	);
	const preview = !splits.length;
	const seed = useMemo(() => (preview ? buildMyProgramSeed(userId) : null), [preview, userId]);
	const plan = seed?.splits ?? splits;
	const list = (s: Split) => (seed?.exercises ?? exercises).filter((e) => e.split_id === s.id);
	const [diet, showDiet] = useState(() => location.hash.startsWith('#menu='));
	useEffect(() => {
		const open = () => {
			if (location.hash.startsWith('#menu=')) showDiet(true);
		};
		window.addEventListener('hashchange', open);
		const home = () => {
			showDiet(false);
			window.scrollTo(0, 0);
		};
		window.addEventListener('ironlog:home', home);
		return () => {
			window.removeEventListener('hashchange', open);
			window.removeEventListener('ironlog:home', home);
		};
	}, []);
	const [selected, select] = useState<string>();
	const [modal, show] = useState<'calendar' | 'check' | 'plan' | 'weekly' | 'goal' | null>(null);
	const [offset, week] = useState(0);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const goalKey = 'weeklyGoal:' + userId;
	const [localGoal, setGoal] = useState(() => {
		try {
			return Number(localStorage.getItem(goalKey)) || 5;
		} catch {
			return 5;
		}
	});
	const goal = p.goal ?? localGoal;
	const today = useToday();
	const [calendarDay, setCalendarDay] = useState(dayKey(today));
	const key = scheduleKey(userId);
	const schedule = useLiveQuery(
		async () => JSON.parse((await db.appMeta.get(key))?.value ?? '{}') as Schedule,
		[key],
		{}
	);
	const openCalendar = (date: string) => {
		setCalendarDay(date);
		show('calendar');
	};
	const monday = offset * 7 - ((today.getDay() + 6) % 7);
	const days = Array.from({ length: 7 }, (_, i) => dayKey(today, monday + i));
	const workouts = sessions.filter((s) => days.includes(dayKey(new Date(s.started_at))));
	const ids = new Set(workouts.map((s) => s.id));
	const work = sets.filter((s) => ids.has(s.session_id));
	const volume = work.reduce((n, s) => n + s.weight_kg * s.reps, 0);
	const scheduled = planned(plan, schedule, today);
	const following = scheduled ? null : upcoming(plan, schedule, today);
	const next = plan.find((s) => s.id === selected) ?? scheduled ?? following?.split ?? plan[0];
	const completed =
		scheduled &&
		sessions.some(
			(s) => s.split_id === scheduled.id && dayKey(new Date(s.started_at)) === dayKey(today)
		);
	const previousIds = new Set(
		sessions.filter((s) => days.includes(dayKey(new Date(s.started_at), 7))).map((s) => s.id)
	);
	const priorVolume = sets
		.filter((s) => previousIds.has(s.session_id))
		.reduce((n, s) => n + s.weight_kg * s.reps, 0);
	const [budget, setBudget] = useState(0);
	const priority = priorityState(p, sets);
	const full = prioritize(list(next), priority?.active);
	const widgets = p.widgets || ['Rank', 'Briefing'];
	const latestWin = stats.wins.at(-1);
	const pinned = full.filter((e) => gear(p, e.name).pinned || e.name === priority?.active);
	const cost = (e: SplitExercise) => e.target_sets * (35 + e.target_rest_sec);
	let available = budget * 60 - pinned.reduce((n, e) => n + cost(e), 0);
	const items = !budget
		? full
		: full.filter((e, i) => {
				const info = gear(p, e.name);
				if (pinned.includes(e)) return true;
				if (!info.available) return false;
				if (cost(e) <= available || (!pinned.length && i === 0)) {
					available -= cost(e);
					return true;
				}
				return false;
			});
	const backup = useLiveQuery(() => db.appMeta.get('backup:' + userId), [userId]);
	const unprotected = sessions.filter((s) => !backup || s.ended_at > backup.value).length;

	const trend = weightTrend(rows, today);
	const latest = rows.at(-1);
	const title = (s: Split) => s.name.replace(/^Day \d+ — /, '');
	const label = (s: Split) => s.name.match(/^Day \d+/)?.[0] ?? 'Split ' + (plan.indexOf(s) + 1);
	const count = (s: Split) => list(s).reduce((n, e) => n + e.target_sets, 0);
	const dayLabel = (day: string) =>
		new Date(day + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
	const begin = async () => {
		setBusy(true);
		try {
			await start(next, items, seed, items.length < full.length);
			setBudget(0);
		} catch {
			setError('Couldn’t start. Check your saved splits and active workout before retrying.');
			setBusy(false);
		}
	};
	const close = () => {
		select(undefined);
		setBudget(0);
		show(null);
	};
	if (diet && !p.privacy)
		return (
			<Suspense fallback={<p>Loading meal plan…</p>}>
				<Nutrition
					key={userId}
					p={p}
					uid={userId}
					rows={rows}
					today={today}
					close={() => {
						showDiet(false);
						window.scrollTo(0, 0);
					}}
				/>
			</Suspense>
		);
	const meals = () => {
		showDiet(true);
		window.scrollTo(0, 0);
	};
	return (
		<div className="dashboard">
			<div className="line heading">
				<div>
					<div className="diet-start">
						<h1>Training</h1>
						<button className="private" onClick={meals}>
							Meals
						</button>
					</div>
					<p>
						<CalendarDays size={15} />
						{today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
					</p>
				</div>
				<button className="secondary private" onClick={() => show('check')}>
					<Plus size={18} />
					Log check-in
				</button>
			</div>
			{widgets.includes('Rank') && <RankCard p={p} stats={stats} open={onAthlete} />}
			{widgets.some((k) => k !== 'Rank') && (
				<div className="home-brief">
					{widgets.includes('Briefing') && (
						<div>
							<b>{p.privacy || !p.name ? 'Today' : p.name}</b> ·{' '}
							{!scheduled
								? 'Recovery day. Your next workout is ready.'
								: completed
									? 'Workout saved. Review your records in Athlete.'
									: (pinned.length ? pinned[0]?.name : full[0]?.name) || 'Review your plan'}
							{scheduled && !completed && full.length
								? ' · ' + Math.ceil(full.reduce((n, e) => n + cost(e), 0) / 60) + ' min planned'
								: ''}
						</div>
					)}
					{widgets.includes('Last win') && latestWin && (
						<div>
							{latestWin.title} · {latestWin.set.exercise_name} · {latestWin.detail}
						</div>
					)}
					{widgets.includes('Week') && (
						<div>
							{stats.weekCount} / {goal} days this week · {stats.streak} goal weeks
						</div>
					)}
				</div>
			)}
			{(unprotected >= 5 ||
				(p.reminders && stats.wins.some((w) => !backup || w.set.completed_at > backup.value))) && (
				<button className="link mb-4" onClick={review}>
					{unprotected} sessions since last backup export · Back up now
				</button>
			)}
			{sessions.length > 0 && (
				<button className="link mb-3" onClick={review}>
					Previous sessions · Edit &amp; export ↗
				</button>
			)}
			<div className="board">
				<section className="hero">
					<div className="eyebrow">
						<span /> {scheduled ? (completed ? 'Completed today' : "Today's workout") : 'Recovery'}{' '}
						<i /> {scheduled ? label(scheduled) : 'Rest day'}
					</div>
					<h2>{scheduled ? title(scheduled) : 'Rest day'}</h2>
					{scheduled ? (
						<p>
							<Dumbbell size={17} />
							{list(scheduled).length} exercises <Layers3 size={17} />
							{count(scheduled)} sets
						</p>
					) : (
						<p>
							{following
								? 'Next · ' + dayLabel(following.day) + ' · ' + title(following.split)
								: 'Choose a workout from your program'}
						</p>
					)}
					<button
						className="cta"
						disabled={busy}
						onClick={() =>
							!scheduled
								? openCalendar(dayKey(today))
								: !full.length
									? edit()
									: completed
										? openCalendar(dayKey(today))
										: preview
											? show('plan')
											: void begin()
						}
					>
						<Play size={16} fill="currentColor" />
						{!scheduled
							? 'View calendar'
							: !items.length
								? 'Add exercises'
								: preview
									? 'Preview workout'
									: completed
										? 'View today’s log'
										: 'Start workout'}
					</button>
					{scheduled && !preview && (
						<button className="briefing" onClick={() => show('plan')}>
							Last time & short sessions
						</button>
					)}
					{error && !modal && <p role="alert">{error}</p>}
				</section>
				<section className="panel week">
					{!p.privacy && (
						<button className="weekly-entry" onClick={() => show('weekly')}>
							<Sparkles size={18} />
							<span>
								Weekly review
								<small>
									{priority?.after
										? 'Result ready · ' + p.priority?.name
										: priority?.paused
											? 'Priority paused'
											: priority?.active
												? 'First up · ' + priority.active
												: 'Choose your next training focus'}
								</small>
							</span>
							<ArrowRight size={17} />
						</button>
					)}
					{modal === 'weekly' && !p.privacy && (
						<Suspense fallback={<p>Opening review…</p>}>
							<WeeklyReview
								uid={userId}
								today={today}
								p={p}
								sessions={sessions}
								sets={sets}
								exercises={plan.flatMap(list)}
								close={close}
							/>
						</Suspense>
					)}
					<div className="line">
						<h2>{offset ? dayLabel(days[0]) + ' – ' + dayLabel(days[6]) : 'This week'}</h2>
						<div className="flex">
							<button
								aria-label="Training calendar"
								onClick={() => openCalendar(offset ? days[0] : dayKey(today))}
							>
								<CalendarDays />
							</button>
							<button aria-label="Previous week" onClick={() => week(offset - 1)}>
								<ChevronLeft />
							</button>
							<button aria-label="Next week" disabled={!offset} onClick={() => week(offset + 1)}>
								<ChevronRight />
							</button>
						</div>
					</div>
					<button className="goal" onClick={() => show('goal')}>
						<Target size={19} />
						<b>
							{workouts.length} / {goal}
						</b>{' '}
						workouts <Pencil size={13} />
					</button>
					<div className="days">
						{days.map((day, i) => {
							const done = workouts.some((s) => dayKey(new Date(s.started_at)) === day);
							return (
								<button
									aria-label={'View ' + day}
									onClick={() => openCalendar(day)}
									key={day}
									className={done ? 'done' : day === dayKey(today) ? 'today' : ''}
								>
									{'MTWTFSS'[i]}
									<span title={day}>{done ? <Check size={17} /> : Number(day.slice(-2))}</span>
									<small>
										{done
											? 'Done'
											: day < dayKey(today)
												? '–'
												: (planned(plan, schedule, new Date(day + 'T12:00'))
														?.name.match(/^day\s*(\d+)/i)?.[1]
														?.replace(/^/, 'D') ??
													(planned(plan, schedule, new Date(day + 'T12:00')) ? 'Lift' : 'Rest'))}
									</small>
								</button>
							);
						})}
					</div>
					<div className="stats">
						<div>
							<b>{work.length}</b>Sets
						</div>
						<div>
							<b>
								{Math.round(volume).toLocaleString('en-US')} <small>kg</small>
							</b>
							Volume
						</div>
						<div>
							<b>
								{Math.round(workouts.reduce((n, s) => n + s.total_duration_sec, 0) / 60)}{' '}
								<small>min</small>
							</b>
							Time
						</div>
					</div>
					{priorVolume > 0 && (
						<div className="fine">
							{Math.round(volume - priorVolume).toLocaleString('en-US', { signDisplay: 'always' })}{' '}
							kg vs previous full week
						</div>
					)}
				</section>
				<section className="program">
					<div className="line">
						<h2>{preview ? '5-day program' : 'My program'}</h2>
						<button className="link" onClick={edit}>
							{preview ? 'Manage splits' : 'Edit splits'}
							<ChevronRight size={16} />
						</button>
					</div>
					<div className="panel">
						{plan.map((s, i) => (
							<button
								className={'routine ' + (s.id === scheduled?.id ? 'chosen' : '')}
								key={s.id}
								onClick={() => {
									select(s.id);
									show('plan');
									setError('');
								}}
							>
								<span className="num">
									{(s.name.match(/^Day (\d+)/)?.[1] ?? String(i + 1)).padStart(2, '0')}
								</span>
								<div>
									<b>{title(s)}</b>
									<p>
										{list(s).length} exercises <i /> {count(s)} sets
									</p>
								</div>
								<ChevronRight size={18} />
							</button>
						))}
					</div>
				</section>
				<aside>
					<section className="panel body">
						<div className="line">
							<h2>
								<Scale size={20} />
								Body weight
							</h2>
							<button aria-label="Log weight" onClick={() => show('check')}>
								<Plus size={20} />
							</button>
						</div>
						{latest ? (
							<>
								<strong>
									{latest.kg} <small>kg</small>
								</strong>
								<small> · {dayLabel(latest.day)}</small>
								<p>
									7-day average {trend.current?.toFixed(2) ?? '—'} kg{' '}
									{trend.change !== null &&
										' · ' +
											(trend.change > 0 ? '+' : '') +
											trend.change.toFixed(2) +
											' kg vs prior week'}
								</p>
								<WeightChart rows={rows} />
								<details>
									<summary>Check-in history</summary>
									{rows
										.slice()
										.reverse()
										.map((r) => (
											<p key={r.day}>
												{r.day} · {r.kg} kg{r.waist_cm != null && ' · ' + r.waist_cm + ' cm'}
												{r.protein_g != null && ' · ' + r.protein_g + ' g protein'}
												{r.calories != null && ' · ' + r.calories + ' kcal'}
												{r.sleep_hours != null && ' · ' + r.sleep_hours + ' h sleep'}
											</p>
										))}
								</details>
							</>
						) : (
							<>
								<p>Track your lean bulk with a 7-day weight average and weekly change.</p>
								<button className="link" onClick={() => show('check')}>
									Log first weight <ArrowRight size={16} />
								</button>
							</>
						)}
					</section>
					<Fuel p={p} meals={meals} userId={userId} rows={rows} check={() => show('check')} />
					<section className="panel tools">
						<h2>Quick tools</h2>
						<button className="tool" onClick={() => openCalendar(dayKey(today))}>
							<CalendarDays size={17} />
							Training calendar
						</button>
						<button
							className="tool"
							onClick={() => window.dispatchEvent(new Event('ironlog:rest-alerts'))}
						>
							<Timer size={17} />
							Floating timer &amp; alerts
						</button>
						<PlateTool />
						<button className="tool" onClick={review}>
							<Sparkles size={17} />
							AI workout review
						</button>
					</section>
				</aside>
			</div>
			{modal === 'calendar' && (
				<Planner
					initial={calendarDay}
					plan={plan}
					schedule={schedule}
					preview={preview}
					sessions={sessions}
					sets={sets}
					rows={rows}
					close={close}
					choose={(id) => {
						select(id);
						show('plan');
					}}
					save={async (data) => {
						await db.appMeta.put({ key, value: JSON.stringify(data) });
					}}
				/>
			)}
			{modal === 'check' && <CheckForm rows={rows} userId={userId} close={close} sync={sync} />}
			{modal === 'goal' && (
				<Sheet title="Weekly workout goal" close={close}>
					<label>
						Workouts per week on this device
						<select
							value={goal}
							onChange={(e) => {
								localStorage.setItem(goalKey, e.target.value);
								setGoal(+e.target.value);
								const n = +e.target.value;
								void updateProfile(userId, (v) => ({ ...v, goal: n }));
								close();
							}}
						>
							{[1, 2, 3, 4, 5, 6, 7].map((n) => (
								<option key={n}>{n}</option>
							))}
						</select>
					</label>
				</Sheet>
			)}
			{modal === 'plan' && (
				<Sheet title={title(next)} close={close}>
					{sessions.find((s) => s.split_id === next.id) && (
						<p className="fine mb-3">
							Last session ·{' '}
							{dayLabel(dayKey(new Date(sessions.find((s) => s.split_id === next.id)!.started_at)))}
						</p>
					)}
					<div className="switcher">
						{[0, 20, 30, 45].map((n) => (
							<button key={n} aria-pressed={budget === n} onClick={() => setBudget(n)}>
								{n ? n + ' min' : 'Full'}
							</button>
						))}
					</div>
					<p className="fine">
						~{Math.ceil(items.reduce((n, e) => n + cost(e), 0) / 60)} min excluding warm-ups. Short
						sessions keep pinned lifts. Your split stays intact.
					</p>
					{items.map((e) => (
						<div key={e.id} className="line py-3 border-t border-zinc-800 text-sm">
							<div>
								<b>{e.name}</b>
								{(() => {
									const { past, goal } = previewLift(e, sets, p, today, userId);
									const prior = past.reverse();
									return prior.length ? (
										<p className="fine">
											Last ·{' '}
											{prior
												.filter((s) => s.session_id === prior[0].session_id)
												.reverse()
												.map((s) => s.weight_kg + '×' + s.reps)
												.join(' / ')}
											{goal && ' · Try ' + goal.w + '×' + goal.r}
										</p>
									) : null;
								})()}
							</div>
							<span className="shrink-0 text-zinc-400">
								{e.target_sets} × {e.target_rep_range}
							</span>
						</div>
					))}
					{preview && (
						<p className="text-sm text-zinc-400">
							Starting adds all five splits without importing past logs. To include baseline logs
							instead, load the program from Splits before starting.
						</p>
					)}
					{error && <p role="alert">{error}</p>}
					<button className="cta w-full mt-4" disabled={busy} onClick={items.length ? begin : edit}>
						<Timer size={17} />
						{items.length ? (preview ? 'Add program & start' : 'Start workout') : 'Add exercises'}
					</button>
				</Sheet>
			)}
		</div>
	);
}
