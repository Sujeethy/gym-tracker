import {WeeklyReport} from './WeeklyReport';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
	ArrowDownRight,
	ArrowUpRight,
	Award,
	ChevronDown,
	ChevronUp,
	Minus,
	Search,
	TrendingUp,
} from 'lucide-react';
import { db } from '../../lib/db';
import {
	buildExerciseProgressList,
	buildOverallProgressStats,
	type ExerciseDayEntry,
	type ExerciseProgressSummary,
} from '../../lib/progress';

interface ProgressScreenProps {
	userId: string;
}

export function ProgressScreen({ userId }: ProgressScreenProps) {
	const sessions = useLiveQuery(
		() =>
			db.workoutSessions
				.where('user_id')
				.equals(userId)
				.reverse()
				.sortBy('started_at'),
		[userId],
		[]
	);

	const sets = useLiveQuery(
		() => db.workoutSets.where('user_id').equals(userId).toArray(),
		[userId],
		[]
	);

	const [search, setSearch] = useState('');
	const [selectedSplit, setSelectedSplit] = useState<string>('ALL');
	const [expandedKey, setExpandedKey] = useState<string | null>(null);

	const stats = buildOverallProgressStats(sessions, sets);
	const allProgress = buildExerciseProgressList(sessions, sets);

	const splitNames = Array.from(
		new Set(sessions.map((s) => s.split_name.trim()).filter(Boolean))
	);

	const filtered = allProgress.filter((item) => {
		if (
			search.trim() &&
			!item.exerciseName.toLowerCase().includes(search.trim().toLowerCase())
		) {
			return false;
		}
		if (
			selectedSplit !== 'ALL' &&
			!item.entries.some((e) => e.splitName === selectedSplit)
		) {
			return false;
		}
		return true;
	});

	return (
		<div className="space-y-4">
			<div>
				<h1 className="text-xl font-bold tracking-tight">Weights Progress</h1>
				<p className="text-xs text-zinc-400">
					Personal records and lift history saved on this device
				</p>
			</div>

			<WeeklyReport sessions={sessions} sets={sets}/>
			{/* Overall Stats Strip */}
			<div className="grid grid-cols-4 gap-2 tabular-nums">
				<StatBox label="Days" value={String(stats.totalSessions)} />
				<StatBox label="Exercises" value={String(stats.uniqueExercises)} />
				<StatBox label="Sets" value={String(stats.totalSets)} />
				<StatBox
					label="Volume"
					value={
						stats.totalVolumeKg >= 1000
							? `${(stats.totalVolumeKg / 1000).toFixed(1)}t`
							: `${stats.totalVolumeKg}kg`
					}
				/>
			</div>

			{/* Search + Split Filter */}
			<div className="space-y-2.5">
				<div className="relative">
					<Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
					<input
						type="text"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						placeholder="Search exercise..."
						className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-50 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
					/>
				</div>

				{splitNames.length > 0 && (
					<div className="flex gap-2 overflow-x-auto pb-1">
						<button
							type="button"
							onClick={() => setSelectedSplit('ALL')}
							className={`h-8 px-3 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
								selectedSplit === 'ALL'
									? 'bg-emerald-500 text-zinc-950 border-emerald-400'
									: 'bg-zinc-900 text-zinc-300 border-zinc-800'
							}`}
						>
							All Splits
						</button>
						{splitNames.map((name) => (
							<button
								key={name}
								type="button"
								onClick={() => setSelectedSplit(name)}
								className={`h-8 px-3 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
									selectedSplit === name
										? 'bg-emerald-500 text-zinc-950 border-emerald-400'
										: 'bg-zinc-900 text-zinc-300 border-zinc-800'
								}`}
							>
								{name}
							</button>
						))}
					</div>
				)}
			</div>

			{/* Exercise Cards */}
			{filtered.length === 0 ? (
				<div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-center space-y-2">
					<TrendingUp className="w-7 h-7 text-zinc-500 mx-auto" />
					<p className="text-sm font-medium text-zinc-300">No logged lifts found</p>
					<p className="text-xs text-zinc-500">
						Complete workouts (or load your 5-day baseline program) to see all-time
						weight progression here.
					</p>
				</div>
			) : (
				<div className="space-y-3">
					{filtered.map((item) => (
						<ExerciseProgressCard
							key={item.key}
							item={item}
							expanded={expandedKey === item.key}
							onToggle={() =>
								setExpandedKey(expandedKey === item.key ? null : item.key)
							}
						/>
					))}
				</div>
			)}
		</div>
	);
}

