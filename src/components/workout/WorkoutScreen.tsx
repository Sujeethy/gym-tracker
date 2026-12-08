import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
	CheckCircle2,
	ChevronRight,
	Dumbbell,
	Layers,
	Play,
	Sparkles,
	Trash2,
} from 'lucide-react';
import { unlockAudio } from '../../lib/audio';
import { db, getLastSetsForExercise } from '../../lib/db';
import { loadMyProgramIntoDb } from '../../lib/programLoader';
import { computeElapsedSec, computeSessionSummary, formatMmSs } from '../../lib/restMath';
import { enqueueMutation } from '../../lib/sync';
import { parseWarmupsFromNotes } from '../../lib/warmups';
import { useRestTimer } from '../../hooks/useRestTimer';
import type {
	ActiveExerciseDraft,
	ActiveSetDraft,
	ActiveWarmupDraft,
	ActiveWorkoutSession,
	Split,
	SplitExercise,
	SwapReason,
	WorkoutSession,
	WorkoutSet,
} from '../../types/domain';
import { ExerciseCard } from './ExerciseCard';
import { RestTimerBar } from './RestTimerBar';
import { SessionSummaryModal } from './SessionSummaryModal';
import { SwapSheet } from './SwapSheet';

interface WorkoutScreenProps {
	userId: string;
	onGoToSplits: () => void;
	onTriggerSync: () => void;
	onRestBarVisibleChange: (visible: boolean) => void;
	onActiveWorkoutChange: (active: boolean) => void;
}

