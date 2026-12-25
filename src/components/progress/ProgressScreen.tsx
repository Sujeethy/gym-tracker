import { WeeklyReport } from './WeeklyReport';
import { useId, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
	AlertTriangle,
	ArrowDownRight,
	ArrowUpRight,
	Award,
	ChevronDown,
	ChevronUp,
	Minus,
	Search,
	ShieldAlert,
	TrendingUp,
} from 'lucide-react';
import { db } from '../../lib/db';
import { useProfile, updateProfile } from '../../hooks/useAthlete';
import { diagnosePlateaus } from '../../lib/coachingEngine';
import { choices } from '../../lib/alternatives';
import { equipmentKey, gear, monday } from '../../lib/athlete';
import { enqueueMutation } from '../../lib/sync';
import { dayKey } from '../../lib/training';
import { useToday } from '../workout/Planner';
import {
	buildExerciseProgressList,
	buildOverallProgressStats,
	type ExerciseDayEntry,
	type ExerciseProgressSummary,
} from '../../lib/progress';

interface ProgressScreenProps {
	userId: string;
	onTriggerSync?: () => void;
}

type ChartMetric = 'e1rm' | 'rir1rm' | 'weight' | 'volume';

const METRIC_LABELS: Record<ChartMetric, string> = {
	e1rm: 'e1RM',
	rir1rm: 'RIR-e1RM',
	weight: 'Top Wt',
	volume: 'Volume',
};

