import { choices, focusFor } from '../../lib/alternatives';
import { useState } from 'react';
import { ArrowLeftRight, Calendar, Repeat, X } from 'lucide-react';
import type { ActiveExerciseDraft, SwapReason } from '../../types/domain';

interface SwapSheetProps {
	exercise: ActiveExerciseDraft;
	onClose: () => void;
	onSwapTodayOnly: (newName: string, reason: SwapReason | null, one: boolean) => Promise<void>;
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
	const remaining = exercise.sets.filter((s) => !s.completed).length;
	const [one, single] = useState(false),
		[long, target] = useState(false);
	const current = focusFor(exercise.exerciseName),
		chest = current?.focus.startsWith('Chest'),
		goal = long
			? focusFor(chest ? 'Incline Smith machine press' : 'Rope overhead extension')
			: current;
	const options = choices(exercise.exerciseName, exercise.backups, goal);
	const [selectedName, setSelectedName] = useState<string>('');
	const [customName, setCustomName] = useState('');
	const [reason, setReason] = useState<SwapReason | null>('busy');
	const [submitting, setSubmitting] = useState(false);

	const effectiveName = (customName.trim() || selectedName || options[0]?.name || '').trim();

	async function handleAction(mode: 'today' | 'permanent') {
		if (!effectiveName) return;
		setSubmitting(true);
		if (mode === 'today') {
			await onSwapTodayOnly(effectiveName, reason, one);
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
						data-modal-close="true"
						onClick={onClose}
						className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-300 shrink-0"
						aria-label="Close swap sheet"
					>
						<X className="w-5 h-5" />
					</button>
				</div>

				<div className="swap-guide">
					<b>{remaining} left · Logged sets stay on the original lift</b>
					{remaining > 1 && (
						<div className="log-tabs">
							<button aria-pressed={!one} onClick={() => single(false)}>
								All remaining
							</button>
							<button aria-pressed={one} onClick={() => single(true)}>
								Next set only
							</button>
						</div>
					)}
					{current && (
						<p>
							{current.focus} · {current.cue}
						</p>
					)}
					{(current?.focus.startsWith('Triceps') || chest) && (
						<div className="log-tabs">
							<button
								aria-pressed={!long}
								onClick={() => {
									target(false);
									setCustomName('');
									setSelectedName('');
								}}
							>
								Match current
							</button>
							<button
								aria-pressed={long}
								onClick={() => {
									target(true);
									setCustomName('');
									setSelectedName('');
								}}
							>
								{chest ? 'Upper chest' : 'Long head'}
							</button>
						</div>
					)}
					<p>
						Ranked by focus and setup. Skill ratings estimate balance and technique demands. Growth
						varies by person.
					</p>
					{long && <p>{goal?.cue}</p>}
					{goal?.study && (
						<a
							target="_blank"
							rel="noreferrer"
							href={'https://pubmed.ncbi.nlm.nih.gov/' + goal.study + '/'}
						>
							Related research ↗
						</a>
					)}
					{options.map((o, i) => (
						<button
							key={o.name}
							className="swap-option"
							aria-pressed={effectiveName === o.name}
							onClick={() => {
								setSelectedName(o.name);
								setCustomName('');
							}}
						>
							<b>
								{i + 1} · {o.name}
							</b>
							<small>
								{o.match ? 'Same focus' : o.focus || 'Saved alternative'} · {o.level}
							</small>
						</button>
					))}
				</div>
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
				<div className="grid grid-cols-1 gap-2.5 pt-2 sticky bottom-0 bg-zinc-900 pb-2">
					<p className="fine">
						{one ? 1 : remaining} set(s) → {effectiveName} ·{' '}
						{focusFor(effectiveName)?.focus ?? 'Custom lift'}
					</p>
					<button
						type="button"
						disabled={
							!effectiveName ||
							submitting ||
							!remaining ||
							effectiveName.toLowerCase() === exercise.exerciseName.toLowerCase()
						}
						onClick={() => void handleAction('today')}
						className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-40 active:scale-[0.99] transition"
					>
						<Calendar className="w-4 h-4" />
						Swap Today Only
					</button>
					<button
						type="button"
						disabled={
							!effectiveName ||
							submitting ||
							!remaining ||
							effectiveName.toLowerCase() === exercise.exerciseName.toLowerCase()
						}
						style={one ? { display: 'none' } : undefined}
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
