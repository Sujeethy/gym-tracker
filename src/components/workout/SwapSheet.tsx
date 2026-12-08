import { useState } from 'react';
import { ArrowLeftRight, Calendar, Check, Repeat, X } from 'lucide-react';
import type { ActiveExerciseDraft, SwapReason } from '../../types/domain';

interface SwapSheetProps {
	exercise: ActiveExerciseDraft;
	onClose: () => void;
	onSwapTodayOnly: (newName: string, reason: SwapReason | null) => Promise<void>;
	onUpdateSplitPermanently: (newName: string, reason: SwapReason | null) => Promise<void>;
}

const REASONS: Array<{ value: SwapReason; label: string }> = [
	{ value: 'injury', label: 'Injury/Pain' },
	{ value: 'busy', label: 'Equipment Busy' },
	{ value: 'time', label: 'Short on Time' },
];

export function SwapSheet({
	exercise,
	onClose,
	onSwapTodayOnly,
	onUpdateSplitPermanently,
}: SwapSheetProps) {
	const [selectedName, setSelectedName] = useState<string>(exercise.backups[0] ?? '');
	const [customName, setCustomName] = useState('');
	const [reason, setReason] = useState<SwapReason | null>('busy');
	const [submitting, setSubmitting] = useState(false);

	const effectiveName = (customName.trim() || selectedName).trim();

	async function handleAction(mode: 'today' | 'permanent') {
		if (!effectiveName) return;
		setSubmitting(true);
		if (mode === 'today') {
			await onSwapTodayOnly(effectiveName, reason);
		} else {
			await onUpdateSplitPermanently(effectiveName, reason);
		}
		setSubmitting(false);
	}

	return (
		<div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end justify-center">
			<div className="w-full max-w-lg bg-zinc-900 border-t border-zinc-800 rounded-t-3xl p-5 space-y-4 max-h-[88dvh] overflow-y-auto pb-safe">
				<div className="flex items-start justify-between gap-3">
					<div>
						<div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 mb-0.5">
							<ArrowLeftRight className="w-3.5 h-3.5" />
							Swap Exercise
						</div>
						<h2 className="text-lg font-bold leading-snug">{exercise.exerciseName}</h2>
					</div>
					<button
						type="button"
						onClick={onClose}
						className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-300 shrink-0"
						aria-label="Close swap sheet"
					>
						<X className="w-5 h-5" />
					</button>
				</div>

				{/* Configured Backups */}
				{exercise.backups.length > 0 && (
					<div className="space-y-2">
						<label className="block text-xs font-medium text-zinc-400">
							Pre-Approved Backups
						</label>
						<div className="grid grid-cols-1 gap-2">
							{exercise.backups.map((backup) => {
								const isSelected = !customName.trim() && selectedName === backup;
								return (
									<button
										key={backup}
										type="button"
										onClick={() => {
											setSelectedName(backup);
											setCustomName('');
										}}
										className={`h-12 px-3.5 rounded-xl border text-left text-sm font-medium flex items-center justify-between transition ${
											isSelected
												? 'bg-emerald-500/15 border-emerald-500 text-emerald-200'
												: 'bg-zinc-950 border-zinc-800 text-zinc-200 hover:bg-zinc-800'
										}`}
									>
										<span>{backup}</span>
										{isSelected && <Check className="w-4 h-4 text-emerald-400" />}
									</button>
								);
							})}
						</div>
					</div>
				)}

				{/* Custom Exercise Input */}
				<div>
					<label className="block text-xs font-medium text-zinc-400 mb-1.5">
						Or Custom Exercise
					</label>
					<input
						type="text"
						value={customName}
						onChange={(e) => setCustomName(e.target.value)}
						placeholder="Type any exercise..."
						className="w-full h-12 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-50 text-sm focus:outline-none focus:border-emerald-500"
					/>
				</div>

				{/* Quick Reason Chips */}
				<div className="space-y-2">
					<label className="block text-xs font-medium text-zinc-400">Reason</label>
					<div className="flex flex-wrap gap-2">
						{REASONS.map((r) => {
							const active = reason === r.value;
							return (
								<button
									key={r.value}
									type="button"
									onClick={() => setReason(active ? null : r.value)}
									className={`h-9 px-3 rounded-full text-xs font-semibold border transition ${
										active
											? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
											: 'bg-zinc-950 border-zinc-800 text-zinc-400'
									}`}
								>
									{r.label}
								</button>
							);
						})}
					</div>
				</div>

				{/* Explicit Dual Actions */}
				<div className="grid grid-cols-1 gap-2.5 pt-2">
					<button
						type="button"
						disabled={!effectiveName || submitting}
						onClick={() => void handleAction('today')}
						className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-40 active:scale-[0.99] transition"
					>
						<Calendar className="w-4 h-4" />
						Swap Today Only
					</button>
					<button
						type="button"
						disabled={!effectiveName || submitting}
						onClick={() => void handleAction('permanent')}
						className="w-full h-12 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-40 active:scale-[0.99] transition"
					>
						<Repeat className="w-4 h-4 text-emerald-400" />
						Update Split Permanently
					</button>
				</div>
			</div>
		</div>
	);
}
