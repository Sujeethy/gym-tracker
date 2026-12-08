import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
	ArrowDown,
	ArrowUp,
	Clock,
	Download,
	Edit3,
	Plus,
	RefreshCw,
	Sparkles,
	Trash2,
} from 'lucide-react';
import { db } from '../../lib/db';
import { loadMyProgramIntoDb } from '../../lib/programLoader';
import { enqueueMutation } from '../../lib/sync';
import type { Split, SplitExercise } from '../../types/domain';
import { ExerciseEditorModal } from './ExerciseEditorModal';
import { SplitTransferModal } from './SplitTransferModal';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface SplitsScreenProps {
	userId: string;
	onTriggerSync: () => void;
}

export function SplitsScreen({ userId, onTriggerSync }: SplitsScreenProps) {
	const splits = useLiveQuery(
		() =>
			db.splits
				.where('user_id')
				.equals(userId)
				.filter((s) => s.is_active)
				.sortBy('sort_order'),
		[userId],
		[]
	);

	const exercises = useLiveQuery(
		() =>
			db.splitExercises
				.where('user_id')
				.equals(userId)
				.filter((e) => e.is_active)
				.sortBy('sort_order'),
		[userId],
		[]
	);

	const [selectedSplitId, setSelectedSplitId] = useState<string | null>(null);
	const [newSplitName, setNewSplitName] = useState('');
	const [showAddSplit, setShowAddSplit] = useState(false);
	const [editingExercise, setEditingExercise] = useState<SplitExercise | null>(null);
	const [addingToSplit, setAddingToSplit] = useState<Split | null>(null);
	const [renamingSplit, setRenamingSplit] = useState<Split | null>(null);
	const [renameValue, setRenameValue] = useState('');
	const [confirmReplaceProgram, setConfirmReplaceProgram] = useState(false);
	const [showTransferModal, setShowTransferModal] = useState(false);
	const [transferBanner, setTransferBanner] = useState<string | null>(null);
	const [pendingDeleteSplit, setPendingDeleteSplit] = useState<Split | null>(null);
	const [pendingDeleteExercise, setPendingDeleteExercise] = useState<SplitExercise | null>(null);

	const activeSplit =
		splits.find((s) => s.id === selectedSplitId) ?? splits[0] ?? null;

	const splitExercises = activeSplit
		? exercises
				.filter((e) => e.split_id === activeSplit.id)
				.sort((a, b) => a.sort_order - b.sort_order)
		: [];

	async function handleLoadMyProgram(replaceExisting: boolean) {
		const firstId = await loadMyProgramIntoDb(userId, {
			replaceExistingSplits: replaceExisting,
		});
		if (firstId) setSelectedSplitId(firstId);
		setConfirmReplaceProgram(false);
		onTriggerSync();
	}

	async function handleCreateSplit() {
		const trimmed = newSplitName.trim();
		if (!trimmed) return;
		const split: Split = {
			id: crypto.randomUUID(),
			user_id: userId,
			name: trimmed,
			sort_order: splits.length,
			is_active: true,
			updated_at: new Date().toISOString(),
		};
		await db.splits.put(split);
		await enqueueMutation('upsert', 'splits', split.id, { ...split });
		setSelectedSplitId(split.id);
		setNewSplitName('');
		setShowAddSplit(false);
		onTriggerSync();
	}

	async function handleRenameSplit() {
		if (!renamingSplit || !renameValue.trim()) return;
		const updated: Split = {
			...renamingSplit,
			name: renameValue.trim(),
			updated_at: new Date().toISOString(),
		};
		await db.splits.put(updated);
		await enqueueMutation('upsert', 'splits', updated.id, { ...updated });
		setRenamingSplit(null);
		onTriggerSync();
	}

	async function handleArchiveSplit(split: Split) {
		const updated: Split = {
			...split,
			is_active: false,
			updated_at: new Date().toISOString(),
		};
		await db.splits.put(updated);
		await enqueueMutation('upsert', 'splits', updated.id, { ...updated });
		onTriggerSync();
	}

	async function handleSaveExercise(data: {
		name: string;
		target_sets: number;
		target_rep_range: string;
		target_rest_sec: number;
		backups: string[];
		notes: string;
	}) {
		if (editingExercise) {
			const updated: SplitExercise = {
				...editingExercise,
				...data,
			};
			await db.splitExercises.put(updated);
			await enqueueMutation('upsert', 'split_exercises', updated.id, { ...updated });
			setEditingExercise(null);
			onTriggerSync();
			return;
		}

		if (addingToSplit) {
			const created: SplitExercise = {
				id: crypto.randomUUID(),
				user_id: userId,
				split_id: addingToSplit.id,
				sort_order: splitExercises.length,
				is_active: true,
				...data,
			};
			await db.splitExercises.put(created);
			await enqueueMutation('upsert', 'split_exercises', created.id, { ...created });
			setAddingToSplit(null);
			onTriggerSync();
		}
	}

	async function handleDeleteExercise(ex: SplitExercise) {
		const updated: SplitExercise = { ...ex, is_active: false };
		await db.splitExercises.put(updated);
		await enqueueMutation('upsert', 'split_exercises', updated.id, { ...updated });
		onTriggerSync();
	}

	async function handleMoveExercise(index: number, direction: -1 | 1) {
		const targetIdx = index + direction;
		if (targetIdx < 0 || targetIdx >= splitExercises.length) return;
		const current = splitExercises[index];
		const swapWith = splitExercises[targetIdx];

		const updatedA: SplitExercise = { ...current, sort_order: targetIdx };
		const updatedB: SplitExercise = { ...swapWith, sort_order: index };

		await db.transaction('rw', db.splitExercises, db.syncQueue, async () => {
			await db.splitExercises.bulkPut([updatedA, updatedB]);
			await enqueueMutation('upsert', 'split_exercises', updatedA.id, { ...updatedA });
			await enqueueMutation('upsert', 'split_exercises', updatedB.id, { ...updatedB });
		});
		onTriggerSync();
	}

	return (
		<div className="space-y-4">
			<div className="flex items-center justify-between gap-2">
				<div>
					<h1 className="text-xl font-bold tracking-tight">Splits &amp; Backups</h1>
					<p className="text-xs text-zinc-400">
						Configure routines, rest targets &amp; instant swap backups
					</p>
				</div>
				<div className="flex items-center gap-1.5 shrink-0">
					<button
						type="button"
						onClick={() => setShowTransferModal(true)}
						className="h-10 px-2.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5"
						title="Export or Import Splits JSON"
					>
						<Download className="w-3.5 h-3.5 text-emerald-400" />
						JSON
					</button>
					<button
						type="button"
						onClick={() => setShowAddSplit((v) => !v)}
						className="h-10 px-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5"
					>
						<Plus className="w-4 h-4 text-emerald-400" />
						New
					</button>
				</div>
			</div>

			{transferBanner && (
				<div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3.5 py-2.5 text-xs font-medium text-emerald-200">
					{transferBanner}
				</div>
			)}

			{showAddSplit && (
				<div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3 flex gap-2">
					<input
						type="text"
						value={newSplitName}
						onChange={(e) => setNewSplitName(e.target.value)}
						placeholder="Split name (e.g., Upper A)"
						className="flex-1 h-11 px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm focus:outline-none focus:border-emerald-500"
					/>
					<button
						type="button"
						onClick={() => void handleCreateSplit()}
						className="h-11 px-4 rounded-xl bg-emerald-500 text-zinc-950 text-sm font-semibold"
					>
						Add
					</button>
				</div>
			)}

			{splits.length === 0 ? (
				<div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-center space-y-4">
					<div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
						<Sparkles className="w-6 h-6 text-emerald-400" />
					</div>
					<div className="space-y-1">
						<h2 className="font-semibold text-base">No Splits Configured Yet</h2>
						<p className="text-xs text-zinc-400">
							Load your 5-day program (Days 1, 2, 4, 5, 6) with your latest logged
							weights, rest targets &amp; swap backups, or create a split above.
						</p>
					</div>
					<button
						type="button"
						onClick={() => void handleLoadMyProgram(false)}
						className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold inline-flex items-center justify-center gap-2 transition"
					>
						<Sparkles className="w-4 h-4" />
						Load My 5-Day Program (with Latest Logs)
					</button>
				</div>
			) : (
				<>
					{/* Split Selector Pills */}
					<div className="flex gap-2 overflow-x-auto pb-1">
						{splits.map((s) => {
							const isSelected = activeSplit?.id === s.id;
							return (
								<button
									key={s.id}
									type="button"
									onClick={() => setSelectedSplitId(s.id)}
									className={`h-10 px-4 rounded-xl text-sm font-semibold whitespace-nowrap border transition ${
										isSelected
											? 'bg-emerald-500 text-zinc-950 border-emerald-400'
											: 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:bg-zinc-800'
									}`}
								>
									{s.name}
								</button>
							);
						})}
					</div>

					{activeSplit && (
						<div className="space-y-3">
							{/* Active Split Header Actions */}
							<div className="flex items-center justify-between bg-zinc-900/70 border border-zinc-800/80 rounded-2xl px-3.5 py-2.5">
								{renamingSplit?.id === activeSplit.id ? (
									<div className="flex-1 flex gap-2">
										<input
											type="text"
											value={renameValue}
											onChange={(e) => setRenameValue(e.target.value)}
											className="flex-1 h-9 px-2.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm"
										/>
										<button
											type="button"
											onClick={() => void handleRenameSplit()}
											className="px-3 h-9 rounded-lg bg-emerald-500 text-zinc-950 text-xs font-semibold"
										>
											Save
										</button>
									</div>
								) : (
									<>
										<div>
											<span className="text-sm font-semibold">{activeSplit.name}</span>
											<span className="ml-2 text-xs text-zinc-400">
												{splitExercises.length} exercises
											</span>
										</div>
										<div className="flex items-center gap-1">
											<button
												type="button"
												onClick={() => {
													setRenamingSplit(activeSplit);
													setRenameValue(activeSplit.name);
												}}
												className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
												aria-label="Rename split"
											>
												<Edit3 className="w-4 h-4" />
											</button>
											<button
												type="button"
												onClick={() => setPendingDeleteSplit(activeSplit)}
												className="p-2 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-800"
												aria-label="Delete split"
											>
												<Trash2 className="w-4 h-4" />
											</button>
										</div>
									</>
								)}
							</div>

							{/* Exercises List */}
							<div className="space-y-2.5">
								{splitExercises.map((ex, idx) => (
									<div
										key={ex.id}
										className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 space-y-2"
									>
										<div className="flex items-start justify-between gap-2">
											<div className="min-w-0">
												<h3 className="font-semibold text-base leading-snug">
													{ex.name}
												</h3>
												<div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-zinc-400 tabular-nums">
													<span className="px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-zinc-200">
														{ex.target_sets} × {ex.target_rep_range}
													</span>
													<span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800">
														<Clock className="w-3 h-3 text-emerald-400" />
														{ex.target_rest_sec}s rest
													</span>
													{ex.backups.length > 0 && (
														<span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800">
															<RefreshCw className="w-3 h-3 text-zinc-400" />
															{ex.backups.length} backups
														</span>
													)}
												</div>
											</div>

											<div className="flex items-center gap-1 shrink-0">
												<button
													type="button"
													disabled={idx === 0}
													onClick={() => void handleMoveExercise(idx, -1)}
													className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 disabled:opacity-25"
													aria-label="Move up"
												>
													<ArrowUp className="w-4 h-4" />
												</button>
												<button
													type="button"
													disabled={idx === splitExercises.length - 1}
													onClick={() => void handleMoveExercise(idx, 1)}
													className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 disabled:opacity-25"
													aria-label="Move down"
												>
													<ArrowDown className="w-4 h-4" />
												</button>
												<button
													type="button"
													onClick={() => setEditingExercise(ex)}
													className="p-2 rounded-lg text-zinc-400 hover:text-emerald-400"
													aria-label="Edit exercise"
												>
													<Edit3 className="w-4 h-4" />
												</button>
												<button
													type="button"
													onClick={() => setPendingDeleteExercise(ex)}
													className="p-2 rounded-lg text-zinc-400 hover:text-red-400"
													aria-label="Delete exercise"
												>
													<Trash2 className="w-4 h-4" />
												</button>
											</div>
										</div>

										{ex.backups.length > 0 && (
											<p className="text-xs text-zinc-500">
												Backups: {ex.backups.join(' • ')}
											</p>
										)}
										{ex.notes && (
											<p className="text-xs text-zinc-400 italic">{ex.notes}</p>
										)}
									</div>
								))}
							</div>

							<button
								type="button"
								onClick={() => setAddingToSplit(activeSplit)}
								className="w-full h-12 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-dashed border-zinc-700 text-zinc-200 text-sm font-semibold inline-flex items-center justify-center gap-2 transition"
							>
								<Plus className="w-4 h-4 text-emerald-400" />
								Add Exercise to {activeSplit.name}
							</button>

							{confirmReplaceProgram ? (
								<div className="bg-zinc-900 border border-amber-500/40 rounded-2xl p-3.5 space-y-2.5">
									<p className="text-xs text-amber-200">
										Archive current splits and load your 5-day program (Days 1, 2, 4, 5, 6)
										with baseline logs?
									</p>
									<div className="flex gap-2">
										<button
											type="button"
											onClick={() => setConfirmReplaceProgram(false)}
											className="flex-1 h-9 rounded-lg bg-zinc-800 text-xs font-medium"
										>
											Cancel
										</button>
										<button
											type="button"
											onClick={() => void handleLoadMyProgram(true)}
											className="flex-1 h-9 rounded-lg bg-emerald-500 text-zinc-950 text-xs font-semibold"
										>
											Replace Splits
										</button>
									</div>
								</div>
							) : (
								<button
									type="button"
									onClick={() => setConfirmReplaceProgram(true)}
									className="w-full py-2.5 text-xs text-zinc-500 hover:text-zinc-300 transition"
								>
									Replace with My 5-Day Program (with Latest Logs)
								</button>
							)}
						</div>
					)}
				</>
			)}

			{(editingExercise || addingToSplit) && (
				<ExerciseEditorModal
					exercise={editingExercise}
					splitName={addingToSplit?.name ?? activeSplit?.name ?? 'Split'}
					onClose={() => {
						setEditingExercise(null);
						setAddingToSplit(null);
					}}
					onSave={handleSaveExercise}
				/>
			)}

			{showTransferModal && (
				<SplitTransferModal
					userId={userId}
					splits={splits}
					exercises={exercises}
					onClose={() => setShowTransferModal(false)}
					onImported={(firstSplitId, summary) => {
						setShowTransferModal(false);
						if (firstSplitId) setSelectedSplitId(firstSplitId);
						setTransferBanner(summary);
						window.setTimeout(() => setTransferBanner(null), 4000);
						onTriggerSync();
					}}
				/>
			)}

			<ConfirmDialog
				open={Boolean(pendingDeleteSplit)}
				title={`Delete split "${pendingDeleteSplit?.name ?? ''}"?`}
				description="This removes the split from your active list. Your past workout logs and weights progress stay safe."
				confirmLabel="Delete Split"
				onCancel={() => setPendingDeleteSplit(null)}
				onConfirm={async () => {
					if (pendingDeleteSplit) {
						await handleArchiveSplit(pendingDeleteSplit);
					}
					setPendingDeleteSplit(null);
				}}
			/>

			<ConfirmDialog
				open={Boolean(pendingDeleteExercise)}
				title={`Delete "${pendingDeleteExercise?.name ?? ''}"?`}
				description={`Remove this exercise from ${activeSplit?.name ?? 'this split'}? Past workout logs stay safe.`}
				confirmLabel="Delete Exercise"
				onCancel={() => setPendingDeleteExercise(null)}
				onConfirm={async () => {
					if (pendingDeleteExercise) {
						await handleDeleteExercise(pendingDeleteExercise);
					}
					setPendingDeleteExercise(null);
				}}
			/>
		</div>
	);
}
