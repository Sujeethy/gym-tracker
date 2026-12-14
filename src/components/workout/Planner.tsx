import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, CalendarRange } from 'lucide-react';
import { dayKey } from '../../lib/training';
import { defaultWeek, mondayIndex, planned, weekdays, type Schedule } from '../../lib/planner';
import type { Split, WorkoutSession, WorkoutSet, CheckIn } from '../../types/domain';
import { Sheet } from './Tools';

export function useToday() {
	const [today, setToday] = useState(() => dayKey(new Date()));
	useEffect(() => {
		const refresh = () => setToday(dayKey(new Date()));
		const id = setInterval(refresh, 30000);
		document.addEventListener('visibilitychange', refresh);
		return () => {
			clearInterval(id);
			document.removeEventListener('visibilitychange', refresh);
		};
	}, []);
	return new Date(today + 'T12:00');
}

interface Props {
	plan: Split[];
	schedule: Schedule;
	save: (next: Schedule) => Promise<void>;
	preview: boolean;
	sessions: WorkoutSession[];
	sets: WorkoutSet[];
	rows: CheckIn[];
	close: () => void;
	initial: string;
	choose: (id: string) => void;
}

export function Planner({
	plan,
	schedule,
	save,
	preview,
	sessions,
	sets,
	rows,
	initial,
	close,
	choose,
}: Props) {
	const [day, setDay] = useState(initial);
	const [editing, setEditing] = useState(false);
	const [error, setError] = useState(false);
	const date = new Date(day + 'T12:00');
	const month = new Date(date.getFullYear(), date.getMonth(), 1, 12);
	const days = Array.from(
		{ length: new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate() },
		(_, i) => dayKey(month, i)
	);
	const selected = planned(plan, schedule, date);
	const today = dayKey(new Date());
	const logs = sessions.filter((s) => dayKey(new Date(s.started_at)) === day);
	const logged = new Set(sessions.map((s) => dayKey(new Date(s.started_at))));
	const check = rows.find((row) => row.day === day);
	const defaults = defaultWeek(plan);
	const persist = async (next: Schedule) => {
		try {
			await save(next);
			setEditing(false);
			setError(false);
		} catch {
			setError(true);
		}
	};
	const move = (n: number) =>
		setDay(dayKey(new Date(date.getFullYear(), date.getMonth() + n, 1, 12)));
	const options = plan.map((s) => (
		<option value={s.id} key={s.id}>
			{s.name}
		</option>
	));
	return (
		<Sheet title={editing ? 'Weekly schedule' : 'Training calendar'} close={close}>
			{editing ? (
				<form
					onSubmit={(e) => {
						e.preventDefault();
						const data = new FormData(e.currentTarget);
						const next = { ...schedule };
						weekdays.forEach((w) => {
							const val = String(data.get(w));
							if (val) next[w] = val;
							else delete next[w];
						});
						void persist(next);
					}}
				>
					<p className="fine">Repeats every week. Individual date changes take priority.</p>
					{weekdays.map((w, i) => (
						<label className="schedule-row" key={w}>
							{w}
							<select name={w} defaultValue={schedule[w] ?? ''}>
								<option value="">Default · {defaults[i]?.name ?? 'Rest'}</option>
								<option value="rest">Rest day</option>
								{options}
							</select>
						</label>
					))}
					<button className="cta mt-4 w-full">Save schedule</button>
				</form>
			) : (
				<>
					<div className="line">
						<button aria-label="Previous month" onClick={() => move(-1)}>
							<ChevronLeft />
						</button>
						<b>{date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b>
						<button aria-label="Next month" onClick={() => move(1)}>
							<ChevronRight />
						</button>
					</div>
					<div className="month-grid">
						{weekdays.map((w) => (
							<span key={w}>{w.slice(0, 2)}</span>
						))}
						{days.map((d, i) => (
							<button
								key={d}
								style={!i ? { gridColumnStart: mondayIndex(month) + 1 } : undefined}
								aria-label={d}
								aria-pressed={d === day}
								className={
									logged.has(d)
										? 'logged'
										: d >= today && planned(plan, schedule, new Date(d + 'T12:00'))
											? 'scheduled'
											: ''
								}
								onClick={() => setDay(d)}
							>
								{i + 1}
							</button>
						))}
					</div>
					<div className="line fine">
						<span>● Logged　○ Scheduled</span>
						<button className="link" onClick={() => setDay(today)}>
							Today
						</button>
					</div>
					<div className="day-detail">
						<strong>
							{date.toLocaleDateString('en-GB', {
								weekday: 'long',
								day: 'numeric',
								month: 'short',
							})}
						</strong>
						{logs.map((s) => {
							const work = sets.filter((w) => w.session_id === s.id);
							return (
								<details key={s.id}>
									<summary>
										{s.split_name} · {work.length} sets ·{' '}
										{Math.round(
											work.reduce((sum, w) => sum + w.weight_kg * w.reps, 0)
										).toLocaleString()}{' '}
										kg
									</summary>
									{work
										.sort((a, b) => a.completed_at.localeCompare(b.completed_at))
										.map((s) => (
											<div className="line" key={s.id}>
												<span>{s.exercise_name}</span>
												<b className="shrink-0">
													{s.weight_kg} × {s.reps}
												</b>
											</div>
										))}
									{s.session_note && <p className="private">{s.session_note}</p>}
								</details>
							);
						})}
						{check && <p className="private">{check.kg} kg body weight</p>}
						{day < today && !logs.length && <p>No workout logged</p>}
						{day >= today && (
							<>
								<p>Plan · {selected?.name ?? 'Rest day'}</p>
								{selected && (
									<button className="link" onClick={() => choose(selected.id)}>
										Preview workout
									</button>
								)}
							</>
						)}
					</div>
					{preview ? (
						<p className="fine">Add the program to customize your schedule.</p>
					) : (
						<>
							{day >= today && (
								<label>
									Change this date only
									<select
										key={day}
										value={schedule[day] ?? ''}
										onChange={(e) => {
											const next = { ...schedule };
											if (e.target.value) next[day] = e.target.value;
											else delete next[day];
											void persist(next);
										}}
									>
										<option value="">Use weekly schedule</option>
										<option value="rest">Rest day</option>
										{options}
									</select>
								</label>
							)}
							<button className="secondary w-full mt-4" onClick={() => setEditing(true)}>
								<CalendarRange size={17} />
								Edit weekly schedule
							</button>
						</>
					)}
				</>
			)}
			{error && <p role="alert">Couldn’t save the schedule. Check device storage.</p>}
		</Sheet>
	);
}
