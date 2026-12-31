import { useDietSync } from '../../hooks/useDietSync';
import { references } from '../../lib/vitaminData';
import { VitaminReport } from './VitaminReport';
import { parseMenu, unpackMenu, type Menu } from '../../lib/menu';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
	ArrowLeft,
	Check,
	ChevronLeft,
	ChevronRight,
	Utensils,
	Flame,
	Clock3,
	Copy,
	Plus,
	Scale,
	Search,
	Sparkles,
	Trash2,
} from 'lucide-react';
import { db } from '../../lib/db';
import { enqueueMutation } from '../../lib/sync';
import { dayKey, weightTrend } from '../../lib/training';
import {
	calculate,
	changeBase,
	dayType,
	defaultDay,
	fmt,
	metrics,
	rebalance,
	reschedule,
	riceText,
	sum,
	type Item,
} from '../../lib/diet';
import { proteins, type DietDay, type Macros, type Meal, type Slot } from '../../lib/dietSchema';
import {
	computeNutritionCheckIn,
	computeWeightTrendEWMA,
	getDailyLoggedNutrition,
	PHASE_PRESETS,
	type NutritionPhase,
} from '../../lib/nutritionCoach';
import { searchFoods, type FoodItem } from '../../lib/foodLibrary';
import { updateProfile } from '../../hooks/useAthlete';
import type { Profile } from '../../lib/athlete';
import type { CheckIn } from '../../types/domain';
import { CheckForm, Sheet } from './Tools';

