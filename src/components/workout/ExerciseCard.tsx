import { focusFor } from '../../lib/alternatives';
import { type ComponentProps, useState } from 'react';
import {
	AlertTriangle,
	ArrowLeftRight,
	Check,
	Clock,
	Flame,
	MessageSquare,
	Minus,
	Plus,
	Sparkles,
} from 'lucide-react';
import { Equipment, Target } from './LiftTools';
import { gear, type Profile } from '../../lib/athlete';
import { prescription } from '../../lib/coach';
import { estimateRir1RM, getExerciseStimulusSignal } from '../../lib/coachingEngine';
import { personalBest } from '../../lib/planner';
import { plates } from '../../lib/training';
import { appPrompt } from '../common/DialogHost';
import type { ActiveExerciseDraft, ActiveSetDraft, WorkoutSet } from '../../types/domain';

const PLATE_LOADED_RE =
	/barbell|\bbb\b|bench press|squat|deadlift|\brdl\b|\bohp\b|overhead press|military press|smith|t-bar|hack squat|leg press|pendulum|hip thrust|ez-bar|plate-loaded/i;
const NON_PLATE_RE =
	/dumbbell|\bdb\b|cable|pulldown|pushdown|pressdown|fly|lateral raise|face pull|assisted|bodyweight|band|kettlebell|pull.?up|chin.?up|\bdips?\b|goblet|split squat|sissy/i;

function isPlateLoadedLift(name: string, unit: string): boolean {
	if (unit === 'Per hand' || unit === 'Machine stack') return false;
	if (/plate-loaded|barbell|\bbb\b|smith|ez-bar|leg press|hack squat|t-bar|pendulum/i.test(name))
		return true;
	if (NON_PLATE_RE.test(name)) return false;
	return PLATE_LOADED_RE.test(name);
}

// Keep keystrokes and decimal entries stable while IndexedDB publishes earlier edits.
function SetInput({ value, onChange, ...props }: ComponentProps<'input'>) {
	const [typing, setTyping] = useState<string | null>(null);
	return (
		<input
			{...props}
			value={typing ?? value}
			onChange={(event) => {
				setTyping(event.currentTarget.value);
				onChange?.(event);
			}}
			onBlur={() => setTyping(null)}
		/>
	);
}

interface ExerciseCardProps {
	uid: string;
	p: Profile;
	light: boolean;
	sessionId?: string;
	coachingOptions?: { targetRir?: number; isDeload?: boolean; readinessScore?: number };
	onRamp: (id: string, text: string) => void;
	history: WorkoutSet[];
	step: number;
	onRepeat: (source: 'first' | 'last', delta: number) => void;
	exercise: ActiveExerciseDraft;
	onOpenSwap: () => void;
	onUpdateSet: (setId: string, patch: Partial<ActiveSetDraft>) => void;
	onApplyAllTargets?: (updates: { id: string; weightKg: number; reps: number }[]) => void;
	onToggleCompleteSet: (setId: string) => void;
	onToggleWarmup: (warmupId: string) => void;
	onAddFeeler: () => void;
	onAddSet: () => void;
	onGenerateWarmups?: () => void;
	onStimulusFeedback?: (pump: 1 | 2 | 3, joints: 1 | 2 | 3) => void;
}

const RIR_CHOICES = [0, 1, 2, 3, 4] as const;

