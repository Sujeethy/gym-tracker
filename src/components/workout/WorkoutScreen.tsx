import { useLiveCoach } from '../../hooks/useLiveCoach';
import { comparable, gear, setRecord } from '../../lib/athlete';
import { updateProfile, useAthlete } from '../../hooks/useAthlete';
import { Celebration, Recap, feedback } from '../athlete/Rewards';
import { SessionTools } from './LiftTools';
import { dayKey } from '../../lib/training';
import { lazy, Suspense, useMemo, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, ChevronRight, Plus, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import { unlockAudio } from '../../lib/audio';
import { db, LOCAL_USER_ID } from '../../lib/db';
import { personalBest } from '../../lib/planner';
const EditWorkout = lazy(() => import('../history/EditWorkout'));
import { Dashboard } from './Dashboard';
import { PlateTool, Sheet } from './Tools';
import { computeElapsedSec, computeSessionSummary, formatMmSs } from '../../lib/restMath';
import { enqueueMutation } from '../../lib/sync';
import { parseWarmupsFromNotes } from '../../lib/warmups';
import { useRestTimer } from '../../hooks/useRestTimer';
import { computeMesocycleState, computeReadiness } from '../../lib/coachingEngine';
import { IronLogTimer, isNativeAndroid } from '../../lib/nativeTimer';
import { appAlert, appConfirm } from '../common/DialogHost';
import { ScreenSkeleton } from '../common/Skeleton';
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
	onAthlete: () => void;
	onReview: () => void;
	userId: string;
	onGoToSplits: () => void;
	onTriggerSync: () => void;
	onRestBarVisibleChange: (visible: boolean) => void;
	onActiveWorkoutChange: (active: boolean) => void;
}

