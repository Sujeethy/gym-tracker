import 'fake-indexeddb/auto';
import { receivePlans } from '../liveCoach';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db';
import {
	clearPulledDraftSig,
	draftSyncPayload,
	draftSyncSignature,
	enqueueMutation,
	flushSyncQueue,
	pullFromSupabase,
	wasDraftPulledUnchanged,
} from '../sync';
import type {
	ActiveWorkoutDraftRow,
	ActiveWorkoutSession,
	WorkoutSession,
} from '../../types/domain';

const { ops, mockUpsert, mockDeleteEq, mockRange } = vi.hoisted(() => ({
	ops: [] as string[],
	mockUpsert: vi.fn(async (table: string, _payload: unknown) => {
		ops.push(`upsert:${table}`);
		return { error: null as { code?: string; message?: string } | null };
	}),
	mockDeleteEq: vi.fn(async (table: string) => {
		ops.push(`delete:${table}`);
		return { error: null as { code?: string; message?: string } | null };
	}),
	mockRange: vi.fn(async (_table: string, _start: number, _end: number) => ({
		data: [] as unknown[],
		error: null as { code?: string; message?: string } | null,
	})),
}));

vi.mock('../supabase', () => ({
	isSupabaseConfigured: true,
	supabase: {
		from(table: string) {
			return {
				upsert: (payload: unknown) => mockUpsert(table, payload),
				delete() {
					return {
						eq() {
							return {
								eq: () => mockDeleteEq(table),
							};
						},
					};
				},
				select() {
					return this;
				},
				eq() {
					return this;
				},
				gte() {
					return this;
				},
				order() {
					return this;
				},
				range: (start: number, end: number) => mockRange(table, start, end),
			};
		},
	},
}));

const USER_ID = '11111111-1111-1111-1111-111111111111';
const SESSION_ID = '22222222-2222-2222-2222-222222222222';

function makeDraft(overrides?: Partial<ActiveWorkoutSession>): ActiveWorkoutSession {
	return {
		id: 'current',
		sessionId: SESSION_ID,
		userId: USER_ID,
		splitId: '33333333-3333-3333-3333-333333333333',
		splitName: 'Push',
		startedAt: '2026-12-24T10:00:00.000Z',
		exercises: [
			{
				id: 'ex-1',
				splitExerciseId: null,
				exerciseName: 'Bench Press',
				plannedExerciseName: 'Bench Press',
				targetSets: 3,
				targetRepRange: '8-10',
				targetRestSec: 120,
				backups: [],
				notes: '',
				swappedFor: null,
				swapReason: null,
				sets: [
					{
						id: 'set-1',
						setNumber: 1,
						weightKg: 60,
						reps: 8,
						rir: 2,
						lastWeightKg: 60,
						lastReps: 8,
						completed: false,
						completedAt: null,
						actualRestSec: null,
						note: '',
					},
				],
			},
		],
		restTimer: {
			startedAt: null,
			targetSec: 120,
			exerciseName: '',
			alerted: false,
			muted: false,
		},
		...overrides,
	};
}