export function WorkoutScreen({
	userId,
	onGoToSplits,
	onTriggerSync,
	onRestBarVisibleChange,
	onActiveWorkoutChange,
}: WorkoutScreenProps) {
	const activeSession = useLiveQuery(() => db.activeSession.get('current'), []);
	const splits = useLiveQuery(
		() =>
			db.splits
				.where('user_id')
				.equals(userId)
				.filter((s) => s.is_active)
				.sortBy('sort_order'),
		[userId],
		[]
	);
	const allExercises = useLiveQuery(
		() =>
			db.splitExercises
				.where('user_id')
				.equals(userId)
				.filter((e) => e.is_active)
				.sortBy('sort_order'),
		[userId],
		[]
	);

	const [swapTargetId, setSwapTargetId] = useState<string | null>(null);
	const [showSummary, setShowSummary] = useState(false);
	const [confirmDiscard, setConfirmDiscard] = useState(false);
	const [workoutElapsedTick, setWorkoutElapsedTick] = useState(() => Date.now());

	const markAlerted = useCallback(async () => {
		const cur = await db.activeSession.get('current');
		if (!cur) return;
		await db.activeSession.put({
			...cur,
			restTimer: { ...cur.restTimer, alerted: true },
		});
	}, []);

	const restTimerView = useRestTimer(activeSession?.restTimer, markAlerted);

	useEffect(() => {
		onRestBarVisibleChange(restTimerView.active);
	}, [restTimerView.active, onRestBarVisibleChange]);

	useEffect(() => {
		onActiveWorkoutChange(Boolean(activeSession));
	}, [activeSession, onActiveWorkoutChange]);

	// Keep top workout duration display current from startedAt timestamp
	useEffect(() => {
		if (!activeSession) return;
		const id = window.setInterval(() => setWorkoutElapsedTick(Date.now()), 1000);
		const onVis = () => {
			if (document.visibilityState === 'visible') setWorkoutElapsedTick(Date.now());
		};
		document.addEventListener('visibilitychange', onVis);
		return () => {
			window.clearInterval(id);
			document.removeEventListener('visibilitychange', onVis);
		};
	}, [activeSession]);

	async function buildDraftSetsForExercise(
		exerciseName: string,
		targetSets: number
	): Promise<ActiveSetDraft[]> {
		const lastSets = await getLastSetsForExercise(userId, exerciseName);
		const defaultWeight = lastSets[0]?.weight_kg ?? 0;
		const defaultReps = lastSets[0]?.reps ?? 10;

		return Array.from({ length: Math.max(1, targetSets) }, (_, idx) => {
			const prev = lastSets[idx] ?? lastSets[lastSets.length - 1];
			return {
				id: crypto.randomUUID(),
				setNumber: idx + 1,
				weightKg: prev?.weight_kg ?? defaultWeight,
				reps: prev?.reps ?? defaultReps,
				rir: null,
				lastWeightKg: prev?.weight_kg ?? null,
				lastReps: prev?.reps ?? null,
				completed: false,
				completedAt: null,
				actualRestSec: null,
				note: '',
			};
		});
	}

	async function handleStartSplit(split: Split) {
		const splitExs = allExercises
			.filter((e) => e.split_id === split.id)
			.sort((a, b) => a.sort_order - b.sort_order);

		const exerciseDrafts: ActiveExerciseDraft[] = await Promise.all(
			splitExs.map(async (ex) => {
				const parsed = parseWarmupsFromNotes(ex.notes);
				const warmups: ActiveWarmupDraft[] = parsed.warmups.map((w) => ({
					id: crypto.randomUUID(),
					label: w.label,
					prescription: w.prescription,
					targetRestSec: w.targetRestSec,
					completed: false,
					completedAt: null,
				}));

				return {
					id: crypto.randomUUID(),
					splitExerciseId: ex.id,
					exerciseName: ex.name,
					plannedExerciseName: ex.name,
					targetSets: ex.target_sets,
					targetRepRange: ex.target_rep_range,
					targetRestSec: ex.target_rest_sec,
					backups: ex.backups,
					notes: parsed.cleanNotes,
					swappedFor: null,
					swapReason: null,
					warmups,
					sets: await buildDraftSetsForExercise(ex.name, ex.target_sets),
				};
			})
		);

		const session: ActiveWorkoutSession = {
			id: 'current',
			sessionId: crypto.randomUUID(),
			userId,
			splitId: split.id,
			splitName: split.name,
			startedAt: new Date().toISOString(),
			exercises: exerciseDrafts,
			restTimer: {
				startedAt: null,
				targetSec: 120,
				exerciseName: '',
				alerted: false,
				muted: false,
			},
		};

		await db.activeSession.put(session);
	}

	async function handleLoadMyProgram() {
		await loadMyProgramIntoDb(userId);
		onTriggerSync();
	}

	async function handleUpdateSet(
		exerciseDraftId: string,
		setId: string,
		patch: Partial<ActiveSetDraft>
	) {
		if (!activeSession) return;
		const next: ActiveWorkoutSession = {
			...activeSession,
			exercises: activeSession.exercises.map((ex) =>
				ex.id === exerciseDraftId
					? {
							...ex,
							sets: ex.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)),
						}
					: ex
			),
		};
		await db.activeSession.put(next);
	}

	async function handleToggleCompleteSet(exerciseDraftId: string, setId: string) {
		if (!activeSession) return;
		const nowMs = Date.now();
		const nowIso = new Date(nowMs).toISOString();

		const targetEx = activeSession.exercises.find((e) => e.id === exerciseDraftId);
		const targetSet = targetEx?.sets.find((s) => s.id === setId);
		if (!targetEx || !targetSet) return;

		const markingDone = !targetSet.completed;
		if (markingDone) {
			unlockAudio();
		}

		// Silent logging: capture actual_rest_sec from running working-set rest timer
		// (skip capturing feeler/warm-up rest onto Working Set 1 so drift stays accurate)
		const capturedRestSec =
			markingDone &&
			activeSession.restTimer.startedAt !== null &&
			!activeSession.restTimer.isWarmup
				? computeElapsedSec(activeSession.restTimer.startedAt, nowMs)
				: null;

		const nextExercises = activeSession.exercises.map((ex) => {
			if (ex.id !== exerciseDraftId) return ex;
			return {
				...ex,
				sets: ex.sets.map((s) => {
					if (s.id !== setId) return s;
					return {
						...s,
						completed: markingDone,
						completedAt: markingDone ? nowIso : null,
						actualRestSec: markingDone ? capturedRestSec : null,
					};
				}),
			};
		});

		const nextTimer = markingDone
			? {
					startedAt: nowMs,
					targetSec: targetEx.targetRestSec,
					exerciseName: targetEx.exerciseName,
					alerted: false,
					muted: activeSession.restTimer.muted,
					isWarmup: false,
				}
			: activeSession.restTimer;

		await db.activeSession.put({
			...activeSession,
			exercises: nextExercises,
			restTimer: nextTimer,
		});
	}

	async function handleToggleCompleteWarmup(exerciseDraftId: string, warmupId: string) {
		if (!activeSession) return;
		const nowMs = Date.now();
		const nowIso = new Date(nowMs).toISOString();

		const targetEx = activeSession.exercises.find((e) => e.id === exerciseDraftId);
		const targetWarmup = (targetEx?.warmups ?? []).find((w) => w.id === warmupId);
		if (!targetEx || !targetWarmup) return;

		const markingDone = !targetWarmup.completed;
		if (markingDone) {
			unlockAudio();
		}

		const nextExercises = activeSession.exercises.map((ex) => {
			if (ex.id !== exerciseDraftId) return ex;
			return {
				...ex,
				warmups: (ex.warmups ?? []).map((w) =>
					w.id === warmupId
						? { ...w, completed: markingDone, completedAt: markingDone ? nowIso : null }
						: w
				),
			};
		});

		const nextTimer = markingDone
			? {
					startedAt: nowMs,
					targetSec: targetWarmup.targetRestSec,
					exerciseName: `${targetWarmup.label} • ${targetEx.exerciseName}`,
					alerted: false,
					muted: activeSession.restTimer.muted,
					isWarmup: true,
				}
			: activeSession.restTimer;

		await db.activeSession.put({
			...activeSession,
			exercises: nextExercises,
			restTimer: nextTimer,
		});
	}

	async function handleAddFeeler(exerciseDraftId: string) {
		if (!activeSession) return;
		const nextExercises = activeSession.exercises.map((ex) => {
			if (ex.id !== exerciseDraftId) return ex;
			const existing = ex.warmups ?? [];
			const newFeeler: ActiveWarmupDraft = {
				id: crypto.randomUUID(),
				label: 'Feeler',
				prescription: 'Light feeler set',
				targetRestSec: 60,
				completed: false,
				completedAt: null,
			};
			return { ...ex, warmups: [...existing, newFeeler] };
		});

		await db.activeSession.put({
			...activeSession,
			exercises: nextExercises,
		});
	}

	async function handleAddSet(exerciseDraftId: string) {
		if (!activeSession) return;
		const nextExercises = activeSession.exercises.map((ex) => {
			if (ex.id !== exerciseDraftId) return ex;
			const last = ex.sets[ex.sets.length - 1];
			const newSet: ActiveSetDraft = {
				id: crypto.randomUUID(),
				setNumber: ex.sets.length + 1,
				weightKg: last?.weightKg ?? 0,
				reps: last?.reps ?? 10,
				rir: null,
				lastWeightKg: last?.lastWeightKg ?? null,
				lastReps: last?.lastReps ?? null,
				completed: false,
				completedAt: null,
				actualRestSec: null,
				note: '',
			};
			return { ...ex, sets: [...ex.sets, newSet] };
		});

		await db.activeSession.put({
			...activeSession,
			exercises: nextExercises,
		});
	}

	async function performSwap(
		exerciseDraftId: string,
		newName: string,
		reason: SwapReason | null,
		permanent: boolean
	) {
		if (!activeSession) return;
		const targetEx = activeSession.exercises.find((e) => e.id === exerciseDraftId);
		if (!targetEx) return;

		const lastSets = await getLastSetsForExercise(userId, newName);

		const nextExercises = activeSession.exercises.map((ex) => {
			if (ex.id !== exerciseDraftId) return ex;
			return {
				...ex,
				exerciseName: newName,
				swappedFor: permanent ? null : ex.swappedFor ?? ex.plannedExerciseName,
				swapReason: permanent ? null : reason,
				sets: ex.sets.map((s, idx) => {
					if (s.completed) return s;
					const prev = lastSets[idx] ?? lastSets[lastSets.length - 1];
					return {
						...s,
						weightKg: prev?.weight_kg ?? s.weightKg,
						reps: prev?.reps ?? s.reps,
						lastWeightKg: prev?.weight_kg ?? null,
						lastReps: prev?.reps ?? null,
					};
				}),
			};
		});

		await db.activeSession.put({
			...activeSession,
			exercises: nextExercises,
		});

		if (permanent && targetEx.splitExerciseId) {
			const existingSplitEx = await db.splitExercises.get(targetEx.splitExerciseId);
			if (existingSplitEx) {
				const oldName = existingSplitEx.name;
				const nextBackups = existingSplitEx.backups.filter(
					(b) => b.toLowerCase() !== newName.toLowerCase()
				);
				if (
					oldName.toLowerCase() !== newName.toLowerCase() &&
					!nextBackups.some((b) => b.toLowerCase() === oldName.toLowerCase())
				) {
					nextBackups.unshift(oldName);
				}

				const updatedSplitEx: SplitExercise = {
					...existingSplitEx,
					name: newName,
					backups: nextBackups,
				};
				await db.splitExercises.put(updatedSplitEx);
				await enqueueMutation('upsert', 'split_exercises', updatedSplitEx.id, {
					...updatedSplitEx,
				});
				onTriggerSync();
			}
		}

		setSwapTargetId(null);
	}

	async function handleFinishWorkout(sessionNote: string) {
		if (!activeSession) return;
		const endedAtIso = new Date().toISOString();
		const summary = computeSessionSummary(
			activeSession.startedAt,
			endedAtIso,
			activeSession.exercises
		);

		const sessionRecord: WorkoutSession = {
			id: activeSession.sessionId,
			user_id: userId,
			split_id: activeSession.splitId,
			split_name: activeSession.splitName,
			started_at: activeSession.startedAt,
			ended_at: endedAtIso,
			total_duration_sec: summary.totalDurationSec,
			total_rest_drift_sec: summary.totalRestDriftSec,
			session_note: sessionNote,
			synced_at: null,
		};

		const setRecords: WorkoutSet[] = [];
		for (const ex of activeSession.exercises) {
			let setNum = 1;
			for (const s of ex.sets) {
				if (!s.completed) continue;
				setRecords.push({
					id: s.id,
					user_id: userId,
					session_id: activeSession.sessionId,
					exercise_name: ex.exerciseName,
					set_number: setNum++,
					weight_kg: s.weightKg,
					reps: s.reps,
					rir: s.rir,
					target_rest_sec: ex.targetRestSec,
					actual_rest_sec: s.actualRestSec,
					swapped_for: ex.swappedFor,
					swap_reason: ex.swapReason,
					note: s.note.trim() || null,
					completed_at: s.completedAt ?? endedAtIso,
				});
			}
		}

		await db.transaction(
			'rw',
			db.workoutSessions,
			db.workoutSets,
			db.activeSession,
			db.syncQueue,
			async () => {
				await db.workoutSessions.put(sessionRecord);
				await db.workoutSets.bulkPut(setRecords);
				await enqueueMutation('upsert', 'workout_sessions', sessionRecord.id, {
					...sessionRecord,
				});
				for (const ws of setRecords) {
					await enqueueMutation('upsert', 'workout_sets', ws.id, { ...ws });
				}
				await db.activeSession.delete('current');
			}
		);

		setShowSummary(false);
		onTriggerSync();
	}

	async function handleDiscardWorkout() {
		await db.activeSession.delete('current');
		setConfirmDiscard(false);
	}

	const swapTarget = activeSession?.exercises.find((e) => e.id === swapTargetId) ?? null;

	// Split Picker View when no workout is active
	if (!activeSession) {
		return (
			<div className="space-y-5">
				<div>
					<h1 className="text-xl font-bold tracking-tight">Start Workout</h1>
					<p className="text-xs text-zinc-400">
						Weights &amp; reps prefill automatically from your last session
					</p>
				</div>

				{splits.length === 0 ? (
					<div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-center space-y-4">
						<div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
							<Dumbbell className="w-6 h-6 text-emerald-400" />
						</div>
						<div className="space-y-1">
							<h2 className="font-semibold text-base">Ready to Lift?</h2>
							<p className="text-xs text-zinc-400">
								Load your 5-day split (Days 1, 2, 4, 5, 6) with your latest logged
								weights &amp; reps, or build splits manually.
							</p>
						</div>
						<div className="space-y-2">
							<button
								type="button"
								onClick={() => void handleLoadMyProgram()}
								className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold inline-flex items-center justify-center gap-2 transition"
							>
								<Sparkles className="w-4 h-4" />
								Load My 5-Day Program (with Latest Logs)
							</button>
							<button
								type="button"
								onClick={onGoToSplits}
								className="w-full h-11 rounded-xl bg-zinc-800 text-zinc-200 text-sm font-medium inline-flex items-center justify-center gap-2"
							>
								<Layers className="w-4 h-4" />
								Open Split Editor
							</button>
						</div>
					</div>
				) : (
					<div className="space-y-3">
						{splits.map((split) => {
							const exList = allExercises.filter((e) => e.split_id === split.id);
							return (
								<button
									key={split.id}
									type="button"
									onClick={() => void handleStartSplit(split)}
									className="w-full bg-zinc-900 hover:bg-zinc-800/80 border border-zinc-800 rounded-2xl p-4 text-left flex items-center justify-between gap-3 active:scale-[0.99] transition"
								>
									<div className="min-w-0 space-y-1">
										<div className="flex items-center gap-2">
											<span className="font-bold text-lg text-zinc-50">
												{split.name}
											</span>
											<span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 text-xs tabular-nums">
												{exList.length} exercises
											</span>
										</div>
										<p className="text-xs text-zinc-400 truncate">
											{exList.length > 0
												? exList.map((e) => e.name).join(' • ')
												: 'No exercises yet — tap Splits to add'}
										</p>
									</div>
									<div className="w-11 h-11 rounded-xl bg-emerald-500 text-zinc-950 flex items-center justify-center shrink-0">
										<Play className="w-5 h-5 fill-current" />
									</div>
								</button>
							);
						})}
					</div>
				)}
			</div>
		);
	}

	const sessionElapsedSec = computeElapsedSec(
		new Date(activeSession.startedAt).getTime(),
		workoutElapsedTick
	);
	const totalCompletedSets = activeSession.exercises.reduce(
		(acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
		0
	);

	return (
		<div className="space-y-4">
			{/* Active Session Header */}
			<div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 flex items-center justify-between gap-2">
				<div className="min-w-0">
					<div className="flex items-center gap-2">
						<span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
						<h1 className="font-bold text-lg truncate">{activeSession.splitName}</h1>
					</div>
					<p className="text-xs text-zinc-400 tabular-nums mt-0.5">
						Elapsed {formatMmSs(sessionElapsedSec)} • {totalCompletedSets} sets logged
					</p>
				</div>

				<div className="flex items-center gap-2 shrink-0">
					<button
						type="button"
						onClick={() => setConfirmDiscard(true)}
						className="w-10 h-10 rounded-xl bg-zinc-800 hover:bg-red-500/20 text-zinc-400 hover:text-red-300 flex items-center justify-center transition"
						aria-label="Discard workout"
					>
						<Trash2 className="w-4 h-4" />
					</button>
					<button
						type="button"
						onClick={() => setShowSummary(true)}
						className="h-10 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm inline-flex items-center gap-1.5 active:scale-95 transition"
					>
						<CheckCircle2 className="w-4 h-4" />
						Finish
						<ChevronRight className="w-4 h-4 -ml-0.5" />
					</button>
				</div>
			</div>

			{confirmDiscard && (
				<div className="bg-red-950/60 border border-red-500/40 rounded-2xl p-3.5 flex items-center justify-between gap-3">
					<span className="text-xs text-red-200 font-medium">
						Discard active workout? Logged sets will be deleted.
					</span>
					<div className="flex gap-2 shrink-0">
						<button
							type="button"
							onClick={() => setConfirmDiscard(false)}
							className="px-3 py-1.5 rounded-lg bg-zinc-800 text-xs font-medium"
						>
							Keep
						</button>
						<button
							type="button"
							onClick={() => void handleDiscardWorkout()}
							className="px-3 py-1.5 rounded-lg bg-red-500 text-zinc-950 text-xs font-semibold"
						>
							Discard
						</button>
					</div>
				</div>
			)}

			{/* Exercise Cards */}
			<div className="space-y-3">
				{activeSession.exercises.map((ex) => (
					<ExerciseCard
						key={ex.id}
						exercise={ex}
						onOpenSwap={() => setSwapTargetId(ex.id)}
						onUpdateSet={(setId, patch) => void handleUpdateSet(ex.id, setId, patch)}
						onToggleCompleteSet={(setId) => void handleToggleCompleteSet(ex.id, setId)}
						onToggleWarmup={(warmupId) => void handleToggleCompleteWarmup(ex.id, warmupId)}
						onAddFeeler={() => void handleAddFeeler(ex.id)}
						onAddSet={() => void handleAddSet(ex.id)}
					/>
				))}
			</div>

			{/* Sticky Rest Timer Bar */}
			<RestTimerBar
				timer={restTimerView}
				onAdd30s={() => {
					void db.activeSession.put({
						...activeSession,
						restTimer: {
							...activeSession.restTimer,
							targetSec: activeSession.restTimer.targetSec + 30,
							alerted: false,
						},
					});
				}}
				onToggleMute={() => {
					void db.activeSession.put({
						...activeSession,
						restTimer: {
							...activeSession.restTimer,
							muted: !activeSession.restTimer.muted,
						},
					});
				}}
				onDismiss={() => {
					void db.activeSession.put({
						...activeSession,
						restTimer: {
							...activeSession.restTimer,
							startedAt: null,
							alerted: false,
						},
					});
				}}
			/>

			{swapTarget && (
				<SwapSheet
					exercise={swapTarget}
					onClose={() => setSwapTargetId(null)}
					onSwapTodayOnly={(newName, reason) =>
						performSwap(swapTarget.id, newName, reason, false)
					}
					onUpdateSplitPermanently={(newName, reason) =>
						performSwap(swapTarget.id, newName, reason, true)
					}
				/>
			)}

			{showSummary && (
				<SessionSummaryModal
					session={activeSession}
					onClose={() => setShowSummary(false)}
					onConfirmFinish={handleFinishWorkout}
				/>
			)}
		</div>
	);
}
