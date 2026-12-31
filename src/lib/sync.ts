import { refreshWarmups } from './refreshWarmups';
import { db, LOCAL_USER_ID, setMeta } from './db';
import { isSupabaseConfigured, supabase } from './supabase';
import type {
	ActiveWorkoutDraftRow,
	ActiveWorkoutSession,
	CheckIn,
	Split,
	SplitExercise,
	SyncOp,
	SyncQueueItem,
	SyncTable,
	WorkoutSession,
	WorkoutSet,
} from '../types/domain';

export interface FlushResult {
	status: 'synced' | 'offline' | 'db_paused' | 'sync_error' | 'local_only';
	syncedCount: number;
	pendingCount: number;
	message: string | null;
}

const TABLE_PRIORITY: Record<SyncTable, number> = {
	splits: 0,
	split_exercises: 1,
	workout_sessions: 2,
	workout_sets: 3,
	check_ins: 4,
	active_workout_drafts: 5,
};

const lastPulledDraftSig = new Map<string, string>();

export function isValidCloudDraft(raw: unknown): raw is ActiveWorkoutSession {
	if (!raw || typeof raw !== 'object') return false;
	const d = raw as Record<string, unknown>;
	return (
		typeof d.sessionId === 'string' &&
		d.sessionId.length > 0 &&
		typeof d.splitName === 'string' &&
		typeof d.startedAt === 'string' &&
		Array.isArray(d.exercises) &&
		Boolean(d.restTimer && typeof d.restTimer === 'object')
	);
}

export function draftSyncSignature(draft: ActiveWorkoutSession): {
	fullSig: string;
	majorSig: string;
} {
	const fullSig = JSON.stringify({
		coachReceipts: draft.coachReceipts,
		sessionId: draft.sessionId,
		pausedAt: draft.pausedAt ?? null,
		pausedMs: draft.pausedMs ?? 0,
		pairs: draft.pairs ?? null,
		shortened: !!draft.shortened,
		splitId: draft.splitId,
		splitName: draft.splitName,
		startedAt: draft.startedAt,
		exercises: draft.exercises,
	});
	const majorSig = JSON.stringify({
		sessionId: draft.sessionId,
		pausedAt: draft.pausedAt ?? null,
		shortened: !!draft.shortened,
		pairs: draft.pairs ?? null,
		exercises: draft.exercises.map((ex) => ({
			id: ex.id,
			name: ex.exerciseName,
			swappedFor: ex.swappedFor,
			swapReason: ex.swapReason,
			setCount: ex.sets.length,
			doneSets: ex.sets.filter((s) => s.completed).map((s) => s.id),
			warmupCount: (ex.warmups ?? []).length,
			doneWarmups: (ex.warmups ?? []).filter((w) => w.completed).map((w) => w.id),
		})),
	});
	return { fullSig, majorSig };
}

export function draftSyncPayload(
	userId: string,
	draft: ActiveWorkoutSession
): Record<string, unknown> {
	return {
		id: userId,
		user_id: userId,
		session_id: draft.sessionId,
		draft,
		updated_at: new Date().toISOString(),
	};
}

export function wasDraftPulledUnchanged(userId: string, fullSig: string): boolean {
	return lastPulledDraftSig.get(userId) === fullSig;
}

export function clearPulledDraftSig(userId: string): void {
	lastPulledDraftSig.delete(userId);
}

export function isPausedOrNetworkError(err: unknown): boolean {
	if (!navigator.onLine) return true;
	if (!err || typeof err !== 'object') return false;

	const maybeObj = err as { status?: number; code?: string; message?: string; details?: string };
	const status = maybeObj.status;
	if (status === 503 || status === 504 || status === 520 || status === 540 || status === 0) {
		return true;
	}

	const text =
		`${maybeObj.message ?? ''} ${maybeObj.details ?? ''} ${maybeObj.code ?? ''}`.toLowerCase();
	return (
		text.includes('failed to fetch') ||
		text.includes('networkerror') ||
		text.includes('network request failed') ||
		(text.includes('fetch') && text.includes('error')) ||
		text.includes('paused') ||
		text.includes('timeout') ||
		text.includes('econnrefused') ||
		text.includes('503') ||
		text.includes('540')
	);
}

