import { useEffect, useState } from 'react';
import { db, LOCAL_USER_ID } from '../lib/db';
import { receivePlans } from '../lib/liveCoach';
import { supabase } from '../lib/supabase';
import type { ActiveWorkoutSession } from '../types/domain';

type History = { before: ActiveWorkoutSession; after: ActiveWorkoutSession };
export function useLiveCoach(
	user: string,
	session: string | undefined,
	remember: (entry: History | null) => void
) {
	const [notice, setNotice] = useState<{ messages: string[]; focus?: string }>();
	const [offline, setOffline] = useState(false);
	useEffect(() => {
		setNotice(undefined);
		setOffline(false);
		const client = supabase;
		if (!client || !session || user === LOCAL_USER_ID) return;
		let stopped = false,
			loading = false,
			queued = false;
		async function refresh() {
			if (stopped || document.hidden || !client || !session) return;
			if (loading) {
				queued = true;
				return;
			}
			loading = true;
			try {
				const { data, error } = await client
					.from('workout_coach_updates')
					.select('id,user_id,session_id,expected,plan')
					.eq('user_id', user)
					.eq('session_id', session)
					.order('created_at')
					.order('id');
				if (stopped) return;
				setOffline(!!error);
				if (error || !data?.length) return;
				const change = await db.transaction('rw', db.activeSession, async () => {
					const live = await db.activeSession.get('current');
					if (stopped || !live || live.userId !== user || live.sessionId !== session) return;
					const result = receivePlans(live, data);
					if (result) await db.activeSession.put(result.after);
					return result;
				});
				if (!stopped && change) {
					remember(change.focus ? { before: change.before, after: change.after } : null);
					setNotice({ messages: change.messages, focus: change.focus });
				}
			} catch {
				if (!stopped) setOffline(true);
			} finally {
				loading = false;
				if (queued) {
					queued = false;
					void refresh();
				}
			}
		}
		const channel = client
			.channel('workout-coach-' + session)
			.on(
				'postgres_changes',
				{
					event: 'INSERT',
					schema: 'public',
					table: 'workout_coach_updates',
					filter: 'session_id=eq.' + session,
				},
				() => void refresh()
			)
			.subscribe((status) => {
				if (status === 'SUBSCRIBED') void refresh();
			});
		void refresh();
		const interval = window.setInterval(refresh, 20000);
		window.addEventListener('online', refresh);
		document.addEventListener('visibilitychange', refresh);
		return () => {
			stopped = true;
			window.clearInterval(interval);
			window.removeEventListener('online', refresh);
			document.removeEventListener('visibilitychange', refresh);
			void client.removeChannel(channel);
		};
	}, [user, session, remember]);
	return { notice, offline, clear: () => setNotice(undefined) };
}
