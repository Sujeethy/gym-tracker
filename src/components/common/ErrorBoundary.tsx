import { Component, type ErrorInfo, type ReactNode } from 'react';
import { db, LOCAL_USER_ID } from '../../lib/db';
import { parseProfileSafe, profileKey } from '../../lib/athlete';
import { scheduleKey } from '../../lib/planner';
import { saveFile } from '../../lib/vault';

interface Props {
	children: ReactNode;
}

interface State {
	hasError: boolean;
	message: string;
}

export class ErrorBoundary extends Component<Props, State> {
	state: State = { hasError: false, message: '' };

	static getDerivedStateFromError(error: Error): State {
		return { hasError: true, message: error?.message || 'Unexpected application error.' };
	}

	componentDidCatch(error: Error, info: ErrorInfo) {
		console.error('IronLog ErrorBoundary caught:', error, info.componentStack);
	}

	async handleEmergencyExport() {
		try {
			const [allSplits, allExercises, allSessions, allSets, allCheckIns, activeSession] =
				await Promise.all([
					db.splits.toArray(),
					db.splitExercises.toArray(),
					db.workoutSessions.toArray(),
					db.workoutSets.toArray(),
					db.checkIns.toArray(),
					db.activeSession.get('current'),
				]);
			const targetUid =
				activeSession?.userId ??
				allSplits[0]?.user_id ??
				allSessions[0]?.user_id ??
				LOCAL_USER_ID;
			const [meta, schedMeta, goalsMeta] = await Promise.all([
				db.appMeta.get(profileKey(targetUid)),
				db.appMeta.get(scheduleKey(targetUid)),
				db.appMeta.get('goals:' + targetUid),
			]);
			let athlete = {};
			try {
				if (meta?.value) athlete = parseProfileSafe(JSON.parse(meta.value));
			} catch {
				athlete = {};
			}
			let schedule = {};
			try {
				if (schedMeta?.value) schedule = JSON.parse(schedMeta.value);
			} catch {
				schedule = {};
			}
			let goals = {};
			try {
				if (goalsMeta?.value) goals = JSON.parse(goalsMeta.value);
			} catch {
				goals = {};
			}
			const payload = {
				version: 1,
				exportedAt: new Date().toISOString(),
				splits: allSplits.filter((r) => r.user_id === targetUid),
				exercises: allExercises.filter((r) => r.user_id === targetUid),
				sessions: allSessions.filter((r) => r.user_id === targetUid),
				sets: allSets.filter((r) => r.user_id === targetUid),
				checkIns: allCheckIns.filter((r) => r.user_id === targetUid),
				athlete,
				schedule,
				goals,
				activeSession: activeSession?.userId === targetUid ? activeSession : null,
			};
			saveFile(JSON.stringify(payload, null, 2), `ironlog-emergency-backup-${Date.now()}.json`);
		} catch {
			// Ignore export failures in degraded state.
		}
	}

	render() {
		if (!this.state.hasError) return this.props.children;
		return (
			<div className="min-h-dvh bg-[#09090b] text-zinc-100 flex items-center justify-center p-6">
				<div className="max-w-md w-full rounded-2xl border border-zinc-800 bg-zinc-900 p-6 space-y-4">
					<h1 className="text-xl font-bold tracking-tight">IronLog hit an unexpected error</h1>
					<p className="text-sm text-zinc-400">
						Your logged workouts remain safely stored on this device. Reload the app, or save an
						emergency backup first.
					</p>
					{this.state.message && (
						<pre className="text-xs text-red-300 bg-red-950/40 border border-red-500/30 rounded-xl p-3 overflow-auto">
							{this.state.message}
						</pre>
					)}
					<div className="flex flex-col gap-2.5">
						<button
							type="button"
							onClick={() => window.location.reload()}
							className="h-11 rounded-xl bg-[#bba4ff] text-[#151024] font-bold text-sm"
						>
							Reload IronLog
						</button>
						<button
							type="button"
							onClick={() => void this.handleEmergencyExport()}
							className="h-11 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 font-semibold text-sm"
						>
							Export Emergency Backup JSON
						</button>
					</div>
				</div>
			</div>
		);
	}
}
