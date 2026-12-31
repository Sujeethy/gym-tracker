import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { checkAndroidUpdate, remindLater } from '../../lib/androidUpdate';
import { IronLogTimer } from '../../lib/nativeTimer';

export function AndroidUpdate() {
	const [build, setBuild] = useState<number>();
	const [status, setStatus] = useState('');
	useEffect(() => {
		let current = true;
		let request = 0;
		async function check(manual: boolean) {
			const id = ++request;
			if (manual) setStatus('Checking for updates…');
			try {
				const result = await checkAndroidUpdate(manual);
				if (!current || id !== request) return;
				setBuild(result.show ? result.latest : undefined);
				setStatus(manual && !result.show ? 'Up to date · Build ' + result.installed : '');
			} catch {
				if (current && id === request && manual)
					setStatus('Could not check GitHub. Try again later.');
			}
		}
		const manual = () => {
			window.scrollTo(0, 0);
			void check(true);
		};
		const resume = () => {
			if (!document.hidden) void check(false);
		};
		window.addEventListener('ironlog:check-update', manual);
		document.addEventListener('visibilitychange', resume);
		resume();
		return () => {
			current = false;
			window.removeEventListener('ironlog:check-update', manual);
			document.removeEventListener('visibilitychange', resume);
		};
	}, []);
	if (!build && !status) return null;
	return (
		<section
			aria-label="Android updates"
			className="my-3 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm"
		>
			{build && (
				<>
					<strong className="text-emerald-200">IronLog update available · Build {build}</strong>
					<p className="my-2 text-zinc-300">
						Open the downloaded APK and confirm Update in Android.
					</p>
					<div className="flex items-center gap-4">
						<button
							className="flex items-center gap-2 rounded-xl bg-emerald-300 text-zinc-950 font-bold px-4 min-h-11"
							onClick={() =>
								void IronLogTimer.openUpdate().catch(() =>
									setStatus('Could not open the download. Check your browser.')
								)
							}
						>
							<Download size={16} />
							Update now
						</button>
						<button
							className="min-h-11 px-2"
							onClick={() => {
								remindLater(build);
								setBuild(undefined);
								setStatus('');
							}}
						>
							Later
						</button>
					</div>
				</>
			)}
			{status && (
				<div role="status" className="flex items-center justify-between">
					{status}
					<button className="link" onClick={() => setStatus('')}>
						Dismiss
					</button>
				</div>
			)}
		</section>
	);
}
