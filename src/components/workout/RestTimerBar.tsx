import { Minus, Plus, Volume2, VolumeX, X } from 'lucide-react';
import { formatMmSs } from '../../lib/restMath';
import type { RestTimerView } from '../../hooks/useRestTimer';

interface RestTimerBarProps {
	preview?: string;
	timer: RestTimerView;
	onAdd30s: () => void;
	onAdjustSec?: (delta: number) => void;
	onSetTargetSec?: (sec: number) => void;
	onToggleMute: () => void;
	onStartNext: () => void;
	onDismiss: () => void;
}

const PRESETS = [
	{ label: '60s', sec: 60 },
	{ label: '90s', sec: 90 },
	{ label: '2m', sec: 120 },
	{ label: '3m', sec: 180 },
];

export function RestTimerBar({
	preview,
	timer,
	onAdd30s,
	onAdjustSec,
	onSetTargetSec,
	onToggleMute,
	onStartNext,
	onDismiss,
}: RestTimerBarProps) {
	if (!timer.active) return null;

	const phaseClasses = {
		under: {
			container: 'bg-zinc-900/95 border-emerald-500/40',
			badge: 'text-emerald-400',
			bar: 'bg-emerald-500',
			label: 'Resting',
		},
		target: {
			container: 'bg-amber-950/95 border-amber-500/60',
			badge: 'text-amber-300',
			bar: 'bg-amber-400',
			label: 'Ready',
		},
		drift: {
			container: 'bg-red-950/95 border-red-500/70',
			badge: 'text-red-300',
			bar: 'bg-red-500',
			label: `Drift +${formatMmSs(timer.driftSec)}`,
		},
	}[timer.phase];

	return (
		<div className="fixed bottom-16 min-[940px]:bottom-2 inset-x-0 z-20 px-3 pb-2 pb-safe pointer-events-none">
			<div
				className={`mx-auto max-w-lg rounded-2xl border backdrop-blur-md shadow-2xl overflow-hidden pointer-events-auto transition-colors ${phaseClasses.container}`}
			>
				{timer.phase !== 'under' && (
					<button
						type="button"
						aria-label="Rest complete · Start next set"
						onClick={onStartNext}
						className="w-full bg-amber-300 text-zinc-950 py-2 px-3 font-extrabold text-base"
					>
						<span role="status">Rest complete · Start next set</span>
					</button>
				)}
				{preview && <p className="text-xs pt-2 px-3.5 truncate text-zinc-300">{preview}</p>}
				<div className="px-3.5 py-2 flex items-center justify-between gap-2">
					<div className="min-w-0">
						<div className="flex items-center gap-2">
							<span className={`text-xs font-bold uppercase tracking-wide ${phaseClasses.badge}`}>
								{phaseClasses.label}
							</span>
							<span className="text-xs text-zinc-400 truncate">• {timer.exerciseName}</span>
						</div>
						<div className="flex items-baseline gap-1.5 mt-0.5 tabular-nums">
							<span className="text-2xl font-extrabold tracking-tight text-zinc-50">
								{formatMmSs(timer.elapsedSec)}
							</span>
							<span className="text-xs text-zinc-400">/ {formatMmSs(timer.targetSec)}</span>
						</div>
					</div>

					<div className="flex items-center gap-1 shrink-0">
						{onAdjustSec && (
							<button
								type="button"
								onClick={() => onAdjustSec(-15)}
								aria-label="Subtract 15 seconds"
								className="h-9 px-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-0.5 active:scale-95 transition"
							>
								<Minus className="w-3 h-3" />
								15s
							</button>
						)}
						<button
							type="button"
							onClick={onAdd30s}
							className="h-9 px-2.5 rounded-xl bg-zinc-800/80 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold inline-flex items-center gap-1 active:scale-95 transition"
						>
							<Plus className="w-3.5 h-3.5" />
							30s
						</button>
						<button
							type="button"
							onClick={onToggleMute}
							aria-label={timer.muted ? 'Unmute rest chime' : 'Mute rest chime'}
							className="w-9 h-9 rounded-xl bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center active:scale-95 transition"
						>
							{timer.muted ? (
								<VolumeX className="w-4 h-4 text-zinc-400" />
							) : (
								<Volume2 className="w-4 h-4 text-emerald-400" />
							)}
						</button>
						<button
							type="button"
							onClick={onDismiss}
							aria-label="Dismiss rest timer"
							className="w-9 h-9 rounded-xl bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center active:scale-95 transition"
						>
							<X className="w-4 h-4" />
						</button>
					</div>
				</div>

				{onSetTargetSec && (
					<div className="px-3.5 pb-2 flex items-center gap-1.5">
						<span className="text-[10px] uppercase tracking-wider text-zinc-500 mr-1">Rest</span>
						{PRESETS.map((preset) => (
							<button
								key={preset.sec}
								type="button"
								aria-pressed={timer.targetSec === preset.sec}
								onClick={() => onSetTargetSec(preset.sec)}
								className={`h-6 px-2 rounded-md text-[10px] font-bold border transition ${
									timer.targetSec === preset.sec
										? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
										: 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
								}`}
							>
								{preset.label}
							</button>
						))}
					</div>
				)}

				{/* Progress Bar */}
				<div className="h-1.5 w-full bg-zinc-950/60">
					<div
						className={`h-full transition-all duration-200 ${phaseClasses.bar}`}
						style={{ width: `${timer.progressPct}%` }}
					/>
				</div>
			</div>
		</div>
	);
}
