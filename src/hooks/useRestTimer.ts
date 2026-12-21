import { useEffect, useState } from 'react';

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

export function useRestTimer(restTimer: RestTimerState | undefined): RestTimerView {
	const [nowMs, setNowMs] = useState(() => Date.now());
	const startedAt = restTimer?.startedAt ?? null;
	const targetSec = restTimer?.targetSec ?? 120;

	const muted = restTimer?.muted ?? false;

	// Lightweight UI refresh tick — never increments a counter, always derives from Date.now() - startedAt
	useEffect(() => {
		if (startedAt === null) return;
		setNowMs(Date.now());

		const tick = () => setNowMs(Date.now());
		let handle: number | undefined;
		const handleVisibility = () => {
			clearInterval(handle);
			if (!document.hidden) {
				tick();
				handle = window.setInterval(tick, 1000);
			}
		};
		handleVisibility();
		document.addEventListener('visibilitychange', handleVisibility);
		window.addEventListener('focus', tick);

		return () => {
			window.clearInterval(handle);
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