import { Coach } from './Coach';
import { checkpoint } from '../../lib/recovery';
export function WorkoutScreen({
	onAthlete,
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

	const [expanded, expand] = useState(false);
	const [focus, setFocus] = useState<string | null>(null);
	const [reveal, scrollToSet] = useState('');
	useEffect(() => {
		if (!reveal) return;
		const frame = requestAnimationFrame(() => {
			const el = document.getElementById('work-' + reveal);
			if (el) {
				el.scrollIntoView({ block: 'center' });
				scrollToSet('');
			}
		});
		return () => cancelAnimationFrame(frame);
	}, [reveal, activeSession]);
	const [step, setStep] = useState(() => Number(localStorage.getItem('step:' + userId)) || 2.5);
	const [editing, editWorkout] = useState<import('../../types/domain').WorkoutSession>();
	const { sessions, stats, p, sets: prior, checks, today, ready } = useAthlete(userId);
	const [toast, notify] = useState('');
	const [finished, recap] = useState('');
	const [addExOpen, setAddExOpen] = useState(false);
	const [addExQuery, setAddExQuery] = useState('');
	const [undo, remember] = useState<{
		before: ActiveWorkoutSession;
		after: ActiveWorkoutSession;
	} | null>(null);
	const liveCoach = useLiveCoach(userId, activeSession?.sessionId, remember);
	async function replace(
		before: ActiveWorkoutSession,
		after: ActiveWorkoutSession | null,
		reversible = true
	) {
		const ok = await db.transaction('rw', db.activeSession, async () => {
			const live = await db.activeSession.get('current');
			const content = (v: ActiveWorkoutSession) => JSON.stringify({ ...v, restTimer: undefined });
			if (!live || before.userId !== userId || content(live) !== content(before)) return false;
			// Keep concurrent timer controls for edits that leave the timer unchanged.
			if (after) {
				const same = JSON.stringify(before.restTimer) === JSON.stringify(after.restTimer);
				after = {
					...after,
					restTimer: same ? live.restTimer : { ...after.restTimer, muted: live.restTimer.muted },
				};
			}
			if (after) await db.activeSession.put(after);
			else await db.activeSession.delete('current');
			return true;
		});
		remember(ok && reversible && after ? { before, after } : null);
		if (!ok)
			void appAlert({
				title: 'Workout updated elsewhere',
				description: 'Workout changed. Review the latest sets and retry.',
			});
		return ok;
	}
	async function editTimer(change: (timer: ActiveWorkoutSession['restTimer']) => void) {
		if (!activeSession) return;
		await db.activeSession
			.where('id')
			.equals('current')
			.modify((d) => {
				if (
					d.userId === userId &&
					d.sessionId === activeSession.sessionId &&
					d.restTimer.startedAt === activeSession.restTimer.startedAt
				)
					change(d.restTimer);
			});
	}
	const pastName = useMemo(() => {
		const cache = new Map<string, WorkoutSet[]>();
		return (name: string, kind = 'Working', side = 'Both') => {
			const key = JSON.stringify([name, kind, side]);
			if (!cache.has(key))
				cache.set(key, prior.filter((s) => comparable(p, s, name, kind, side)).reverse());
			return cache.get(key)!;
		};
	}, [prior, p]);
	const lastFor = (name: string) => {
		const rows = pastName(name);
		return rows
			.filter((s) => s.session_id === rows[0]?.session_id)
			.sort((a, b) => a.set_number - b.set_number);
	};
	const readiness = useMemo(
		() => computeReadiness(sessions, prior, checks, p, today),
		[sessions, prior, checks, p, today]
	);
	const mesocycle = useMemo(
		() => computeMesocycleState(p, today, readiness),
		[p, today, readiness]
	);
	const effectiveDeload = mesocycle.isDeload;
	const coachingOptions = useMemo(
		() => ({
			targetRir: mesocycle.targetRir,
			isDeload: effectiveDeload,
			readinessScore: readiness.score,
		}),
		[mesocycle.targetRir, effectiveDeload, readiness.score]
	);
	const [swapTargetId, setSwapTargetId] = useState<string | null>(null);
	const [showSummary, setShowSummary] = useState<string>();
	const [confirmDiscard, setConfirmDiscard] = useState<ActiveWorkoutSession | null>(null);
	const [workoutElapsedTick, setWorkoutElapsedTick] = useState(() => Date.now());
	const [pendingStimulus, setPendingStimulus] = useState<{
		name: string;
		firstSetId?: string;
	} | null>(null);

	const restTimerView = useRestTimer(
		p.silent && activeSession
			? { ...activeSession.restTimer, muted: true }
			: activeSession?.restTimer
	);

	useEffect(() => {
		onRestBarVisibleChange(restTimerView.active);
	}, [restTimerView.active, onRestBarVisibleChange]);

	useEffect(() => {
		onActiveWorkoutChange(Boolean(activeSession));
	}, [activeSession, onActiveWorkoutChange]);

	useEffect(() => {
		if (!isNativeAndroid()) return;
		let handle: { remove: () => Promise<void> } | null = null;
		let cancelled = false;
		void IronLogTimer.addListener('timerAction', (ev) => {
			if (cancelled) return;
			if (ev.action === 'add30') {
				void db.activeSession
					.where('id')
					.equals('current')
					.modify((d) => {
						if (d.userId === userId && d.restTimer.startedAt !== null) {
							const fromDue =
								ev.due > 0 ? Math.ceil((ev.due - d.restTimer.startedAt) / 1000) : 0;
							d.restTimer.targetSec = Math.max(d.restTimer.targetSec + 30, fromDue);
							d.restTimer.alerted = false;
						}
					});
			} else if (ev.action === 'skip') {
				void db.activeSession
					.where('id')
					.equals('current')
					.modify((d) => {
						if (d.userId === userId) {
							d.restTimer.startedAt = null;
							d.restTimer.alerted = false;
						}
					});
			}
		})
			.then((h) => {
				if (cancelled) void h.remove();
				else handle = h;
			})
			.catch(() => {});
		return () => {
			cancelled = true;
			if (handle) void handle.remove().catch(() => {});
		};
	}, [userId]);

	// Keep top workout duration display current from startedAt timestamp
	useEffect(() => {
		if (!activeSession) return;
		let id: number | undefined;
		const onVis = () => {
			clearInterval(id);
			if (!document.hidden) {
				setWorkoutElapsedTick(Date.now());
				id = window.setInterval(() => setWorkoutElapsedTick(Date.now()), 1000);
			}
		};
		onVis();
		document.addEventListener('visibilitychange', onVis);
		return () => {
			window.clearInterval(id);
			document.removeEventListener('visibilitychange', onVis);
		};
	}, [activeSession]);

	async function buildDraftSetsForExercise(
		exerciseName: string,
		targetSets: number,
		loadMultiplier = 1
	): Promise<ActiveSetDraft[]> {
		const lastSets = lastFor(exerciseName);
		const inc = gear(p, exerciseName).step || step || 2.5;
		const scaleLoad = (kg: number) =>
			loadMultiplier < 1 && kg > 0
				? +Math.max(0, Math.round((kg * loadMultiplier) / inc) * inc).toFixed(2)
				: kg;
		const defaultWeight = lastSets[0]?.weight_kg ?? 0;
		const defaultReps = lastSets[0]?.reps ?? 10;

		return Array.from({ length: Math.max(1, targetSets) }, (_, idx) => {
			const prev = lastSets[idx] ?? lastSets[lastSets.length - 1];
			return {
				id: crypto.randomUUID(),
				setNumber: idx + 1,
				weightKg: scaleLoad(prev?.weight_kg ?? defaultWeight),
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
		install: { splits: Split[]; exercises: SplitExercise[] } | null,
		shortened = false
	) {
		const applyDeload = mesocycle.isDeload;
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
				const plannedSets = applyDeload
					? Math.max(2, Math.round(ex.target_sets * mesocycle.volumeMultiplier))
					: ex.target_sets;

				return {
					id: crypto.randomUUID(),
					splitExerciseId: ex.id,
					exerciseName: ex.name,
					plannedExerciseName: ex.name,
					targetSets: plannedSets,
					targetRepRange: ex.target_rep_range,
					targetRestSec: ex.target_rest_sec,
					backups: ex.backups,
					notes: parsed.cleanNotes,
					swappedFor: null,
					swapReason: null,
					warmups,
					sets: await buildDraftSetsForExercise(
						ex.name,
						plannedSets,
						applyDeload ? mesocycle.loadMultiplier : 1
					),
				};
			})
		);

		const session: ActiveWorkoutSession = {
			id: 'current',
			sessionId: crypto.randomUUID(),
			shortened: shortened || applyDeload,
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
		remember(null);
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
		// Wait for queued field edits before marking a set and computing records.
		const activeSession = await db.activeSession.get('current');
		if (
			!activeSession ||
			activeSession.userId !== userId ||
			activeSession.sessionId !== draft?.sessionId
		)
			return;
		const nowMs = Date.now();
		const nowIso = new Date(nowMs).toISOString();

		const targetEx = activeSession.exercises.find((e) => e.id === exerciseDraftId);
		const targetSet = targetEx?.sets.find((s) => s.id === setId);
		if (!targetEx || !targetSet) return;

		const markingDone = !targetSet.completed;
		const priorSets = pastName(targetEx.exerciseName, targetSet.kind, targetSet.side);
		const existingMax = Math.max(0, ...priorSets.map((s) => s.weight_kg));
		if (markingDone && targetSet.reps < 1) {
			notify('Enter at least one rep');
			return;
		}
		if (
			markingDone &&
			((existingMax > 0 && targetSet.weightKg > existingMax * 1.35) || targetSet.reps > 60) &&
			!(await appConfirm({
				title: 'Unusual jump detected',
				description: `Confirm logging ${targetSet.weightKg} kg × ${targetSet.reps} reps?`,
				confirmLabel: 'Confirm & Log',
				destructive: false,
			}))
		)
			return;
		notify('');
		const earlier = targetEx.sets.filter(
			(s) =>
				s.completed &&
				s.id !== setId &&
				(s.kind ?? 'Working') === (targetSet.kind ?? 'Working') &&
				(s.side ?? 'Both') === (targetSet.side ?? 'Both')
		);
		const record = priorSets.length
			? setRecord(targetSet.weightKg, targetSet.reps, [
					...priorSets,
					...earlier.map((s) => ({ ...priorSets[0], weight_kg: s.weightKg, reps: s.reps })),
				])
			: null;
		const partner = activeSession.exercises.find(
			(e) => e.id === activeSession.pairs?.[targetEx.id]
		);
		const paired = partner?.sets.some((s) => !s.completed);
		const skipTimer =
			paired &&
			partner!.sets.filter((s) => s.completed).length <=
				targetEx.sets.filter((s) => s.completed).length;
		if (markingDone) {
			unlockAudio();
		}

		// Silent logging: capture actual_rest_sec from running working-set rest timer
		// (skip capturing feeler/warm-up rest onto Working Set 1 so drift stays accurate)
		const capturedRestSec =
			markingDone && !activeSession.restTimer.isWarmup
				? (activeSession.restTimer.acknowledgedSec ??
					(activeSession.restTimer.startedAt === null
						? null
						: computeElapsedSec(activeSession.restTimer.startedAt, nowMs)))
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
					startedAt:
						skipTimer || !nextExercises.some((e) => e.sets.some((s) => !s.completed))
							? null
							: nowMs,
					targetSec: targetEx.targetRestSec,
					exerciseName: targetEx.exerciseName,
					alerted: false,
					muted: activeSession.restTimer.muted,
					isWarmup: false,
				}
			: activeSession.restTimer;

		if (
			!(await replace(activeSession, {
				...activeSession,
				exercises: nextExercises,
				restTimer: nextTimer,
			}))
		)
			return;
		if (markingDone) {
			const current = nextExercises.find((e) => e.id === exerciseDraftId);
			const pending = (e: ActiveExerciseDraft) => e.sets.some((v) => !v.completed);
			const dest =
				paired && partner && pending(partner)
					? partner
					: current && pending(current)
						? current
						: nextExercises.find(pending);
			if (current && !pending(current) && dest && dest.id !== exerciseDraftId) {
				setPendingStimulus({ name: current.exerciseName, firstSetId: current.sets[0]?.id });
			}
			const mobile = window.matchMedia('(max-width: 640px)').matches;
			if (paired || (focus !== 'all' && (mobile || focus))) setFocus(dest?.id ?? exerciseDraftId);
			if (mobile) {
				const next = dest?.sets.find((v) => !v.completed);
				if (!dest) window.scrollTo(0, 0);
				else if (dest.id !== exerciseDraftId) window.scrollTo(0, 0);
				else if (next) scrollToSet(next.id);
			}
		}
		if (markingDone && record && !p.quiet) {
			feedback(p);
			notify(record.title + ' · ' + targetEx.exerciseName + '\n' + record.detail);
		}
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

		if (
			!(await replace(activeSession, {
				...activeSession,
				exercises: nextExercises,
				restTimer: nextTimer,
			}))
		)
			return;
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

		if (
			!(await replace(activeSession, {
				...activeSession,
				exercises: nextExercises,
			}))
		)
			return;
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

		if (
			!(await replace(activeSession, {
				...activeSession,
				exercises: nextExercises,
			}))
		)
			return;
	}

	async function handleGenerateWarmups(exerciseDraftId: string) {
		if (!activeSession) return;
		const targetEx = activeSession.exercises.find((ex) => ex.id === exerciseDraftId);
		const workWeight = targetEx?.sets[0]?.weightKg ?? 0;
		if (!targetEx || workWeight < 20) return;
		const inc = gear(p, targetEx.exerciseName).step || step || 2.5;
		const loads = [
			...new Set(
				[0.4, 0.6, 0.8].map((f) => +(Math.round((f * workWeight) / inc) * inc).toFixed(2))
			),
		].filter((n) => n > 0 && n < workWeight);
		const repsList = [8, 5, 3];
		const ramps: ActiveWarmupDraft[] = loads.map((n, i) => ({
			id: crypto.randomUUID(),
			label: `Ramp ${i + 1}`,
			prescription: `${n} kg × ${repsList[i] ?? 3}`,
			targetRestSec: 60,
			completed: false,
			completedAt: null,
		}));
		if (!ramps.length) return;
		const nextExercises = activeSession.exercises.map((ex) =>
			ex.id === exerciseDraftId ? { ...ex, warmups: [...(ex.warmups ?? []), ...ramps] } : ex
		);
		await replace(activeSession, { ...activeSession, exercises: nextExercises });
	}

	async function handleStimulusFeedback(
		exerciseName: string,
		firstSetId: string | undefined,
		pump: 1 | 2 | 3,
		joints: 1 | 2 | 3
	) {
		if (!activeSession) return;
		const key = `${activeSession.sessionId}:${exerciseName}`;
		const day = dayKey(today);
		await updateProfile(userId, (v) => ({
			...v,
			stimulusLog: {
				...v.stimulusLog,
				[key]: { pump, joints, day },
			},
			feedback:
				firstSetId && (joints === 1 || pump >= 2)
					? {
							...v.feedback,
							[firstSetId]: joints === 1 ? 'Uncomfortable' : 'Good stimulus',
						}
					: v.feedback,
		}));
	}

	async function handleApplyAllTargets(
		exerciseDraftId: string,
		updates: { id: string; weightKg: number; reps: number }[]
	) {
		if (!activeSession || !updates.length) return;
		remember(null);
		const map = new Map(updates.map((u) => [u.id, u]));
		await db.activeSession
			.where('id')
			.equals('current')
			.modify((d) => {
				if (d.sessionId !== activeSession.sessionId || d.userId !== userId) return;
				const ex = d.exercises.find((e) => e.id === exerciseDraftId);
				if (!ex) return;
				for (const s of ex.sets) {
					const u = map.get(s.id);
					if (u && !s.completed) {
						s.weightKg = u.weightKg;
						s.reps = u.reps;
					}
				}
			});
	}

	async function handleRestoreFullSets() {
		if (!activeSession) return;
		const nextExercises = activeSession.exercises.map((ex) => {
			const template = ex.splitExerciseId
				? allExercises?.find((e) => e.id === ex.splitExerciseId)
				: undefined;
			const origTarget = Math.max(ex.targetSets, template?.target_sets ?? ex.targetSets);
			const restoredSets = ex.sets.map((s) =>
				!s.completed && s.lastWeightKg != null && s.lastWeightKg > 0 && s.weightKg < s.lastWeightKg
					? { ...s, weightKg: s.lastWeightKg }
					: s
			);
			const lastSets = lastFor(ex.exerciseName);
			while (restoredSets.length < origTarget) {
				const idx = restoredSets.length;
				const prev = lastSets[idx] ?? lastSets[lastSets.length - 1];
				const ref = restoredSets[restoredSets.length - 1];
				restoredSets.push({
					id: crypto.randomUUID(),
					setNumber: idx + 1,
					weightKg: prev?.weight_kg ?? ref?.lastWeightKg ?? ref?.weightKg ?? 0,
					reps: prev?.reps ?? ref?.reps ?? 10,
					rir: null,
					lastWeightKg: prev?.weight_kg ?? ref?.lastWeightKg ?? null,
					lastReps: prev?.reps ?? ref?.lastReps ?? null,
					completed: false,
					completedAt: null,
					actualRestSec: null,
					note: '',
				});
			}
			return { ...ex, targetSets: origTarget, sets: restoredSets };
		});
		const ok = await replace(activeSession, {
			...activeSession,
			shortened: false,
			exercises: nextExercises,
		});
		if (ok) notify('Full sets and prior loads restored');
	}

	async function handleAddExercise(name: string) {
		if (!activeSession) return;
		const trimmed = name.trim();
		if (!trimmed) return;
		const template = allExercises?.find((e) => e.name.toLowerCase() === trimmed.toLowerCase());
		const newDraft: ActiveExerciseDraft = {
			id: crypto.randomUUID(),
			splitExerciseId: null,
			exerciseName: template?.name ?? trimmed,
			plannedExerciseName: template?.name ?? trimmed,
			targetSets: template?.target_sets ?? 3,
			targetRepRange: template?.target_rep_range ?? '8-12',
			targetRestSec: template?.target_rest_sec ?? 120,
			backups: template?.backups ?? [],
			notes: '',
			swappedFor: null,
			swapReason: null,
			warmups: [],
			sets: await buildDraftSetsForExercise(template?.name ?? trimmed, template?.target_sets ?? 3),
		};
		const ok = await replace(activeSession, {
			...activeSession,
			exercises: [...activeSession.exercises, newDraft],
		});
		if (ok) {
			setAddExOpen(false);
			setAddExQuery('');
			setFocus(newDraft.id);
		}
	}

	async function performSwap(
		exerciseDraftId: string,
		newName: string,
		reason: SwapReason | null,
		permanent: boolean,
		one = false
	) {
		if (!activeSession) return;
		const targetEx = activeSession.exercises.find((e) => e.id === exerciseDraftId);
		if (!targetEx) return;

		const lastSets = lastFor(newName);

		const finished = targetEx.sets.filter((s) => s.completed);
		const nextExercises = activeSession.exercises.flatMap((ex): ActiveExerciseDraft[] => {
			if (ex.id !== exerciseDraftId) return [ex];
			const remaining = ex.sets.filter((s) => !s.completed);
			const pending = one ? remaining.slice(0, 1) : remaining;
			const tail = one ? remaining.slice(1) : [];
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
					warmups: finished.length ? [] : ex.warmups?.filter((w) => w.completed),
					notes:
						finished.length || !ex.notes
							? ''
							: 'Original plan · ' + ex.exerciseName + ' · ' + ex.notes,
					exerciseName: newName,
					swappedFor: permanent ? null : (ex.swappedFor ?? ex.plannedExerciseName),
					swapReason: permanent ? null : reason,
					sets: pending.map((s, idx) => {
						const prev = lastSets[idx] ?? lastSets[lastSets.length - 1];
						return {
							...s,
							setNumber: idx + 1,
							weightKg: prev?.weight_kg ?? 0,
							reps: prev?.reps ?? 10,
							lastWeightKg: prev?.weight_kg ?? null,
							lastReps: prev?.reps ?? null,
						};
					}),
				},
				...(tail.length
					? [{ ...ex, id: crypto.randomUUID(), sets: tail, targetSets: tail.length, warmups: [] }]
					: []),
			];
		});

		if (
			!(await replace(activeSession, {
				...activeSession,
				exercises: nextExercises,
			}))
		)
			return;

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
		const activeSession = await db.activeSession.get('current');
		if (
			!activeSession ||
			activeSession.userId !== userId ||
			activeSession.sessionId !== draft?.sessionId
		)
			return;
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
			total_duration_sec: Math.max(
				0,
				summary.totalDurationSec - Math.floor((activeSession.pausedMs || 0) / 1000)
			),
			total_rest_drift_sec: summary.totalRestDriftSec,
			session_note: sessionNote,
			synced_at: null,
		};

		const setRecords: WorkoutSet[] = [];
		const counts = new Map<string, number>();
		for (const ex of activeSession.exercises) {
			let setNum = 1 + (counts.get(ex.exerciseName) ?? 0);
			for (const s of ex.sets) {
				if (!s.completed) continue;
				counts.set(ex.exerciseName, setNum);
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
			db.appMeta,
			async () => {
				if (JSON.stringify(await db.activeSession.get('current')) !== JSON.stringify(activeSession))
					throw Error('Draft changed');
				await updateProfile(userId, (v) => {
					const tags = { ...v.tags };
					for (const ex of activeSession.exercises)
						for (const set of ex.sets)
							if (set.completed)
								tags[set.id] = {
									kind: set.kind || 'Working',
									side: set.side || 'Both',
									gym: v.gym || 'Home gym',
									unit: gear(v, ex.exerciseName).unit,
								};
					const full =
						!activeSession.shortened &&
						activeSession.exercises.every(
							(e) => e.sets.filter((s) => s.completed).length >= e.targetSets
						);
					return {
						...v,
						tags,
						perfect: full ? [...(v.perfect ?? []), sessionRecord.id] : v.perfect,
					};
				});
				await db.workoutSessions.add(sessionRecord);
				await db.workoutSets.bulkAdd(setRecords);
				await checkpoint(sessionRecord, setRecords, 'saved');
				await enqueueMutation('upsert', 'workout_sessions', sessionRecord.id, {
					...sessionRecord,
				});
				for (const ws of setRecords) {
					await enqueueMutation('upsert', 'workout_sets', ws.id, { ...ws });
				}
				if (userId !== LOCAL_USER_ID) {
					await enqueueMutation('delete', 'active_workout_drafts', userId, {
						id: userId,
						user_id: userId,
					});
				}
				await db.activeSession.delete('current');
			}
		);

		recap(sessionRecord.id);
		remember(null);
		notify('');
		setFocus(null);
		setPendingStimulus(null);
		setShowSummary(undefined);
		onTriggerSync();
	}

	async function handleDiscardWorkout() {
		setConfirmDiscard(null);
		if (!confirmDiscard || !(await replace(confirmDiscard, null))) return;
		if (userId !== LOCAL_USER_ID) {
			await enqueueMutation('delete', 'active_workout_drafts', userId, {
				id: userId,
				user_id: userId,
			});
			onTriggerSync();
		}
		setFocus(null);
		setPendingStimulus(null);
		remember(null);
		notify('');
	}

	const swapTarget = activeSession?.exercises.find((e) => e.id === swapTargetId) ?? null;

	if (!ready || draft === undefined || !splits || !allExercises) return null;
	if (draft && !activeSession)
		return (
			<p>
				A workout is in progress under another account on this device. Switch back in History &amp;
				AI to resume it.
			</p>
		);
	if (!activeSession) {
		return (
			<>
				{finished && !p.quiet && (
					<Recap
						edit={() => {
							editWorkout(sessions.find((s) => s.id === finished));
							recap('');
						}}
						eventId={finished}
						stats={stats}
						p={p}
						close={() => recap('')}
					/>
				)}
				{editing && (
					<Suspense fallback={<ScreenSkeleton label="Opening workout…" />}>
						<EditWorkout
							session={editing}
							sets={prior}
							exercises={allExercises}
							close={() => editWorkout(undefined)}
							sync={onTriggerSync}
						/>
					</Suspense>
				)}
				<Dashboard
					onAthlete={onAthlete}
					userId={userId}
					splits={splits}
					exercises={allExercises}
					start={handleStartSplit}
					edit={onGoToSplits}
					sync={onTriggerSync}
					review={onReview}
				/>
			</>
		);
	}

	const lifts = activeSession.exercises;
	const past = (ex: ActiveExerciseDraft) => pastName(ex.exerciseName);
	const records = lifts.filter((ex) => personalBest(ex, past(ex)));
	const total = lifts.reduce((n, ex) => n + ex.sets.length, 0);
	const left = lifts.reduce((n, e) => n + e.sets.filter((s) => !s.completed).length, 0);
	const lastSession = stats.events
		.slice()
		.reverse()
		.find((e) => e.session.split_id === activeSession.splitId);
	const seconds = lastSession
		? Math.min(480, Math.max(25, lastSession.session.total_duration_sec / lastSession.work.length))
		: 0;
	const remaining = seconds
		? seconds * left
		: lifts.reduce(
				(n, e) => n + e.sets.filter((s) => !s.completed).length * (e.targetRestSec + 35),
				0
			);
	const auto = focus === null && window.matchMedia('(max-width: 640px)').matches;
	const firstPending = lifts.findIndex((e) => e.sets.some((s) => !s.completed));
	const index = auto
		? firstPending < 0
			? lifts.length - 1
			: firstPending
		: lifts.findIndex((e) => e.id === focus);
	const hiddenNext = index >= 0 && !lifts[index].sets.some((s) => !s.completed);
	const upcomingLift = lifts[index]?.sets.some((s) => !s.completed)
		? lifts[index]
		: lifts.find((e) => e.sets.some((s) => !s.completed));
	const nextSet = upcomingLift?.sets.find((s) => !s.completed);
	const sessionElapsedSec = computeElapsedSec(
		new Date(activeSession.startedAt).getTime() + (activeSession.pausedMs || 0),
		workoutElapsedTick
	);
	const totalCompletedSets = activeSession.exercises.reduce(
		(acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
		0
	);

	return (
		<div className="space-y-4 active-log">
			{toast && <Celebration key={toast} p={p} message={toast} clear={() => notify('')} />}
			{/* Active Session Header */}
			<div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 flex items-center justify-between gap-2">
				<div className="min-w-0">
					<div className="flex items-center gap-2">
						<span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
						<h1 className="font-bold text-base leading-tight break-words">
							{activeSession.splitName}
						</h1>
					</div>
					<p className="text-xs text-zinc-400 tabular-nums mt-0.5">
						{formatMmSs(sessionElapsedSec)} elapsed
					</p>
				</div>

				<div className="flex items-center gap-2 shrink-0">
					<button
						type="button"
						onClick={() => setConfirmDiscard(activeSession)}
						className="h-10 px-3 rounded-xl bg-zinc-800 hover:bg-red-500/20 text-zinc-300 hover:text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 transition"
						aria-label="Discard workout"
					>
						<Trash2 className="w-3.5 h-3.5" />
						Cancel
					</button>
					<button
						type="button"
						onClick={() => setShowSummary(activeSession.sessionId)}
						className="h-10 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm inline-flex items-center gap-1.5 active:scale-95 transition"
					>
						<CheckCircle2 className="w-4 h-4" />
						Finish
						<ChevronRight className="w-4 h-4 -ml-0.5" />
					</button>
				</div>
			</div>

			<section className={'session-nav' + (expanded ? '' : ' compact')}>
				<div className="line">
					<b>
						{totalCompletedSets} / {total} sets
					</b>
					{records.length > 0 && (
						<span className="record">
							{records.length} PR{records.length === 1 ? '' : 's'}
						</span>
					)}
					{undo?.after.sessionId === activeSession.sessionId && (
						<button
							className="link"
							onClick={async () => {
								if (!(await replace(undo.after, undo.before, false))) return;
								remember(null);
								liveCoach.clear();
								notify('');
							}}
						>
							Undo
						</button>
					)}
					<button
						className="link expand-tools"
						aria-expanded={expanded}
						onClick={() => expand(!expanded)}
					>
						Tools {expanded ? '−' : '+'}
					</button>
					<button
						disabled={!lifts.length}
						className="link"
						onClick={() =>
							setFocus(
								index >= 0
									? 'all'
									: (lifts.find((e) => e.sets.some((s) => !s.completed)) ?? lifts[0]).id
							)
						}
					>
						{index >= 0 ? 'Show all' : 'Focus mode'}
					</button>
				</div>
				<div className="line mt-2">
					<SessionTools
						session={activeSession}
						p={p}
						step={step}
						apply={(snapshot, value) => {
							void replace(snapshot, value);
						}}
					/>
					<span className="fine">
						Finish ~
						{new Date(
							workoutElapsedTick +
								(totalCompletedSets >= 2
									? Math.max(25, Math.min(480, sessionElapsedSec / totalCompletedSets)) * left
									: remaining) *
									1000
						).toLocaleTimeString([], {
							hour: '2-digit',
							minute: '2-digit',
						})}
					</span>
				</div>
				<Coach
					session={activeSession}
					history={prior}
					p={p}
					light={effectiveDeload}
					step={step}
					today={today}
					current={upcomingLift?.id}
					undo={remember}
					focus={setFocus}
					swap={performSwap}
					coachingOptions={coachingOptions}
				/>
				{effectiveDeload && (
					<div className="mt-2 rounded-xl bg-amber-950/35 border border-amber-500/35 px-3 py-2 flex items-center justify-between gap-2 text-xs text-amber-200">
						<div className="flex items-start gap-2 min-w-0">
							<ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
							<span>
								Deload auto-applied (~55% sets · ~87.5% load @ 3.5 RIR)
							</span>
						</div>
						{lifts.some((ex) => {
							const orig = ex.splitExerciseId
								? allExercises?.find((e) => e.id === ex.splitExerciseId)?.target_sets
								: undefined;
							return (
								(orig != null && ex.sets.length < orig) ||
								ex.sets.some(
									(s) => !s.completed && s.lastWeightKg != null && s.weightKg < s.lastWeightKg
								)
							);
						}) && (
							<button
								type="button"
								onClick={() => void handleRestoreFullSets()}
								className="h-7 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[11px] font-bold text-amber-100 shrink-0 transition"
							>
								Restore full sets
							</button>
						)}
					</div>
				)}
				{liveCoach.offline && (
					<p role="status" className="mt-3 text-xs text-amber-200">
						Live updates unavailable · Retrying automatically
					</p>
				)}
				{liveCoach.notice && (
					<div
						role="status"
						className="mt-3 rounded-xl bg-emerald-400/10 p-3 text-sm text-emerald-100 break-words"
					>
						<b>Coach update · Today only</b>
						{liveCoach.notice.messages.map((message, i) => (
							<p key={i}>{message}</p>
						))}
						<div className="flex gap-4">
							{liveCoach.notice.focus && lifts.some((e) => e.id === liveCoach.notice?.focus) && (
								<button
									className="link"
									onClick={() => {
										setFocus(liveCoach.notice!.focus!);
										liveCoach.clear();
									}}
								>
									View exercise
								</button>
							)}
							<button className="link" onClick={liveCoach.clear}>
								Dismiss
							</button>
						</div>
					</div>
				)}
				<div className="segments" role="group" aria-label="Jump to exercise">
					{lifts.map((ex, i) => {
						const done = ex.sets.filter((s) => s.completed).length;
						const complete = done > 0 && done === ex.sets.length;
						const label = i + 1 + '. ' + ex.exerciseName + ' · ' + done + '/' + ex.sets.length;
						return (
							<button
								key={ex.id}
								aria-label={label}
								aria-pressed={i === index}
								data-state={complete ? 'done' : done ? 'started' : 'pending'}
								title={label}
								onClick={() => setFocus(ex.id)}
							>
								{i + 1}
								{complete ? (
									<small aria-hidden="true">✓</small>
								) : (
									done > 0 && <span style={{ width: (100 * done) / ex.sets.length + '%' }} />
								)}
							</button>
						);
					})}
				</div>
				{index >= 0 && (
					<div className="line">
						<button disabled={!index} onClick={() => setFocus(lifts[index - 1].id)}>
							Previous
						</button>
						<select
							aria-label="Exercise"
							value={lifts[index].id}
							onChange={(e) => setFocus(e.target.value)}
						>
							{lifts.map((ex, i) => (
								<option key={ex.id} value={ex.id}>
									{i + 1}. {ex.sets.filter((s) => s.completed).length}/{ex.sets.length} ·{' '}
									{ex.exerciseName}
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
				<button
					type="button"
					onClick={() => setAddExOpen(true)}
					className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-emerald-300 transition shrink-0"
				>
					<Plus className="w-3.5 h-3.5" />
					Add Exercise
				</button>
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
			{pendingStimulus && (() => {
				const stimKey = `${activeSession.sessionId}:${pendingStimulus.name}`;
				const saved = p.stimulusLog?.[stimKey];
				return (
					<div className="rounded-2xl bg-zinc-900 border border-emerald-500/35 p-3 space-y-2 text-xs">
						<div className="flex items-center justify-between gap-2">
							<b className="text-zinc-100 truncate">
								Quick stimulus check · {pendingStimulus.name}
							</b>
							<button
								type="button"
								aria-label="Dismiss stimulus check"
								onClick={() => setPendingStimulus(null)}
								className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 shrink-0"
							>
								<X className="w-4 h-4" />
							</button>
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
										const curJoints = (saved?.joints ?? 3) as 1 | 2 | 3;
										return (
											<button
												key={val}
												type="button"
												aria-pressed={saved?.pump === val}
												onClick={() =>
													void handleStimulusFeedback(
														pendingStimulus.name,
														pendingStimulus.firstSetId,
														val,
														curJoints
													)
												}
												className={`flex-1 h-7 rounded-md text-[10px] font-bold border transition ${
													saved?.pump === val
														? 'bg-emerald-500 border-emerald-400 text-zinc-950'
														: 'bg-zinc-950 border-zinc-800 text-zinc-300'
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
										const curPump = (saved?.pump ?? 2) as 1 | 2 | 3;
										return (
											<button
												key={val}
												type="button"
												aria-pressed={saved?.joints === val}
												onClick={() =>
													void handleStimulusFeedback(
														pendingStimulus.name,
														pendingStimulus.firstSetId,
														curPump,
														val
													)
												}
												className={`flex-1 h-7 rounded-md text-[10px] font-bold border transition ${
													saved?.joints === val
														? val === 1
															? 'bg-red-500 border-red-400 text-zinc-950'
															: val === 2
																? 'bg-amber-400 border-amber-300 text-zinc-950'
																: 'bg-emerald-500 border-emerald-400 text-zinc-950'
														: 'bg-zinc-950 border-zinc-800 text-zinc-300'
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
				);
			})()}
			{/* Exercise Cards */}
			<div className="space-y-3">
				{(index >= 0 ? [lifts[index]] : lifts).map((ex) => (
					<ExerciseCard
						key={ex.id}
						exercise={ex}
						history={past(ex)}
						step={gear(p, ex.exerciseName).step || step}
						p={p}
						uid={userId}
						light={effectiveDeload}
						sessionId={activeSession.sessionId}
						coachingOptions={coachingOptions}
						onRamp={(id, value) => {
							void db.activeSession
								.where('id')
								.equals('current')
								.modify((d) => {
									if (d.sessionId !== activeSession.sessionId || d.userId !== userId) return;
									const w = d.exercises
										.find((e) => e.id === ex.id)
										?.warmups?.find((w) => w.id === id);
									if (w) w.prescription = value;
								});
						}}
						onRepeat={async (source, delta) => {
							await db.activeSession
								.where('id')
								.equals('current')
								.modify((draft) => {
									if (draft.sessionId !== activeSession.sessionId || draft.userId !== userId)
										return;
									const row = draft.exercises.find((e) => e.id === ex.id);
									const last = row?.sets.filter((s) => s.completed).at(source === 'first' ? 0 : -1);
									const next = row?.sets.find((s) => !s.completed);
									if (last && next) {
										next.weightKg = last.weightKg;
										next.reps = Math.max(1, last.reps + delta);
									}
								});
						}}
						onOpenSwap={() => setSwapTargetId(ex.id)}
						onUpdateSet={(setId, patch) => void handleUpdateSet(ex.id, setId, patch)}
						onApplyAllTargets={(updates) => void handleApplyAllTargets(ex.id, updates)}
						onToggleCompleteSet={(setId) => void handleToggleCompleteSet(ex.id, setId)}
						onToggleWarmup={(warmupId) => void handleToggleCompleteWarmup(ex.id, warmupId)}
						onAddFeeler={() => void handleAddFeeler(ex.id)}
						onAddSet={() => void handleAddSet(ex.id)}
						onGenerateWarmups={() => void handleGenerateWarmups(ex.id)}
						onStimulusFeedback={(pump, joints) =>
							void handleStimulusFeedback(ex.exerciseName, ex.sets[0]?.id, pump, joints)
						}
					/>
				))}
			</div>

			{p.simple && nextSet && upcomingLift && !restTimerView.active && (
				<button
					className="thumb-rail"
					onClick={() =>
						hiddenNext
							? setFocus(upcomingLift.id)
							: void handleToggleCompleteSet(upcomingLift.id, nextSet.id)
					}
				>
					<span>{upcomingLift.exerciseName}</span>
					<b>
						{hiddenNext
							? 'View next →'
							: nextSet.weightKg
								? '✓ ' + nextSet.weightKg + ' × ' + nextSet.reps
								: '✓ ' + nextSet.reps + ' reps'}
					</b>
				</button>
			)}
			{/* Sticky Rest Timer Bar */}
			<RestTimerBar
				preview={
					nextSet && upcomingLift
						? 'Next · ' +
							upcomingLift.exerciseName +
							' · ' +
							(nextSet.weightKg ? nextSet.weightKg + ' kg' : 'No load entered') +
							' × ' +
							nextSet.reps +
							(nextSet.lastReps ? ' · Last ' + nextSet.lastReps : '') +
							(p.privacy ? '' : ' · ' + gear(p, upcomingLift.exerciseName).cue)
						: 'All sets logged'
				}
				timer={restTimerView}
				onStartNext={() => {
					void editTimer((t) => {
						t.acknowledgedSec = computeElapsedSec(t.startedAt, Date.now());
						t.startedAt = null;
						t.alerted = false;
					});
					if (upcomingLift && nextSet) {
						setFocus(upcomingLift.id);
						scrollToSet(nextSet.id);
					}
				}}
				onAdd30s={() =>
					void editTimer((t) => {
						t.targetSec = Math.max(t.targetSec, computeElapsedSec(t.startedAt, Date.now())) + 30;
						t.alerted = false;
					})
				}
				onAdjustSec={(delta) =>
					void editTimer((t) => {
						t.targetSec = Math.max(15, t.targetSec + delta);
						t.alerted = false;
					})
				}
				onSetTargetSec={(sec) =>
					void editTimer((t) => {
						t.targetSec = sec;
						t.alerted = false;
					})
				}
				onToggleMute={() =>
					void editTimer((t) => {
						t.muted = !t.muted;
					})
				}
				onDismiss={() =>
					void editTimer((t) => {
						t.startedAt = null;
						t.alerted = false;
					})
				}
			/>

			{addExOpen && (
				<Sheet
					title="Add exercise"
					close={() => {
						setAddExOpen(false);
						setAddExQuery('');
					}}
				>
					<div className="space-y-3">
						<div className="relative">
							<Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
							<input
								type="text"
								value={addExQuery}
								onChange={(e) => setAddExQuery(e.target.value)}
								placeholder="Search or type custom exercise…"
								className="w-full h-11 pl-9 pr-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-50 focus:outline-none focus:border-emerald-500"
							/>
						</div>
						{addExQuery.trim() && (
							<button
								type="button"
								onClick={() => void handleAddExercise(addExQuery)}
								className="w-full h-10 px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center justify-between"
							>
								<span>Add “{addExQuery.trim()}”</span>
								<Plus className="w-4 h-4" />
							</button>
						)}
						<div className="max-h-72 overflow-y-auto space-y-1.5">
							{Array.from(
								new Set([
									...(allExercises ?? []).map((e) => e.name),
									...prior.map((s) => s.exercise_name),
								])
							)
								.filter((n) =>
									!addExQuery.trim()
										? true
										: n.toLowerCase().includes(addExQuery.trim().toLowerCase())
								)
								.slice(0, 40)
								.map((name) => (
									<button
										key={name}
										type="button"
										onClick={() => void handleAddExercise(name)}
										className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-left text-sm font-medium text-zinc-100 flex items-center justify-between"
									>
										<span className="truncate">{name}</span>
										<Plus className="w-4 h-4 text-emerald-400 shrink-0" />
									</button>
								))}
						</div>
					</div>
				</Sheet>
			)}

			{swapTarget && (
				<SwapSheet
					exercise={swapTarget}
					onClose={() => setSwapTargetId(null)}
					onSwapTodayOnly={(newName, reason, one) =>
						performSwap(swapTarget.id, newName, reason, false, one)
					}
					onUpdateSplitPermanently={(newName, reason) =>
						performSwap(swapTarget.id, newName, reason, true)
					}
				/>
			)}

			{showSummary === activeSession.sessionId && (
				<SessionSummaryModal
					session={activeSession}
					allSessions={sessions}
					allSets={prior}
					profile={p}
					records={records.map((ex) => ex.exerciseName + ' · ' + personalBest(ex, past(ex)))}
					onClose={() => setShowSummary(undefined)}
					onConfirmFinish={handleFinishWorkout}
					onDiscard={() => {
						setShowSummary(undefined);
						setConfirmDiscard(activeSession);
					}}
				/>
			)}

			<ConfirmDialog
				open={confirmDiscard?.sessionId === activeSession.sessionId}
				title="Discard active workout?"
				description="All sets logged in this active session will be permanently removed without saving locally or in the cloud."
				confirmLabel="Discard Workout"
				cancelLabel="Keep Lifting"
				onCancel={() => setConfirmDiscard(null)}
				onConfirm={handleDiscardWorkout}
			/>
		</div>
	);
}
