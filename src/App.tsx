import { AndroidUpdate } from './components/workout/AndroidUpdate';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useProfile } from './hooks/useAthlete';
import { Loader2 } from 'lucide-react';
import { AppShell } from './components/layout/AppShell';
import { AuthGate } from './components/layout/AuthGate';
import { DialogHost } from './components/common/DialogHost';
import { ScreenSkeleton } from './components/common/Skeleton';
import { IronLogTimer, isNativeAndroid } from './lib/nativeTimer';
const HistoryAiScreen = lazy(async () => ({
	default: (await import('./components/history/HistoryAiScreen')).HistoryAiScreen,
}));
import { ProgressScreen } from './components/progress/ProgressScreen';
import { SplitsScreen } from './components/splits/SplitsScreen';
import { WorkoutScreen } from './components/workout/WorkoutScreen';
import { useActiveDraftSync } from './hooks/useActiveDraftSync';
import { useAuth } from './hooks/useAuth';
import { useSyncStatus } from './hooks/useSyncStatus';
import { useWakeLock } from './hooks/useWakeLock';
import type { AppTab } from './types/domain';

const RestAlerts = lazy(() => import('./components/workout/RestAlerts'));
const Athlete = lazy(async () => ({
	default: (await import('./components/athlete/Athlete')).Athlete,
}));

const THEME_BG_HEX: Record<string, string> = {
	Moonstone: '#0c0d11',
	Obsidian: '#000000',
	'Royal Ascension': '#0d0718',
	Olympus: '#100e0a',
	Crimson: '#120b0e',
	Stealth: '#0b0b0b',
	Glacier: '#09131e',
	Ember: '#140c0a',
	'Royal gold': '#110f0a',
};

export function App() {
	const auth = useAuth();
	const profile = useProfile(auth.userId ?? '');
	const {
		status: syncStatus,
		syncNow,
		dismissBanner,
	} = useSyncStatus(auth.userId, auth.isLocalOnly);

	const [activeTab, setActiveTab] = useState<AppTab>('workout');
	const [hasActiveWorkout, setHasActiveWorkout] = useState(false);
	const [hasRestBar, setHasRestBar] = useState(false);

	const wakeLock = useWakeLock(hasActiveWorkout);
	useActiveDraftSync(auth.userId, auth.isLocalOnly, () => void syncNow({ pull: false }));

	useEffect(() => {
		if (!isNativeAndroid()) return;
		const hex = THEME_BG_HEX[profile.theme ?? 'Moonstone'] ?? '#0c0d11';
		void IronLogTimer.setThemeColor({ hex }).catch(() => {});
	}, [profile.theme]);

	useEffect(() => {
		const onBack = () => {
			const appDialogCancel = document.querySelector<HTMLButtonElement>(
				'[data-app-dialog="true"] [data-dialog-cancel="true"]'
			);
			if (appDialogCancel) {
				appDialogCancel.click();
				return;
			}
			const divModals = document.querySelectorAll<HTMLButtonElement>('[data-modal-close="true"]');
			if (divModals.length > 0) {
				divModals[divModals.length - 1].click();
				return;
			}
			const openDialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
			if (openDialogs.length > 0) {
				const topDialog = openDialogs[openDialogs.length - 1];
				const closeBtn = topDialog.querySelector<HTMLButtonElement>('button[aria-label="Close"]');
				if (closeBtn) {
					closeBtn.click();
					return;
				}
				const cancelEvent = new Event('cancel', { cancelable: true });
				topDialog.dispatchEvent(cancelEvent);
				return;
			}
			const subviewEvent = new CustomEvent('ironlog:back-subview', { cancelable: true });
			window.dispatchEvent(subviewEvent);
			if (subviewEvent.defaultPrevented) return;
			if (activeTab !== 'workout') {
				setActiveTab('workout');
				return;
			}
			if (isNativeAndroid()) {
				void IronLogTimer.minimizeApp().catch(() => {});
			}
		};
		window.addEventListener('ironlog:android-back', onBack);
		return () => window.removeEventListener('ironlog:android-back', onBack);
	}, [activeTab]);

	if (auth.loading) {
		return (
			<div className="min-h-dvh bg-zinc-950 text-zinc-400 flex items-center justify-center">
				<Loader2 className="w-7 h-7 animate-spin text-emerald-400" />
			</div>
		);
	}

	if (!auth.userId) {
		return <AuthGate auth={auth} />;
	}

	return (
		<AppShell
			theme={profile.theme}
			privacy={profile.privacy}
			simple={profile.simple}
			battery={profile.battery}
			activeTab={activeTab}
			onSelectTab={(tab) => {
				if (activeTab === 'workout' && tab === 'workout')
					window.dispatchEvent(new Event('ironlog:home'));
				setActiveTab(tab);
			}}
			syncStatus={syncStatus}
			onSyncNow={() => void syncNow({ pull: true })}
			onDismissBanner={dismissBanner}
			hasStickyBar={activeTab === 'workout' && hasRestBar}
			wakeLock={{
				supported: wakeLock.supported,
				active: wakeLock.active,
				enabled: wakeLock.enabled,
				hasActiveWorkout,
				toggle: wakeLock.toggle,
			}}
		>
			<DialogHost />
			{isNativeAndroid() && <AndroidUpdate />}
			<Suspense fallback={null}>
				<RestAlerts key={auth.userId} uid={auth.userId} silent={!!profile.silent} />
			</Suspense>
			{activeTab === 'athlete' && (
				<Suspense fallback={<ScreenSkeleton label="Loading athlete profile…" />}>
					<Athlete key={auth.userId} uid={auth.userId} />
				</Suspense>
			)}
			{activeTab === 'workout' && (
				<WorkoutScreen
					key={auth.userId}
					onAthlete={() => setActiveTab('athlete')}
					onReview={() => setActiveTab('history')}
					userId={auth.userId}
					onGoToSplits={() => setActiveTab('splits')}
					onTriggerSync={() => void syncNow({ pull: false })}
					onRestBarVisibleChange={setHasRestBar}
					onActiveWorkoutChange={setHasActiveWorkout}
				/>
			)}

			{activeTab === 'splits' && (
				<SplitsScreen userId={auth.userId} onTriggerSync={() => void syncNow({ pull: false })} />
			)}

			{activeTab === 'progress' && (
				<ProgressScreen
					userId={auth.userId}
					onTriggerSync={() => void syncNow({ pull: false })}
				/>
			)}

			{activeTab === 'history' && (
				<Suspense fallback={<ScreenSkeleton label="Opening history…" />}>
					<HistoryAiScreen
						auth={auth}
						syncStatus={syncStatus}
						onSyncNow={() => syncNow({ pull: true })}
						onTriggerSync={() => void syncNow({ pull: false })}
					/>
				</Suspense>
			)}
		</AppShell>
	);
}

export default App;