function StatBox({ label, value }: { label: string; value: string }) {
	return (
		<div className="bg-zinc-900 border border-zinc-800 rounded-xl px-2.5 py-2 text-center">
			<div className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</div>
			<div className="text-base font-bold text-zinc-50 mt-0.5">{value}</div>
		</div>
	);
}

function ExerciseProgressCard({
	item,
	expanded,
	onToggle,
}: {
	item: ExerciseProgressSummary;
	expanded: boolean;
	onToggle: () => void;
}) {
	const isBodyweightOnly = item.bestWeightKg === 0;
	const latestLabel = isBodyweightOnly
		? `BW × ${item.latest.topSetReps}`
		: `${item.latest.topWeightKg} kg × ${item.latest.topSetReps}`;
	const bestLabel = isBodyweightOnly
		? `BW × ${item.bestWeightReps}`
		: `${item.bestWeightKg} kg × ${item.bestWeightReps}`;

	return (
		<div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
			<button
				type="button"
				onClick={onToggle}
				className="w-full p-3.5 text-left space-y-2.5"
			>
				<div className="flex items-start justify-between gap-2">
					<div className="min-w-0">
						<h3 className="font-bold text-base text-zinc-50 leading-snug">
							{item.exerciseName}
						</h3>
						<div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-zinc-400 tabular-nums">
							<span className="text-zinc-200 font-semibold">Latest: {latestLabel}</span>
							<span>•</span>
							<span className="inline-flex items-center gap-1 text-amber-300">
								<Award className="w-3.5 h-3.5" />
								Best: {bestLabel}
							</span>
							{item.bestEst1RM > 0 && (
								<>
									<span>•</span>
									<span>1RM ~{item.bestEst1RM} kg</span>
								</>
							)}
						</div>
					</div>

					<div className="flex items-center gap-2 shrink-0">
						<TrendBadge item={item} />
						{expanded ? (
							<ChevronUp className="w-4 h-4 text-zinc-400" />
						) : (
							<ChevronDown className="w-4 h-4 text-zinc-400" />
						)}
					</div>
				</div>

				{/* Sparkline across days */}
				{item.entries.length >= 2 && (
					<Sparkline entries={item.entries} bodyweightOnly={isBodyweightOnly} />
				)}

				<div className="flex items-center justify-between text-[11px] text-zinc-500 tabular-nums">
					<span>
						{item.sessionCount} day{item.sessionCount === 1 ? '' : 's'} logged
					</span>
					<span>Last: {item.latest.date}</span>
				</div>
			</button>

			{expanded && (
				<div className="px-3.5 pb-3.5 pt-2 border-t border-zinc-800/80 space-y-2">
					<div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
						All Days Lifted
					</div>
					{item.entries.map((entry) => (
						<div
							key={entry.sessionId}
							className="bg-zinc-950 border border-zinc-800/80 rounded-xl px-3 py-2 space-y-1 text-xs"
						>
							<div className="flex items-center justify-between gap-2 tabular-nums">
								<div className="flex items-center gap-2 min-w-0">
									<span className="font-semibold text-zinc-200">{entry.date}</span>
									<span className="text-zinc-500 truncate">{entry.splitName}</span>
								</div>
								<span className="font-semibold text-emerald-400 shrink-0">
									{entry.topWeightKg > 0
										? `Top ${entry.topWeightKg} kg`
										: `${entry.totalReps} reps`}
								</span>
							</div>
							<div className="flex items-center justify-between gap-2 text-zinc-400 tabular-nums">
								<span>{entry.setsCompact}</span>
								{entry.totalVolumeKg > 0 && (
									<span className="text-[11px] text-zinc-500 shrink-0">
										Vol {entry.totalVolumeKg} kg
									</span>
								)}
							</div>
							{entry.swappedFor && (
								<div className="text-[11px] text-amber-300">
									Swapped from {entry.swappedFor}
								</div>
							)}
						</div>
					))}
				</div>
			)}
		</div>
	);
}

