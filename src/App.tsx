import { lazy, Suspense, useState } from 'react';
import { useProfile } from './hooks/useAthlete';
import { Loader2 } from 'lucide-react';
import { AppShell } from './components/layout/AppShell';
import { AuthGate } from './components/layout/AuthGate';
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
			<Suspense fallback={null}>
				<RestAlerts key={auth.userId} uid={auth.userId} silent={!!profile.silent} />
			</Suspense>
			{activeTab === 'athlete' && (
				<Suspense fallback={<p role="status">Loading athlete profile…</p>}>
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

			{activeTab === 'progress' && <ProgressScreen userId={auth.userId} />}

			{activeTab === 'history' && (
				<Suspense fallback={<p role="status">Opening history…</p>}>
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
