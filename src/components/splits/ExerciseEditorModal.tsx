import { useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import type { SplitExercise } from '../../types/domain';

interface ExerciseEditorModalProps {
	exercise: SplitExercise | null;
	splitName: string;
	onClose: () => void;
	onSave: (data: {
		name: string;
		target_sets: number;
		target_rep_range: string;
		target_rest_sec: number;
		backups: string[];
		notes: string;
	}) => Promise<void>;
}

export function ExerciseEditorModal({
	exercise,
	splitName,
	onClose,
	onSave,
}: ExerciseEditorModalProps) {
	const [name, setName] = useState(exercise?.name ?? '');
	const [targetSets, setTargetSets] = useState(exercise?.target_sets ?? 3);
	const [targetRepRange, setTargetRepRange] = useState(exercise?.target_rep_range ?? '8-12');
	const [targetRestSec, setTargetRestSec] = useState(exercise?.target_rest_sec ?? 120);
	const [backups, setBackups] = useState<string[]>(exercise?.backups ?? []);
	const [backupInput, setBackupInput] = useState('');
	const [notes, setNotes] = useState(exercise?.notes ?? '');
	const [saving, setSaving] = useState(false);

	function handleAddBackup() {
		const trimmed = backupInput.trim();
		if (!trimmed) return;
		if (!backups.some((b) => b.toLowerCase() === trimmed.toLowerCase())) {
			setBackups([...backups, trimmed]);
		}
		setBackupInput('');
	}

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		if (!name.trim()) return;
		setSaving(true);
		const pendingBackup = backupInput.trim();
		const finalBackups =
			pendingBackup && !backups.some((b) => b.toLowerCase() === pendingBackup.toLowerCase())
				? [...backups, pendingBackup]
				: backups;

		await onSave({
			name: name.trim(),
			target_sets: Math.max(1, targetSets),
			target_rep_range: targetRepRange.trim() || '8-12',
			target_rest_sec: Math.max(0, targetRestSec),
			backups: finalBackups,
			notes: notes.trim(),
		});
		setSaving(false);
	}

	return (
		<div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
			<div className="w-full max-w-lg bg-zinc-900 border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-2xl max-h-[90dvh] overflow-y-auto p-5 space-y-4 pb-safe">
				<div className="flex items-center justify-between">
					<div>
						<h2 className="text-lg font-bold">
							{exercise ? 'Edit Exercise' : `Add to ${splitName}`}
						</h2>
						<p className="text-xs text-zinc-400">
							Configure targets &amp; pre-approved swap backups
						</p>
					</div>
					<button
						type="button"
						data-modal-close="true"
						onClick={onClose}
						className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-300"
					>
						<X className="w-5 h-5" />
					</button>
				</div>

				<form onSubmit={handleSubmit} className="space-y-4">
					<div>
						<label className="block text-xs font-medium text-zinc-400 mb-1.5">
							Exercise Name
						</label>
						<input
							type="text"
							required
							value={name}
							onChange={(e) => setName(e.target.value)}
							placeholder="e.g., Incline Dumbbell Press"
							className="w-full h-12 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-50 focus:outline-none focus:border-emerald-500"
						/>
					</div>

					<div className="grid grid-cols-3 gap-2.5">
						<div>
							<label className="block text-xs font-medium text-zinc-400 mb-1.5">
								Target Sets
							</label>
							<input
								type="number"
								min={1}
								max={12}
								value={targetSets}
								onChange={(e) => setTargetSets(Number(e.target.value) || 1)}
								className="w-full h-12 px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-50 text-center tabular-nums focus:outline-none focus:border-emerald-500"
							/>
						</div>
						<div>
							<label className="block text-xs font-medium text-zinc-400 mb-1.5">
								Rep Range
							</label>
							<input
								type="text"
								value={targetRepRange}
								onChange={(e) => setTargetRepRange(e.target.value)}
								placeholder="8-12"
								className="w-full h-12 px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-50 text-center tabular-nums focus:outline-none focus:border-emerald-500"
							/>
						</div>
						<div>
							<label className="block text-xs font-medium text-zinc-400 mb-1.5">
								Rest (sec)
							</label>
							<input
								type="number"
								min={0}
								step={15}
								value={targetRestSec}
								onChange={(e) => setTargetRestSec(Math.max(0, Number(e.target.value) || 0))}
								className="w-full h-12 px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-50 text-center tabular-nums focus:outline-none focus:border-emerald-500"
							/>
						</div>
					</div>

					{/* Quick Rest Presets */}
					<div className="flex items-center gap-2 flex-wrap">
						<span className="text-xs text-zinc-500">Rest presets:</span>
						{[60, 90, 120, 150, 180].map((sec) => (
							<button
								key={sec}
								type="button"
								onClick={() => setTargetRestSec(sec)}
								className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition ${
									targetRestSec === sec
										? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
										: 'bg-zinc-950 text-zinc-400 border-zinc-800'
								}`}
							>
								{sec}s
							</button>
						))}
					</div>

					{/* Backups */}
					<div>
						<label className="block text-xs font-medium text-zinc-400 mb-1.5">
							Pre-Approved Swap Backups
						</label>
						<div className="flex gap-2">
							<input
								type="text"
								value={backupInput}
								onChange={(e) => setBackupInput(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === 'Enter') {
										e.preventDefault();
										handleAddBackup();
									}
								}}
								placeholder="Add backup exercise..."
								className="flex-1 h-11 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-50 text-sm focus:outline-none focus:border-emerald-500"
							/>
							<button
								type="button"
								onClick={handleAddBackup}
								className="h-11 px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-medium inline-flex items-center gap-1"
							>
								<Plus className="w-4 h-4" />
								Add
							</button>
						</div>

						{backups.length > 0 && (
							<div className="flex flex-wrap gap-1.5 mt-2.5">
								{backups.map((b) => (
									<span
										key={b}
										className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-200 text-xs"
									>
										{b}
										<button
											type="button"
											onClick={() => setBackups(backups.filter((x) => x !== b))}
											className="text-zinc-400 hover:text-zinc-100"
											aria-label={`Remove ${b}`}
										>
											<X className="w-3.5 h-3.5" />
										</button>
									</span>
								))}
							</div>
						)}
					</div>

					<div>
						<label className="block text-xs font-medium text-zinc-400 mb-1.5">
							Cues / Notes
						</label>
						<input
							type="text"
							value={notes}
							onChange={(e) => setNotes(e.target.value)}
							placeholder="Optional form cues..."
							className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-50 text-sm focus:outline-none focus:border-emerald-500"
						/>
					</div>

					<div className="flex gap-2.5 pt-2">
						<button
							type="button"
							onClick={onClose}
							className="flex-1 h-12 rounded-xl bg-zinc-800 text-zinc-200 font-medium"
						>
							Cancel
						</button>
						<button
							type="submit"
							disabled={saving || !name.trim()}
							className="flex-1 h-12 rounded-xl bg-emerald-500 text-zinc-950 font-semibold disabled:opacity-50"
						>
							{saving ? 'Saving…' : 'Save Exercise'}
						</button>
					</div>
				</form>
			</div>
		</div>
	);
}
