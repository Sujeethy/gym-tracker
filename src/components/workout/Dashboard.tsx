import { AndroidUpdate } from './AndroidUpdate';
import { isNativeAndroid } from '../../lib/nativeTimer';
import { Download } from 'lucide-react';
import { useEffect, lazy, Suspense, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
	Activity,
	AlertTriangle,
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
import { gear, monday as mondayOf } from '../../lib/athlete';
import {
	computeMesocycleState,
	computeReadiness,
	diagnosePlateaus,
} from '../../lib/coachingEngine';
import { computeWeightTrendEWMA } from '../../lib/nutritionCoach';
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
import { ScreenSkeleton } from '../common/Skeleton';

function WeightChart({ rows }: { rows: { kg: number; day: string }[] }) {
	const ewma = useMemo(
		() =>
			computeWeightTrendEWMA(
				rows.map((r) => ({
					id: r.day,
					user_id: '',
					day: r.day,
					kg: r.kg,
					waist_cm: null,
					protein_g: null,
					calories: null,
					sleep_hours: null,
				}))
			),
		[rows]
	);
	const recent = ewma.points.slice(-28);
	if (recent.length < 2) return null;
	const vals = recent.flatMap((r) => [r.scaleKg, r.trendKg]);
	const low = Math.min(...vals);
	const high = Math.max(...vals);
	const start = Date.parse(recent[0].day);
	const duration = Math.max(86400000, Date.parse(recent[recent.length - 1].day) - start);
	const toY = (v: number) => (high === low ? 35 : 63 - (56 * (v - low)) / (high - low));
	const points = recent.map((r) => ({
		x: 5 + (290 * (Date.parse(r.day) - start)) / duration,
		sy: toY(r.scaleKg),
		ty: toY(r.trendKg),
		...r,
	}));
	return (
		<figure className="mb-4">
			<svg
				viewBox="0 0 300 72"
				role="img"
				aria-label={'Last ' + points.length + ' weigh-ins, ' + low.toFixed(1) + ' to ' + high.toFixed(1) + ' kilograms'}
			>
				<path d="M5 7H295 M5 35H295 M5 63H295" stroke="#363541" strokeDasharray="4 4" />
				{points.map((p) => (
					<circle key={p.day} cx={p.x} cy={p.sy} r="2.7" fill="#a1a1b5" opacity="0.7">
						<title>
							{p.day} · Scale {p.scaleKg} kg · Trend {p.trendKg} kg
						</title>
					</circle>
				))}
				<polyline
					points={points.map((p) => p.x.toFixed(1) + ',' + p.ty.toFixed(1)).join(' ')}
					fill="none"
					stroke="var(--accent)"
					strokeWidth="2.4"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
			<figcaption className="line text-[11px] text-zinc-400">
				<span>{points[0].day}</span>
				<span className="inline-flex items-center gap-2">
					<span className="inline-flex items-center gap-1">
						<i className="w-2 h-2 rounded-full bg-zinc-400 inline-block" /> Scale
					</span>
					<span className="inline-flex items-center gap-1">
						<i className="w-3 h-0.5 bg-[var(--accent)] inline-block rounded" /> Trend
					</span>
				</span>
				<span>{points[points.length - 1].day}</span>
			</figcaption>
		</figure>
	);
}

function ReadinessRing({ score, tier }: { score: number; tier: string }) {
	const r = 24;
	const c = 2 * Math.PI * r;
	const pct = Math.max(0, Math.min(100, score));
	const color =
		tier === 'Prime'
			? 'var(--ok)'
			: tier === 'Ready'
				? 'var(--accent)'
				: tier === 'Moderate'
					? 'var(--warn)'
					: 'var(--danger)';
	return (
		<div className="relative w-16 h-16 shrink-0 flex items-center justify-center" aria-label={`Readiness ${score} out of 100`}>
			<svg viewBox="0 0 60 60" className="w-16 h-16 -rotate-90">
				<circle cx="30" cy="30" r={r} fill="none" stroke="var(--edge)" strokeWidth="5.5" />
				<circle
					cx="30"
					cy="30"
					r={r}
					fill="none"
					stroke={color}
					strokeWidth="5.5"
					strokeLinecap="round"
					strokeDasharray={c}
					strokeDashoffset={c * (1 - pct / 100)}
				/>
			</svg>
			<div className="absolute inset-0 flex flex-col items-center justify-center leading-none tabular-nums">
				<b className="text-base font-extrabold text-zinc-50">{score}</b>
				<span className="text-[9px] uppercase tracking-wider text-zinc-400 mt-0.5">Rdy</span>
			</div>
		</div>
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
		const backSubview = (e: Event) => {
			if (diet) {
				e.preventDefault();
				showDiet(false);
				window.scrollTo(0, 0);
			}
		};
		window.addEventListener('ironlog:home', home);
		window.addEventListener('ironlog:back-subview', backSubview);
		return () => {
			window.removeEventListener('hashchange', open);
			window.removeEventListener('ironlog:home', home);
			window.removeEventListener('ironlog:back-subview', backSubview);
		};
	}, [diet]);
	const [selected, select] = useState<string>();
	const [modal, show] = useState<
		'calendar' | 'check' | 'plan' | 'weekly' | 'goal' | 'readiness' | null
	>(null);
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
	const todayStr = dayKey(today);
	const [rEnergy, setREnergy] = useState<number>(p.diary?.[todayStr]?.energy || 4);
	const [rSoreness, setRSoreness] = useState<number>(p.diary?.[todayStr]?.soreness || 2);
	const [rJoints, setRJoints] = useState<number>(p.diary?.[todayStr]?.joints ?? 4);
	const [calendarDay, setCalendarDay] = useState(todayStr);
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
			(s) => s.split_id === scheduled.id && dayKey(new Date(s.started_at)) === todayStr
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
	const widgets = p.widgets || ['Briefing'];
	const latestWin = stats.wins.at(-1);
	const readiness = useMemo(
		() => computeReadiness(sessions, sets, rows, p, today),
		[sessions, sets, rows, p, today]
	);
	const mesocycle = useMemo(
		() => computeMesocycleState(p, today, readiness),
		[p, today, readiness]
	);
	const plateaus = useMemo(
		() => diagnosePlateaus(sessions, sets, p, today),
		[sessions, sets, p, today]
	);
	const ewma = useMemo(() => computeWeightTrendEWMA(rows), [rows]);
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
			<Suspense fallback={<ScreenSkeleton label="Loading nutrition coach…" />}>
				<Nutrition
					key={userId}
					p={p}
					uid={userId}
					rows={rows}
					today={today}
					sync={sync}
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
	const tierBadgeColor =
		readiness.tier === 'Prime'
			? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
			: readiness.tier === 'Ready'
				? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
				: readiness.tier === 'Moderate'
					? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
					: 'bg-red-500/15 text-red-300 border-red-500/30';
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
			{isNativeAndroid() && <AndroidUpdate />}
			{widgets.includes('Rank') && <RankCard p={p} stats={stats} open={onAthlete} />}
			{widgets.some((k) => k !== 'Rank') && (
				<section className="coach-card" aria-label="Today's Coaching Brief">
					<div className="flex items-center gap-3.5">
						<ReadinessRing score={readiness.score} tier={readiness.tier} />
						<div className="min-w-0 flex-1 space-y-1.5">
							<div className="flex flex-wrap items-center gap-1.5">
								<span
									className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${tierBadgeColor}`}
								>
									{readiness.tier}
								</span>
								<span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-950 border border-zinc-800 text-zinc-200">
									{mesocycle.label}
								</span>
								{plateaus.length > 0 && (
									<span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 border border-amber-500/30 text-amber-300">
										{plateaus.length} stalled lift{plateaus.length === 1 ? '' : 's'}
									</span>
								)}
							</div>
							<p className="text-xs leading-relaxed text-zinc-200">
								{mesocycle.isDeload ? mesocycle.guidance : readiness.guidance}
							</p>
							{readiness.drivers.length > 0 && (
								<div className="flex flex-wrap gap-1.5 pt-0.5">
									{readiness.drivers.slice(0, 3).map((d) => (
										<span
											key={d}
											className="px-2 py-0.5 rounded-md bg-zinc-950/70 border border-zinc-800 text-[10px] text-zinc-400"
										>
											{d}
										</span>
									))}
								</div>
							)}
						</div>
					</div>
					{mesocycle.fatigueDeload && (
						<div className="rounded-xl bg-amber-950/40 border border-amber-500/35 px-3 py-2 flex items-start gap-2 text-xs text-amber-200">
							<AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
							<div>
								<b className="text-amber-300">Auto-deload recommended:</b>{' '}
								{readiness.deloadReason ?? 'Fatigue markers are elevated.'}
							</div>
						</div>
					)}
					<div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-800/70">
						<div className="text-[11px] text-zinc-400 truncate">
							{widgets.includes('Last win') && latestWin
								? `${latestWin.title} · ${latestWin.set.exercise_name}`
								: widgets.includes('Week')
									? `${stats.weekCount}/${goal} days · ${stats.streak} goal wks`
									: scheduled && !completed && full.length
										? `${Math.ceil(full.reduce((n, e) => n + cost(e), 0) / 60)} min planned · ${p.privacy || !p.name ? 'Ready' : p.name}`
										: readiness.diaryToday
											? `Checked in · Energy ${readiness.diaryToday.energy}/5 · Sore ${readiness.diaryToday.soreness}/5`
											: '5-sec pre-workout check-in unlocks sharper autoregulation'}
						</div>
						<div className="flex items-center gap-1.5 shrink-0">
							{mesocycle.completed && (
								<button
									type="button"
									onClick={() =>
										void updateProfile(userId, (v) => ({
											...v,
											deloadUntil: undefined,
											block: {
												start: mondayOf(today),
												weeks: 5,
												goal: (v.goal ?? 5) * 5,
												lift: v.block?.lift || 'V-taper',
												notes: v.block?.notes || '',
												light: true,
												type: v.block?.type ?? 'hypertrophy',
												deloadWeek: 5,
											},
										}))
									}
									className="h-8 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-[11px] font-bold inline-flex items-center gap-1 transition"
								>
									Start Next Mesocycle
								</button>
							)}
							<button
								type="button"
								onClick={() => {
									setREnergy(p.diary?.[todayStr]?.energy || 4);
									setRSoreness(p.diary?.[todayStr]?.soreness || 2);
									setRJoints(p.diary?.[todayStr]?.joints ?? 4);
									show('readiness');
								}}
								className="h-8 px-3 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-semibold text-zinc-100 inline-flex items-center gap-1.5 shrink-0 transition"
							>
								<Activity className="w-3.5 h-3.5 text-emerald-400" />
								{readiness.diaryToday ? 'Update Readiness' : 'Quick Readiness'}
							</button>
						</div>
					</div>
				</section>
			)}
			{(unprotected >= 5 ||
				(p.reminders && stats.wins.some((w) => !backup || w.set.completed_at > backup.value))) && (
				<button className="link mb-4" onClick={review}>
					{unprotected} sessions since last backup export · Back up now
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
						<Suspense fallback={<ScreenSkeleton label="Opening review…" />}>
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
									Trend {ewma.latestTrendKg?.toFixed(2) ?? trend.current?.toFixed(2) ?? '—'} kg
									{ewma.weeklyRatePct !== null
										? ` · ${ewma.weeklyRatePct >= 0 ? '+' : ''}${ewma.weeklyRatePct}%/wk`
										: trend.change !== null
											? ' · ' +
												(trend.change > 0 ? '+' : '') +
												trend.change.toFixed(2) +
												' kg vs prior week'
											: ''}
								</p>
								<WeightChart rows={rows} />
								<details>
									<summary>Check-in history</summary>
									<div className="mt-2 space-y-1.5">
										{rows
											.slice()
											.reverse()
											.map((r) => (
												<div
													key={r.day}
													className="rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
												>
													<div className="min-w-0">
														<b className="text-zinc-100 block">{r.day}</b>
														<div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-zinc-400">
															{r.waist_cm != null && <span>Waist {r.waist_cm} cm</span>}
															{r.protein_g != null && <span>{r.protein_g} g P</span>}
															{r.calories != null && <span>{r.calories} kcal</span>}
															{r.sleep_hours != null && <span>{r.sleep_hours} h sleep</span>}
														</div>
													</div>
													<strong className="text-zinc-50 shrink-0 text-sm">{r.kg} kg</strong>
												</div>
											))}
									</div>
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
						{isNativeAndroid() && (
							<button className="tool" onClick={() => window.dispatchEvent(new Event('ironlog:check-update'))}>
								<Download size={17} />
								Check for updates
							</button>
						)}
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
			{modal === 'check' && (
				<CheckForm rows={rows} userId={userId} p={p} close={close} sync={sync} />
			)}
			{modal === 'readiness' && (
				<Sheet title="Pre-workout check-in" close={close}>
					<div className="space-y-4">
						<p className="text-xs text-zinc-400">
							Quick 3-tap check-in for {todayStr}. Updates today’s readiness score and
							autoregulation.
						</p>
						{[
							{
								label: 'Energy',
								hint: '1 drained → 5 primed',
								value: rEnergy,
								set: setREnergy,
							},
							{
								label: 'Soreness',
								hint: '1 fresh → 5 wrecked',
								value: rSoreness,
								set: setRSoreness,
							},
							{
								label: 'Joints',
								hint: '1 painful → 5 great',
								value: rJoints,
								set: setRJoints,
							},
						].map((item) => (
							<div key={item.label} className="space-y-1.5">
								<div className="flex items-center justify-between text-xs">
									<b className="text-zinc-100">{item.label}</b>
									<span className="text-zinc-500">{item.hint}</span>
								</div>
								<div className="grid grid-cols-5 gap-2">
									{[1, 2, 3, 4, 5].map((n) => (
										<button
											key={n}
											type="button"
											aria-pressed={item.value === n}
											onClick={() => item.set(n)}
											className={`h-11 rounded-xl border text-sm font-bold transition ${
												item.value === n
													? 'bg-emerald-500 border-emerald-400 text-zinc-950'
													: 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:bg-zinc-800'
											}`}
										>
											{n}
										</button>
									))}
								</div>
							</div>
						))}
						<button
							type="button"
							className="cta w-full"
							onClick={async () => {
								await updateProfile(userId, (v) => ({
									...v,
									diary: {
										...v.diary,
										[todayStr]: {
											energy: rEnergy,
											soreness: rSoreness,
											motivation: v.diary?.[todayStr]?.motivation ?? 4,
											joints: rJoints,
											note: v.diary?.[todayStr]?.note ?? '',
										},
									},
								}));
								close();
							}}
						>
							<Activity size={17} />
							Save check-in
						</button>
					</div>
				</Sheet>
			)}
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
					<div className="flex flex-wrap items-center gap-2 mb-3">
						{sessions.find((s) => s.split_id === next.id) && (
							<span className="fine">
								Last session ·{' '}
								{dayLabel(
									dayKey(new Date(sessions.find((s) => s.split_id === next.id)!.started_at))
								)}
							</span>
						)}
						<span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-950 border border-zinc-800 text-zinc-200">
							Target {mesocycle.targetRir} RIR{mesocycle.isDeload ? ' · Deload' : ''}
						</span>
					</div>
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
									const { past, goal } = previewLift(e, sets, p, today, userId, {
										targetRir: mesocycle.targetRir,
										isDeload: mesocycle.isDeload,
										readinessScore: readiness.score,
									});
									const prior = past.reverse();
									return prior.length ? (
										<p className="fine">
											Last ·{' '}
											{prior
												.filter((s) => s.session_id === prior[0].session_id)
												.reverse()
												.map((s) => s.weight_kg + '×' + s.reps)
												.join(' / ')}
											{goal &&
												` · Try ${goal.w}×${goal.r} @ ${mesocycle.targetRir} RIR`}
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