describe('active_workout_drafts sync', () => {
	beforeEach(async () => {
		vi.stubGlobal('navigator', { onLine: true });
		ops.length = 0;
		mockUpsert.mockClear();
		mockDeleteEq.mockClear();
		mockRange.mockClear();
		clearPulledDraftSig(USER_ID);
		await db.activeSession.clear();
		await db.workoutSessions.clear();
		await db.workoutSets.clear();
		await db.syncQueue.clear();
		await db.appMeta.clear();
	});

	it('coalesces multiple draft upserts and orders draft delete after session and sets', async () => {
		const first = makeDraft();
		const second = makeDraft({
			exercises: [
				{
					...first.exercises[0],
					sets: [{ ...first.exercises[0].sets[0], weightKg: 65, completed: true }],
				},
			],
		});
		await enqueueMutation(
			'upsert',
			'active_workout_drafts',
			USER_ID,
			draftSyncPayload(USER_ID, first)
		);
		await enqueueMutation(
			'upsert',
			'active_workout_drafts',
			USER_ID,
			draftSyncPayload(USER_ID, second)
		);
		expect(await db.syncQueue.count()).toBe(1);

		await enqueueMutation('delete', 'active_workout_drafts', USER_ID, {
			id: USER_ID,
			user_id: USER_ID,
		});
		await enqueueMutation('upsert', 'workout_sessions', SESSION_ID, {
			id: SESSION_ID,
			user_id: USER_ID,
		});
		await enqueueMutation('upsert', 'workout_sets', 'set-1', {
			id: 'set-1',
			user_id: USER_ID,
			session_id: SESSION_ID,
		});

		const res = await flushSyncQueue(USER_ID, false);
		expect(res.status).toBe('synced');
		expect(ops).toEqual([
			'upsert:workout_sessions',
			'upsert:workout_sets',
			'delete:active_workout_drafts',
		]);
	});

	it('drops optional draft queue item when table is missing without blocking workout sync', async () => {
		mockUpsert.mockImplementation(async (table: string) => {
			ops.push(`upsert:${table}`);
			if (table === 'active_workout_drafts') {
				return { error: { code: 'PGRST205', message: 'table not found' } };
			}
			return { error: null };
		});

		await enqueueMutation(
			'upsert',
			'active_workout_drafts',
			USER_ID,
			draftSyncPayload(USER_ID, makeDraft())
		);
		await enqueueMutation('upsert', 'workout_sessions', SESSION_ID, {
			id: SESSION_ID,
			user_id: USER_ID,
		});

		const res = await flushSyncQueue(USER_ID, false);
		expect(res.status).toBe('synced');
		expect(res.pendingCount).toBe(0);
		expect(await db.syncQueue.count()).toBe(0);
		expect(ops).toEqual(['upsert:workout_sessions', 'upsert:active_workout_drafts']);
	});

	it('restores a cloud draft only when no local active session or completed session exists', async () => {
		const cloudDraft = makeDraft();
		const cloudRow: ActiveWorkoutDraftRow = {
			id: USER_ID,
			user_id: USER_ID,
			session_id: SESSION_ID,
			draft: cloudDraft,
			updated_at: '2026-12-24T10:05:00.000Z',
		};
		mockRange.mockImplementation(async (table: string) => {
			if (table === 'active_workout_drafts') return { data: [cloudRow], error: null };
			return { data: [], error: null };
		});

		expect(await pullFromSupabase(USER_ID)).toEqual({ ok: true });
		const restored = await db.activeSession.get('current');
		expect(restored?.sessionId).toBe(SESSION_ID);
		expect(wasDraftPulledUnchanged(USER_ID, draftSyncSignature(restored!).fullSig)).toBe(true);

		// Never overwrite an existing local active session
		const localNewer = makeDraft({ sessionId: '99999999-9999-9999-9999-999999999999' });
		await db.activeSession.put(localNewer);
		expect(await pullFromSupabase(USER_ID)).toEqual({ ok: true });
		expect((await db.activeSession.get('current'))?.sessionId).toBe(localNewer.sessionId);

		// Never resurrect an already-finished workout
		await db.activeSession.clear();
		const completed: WorkoutSession = {
			id: SESSION_ID,
			user_id: USER_ID,
			split_id: null,
			split_name: 'Push',
			started_at: '2026-12-24T10:00:00.000Z',
			ended_at: '2026-12-24T11:00:00.000Z',
			total_duration_sec: 3600,
			total_rest_drift_sec: 0,
			session_note: '',
			synced_at: '2026-12-24T11:00:00.000Z',
		};
		await db.workoutSessions.put(completed);
		expect(await pullFromSupabase(USER_ID)).toEqual({ ok: true });
		expect(await db.activeSession.get('current')).toBeUndefined();
	});

	it('excludes restTimer changes from signatures while distinguishing minor and major edits', () => {
		const base = makeDraft();
		const timerChanged = makeDraft({
			restTimer: {
				startedAt: 1797937450000,
				targetSec: 150,
				exerciseName: 'Bench Press',
				alerted: true,
				muted: true,
			},
		});
		const weightChanged = makeDraft({
			exercises: [
				{
					...base.exercises[0],
					sets: [{ ...base.exercises[0].sets[0], weightKg: 62.5 }],
				},
			],
		});
		const setCompleted = makeDraft({
			exercises: [
				{
					...base.exercises[0],
					sets: [{ ...base.exercises[0].sets[0], completed: true }],
				},
			],
		});

		const baseSig = draftSyncSignature(base);
		expect(draftSyncSignature(timerChanged)).toEqual(baseSig);
		expect(draftSyncSignature(weightChanged).fullSig).not.toBe(baseSig.fullSig);
		expect(draftSyncSignature(weightChanged).majorSig).toBe(baseSig.majorSig);
		expect(draftSyncSignature(setCompleted).majorSig).not.toBe(baseSig.majorSig);
	});
});

