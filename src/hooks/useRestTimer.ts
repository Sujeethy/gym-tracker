import { useEffect, useState } from 'react';
import { playRestCompleteChime, vibrateRestComplete } from '../lib/audio';
import { computeElapsedSec, getRestPhase, type RestPhase } from '../lib/restMath';
import type { RestTimerState } from '../types/domain';

export interface RestTimerView {
	active: boolean;
	elapsedSec: number;
	targetSec: number;
	driftSec: number;
	phase: RestPhase;
	progressPct: number;
	exerciseName: string;
	muted: boolean;
}

export function useRestTimer(
	restTimer: RestTimerState | undefined,
	onMarkAlerted: () => Promise<void>
): RestTimerView {
	const [nowMs, setNowMs] = useState(() => Date.now());
	const startedAt = restTimer?.startedAt ?? null;
	const targetSec = restTimer?.targetSec ?? 120;
	const alerted = restTimer?.alerted ?? false;
	const muted = restTimer?.muted ?? false;

	// Lightweight UI refresh tick — never increments a counter, always derives from Date.now() - startedAt
	useEffect(() => {
		if (startedAt === null) return;
		setNowMs(Date.now());

		const tick = () => setNowMs(Date.now());
		const intervalId = window.setInterval(tick, 250);

		const handleVisibility = () => {
			if (document.visibilityState === 'visible') {
				tick();
			}
		};

		document.addEventListener('visibilitychange', handleVisibility);
		window.addEventListener('focus', tick);

		return () => {
			window.clearInterval(intervalId);
			document.removeEventListener('visibilitychange', handleVisibility);
			window.removeEventListener('focus', tick);
		};
	}, [startedAt]);

	const elapsedSec = computeElapsedSec(startedAt, nowMs);
	const active = startedAt !== null;
	const phase = getRestPhase(elapsedSec, targetSec);
	const driftSec = Math.max(0, elapsedSec - targetSec);
	const progressPct =
		targetSec > 0 ? Math.min(100, Math.round((elapsedSec / targetSec) * 100)) : 100;

	// Trigger vibration + optional soft Web Audio chime once when target rest is reached
	useEffect(() => {
		if (!active || alerted) return;
		if (elapsedSec >= targetSec) {
			vibrateRestComplete();
			if (!muted) {
				playRestCompleteChime();
			}
			void onMarkAlerted();
		}
	}, [active, alerted, elapsedSec, targetSec, muted, onMarkAlerted]);

	return {
		active,
		elapsedSec,
		targetSec,
		driftSec,
		phase,
		progressPct,
		exerciseName: restTimer?.exerciseName ?? '',
		muted,
	};
}
