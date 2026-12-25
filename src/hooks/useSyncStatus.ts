import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getMeta } from '../lib/db';
import { flushSyncQueue, pullFromSupabase } from '../lib/sync';
import { isSupabaseConfigured } from '../lib/supabase';
import type { SyncState, SyncStatus } from '../types/domain';

export function useSyncStatus(userId: string | null, isLocalOnly: boolean) {
	const pendingCount = useLiveQuery(() => db.syncQueue.filter(item => item.payload.user_id === userId).count(), [userId], 0);
	const [isOnline, setIsOnline] = useState<boolean>(() =>
		typeof navigator !== 'undefined' ? navigator.onLine : true
	);
	const [isSyncing, setIsSyncing] = useState(false);
	const [dbPaused, setDbPaused] = useState(false);
	const [syncError, setSyncError] = useState(false);
	const [bannerMessage, setBannerMessage] = useState<string | null>(null);
	const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

	useEffect(() => {
		void getMeta('lastSyncedAt').then(setLastSyncedAt);
	}, []);

	const syncNow = useCallback(
		async (options?: { pull?: boolean }) => {
			if (!userId) return;
			if (isLocalOnly || !isSupabaseConfigured) {
				return;
			}
			if (!navigator.onLine) {
				setIsOnline(false);
				return;
			}

			setIsSyncing(true);
			const res = await flushSyncQueue(userId, isLocalOnly);
			if (res.status === 'db_paused') {
				setDbPaused(true);
				setSyncError(false);
				setBannerMessage(res.message);
				// A missing optional check-in table must not stop legacy workout downloads.
				if (options?.pull && res.message?.includes('upgrade.sql')) await pullFromSupabase(userId);
			} else if (res.status === 'sync_error') {
				setDbPaused(false);
				setSyncError(true);
				setBannerMessage(res.message);
				if (options?.pull && res.message?.includes('upgrade.sql')) await pullFromSupabase(userId);
			} else if (res.status === 'offline') {
				setIsOnline(false);
				setBannerMessage(res.message);
			} else if (res.status === 'synced') {
				setDbPaused(false);
				setSyncError(false);
				setBannerMessage(null);
				if (options?.pull) {
					const pullRes = await pullFromSupabase(userId);
					if (!pullRes.ok && pullRes.error) {
						setSyncError(true);
						setBannerMessage(pullRes.error);
					}
				}
				const metaTs = await getMeta('lastSyncedAt');
				setLastSyncedAt(metaTs);
			}
			setIsSyncing(false);
		},
		[userId, isLocalOnly]
	);

	// Initial pull + flush when signed in and online
	useEffect(() => {
		if (!userId || isLocalOnly || !isSupabaseConfigured || !navigator.onLine) return;
		void syncNow({ pull: true });
	}, [userId, isLocalOnly, syncNow]);

	useEffect(() => {
		const handleOnline = () => {
			setIsOnline(true);
			void syncNow({ pull: false });
		};
		const handleOffline = () => {
			setIsOnline(false);
		};
		window.addEventListener('online', handleOnline);
		window.addEventListener('offline', handleOffline);
		return () => {
			window.removeEventListener('online', handleOnline);
			window.removeEventListener('offline', handleOffline);
		};
	}, [syncNow]);

	let state: SyncState = 'synced';
	if (isLocalOnly || !isSupabaseConfigured) {
		state = 'local_only';
	} else if (isSyncing) {
		state = 'syncing';
	} else if (dbPaused) {
		state = 'db_paused';
	} else if (syncError) {
		state = 'sync_error';
	} else if (!isOnline || pendingCount > 0) {
		state = 'offline';
	}

	const status: SyncStatus = {
		state,
		pendingCount,
		lastSyncedAt,
		message: bannerMessage,
	};

	return {
		status,
		isOnline,
		syncNow,
		dismissBanner: () => setBannerMessage(null),
	};
}