const label = {
	chicken: 'Chicken',
	soya: 'Soya',
	paneer: 'Paneer',
	veg: 'Tomato / veg',
	plain: 'Plain',
	dal: 'Thick dal',
};
type Plan = ReturnType<typeof calculate>;
type Card = Plan['meals'][number];
function Numbers({ values: v }: { values: Macros }) {
	return (
		<span className="nut-numbers">
			<b>{fmt(v[0])} kcal</b> <span>{fmt(v[1])} g P</span> <span>{fmt(v[2])} g C</span>{' '}
			<span>{fmt(v[3])} g F</span>
		</span>
	);
}
function Foods({ items }: { items: Item[] }) {
	return (
		<div className="nut-foods">
			{items.map((i) => (
				<div key={i.key}>
					<b>{i.name}</b>
					<small>
						{i.portion}
						{i.custom ? ' · includes ' + fmt(i.oil) + ' g oil' : ''}
					</small>
					<Numbers values={i.values} />
				</div>
			))}
		</div>
	);
}
function Totals({ v, bands }: { v: Macros; bands: Menu['bands'] }) {
	return (
		<div className="nut-bars">
			{metrics.map((name, i) => {
				const [lo, hi] = bands[i],
					unit = i ? ' g' : ' kcal';
				return (
					<div key={name}>
						<div className="line">
							<b>{name}</b>
							<span>
								<strong>{fmt(v[i])}</strong> / {fmt(lo)}–{fmt(hi)}
								{unit}
							</span>
						</div>
						<div
							className="nut-track"
							style={{
								backgroundImage:
									'linear-gradient(to right,transparent ' +
									(lo / hi) * 90 +
									'%,#ffffff32 ' +
									(lo / hi) * 90 +
									'% 90%,transparent 90%)',
							}}
						>
							<div style={{ width: Math.min(100, (v[i] / hi) * 90) + '%' }} />
						</div>
						<small>
							{v[i] < lo
								? fmt(lo - v[i]) + unit + ' to range'
								: v[i] > hi
									? fmt(v[i] - hi) + unit + ' above range'
									: '✓ Within range'}
						</small>
					</div>
				);
			})}
		</div>
	);
}
function Adjust({
	yesterday,
	menu,
	row,
	day,
	date,
	close,
	save,
}: {
	menu: Menu;
	yesterday?: Meal;
	row: Card;
	day: DietDay;
	date: Date;
	close: () => void;
	save: (day: DietDay) => Promise<boolean>;
}) {
	const slot = row.slot;
	const [source, chooseSource] = useState('');
	const [adding, toggle] = useState(false);
	const [m, set] = useState<Meal>(day.meals[slot] || {});
	const [error, report] = useState('');
	const draft = { ...day, meals: { ...day.meals, [slot]: m } };
	const plan = calculate(draft, date, menu);
	const current = plan.meals.find((r) => r.slot === slot)!;
	const main = slot === 'breakfast' || slot === 'dinner';
	const before = sum(row.original.map((i) => i.values));
	const diff = current.values.map((n, i) => n - before[i]);
	const base = m.base || 'soya';
	const extras = m.extras || [];
	const curry = current.items.find((i) => i.key === 'veg' || i.key === 'dal');

	const swapped = extras.some((e) => e.replace === 'meal');
	const locked = extras.some(
		(e) => e.replace && ['soya', 'chicken', 'paneer', 'veg', 'dal', 'rice'].includes(e.replace)
	);
	const match = Math.abs(diff[0]) <= 25 && Math.abs(diff[1]) <= 5;
	return (
		<Sheet title={'Edit ' + row.title.toLowerCase()} close={close}>
			<div className="nut-edit">
				<p>{dayKey(date)} · Changes apply to this date only</p>
				{yesterday && (
					<button
						className="link"
						onClick={() =>
							set({ ...yesterday, status: m.status, loggedSchedule: m.loggedSchedule })
						}
					>
						Use yesterday’s portions & swaps
					</button>
				)}
				<Numbers values={current.values} />
				<p>
					{match ? 'Within 25 kcal and 5 g protein of original' : 'Compared with original'} ·{' '}
					{diff[0] > 0 ? '+' : ''}
					{fmt(diff[0])} kcal · {diff[1] > 0 ? '+' : ''}
					{fmt(diff[1])} g protein
				</p>
				{main && !swapped && (
					<>
						<label>
							Protein base
							<select
								disabled={locked}
								value={base}
								onChange={(e) =>
									set(changeBase(m, e.target.value as typeof base, slot === 'dinner'))
								}
							>
								{proteins.map((b) => (
									<option key={b} value={b}>
										{label[b]}
									</option>
								))}
							</select>
						</label>
						{(slot === 'breakfast' || base !== 'chicken') && (
							<label>
								Rice setup
								<select
									disabled={locked}
									value={m.curry || 'veg'}
									onChange={(e) =>
										set({
											...m,
											curry: e.target.value as Meal['curry'],
											rice: undefined,
											curryOil: undefined,
										})
									}
								>
									{(slot === 'breakfast'
										? (['plain', 'veg', 'dal'] as const)
										: (['veg', 'dal'] as const)
									).map((k) => (
										<option value={k} key={k}>
											{label[k]}
										</option>
									))}
								</select>
							</label>
						)}
						{current.rice && (
							<>
								<div className="duo">
									{(['raw', 'cooked'] as const).map((unit) => (
										<label key={unit}>
											Rice {unit} (g)
											<input
												type="number"
												min={0}
												max={3000}
												step="any"
												value={+current.rice![unit].toFixed(1) || ''}
												onChange={(e) =>
													set({
														...m,
														rice: { unit, g: Math.max(0, Math.min(3000, Number(e.target.value))) },
													})
												}
											/>
										</label>
									))}
								</div>
								<p>{riceText(current.rice)} · Custom portions use 34 g raw ≈ 100 g cooked.</p>
								<button className="link" onClick={() => set({ ...m, rice: undefined })}>
									Use reference rice portion
								</button>
							</>
						)}
						<div className="duo">
							{base !== 'paneer' && (
								<label>
									Oil share (g)
									<input
										type="number"
										min="0"
										max="2.5"
										step="any"
										value={m.oil ?? 2.5}
										onChange={(e) => set({ ...m, oil: Math.max(0, Number(e.target.value)) })}
									/>
								</label>
							)}
							{curry && (
								<label>
									Oil within curry (g)
									<input
										type="number"
										min="0"
										step="any"
										placeholder="Unknown"
										value={m.curryOil ?? ''}
										onChange={(e) =>
											set({
												...m,
												curryOil: e.target.value ? Math.max(0, +e.target.value) : undefined,
											})
										}
									/>
								</label>
							)}
						</div>
						{curry && (
							<p>
								Enter oil already included in the curry’s fat. This counts toward the oil limit
								without adding calories twice.
							</p>
						)}
					</>
				)}
				{!swapped && (
					<details>
						<summary>Change ingredient portions</summary>
						{current.items
							.filter((i) => !i.custom && !['salt', 'creatine', 'rice', 'oil'].includes(i.key))
							.map((i) => (
								<label key={i.key}>
									{i.name} · % of reference
									<input
										type="number"
										min={0}
										max={1000}
										value={+((m.portions?.[i.key] ?? 1) * 100).toFixed(1) || ''}
										onChange={(e) =>
											set({
												...m,
												portions: {
													...m.portions,
													[i.key]: Math.max(0, Math.min(10, +e.target.value / 100)),
												},
											})
										}
									/>
								</label>
							))}
						<p>100% = standard serving. Adjust oil separately.</p>
					</details>
				)}
				{!swapped && (
					<div className="diet-choices">
						<b>Tap to skip or restore a food</b>
						{current.original
							.filter((i) => !extras.some((x) => x.replace === i.key))
							.map((i) => {
								const skipped = m.omit?.includes(i.key) ?? false;
								return (
									<button
										key={i.key}
										aria-pressed={!skipped}
										onClick={() =>
											set({
												...m,
												omit: skipped
													? m.omit?.filter((k) => k !== i.key)
													: [...(m.omit ?? []), i.key],
											})
										}
									>
										{skipped ? 'Restore' : '✓'} {i.name}
									</button>
								);
							})}
					</div>
				)}
				<Foods items={current.items} />
				{extras.map((x, i) => (
					<button
						className="link"
						key={i}
						onClick={() => set({ ...m, extras: extras.filter((_, n) => n !== i) })}
					>
						Remove {x.name}{' '}
						{x.replace &&
							'· replaces ' +
								(current.original.find((i) => i.key === x.replace)?.name ?? x.replace)}
						{x.replace ? ' & restore original' : ''}
					</button>
				))}
				<details onToggle={(e) => toggle(e.currentTarget.open)}>
					<summary>Add food or swap a serving</summary>
					<form
						onSubmit={(e) => {
							e.preventDefault();
							const f = new FormData(e.currentTarget);
							const name = String(f.get('food')).trim(),
								portion = String(f.get('portion')).trim(),
								oil = Number(f.get('oil')),
								values = metrics.map((k) => Number(f.get(k))) as Macros;
							if (!name || !portion || oil > values[3] || oil * 9 > values[0])
								return report('Check the serving, calories and oil included in fat.');
							set({
								...m,
								extras: [
									...(f.get('replace') === 'meal' ? [] : extras),
									{
										name,
										portion,
										values,
										oil,
										vitaminSource: source || undefined,
										grams: source ? Number(f.get('grams')) : undefined,
										replace: String(f.get('replace')) || undefined,
									},
								],
							});
							report('');
							chooseSource('');
							e.currentTarget.reset();
							e.currentTarget.closest('details')!.open = false;
						}}
					>
						<label>
							Action
							<select name="replace">
								<option value="">Add to this meal</option>
								<option value="meal">Replace entire meal including extras</option>
								{current.items
									.filter((i) => !i.custom && i.key !== 'oil')
									.map((i) => (
										<option value={i.key} key={i.key}>
											Replace {i.name}
										</option>
									))}
							</select>
						</label>
						<label>
							Food name
							<input name="food" placeholder="e.g. Namkeen" required maxLength={100} />
						</label>
						<label>
							Serving · for rice include raw and cooked grams
							<input name="portion" required maxLength={100} />
						</label>
						<div className="duo">
							{[...metrics, 'oil'].map((name, i) => (
								<label key={name}>
									{i === 4 ? 'Included oil' : name} ({i ? 'g' : 'kcal'})
									<input
										type="number"
										min={0}
										step="any"
										max={30000}
										key={name}
										name={name}
										defaultValue={i === 4 ? 0 : undefined}
										required
									/>
								</label>
							))}
						</div>
						<p>
							Enter totals for the serving, including any oil. Ingredient swaps retain the separate
							cooking oil line.
						</p>
						<label>
							Vitamin estimate (optional)
							<select value={source} onChange={(e) => chooseSource(e.target.value)}>
								<option value="">Unknown / packaged food</option>
								{Object.entries(references).map(([k, r]) => (
									<option key={k} value={k}>
										{r.name}
									</option>
								))}
							</select>
						</label>
						{source && (
							<label>
								Edible grams for this match
								<input type="number" name="grams" required min="0.1" max="30000" step="any" />
							</label>
						)}
						<button className="secondary">Preview food</button>
					</form>
				</details>
				<div className="nut-review">
					<b>{current.skipped ? 'Day if skipped' : 'Updated day'}</b>
					<Numbers values={plan.total} />
					<p>
						{fmt(plan.oil)} / 5 g counted oil · {fmt(plan.total[3])} / {menu.bands[3][1]} g fat
					</p>
					{curry && Number(m.curryOil) > curry.values[3] && (
						<p role="alert">
							The oil within the curry cannot exceed its listed fat. Check the portion.
						</p>
					)}
					{(m.oil ?? 0) > 2.5 && <p role="alert">A half batch can include up to 2.5 g oil.</p>}
					{plan.oil > 5 && (
						<p role="alert">Above your cooking oil goal. You can still log what you ate.</p>
					)}
					{plan.total[3] > menu.bands[3][1] && (
						<p role="alert">Above your fat range. Review the oil and peanut portions.</p>
					)}
					{error && <p role="alert">{error}</p>}
					{adding && <p>Preview the food or close the add-food section before saving.</p>}
					<button
						className="cta w-full"
						disabled={
							adding || (m.oil ?? 0) > 2.5 || (!!curry && Number(m.curryOil) > curry.values[3])
						}
						onClick={async () => {
							if (await save(draft)) close();
							else report('Could not save. Reopen the day and try again.');
						}}
					>
						Save meal
					</button>
				</div>
			</div>
		</Sheet>
	);
}
type Props = {
	uid: string;
	p: Profile;
	today: Date;
	rows: CheckIn[];
	sync?: () => void;
	close: () => void;
};

