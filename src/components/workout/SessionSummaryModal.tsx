import { LOCAL_USER_ID } from '../../lib/db';
import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Dumbbell, Flame, Trash2, TrendingUp, X } from 'lucide-react';
import { computeSessionSummary, formatHumanDuration } from '../../lib/restMath';
import { computeSessionAttribution } from '../../lib/coachingEngine';
import type { Profile } from '../../lib/athlete';
import type { ActiveWorkoutSession, WorkoutSession, WorkoutSet } from '../../types/domain';

interface SessionSummaryModalProps {
	records: string[];
	session: ActiveWorkoutSession;
	allSessions?: WorkoutSession[];
	allSets?: WorkoutSet[];
	profile?: Profile;
	onClose: () => void;
	onConfirmFinish: (sessionNote: string) => Promise<void>;
	onDiscard?: () => void;
}

export function SessionSummaryModal({
	records,
	session,
	allSessions,
	allSets,
	profile,
	onClose,
	onConfirmFinish,
	onDiscard,
}: SessionSummaryModalProps) {
	const [sessionNote, setSessionNote] = useState('');
	const [error, setError] = useState(false);
	const [saving, setSaving] = useState(false);
	const [endedAtIso] = useState(() => new Date().toISOString());

	const summary = computeSessionSummary(session.startedAt, endedAtIso, session.exercises);
	const attribution = useMemo(() => {
		if (!allSessions || !allSets || !profile) return null;
		return computeSessionAttribution(session, allSessions, allSets, profile);
	}, [session, allSessions, allSets, profile]);

	async function handleFinish() {
		setSaving(true);
		try {
			await onConfirmFinish(sessionNote.trim());
		} catch {
			setError(true);
		}
		setSaving(false);
	}

	return (
		<div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
			<div className="w-full max-w-lg max-h-[94dvh] overflow-y-auto bg-zinc-900 border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-2xl p-5 space-y-5 pb-safe">
				<div className="flex items-start justify-between">
					<div>
						<span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
							Workout Complete
						</span>
						<h2 className="text-xl font-bold mt-0.5">{session.splitName}</h2>
					</div>
					<button
						type="button"
						data-modal-close="true"
						onClick={onClose}
						className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-300"
						aria-label="Back to workout"
					>
						<X className="w-5 h-5" />
					</button>
				</div>

				{records.length > 0 && (
					<div className="record">
						{records.map((r, i) => (
							<p key={i}>★ {r}</p>
						))}
					</div>
				)}
				{attribution && (
					<section className="rounded-2xl bg-zinc-950 border border-zinc-800 p-3.5 space-y-2.5">
						<div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
							<TrendingUp className="w-3.5 h-3.5" />
							Session Overload Attribution
						</div>
						<div className="kpi-grid">
							<div className="kpi-card">
								<small>Overloaded</small>
								<b>
									{attribution.overloadedLifts} / {attribution.comparableLifts || '—'}
								</b>
								<span>beats prior e1RM</span>
							</div>
							<div className="kpi-card">
								<small>vs Last Split</small>
								<b>
									{attribution.volumeDeltaPct === null
										? '—'
										: `${attribution.volumeDeltaPct >= 0 ? '+' : ''}${attribution.volumeDeltaPct}%`}
								</b>
								<span>volume delta</span>
							</div>
							<div className="kpi-card">
								<small>Rest Discipline</small>
								<b>{attribution.restDisciplinePct}%</b>
								<span>within target +30s</span>
							</div>
						</div>
						{attribution.prs.length > 0 && (
							<div className="flex flex-wrap gap-1.5 pt-0.5">
								{attribution.prs.map((pr) => (
									<span
										key={pr}
										className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-300"
									>
										PR · {pr}
									</span>
								))}
							</div>
						)}
					</section>
				)}
				<div className="grid grid-cols-2 gap-3 tabular-nums">
					<div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-3.5">
						<div className="flex items-center gap-1.5 text-xs text-zinc-400">
							<Clock className="w-3.5 h-3.5 text-emerald-400" />
							Total Duration
						</div>
						<div className="text-2xl font-bold mt-1">
							{formatHumanDuration(
								Math.max(0, summary.totalDurationSec - Math.floor((session.pausedMs || 0) / 1000))
							)}
						</div>
					</div>

					<div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-3.5">
						<div className="flex items-center gap-1.5 text-xs text-zinc-400">
							<Dumbbell className="w-3.5 h-3.5 text-emerald-400" />
							Total Volume
						</div>
						<div className="text-2xl font-bold mt-1">
							{summary.totalVolumeKg.toLocaleString()} kg
						</div>
					</div>

					<div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-3.5">
						<div className="flex items-center gap-1.5 text-xs text-zinc-400">
							<CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
							Sets Logged
						</div>
						<div className="text-2xl font-bold mt-1">{summary.completedSetsCount}</div>
					</div>

					<div
						className={`border rounded-2xl p-3.5 ${
							summary.totalRestDriftSec > 120
								? 'bg-red-950/40 border-red-500/40'
								: 'bg-zinc-950 border-zinc-800'
						}`}
					>
						<div className="flex items-center gap-1.5 text-xs text-zinc-400">
							<Flame
								className={`w-3.5 h-3.5 ${
									summary.totalRestDriftSec > 120 ? 'text-red-400' : 'text-amber-400'
								}`}
							/>
							Extra Rest Drift
						</div>
						<div className="text-xl font-bold mt-1">
							{summary.totalRestDriftSec > 0
								? `+${formatHumanDuration(summary.totalRestDriftSec)} over`
								: '0s (On Target)'}
						</div>
					</div>
				</div>

				<div>
					<label className="block text-xs font-medium text-zinc-400 mb-1.5">
						Session Note (optional)
					</label>
					<input
						type="text"
						value={sessionNote}
						onChange={(e) => setSessionNote(e.target.value)}
						placeholder="Energy level, PRs, aches..."
						className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm focus:outline-none focus:border-emerald-500"
					/>
				</div>

				<div className="flex gap-2.5">
					<button
						type="button"
						onClick={onClose}
						className="flex-1 h-12 rounded-xl bg-zinc-800 text-zinc-200 font-semibold"
					>
						Keep Lifting
					</button>
					<button
						type="button"
						disabled={saving || summary.completedSetsCount === 0}
						onClick={() => void handleFinish()}
						className="flex-1 h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold disabled:opacity-40"
					>
						{saving ? 'Saving…' : session.userId === LOCAL_USER_ID ? 'Save workout' : 'Save & Sync'}
					</button>
				</div>
				{onDiscard && (
					<button
						type="button"
						disabled={saving}
						onClick={onDiscard}
						className="w-full h-10 rounded-xl text-red-400 hover:bg-red-500/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-40"
					>
						<Trash2 className="w-3.5 h-3.5" />
						Stop &amp; discard without saving
					</button>
				)}
				{error && (
					<p role="alert">
						Could not save. Your draft was retained. Check available space and try again.
					</p>
				)}
				{summary.completedSetsCount === 0 && (
					<p className="text-xs text-amber-400 text-center">
						Complete at least 1 set before saving this workout.
					</p>
				)}
			</div>
		</div>
	);
}