export function ExerciseCard({
	uid,
	p,
	light,
	sessionId,
	coachingOptions,
	onRamp,
	history,
	step,
	onRepeat,
	exercise,
	onOpenSwap,
	onUpdateSet,
	onApplyAllTargets,
	onToggleCompleteSet,
	onToggleWarmup,
	onAddFeeler,
	onAddSet,
	onGenerateWarmups,
	onStimulusFeedback,
}: ExerciseCardProps) {
	const [swipe, touch] = useState<{ id: string; x: number; y: number }>();
	const [expandedNoteSetId, setExpandedNoteSetId] = useState<string | null>(null);
	const [expandedConfigSetId, setExpandedConfigSetId] = useState<string | null>(null);
	const focus = focusFor(exercise.exerciseName);
	const copied = exercise.sets.filter((s) => s.completed).at(-1);
	const completedCount = exercise.sets.filter((s) => s.completed).length;
	const firstPendingId = exercise.sets.find((v) => !v.completed)?.id;
	const activeSet = exercise.sets.find((v) => !v.completed) ?? exercise.sets[0];
	const record = personalBest(exercise, history);
	const info = gear(p, exercise.exerciseName);
	const last = history.filter((s) => s.session_id === history[0]?.session_id);
	const warmups = exercise.warmups ?? [];
	const todayDate = new Date();
	const plans = prescription(
		exercise,
		[...history].reverse(),
		p,
		step,
		light,
		todayDate,
		coachingOptions
	);
	const stimSignal = getExerciseStimulusSignal(p, exercise.exerciseName, todayDate);

	const showPlateBadge =
		activeSet &&
		activeSet.weightKg >= 20 &&
		isPlateLoadedLift(exercise.exerciseName, info.unit)
			? plates(activeSet.weightKg, 20)
			: null;

	const bestPriorRm = last.length
		? Math.max(...last.map((s) => estimateRir1RM(s.weight_kg, s.reps, s.rir)))
		: 0;
	const bestDraftRm = exercise.sets.length
		? Math.max(...exercise.sets.map((s) => estimateRir1RM(s.weightKg, s.reps, s.rir)))
		: 0;
	const overloadDeltaPct =
		bestPriorRm > 0 && bestDraftRm > 0
			? +(((bestDraftRm - bestPriorRm) / bestPriorRm) * 100).toFixed(1)
			: null;

	const stimKey = sessionId ? `${sessionId}:${exercise.exerciseName}` : '';
	const savedStim = stimKey ? p.stimulusLog?.[stimKey] : undefined;
	const allDone = completedCount > 0 && completedCount === exercise.sets.length;

	return (
		<section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 space-y-3">
			{/* Card Header */}
			<div className="flex items-start justify-between gap-2">
				<div className="min-w-0">
					<h3 className="font-bold text-base leading-snug text-zinc-50">{exercise.exerciseName}</h3>
					<div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs text-zinc-400 tabular-nums">
						<span>
							Target: {exercise.targetSets} × {exercise.targetRepRange}
						</span>
						<span className="inline-flex items-center gap-1">
							<Clock className="w-3 h-3 text-emerald-400" />
							{exercise.targetRestSec}s
						</span>
						<span className="text-emerald-400 font-medium">
							{completedCount}/{exercise.sets.length} done
						</span>
						{overloadDeltaPct !== null && (
							<span
								className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
									overloadDeltaPct > 0.1
										? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
										: overloadDeltaPct < -1
											? 'bg-red-500/15 border-red-500/30 text-red-300'
											: 'bg-zinc-950 border-zinc-800 text-zinc-400'
								}`}
							>
								{overloadDeltaPct > 0.1 ? 'PR Pace ' : ''}
								{overloadDeltaPct >= 0 ? '+' : ''}
								{overloadDeltaPct}% e1RM
							</span>
						)}
					</div>
					{showPlateBadge && (
						<div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[10px] text-zinc-300 tabular-nums">
							<span className="text-zinc-500">Per side (20kg bar):</span> {showPlateBadge}
						</div>
					)}
					{exercise.swappedFor && (
						<p className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[11px] text-amber-200">
							Swapped from {exercise.swappedFor}
							{exercise.swapReason ? ` • ${exercise.swapReason}` : ''}
						</p>
					)}
					{exercise.notes && <p className="private mt-1 text-xs text-zinc-500">{exercise.notes}</p>}
				</div>

				<button
					type="button"
					disabled={completedCount === exercise.sets.length}
					onClick={onOpenSwap}
					className="h-9 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition"
				>
					<ArrowLeftRight className="w-3.5 h-3.5 text-emerald-400" />
					Swap
				</button>
			</div>

			<div className="line fine">
				<Equipment name={exercise.exerciseName} uid={uid} p={p} />
				<span>
					{info.unit} · ±{step} kg
				</span>
			</div>
			{stimSignal.note && (
				<div
					className={`rounded-xl px-3 py-2 flex items-start gap-2 text-xs border ${
						stimSignal.jointWarning
							? 'bg-amber-950/35 border-amber-500/35 text-amber-200'
							: 'bg-sky-950/35 border-sky-500/35 text-sky-200'
					}`}
				>
					{stimSignal.jointWarning ? (
						<AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
					) : (
						<Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
					)}
					<span>{stimSignal.note}</span>
				</div>
			)}
			{p.simple && <p className="fine">Swipe right across the set header to complete</p>}
			{info.cue && <p className="fine private">{info.cue}</p>}
			{!info.available && <p className="fine">Unavailable here · consider a swap.</p>}
			<Target
				p={p}
				exercise={exercise}
				history={history}
				step={step}
				light={light}
				options={coachingOptions}
				apply={(id, weightKg, reps) => onUpdateSet(id, { weightKg, reps })}
				onApplyAll={onApplyAllTargets}
			/>
			{record && (
				<div className="record" role="status">
					★ {record}
				</div>
			)}
			{last.length > 0 && (
				<details className="last-lift">
					<summary>Last session · View sets</summary>
					{last
						.slice()
						.reverse()
						.map((s) => (
							<div key={s.id} className="line">
								<span>Set {s.set_number}</span>
								<b>
									{s.weight_kg} kg × {s.reps}
								</b>
								<span>{s.rir === null ? '—' : s.rir + ' RIR'}</span>
							</div>
						))}
				</details>
			)}
			{focus && (
				<details className="fine">
					<summary>{focus.focus} · alternatives</summary>
					<p>{focus.cue}</p>
					<button
						className="link"
						disabled={completedCount === exercise.sets.length}
						onClick={onOpenSwap}
					>
						Compare variations · {exercise.sets.length - completedCount} sets left
					</button>
				</details>
			)}
			{/* Warm-Up / Feeler Sets */}
			{warmups.length > 0 && (
				<div className="space-y-1.5">
					{warmups.map((w) => (
						<div
							key={w.id}
							className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2.5 transition ${
								w.completed
									? 'bg-amber-950/30 border-amber-500/40'
									: 'bg-zinc-950/50 border-zinc-800/80'
							}`}
						>
							<div className="min-w-0 flex items-center gap-2">
								<span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[11px] font-bold text-amber-300 shrink-0">
									{w.label}
								</span>
								<div className="min-w-0">
									<p className="text-xs font-medium text-zinc-200 truncate">
										{w.label.startsWith('Ramp') ? (
											<button
												type="button"
												onClick={async () => {
													const value = await appPrompt({
														title: 'Edit warm-up set',
														description: 'Enter load and reps for this warm-up ramp.',
														defaultValue: w.prescription,
														placeholder: 'e.g. 40 kg × 5',
													});
													if (value) onRamp(w.id, value);
												}}
											>
												{w.prescription} ✎
											</button>
										) : (
											w.prescription
										)}
									</p>
									<p className="text-[11px] text-zinc-500 tabular-nums">
										Rest {w.targetRestSec}s timer
									</p>
								</div>
							</div>

							<button
								type="button"
								onClick={() => onToggleWarmup(w.id)}
								aria-label={`Complete ${w.label}`}
								className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition active:scale-95 ${
									w.completed
										? 'bg-amber-400 text-zinc-950'
										: 'bg-zinc-800 hover:bg-amber-500/20 text-zinc-300 border border-zinc-700'
								}`}
							>
								<Check className="w-5 h-5 stroke-[2.5]" />
							</button>
						</div>
					))}
				</div>
			)}

			{/* Set Rows */}
			<div className="space-y-2">
				{exercise.sets.map((s, setIdx) => {
					const showNote = expandedNoteSetId === s.id || s.note.trim().length > 0;
					const kindVal = s.kind || 'Working';
					const sideVal = s.side || 'Both';
					const isCustomConfig = kindVal !== 'Working' || sideVal !== 'Both';
					const showConfig = expandedConfigSetId === s.id;
					const isActiveRow = firstPendingId === s.id;
					const setPlan = plans[setIdx];
					const hasCoachedGoal =
						!s.completed &&
						setPlan?.apply &&
						Boolean(setPlan.last) &&
						kindVal === 'Working' &&
						sideVal === 'Both';
					const goalLoaded =
						hasCoachedGoal && s.weightKg === setPlan.weight && s.reps === setPlan.reps;
					const prevCompleted = exercise.sets
						.filter(
							(x) =>
								x.completed &&
								(x.kind || 'Working') === kindVal &&
								(x.side || 'Both') === sideVal
						)
						.at(-1);
					const showTrimChip =
						isActiveRow &&
						!s.completed &&
						prevCompleted?.rir === 0 &&
						(coachingOptions?.targetRir ?? 2) >= 1.5 &&
						s.weightKg > step;
					const showBumpChip =
						!showTrimChip &&
						isActiveRow &&
						!s.completed &&
						prevCompleted?.rir != null &&
						coachingOptions?.targetRir != null &&
						prevCompleted.rir >= coachingOptions.targetRir + 2;
					return (
						<div
							id={'work-' + s.id}
							key={s.id}
							onTouchStart={(e) => {
								if (
									!(e.target as HTMLElement).closest('input,button,select,textarea') &&
									!s.completed
								)
									touch({ id: s.id, x: e.touches[0].clientX, y: e.touches[0].clientY });
								else touch(undefined);
							}}
							onTouchEnd={(e) => {
								const v = e.changedTouches[0];
								if (
									swipe?.id === s.id &&
									v.clientX - swipe.x > 100 &&
									Math.abs(v.clientY - swipe.y) < 35 &&
									!s.completed
								) {
									onToggleCompleteSet(s.id);
									if (p.vibrate) navigator.vibrate?.(40);
								}
								touch(undefined);
							}}
							className={`rounded-xl border p-2.5 space-y-2 transition ${
								s.completed
									? 'bg-emerald-950/25 border-emerald-500/40'
									: isActiveRow
										? 'bg-zinc-950/90 border-emerald-500/35'
										: 'bg-zinc-950/70 border-zinc-800/90'
							}`}
						>
							{completedCount > 0 && isActiveRow && (
								<div className="copy-strip">
									<button
										type="button"
										className="primary"
										aria-label="Copy last completed set to next"
										onClick={() => onRepeat('last', 0)}
									>
										Copy {copied?.weightKg}×{copied?.reps}
									</button>
									<button type="button" onClick={() => onRepeat('last', -1)}>
										−1r
									</button>
									<button type="button" onClick={() => onRepeat('last', -2)}>
										−2r
									</button>
									<button type="button" onClick={() => onRepeat('first', 0)}>
										#1
									</button>
									<button type="button" onClick={onOpenSwap}>
										Swap
									</button>
								</div>
							)}
							{(showTrimChip || showBumpChip || hasCoachedGoal) && (
								<div className="flex flex-wrap items-center gap-1.5">
									{hasCoachedGoal && (
										<button
											type="button"
											onClick={() => {
												if (!goalLoaded) {
													onUpdateSet(s.id, {
														weightKg: setPlan.weight,
														reps: setPlan.reps,
													});
												}
											}}
											className={`h-6 px-2 rounded-md text-[10px] font-bold border tabular-nums transition ${
												goalLoaded
													? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
													: 'bg-zinc-900 border-emerald-500/35 text-emerald-200 hover:bg-emerald-500/15'
											}`}
										>
											Goal: {setPlan.weight}×{setPlan.reps}
											{coachingOptions?.targetRir != null
												? ` @ ${coachingOptions.targetRir} RIR`
												: ''}
										</button>
									)}
									{showTrimChip && (
										<button
											type="button"
											onClick={() =>
												onUpdateSet(s.id, {
													weightKg: Math.max(0, +(s.weightKg - step).toFixed(2)),
												})
											}
											className="h-6 px-2 rounded-md text-[10px] font-bold border bg-amber-500/15 border-amber-500/40 text-amber-200 hover:bg-amber-500/25 transition"
										>
											Hit 0 RIR · Trim −{step} kg
										</button>
									)}
									{showBumpChip && (
										<button
											type="button"
											onClick={() =>
												onUpdateSet(s.id, {
													weightKg: +(s.weightKg + step).toFixed(2),
												})
											}
											className="h-6 px-2 rounded-md text-[10px] font-bold border bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25 transition"
										>
											Light ({prevCompleted!.rir} RIR) · Bump +{step} kg
										</button>
									)}
								</div>
							)}
							<div className="flex items-center justify-between gap-2 text-xs">
								<div className="flex items-center gap-2 min-w-0">
									<span className="w-6 h-6 rounded-md bg-zinc-800 text-zinc-200 font-bold flex items-center justify-center tabular-nums shrink-0">
										{s.setNumber}
									</span>
									{s.lastWeightKg !== null && s.lastReps !== null ? (
										<span className="text-zinc-500 tabular-nums truncate">
											Last: {s.lastWeightKg}×{s.lastReps}
										</span>
									) : (
										<span className="text-zinc-600">No prior log</span>
									)}
									{s.actualRestSec !== null && (
										<span className="text-zinc-400 tabular-nums">• Rest {s.actualRestSec}s</span>
									)}
								</div>

								<div className="flex items-center gap-1.5 shrink-0">
									<button
										type="button"
										onClick={() => setExpandedConfigSetId(showConfig ? null : s.id)}
										className={`h-6 px-2 rounded-md text-[10px] font-semibold border transition ${
											isCustomConfig || showConfig
												? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
												: 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
										}`}
									>
										{kindVal} · {sideVal} ▾
									</button>
									<button
										type="button"
										onClick={() => setExpandedNoteSetId(expandedNoteSetId === s.id ? null : s.id)}
										className="p-1 text-zinc-500 hover:text-zinc-200"
										aria-label="Toggle set note"
									>
										<MessageSquare className="w-3.5 h-3.5" />
									</button>
								</div>
							</div>

							<div className="flex items-center gap-2">
								{/* Weight Stepper */}
								<div className="flex-1 min-w-0">
									<div className="text-[10px] uppercase tracking-wider text-zinc-500 mb-0.5">
										Weight (kg)
									</div>
									<div className="flex items-center h-11 rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden">
										<button
											type="button"
											onClick={() =>
												onUpdateSet(s.id, {
													weightKg: Math.max(0, Math.round((s.weightKg - step) * 100) / 100),
												})
											}
											className="w-9 h-full flex items-center justify-center text-zinc-300 hover:bg-zinc-800 active:bg-zinc-700"
											disabled={s.completed}
											aria-label="Decrease weight"
										>
											<Minus className="w-3.5 h-3.5" />
										</button>
										<SetInput
											type="number"
											inputMode="decimal"
											step="0.01"
											aria-label="Weight in kg"
											onFocus={(e) => e.currentTarget.select()}
											value={s.weightKg}
											disabled={s.completed}
											onChange={(e) =>
												onUpdateSet(s.id, {
													weightKg: Math.max(0, Number(e.target.value) || 0),
												})
											}
											className="w-full min-w-0 bg-transparent text-center text-base font-bold tabular-nums text-zinc-50 focus:outline-none"
										/>
										<button
											type="button"
											onClick={() =>
												onUpdateSet(s.id, {
													weightKg: Math.round((s.weightKg + step) * 100) / 100,
												})
											}
											className="w-9 h-full flex items-center justify-center text-zinc-300 hover:bg-zinc-800 active:bg-zinc-700"
											disabled={s.completed}
											aria-label="Increase weight"
										>
											<Plus className="w-3.5 h-3.5" />
										</button>
									</div>
								</div>

								{/* Reps Stepper */}
								<div className="flex-1 min-w-0">
									<div className="text-[10px] uppercase tracking-wider text-zinc-500 mb-0.5">
										Reps
									</div>
									<div className="flex items-center h-11 rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden">
										<button
											type="button"
											onClick={() =>
												onUpdateSet(s.id, {
													reps: Math.max(0, s.reps - 1),
												})
											}
											className="w-9 h-full flex items-center justify-center text-zinc-300 hover:bg-zinc-800 active:bg-zinc-700"
											disabled={s.completed}
											aria-label="Decrease reps"
										>
											<Minus className="w-3.5 h-3.5" />
										</button>
										<SetInput
											type="number"
											inputMode="numeric"
											aria-label="Reps"
											onFocus={(e) => e.currentTarget.select()}
											value={s.reps}
											disabled={s.completed}
											onChange={(e) =>
												onUpdateSet(s.id, {
													reps: Math.max(0, Math.round(Number(e.target.value) || 0)),
												})
											}
											className="w-full min-w-0 bg-transparent text-center text-base font-bold tabular-nums text-zinc-50 focus:outline-none"
										/>
										<button
											type="button"
											onClick={() =>
												onUpdateSet(s.id, {
													reps: s.reps + 1,
												})
											}
											className="w-9 h-full flex items-center justify-center text-zinc-300 hover:bg-zinc-800 active:bg-zinc-700"
											disabled={s.completed}
											aria-label="Increase reps"
										>
											<Plus className="w-3.5 h-3.5" />
										</button>
									</div>
								</div>

								{/* Big Thumb-Friendly Complete Button */}
								<div className="pt-4 shrink-0">
									<button
										type="button"
										onClick={() => onToggleCompleteSet(s.id)}
										aria-label={s.completed ? 'Mark set incomplete' : 'Complete set'}
										className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold transition active:scale-95 ${
											s.completed
												? 'bg-emerald-500 text-zinc-950 shadow-lg shadow-emerald-500/25'
												: 'bg-zinc-800 hover:bg-emerald-500/20 text-zinc-300 border border-zinc-700'
										}`}
									>
										<Check className="w-6 h-6 stroke-[2.5]" />
									</button>
								</div>
							</div>

							{(isActiveRow || s.completed) && (
								<div className="flex items-center gap-2 pt-0.5">
									<span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0 w-7">
										RIR
									</span>
									<div className="rir-pills flex-1">
										{RIR_CHOICES.map((val) => {
											const active =
												val === 4 ? s.rir != null && s.rir >= 4 : s.rir === val;
											const isTarget =
												coachingOptions?.targetRir != null &&
												Math.round(coachingOptions.targetRir) === val;
											return (
												<button
													key={val}
													type="button"
													data-target={isTarget ? 'true' : undefined}
													aria-pressed={active}
													onClick={() =>
														onUpdateSet(s.id, {
															rir: active ? null : val,
														})
													}
												>
													{val === 4 ? '4+' : val}
												</button>
											);
										})}
									</div>
								</div>
							)}

							{showConfig && (
								<div className="set-config">
									<select
										aria-label="Set type"
										disabled={s.completed}
										value={kindVal}
										onChange={(e) => onUpdateSet(s.id, { kind: e.target.value })}
									>
										{['Working', 'Top set', 'Back-off', 'Drop', 'Rest-pause'].map((k) => (
											<option key={k}>{k}</option>
										))}
									</select>
									<select
										aria-label="Side"
										disabled={s.completed}
										value={sideVal}
										onChange={(e) => onUpdateSet(s.id, { side: e.target.value })}
									>
										{['Both', 'Left', 'Right'].map((k) => (
											<option key={k}>{k}</option>
										))}
									</select>
								</div>
							)}
							{showNote && (
								<div className="private flex gap-2 pt-1">
									<input
										type="number"
										inputMode="decimal"
										step="0.5"
										aria-label="Reps in reserve"
										onFocus={(e) => e.currentTarget.select()}
										min={0}
										max={10}
										placeholder="RIR"
										value={s.rir ?? ''}
										onChange={(e) =>
											onUpdateSet(s.id, {
												rir:
													e.target.value === ''
														? null
														: Math.max(0, Math.min(10, Number(e.target.value))),
											})
										}
										className="w-16 h-9 px-2 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-center tabular-nums focus:outline-none focus:border-emerald-500"
									/>
									<input
										type="text"
										placeholder="Set note (e.g., shoulder tight)"
										value={s.note}
										onChange={(e) => onUpdateSet(s.id, { note: e.target.value })}
										className="flex-1 h-9 px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs focus:outline-none focus:border-emerald-500"
									/>
								</div>
							)}
						</div>
					);
				})}
			</div>

			{allDone && onStimulusFeedback && (
				<div className="rounded-xl bg-zinc-950 border border-zinc-800 p-2.5 space-y-2 text-xs">
					<div className="font-semibold text-zinc-200 flex items-center gap-1.5">
						<Flame className="w-3.5 h-3.5 text-emerald-400" />
						Post-exercise check
					</div>
					<div className="grid grid-cols-2 gap-2">
						<div className="space-y-1">
							<span className="text-[10px] uppercase tracking-wider text-zinc-500">Pump</span>
							<div className="flex gap-1">
								{(
									[
										{ val: 1, label: 'Low' },
										{ val: 2, label: 'Good' },
										{ val: 3, label: 'High' },
									] as const
								).map(({ val, label }) => {
									const curJoints = (savedStim?.joints ?? 3) as 1 | 2 | 3;
									return (
										<button
											key={val}
											type="button"
											aria-pressed={savedStim?.pump === val}
											onClick={() => onStimulusFeedback(val, curJoints)}
											className={`flex-1 h-7 rounded-md text-[10px] font-bold border transition ${
												savedStim?.pump === val
													? 'bg-emerald-500 border-emerald-400 text-zinc-950'
													: 'bg-zinc-900 border-zinc-800 text-zinc-400'
											}`}
										>
											{label}
										</button>
									);
								})}
							</div>
						</div>
						<div className="space-y-1">
							<span className="text-[10px] uppercase tracking-wider text-zinc-500">Joints</span>
							<div className="flex gap-1">
								{(
									[
										{ val: 3, label: 'Great' },
										{ val: 2, label: 'Tight' },
										{ val: 1, label: 'Pain' },
									] as const
								).map(({ val, label }) => {
									const curPump = (savedStim?.pump ?? 2) as 1 | 2 | 3;
									return (
										<button
											key={val}
											type="button"
											aria-pressed={savedStim?.joints === val}
											onClick={() => onStimulusFeedback(curPump, val)}
											className={`flex-1 h-7 rounded-md text-[10px] font-bold border transition ${
												savedStim?.joints === val
													? val === 1
														? 'bg-red-500 border-red-400 text-zinc-950'
														: val === 2
															? 'bg-amber-400 border-amber-300 text-zinc-950'
															: 'bg-emerald-500 border-emerald-400 text-zinc-950'
													: 'bg-zinc-900 border-zinc-800 text-zinc-400'
											}`}
										>
											{label}
										</button>
									);
								})}
							</div>
						</div>
					</div>
				</div>
			)}

			<div
				className={`grid gap-2 ${
					onGenerateWarmups && warmups.length === 0 && (exercise.sets[0]?.weightKg ?? 0) >= 20
						? 'grid-cols-3'
						: 'grid-cols-2'
				}`}
			>
				{onGenerateWarmups && warmups.length === 0 && (exercise.sets[0]?.weightKg ?? 0) >= 20 && (
					<button
						type="button"
						onClick={onGenerateWarmups}
						className="h-10 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-emerald-300 inline-flex items-center justify-center gap-1 transition"
					>
						<Plus className="w-3.5 h-3.5" />
						Ramp
					</button>
				)}
				<button
					type="button"
					onClick={onAddFeeler}
					className="h-10 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-amber-300 inline-flex items-center justify-center gap-1.5 transition"
				>
					<Plus className="w-3.5 h-3.5" />
					Feeler (60s)
				</button>
				<button
					type="button"
					onClick={onAddSet}
					className="h-10 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-300 inline-flex items-center justify-center gap-1.5 transition"
				>
					<Plus className="w-3.5 h-3.5 text-emerald-400" />
					Add Set
				</button>
			</div>
		</section>
	);
}