describe('live session edits', () => {
	const command = (draft: ActiveWorkoutSession) => ({
		id: crypto.randomUUID(),
		user_id: draft.userId,
		session_id: draft.sessionId,
		expected: structuredClone(draft.exercises[0]),
		plan: {
			name: 'Bench Press',
			sets: [
				{ weightKg: 50, reps: 10 },
				{ weightKg: 45, reps: 11 },
			],
		},
	});
	it('prefills upcoming rows without marking them done and supports undo without replay', () => {
		const draft = makeDraft();
		const row = command(draft);
		const result = receivePlans(draft, [row, row])!;
		expect(result.after.exercises[0].sets.map((s) => [s.completed, s.weightKg, s.reps])).toEqual([
			[false, 50, 10],
			[false, 45, 11],
		]);
		expect(result.after.exercises[0].sets[0].id).toBe('set-1');
		expect(receivePlans(result.after, [row])).toBeNull();
		expect(receivePlans(result.before, [row])).toBeNull();
		expect(result.before.exercises).toEqual(draft.exercises);
		expect(draftSyncSignature(result.before).fullSig).not.toBe(draftSyncSignature(draft).fullSig);
	});
	it('keeps completed work, timers and previous rest targets on a mid-lift switch', () => {
		const draft = makeDraft();
		const lift = draft.exercises[0];
		const done = {
			...lift.sets[0],
			id: 'logged',
			completed: true,
			completedAt: draft.startedAt,
			note: 'saved',
		};
		lift.sets.unshift(done);
		const row = command(draft);
		const result = receivePlans(draft, [
			{ ...row, plan: { ...row.plan, name: 'Machine press', restSec: 90 } },
		])!;
		const [first, second] = result.after.exercises;
		expect(first.sets).toEqual([done]);
		expect(first.targetRestSec).toBe(120);
		expect(second.swappedFor).toBe('Bench Press');
		expect(second.targetRestSec).toBe(90);
		expect(second.sets.every((s) => !s.completed && s.lastWeightKg === null)).toBe(true);
		expect(result.after.restTimer).toEqual(draft.restTimer);
	});
	it('rejects mismatched users, stale snapshots, invalid loads and other sessions', () => {
		const draft = makeDraft();
		const row = command(draft);
		expect(
			receivePlans(draft, [
				{ ...row, user_id: 'stranger' },
				{ ...row, session_id: 'old' },
				{ ...row, plan: { ...row.plan, sets: [{ weightKg: -2, reps: 5 }] } },
			])
		).toBeNull();
		draft.exercises[0].sets[0].reps++;
		expect(receivePlans(draft, [row])!.after.exercises).toEqual(draft.exercises);
	});
	it('adds a new exercise only once and preserves the rest of the session', () => {
		const draft = makeDraft();
		const row = command(draft);
		const add = { ...row, expected: null, plan: { ...row.plan, name: 'Row' } };
		const result = receivePlans(draft, [add, add])!;
		expect(result.after.exercises.map((e) => e.exerciseName)).toEqual(['Bench Press', 'Row']);
		expect(result.after.exercises[0]).toEqual(draft.exercises[0]);
	});
});
