import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { checkAndroidUpdate, remindLater } from '../../lib/androidUpdate';
import { IronLogTimer } from '../../lib/nativeTimer';

type Offer = { installed: number; latest: number };

export function AndroidUpdate() {
	const dialog = useRef<HTMLDialogElement>(null);
	const [offer, setOffer] = useState<Offer>();
	const [status, setStatus] = useState('');
	const [failed, setFailed] = useState(false);
	const visible = !!offer || !!status;

	useEffect(() => {
		const el = dialog.current!;
		if (visible && !el.open) el.showModal();
		if (!visible && el.open) el.close();
	}, [visible]);

	useEffect(() => {
		let current = true;
		let request = 0;
		let checking = false;
		let lastSuccess = 0;
		let retry: number | undefined;
		async function check(manual = false, canRetry = true) {
			if (!manual && (document.hidden || checking || Date.now() - lastSuccess < 30000)) return;
			window.clearTimeout(retry);
			checking = true;
			const id = ++request;
			if (manual) {
				setFailed(false);
				setStatus('Checking for updates…');
			}
			try {
				const result = await checkAndroidUpdate(manual);
				if (!current || id !== request) return;
				lastSuccess = Date.now();
				setOffer(result.show ? result : undefined);
				setFailed(false);
				setStatus(manual && !result.show ? 'Up to date · Build ' + result.installed : '');
			} catch {
				if (!current || id !== request) return;
				if (manual) {
					setFailed(true);
					setStatus('Could not reach the GitHub release. Check your connection and retry.');
				} else if (canRetry) retry = window.setTimeout(() => void check(false, false), 15000);
			} finally {
				if (id === request) checking = false;
			}
		}
		const manual = () => void check(true);
		const resume = () => void check();
		window.addEventListener('ironlog:check-update', manual);
		window.addEventListener('online', resume);
		document.addEventListener('visibilitychange', resume);
		const start = window.setTimeout(resume, 0);
		return () => {
			current = false;
			window.clearTimeout(start);
			window.clearTimeout(retry);
			window.removeEventListener('ironlog:check-update', manual);
			window.removeEventListener('online', resume);
			document.removeEventListener('visibilitychange', resume);
		};
	}, []);

	function close() {
		if (offer) remindLater(offer.latest);
		setOffer(undefined);
		setStatus('');
		setFailed(false);
	}
	return (
		<dialog
			ref={dialog}
			aria-labelledby="update-title"
			onCancel={(e) => {
				e.preventDefault();
				close();
			}}
			className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-zinc-700 bg-zinc-900 p-6 text-zinc-100 shadow-2xl backdrop:bg-black/75"
		>
			<div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
				<Download size={18} /> IronLog for Android
			</div>
			<h2 id="update-title" className="mt-4 text-xl font-bold">
				{offer ? 'Update available' : 'App updates'}
			</h2>
			{offer && (
				<>
					<p className="mt-2 text-sm text-emerald-200">
						Build {offer.installed} → Build {offer.latest}
					</p>
					<p className="my-4 text-sm text-zinc-300">
						Download the new APK, open it and tap Update in Android.
					</p>
					<button
						className="w-full rounded-xl bg-emerald-300 min-h-12 text-zinc-950 font-bold"
						onClick={() =>
							void IronLogTimer.openUpdate()
								.then(() => {
									setOffer(undefined);
									setStatus('');
								})
								.catch(() => setStatus('Could not open the download. Check your browser.'))
						}
					>
						Update now
					</button>
				</>
			)}
			{status && (
				<p role="status" className="my-3 text-sm">
					{status}
				</p>
			)}
			{failed && (
				<button
					className="min-h-11 w-full font-bold text-emerald-300"
					onClick={() => window.dispatchEvent(new Event('ironlog:check-update'))}
				>
					Retry
				</button>
			)}
			<button className="min-h-11 w-full mt-2 text-sm" onClick={close}>
				{offer ? 'Remind me tomorrow' : 'Close'}
			</button>
		</dialog>
	);
}
