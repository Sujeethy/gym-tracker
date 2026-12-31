export type SwapReason = 'injury' | 'busy' | 'time';

export interface Split {
	id: string;
	user_id: string;
	name: string;
	sort_order: number;
	is_active: boolean;
	updated_at: string;
}

export interface SplitExercise {
	id: string;
	user_id: string;
	split_id: string;
	name: string;
	sort_order: number;
	target_sets: number;
	target_rep_range: string;
	target_rest_sec: number;
	backups: string[];
	notes: string;
	is_active: boolean;
}

export interface WorkoutSession {
	id: string;
	user_id: string;
	split_id: string | null;
	split_name: string;
	started_at: string;
	ended_at: string;
	total_duration_sec: number;
	total_rest_drift_sec: number;
	session_note: string;
	synced_at: string | null;
}

export interface WorkoutSet {
	id: string;
	user_id: string;
	session_id: string;
	exercise_name: string;
	set_number: number;
	weight_kg: number;
	reps: number;
	rir: number | null;
	target_rest_sec: number;
	actual_rest_sec: number | null;
	swapped_for: string | null;
	swap_reason: SwapReason | null;
	note: string | null;
	completed_at: string;
}

export interface ActiveSetDraft {
	coachTarget?: boolean;
	id: string;
	kind?: string;
	side?: string;
	setNumber: number;
	weightKg: number;
	reps: number;
	rir: number | null;
	lastWeightKg: number | null;
	lastReps: number | null;
	completed: boolean;
	completedAt: string | null;
	actualRestSec: number | null;
	note: string;
}

export interface ActiveWarmupDraft {
	id: string;
	label: string;
	prescription: string;
	targetRestSec: number;
	completed: boolean;
	completedAt: string | null;
}

export interface ActiveExerciseDraft {
	id: string;
	splitExerciseId: string | null;
	exerciseName: string;
	plannedExerciseName: string;
	targetSets: number;
	targetRepRange: string;
	targetRestSec: number;
	backups: string[];
	notes: string;
	swappedFor: string | null;
	swapReason: SwapReason | null;
	warmups?: ActiveWarmupDraft[];
	sets: ActiveSetDraft[];
}

export interface RestTimerState {
	acknowledgedSec?: number;
	startedAt: number | null;
	targetSec: number;
	exerciseName: string;
	alerted: boolean;
	muted: boolean;
	isWarmup?: boolean;
}

export interface ActiveWorkoutSession {
	coachReceipts?: string[];
	id: 'current';
	sessionId: string;
	pausedAt?: number;
	pausedMs?: number;
	pairs?: Record<string, string>;
	shortened?: boolean;
	userId: string;
	splitId: string | null;
	splitName: string;
	startedAt: string;
	exercises: ActiveExerciseDraft[];
	restTimer: RestTimerState;
}

export interface CheckIn {
	id: string;
	user_id: string;
	day: string;
	kg: number;
	waist_cm: number | null;
	protein_g: number | null;
	calories: number | null;
	sleep_hours: number | null;
}

export interface ActiveWorkoutDraftRow {
	id: string;
	user_id: string;
	session_id: string;
	draft: ActiveWorkoutSession;
	updated_at: string;
}

export type SyncTable =
	| 'check_ins'
	| 'splits'
	| 'split_exercises'
	| 'workout_sessions'
	| 'workout_sets'
	| 'active_workout_drafts';
export type SyncOp = 'upsert' | 'delete';

export interface SyncQueueItem {
	seq?: number;
	op: SyncOp;
	table: SyncTable;
	recordId: string;
	payload: Record<string, unknown>;
	createdAt: number;
	retries: number;
	lastError?: string;
}

export type SyncState = 'synced' | 'syncing' | 'offline' | 'db_paused' | 'sync_error' | 'local_only';

export interface SyncStatus {
	state: SyncState;
	pendingCount: number;
	lastSyncedAt: string | null;
	message: string | null;
}

export interface RecentWorkoutSummaryRow {
	date: string;
	split: string;
	exercise: string;
	sets_compact: string;
	target_rest_s: number;
	avg_rest_s: number | null;
	rest_drift_s: number;
	swapped_for: string | null;
	note: string | null;
}

export type AppTab = 'athlete' | 'workout' | 'splits' | 'progress' | 'history';