export function ProgressScreen({ userId, onTriggerSync }: ProgressScreenProps) {
	const profile = useProfile(userId);
	const today = useToday();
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
	const splitExercises = useLiveQuery(
		() =>
			db.splitExercises
				.where('user_id')
				.equals(userId)
				.filter((e) => e.is_active)
				.toArray(),
		[userId],
		[]
	);

	const [search, setSearch] = useState('');
	const [selectedSplit, setSelectedSplit] = useState<string>('ALL');
	const [expandedKey, setExpandedKey] = useState<string | null>(null);
	const [deloadNote, setDeloadNote] = useState('');
	const [expandedPlateau, setExpandedPlateau] = useState<string | null>(null);
	const [swapPickerFor, setSwapPickerFor] = useState<string | null>(null);

	const stats = buildOverallProgressStats(sessions, sets);
	const allProgress = useMemo(
		() => buildExerciseProgressList(sessions, sets, profile),
		[sessions, sets, profile]
	);
	const plateaus = useMemo(
		() => diagnosePlateaus(sessions, sets, profile, today),
		[sessions, sets, profile, today]
	);

	const splitNames = Array.from(new Set(sessions.map((s) => s.split_name.trim()).filter(Boolean)));

	const filtered = allProgress.filter((item) => {
		if (search.trim() && !item.exerciseName.toLowerCase().includes(search.trim().toLowerCase())) {
			return false;
		}
		if (selectedSplit !== 'ALL' && !item.entries.some((e) => e.splitName === selectedSplit)) {
			return false;
		}
		return true;
	});

	async function triggerDeload() {
		const startMon = monday(today);
		const until = dayKey(today, 6);
		await updateProfile(userId, (v) => {
			if (v.block) {
				const startMs = new Date(v.block.start + 'T12:00:00').getTime();
				const curWeek = Math.max(
					1,
					Math.min(v.block.weeks, Math.floor((today.getTime() - startMs) / (7 * 86400000)) + 1)
				);
				return {
					...v,
					deloadUntil: until,
					block: {
						...v.block,
						light: true,
						deloadWeek: curWeek,
					},
				};
			}
			return {
				...v,
				deloadUntil: until,
				block: {
					start: startMon,
					weeks: 4,
					goal: (v.goal ?? 5) * 4,
					lift: 'Deload & Recovery',
					notes: 'Scheduled deload week triggered from Plateau Watch.',
					light: true,
					type: 'hypertrophy',
					deloadWeek: 1,
				},
			};
		});
		setDeloadNote(`Deload active through ${until} — working targets scaled to ~87.5% @ 3.5 RIR.`);
	}

	async function handleApplyReset(exerciseName: string) {
		const note = `Reset −10% (${dayKey(today)}) — rebuild with strict form`;
		await updateProfile(userId, (v) => {
			const key = equipmentKey(v, exerciseName);
			const existing = gear(v, exerciseName);
			const nextCue = existing.cue ? `${note} · ${existing.cue}` : note;
			return {
				...v,
				setups: {
					...v.setups,
					[key]: { ...existing, cue: nextCue },
				},
			};
		});
		setDeloadNote(`Saved −10% reset cue for ${exerciseName}.`);
	}

	async function handleBumpVolume(exerciseName: string) {
		const matches = splitExercises.filter(
			(e) => e.name.toLowerCase() === exerciseName.toLowerCase()
		);
		if (!matches.length) {
			setDeloadNote(`No active split slot found for ${exerciseName} — edit splits to adjust.`);
			return;
		}
		for (const row of matches) {
			const bumpedSets = row.target_sets < 8 ? row.target_sets + 1 : row.target_sets;
			const nextRange =
				row.target_sets >= 8
					? row.target_rep_range === '8-12'
						? '6-8'
						: '8-12'
					: row.target_rep_range;
			const updated = { ...row, target_sets: bumpedSets, target_rep_range: nextRange };
			await db.splitExercises.put(updated);
			await enqueueMutation('upsert', 'split_exercises', updated.id, { ...updated });
		}
		onTriggerSync?.();
		setDeloadNote(
			matches[0].target_sets < 8
				? `Bumped ${exerciseName} by +1 set (${matches[0].target_sets + 1} sets) in your active split.`
				: `Rotated ${exerciseName} rep range to ${matches[0].target_rep_range === '8-12' ? '6-8' : '8-12'}.`
		);
	}

	async function handleSwapVariation(exerciseName: string, newName: string) {
		const matches = splitExercises.filter(
			(e) => e.name.toLowerCase() === exerciseName.toLowerCase()
		);
		if (!matches.length) {
			setDeloadNote(`No active split slot found for ${exerciseName}.`);
			setSwapPickerFor(null);
			return;
		}
		for (const row of matches) {
			const nextBackups = row.backups.filter((b) => b.toLowerCase() !== newName.toLowerCase());
			if (!nextBackups.some((b) => b.toLowerCase() === row.name.toLowerCase())) {
				nextBackups.unshift(row.name);
			}
			const updated = { ...row, name: newName, backups: nextBackups };
			await db.splitExercises.put(updated);
			await enqueueMutation('upsert', 'split_exercises', updated.id, { ...updated });
		}
		onTriggerSync?.();
		setSwapPickerFor(null);
		setDeloadNote(`Swapped ${exerciseName} → ${newName} in your active split (old lift kept in backups).`);
	}

	return (
		<div className="space-y-4">
			<div>
				<h1 className="text-xl font-bold tracking-tight">Weights Progress</h1>
				<p className="text-xs text-zinc-400">
					e1RM trends, plateau diagnostics and setup-isolated lift history
				</p>
			</div>

			<WeeklyReport sessions={sessions} sets={sets} />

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

			{/* Plateau Watch & Interventions */}
			{plateaus.length > 0 && (
				<section className="bg-zinc-900 border border-amber-500/35 rounded-2xl p-3.5 space-y-3">
					<div className="flex items-start justify-between gap-2">
						<div className="flex items-center gap-2">
							<div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
								<AlertTriangle className="w-4 h-4" />
							</div>
							<div>
								<h2 className="text-sm font-bold text-zinc-50">
									Plateau Watch ({plateaus.length})
								</h2>
								<p className="text-[11px] text-zinc-400">
									Stalled e1RM across the last 3 exposures
								</p>
							</div>
						</div>
						<button
							type="button"
							onClick={() => void triggerDeload()}
							className="h-8 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[11px] font-bold text-amber-200 inline-flex items-center gap-1 shrink-0 transition"
						>
							<ShieldAlert className="w-3.5 h-3.5" />
							Trigger Deload Week
						</button>
					</div>
					{deloadNote && (
						<p
							className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-2.5 py-1.5"
							role="status"
						>
							{deloadNote}
						</p>
					)}
					<div className="space-y-2">
						{plateaus.map((pl) => {
							const open = expandedPlateau === pl.exerciseName;
							const backups =
								splitExercises.find(
									(e) => e.name.toLowerCase() === pl.exerciseName.toLowerCase()
								)?.backups ?? [];
							const swapOptions = choices(pl.exerciseName, backups).slice(0, 6);
							return (
								<div
									key={pl.exerciseName}
									className="rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden"
								>
									<button
										type="button"
										onClick={() => setExpandedPlateau(open ? null : pl.exerciseName)}
										className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left"
									>
										<div className="min-w-0">
											<b className="text-xs text-zinc-100 truncate block">{pl.exerciseName}</b>
											<span className="text-[11px] text-zinc-400">{pl.reason}</span>
										</div>
										<div className="flex items-center gap-1.5 shrink-0 tabular-nums">
											<span
												className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
													pl.changePct < -1
														? 'bg-red-500/15 text-red-300'
														: 'bg-amber-500/15 text-amber-300'
												}`}
											>
												{pl.changePct > 0 ? '+' : ''}
												{pl.changePct}%
											</span>
											{open ? (
												<ChevronUp className="w-4 h-4 text-zinc-400" />
											) : (
												<ChevronDown className="w-4 h-4 text-zinc-400" />
											)}
										</div>
									</button>
									{open && (
										<div className="px-3 pb-3 pt-1.5 border-t border-zinc-800/80 space-y-2">
											<div className="grid sm:grid-cols-2 gap-2">
												{pl.recommendations.map((rec) => (
													<button
														key={rec.kind}
														type="button"
														onClick={() => {
															if (rec.kind === 'reset') void handleApplyReset(pl.exerciseName);
															else if (rec.kind === 'volume') void handleBumpVolume(pl.exerciseName);
															else if (rec.kind === 'deload') void triggerDeload();
															else if (rec.kind === 'swap')
																setSwapPickerFor(
																	swapPickerFor === pl.exerciseName ? null : pl.exerciseName
																);
														}}
														className="text-left rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-emerald-500/40 p-2.5 space-y-0.5 transition active:scale-[0.99]"
													>
														<b className="text-[11px] text-emerald-300 block">{rec.label} →</b>
														<p className="text-[11px] text-zinc-400 leading-snug">{rec.detail}</p>
													</button>
												))}
											</div>
											{swapPickerFor === pl.exerciseName && (
												<div className="rounded-lg bg-zinc-900 border border-emerald-500/30 p-2.5 space-y-1.5">
													<div className="text-[11px] font-bold text-zinc-200">
														Choose variation for {pl.exerciseName}
													</div>
													{swapOptions.length > 0 ? (
														<div className="flex flex-wrap gap-1.5">
															{swapOptions.map((opt) => (
																<button
																	key={opt.name}
																	type="button"
																	onClick={() =>
																		void handleSwapVariation(pl.exerciseName, opt.name)
																	}
																	className="h-7 px-2.5 rounded-md bg-zinc-950 hover:bg-emerald-500/20 border border-zinc-700 hover:border-emerald-500/40 text-[11px] font-semibold text-zinc-200 transition"
																>
																	{opt.name}
																</button>
															))}
														</div>
													) : (
														<p className="text-[11px] text-zinc-500">
															No preset variation matches — swap manually in Splits.
														</p>
													)}
												</div>
											)}
										</div>
									)}
								</div>
							);
						})}
					</div>
				</section>
			)}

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
						Complete workouts (or load your 5-day baseline program) to see all-time weight
						progression here.
					</p>
				</div>
			) : (
				<div className="space-y-3">
					{filtered.map((item) => (
						<ExerciseProgressCard
							key={item.key}
							item={item}
							expanded={expandedKey === item.key}
							onToggle={() => setExpandedKey(expandedKey === item.key ? null : item.key)}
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
	const [metric, setMetric] = useState<ChartMetric>('e1rm');
	const latestLabel = isBodyweightOnly
		? `BW × ${item.latest.topSetReps}`
		: `${item.latest.topWeightKg} kg × ${item.latest.topSetReps}`;
	const bestLabel = isBodyweightOnly
		? `BW × ${item.bestWeightReps}`
		: `${item.bestWeightKg} kg × ${item.bestWeightReps}`;

	return (
		<div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
			<div className="p-3.5 space-y-2.5">
				<button type="button" onClick={onToggle} className="w-full text-left space-y-1">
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
										<span>e1RM ~{item.bestEst1RM} kg</span>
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
				</button>

				{/* Interactive Chart with metric switcher */}
				{item.entries.length >= 2 && (
					<div className="space-y-1.5">
						{!isBodyweightOnly && (
							<div className="flex items-center gap-1">
								{(Object.keys(METRIC_LABELS) as ChartMetric[]).map((m) => (
									<button
										key={m}
										type="button"
										aria-pressed={metric === m}
										onClick={() => setMetric(m)}
										className={`h-6 px-2 rounded-md text-[10px] font-bold border transition ${
											metric === m
												? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
												: 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
										}`}
									>
										{METRIC_LABELS[m]}
									</button>
								))}
							</div>
						)}
						<Sparkline
							entries={item.entries}
							bodyweightOnly={isBodyweightOnly}
							metric={metric}
						/>
					</div>
				)}

				<div className="flex items-center justify-between text-[11px] text-zinc-500 tabular-nums">
					<span>
						{item.sessionCount} day{item.sessionCount === 1 ? '' : 's'} logged
					</span>
					<span>Last: {item.latest.date}</span>
				</div>
			</div>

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
									{entry.est1RM > 0
										? `e1RM ${entry.est1RM} kg`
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
								<div className="text-[11px] text-amber-300">Swapped from {entry.swappedFor}</div>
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

	const bothChanged = item.deltaWeightKg !== 0 && item.deltaReps !== 0;
	const label =
		(bothChanged || (item.bestEst1RM > 0 && item.deltaEst1RMPct !== 0)) && item.bestEst1RM > 0
			? `${item.deltaEst1RMPct > 0 ? '+' : ''}${item.deltaEst1RMPct}% e1RM`
			: item.deltaWeightKg !== 0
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

function metricValue(entry: ExerciseDayEntry, bodyweightOnly: boolean, metric: ChartMetric): number {
	if (bodyweightOnly) return entry.totalReps;
	switch (metric) {
		case 'e1rm':
			return entry.est1RM;
		case 'rir1rm':
			return entry.estRir1RM || entry.est1RM;
		case 'weight':
			return entry.topWeightKg;
		case 'volume':
			return entry.totalVolumeKg;
	}
}

function Sparkline({
	entries,
	bodyweightOnly,
	metric,
}: {
	entries: ExerciseDayEntry[];
	bodyweightOnly: boolean;
	metric: ChartMetric;
}) {
	const chronological = [...entries].reverse();
	const values = chronological.map((e) => metricValue(e, bodyweightOnly, metric));
	const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
	const activeIdx = selectedIdx !== null && selectedIdx < chronological.length ? selectedIdx : null;
	const inspected = activeIdx !== null ? chronological[activeIdx] : null;
	const min = Math.min(...values);
	const max = Math.max(...values);
	const range = max - min || 1;
	const width = 280;
	const height = 58;
	const padX = 8;
	const padY = 8;

	const points = values.map((v, idx) => {
		const x =
			values.length === 1 ? width / 2 : padX + (idx / (values.length - 1)) * (width - padX * 2);
		const y = height - padY - ((v - min) / range) * (height - padY * 2);
		return { x, y, v, idx };
	});

	const gradId = useId();
	const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
	const areaPoints = `${points[0].x.toFixed(1)},${height - padY} ${polylinePoints} ${points[points.length - 1].x.toFixed(1)},${height - padY}`;
	const lastPoint = points[points.length - 1];
	const activePoint = activeIdx !== null ? points[activeIdx] : null;
	const unit = bodyweightOnly ? ' reps' : metric === 'volume' ? ' kg vol' : ' kg';

	return (
		<div className="bg-zinc-950/70 border border-zinc-800/80 rounded-xl px-2.5 py-2 space-y-1.5">
			<div className="flex items-center gap-3">
				<svg viewBox={`0 0 ${width} ${height}`} className="w-full h-14 overflow-visible">
					<defs>
						<linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
							<stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
							<stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
						</linearGradient>
					</defs>
					<path
						d={`M${padX} ${padY}H${width - padX} M${padX} ${height / 2}H${width - padX} M${padX} ${height - padY}H${width - padX}`}
						stroke="#363541"
						strokeWidth="0.8"
						strokeDasharray="3 3"
					/>
					<polygon points={areaPoints} fill={`url(#${gradId})`} pointerEvents="none" />
					{activePoint && (
						<line
							x1={activePoint.x}
							y1={padY}
							x2={activePoint.x}
							y2={height - padY}
							stroke="#ffffff"
							strokeOpacity="0.35"
							strokeWidth="1"
							strokeDasharray="2 2"
							pointerEvents="none"
						/>
					)}
					<polyline
						fill="none"
						stroke="var(--accent)"
						strokeWidth="2.2"
						strokeLinecap="round"
						strokeLinejoin="round"
						points={polylinePoints}
					/>
					{points.map((p) => (
						<g
							key={p.idx}
							className="cursor-pointer"
							onClick={() => setSelectedIdx(activeIdx === p.idx ? null : p.idx)}
						>
							<circle cx={p.x} cy={p.y} r="9" fill="transparent" />
							<circle
								cx={p.x}
								cy={p.y}
								r={activeIdx === p.idx ? 4.2 : p.idx === points.length - 1 ? 3.2 : 2.2}
								fill={activeIdx === p.idx ? '#ffffff' : 'var(--accent)'}
							/>
						</g>
					))}
					{lastPoint && (
						<circle
							cx={lastPoint.x}
							cy={lastPoint.y}
							r="6"
							fill="var(--accent)"
							opacity="0.2"
							pointerEvents="none"
						/>
					)}
				</svg>
				<div className="text-[10px] text-zinc-400 tabular-nums shrink-0 text-right leading-tight">
					<div>
						{values[0]} → {values[values.length - 1]}
						{unit}
					</div>
					<div className="text-zinc-500">
						Min {min} • Max {max}
					</div>
				</div>
			</div>
			{inspected && activeIdx !== null && (
				<div className="flex items-center justify-between gap-2 text-[11px] bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1 tabular-nums">
					<span className="font-semibold text-zinc-200">{inspected.date}</span>
					<span className="text-zinc-400 truncate">{inspected.setsCompact}</span>
					<b className="text-emerald-300 shrink-0">
						{values[activeIdx]}
						{unit}
					</b>
				</div>
			)}
		</div>
	);
}
