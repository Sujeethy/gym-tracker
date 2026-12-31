import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from '../../lib/db';
import { playRestCompleteChime, unlockAudio, vibrateRestComplete } from '../../lib/audio';
import {
	ANDROID_APK_URL,
	IronLogTimer,
	isNativeAndroid,
	type NativeTimerStatus,
} from '../../lib/nativeTimer';
import { Sheet } from './Tools';

const webAlertsKey = 'ironlog:rest-notifications';
const bubblePrefKey = 'ironlog:floating-bubble';

const defaultStatus: NativeTimerStatus = {
	notifications: false,
	readyChannel: false,
	exactAlarms: false,
	overlay: false,
	running: false,
};

export default function RestAlerts({ uid, silent }: { uid: string; silent: boolean }) {
	const native = isNativeAndroid();
	const session = useLiveQuery(async () => {
		const d = await db.activeSession.get('current');
		return d?.userId === uid ? d : null;
	}, [uid]);

	const [show, open] = useState(false);
	const [web, setWeb] = useState(() => localStorage.getItem(webAlertsKey) === '1');
	const [bubbleEnabled, setBubbleEnabled] = useState(
		() => localStorage.getItem(bubblePrefKey) !== '0'
	);
	const [nativeStatus, setNativeStatus] = useState<NativeTimerStatus>(defaultStatus);
	const [msg, say] = useState('');

	const timer = session?.restTimer;
	const began = timer?.startedAt;
	const sec = timer?.targetSec ?? 0;
	const muted = !!timer?.muted || silent;
	const due = began && !session?.pausedAt ? began + sec * 1000 : 0;
	const id = session?.sessionId;
	const baseName = timer?.exerciseName ?? '';
	const nextEx =
		session?.exercises.find(
			(e) => e.exerciseName === baseName && e.sets.some((s) => !s.completed)
		) ?? session?.exercises.find((e) => e.sets.some((s) => !s.completed));
	const nextSet = nextEx?.sets.find((s) => !s.completed);
	const label =
		nextEx && nextSet
			? `Next: ${nextEx.exerciseName} · ${nextSet.weightKg ? `${nextSet.weightKg}kg×${nextSet.reps}` : `${nextSet.reps} reps`}`
			: baseName;

	const armedDueRef = useRef(0);
	const wasSyncedRef = useRef(false);

	const refreshStatus = useCallback(async () => {
		if (!native) return;
		try {
			setNativeStatus(await IronLogTimer.getStatus());
		} catch {
			// Ignore status check failures on unsupported devices.
		}
	}, [native]);

	useEffect(() => {
		const showSheet = () => {
			open(true);
			void refreshStatus();
		};
		window.addEventListener('ironlog:rest-alerts', showSheet);
		return () => window.removeEventListener('ironlog:rest-alerts', showSheet);
	}, [refreshStatus]);

	useEffect(() => {
		if (!native) return;
		void refreshStatus();
		const onVisibility = () => {
			if (!document.hidden) void refreshStatus();
		};
		document.addEventListener('visibilitychange', onVisibility);
		return () => document.removeEventListener('visibilitychange', onVisibility);
	}, [native, refreshStatus]);

	const loaded = session !== undefined;
	useEffect(() => {
		if (!native || !loaded) {
			armedDueRef.current = 0;
			return;
		}
		let active = true;
		if (due > 0 && id) {
			wasSyncedRef.current = true;
			void IronLogTimer.syncTimer({ due, muted, label, showOverlay: bubbleEnabled })
				.then((res) => {
					if (!active) return;
					armedDueRef.current = res.armed && !muted ? due : 0;
					void refreshStatus();
				})
				.catch(() => {
					if (active) armedDueRef.current = 0;
				});
		} else if (wasSyncedRef.current) {
			wasSyncedRef.current = false;
			armedDueRef.current = 0;
			void IronLogTimer.stopTimer()
				.then(() => {
					if (active) void refreshStatus();
				})
				.catch(() => {
					// Ignore stop failures.
				});
		}
		return () => {
			active = false;
		};
	}, [native, loaded, due, muted, id, label, bubbleEnabled, refreshStatus]);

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
			if (!claimed || muted || Date.now() - due > 120000 || armedDueRef.current === due) return;
			if (
				!native &&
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
							body: 'Start your next set',
							requireInteraction: true,
							tag: 'ironlog-rest',
						});
						return;
					}
				} catch {
					/* Audio fallback below */
				}
			}
			vibrateRestComplete();
			playRestCompleteChime(true);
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
	}, [due, began, sec, id, timer?.alerted, muted, web, native]);

	if (!id && !show) return null;

	const nativeReady =
		nativeStatus.readyChannel &&
		nativeStatus.exactAlarms &&
		(!bubbleEnabled || nativeStatus.overlay);

	const pillLabel = native
		? nativeReady
			? 'Floating timer ready'
			: 'Enable floating timer'
		: web
			? 'Rest alerts · browser'
			: 'Rest alerts';

	return (
		<div className="alarm-status">
			{id && (
				<button onClick={() => { open(true); void refreshStatus(); }}>
					{pillLabel}
					{muted ? ' · muted' : ''} ↗
				</button>
			)}
			{show && (
				<Sheet title="Floating timer & alerts" close={() => open(false)}>
					<div className="log-edit">
						{native ? (
							<>
								<b>Built-in Android floating timer</b>
								<p>
									Allow notifications, alarms, and Display over other apps so your countdown floats
									over other apps and alerts reliably when your phone locks. Tap the bubble anytime
									to return to IronLog.
								</p>
								<button
									className="secondary"
									onClick={async () => {
										try {
											setNativeStatus(await IronLogTimer.requestNotifications());
										} catch {
											say('Open Android app settings to allow notifications.');
										}
									}}
								>
									{nativeStatus.notifications ? '✓ Notifications allowed' : 'Allow notifications'}
								</button>
								{nativeStatus.notifications && (
									<button
										className="secondary"
										onClick={async () => {
											try {
												setNativeStatus(await IronLogTimer.openReadyChannelSettings());
											} catch {
												say('Could not open notification sound settings.');
											}
										}}
									>
										{nativeStatus.readyChannel
											? '✓ Rest complete sound settings'
											: 'Enable Rest complete alerts'}
									</button>
								)}
								<button
									className="secondary"
									onClick={async () => {
										try {
											setNativeStatus(await IronLogTimer.openExactAlarmSettings());
										} catch {
											say('Open Android app settings to allow Alarms & reminders.');
										}
									}}
								>
									{nativeStatus.exactAlarms ? '✓ Alarms & reminders allowed' : 'Allow alarms & reminders'}
								</button>
								<button
									className="secondary"
									onClick={async () => {
										try {
											setNativeStatus(await IronLogTimer.openOverlaySettings());
										} catch {
											say('Open Android app settings to allow Display over other apps.');
										}
									}}
								>
									{nativeStatus.overlay
										? '✓ Floating bubble enabled'
										: 'Allow floating bubble (Display over other apps)'}
								</button>
								<label className="log-option">
									<input
										type="checkbox"
										checked={bubbleEnabled}
										onChange={(e) => {
											const next = e.target.checked;
											localStorage.setItem(bubblePrefKey, next ? '1' : '0');
											setBubbleEnabled(next);
										}}
									/>
									Show floating bubble over other apps
								</label>
								<button
									className="cta"
									onClick={async () => {
										try {
											const res = await IronLogTimer.testTimer({ seconds: 15 });
											if (res.armed || res.overlayShown) {
												say(
													res.overlayShown
														? '15s test started. Switch apps or lock your screen.'
														: '15s alarm set. Allow Display over other apps to show the bubble.'
												);
											} else {
												say('Allow notifications and alarms above first.');
											}
											void refreshStatus();
										} catch {
											say('Could not start test timer.');
										}
									}}
								>
									Test floating timer (15s)
								</button>
								<button
									className="link"
									onClick={async () => {
										try {
											await IronLogTimer.stopTimer();
											say('Floating timer stopped.');
											void refreshStatus();
										} catch {
											say('Could not stop floating timer.');
										}
									}}
								>
									Stop floating timer
								</button>
							</>
						) : (
							<>
								<b>Android app (built-in floating timer)</b>
								<p>
									Install the single IronLog Android app for a built-in draggable countdown bubble
									over other apps and reliable lock-screen alarms — no separate companion app
									needed.
								</p>
								<a className="secondary" href={ANDROID_APK_URL} target="_blank" rel="noreferrer">
									Download IronLog APK (Android)
								</a>
								<b>Browser alerts</b>
								<p>
									Chrome can delay alerts when the phone locks. Wake Off lets the screen sleep.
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
										localStorage.setItem(webAlertsKey, web ? '0' : '1');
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
										playRestCompleteChime(true);
										vibrateRestComplete();
									}}
								>
									Test browser sound
								</button>
							</>
						)}
						<p role="status">{msg}</p>
					</div>
				</Sheet>
			)}
		</div>
	);
}