type GoalsMeta = { calories?: number; protein_g?: number; sleep_hours?: number; kg?: number };

const FOOD_CATEGORIES = ['All', 'Protein', 'Carbs', 'Fats', 'Dairy', 'Meal'] as const;
const MULTIPLIERS = [0.5, 1, 1.5, 2] as const;

async function syncExistingCheckIn(
	uid: string,
	stamp: string,
	entries: { values: Macros }[],
	sync?: () => void
) {
	const existing = await db.checkIns.get(uid + ':' + stamp);
	if (!existing) return;
	const totals = sum(entries.map((x) => x.values));
	const updated: CheckIn = {
		...existing,
		calories: totals[0] > 0 ? Math.round(totals[0]) : null,
		protein_g: totals[1] > 0 ? Math.round(totals[1]) : null,
	};
	await db.transaction('rw', db.checkIns, db.syncQueue, async () => {
		await db.checkIns.put(updated);
		await enqueueMutation('upsert', 'check_ins', updated.id, { ...updated });
	});
	sync?.();
}

function EwmaTrendChart({ rows }: { rows: CheckIn[] }) {
	const ewma = useMemo(() => computeWeightTrendEWMA(rows), [rows]);
	const recent = ewma.points.slice(-30);
	if (recent.length < 2) return null;
	const allVals = recent.flatMap((pt) => [pt.scaleKg, pt.trendKg]);
	const low = Math.min(...allVals);
	const high = Math.max(...allVals);
	const startMs = Date.parse(recent[0].day);
	const spanMs = Math.max(86400000, Date.parse(recent[recent.length - 1].day) - startMs);
	const toY = (v: number) => (high === low ? 40 : 70 - (60 * (v - low)) / (high - low));
	const pts = recent.map((pt) => ({
		x: 8 + (284 * (Date.parse(pt.day) - startMs)) / spanMs,
		sy: toY(pt.scaleKg),
		ty: toY(pt.trendKg),
		...pt,
	}));
	return (
		<figure className="space-y-1">
			<svg
				viewBox="0 0 300 80"
				className="w-full h-24"
				role="img"
				aria-label={`Trend weight chart from ${low.toFixed(1)} to ${high.toFixed(1)} kg`}
			>
				<path d="M8 10H292 M8 40H292 M8 70H292" stroke="#363541" strokeDasharray="4 4" />
				{pts.map((pt) => (
					<circle key={pt.day} cx={pt.x} cy={pt.sy} r="2.8" fill="#a1a1b5" opacity="0.7">
						<title>
							{pt.day} · Scale {pt.scaleKg} kg · Trend {pt.trendKg} kg
						</title>
					</circle>
				))}
				<polyline
					points={pts.map((pt) => `${pt.x.toFixed(1)},${pt.ty.toFixed(1)}`).join(' ')}
					fill="none"
					stroke="var(--accent)"
					strokeWidth="2.5"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
			<figcaption className="line text-[11px] text-zinc-400 tabular-nums">
				<span>{pts[0].day}</span>
				<span className="inline-flex items-center gap-3">
					<span className="inline-flex items-center gap-1">
						<i className="w-2 h-2 rounded-full bg-zinc-400 inline-block" /> Scale
					</span>
					<span className="inline-flex items-center gap-1">
						<i className="w-3 h-0.5 bg-[var(--accent)] inline-block rounded" /> EWMA Trend
					</span>
				</span>
				<span>{pts[pts.length - 1].day}</span>
			</figcaption>
		</figure>
	);
}

