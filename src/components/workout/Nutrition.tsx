import { parseMenu, unpackMenu, type Menu } from '../../lib/menu';
import { useEffect, useState } from 'react';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Utensils, Flame, Clock3 } from 'lucide-react';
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
import { updateProfile } from '../../hooks/useAthlete';
import type { Profile } from '../../lib/athlete';
import type { CheckIn } from '../../types/domain';
import { Sheet } from './Tools';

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
	menu,
	row,
	day,
	date,
	close,
	save,
}: {
	menu: Menu;
	row: Card;
	day: DietDay;
	date: Date;
	close: () => void;
	save: (day: DietDay) => Promise<boolean>;
}) {
	const slot = row.slot;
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
	const workout = plan.type === 'workout';
	const swapped = extras.some((e) => e.replace === 'meal');
	const locked = extras.some(
		(e) => e.replace && ['soya', 'chicken', 'paneer', 'veg', 'dal', 'rice'].includes(e.replace)
	);
	const match = Math.abs(diff[0]) <= 25 && Math.abs(diff[1]) <= 5;
	return (
		<Sheet title={'Edit ' + row.title.toLowerCase()} close={close}>
			<div className="nut-edit">
				<p>{dayKey(date)} · Changes apply to this date only</p>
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
									{ name, portion, values, oil, replace: String(f.get('replace')) || undefined },
								],
							});
							report('');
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
							<input name="food" required maxLength={100} />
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
										max={i === 4 ? 5 : 30000}
										key={name}
										name={name}
										required
									/>
								</label>
							))}
						</div>
						<p>
							Enter totals for the serving, including any oil. Ingredient swaps retain the separate
							cooking oil line.
						</p>
						{workout && ['shake', 'snack'].includes(slot) && (
							<label className="checkline">
								<input type="checkbox" required />I chose a light, low-fat, low-fiber pre-workout
								option.
							</label>
						)}
						{slot === 'oats' && (
							<label className="checkline">
								<input type="checkbox" required />
								Keep this meal fruit-free.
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
						<p role="alert">Above the oil limit. Reduce an oil share before saving the plan.</p>
					)}
					{plan.total[3] > menu.bands[3][1] && (
						<p role="alert">Above your fat range. Review the oil and peanut portions.</p>
					)}
					{error && <p role="alert">{error}</p>}
					{adding && <p>Preview the food or close the add-food section before saving.</p>}
					<button
						className="cta w-full"
						disabled={
							adding ||
							(m.oil ?? 0) > 2.5 ||
							plan.oil > 5 ||
							(!!curry && Number(m.curryOil) > curry.values[3])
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
type Props = { uid: string; p: Profile; today: Date; rows: CheckIn[]; close: () => void };
function QuickLog({ uid, p, today }: Pick<Props, 'uid' | 'p' | 'today'>) {
	const [stamp, select] = useState(dayKey(today)),
		[error, say] = useState('');
	const entries = p.quickMeals?.[stamp] ?? [];
	const last = Object.keys(p.quickMeals ?? {})
		.sort()
		.reverse()
		.find((k) => k < stamp && p.quickMeals?.[k]?.length);
	async function save(next: typeof entries) {
		try {
			await updateProfile(uid, (v) => {
				if (JSON.stringify(v.quickMeals?.[stamp] ?? []) !== JSON.stringify(entries)) throw Error();
				return { ...v, quickMeals: { ...v.quickMeals, [stamp]: next } };
			});
			say('');
			return true;
		} catch {
			say('Log changed or storage unavailable. Review the entries and retry.');
			return false;
		}
	}
	return (
		<section className="surface nut-edit">
			<div className="line">
				<h2>Quick log</h2>
				<input
					type="date"
					aria-label="Quick log date"
					max={dayKey(today)}
					value={stamp}
					onChange={(e) => {
						if (e.target.value && e.target.value <= dayKey(today)) select(e.target.value);
					}}
				/>
			</div>
			<p>
				Enter the totals for one serving. Saved on this device, separate from menu and check-in
				totals.
			</p>
			<Numbers values={sum(entries.map((x) => x.values))} />
			{entries.map((x) => (
				<div className="line" key={x.id}>
					<div>
						<b>{x.name}</b>
						<Numbers values={x.values} />
					</div>
					<button
						className="link"
						aria-label={'Remove ' + x.name}
						onClick={() => void save(entries.filter((v) => v.id !== x.id))}
					>
						Remove
					</button>
				</div>
			))}
			{last && (
				<details>
					<summary>Repeat a meal from {last}</summary>
					{p.quickMeals?.[last].map((x) => (
						<button
							className="link"
							key={x.id}
							onClick={() => void save([...entries, { ...x, id: crypto.randomUUID() }])}
						>
							+ {x.name} · {x.values[0]} kcal
						</button>
					))}
				</details>
			)}
			<form
				key={stamp}
				onSubmit={async (e) => {
					e.preventDefault();
					const form = e.currentTarget,
						f = new FormData(form);
					const name = String(f.get('name')).trim(),
						values = metrics.map((k) => Number(f.get(k))) as Macros;
					if (!name) return say('Enter a meal name.');
					if (await save([...entries, { id: crypto.randomUUID(), name, values }])) form.reset();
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
				<button className="cta w-full">Log meal</button>
			</form>
			{error && <p role="alert">{error}</p>}
		</section>
	);
}
export default function Nutrition(props: Props) {
	const { p, uid, close } = props;
	const [pending, preview] = useState<Menu>(),
		[message, say] = useState('');
	useEffect(() => {
		const get = () => {
			if (!location.hash.startsWith('#menu=')) return;
			const packed = location.hash.slice(6);
			history.replaceState(history.state, '', location.pathname + location.search);
			if (!p.menu)
				void unpackMenu(packed)
					.then(preview)
					.catch(() => say('Could not read the private link. Import the menu file instead.'));
		};
		get();
		window.addEventListener('hashchange', get);
		return () => window.removeEventListener('hashchange', get);
	}, [p.menu]);
	if (p.menu) return <Daily {...props} menu={p.menu} />;
	return (
		<section className="nutrition private">
			<button className="link" aria-label="Back to training" onClick={close}>
				← Training
			</button>
			<div className="surface panorama">
				<h1>Lean bulk</h1>
				<QuickLog {...props} />
				<h2>Use a saved menu</h2>
				<p>
					Import your IronLog menu once. Your ingredients, targets and daily entries stay in this
					browser and its device backups.
				</p>
				<label>
					Import menu (.json)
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
				</label>
				{pending && (
					<>
						<h2>Five meals · two schedules</h2>
						<p>
							{fmt(pending.target[0])} kcal · {pending.target[1]} g protein ·{' '}
							{Object.keys(pending.foods).length} foods
						</p>
						<Numbers values={calculate(defaultDay(props.today), props.today, pending).total} />
						<p>Preview of the default day. Nothing will be marked as eaten.</p>
						<button
							className="cta"
							onClick={async () => {
								try {
									await updateProfile(uid, (v) => {
										if (v.menu) throw Error();
										return { ...v, menu: pending };
									});
								} catch {
									say('Menu changed or storage unavailable. Please reopen Meals.');
								}
							}}
						>
							Save menu on this device
						</button>
					</>
				)}
				<p role="status">{message}</p>
			</div>
		</section>
	);
}
function Daily({ uid, p, today, rows, close, menu }: Props & { menu: Menu }) {
	const { target, bands, reference } = menu;
	const [version, pin] = useState('');
	const [chosen, select] = useState(''),
		[edit, open] = useState<Slot>(),
		[logged, view] = useState(false),
		[error, report] = useState(''),
		[saving, busy] = useState(false);
	const stamp = chosen || dayKey(today),
		date = new Date(stamp + 'T12:00');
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
		if (calculate(d, date, menu).oil > 5) {
			report('The selected meals exceed 5 g of counted oil. Adjust the oil first.');
			return false;
		}
		busy(true);
		report('');
		try {
			await updateProfile(uid, (v) => {
				if (
					JSON.stringify(v.diet?.[stamp]) !== JSON.stringify(prior) ||
					JSON.stringify([stamp, v.diet?.[stamp] ?? defaultDay(date, v.diet), v.menu]) !== revision
				)
					throw Error();
				return { ...v, diet: { ...v.diet, [stamp]: d } };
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
						<p>
							Reference · {reference.kg} kg at {fmt(reference.maintenance)} kcal. Weekly goal +
							{reference.minGain}–{reference.maxGain} kg.
						</p>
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
						{workout && (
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
						<small>Protein · Carbs · Fat</small>
					</div>
					{plan.meals.map((m, i) => (
						<div key={stamp + m.slot}>
							<section className={'surface nut-card ' + m.status}>
								<div className="line">
									<small>
										Meal {i + 1} · {m.time}
									</small>
									<span>{m.status}</span>
								</div>
								<h2>{m.title}</h2>
								<Numbers values={m.counted} />
								<details open={i === 0}>
									<summary>{m.items.map((v) => v.name).join(' · ')}</summary>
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
					))}
				</div>
			</div>
			{row && (
				<Adjust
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
