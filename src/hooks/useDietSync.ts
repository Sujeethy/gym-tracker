import { useState, useEffect } from 'react';
import { LOCAL_USER_ID, db } from '../lib/db';
import { parseProfileSafe, profileKey, type Profile } from '../lib/athlete';
import { supabase } from '../lib/supabase';
import { getMenu } from '../lib/cloudMenu';
import { menuSchema } from '../lib/menu';
import { dietDay } from '../lib/dietSchema';
import { updateProfile } from './useAthlete';

export function useDietSync(uid: string, p: Profile) {
	const [message, say] = useState('');
	const [retry, refresh] = useState(0);
	const [conflict, setConflict] = useState('');
	const pending = Object.entries(p.dietSync ?? {})
		.flatMap(([day, s]) => (s.pending ? [day + s.pending] : []))
		.join();
	const client = supabase;
	const enabled = client && uid !== LOCAL_USER_ID;
	useEffect(() => {
		if (!enabled) return;
		let live = true;
		const online = () => refresh((n) => n + 1);
		window.addEventListener('online', online);
		async function sync() {
			if (!client) return;
			say('Syncing meals…');
			try {
				const local = parseProfileSafe(
					JSON.parse((await db.appMeta.get(profileKey(uid)))?.value ?? '{}')
				);
				if (local.menu && !local.menu.cloud) {
					if (live) say('Imported menu · saved on this device');
					return;
				}
				const menu = await getMenu(uid);
				if (!live) return;
				if (!menu) {
					say('No active Supabase menu found.');
					return;
				}
				await updateProfile(uid, (v) => (v.menu && !v.menu.cloud ? v : { ...v, menu }));
				const remote = new Map<string, { revision: string; snapshot: unknown }>();
				for (let start = 0; ;) {
					const { data, error } = await client
						.from('diet_logs')
						.select('day,revision,snapshot')
						.eq('user_id', uid)
						.order('day')
						.range(start, start + 99);
					if (error) throw error;
					if (!live) return;
					for (const r of data) remote.set(r.day, r);
					if (data.length < 100) break;
					start += data.length;
				}
				let clash = '';
				for (const [day, s] of Object.entries(local.dietSync ?? {})) {
					if (!s.pending || !local.diet?.[day] || !live) continue;
					const old = remote.get(day);
					if (old?.revision === s.pending) continue;
					if (old?.revision !== s.revision) {
						clash = day;
						continue;
					}
					const snapshot = { day: local.diet[day], menu: local.dietMenus?.[day] ?? menu };
					const row = { user_id: uid, day, revision: s.pending, snapshot };
					const q = client.from('diet_logs');
					const result = await (
						s.revision
							? q
									.update({ revision: s.pending, snapshot })
									.eq('user_id', uid)
									.eq('day', day)
									.eq('revision', s.revision)
							: q.insert(row)
					)
						.select('revision')
						.single();
					if (result.error) throw result.error;
					remote.set(day, row);
				}
				if (!live) return;
				await updateProfile(uid, (v) => {
					const diet = { ...v.diet },
						dietMenus = { ...v.dietMenus },
						dietSync = { ...v.dietSync };
					for (const [key, r] of remote) {
						const meta = dietSync[key];
						if (meta?.pending && meta.pending !== r.revision) {
							if (local.dietSync?.[key]?.pending === r.revision)
								dietSync[key] = { ...meta, revision: r.revision };
							continue;
						}
						if (meta?.revision === r.revision || (!meta && diet[key])) continue;
						const snap = r.snapshot as { day: unknown; menu: unknown };
						diet[key] = dietDay.parse(snap.day);
						dietMenus[key] = menuSchema.parse(snap.menu);
						dietSync[key] = { revision: r.revision };
					}
					return { ...v, diet, dietMenus, dietSync };
				});
				if (live) {
					setConflict(clash);
					say(clash ? 'Different edits on ' + clash : 'Meals synced');
				}
			} catch {
				if (live) say('Sync unavailable · using device storage');
			}
		}
		void sync();
		return () => {
			live = false;
			window.removeEventListener('online', online);
		};
	}, [uid, retry, pending, enabled, client]);
	async function resolve(keep: boolean) {
		if (!client || !conflict) return;
		const { data, error } = await client
			.from('diet_logs')
			.select('revision,snapshot')
			.eq('user_id', uid)
			.eq('day', conflict)
			.single();
		if (error) {
			say('Unable to load other edits. Retry sync.');
			return;
		}
		await updateProfile(uid, (v) => ({
			...v,
			...(!keep
				? {
						diet: { ...v.diet, [conflict]: dietDay.parse(data.snapshot.day) },
						dietMenus: { ...v.dietMenus, [conflict]: menuSchema.parse(data.snapshot.menu) },
					}
				: {}),
			dietSync: {
				...v.dietSync,
				[conflict]: { revision: data.revision, pending: keep ? crypto.randomUUID() : undefined },
			},
		}));
		setConflict('');
		refresh((n) => n + 1);
	}
	return { message, conflict, resolve, refresh: () => refresh((n) => n + 1) };
}
