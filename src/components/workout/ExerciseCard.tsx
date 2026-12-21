import { focusFor } from '../../lib/alternatives';
import { type ComponentProps, useState } from 'react';
import { ArrowLeftRight, Check, Clock, MessageSquare, Minus, Plus } from 'lucide-react';
import { Equipment, Target } from './LiftTools';
import { gear, type Profile } from '../../lib/athlete';
import { personalBest } from '../../lib/planner';
import type { ActiveExerciseDraft, ActiveSetDraft, WorkoutSet } from '../../types/domain';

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
	onRamp: (id: string, text: string) => void;
	history: WorkoutSet[];
	step: number;
	onRepeat: (source: 'first' | 'last', delta: number) => void;
	exercise: ActiveExerciseDraft;
	onOpenSwap: () => void;
	onUpdateSet: (setId: string, patch: Partial<ActiveSetDraft>) => void;
	onToggleCompleteSet: (setId: string) => void;
	onToggleWarmup: (warmupId: string) => void;
	onAddFeeler: () => void;
	onAddSet: () => void;
}

export function ExerciseCard({
	uid,
	p,
	light,
	onRamp,
	history,
	step,
	onRepeat,
	exercise,
	onOpenSwap,
	onUpdateSet,
	onToggleCompleteSet,
	onToggleWarmup,
	onAddFeeler,
	onAddSet,
}: ExerciseCardProps) {
	const [swipe, touch] = useState<{ id: string; x: number; y: number }>();
	const [expandedNoteSetId, setExpandedNoteSetId] = useState<string | null>(null);
	const focus = focusFor(exercise.exerciseName);
	const copied = exercise.sets.filter((s) => s.completed).at(-1);
	const completedCount = exercise.sets.filter((s) => s.completed).length;
	const record = personalBest(exercise, history);
	const info = gear(p, exercise.exerciseName);
	const last = history.filter((s) => s.session_id === history[0]?.session_id);
	const warmups = exercise.warmups ?? [];

	return (
		<section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 space-y-3">
			{/* Card Header */}
			<div className="flex items-start justify-between gap-2">
				<div className="min-w-0">
					<h3 className="font-bold text-base leading-snug text-zinc-50">{exercise.exerciseName}</h3>
					<div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-zinc-400 tabular-nums">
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
					</div>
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
			{p.simple && <p className="fine">Swipe right across the set header to complete</p>}
			{info.cue && <p className="fine private">{info.cue}</p>}
			{!info.available && <p className="fine">Unavailable here · consider a swap.</p>}
			<Target
				p={p}
				exercise={exercise}
				history={history}
				step={step}
				light={light}
				apply={(id, weightKg, reps) => onUpdateSet(id, { weightKg, reps })}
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
												onClick={() => {
													const value = prompt('Warm-up load and reps', w.prescription);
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
				{exercise.sets.map((s) => {
					const showNote = expandedNoteSetId === s.id || s.note.trim().length > 0;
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
									: 'bg-zinc-950/70 border-zinc-800/90'
							}`}
						>
							{completedCount > 0 && exercise.sets.find((v) => !v.completed)?.id === s.id && (
								<div className="copy-box">
									<button
										className="link carry-set"
										aria-label="Copy last completed set to next"
										onClick={() => onRepeat('last', 0)}
									>
										Copy previous · {copied?.weightKg} kg × {copied?.reps}
									</button>
									<div className="line">
										<button onClick={() => onRepeat('first', 0)}>Copy first</button>
										<button onClick={() => onRepeat('last', -1)}>Prev −1 rep</button>
										<button onClick={() => onRepeat('last', -2)}>Prev −2</button>
									</div>
									<button className="link" onClick={onOpenSwap}>
										Switch variation · {exercise.sets.length - completedCount} left
									</button>
								</div>
							)}
							<div className="flex items-center justify-between gap-2 text-xs">
								<div className="flex items-center gap-2 min-w-0">
									<span className="w-6 h-6 rounded-md bg-zinc-800 text-zinc-200 font-bold flex items-center justify-center tabular-nums">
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

								<button
									type="button"
									onClick={() => setExpandedNoteSetId(expandedNoteSetId === s.id ? null : s.id)}
									className="p-1 text-zinc-500 hover:text-zinc-200"
									aria-label="Toggle set note"
								>
									<MessageSquare className="w-3.5 h-3.5" />
								</button>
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

							<div className="set-config">
								<select
									aria-label="Set type"
									disabled={s.completed}
									value={s.kind || 'Working'}
									onChange={(e) => onUpdateSet(s.id, { kind: e.target.value })}
								>
									{['Working', 'Top set', 'Back-off', 'Drop', 'Rest-pause'].map((k) => (
										<option key={k}>{k}</option>
									))}
								</select>
								<select
									aria-label="Side"
									disabled={s.completed}
									value={s.side || 'Both'}
									onChange={(e) => onUpdateSet(s.id, { side: e.target.value })}
								>
									{['Both', 'Left', 'Right'].map((k) => (
										<option key={k}>{k}</option>
									))}
								</select>
							</div>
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

			<div className="grid grid-cols-2 gap-2">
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