export function formatSyncError(err: unknown): string {
	if (!err || typeof err !== 'object') return 'Unknown sync error';
	const e = err as { message?: string; status?: number; code?: string };
	if (e.status === 401 || e.status === 403 || e.code === 'PGRST301') {
		return 'Session expired or access denied. Sign in again to resume cloud sync.';
	}
	if (e.code === '42P01' || e.code === 'PGRST205') {
		return 'Cloud table missing. Run supabase/upgrade.sql once in your Supabase SQL Editor.';
	}
	if (e.status === 503 || e.status === 540) {
		return (
			'Supabase project appears paused or unavailable (HTTP ' +
			e.status +
			'). Data is safe locally.'
		);
	}
	return e.message || 'Failed to reach Supabase. Data is safe locally.';
}

export async function enqueueMutation(
	op: SyncOp,
	table: SyncTable,
	recordId: string,
	payload: Record<string, unknown>
): Promise<void> {
	return db.transaction('rw', db.syncQueue, async () => {
		// Coalesce pending upsert on same table + recordId if already queued
		const existing = await db.syncQueue
			.where('table')
			.equals(table)
			.and((item) => item.recordId === recordId)
			.toArray();

		if (existing.length > 0 && op === 'upsert') {
			const latest = existing[existing.length - 1];
			if (latest.op === 'upsert' && latest.seq !== undefined) {
				// Give a changed payload a fresh sequence so an in-flight flush cannot erase it.
				await db.syncQueue.delete(latest.seq);
			}
		}

		if (op === 'delete') {
			const seqsToDelete = existing.map((i) => i.seq).filter((s): s is number => s !== undefined);
			if (seqsToDelete.length > 0) {
				await db.syncQueue.bulkDelete(seqsToDelete);
			}
		}

		await db.syncQueue.add({
			op,
			table,
			recordId,
			payload,
			createdAt: Date.now(),
			retries: 0,
		});
	});
}

let flushInFlight: Promise<FlushResult> | null = null;

export async function flushSyncQueue(
	userId: string | null,
	isLocalOnly: boolean
): Promise<FlushResult> {
	while (flushInFlight) await flushInFlight;
	flushInFlight = runFlush(userId, isLocalOnly).finally(() => {
		flushInFlight = null;
	});
	return flushInFlight;
}

async function runFlush(userId: string | null, isLocalOnly: boolean): Promise<FlushResult> {
	const pending = await db.syncQueue
		.orderBy('seq')
		.filter((item) => item.payload.user_id === userId)
		.toArray();

	if (isLocalOnly || !isSupabaseConfigured || !supabase || !userId) {
		return {
			status: 'local_only',
			syncedCount: 0,
			pendingCount: pending.length,
			message: null,
		};
	}

	if (!navigator.onLine) {
		return {
			status: 'offline',
			syncedCount: 0,
			pendingCount: pending.length,
			message: 'Device is offline. Changes are saved in IndexedDB.',
		};
	}

	if (pending.length === 0) {
		const nowIso = new Date().toISOString();
		await setMeta('lastSyncedAt', nowIso);
		return {
			status: 'synced',
			syncedCount: 0,
			pendingCount: 0,
			message: null,
		};
	}

	// Sort parent records before children, preserving seq order within the same table
	const sorted: SyncQueueItem[] = [...pending].sort((a, b) => {
		const prioDiff = TABLE_PRIORITY[a.table] - TABLE_PRIORITY[b.table];
		if (prioDiff !== 0) return prioDiff;
		return (a.seq ?? 0) - (b.seq ?? 0);
	});

	let syncedCount = 0;

	for (const item of sorted) {
		try {
			if (item.op === 'upsert') {
				const syncedAt = item.table === 'workout_sessions' ? new Date().toISOString() : undefined;
				const payloadWithUser: Record<string, unknown> = {
					...item.payload,
					user_id: userId,
					...(syncedAt ? { synced_at: syncedAt } : {}),
				};

				const { error } = await supabase
					.from(item.table)
					.upsert(payloadWithUser, { onConflict: 'id' });

				if (error) throw error;

				if (item.table === 'workout_sessions' && syncedAt) {
					await db.workoutSessions.update(item.recordId, {
						synced_at: syncedAt,
					});
				}
			} else {
				const { error } = await supabase
					.from(item.table)
					.delete()
					.eq('id', item.recordId)
					.eq('user_id', userId);

				if (error) throw error;
			}

			if (item.seq !== undefined) {
				await db.syncQueue.delete(item.seq);
			}
			syncedCount += 1;
		} catch (err) {
			const code = (err as { code?: string })?.code ?? '';
			if (item.table === 'active_workout_drafts' && (code === '42P01' || code === 'PGRST205')) {
				if (item.seq !== undefined) {
					await db.syncQueue.delete(item.seq);
				}
				continue;
			}
			const msg =
				item.table === 'check_ins' && ['42P01', 'PGRST205'].includes(code)
					? 'Check-ins saved locally. Run supabase/upgrade.sql to enable cloud sync.'
					: formatSyncError(err);
			if (item.seq !== undefined) {
				await db.syncQueue.update(item.seq, {
					retries: item.retries + 1,
					lastError: msg,
				});
			}

			const remaining = await db.syncQueue.count();
			const offlineOrPaused = isPausedOrNetworkError(err);
			return {
				status: !navigator.onLine ? 'offline' : offlineOrPaused ? 'db_paused' : 'sync_error',
				syncedCount,
				pendingCount: remaining,
				message: msg,
			};
		}
	}

	const nowIso = new Date().toISOString();
	await setMeta('lastSyncedAt', nowIso);

	return {
		status: 'synced',
		syncedCount,
		pendingCount: 0,
		message: null,
	};
}

