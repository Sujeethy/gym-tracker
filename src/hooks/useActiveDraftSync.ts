import { useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, LOCAL_USER_ID } from '../lib/db';
import { isSupabaseConfigured } from '../lib/supabase';
import {
	clearPulledDraftSig,
	draftSyncPayload,
	draftSyncSignature,
	enqueueMutation,
	wasDraftPulledUnchanged,
} from '../lib/sync';
import type { ActiveWorkoutSession } from '../types/domain';

const MAJOR_DEBOUNCE_MS = 400;
const MINOR_DEBOUNCE_MS = 3000;

export function useActiveDraftSync(
	userId: string | null,
	isLocalOnly: boolean,
	onTriggerSync: () => void
): void {
	const enabled = Boolean(
		userId && userId !== LOCAL_USER_ID && !isLocalOnly && isSupabaseConfigured
	);
	const draft = useLiveQuery(async () => {
		if (!enabled) return null;
		const row = await db.activeSession.get('current');
		return row ?? null;
	}, [enabled]);

	const triggerRef = useRef(onTriggerSync);
	triggerRef.current = onTriggerSync;

	const timerRef = useRef<number | null>(null);
	const pendingDraftRef = useRef<{
		userId: string;
		draft: ActiveWorkoutSession;
		fullSig: string;
		majorSig: string;
	} | null>(null);
	const lastEnqueuedSigRef = useRef('');
	const lastMajorSigRef = useRef('');

	useEffect(() => {
		lastEnqueuedSigRef.current = '';
		lastMajorSigRef.current = '';
		pendingDraftRef.current = null;
		if (timerRef.current !== null) {
			window.clearTimeout(timerRef.current);
			timerRef.current = null;
		}
	}, [userId, enabled]);

	useEffect(() => {
		const flushPending = () => {
			if (timerRef.current !== null) {
				window.clearTimeout(timerRef.current);
				timerRef.current = null;
			}
			const pending = pendingDraftRef.current;
			if (!pending) return;
			pendingDraftRef.current = null;
			lastEnqueuedSigRef.current = pending.fullSig;
			lastMajorSigRef.current = pending.majorSig;
			void enqueueMutation(
				'upsert',
				'active_workout_drafts',
				pending.userId,
				draftSyncPayload(pending.userId, pending.draft)
			).then(() => triggerRef.current());
		};

		const onVisibility = () => {
			if (document.hidden) flushPending();
		};
		document.addEventListener('visibilitychange', onVisibility);
		return () => {
			document.removeEventListener('visibilitychange', onVisibility);
		};
	}, []);

	useEffect(() => {
		if (!enabled || !userId || draft === undefined) return;

		if (!draft || draft.userId !== userId) {
			if (timerRef.current !== null) {
				window.clearTimeout(timerRef.current);
				timerRef.current = null;
			}
			pendingDraftRef.current = null;
			lastEnqueuedSigRef.current = '';
			lastMajorSigRef.current = '';
			if (!draft) clearPulledDraftSig(userId);
			return;
		}

		const { fullSig, majorSig } = draftSyncSignature(draft);
		if (wasDraftPulledUnchanged(userId, fullSig)) {
			lastEnqueuedSigRef.current = fullSig;
			lastMajorSigRef.current = majorSig;
			pendingDraftRef.current = null;
			if (timerRef.current !== null) {
				window.clearTimeout(timerRef.current);
				timerRef.current = null;
			}
			return;
		}

		if (fullSig === lastEnqueuedSigRef.current) return;

		const isMajor = majorSig !== lastMajorSigRef.current;
		const delay = isMajor ? MAJOR_DEBOUNCE_MS : MINOR_DEBOUNCE_MS;

		pendingDraftRef.current = { userId, draft, fullSig, majorSig };
		if (timerRef.current !== null) {
			window.clearTimeout(timerRef.current);
		}
		timerRef.current = window.setTimeout(() => {
			timerRef.current = null;
			const pending = pendingDraftRef.current;
			if (!pending) return;
			pendingDraftRef.current = null;
			lastEnqueuedSigRef.current = pending.fullSig;
			lastMajorSigRef.current = pending.majorSig;
			void enqueueMutation(
				'upsert',
				'active_workout_drafts',
				pending.userId,
				draftSyncPayload(pending.userId, pending.draft)
			).then(() => triggerRef.current());
		}, delay);
	}, [enabled, userId, draft]);

	useEffect(() => {
		return () => {
			if (timerRef.current !== null) {
				window.clearTimeout(timerRef.current);
				timerRef.current = null;
			}
		};
	}, []);
}