function QuickLog({
	uid,
	p,
	today,
	rows,
	sync,
}: Pick<Props, 'uid' | 'p' | 'today' | 'sync'> & { rows?: CheckIn[] }) {
	const todayStr = dayKey(today);
	const [stamp, select] = useState(todayStr);
	const [error, say] = useState('');
	const [query, setQuery] = useState('');
	const [category, setCategory] = useState<(typeof FOOD_CATEGORIES)[number]>('All');
	const [mult, setMult] = useState<number>(1);
	const [saveCustom, setSaveCustom] = useState(false);

	const goalsKey = 'goals:' + uid;
	const goals = useLiveQuery(
		async () => JSON.parse((await db.appMeta.get(goalsKey))?.value ?? '{}') as GoalsMeta,
		[goalsKey],
		{} as GoalsMeta
	);

	const entries = p.quickMeals?.[stamp] ?? [];
	const dayCheckIn = rows?.find((r) => r.day === stamp) ?? null;
	const last = Object.keys(p.quickMeals ?? {})
		.sort()
		.reverse()
		.find((k) => k < stamp && p.quickMeals?.[k]?.length);

	const customFoods: FoodItem[] = useMemo(
		() =>
			(p.nutritionCoach?.customFoods ?? []).map((f) => ({
				...f,
				category: 'Meal' as const,
			})),
		[p.nutritionCoach?.customFoods]
	);

	const results = useMemo(() => {
		const found = searchFoods(query, customFoods);
		if (category === 'All') return found;
		return found.filter((f) => f.category === category);
	}, [query, customFoods, category]);

	const totals = useMemo(() => sum(entries.map((x) => x.values)), [entries]);
	const unifiedDay = getDailyLoggedNutrition(stamp, p, dayCheckIn);
	const targetKcal = goals.calories ?? 2500;
	const targetProt = goals.protein_g ?? 150;
	const targetFat = Math.max(45, Math.round((targetKcal * 0.25) / 9));
	const targetCarbs = Math.max(50, Math.round((targetKcal - targetProt * 4 - targetFat * 9) / 4));

	async function save(next: typeof entries) {
		try {
			await updateProfile(uid, (v) => {
				if (JSON.stringify(v.quickMeals?.[stamp] ?? []) !== JSON.stringify(entries)) throw Error();
				return { ...v, quickMeals: { ...v.quickMeals, [stamp]: next } };
			});
			await syncExistingCheckIn(uid, stamp, next, sync);
			say('');
			return true;
		} catch {
			say('Log changed or storage unavailable. Review the entries and retry.');
			return false;
		}
	}

	async function addFoodItem(food: FoodItem) {
		const values: Macros = [
			Math.round(food.kcal * mult),
			+(food.protein * mult).toFixed(1),
			+(food.carbs * mult).toFixed(1),
			+(food.fat * mult).toFixed(1),
		];
		const labelText = mult === 1 ? `${food.name} (${food.serving})` : `${mult}× ${food.name}`;
		await save([...entries, { id: crypto.randomUUID(), name: labelText.slice(0, 100), values }]);
	}

	async function deleteCustomFood(id: string) {
		await updateProfile(uid, (v) => ({
			...v,
			nutritionCoach: {
				phase: v.nutritionCoach?.phase ?? 'lean_bulk',
				...v.nutritionCoach,
				customFoods: (v.nutritionCoach?.customFoods ?? []).filter((f) => f.id !== id),
			},
		}));
	}

	async function copyYesterday() {
		if (!last) return;
		const src = p.quickMeals?.[last] ?? [];
		if (!src.length) return;
		const cloned = src.map((x) => ({ ...x, id: crypto.randomUUID() }));
		await save([...entries, ...cloned]);
	}

	const dateObj = new Date(stamp + 'T12:00:00');
	const macroTargets = [
		{ name: 'Calories', val: unifiedDay.kcal, goal: targetKcal, unit: 'kcal' },
		{ name: 'Protein', val: unifiedDay.protein, goal: targetProt, unit: 'g' },
		{ name: 'Carbs', val: unifiedDay.carbs || totals[2], goal: targetCarbs, unit: 'g' },
		{ name: 'Fat', val: unifiedDay.fat || totals[3], goal: targetFat, unit: 'g' },
	];

	return (
		<div className="space-y-4">
			{/* Daily Log & Macro Progress */}
			<section className="surface space-y-3">
				<div className="line">
					<h2>Daily Food Log</h2>
					<div className="nut-date">
						<button
							type="button"
							aria-label="Previous day"
							onClick={() => select(dayKey(dateObj, -1))}
						>
							<ChevronLeft />
						</button>
						<input
							type="date"
							aria-label="Quick log date"
							max={todayStr}
							value={stamp}
							onChange={(e) => {
								if (e.target.value && e.target.value <= todayStr) select(e.target.value);
							}}
						/>
						<button
							type="button"
							disabled={stamp >= todayStr}
							aria-label="Next day"
							onClick={() => {
								const next = dayKey(dateObj, 1);
								if (next <= todayStr) select(next);
							}}
						>
							<ChevronRight />
						</button>
					</div>
				</div>

				<div className="grid grid-cols-2 gap-2.5">
					{macroTargets.map((m) => {
						const rawPct = Math.round((m.val / Math.max(1, m.goal)) * 100);
						const barPct = Math.min(100, rawPct);
						return (
							<div
								key={m.name}
								className="rounded-xl bg-zinc-950 border border-zinc-800 p-2.5 space-y-1.5"
							>
								<div className="flex items-center justify-between text-xs tabular-nums">
									<span className="text-zinc-400">{m.name}</span>
									<b className="text-zinc-100">
										{Math.round(m.val)} / {Math.round(m.goal)} {m.unit}
									</b>
								</div>
								<div className="zone-bar">
									<span
										style={{
											width: `${barPct}%`,
											background:
												m.name === 'Protein' && rawPct >= 90
													? 'var(--ok)'
													: rawPct > 108
														? 'var(--warn)'
														: 'var(--accent)',
										}}
									/>
								</div>
							</div>
						);
					})}
				</div>

				<div className="flex items-center justify-between gap-2">
					<span className="text-xs text-zinc-400">
						{entries.length} logged item{entries.length === 1 ? '' : 's'}
						{dayCheckIn ? ' · auto-syncs to check-in' : ''}
					</span>
					{last && (
						<button
							type="button"
							onClick={() => void copyYesterday()}
							className="h-8 px-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-semibold text-emerald-300 inline-flex items-center gap-1.5 transition"
						>
							<Copy className="w-3.5 h-3.5" />
							Copy {last}
						</button>
					)}
				</div>

				{entries.length > 0 && (
					<div className="space-y-1.5">
						{entries.map((x) => (
							<div
								className="rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 flex items-center justify-between gap-2"
								key={x.id}
							>
								<div className="min-w-0">
									<b className="text-xs text-zinc-100 block truncate">{x.name}</b>
									<Numbers values={x.values} />
								</div>
								<div className="flex items-center gap-1 shrink-0">
									<button
										type="button"
										className="p-1.5 rounded-lg text-zinc-400 hover:text-emerald-300 hover:bg-emerald-500/10"
										aria-label={'Duplicate ' + x.name}
										onClick={() => void save([...entries, { ...x, id: crypto.randomUUID() }])}
									>
										<Copy className="w-4 h-4" />
									</button>
									<button
										type="button"
										className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10"
										aria-label={'Remove ' + x.name}
										onClick={() => void save(entries.filter((v) => v.id !== x.id))}
									>
										<Trash2 className="w-4 h-4" />
									</button>
								</div>
							</div>
						))}
					</div>
				)}
				{error && <p role="alert">{error}</p>}
			</section>

			{/* Searchable Food Library */}
			<section className="surface space-y-3">
				<div className="flex items-center justify-between gap-2">
					<h2>Quick Add Foods</h2>
					<div className="flex items-center gap-1">
						{MULTIPLIERS.map((m) => (
							<button
								key={m}
								type="button"
								aria-pressed={mult === m}
								onClick={() => setMult(m)}
								className={`h-7 px-2 rounded-md text-[11px] font-bold border transition ${
									mult === m
										? 'bg-emerald-500 border-emerald-400 text-zinc-950'
										: 'bg-zinc-950 border-zinc-800 text-zinc-400'
								}`}
							>
								{m}×
							</button>
						))}
					</div>
				</div>

				{customFoods.length > 0 && (
					<div className="space-y-1.5">
						<div className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">
							My Foods ({customFoods.length})
						</div>
						<div className="space-y-1">
							{customFoods.map((cf) => (
								<div
									key={cf.id}
									className="rounded-xl bg-zinc-950/90 border border-emerald-500/25 px-3 py-1.5 flex items-center justify-between gap-2"
								>
									<div className="min-w-0">
										<b className="text-xs text-zinc-100 block truncate">{cf.name}</b>
										<span className="text-[10px] text-zinc-400 tabular-nums">
											{cf.kcal} kcal · {cf.protein}P / {cf.carbs}C / {cf.fat}F
										</span>
									</div>
									<div className="flex items-center gap-1 shrink-0">
										<button
											type="button"
											onClick={() => void addFoodItem(cf)}
											className="h-7 px-2 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold"
										>
											Add
										</button>
										<button
											type="button"
											aria-label={'Delete saved food ' + cf.name}
											onClick={() => void deleteCustomFood(cf.id)}
											className="p-1 rounded-md text-zinc-400 hover:text-red-400 hover:bg-red-500/10"
										>
											<Trash2 className="w-3.5 h-3.5" />
										</button>
									</div>
								</div>
							))}
						</div>
					</div>
				)}

				<div className="relative">
					<Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
					<input
						type="text"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder="Search chicken, paneer, eggs, oats, rice..."
						className="w-full h-11 pl-9 pr-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-50 focus:outline-none focus:border-emerald-500"
					/>
				</div>

				<div className="flex gap-1.5 overflow-x-auto pb-1">
					{FOOD_CATEGORIES.map((cat) => (
						<button
							key={cat}
							type="button"
							aria-pressed={category === cat}
							onClick={() => setCategory(cat)}
							className={`h-7 px-2.5 rounded-full text-[11px] font-semibold whitespace-nowrap border transition ${
								category === cat
									? 'bg-emerald-500 text-zinc-950 border-emerald-400'
									: 'bg-zinc-950 text-zinc-300 border-zinc-800'
							}`}
						>
							{cat}
						</button>
					))}
				</div>

				<div className="max-h-64 overflow-y-auto space-y-1.5">
					{results.slice(0, 24).map((food) => (
						<div
							key={food.id}
							className="rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 flex items-center justify-between gap-2"
						>
							<div className="min-w-0">
								<b className="text-xs text-zinc-100 block truncate">
									{food.name} <span className="font-normal text-zinc-500">· {food.serving}</span>
								</b>
								<span className="text-[11px] text-zinc-400 tabular-nums">
									{Math.round(food.kcal * mult)} kcal · +(
									{+(food.protein * mult).toFixed(1)}P / {+(food.carbs * mult).toFixed(1)}C /{' '}
									{+(food.fat * mult).toFixed(1)}F)
								</span>
							</div>
							<button
								type="button"
								onClick={() => void addFoodItem(food)}
								className="h-8 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold inline-flex items-center gap-1 shrink-0"
							>
								<Plus className="w-3.5 h-3.5" />
								Add
							</button>
						</div>
					))}
					{results.length === 0 && (
						<p className="text-xs text-zinc-500 text-center py-3">
							No matching foods. Add a custom entry below.
						</p>
					)}
				</div>
			</section>

			{/* Custom Entry Form */}
			<section className="surface nut-edit">
				<h2>Log Custom Meal</h2>
				<form
					key={stamp}
					onSubmit={async (e) => {
						e.preventDefault();
						const form = e.currentTarget,
							f = new FormData(form);
						const name = String(f.get('name')).trim(),
							values = metrics.map((k) => Number(f.get(k))) as Macros;
						if (!name) return say('Enter a meal name.');
						if (await save([...entries, { id: crypto.randomUUID(), name, values }])) {
							if (saveCustom) {
								await updateProfile(uid, (v) => ({
									...v,
									nutritionCoach: {
										phase: v.nutritionCoach?.phase ?? 'lean_bulk',
										...v.nutritionCoach,
										customFoods: [
											...(v.nutritionCoach?.customFoods ?? []),
											{
												id: crypto.randomUUID(),
												name,
												serving: '1 serving',
												kcal: values[0],
												protein: values[1],
												carbs: values[2],
												fat: values[3],
											},
										],
									},
								}));
								setSaveCustom(false);
							}
							form.reset();
						}
					}}
				>
					<label>
						Meal and serving
						<input name="name" placeholder="e.g. Oats · one bowl" maxLength={100} required />
					</label>
					<div className="duo">
						{metrics.map((k, i) => (
							<label key={k}>
								{k} ({i ? 'g' : 'kcal'})
								<input
									name={k}
									required
									type="number"
									step="any"
									min={0}
									max={30000}
									inputMode="decimal"
								/>
							</label>
						))}
					</div>
					<label className="checkline">
						<input
							type="checkbox"
							checked={saveCustom}
							onChange={(e) => setSaveCustom(e.target.checked)}
						/>
						Save to My Foods for 1-tap logging
					</label>
					<button className="cta w-full">Log meal</button>
				</form>
			</section>
		</div>
	);
}

