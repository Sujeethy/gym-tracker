import { useState } from 'react';
import { ChartNoAxesColumn, ClipboardCopy } from 'lucide-react';
import type { WorkoutSession, WorkoutSet } from '../../types/domain';
import { dayKey } from '../../lib/training';
import { mondayIndex } from '../../lib/planner';
import { useToday } from '../workout/Planner';

const metrics = { volume: 'Volume', sets: 'Sets', reps: 'Reps', minutes: 'Minutes' };
const short = (day: string) =>
	new Date(day + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export function WeeklyReport({
	sessions,
	sets,
}: {
	sessions: WorkoutSession[];
	sets: WorkoutSet[];
}) {
	const today = useToday();
	const [metric, setMetric] = useState<keyof typeof metrics>('volume');
	const [index, pick] = useState(7);
	const [copied, setCopied] = useState('');
	const weeks = Array.from({ length: 8 }, (_, i) => {
		const offset = (i - 7) * 7 - mondayIndex(today);
		const start = dayKey(today, offset);
		const end = dayKey(today, offset + 6);
		const logs = sessions.filter((s) => {
			const day = dayKey(new Date(s.started_at));
			return day >= start && day <= end;
		});
		const ids = new Set(logs.map((s) => s.id));
		const work = sets.filter((w) => ids.has(w.session_id));
		return {
			start,
			end,
			logs,
			work,
			sets: work.length,
			reps: work.reduce((n, w) => n + w.reps, 0),
			volume: Math.round(work.reduce((n, w) => n + w.weight_kg * w.reps, 0)),
			minutes: Math.round(logs.reduce((n, s) => n + s.total_duration_sec, 0) / 60),
		};
	});
	const peak = Math.max(1, ...weeks.map((w) => w[metric]));
	const week = weeks[index];
	const label = short(week.start) + ' – ' + short(week.end);
	const result =
		week[metric].toLocaleString() +
		' ' +
		(metric === 'volume' ? 'kg' : metrics[metric].toLowerCase());
	const unit = metric === 'volume' ? 'kg' : metrics[metric].toLowerCase();
	const report = [
		'IronLog · ' + label,
		week.logs.length +
			' workouts · ' +
			week.minutes +
			' min · ' +
			week.sets +
			' sets · ' +
			week.reps +
			' reps · ' +
			week.volume +
			' kg',
		...week.logs.map(
			(s) =>
				short(dayKey(new Date(s.started_at))) +
				' · ' +
				s.split_name +
				' · ' +
				week.work.filter((w) => w.session_id === s.id).length +
				' sets'
		),
	].join('\n');
	if (!sessions.length) return null;
	return (
		<section className="panel report">
			<div className="line">
				<b className="flex items-center gap-2">
					<ChartNoAxesColumn color="var(--accent)" size={21} />
					Last 8 weeks
				</b>
				<button
					className="link"
					onClick={async () => {
						try {
							await navigator.clipboard.writeText(report);
							setCopied('Copied');
						} catch {
							setCopied('manual');
						}
					}}
				>
					<ClipboardCopy size={14} />
					{copied === 'Copied' ? copied : 'Copy week'}
				</button>
			</div>
			{copied === 'manual' && (
				<textarea
					readOnly
					className="w-full mt-3 text-xs"
					value={report}
					onFocus={(e) => e.target.select()}
				/>
			)}
			<div className="switcher">
				{(Object.keys(metrics) as (keyof typeof metrics)[]).map((m) => (
					<button key={m} aria-pressed={metric === m} onClick={() => setMetric(m)}>
						{metrics[m]}
					</button>
				))}
			</div>
			<div className="line">
				<strong className="text-xl">{result}</strong>
				<span className="fine">{label}</span>
			</div>
			<div className="bars">
				{weeks.map((w, i) => (
					<button
						key={w.start}
						aria-pressed={i === index}
						aria-label={w.start + ', ' + w[metric] + ' ' + unit}
						onClick={() => {
							pick(i);
							setCopied('');
						}}
					>
						<span style={{ height: Math.max(3, (90 * w[metric]) / peak) }} />
						<small>{short(w.start)}</small>
					</button>
				))}
			</div>
			<div className="fine">
				{week.logs.length} workouts · {week.sets} sets · {week.reps} reps · {week.minutes} min
			</div>
			{week.logs.map((s) => (
				<div key={s.id} className="line text-xs mt-3">
					<span>{s.split_name}</span>
					<b className="shrink-0">{short(dayKey(new Date(s.started_at)))}</b>
				</div>
			))}
		</section>
	);
}
