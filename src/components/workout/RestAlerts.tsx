import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, useRef } from 'react';
import { db } from '../../lib/db';
import { playRestCompleteChime, unlockAudio, vibrateRestComplete } from '../../lib/audio';
import { Sheet } from './Tools';
const storage = 'ironlog:rest-pair';
const enabled = 'ironlog:rest-notifications';
const apkUrl =
	'https://github.com/Sujeethy/gym-tracker/releases/download/android-timer/IronLog-Rest.apk';
function token() {
	const hash = location.hash.slice(1);
	if (/^ironTimer=[a-f0-9-]{36}$/.test(hash)) {
		localStorage.setItem(storage, hash.slice(10));
		history.replaceState(history.state, '', location.pathname + location.search);
	}
	return localStorage.getItem(storage) || '';
}
async function command(key: string, due: number, muted: boolean) {
	const res = await fetch('http://127.0.0.1:39476/rest', {
		method: 'POST',
		targetAddressSpace: 'loopback',
		cache: 'no-store',
		referrerPolicy: 'no-referrer',
		redirect: 'error',
		signal: AbortSignal.timeout(20000),
		headers: { 'X-Iron-Key': key, 'X-Iron-Due': String(due), 'X-Iron-Mute': muted ? '1' : '0' },
	} as RequestInit);
	if (res.status !== 204) throw Error();
}
export default function RestAlerts({ uid, silent }: { uid: string; silent: boolean }) {
	const session = useLiveQuery(async () => {
		const d = await db.activeSession.get('current');
		return d?.userId === uid ? d : null;
	}, [uid]);
	const [key, pair] = useState(token),
		[state, status] = useState(''),
		[show, open] = useState(false),
		[tries, retry] = useState(0);
	const [web, setWeb] = useState(() => localStorage.getItem(enabled) === '1'),
		[msg, say] = useState('');
	const timer = session?.restTimer;
	const began = timer?.startedAt,
		sec = timer?.targetSec ?? 0,
		muted = !!timer?.muted || silent;
	const due = began && !session?.pausedAt ? began + sec * 1000 : 0;
	const connected = useRef(0),
		pending = useRef(Promise.resolve());
	const id = session?.sessionId;
	useEffect(() => {
		const read = () => pair(token());
		const showSheet = () => open(true);
		window.addEventListener('hashchange', read);
		window.addEventListener('storage', read);
		window.addEventListener('ironlog:rest-alerts', showSheet);
		return () => {
			window.removeEventListener('hashchange', read);
			window.removeEventListener('storage', read);
			window.removeEventListener('ironlog:rest-alerts', showSheet);
		};
	}, []);
	const loaded = session !== undefined;
	useEffect(() => {
		if (!key || !loaded) {
			connected.current = 0;
			return;
		}
		let active = true;
		const marker = storage + ':workout';
		if (id) localStorage.setItem(marker, key);
		const stop = !id && localStorage.getItem(marker) === key;
		status('Connecting…');
		pending.current = pending.current.then(async () => {
			if (!active) return;
			const started = Date.now();
			const run = async () => {
				await command(key, stop ? -1 : due, muted);
				if (!active) return;
				connected.current = due;
				if (stop) {
					localStorage.removeItem(storage);
					localStorage.removeItem(marker);
					pair('');
					status('');
				} else status('Android timer linked');
			};
			try {
				await run();
			} catch {
				if (active && Date.now() - started < 3000) {
					await new Promise((r) => setTimeout(r, 700));
					if (!active) return;
					try {
						await run();
						return;
					} catch {
						/* Show offline status below */
					}
				}
				if (active) {
					connected.current = 0;
					status('Timer offline · reconnect');
				}
			}
		});
		return () => {
			active = false;
		};
	}, [key, due, muted, id, tries, loaded]);
	useEffect(() => {
		if (!due || !id || timer?.alerted) return;
		async function fire() {
			if (Date.now() < due) {
				clearTimeout(timeout);
				timeout = setTimeout(() => void fire(), due - Date.now());
				return;
			}
			const claimed = await db.transaction('rw', db.activeSession, async () => {
				const d = await db.activeSession.get('current');
				if (
					!d ||
					d.sessionId !== id ||
					d.pausedAt ||
					d.restTimer.startedAt !== began ||
					d.restTimer.targetSec !== sec ||
					d.restTimer.alerted
				)
					return false;
				await db.activeSession.update('current', { 'restTimer.alerted': true });
				return true;
			});
			if (!claimed || muted || Date.now() - due > 120000 || connected.current === due) return;
			if (
				document.hidden &&
				web &&
				'Notification' in window &&
				Notification.permission === 'granted' &&
				'serviceWorker' in navigator
			) {
				try {
					const reg = await navigator.serviceWorker.getRegistration();
					if (reg) {
						await reg.showNotification('Rest complete', {
							body: 'Ready for your next set',
							tag: 'ironlog-rest',
						});
						return;
					}
				} catch {
					/* Audio fallback below */
				}
			}
			vibrateRestComplete();
			playRestCompleteChime();
		}
		let timeout = setTimeout(() => void fire(), Math.max(0, due - Date.now()));
		const check = () => {
			if (!document.hidden) void fire();
		};
		document.addEventListener('visibilitychange', check);
		return () => {
			clearTimeout(timeout);
			document.removeEventListener('visibilitychange', check);
		};
	}, [due, began, sec, id, timer?.alerted, muted, web]);
	if (!id && !key && !show) return null;
	return (
		<div className="alarm-status">
			{(id || key) && (
				<button onClick={() => open(true)}>
					{key ? state || 'Connect timer' : web ? 'Rest alerts · browser' : 'Rest alerts'}
					{muted ? ' · muted' : ''} ↗
				</button>
			)}
			{show && (
				<Sheet title="Rest alerts" close={() => open(false)}>
					<div className="log-edit">
						<b>Android · screen off & floating timer</b>
						<p>
							Install IronLog Rest, allow notifications, alarms, and Display over other apps, then
							tap Start timer &amp; open IronLog before training. Allow Chrome to connect to this
							phone. Your workout stays in Chrome.
						</p>
						<a className="secondary" href={apkUrl} target="_blank" rel="noreferrer">
							Download IronLog Rest APK (Android)
						</a>
						{key && (
							<button className="secondary" onClick={() => retry((t) => t + 1)}>
								Reconnect Android timer
							</button>
						)}
						<p>{state}</p>
						{key && (
							<button
								className="link"
								onClick={async () => {
									try {
										await command(key, -1, true);
									} catch {
										say('If the bubble remains, tap Stop timer in IronLog Rest.');
									}
									connected.current = 0;
									localStorage.removeItem(storage);
									localStorage.removeItem(storage + ':workout');
									pair('');
									status('');
								}}
							>
								Disconnect Android timer
							</button>
						)}
						<b>Browser alerts</b>
						<p>
							Chrome can delay alerts when the phone locks. Android takes over when linked. Wake Off
							lets the screen sleep.
						</p>
						<button
							className="secondary"
							onClick={async () => {
								if (
									!web &&
									(!('Notification' in window) ||
										(await Notification.requestPermission()) !== 'granted')
								) {
									say('Allow site notifications in browser settings.');
									return;
								}
								localStorage.setItem(enabled, web ? '0' : '1');
								setWeb(!web);
								say('');
							}}
						>
							{web ? 'Disable browser alerts' : 'Enable browser alerts'}
						</button>
						<button
							className="link"
							onClick={() => {
								unlockAudio();
								playRestCompleteChime();
								vibrateRestComplete();
							}}
						>
							Test browser sound
						</button>
						<p role="status">{msg}</p>
					</div>
				</Sheet>
			)}
		</div>
	);
}
