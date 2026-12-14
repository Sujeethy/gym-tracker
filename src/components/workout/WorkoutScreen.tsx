import { useMemo, useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, ChevronRight, Trash2 } from 'lucide-react';
import { unlockAudio } from '../../lib/audio';
import { db, getLastSetsForExercise } from '../../lib/db';
import { personalBest } from '../../lib/planner';
import { Dashboard } from './Dashboard';
import { PlateTool } from './Tools';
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
import { ConfirmDialog } from '../common/ConfirmDialog';

interface WorkoutScreenProps {
	onReview: () => void;
	userId: string;
	onGoToSplits: () => void;
	onTriggerSync: () => void;
	onRestBarVisibleChange: (visible: boolean) => void;
	onActiveWorkoutChange: (active: boolean) => void;
}

export function WorkoutScreen({
	userId,
	onReview,
	onGoToSplits,
	onTriggerSync,
	onRestBarVisibleChange,
	onActiveWorkoutChange,
}: WorkoutScreenProps) {
	const draft = useLiveQuery(async () => (await db.activeSession.get('current')) ?? null, []);
	const activeSession = draft?.userId === userId ? draft : null;
	const splits = useLiveQuery(
		() =>
			db.splits
				.where('user_id')
				.equals(userId)
				.filter((s) => s.is_active)
				.sortBy('sort_order'),
		[userId]
	);
	const allExercises = useLiveQuery(
		() =>
			db.splitExercises
				.where('user_id')
				.equals(userId)
				.filter((e) => e.is_active)
				.sortBy('sort_order'),
		[userId]
	);

	const [focus, setFocus] = useState<string | null>(null);
	const [step, setStep] = useState(() => Number(localStorage.getItem('step:' + userId)) || 2.5);
	const prior = useLiveQuery(
		() => db.workoutSets.where('user_id').equals(userId).reverse().sortBy('completed_at'),
		[userId],
		[]
	);
	const history = useMemo(() => {
		const byName = new Map<string, WorkoutSet[]>();
		for (const set of prior) {
			const key = set.exercise_name.toLowerCase().trim();
			if (!byName.has(key)) byName.set(key, []);
			byName.get(key)!.push(set);
		}
		return byName;
	}, [prior]);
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

	async function handleStartSplit(
		split: Split,
		splitExs: SplitExercise[],
		install: { splits: Split[]; exercises: SplitExercise[] } | null
	) {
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

		await db.transaction(
			'rw',
			db.splits,
			db.splitExercises,
			db.activeSession,
			db.syncQueue,
			async () => {
				if (await db.activeSession.get('current')) throw new Error('Active workout exists');
				if (install) {
					if (
						await db.splits
							.where('user_id')
							.equals(userId)
							.filter((s) => s.is_active)
							.count()
					)
						throw new Error('Program exists');
					for (const s of install.splits) {
						await db.splits.add(s);
						await enqueueMutation('upsert', 'splits', s.id, { ...s });
					}
					for (const e of install.exercises) {
						await db.splitExercises.add(e);
						await enqueueMutation('upsert', 'split_exercises', e.id, { ...e });
					}
				}
				await db.activeSession.add(session);
			}
		);
		if (install) onTriggerSync();
		window.scrollTo(0, 0);
	}

	async function handleUpdateSet(
		exerciseDraftId: string,
		setId: string,
		patch: Partial<ActiveSetDraft>
	) {
		if (!activeSession) return;
		// Merge rapid edits into the latest draft instead of writing a stale screen snapshot.
		await db.activeSession
			.where('id')
			.equals('current')
			.modify((draft) => {
				if (draft.sessionId !== activeSession.sessionId || draft.userId !== userId) return;
				const set = draft.exercises
					.find((ex) => ex.id === exerciseDraftId)
					?.sets.find((s) => s.id === setId);
				if (set) Object.assign(set, patch);
			});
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
			markingDone && activeSession.restTimer.startedAt !== null && !activeSession.restTimer.isWarmup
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

		const finished = targetEx.sets.filter((s) => s.completed);
		const nextExercises = activeSession.exercises.flatMap((ex): ActiveExerciseDraft[] => {
			if (ex.id !== exerciseDraftId) return [ex];
			const pending = ex.sets.filter((s) => !s.completed);
			// Completed work stays on the lift that was actually performed.
			const original: ActiveExerciseDraft[] = finished.length
				? [
						{
							...ex,
							id: crypto.randomUUID(),
							targetSets: finished.length,
							sets: finished,
							splitExerciseId: null,
						},
					]
				: [];
			if (!pending.length) return original;
			return [
				...original,
				{
					...ex,
					targetSets: pending.length,
					warmups: finished.length ? [] : ex.warmups,
					exerciseName: newName,
					swappedFor: permanent ? null : (ex.swappedFor ?? ex.plannedExerciseName),
					swapReason: permanent ? null : reason,
					sets: pending.map((s, idx) => {
						const prev = lastSets[idx] ?? lastSets[lastSets.length - 1];
						return {
							...s,
							setNumber: idx + 1,
							weightKg: prev?.weight_kg ?? s.weightKg,
							reps: prev?.reps ?? s.reps,
							lastWeightKg: prev?.weight_kg ?? null,
							lastReps: prev?.reps ?? null,
						};
					}),
				},
			];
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

		setFocus(null);
		setShowSummary(false);
		onTriggerSync();
	}

	async function handleDiscardWorkout() {
		await db.activeSession.delete('current');
		setFocus(null);
		setConfirmDiscard(false);
	}

	const swapTarget = activeSession?.exercises.find((e) => e.id === swapTargetId) ?? null;

	if (draft === undefined || !splits || !allExercises) return null;
	if (draft && !activeSession)
		return (
			<p>
				A workout is in progress under another account on this device. Switch back in History &amp;
				AI to resume it.
			</p>
		);
	if (!activeSession) {
		return (
			<Dashboard
				userId={userId}
				splits={splits}
				exercises={allExercises}
				start={handleStartSplit}
				edit={onGoToSplits}
				sync={onTriggerSync}
				review={onReview}
			/>
		);
	}

	const lifts = activeSession.exercises;
	const past = (ex: ActiveExerciseDraft) => history.get(ex.exerciseName.toLowerCase().trim()) ?? [];
	const records = lifts.filter((ex) => personalBest(ex, past(ex)));
	const total = lifts.reduce((n, ex) => n + ex.sets.length, 0);
	const index = lifts.findIndex((ex) => ex.id === focus);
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
						{formatMmSs(sessionElapsedSec)} elapsed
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

			<section className="session-nav">
				<div className="line">
					<b>
						{totalCompletedSets} / {total} sets
					</b>
					{records.length > 0 && (
						<span className="record">
							{records.length} PR{records.length === 1 ? '' : 's'}
						</span>
					)}
					<button
						disabled={!lifts.length}
						className="link"
						onClick={() =>
							setFocus(
								index >= 0
									? null
									: (lifts.find((e) => e.sets.some((s) => !s.completed)) ?? lifts[0]).id
							)
						}
					>
						{index >= 0 ? 'Show all' : 'Focus mode'}
					</button>
				</div>
				<div className="segments">
					{lifts.map((ex, i) => (
						<button
							key={ex.id}
							aria-label={'Focus ' + ex.exerciseName}
							aria-pressed={i === index}
							title={ex.exerciseName}
							onClick={() => setFocus(ex.id)}
						>
							<span
								style={{
									width: (100 * ex.sets.filter((s) => s.completed).length) / ex.sets.length + '%',
								}}
							/>
							{i + 1}
						</button>
					))}
				</div>
				{index >= 0 && (
					<div className="line">
						<button disabled={!index} onClick={() => setFocus(lifts[index - 1].id)}>
							Previous
						</button>
						<select
							aria-label="Exercise"
							value={focus ?? ''}
							onChange={(e) => setFocus(e.target.value)}
						>
							{lifts.map((ex, i) => (
								<option key={ex.id} value={ex.id}>
									{i + 1}. {ex.exerciseName}
								</option>
							))}
						</select>
						<button
							disabled={index === lifts.length - 1}
							onClick={() => setFocus(lifts[index + 1].id)}
						>
							Next
						</button>
					</div>
				)}
			</section>
			<div className="line text-sm text-zinc-400">
				<PlateTool initial={lifts[index]?.sets.find((s) => !s.completed)?.weightKg || 60} />
				<select
					className="step"
					aria-label="Weight increment"
					value={step}
					onChange={(e) => {
						setStep(+e.target.value);
						localStorage.setItem('step:' + userId, e.target.value);
					}}
				>
					{[0.25, 0.5, 1, 1.25, 2, 2.5, 5, 10].map((n) => (
						<option key={n} value={n}>
							±{n} kg
						</option>
					))}
				</select>
				<span>
					{activeSession.exercises
						.reduce(
							(sum, e) =>
								sum + e.sets.reduce((v, s) => v + (s.completed ? s.weightKg * s.reps : 0), 0),
							0
						)
						.toLocaleString()}{' '}
					kg lifted
				</span>
			</div>
			{/* Exercise Cards */}
			<div className="space-y-3">
				{(index >= 0 ? [lifts[index]] : lifts).map((ex) => (
					<ExerciseCard
						key={ex.id}
						exercise={ex}
						history={past(ex)}
						step={step}
						onRepeat={async () => {
							await db.activeSession
								.where('id')
								.equals('current')
								.modify((draft) => {
									if (draft.sessionId !== activeSession.sessionId) return;
									const row = draft.exercises.find((e) => e.id === ex.id);
									const last = row?.sets.filter((s) => s.completed).at(-1);
									const next = row?.sets.find((s) => !s.completed);
									if (last && next) {
										next.weightKg = last.weightKg;
										next.reps = last.reps;
									}
								});
						}}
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
					onSwapTodayOnly={(newName, reason) => performSwap(swapTarget.id, newName, reason, false)}
					onUpdateSplitPermanently={(newName, reason) =>
						performSwap(swapTarget.id, newName, reason, true)
					}
				/>
			)}

			{showSummary && (
				<SessionSummaryModal
					session={activeSession}
					records={records.map((ex) => ex.exerciseName + ' · ' + personalBest(ex, past(ex)))}
					onClose={() => setShowSummary(false)}
					onConfirmFinish={handleFinishWorkout}
				/>
			)}

			<ConfirmDialog
				open={confirmDiscard}
				title="Discard active workout?"
				description="All unsaved sets logged in this active session will be permanently removed."
				confirmLabel="Discard Workout"
				cancelLabel="Keep Lifting"
				onCancel={() => setConfirmDiscard(false)}
				onConfirm={handleDiscardWorkout}
			/>
		</div>
	);
}
