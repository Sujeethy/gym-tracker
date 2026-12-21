import { useCallback, useEffect, useRef, useState } from 'react';

interface WakeLockSentinelLike {
	released: boolean;
	release: () => Promise<void>;
	addEventListener: (type: string, listener: () => void) => void;
}

export function useWakeLock(hasActiveWorkout: boolean) {
	const supported =
		typeof navigator !== 'undefined' &&
		'wakeLock' in navigator &&
		typeof navigator.wakeLock?.request === 'function';

	const [enabled, setEnabled] = useState(() => localStorage.getItem('ironlog:keep-awake') === '1');
	const [active, setActive] = useState(false);
	const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

	const release = useCallback(async () => {
		const current = sentinelRef.current;
		sentinelRef.current = null;
		setActive(false);
		if (current && !current.released) {
			try {
				await current.release();
			} catch {
				// Ignore release error
			}
		}
	}, []);

	const acquire = useCallback(async () => {
		if (!supported || !hasActiveWorkout || !enabled) return;
		if (document.visibilityState !== 'visible') return;
		if (sentinelRef.current && !sentinelRef.current.released) {
			setActive(true);
			return;
		}
		try {
			const sentinel = (await navigator.wakeLock.request(
				'screen'
			)) as unknown as WakeLockSentinelLike;
			sentinelRef.current = sentinel;
			setActive(true);
			sentinel.addEventListener('release', () => {
				if (sentinelRef.current === sentinel) {
					sentinelRef.current = null;
				}
				setActive(false);
			});
		} catch {
			setActive(false);
		}
	}, [supported, hasActiveWorkout, enabled]);

	useEffect(() => {
		if (!hasActiveWorkout || !enabled) {
			void release();
			return;
		}

		void acquire();

		const onVisibilityChange = () => {
			if (document.visibilityState === 'visible') {
				void acquire();
			}
		};

		document.addEventListener('visibilitychange', onVisibilityChange);
		return () => {
			document.removeEventListener('visibilitychange', onVisibilityChange);
			void release();
		};
	}, [hasActiveWorkout, enabled, acquire, release]);

	return {
		supported,
		active,
		enabled,
		toggle: () => {
			localStorage.setItem('ironlog:keep-awake', enabled ? '0' : '1');
			setEnabled(!enabled);
		},
	};
}
