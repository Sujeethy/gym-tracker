import { useState } from 'react';
import { AlertCircle, ArrowRight, Check, ClipboardCopy, Sparkles, X } from 'lucide-react';
import { db } from '../../lib/db';
import {
	computePatchPreview,
	PATCH_SCHEMA_PROMPT,
	type PatchPreviewResult,
} from '../../lib/patchSchema';
import { enqueueMutation } from '../../lib/sync';
import type { Split, SplitExercise } from '../../types/domain';

interface PatchModalProps {
	userId: string;
	splits: Split[];
	exercises: SplitExercise[];
	onClose: () => void;
	onApplied: (count: number) => void;
}

export function PatchModal({
	userId,
	splits,
	exercises,
	onClose,
	onApplied,
}: PatchModalProps) {
	const [rawJson, setRawJson] = useState('');
	const [preview, setPreview] = useState<PatchPreviewResult | null>(null);
	const [schemaCopied, setSchemaCopied] = useState(false);
	const [applying, setApplying] = useState(false);

	async function handleCopySchema() {
		try {
			await navigator.clipboard.writeText(PATCH_SCHEMA_PROMPT);
			setSchemaCopied(true);
			window.setTimeout(() => setSchemaCopied(false), 2000);
		} catch {
			// ignore clipboard error
		}
	}

	function handlePreview() {
		const res = computePatchPreview(rawJson, splits, exercises, userId);
		setPreview(res);
	}

	async function handleConfirmApply() {
		if (!preview?.ok || preview.upserts.length === 0) return;
		setApplying(true);
		await db.transaction('rw', db.splitExercises, db.syncQueue, async () => {
			await db.splitExercises.bulkPut(preview.upserts);
			for (const ex of preview.upserts) {
				await enqueueMutation('upsert', 'split_exercises', ex.id, { ...ex });
			}
		});
		setApplying(false);
		onApplied(preview.diffs.length);
	}

	return (
		<div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
			<div className="w-full max-w-lg bg-zinc-900 border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-2xl max-h-[92dvh] overflow-y-auto p-5 space-y-4 pb-safe">
				<div className="flex items-start justify-between gap-2">
					<div>
						<div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
							<Sparkles className="w-3.5 h-3.5" />
							AI Split Patch Bridge
						</div>
						<h2 className="text-lg font-bold mt-0.5">Apply AI Split Patch</h2>
					</div>
					<button
						type="button"
						data-modal-close="true"
						onClick={onClose}
						className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-300"
						aria-label="Close patch modal"
					>
						<X className="w-5 h-5" />
					</button>
				</div>

				<div className="flex items-center justify-between gap-2 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2">
					<span className="text-xs text-zinc-400">
						Need the exact JSON format for Gemini / ChatGPT?
					</span>
					<button
						type="button"
						onClick={() => void handleCopySchema()}
						className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-emerald-300 inline-flex items-center gap-1.5 shrink-0"
					>
						{schemaCopied ? (
							<>
								<Check className="w-3.5 h-3.5" />
								Copied
							</>
						) : (
							<>
								<ClipboardCopy className="w-3.5 h-3.5" />
								Copy Patch Schema
							</>
						)}
					</button>
				</div>

				<div>
					<label className="block text-xs font-medium text-zinc-400 mb-1.5">
						Paste AI Patch JSON
					</label>
					<textarea
						rows={6}
						value={rawJson}
						onChange={(e) => {
							setRawJson(e.target.value);
							if (preview) setPreview(null);
						}}
						placeholder='{"version":1,"ops":[{"op":"swap_exercise","split":"Push","target_exercise":"...","new_exercise":"..."}]}'
						className="w-full p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
					/>
				</div>

				<button
					type="button"
					disabled={!rawJson.trim()}
					onClick={handlePreview}
					className="w-full h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-semibold disabled:opacity-40 transition"
				>
					Validate &amp; Preview Diff
				</button>

				{preview && !preview.ok && (
					<div className="rounded-2xl bg-red-950/60 border border-red-500/40 p-3.5 space-y-1.5">
						<div className="flex items-center gap-1.5 text-xs font-semibold text-red-300">
							<AlertCircle className="w-4 h-4" />
							Validation Failed
						</div>
						<ul className="list-disc list-inside text-xs text-red-200 space-y-1">
							{preview.errors.map((err, i) => (
								<li key={i}>{err}</li>
							))}
						</ul>
					</div>
				)}

				{preview && preview.ok && (
					<div className="space-y-3">
						{preview.reason && (
							<div className="text-xs text-zinc-300 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2">
								<span className="text-zinc-500">AI Reason:</span> {preview.reason}
							</div>
						)}

						<div className="space-y-2">
							<div className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
								Before → After Preview ({preview.diffs.length} change
								{preview.diffs.length === 1 ? '' : 's'})
							</div>
							{preview.diffs.map((d, i) => (
								<div
									key={i}
									className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-2 text-xs"
								>
									<div className="flex items-center justify-between gap-2">
										<span className="font-semibold text-zinc-100">
											{d.splitName} • {d.exerciseName}
										</span>
										<span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 font-semibold">
											{d.op}
										</span>
									</div>
									<div className="space-y-1">
										<div className="rounded-lg bg-red-950/35 border border-red-500/20 px-2.5 py-1.5 text-red-200">
											<span className="text-[10px] uppercase font-bold text-red-400 mr-1.5">
												Before:
											</span>
											{d.before}
										</div>
										<div className="flex items-center gap-1.5 rounded-lg bg-emerald-950/35 border border-emerald-500/25 px-2.5 py-1.5 text-emerald-200">
											<ArrowRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
											<span>
												<span className="text-[10px] uppercase font-bold text-emerald-400 mr-1.5">
													After:
												</span>
												{d.after}
											</span>
										</div>
									</div>
								</div>
							))}
						</div>

						<div className="flex gap-2.5 pt-1">
							<button
								type="button"
								onClick={onClose}
								className="flex-1 h-12 rounded-xl bg-zinc-800 text-zinc-200 font-semibold"
							>
								Cancel
							</button>
							<button
								type="button"
								disabled={applying}
								onClick={() => void handleConfirmApply()}
								className="flex-1 h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold disabled:opacity-50"
							>
								{applying ? 'Applying…' : 'Confirm & Apply'}
							</button>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
