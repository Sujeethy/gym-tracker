import { updateProfile } from '../hooks/useAthlete';
import { db, LOCAL_USER_ID } from './db';
import { isNativeAndroid, shareNativeFile } from './nativeTimer';
import type { Snapshot } from './restore';
const bytes = new TextEncoder();
async function passwordKey(pass: string, salt: Uint8Array<ArrayBuffer>) {
	const key = await crypto.subtle.importKey('raw', bytes.encode(pass), 'PBKDF2', false, [
		'deriveKey',
	]);
	return crypto.subtle.deriveKey(
		{ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
		key,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt']
	);
}
function b64(data: Uint8Array) {
	let value = '';
	for (let i = 0; i < data.length; i += 8192)
		value += String.fromCharCode(...data.subarray(i, i + 8192));
	return btoa(value);
}
const decode = (str: string) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
export async function seal(json: string, password: string) {
	const salt = crypto.getRandomValues(new Uint8Array(16)),
		iv = crypto.getRandomValues(new Uint8Array(12));
	const key = await passwordKey(password, salt);
	const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes.encode(json));
	return JSON.stringify({
		ironlogEncrypted: 1,
		salt: b64(salt),
		iv: b64(iv),
		data: b64(new Uint8Array(data)),
	});
}
export async function unseal(json: string, password: string) {
	const envelope = JSON.parse(json);
	if (envelope.ironlogEncrypted !== 1) throw Error('Unknown version');
	const key = await passwordKey(password, decode(envelope.salt));
	return new TextDecoder().decode(
		await crypto.subtle.decrypt(
			{ name: 'AES-GCM', iv: decode(envelope.iv) },
			key,
			decode(envelope.data)
		)
	);
}
export function saveFile(text: string, name: string, mime = 'application/json') {
	if (isNativeAndroid()) {
		void shareNativeFile(new Blob([text], { type: mime }), name, mime);
		return;
	}
	const link = document.createElement('a');
	link.href = URL.createObjectURL(new Blob([text], { type: mime }));
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export function csvCell(value: unknown) {
	let str = String(value ?? '');
	if (/^\s*[=+@-]/.test(str)) str = "'" + str;
	return '"' + str.replaceAll('"', '""') + '"';
}
export async function compareBackup(snapshot: Snapshot, expected?: string) {
	const { workoutSessions, workoutSets, checkIns, appMeta } = db;
	return db.transaction(
		expected ? 'rw' : 'r',
		[workoutSessions, workoutSets, checkIns, appMeta],
		async () => {
			const [sessions, sets, checks] = await Promise.all([
				workoutSessions.toArray(),
				workoutSets.toArray(),
				checkIns.toArray(),
			]);
			const missing = snapshot.sessions.filter(
				(s) =>
					!sessions.some(
						(old) =>
							old.id === s.id || (old.user_id === LOCAL_USER_ID && old.started_at === s.started_at)
					)
			);
			const ids = new Set(missing.map((s) => s.id));
			const work = snapshot.sets.filter((s) => ids.has(s.session_id));
			if (work.some((s) => sets.some((old) => old.id === s.id))) throw Error('Set collision');
			const entries = snapshot.checkIns.filter((c) => !checks.some((old) => old.id === c.id));
			const token = JSON.stringify([missing.map((s) => s.id), entries.map((c) => c.id)]);
			if (expected) {
				if (token !== expected) throw Error('Changed');
				await workoutSessions.bulkAdd(missing);
				await workoutSets.bulkAdd(work);
				await checkIns.bulkAdd(entries);
				if (snapshot.athlete?.tags) {
					const imported = Object.fromEntries(
						work
							.filter((s) => snapshot.athlete?.tags?.[s.id])
							.map((s) => [s.id, snapshot.athlete!.tags![s.id]])
					);
					await updateProfile(LOCAL_USER_ID, (p) => ({ ...p, tags: { ...imported, ...p.tags } }));
				}
			}
			return {
				token,
				newSessions: missing.length,
				newSets: work.length,
				newChecks: entries.length,
				skipped:
					snapshot.sessions.length - missing.length + snapshot.checkIns.length - entries.length,
			};
		}
	);
}
