let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
	if (typeof window === 'undefined') return null;
	const Ctx =
		window.AudioContext ||
		(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!Ctx) return null;
	if (!audioCtx) {
		audioCtx = new Ctx();
	}
	return audioCtx;
}

/**
 * Unlocks Web Audio on a user gesture (set check-off) so the rest completion
 * chime can play later even after a timer elapses.
 */
export function unlockAudio(): void {
	try {
		const ctx = getAudioContext();
		if (ctx && ctx.state === 'suspended') {
			void ctx.resume();
		}
	} catch {
		// Ignore audio unlock failures on restricted devices
	}
}

export function playRestCompleteChime(): void {
	try {
		const ctx = getAudioContext();
		if (!ctx) return;
		if (ctx.state === 'suspended') {
			void ctx.resume();
		}

		const now = ctx.currentTime;
		const tones = [
			{ freq: 660, start: 0, dur: 0.14 },
			{ freq: 880, start: 0.16, dur: 0.2 },
		];

		for (const tone of tones) {
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = 'sine';
			osc.frequency.setValueAtTime(tone.freq, now + tone.start);

			gain.gain.setValueAtTime(0.0001, now + tone.start);
			gain.gain.exponentialRampToValueAtTime(0.18, now + tone.start + 0.02);
			gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.start + tone.dur);

			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start(now + tone.start);
			osc.stop(now + tone.start + tone.dur + 0.02);
		}
	} catch {
		// Safe no-op if Web Audio is unavailable
	}
}

export function vibrateRestComplete(): void {
	try {
		if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
			navigator.vibrate([150, 80, 150]);
		}
	} catch {
		// Safe no-op
	}
}