function TrendBadge({ item }: { item: ExerciseProgressSummary }) {
	if (item.trend === 'new') {
		return (
			<span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-800 text-zinc-300">
				1st Log
			</span>
		);
	}
	if (item.trend === 'same') {
		return (
			<span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-800 text-zinc-300">
				<Minus className="w-3 h-3" />
				Steady
			</span>
		);
	}

	const label =
		item.deltaWeightKg !== 0
			? `${item.deltaWeightKg > 0 ? '+' : ''}${item.deltaWeightKg} kg`
			: `${item.deltaReps > 0 ? '+' : ''}${item.deltaReps} reps`;

	if (item.trend === 'up') {
		return (
			<span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 tabular-nums">
				<ArrowUpRight className="w-3 h-3" />
				{label}
			</span>
		);
	}

	return (
		<span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-500/15 text-red-300 border border-red-500/30 tabular-nums">
			<ArrowDownRight className="w-3 h-3" />
			{label}
		</span>
	);
}

function Sparkline({
	entries,
	bodyweightOnly,
}: {
	entries: ExerciseDayEntry[];
	bodyweightOnly: boolean;
}) {
	// Plot oldest -> newest left-to-right
	const chronological = [...entries].reverse();
	const values = chronological.map((e) =>
		bodyweightOnly ? e.totalReps : e.topWeightKg
	);
	const min = Math.min(...values);
	const max = Math.max(...values);
	const range = max - min || 1;
	const width = 280;
	const height = 36;
	const padX = 4;
	const padY = 5;

	const points = values.map((v, idx) => {
		const x =
			values.length === 1
				? width / 2
				: padX + (idx / (values.length - 1)) * (width - padX * 2);
		const y = height - padY - ((v - min) / range) * (height - padY * 2);
		return { x, y };
	});

	const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
	const lastPoint = points[points.length - 1];

	return (
		<div className="bg-zinc-950/70 border border-zinc-800/80 rounded-xl px-2.5 py-1.5 flex items-center gap-3">
			<svg
				viewBox={`0 0 ${width} ${height}`}
				className="w-full h-9 overflow-visible"
				preserveAspectRatio="none"
			>
				<polyline
					fill="none"
					stroke="#bba4ff"
					strokeWidth="2.2"
					strokeLinecap="round"
					strokeLinejoin="round"
					points={polylinePoints}
				/>
				{points.map((p, idx) => (
					<circle
						key={idx}
						cx={p.x}
						cy={p.y}
						r={idx === points.length - 1 ? 3.5 : 2}
						fill={idx === points.length - 1 ? '#d3c6ff' : '#9180c4'}
					/>
				))}
				{lastPoint && (
					<circle
						cx={lastPoint.x}
						cy={lastPoint.y}
						r="6"
						fill="#bba4ff"
						opacity="0.2"
					/>
				)}
			</svg>
			<div className="text-[10px] text-zinc-400 tabular-nums shrink-0 text-right leading-tight">
				<div>
					{values[0]} → {values[values.length - 1]}
					{bodyweightOnly ? ' reps' : ' kg'}
				</div>
				<div className="text-zinc-500">Min {min} • Max {max}</div>
			</div>
		</div>
	);
}