export async function pullFromSupabase(userId: string): Promise<{ ok: boolean; error?: string }> {
	if (!isSupabaseConfigured || !supabase || !navigator.onLine) {
		return { ok: false, error: 'Offline or Supabase not configured' };
	}

	try {
		const pending = await db.syncQueue.toArray();
		const pendingIds = new Set(pending.map((p) => `${p.table}:${p.recordId}`));

		const client = supabase;
		async function pages<T>(table: SyncTable) {
			const rows: T[] = [];
			for (;;) {
				const { data, error } = await client
					.from(table)
					.select('*')
					.eq('user_id', userId)
					.order('id')
					.range(rows.length, rows.length + 499);
				if (error) throw error;
				rows.push(...(data as T[]));
				if (data.length < 500) return rows;
			}
		}
		const [splits, exercises, sessions, sets, checks, cloudDrafts] = await Promise.all([
			pages<Split>('splits'),
			pages<SplitExercise>('split_exercises'),
			pages<WorkoutSession>('workout_sessions'),
			pages<WorkoutSet>('workout_sets'),
			pages<CheckIn>('check_ins').catch((error) => {
				// Keep legacy projects usable until the new table is installed.
				if (error.code === 'PGRST205' || error.code === '42P01') return [];
				throw error;
			}),
			pages<ActiveWorkoutDraftRow>('active_workout_drafts').catch((error) => {
				if (error.code === 'PGRST205' || error.code === '42P01') return [];
				throw error;
			}),
		]);

		await db.transaction(
			'rw',
			[
				db.splits,
				db.splitExercises,
				db.workoutSessions,
				db.workoutSets,
				db.checkIns,
				db.activeSession,
				db.syncQueue,
			],
			async () => {
				for (const item of await db.syncQueue.toArray())
					pendingIds.add(item.table + ':' + item.recordId);
				await db.checkIns.bulkPut(checks.filter((row) => !pendingIds.has('check_ins:' + row.id)));
				const remoteSplits = splits.filter((row) => !pendingIds.has(`splits:${row.id}`));
				if (remoteSplits.length > 0) {
					await db.splits.bulkPut(remoteSplits);
				}

				const remoteExercises = exercises.filter(
					(row) => !pendingIds.has(`split_exercises:${row.id}`)
				);
				if (remoteExercises.length > 0) {
					await db.splitExercises.bulkPut(remoteExercises);
				}

				const remoteSessions = sessions.filter(
					(row) => !pendingIds.has(`workout_sessions:${row.id}`)
				);
				if (remoteSessions.length > 0) {
					await db.workoutSessions.bulkPut(remoteSessions);
				}

				const remoteSets = sets.filter((row) => !pendingIds.has(`workout_sets:${row.id}`));
				if (remoteSets.length > 0) {
					await db.workoutSets.bulkPut(remoteSets);
				}

				const cloudRow = cloudDrafts[0];
				const cloudDraft = cloudRow?.draft;
				if (
					cloudDraft &&
					isValidCloudDraft(cloudDraft) &&
					!pendingIds.has(`active_workout_drafts:${userId}`) &&
					!(await db.activeSession.get('current')) &&
					!(await db.workoutSessions.get(cloudDraft.sessionId)) &&
					!remoteSessions.some((s) => s.id === cloudDraft.sessionId)
				) {
					const restored: ActiveWorkoutSession = { ...cloudDraft, id: 'current', userId };
					await db.activeSession.put(restored);
					lastPulledDraftSig.set(userId, draftSyncSignature(restored).fullSig);
				}
				const active = await db.activeSession.get('current');
				if (active?.userId === userId) {
					const refreshed = refreshWarmups(active, remoteExercises);
					if (refreshed !== active) await db.activeSession.put(refreshed);
				}
			}
		);

		await setMeta('lastSyncedAt', new Date().toISOString());
		return { ok: true };
	} catch (err) {
		return { ok: false, error: formatSyncError(err) };
	}
}