function AdaptiveNutritionCoach(
	props: Props & {
		initialPendingMenu?: Menu;
		onClearPendingMenu?: () => void;
	}
) {
	const { p, uid, today, rows, sync, close, initialPendingMenu, onClearPendingMenu } = props;
	const goalsKey = 'goals:' + uid;
	const goals = useLiveQuery(
		async () => JSON.parse((await db.appMeta.get(goalsKey))?.value ?? '{}') as GoalsMeta,
		[goalsKey],
		{} as GoalsMeta
	);
	const [statusMsg, setStatusMsg] = useState('');
	const [pending, preview] = useState<Menu | undefined>(initialPendingMenu);
	const [message, say] = useState('');
	const [showCheck, setShowCheck] = useState(false);

	useEffect(() => {
		if (initialPendingMenu) preview(initialPendingMenu);
	}, [initialPendingMenu]);

	const phase: NutritionPhase = p.nutritionCoach?.phase ?? 'lean_bulk';
	const ewma = useMemo(() => computeWeightTrendEWMA(rows), [rows]);
	const checkIn = useMemo(
		() => computeNutritionCheckIn(rows, p, goals, today),
		[rows, p, goals, today]
	);

	async function setPhase(nextPhase: NutritionPhase) {
		await updateProfile(uid, (v) => ({
			...v,
			nutritionCoach: {
				...v.nutritionCoach,
				phase: nextPhase,
				targetRatePct: PHASE_PRESETS[nextPhase].targetRatePct,
			},
		}));
	}

	async function applyWeeklyTargets() {
		if (!checkIn.recommendedKcal || !checkIn.recommendedMacros) return;
		const nextGoals: GoalsMeta = {
			...goals,
			calories: checkIn.recommendedKcal,
			protein_g: checkIn.recommendedMacros.protein,
		};
		await db.appMeta.put({ key: goalsKey, value: JSON.stringify(nextGoals) });
		await updateProfile(uid, (v) => ({
			...v,
			nutritionCoach: {
				phase: v.nutritionCoach?.phase ?? 'lean_bulk',
				...v.nutritionCoach,
				lastCheckInDay: dayKey(today),
			},
		}));
		setStatusMsg(
			`Applied ${checkIn.recommendedKcal} kcal & ${checkIn.recommendedMacros.protein} g protein.`
		);
	}

	return (
		<section className="nutrition private space-y-4">
			<div className="line">
				<button className="link" aria-label="Back to training" onClick={close}>
					<ArrowLeft size={17} /> Training
				</button>
				<div className="flex items-center gap-1.5">
					<button
						type="button"
						onClick={() => setShowCheck(true)}
						className="h-8 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-semibold text-zinc-100 inline-flex items-center gap-1 transition"
					>
						<Scale className="w-3.5 h-3.5 text-emerald-400" />
						Log Weight
					</button>
					<span
						className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
							checkIn.isFormulaBaseline
								? 'bg-amber-500/15 border-amber-500/30 text-amber-200'
								: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
						}`}
					>
						{checkIn.isFormulaBaseline ? 'Formula Baseline' : 'Adaptive Weekly Check-In'}
					</span>
				</div>
			</div>

			{/* Phase Selector & Adaptive TDEE Card */}
			<section className="surface panorama space-y-3">
				<div className="flex items-center justify-between gap-2">
					<div>
						<h1>Nutrition Coach</h1>
						<p className="text-xs text-zinc-400">{PHASE_PRESETS[phase].description}</p>
					</div>
					<span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-950 border border-zinc-800 text-zinc-300 shrink-0">
						{checkIn.confidence} conf.
					</span>
				</div>

				<div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
					{(Object.keys(PHASE_PRESETS) as NutritionPhase[]).map((ph) => (
						<button
							key={ph}
							type="button"
							aria-pressed={phase === ph}
							onClick={() => void setPhase(ph)}
							className={`h-9 px-2 rounded-xl text-xs font-bold border transition ${
								phase === ph
									? 'bg-emerald-500 border-emerald-400 text-zinc-950'
									: 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:bg-zinc-800'
							}`}
						>
							{PHASE_PRESETS[ph].label}
						</button>
					))}
				</div>

				<div className="kpi-grid">
					<div className="kpi-card">
						<small>Est. TDEE</small>
						<b>{checkIn.estimatedTdee ? `${checkIn.estimatedTdee}` : '—'}</b>
						<span>kcal / day</span>
					</div>
					<div className="kpi-card">
						<small>Trend Weight</small>
						<b>{ewma.latestTrendKg ? `${ewma.latestTrendKg} kg` : '—'}</b>
						<span>
							{ewma.weeklyRatePct !== null
								? `${ewma.weeklyRatePct >= 0 ? '+' : ''}${ewma.weeklyRatePct}% / wk`
								: 'Need 2+ weigh-ins'}
						</span>
					</div>
					<div className="kpi-card">
						<small>Protein Hit</small>
						<b>
							{checkIn.proteinCompliancePct !== null ? `${checkIn.proteinCompliancePct}%` : '—'}
						</b>
						<span>last 7 days</span>
					</div>
					<div className="kpi-card">
						<small>Status</small>
						<b>{checkIn.status}</b>
						<span>
							goal {checkIn.targetRatePct >= 0 ? '+' : ''}
							{checkIn.targetRatePct}%/wk
						</span>
					</div>
				</div>

				<div className="rounded-xl bg-zinc-950 border border-zinc-800 p-3 space-y-2">
					<div className="flex items-start gap-2 text-xs text-zinc-200">
						<Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
						<p>{checkIn.rationale}</p>
					</div>
					{checkIn.recommendedMacros && checkIn.recommendedKcal && (
						<div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
							<div className="text-xs tabular-nums text-zinc-300">
								<b className="text-emerald-300">{checkIn.recommendedKcal} kcal</b> ·{' '}
								{checkIn.recommendedMacros.protein}g P · {checkIn.recommendedMacros.carbs}g C ·{' '}
								{checkIn.recommendedMacros.fat}g F
							</div>
							<button
								type="button"
								onClick={() => void applyWeeklyTargets()}
								className="h-8 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-bold active:scale-95 transition"
							>
								{checkIn.isFormulaBaseline ? 'Apply Baseline Targets' : 'Apply Weekly Targets'}
							</button>
						</div>
					)}
					{statusMsg && (
						<p className="text-xs text-emerald-300 font-medium" role="status">
							{statusMsg}
						</p>
					)}
				</div>

				<EwmaTrendChart rows={rows} />
			</section>

			{/* Daily Food Log, Searchable Food Library & Custom Entry */}
			<QuickLog uid={uid} p={p} today={today} rows={rows} sync={sync} />

			{/* Optional My meals Import tucked cleanly in details (auto-opens on #menu= deep link) */}
			{!p.menu && (
				<details className="surface" open={Boolean(pending)}>
					<summary>Import structured menu (.json)</summary>
					<div className="space-y-2 pt-2">
						<p className="text-xs text-zinc-400">
							Optional: import an IronLog 5-meal structured menu. Everything stays on this device.
						</p>
						<input
							type="file"
							accept=".json,application/json"
							onChange={async (e) => {
								const f = e.target.files?.[0];
								e.target.value = '';
								if (f)
									try {
										preview(parseMenu(await f.text()));
										say('');
									} catch {
										preview(undefined);
										say('Choose a valid IronLog menu file.');
									}
							}}
						/>
						{pending && (
							<div className="space-y-2 pt-2">
								<b className="text-xs">
									Five meals · {fmt(pending.target[0])} kcal · {pending.target[1]} g protein
								</b>
								<Numbers values={calculate(defaultDay(props.today), props.today, pending).total} />
								<button
									className="cta"
									onClick={async () => {
										try {
											await updateProfile(uid, (v) => {
												if (v.menu) throw Error();
												return { ...v, menu: pending };
											});
											onClearPendingMenu?.();
										} catch {
											say('Menu changed or storage unavailable. Please reopen Meals.');
										}
									}}
								>
									Save menu on this device
								</button>
							</div>
						)}
						{message && <p role="status">{message}</p>}
					</div>
				</details>
			)}
			{showCheck && (
				<CheckForm
					rows={rows}
					userId={uid}
					p={p}
					close={() => setShowCheck(false)}
					sync={() => sync?.()}
				/>
			)}
		</section>
	);
}

export default function Nutrition(props: Props) {
	const { p } = props;
	const [mode, setMode] = useState<'coach' | 'menu'>('menu');
	const sync = useDietSync(props.uid, p);
	const status = sync.message && (
		<div className="line private">
			<small role="status">{sync.message}</small>
			{sync.conflict ? (
				<>
					<button className="link" onClick={() => void sync.resolve(true)}>
						Keep this device
					</button>
					<button className="link" onClick={() => void sync.resolve(false)}>
						Use cloud day
					</button>
				</>
			) : (
				<button className="link" onClick={sync.refresh}>
					Refresh meals
				</button>
			)}
		</div>
	);
	const [pendingMenu, setPendingMenu] = useState<Menu>();
	useEffect(() => {
		const get = () => {
			if (!location.hash.startsWith('#menu=')) return;
			const packed = location.hash.slice(6);
			history.replaceState(history.state, '', location.pathname + location.search);
			if (!p.menu)
				void unpackMenu(packed)
					.then(setPendingMenu)
					.catch(() => {});
		};
		get();
		window.addEventListener('hashchange', get);
		return () => window.removeEventListener('hashchange', get);
	}, [p.menu]);

	if (p.menu) {
		return (
			<div className="space-y-3">
				{status}
				<div className="switcher">
					<button type="button" aria-pressed={mode === 'coach'} onClick={() => setMode('coach')}>
						Adaptive Coach
					</button>
					<button type="button" aria-pressed={mode === 'menu'} onClick={() => setMode('menu')}>
						My meals
					</button>
				</div>
				{mode === 'menu' ? (
					<Daily {...props} menu={p.menu} />
				) : (
					<AdaptiveNutritionCoach
						{...props}
						initialPendingMenu={pendingMenu}
						onClearPendingMenu={() => setPendingMenu(undefined)}
					/>
				)}
			</div>
		);
	}

	return (
		<>
			{status}
			<AdaptiveNutritionCoach
				{...props}
				initialPendingMenu={pendingMenu}
				onClearPendingMenu={() => setPendingMenu(undefined)}
			/>
		</>
	);
}
function Daily({ uid, p, today, rows, close, menu: activeMenu }: Props & { menu: Menu }) {
	const [unfinished, filterMeals] = useState(false);
	const [version, pin] = useState('');
	const [chosen, select] = useState(''),
		[edit, open] = useState<Slot>(),
		[logged, view] = useState(false),
		[error, report] = useState(''),
		[saving, busy] = useState(false);
	const stamp = chosen || dayKey(today),
		date = new Date(stamp + 'T12:00');
	const menu = p.dietMenus?.[stamp] ?? activeMenu;
	const { target, bands, reference } = menu;
	const prior = p.diet?.[stamp];
	const day = prior || defaultDay(date, p.diet);
	const revision = JSON.stringify([stamp, day, menu]);
	const plan = calculate(day, date, menu);
	const workout = plan.type === 'workout';
	const trend = weightTrend(rows, today);
	const row = plan.meals.find((m) => m.slot === edit);
	const dinner = day.meals.dinner;
	const next = dayKey(date, 1);
	const batch = defaultDay(new Date(next + 'T12:00'), {
		[stamp]: {
			meals: { dinner: { ...dinner, status: dinner?.status === 'skipped' ? 'skipped' : 'eaten' } },
		},
	}).meals.breakfast?.base;
	const suggestion = rebalance(day, date, menu);
	const needsReview =
		Math.abs(plan.total[0] - target[0]) > 25 ||
		plan.total[1] < bands[1][0] ||
		plan.total[1] > bands[1][1] ||
		plan.total[3] > bands[3][1];
	const existing = p.diet?.[next]?.meals.breakfast;
	async function save(d: DietDay) {
		if (saving || (edit && version !== revision)) return false;

		busy(true);
		report('');
		try {
			await updateProfile(uid, (v) => {
				if (
					JSON.stringify(v.diet?.[stamp]) !== JSON.stringify(prior) ||
					JSON.stringify([
						stamp,
						v.diet?.[stamp] ?? defaultDay(date, v.diet),
						v.dietMenus?.[stamp] ?? v.menu,
					]) !== revision
				)
					throw Error();
				return {
					...v,
					diet: { ...v.diet, [stamp]: d },
					...(menu.cloud
						? {
								dietMenus: { ...v.dietMenus, [stamp]: menu },
								dietSync: {
									...v.dietSync,
									[stamp]: { ...v.dietSync?.[stamp], pending: crypto.randomUUID() },
								},
							}
						: {}),
				};
			});
			return true;
		} catch {
			report('Day changed or storage unavailable. Review and retry.');
			return false;
		} finally {
			busy(false);
		}
	}
	const unknown = plan.meals.some(
		(m) =>
			!m.skipped &&
			m.items.some((i) => i.key === 'veg' || i.key === 'dal') &&
			day.meals[m.slot]?.curryOil === undefined
	);
	return (
		<div className="nutrition private">
			{p.quickMeals && (
				<details>
					<summary>Separate quick log</summary>
					<QuickLog uid={uid} p={p} today={today} />
				</details>
			)}
			<div className="line">
				<button className="link" aria-label="Back to training" onClick={close}>
					<ArrowLeft size={17} /> Training
				</button>
				<button className="link" onClick={() => select('')}>
					Today
				</button>
			</div>
			<div className="line">
				<h1>Lean bulk</h1>
				<div className="nut-date">
					<button aria-label="Previous day" onClick={() => select(dayKey(date, -1))}>
						<ChevronLeft />
					</button>
					<input
						type="date"
						min="1900-01-01"
						max="2200-12-31"
						aria-label="Meal date"
						value={stamp}
						onChange={(e) => select(e.target.value)}
					/>
					<button aria-label="Next day" onClick={() => select(next)}>
						<ChevronRight />
					</button>
				</div>
			</div>
			<div className="line">
				<span>
					{date.toLocaleDateString('en', { weekday: 'long' })} · Schedule {workout ? 'A' : 'B'}
				</span>
				<select
					aria-label="Meal schedule"
					disabled={saving}
					value={day.schedule || ''}
					onChange={(e) =>
						void save(reschedule(day, date, (e.target.value || undefined) as DietDay['schedule']))
					}
				>
					<option value="">Auto · {dayType(date)}</option>
					<option value="workout">Workout day</option>
					<option value="rest">Rest day</option>
				</select>
			</div>
			{error && <p role="alert">{error}</p>}
			<div className="nut-layout">
				<div className="nut-overview">
					<section className="surface panorama">
						<div className="switcher">
							<button aria-pressed={!logged} onClick={() => view(false)}>
								Day plan
							</button>
							<button aria-pressed={logged} onClick={() => view(true)}>
								Eaten · {plan.logged}/5
							</button>
						</div>
						<div className="nut-energy">
							<Flame />
							<strong>{fmt((logged ? plan.actual : plan.total)[0])}</strong> kcal
						</div>
						<p>
							{logged
								? 'Only meals marked eaten.'
								: 'Includes planned and eaten meals. Skipped meals excluded.'}{' '}
							Goal ≈{fmt(target[0])} kcal · {target[1]} g protein
						</p>
						<Totals bands={bands} v={logged ? plan.actual : plan.total} />
						<div className="meal-jumps" aria-label="Jump to meal">
							{plan.meals.map((m, i) => (
								<button
									key={m.slot}
									className={m.status}
									onClick={() => {
										filterMeals(false);
										requestAnimationFrame(() =>
											document.getElementById('meal-' + m.slot)?.scrollIntoView({ block: 'start' })
										);
									}}
									aria-label={'Meal ' + (i + 1) + ' ' + m.title + ' ' + m.status}
								>
									{m.status === 'eaten' ? '✓ ' : ''}
									{i + 1}
									<small>{fmt(m.counted[0])}</small>
								</button>
							))}
						</div>
						<small>Jump to meal · kcal per meal</small>
						<small>
							Item estimates from the menu. Calories are summed separately from rounded macros. The
							shaded bands mark your ranges.
						</small>
					</section>
					<section className="surface">
						<h2>Daily prep</h2>
						<b>White rice · {riceText(plan.rice)}</b>
						<Numbers
							values={sum(
								plan.meals.filter((m) => !m.skipped).flatMap((m) => (m.rice ? [m.rice.values] : []))
							)}
						/>
						<b>Counted oil · {fmt(plan.oil)} / 5 g</b>
						<p>
							{fmt(plan.oil * 9)} kcal · 0 g protein · already included
							{unknown ? ' · curry oil unknown. Enter its share to check the cap.' : ''}
						</p>
						<p>
							{batch === 'paneer'
								? 'No standard leftover batch. Plan fresh paneer or another protein for tomorrow.'
								: (batch === 'chicken' ? 'Chicken' : 'Soya') +
									' · ' +
									menu.foods[batch || 'paneer'][1] +
									' per portion. Batch oil ' +
									fmt(2 * (dinner?.oil ?? 2.5)) +
									' g (' +
									fmt(18 * (dinner?.oil ?? 2.5)) +
									' kcal, 0 g protein). Reserve half for breakfast.'}
						</p>
						{existing ? (
							<p>
								Tomorrow’s saved breakfast stays unchanged.{' '}
								{existing.base !== batch ? 'Check your protein choice.' : ''}
							</p>
						) : (
							<p>Mark dinner eaten to set the next unsaved morning’s protein.</p>
						)}
						<details>
							<summary>Rice & meal adjustments</summary>
							<p>
								Reference rice · 34 g raw ≈ 100 g cooked · 120 kcal · 2.5 g protein · 27 g carbs ·
								0.2 g fat.
							</p>
							<p>{menu.notes[0]}</p>
							{suggestion && needsReview ? (
								<>
									<p>Optional change to pending {suggestion.slot} · preview before applying.</p>
									<Foods
										items={suggestion.plan.meals.find((r) => r.slot === suggestion.slot)!.items}
									/>
									<b>Day after change</b>
									<Numbers values={suggestion.plan.total} />
									<button
										className="secondary"
										disabled={saving}
										onClick={() => void save(suggestion.day)}
									>
										Apply adjustment
									</button>
								</>
							) : (
								<p>
									{!needsReview
										? 'Within 25 kcal of your energy goal.'
										: 'No simple match within the pending rice and protein portions. Edit a meal manually.'}
								</p>
							)}
						</details>
					</section>
					<section className="surface">
						<h2>Weight trend</h2>
						<p>{menu.notes[1]}</p>
						{!menu.cloud && (
							<p>
								Reference · {reference.kg} kg at {fmt(reference.maintenance)} kcal. Weekly goal +
								{reference.minGain}–{reference.maxGain} kg.
							</p>
						)}
						<b>
							{trend.current === null
								? 'No recent check-ins'
								: trend.current.toFixed(2) + ' kg · last 7 days'}{' '}
							{trend.change !== null &&
								' · ' +
									(trend.change >= 0 ? '+' : '') +
									trend.change.toFixed(2) +
									' kg vs previous week'}
						</b>
						<p>Uses available check-ins. Meal logs stay separate from manual check-ins.</p>
						{workout && menu.notes.length > 2 && (
							<details>
								<summary>My training & hydration notes</summary>
								{menu.notes.slice(2).map((t) => (
									<p key={t}>{t}</p>
								))}
							</details>
						)}
					</section>
				</div>
				<div className="nut-meals">
					<div className="line">
						<h2>
							<Utensils size={19} /> Meals
						</h2>
						<button
							className="link"
							aria-pressed={unfinished}
							onClick={() => filterMeals(!unfinished)}
						>
							{unfinished ? 'Show all meals' : 'Incomplete · ' + (5 - plan.logged)}
						</button>
					</div>
					<small>P · Protein　 C · Carbs　 F · Fat</small>
					{menu.cloud?.swaps.length ? (
						<details className="surface">
							<summary>Optional food swaps · choose one</summary>
							<p>For planned meals only. Use Edit to change a logged meal.</p>
							<p>{menu.notes[0]}</p>
							<div className="diet-choices">
								{menu.cloud.swaps.map((x) => {
									const selected = day.meals[x.slot]?.extras?.some((e) => e.name === x.title);
									return (
										<button
											key={x.title}
											disabled={
												saving ||
												day.meals[x.slot]?.status === 'skipped' ||
												menu.cloud!.swaps.some(
													(o) =>
														day.meals[o.slot]?.status === 'eaten' &&
														day.meals[o.slot]?.extras?.some((e) => e.name === o.title)
												) ||
												day.meals[x.slot]?.status === 'eaten'
											}
											aria-pressed={!!selected}
											onClick={() => {
												const meals = { ...day.meals };
												for (const opt of menu.cloud!.swaps) {
													const m = meals[opt.slot] ?? {};
													const extras = (m.extras ?? []).filter((e) => e.name !== opt.title);
													if (opt === x && !selected) {
														const key = { snack: 'chana', oats: 'oats', dinner: 'rice' }[x.slot];
														const grams = Number(x.title.match(/([0-9.]+)\s*g/i)?.[1]) || undefined;
														extras.push({
															name: x.title,
															portion: '1 addition',
															values: x.values,
															oil: 0,
															vitaminSource: key,
															grams: grams && key === 'rice' ? (grams * 100) / 34 : grams,
														});
													}
													meals[opt.slot] = { ...m, extras };
												}
												void save({ ...day, meals });
											}}
										>
											{selected ? 'Remove · ' : ''}
											{x.title} · {fmt(x.values[0])} kcal
										</button>
									);
								})}
							</div>
						</details>
					) : null}
					{unfinished && plan.logged === 5 && <p>All five meals marked eaten.</p>}

					{plan.meals.map((m, i) =>
						unfinished && m.status === 'eaten' ? null : (
							<div key={stamp + m.slot}>
								<section id={'meal-' + m.slot} className={'surface nut-card ' + m.status}>
									<div className="line">
										<small>
											Meal {i + 1} · {m.time}
										</small>
										<span>{m.status}</span>
									</div>
									<h2>{m.title}</h2>
									<Numbers values={m.counted} />
									<details open={!m.skipped}>
										<summary>{m.items.length} items · serving breakdown</summary>
										{m.skipped && <p>Skipped · original servings shown below.</p>}
										<Foods items={m.items} />
										{m.slot === 'oats' && <p>Keep fruit separate. Mix the oats with curd.</p>}
										{workout && m.slot === 'snack' && (
											<p>Chew thoroughly. Keep the next meal light.</p>
										)}
									</details>
									<div className="nut-actions">
										<button
											disabled={saving}
											onClick={() => {
												select(stamp);
												pin(revision);
												open(m.slot);
											}}
										>
											Edit
										</button>
										{(['skipped', 'eaten'] as const).map((s) => (
											<button
												key={s}
												disabled={saving || (s === 'eaten' && stamp > dayKey(today))}
												aria-pressed={m.status === s}
												onClick={() =>
													void save({
														...day,
														meals: {
															...day.meals,
															[m.slot]: {
																...day.meals[m.slot],
																status: m.status === s ? 'planned' : s,
																loggedSchedule:
																	s === 'eaten' && m.status !== s ? plan.type : undefined,
															},
														},
													})
												}
											>
												{s === 'eaten' && <Check size={15} />}
												{m.status === s ? 'Undo' : s === 'eaten' ? 'Eaten' : 'Skip'}
											</button>
										))}
									</div>
								</section>
								{workout && i === 2 && (
									<div className="nut-gym">
										<Clock3 size={19} />
										<div>
											<b>Gym · 4:00–5:30 or 4:30–6:00 PM</b>
											<p>Hypertrophy · shake about 45 minutes before training.</p>
										</div>
									</div>
								)}
							</div>
						)
					)}
					<VitaminReport key={stamp} date={date} p={p} menu={activeMenu} logged={logged} />
				</div>
			</div>
			{row && (
				<Adjust
					yesterday={p.diet?.[dayKey(date, -1)]?.meals[row.slot]}
					menu={menu}
					row={row}
					date={date}
					day={day}
					save={save}
					close={() => open(undefined)}
				/>
			)}
		</div>
	);
}
