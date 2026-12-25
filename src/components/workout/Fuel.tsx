import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Profile } from '../../lib/athlete';
import { calculate, defaultDay, fmt } from '../../lib/diet';
import {
	computeNutritionCheckIn,
	computeWeightTrendEWMA,
	getDailyLoggedNutrition,
	PHASE_PRESETS,
} from '../../lib/nutritionCoach';
import { Flame, Pencil } from 'lucide-react';
import { db } from '../../lib/db';
import type { CheckIn } from '../../types/domain';
import { dayKey } from '../../lib/training';
import { Sheet } from './Tools';
import { useToday } from './Planner';

const measures = [
	['protein_g', 'Protein', 'g', 1000],
	['calories', 'Energy', 'kcal', 30000],
	['sleep_hours', 'Sleep', 'h', 24],
	['kg', 'Body weight', 'kg', 500],
] as const;
type Goals = Partial<Record<(typeof measures)[number][0], number>>;

export function Fuel({
	userId,
	p,
	meals,
	rows,
	check,
}: {
	p: Profile;
	meals: () => void;
	userId: string;
	rows: CheckIn[];
	check: () => void;
}) {
	const key = 'goals:' + userId;
	const goals = useLiveQuery(
		async () => JSON.parse((await db.appMeta.get(key))?.value ?? '{}') as Goals,
		[key],
		{} as Goals
	);
	const [edit, setEdit] = useState(false);
	const [weekly, setWeekly] = useState(false);
	const [failed, setFailed] = useState(false);
	const today = useToday();
	const todayStr = dayKey(today);
	const phase = p.nutritionCoach?.phase ?? 'lean_bulk';
	const preset = PHASE_PRESETS[phase];
	const ewma = useMemo(() => computeWeightTrendEWMA(rows), [rows]);
	const checkIn = useMemo(
		() => computeNutritionCheckIn(rows, p, goals, today),
		[rows, p, goals, today]
	);
	const summary = p.menu
		? calculate(p.diet?.[todayStr] || defaultDay(today, p.diet), today, p.menu)
		: null;
	const byDay = useMemo(() => new Map(rows.map((r) => [r.day, r])), [rows]);

	const windowDays = useMemo(() => {
		const len = weekly ? 7 : 1;
		return Array.from({ length: len }, (_, i) => dayKey(today, -i));
	}, [today, weekly]);

	const unifiedMetrics = useMemo(() => {
		const totals = windowDays.map((day) => ({
			day,
			nut: getDailyLoggedNutrition(day, p, byDay.get(day) ?? null),
			row: byDay.get(day) ?? null,
		}));
		const protVals = totals.map((t) => t.nut.protein).filter((v) => v > 0);
		const calVals = totals.map((t) => t.nut.kcal).filter((v) => v > 0);
		const sleepVals = totals
			.map((t) => t.row?.sleep_hours)
			.filter((v): v is number => v != null && v > 0);
		const kgVals = totals.map((t) => t.row?.kg).filter((v): v is number => v != null && v > 0);
		const avg = (list: number[]) =>
			list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
		return {
			protein_g: { avg: avg(protVals), count: protVals.length },
			calories: { avg: avg(calVals), count: calVals.length },
			sleep_hours: { avg: avg(sleepVals), count: sleepVals.length },
			kg: { avg: avg(kgVals), count: kgVals.length },
		};
	}, [windowDays, p, byDay]);

	const loggedToday =
		unifiedMetrics.calories.count > 0 ||
		unifiedMetrics.protein_g.count > 0 ||
		byDay.has(todayStr);
	const checkInReady =
		(!p.nutritionCoach?.lastCheckInDay && rows.length >= 7) ||
		Boolean(
			p.nutritionCoach?.lastCheckInDay && p.nutritionCoach.lastCheckInDay <= dayKey(today, -7)
		);

	return (
		<section className="panel fuel">
			<div className="line">
				<h2 className="flex items-center gap-2">
					<Flame size={20} color="var(--accent)" />
					Nutrition Coach
				</h2>
				<button className="link" onClick={() => setEdit(true)}>
					<Pencil size={14} />
					Targets
				</button>
			</div>
			<div className="flex flex-wrap items-center gap-1.5 my-2 text-[10px] font-bold">
				<span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
					{preset.label}
				</span>
				{checkInReady && (
					<span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-200">
						Weekly Check-In Ready
					</span>
				)}
				{checkIn.estimatedTdee && (
					<span className="px-2 py-0.5 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-200 tabular-nums">
						TDEE ~{checkIn.estimatedTdee} kcal
					</span>
				)}
				{ewma.weeklyRatePct !== null && (
					<span className="px-2 py-0.5 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-300 tabular-nums">
						{ewma.weeklyRatePct >= 0 ? '+' : ''}
						{ewma.weeklyRatePct}%/wk
					</span>
				)}
			</div>
			<button className="diet-access" onClick={meals}>
				Meal plan{' '}
				<span>
					{summary
						? summary.logged + ' / 5 eaten'
						: unifiedMetrics.calories.count > 0 && !weekly
							? Math.round(unifiedMetrics.calories.avg ?? 0) + ' kcal'
							: 'Open Coach'}{' '}
					→
				</span>
			</button>
			{summary && (
				<div className="nut-summary">
					<b>Planned · {fmt(summary.total[0])} kcal</b>
					<p>
						{fmt(summary.total[1])} g protein · {fmt(summary.total[2])} g carbs ·{' '}
						{fmt(summary.total[3])} g fat
					</p>
				</div>
			)}
			<div className="switcher">
				<button aria-pressed={!weekly} onClick={() => setWeekly(false)}>
					Today
				</button>
				<button aria-pressed={weekly} onClick={() => setWeekly(true)}>
					7-day average
				</button>
			</div>
			{measures.map(([field, label, unit]) => {
				const stat = unifiedMetrics[field];
				const target = goals[field];
				if (field === 'kg' && !target) return null;
				return (
					<div className="measure" key={field}>
						<div className="line">
							<span>
								{label}
								{weekly ? ' · ' + stat.count + 'd' : ''}
							</span>
							<b>
								{stat.avg === null ? '—' : +stat.avg.toFixed(field === 'kg' ? 2 : 1)}
								{target ? ' / ' + target : ''} {unit}
							</b>
						</div>
						{target && (
							<progress aria-label={label} max={target} value={Math.min(target, stat.avg ?? 0)} />
						)}
					</div>
				);
			})}
			{weekly ? (
				<p className="fine">Unifies food logs, structured menu &amp; manual check-ins.</p>
			) : (
				<button className="link" onClick={check}>
					{loggedToday ? 'Update today’s check-in' : 'Log today’s check-in'}
				</button>
			)}
			{edit && (
				<Sheet title="Daily nutrition targets" close={() => setEdit(false)}>
					<form
						onSubmit={async (e) => {
							e.preventDefault();
							const values = new FormData(e.currentTarget);
							const next: Goals = {};
							for (const [field] of measures)
								if (values.get(field)) next[field] = Number(values.get(field));
							try {
								await db.appMeta.put({ key, value: JSON.stringify(next) });
								setEdit(false);
							} catch {
								setFailed(true);
							}
						}}
					>
						<p className="fine mb-4">
							Set your own daily goals and target weight. Clear a field to remove its goal.
						</p>
						{measures.map(([field, label, unit, max]) => (
							<label className="block mb-3" key={field}>
								{label} ({unit})
								<input
									type="number"
									min={field === 'sleep_hours' ? 0.1 : 1}
									max={max}
									name={field}
									step={field === 'kg' ? 0.01 : field === 'sleep_hours' ? 0.1 : 1}
									defaultValue={goals[field]}
									placeholder="Optional"
								/>
							</label>
						))}
						{failed && <p role="alert">Couldn’t save goals on this device.</p>}
						<button className="cta w-full">Save targets</button>
					</form>
				</Sheet>
			)}
		</section>
	);
}