/**
 * Transfers any splits, exercises, sessions, sets, and local profile/meta created in Local Only
 * mode (`LOCAL_USER_ID`) to a newly signed-in Supabase user and queues them for sync.
 */
export async function migrateLocalDataToUser(newUserId: string): Promise<number> {
	if (!newUserId || newUserId === LOCAL_USER_ID) return 0;

	const metaPrefixes = ['athlete:', 'planner:', 'goals:', 'backup:'];
	const [checks, localSplits, localExercises, localSessions, localSets, active, localMeta] =
		await Promise.all([
			db.checkIns.where('user_id').equals(LOCAL_USER_ID).toArray(),
			db.splits.where('user_id').equals(LOCAL_USER_ID).toArray(),
			db.splitExercises.where('user_id').equals(LOCAL_USER_ID).toArray(),
			db.workoutSessions.where('user_id').equals(LOCAL_USER_ID).toArray(),
			db.workoutSets.where('user_id').equals(LOCAL_USER_ID).toArray(),
			db.activeSession.get('current'),
			Promise.all(metaPrefixes.map((p) => db.appMeta.get(p + LOCAL_USER_ID))),
		]);

	const total =
		checks.length +
		localSplits.length +
		localExercises.length +
		localSessions.length +
		localSets.length;
	const hasMeta = localMeta.some(Boolean);

	if (total === 0 && active?.userId !== LOCAL_USER_ID && !hasMeta) {
		return 0;
	}

	await db.transaction(
		'rw',
		[
			db.splits,
			db.splitExercises,
			db.workoutSessions,
			db.workoutSets,
			db.checkIns,
			db.activeSession,
			db.syncQueue,
			db.appMeta,
		],
		async () => {
			for (const row of checks) {
				const migrated = { ...row, id: newUserId + ':' + row.day, user_id: newUserId };
				await db.checkIns.delete(row.id);
				await db.syncQueue.where('recordId').equals(row.id).delete();
				await db.checkIns.put(migrated);
				await enqueueMutation('upsert', 'check_ins', migrated.id, migrated);
			}
			for (const s of localSplits) {
				const migrated = { ...s, user_id: newUserId };
				await db.splits.put(migrated);
				await enqueueMutation('upsert', 'splits', migrated.id, { ...migrated });
			}
			for (const ex of localExercises) {
				const migrated = { ...ex, user_id: newUserId };
				await db.splitExercises.put(migrated);
				await enqueueMutation('upsert', 'split_exercises', migrated.id, {
					...migrated,
				});
			}
			for (const sess of localSessions) {
				const migrated = { ...sess, user_id: newUserId };
				await db.workoutSessions.put(migrated);
				await enqueueMutation('upsert', 'workout_sessions', migrated.id, {
					...migrated,
				});
			}
			for (const ws of localSets) {
				const migrated = { ...ws, user_id: newUserId };
				await db.workoutSets.put(migrated);
				await enqueueMutation('upsert', 'workout_sets', migrated.id, { ...migrated });
			}
			if (active && active.userId === LOCAL_USER_ID) {
				await db.activeSession.put({ ...active, userId: newUserId });
			}
			for (let i = 0; i < metaPrefixes.length; i++) {
				const row = localMeta[i];
				if (!row) continue;
				const destKey = metaPrefixes[i] + newUserId;
				if (!(await db.appMeta.get(destKey))) {
					await db.appMeta.put({ key: destKey, value: row.value });
				}
			}
		}
	);

	if (typeof localStorage !== 'undefined') {
		const localStep = localStorage.getItem('step:' + LOCAL_USER_ID);
		if (localStep && !localStorage.getItem('step:' + newUserId)) {
			localStorage.setItem('step:' + newUserId, localStep);
		}
	}

	return total;
}
