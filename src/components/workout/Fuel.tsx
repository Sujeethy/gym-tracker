import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Profile } from '../../lib/athlete';
import { calculate, defaultDay, fmt } from '../../lib/diet';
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
	const summary = p.menu
		? calculate(p.diet?.[dayKey(today)] || defaultDay(today, p.diet), today, p.menu)
		: null;
	const recent = rows.filter(
		(r) => r.day >= dayKey(today, weekly ? -6 : 0) && r.day <= dayKey(today)
	);
	const logged = recent.length > 0;
	return (
		<section className="panel fuel">
			<div className="line">
				<h2 className="flex items-center gap-2">
					<Flame size={20} color="var(--accent)" />
					Lean bulk
				</h2>
				<button className="link" onClick={() => setEdit(true)}>
					<Pencil size={14} />
					Targets
				</button>
			</div>
			<button className="diet-access" onClick={meals}>
				Meal plan <span>{summary ? summary.logged + ' / 5 eaten' : 'Open'} →</span>
			</button>
			{summary && (
				<div className="nut-summary">
					<b>Planned · {fmt(summary.total[0])} kcal</b>
					<p>
						{fmt(summary.total[1])} g protein · {fmt(summary.total[2])} g carbs ·{' '}
						{fmt(summary.total[3])} g fat
					</p>
					<p>
						Eaten · {fmt(summary.actual[0])} kcal · {fmt(summary.actual[1])} g protein
					</p>
					<small>Manual check-ins below</small>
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
				const values = recent.flatMap((row) => (row[field] === null ? [] : [row[field]]));
				const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
				const target = goals[field];
				if (field === 'kg' && !target) return null;
				return (
					<div className="measure" key={field}>
						<div className="line">
							<span>
								{label}
								{weekly ? ' · ' + values.length + 'd' : ''}
							</span>
							<b>
								{avg === null ? '—' : +avg.toFixed(2)}
								{target ? ' / ' + target : ''} {unit}
							</b>
						</div>
						{target && (
							<progress aria-label={label} max={target} value={Math.min(target, avg ?? 0)} />
						)}
					</div>
				);
			})}
			{weekly ? (
				<p className="fine">Averages include only days with a value.</p>
			) : (
				<button className="link" onClick={check}>
					{logged ? 'Update today’s log' : 'Log today’s intake'}
				</button>
			)}
			{edit && (
				<Sheet title="Lean-bulk targets" close={() => setEdit(false)}>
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
