import type { ReactNode } from 'react';
import {
	Medal,
	AlertTriangle,
	Cloud,
	CloudOff,
	Dumbbell,
	HardDrive,
	History,
	Layers,
	Loader2,
	RefreshCw,
	Sun,
	TrendingUp,
	X,
} from 'lucide-react';
import type { AppTab, SyncStatus } from '../../types/domain';

interface AppShellProps {
	theme?: string;
	privacy?: boolean;
	simple?: boolean;
	battery?: boolean;
	activeTab: AppTab;
	onSelectTab: (tab: AppTab) => void;
	syncStatus: SyncStatus;
	onSyncNow: () => void;
	onDismissBanner: () => void;
	wakeLock?: {
		supported: boolean;
		active: boolean;
		enabled: boolean;
		hasActiveWorkout: boolean;
		toggle: () => void;
	};
	hasStickyBar?: boolean;
	children: ReactNode;
}

export function AppShell({
	theme,
	privacy,
	simple,
	battery,
	activeTab,
	onSelectTab,
	syncStatus,
	onSyncNow,
	onDismissBanner,
	wakeLock,
	hasStickyBar = false,
	children,
}: AppShellProps) {
	const renderSyncPill = () => {
		switch (syncStatus.state) {
			case 'syncing':
				return (
					<span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-sky-500/15 text-sky-300 border border-sky-500/30">
						<Loader2 className="w-3.5 h-3.5 animate-spin" />
						Syncing
					</span>
				);
			case 'sync_error':
				return (
					<button
						type="button"
						onClick={onSyncNow}
						className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30 active:scale-95 transition"
					>
						<AlertTriangle className="w-3.5 h-3.5" />
						Sync error / Retry
					</button>
				);
			case 'db_paused':
				return (
					<button
						type="button"
						onClick={onSyncNow}
						className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-red-500/15 text-red-300 border border-red-500/30 active:scale-95 transition"
					>
						<AlertTriangle className="w-3.5 h-3.5" />
						Sync issue / Retry
					</button>
				);
			case 'offline':
				return (
					<button
						type="button"
						onClick={onSyncNow}
						className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30 active:scale-95 transition"
					>
						<CloudOff className="w-3.5 h-3.5" />
						Offline — {syncStatus.pendingCount} pending
					</button>
				);
			case 'local_only':
				return (
					<button
						onClick={() => onSelectTab('history')}
						className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-zinc-800 text-zinc-300 border border-zinc-700"
					>
						<HardDrive className="w-3.5 h-3.5 text-zinc-400" />
						Local only
					</button>
				);
			case 'synced':
			default:
				return (
					<button
						type="button"
						onClick={onSyncNow}
						className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 active:scale-95 transition"
					>
						<Cloud className="w-3.5 h-3.5" />
						Synced
					</button>
				);
		}
	};

	return (
		<div
			data-theme={theme}
			data-private={privacy}
			data-simple={simple}
			data-battery={battery}
			className="min-h-dvh bg-zinc-950 text-zinc-50 flex flex-col"
		>
			{/* Top Header */}
			<header className="sticky top-0 z-30 bg-zinc-950/90 backdrop-blur-md border-b border-zinc-900 pt-safe">
				<div className="mast">
					<button className="brand" onClick={() => onSelectTab('workout')}>
						<Dumbbell size={29} strokeWidth={3} />
						IronLog
					</button>
					<div className="flex items-center gap-2 shrink-0">
						{wakeLock?.hasActiveWorkout && wakeLock.supported && (
							<button
								type="button"
								onClick={wakeLock.toggle}
								title={wakeLock.enabled ? 'Screen Wake Lock active' : 'Wake Lock off'}
								className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition ${
									wakeLock.enabled
										? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
										: 'bg-zinc-900 text-zinc-400 border-zinc-800'
								}`}
							>
								<Sun className="w-3.5 h-3.5" />
								{wakeLock.active ? 'Awake' : wakeLock.enabled ? 'Wake On' : 'Wake Off'}
							</button>
						)}
						{renderSyncPill()}
					</div>
				</div>

				{/* Non-blocking DB Paused / Sync Warning Banner */}
				{(syncStatus.state === 'db_paused' || syncStatus.state === 'sync_error') &&
					syncStatus.message && (
						<div className="mx-auto max-w-lg px-4 pb-2.5">
							<div
								className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
									syncStatus.state === 'sync_error'
										? 'bg-amber-950/70 border-amber-500/30 text-amber-200'
										: 'bg-red-950/70 border-red-500/30 text-red-200'
								}`}
							>
								<div className="flex items-center gap-2 min-w-0">
									<AlertTriangle
										className={`w-4 h-4 shrink-0 ${
											syncStatus.state === 'sync_error' ? 'text-amber-400' : 'text-red-400'
										}`}
									/>
									<span className="break-words">{syncStatus.message}</span>
								</div>
								<div className="flex items-center gap-1 shrink-0">
									<button
										type="button"
										onClick={onSyncNow}
										className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-100 font-medium"
									>
										<RefreshCw className="w-3 h-3" />
										Retry
									</button>
									<button
										type="button"
										onClick={onDismissBanner}
										className="p-1 text-zinc-300 hover:text-zinc-100"
										aria-label="Dismiss sync alert"
									>
										<X className="w-3.5 h-3.5" />
									</button>
								</div>
							</div>
						</div>
					)}
			</header>

			{/* Main Content */}
			<main
				className={`flex-1 mx-auto w-full max-w-lg px-4 pt-4 ${hasStickyBar ? 'pb-44' : 'pb-24'}`}
			>
				{children}
			</main>

			<nav className="navigation fixed bottom-0 inset-x-0 z-30 bg-zinc-950/95 backdrop-blur-md border-t border-zinc-800 pb-safe">
				<div className="mx-auto max-w-lg grid grid-cols-5 h-16">
					<TabButton
						active={activeTab === 'workout'}
						onClick={() => onSelectTab('workout')}
						icon={<Dumbbell className="w-5 h-5" />}
						label="Training"
					/>
					<TabButton
						active={activeTab === 'splits'}
						onClick={() => onSelectTab('splits')}
						icon={<Layers className="w-5 h-5" />}
						label="Splits"
					/>
					<TabButton
						active={activeTab === 'athlete'}
						onClick={() => onSelectTab('athlete')}
						icon={<Medal className="w-5 h-5" />}
						label="Athlete"
					/>
					<TabButton
						active={activeTab === 'progress'}
						onClick={() => onSelectTab('progress')}
						icon={<TrendingUp className="w-5 h-5" />}
						label="Progress"
					/>
					<TabButton
						active={activeTab === 'history'}
						onClick={() => onSelectTab('history')}
						icon={<History className="w-5 h-5" />}
						label="History & AI"
					/>
				</div>
			</nav>
		</div>
	);
}

interface TabButtonProps {
	active: boolean;
	onClick: () => void;
	icon: ReactNode;
	label: string;
}

function TabButton({ active, onClick, icon, label }: TabButtonProps) {
	return (
		<button
			type="button"
			onClick={() => {
				onClick();
				window.scrollTo(0, 0);
			}}
			aria-current={active ? 'page' : undefined}
			className={`flex flex-col items-center justify-center gap-1 text-xs font-medium transition active:scale-95 ${
				active ? 'text-emerald-400' : 'text-zinc-500 hover:text-zinc-300'
			}`}
		>
			{icon}
			<span>{label}</span>
		</button>
	);
}
