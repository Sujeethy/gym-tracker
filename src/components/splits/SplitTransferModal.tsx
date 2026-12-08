import { useRef, useState, type ChangeEvent } from 'react';
import {
	AlertCircle,
	Check,
	ClipboardCopy,
	Download,
	FileUp,
	Layers,
	Upload,
	X,
} from 'lucide-react';
import {
	applyImportedSplitsToDb,
	parseImportedSplits,
	serializeSplitsForExport,
	type SplitExportPayload,
} from '../../lib/splitTransfer';
import type { Split, SplitExercise } from '../../types/domain';

interface SplitTransferModalProps {
	userId: string;
	splits: Split[];
	exercises: SplitExercise[];
	onClose: () => void;
	onImported: (firstSplitId: string | null, summary: string) => void;
}

export function SplitTransferModal({
	userId,
	splits,
	exercises,
	onClose,
	onImported,
}: SplitTransferModalProps) {
	const [tab, setTab] = useState<'export' | 'import'>(
		splits.length > 0 ? 'export' : 'import'
	);
	const [copied, setCopied] = useState(false);
	const [rawImport, setRawImport] = useState('');
	const [errors, setErrors] = useState<string[]>([]);
	const [parsedPreview, setParsedPreview] = useState<SplitExportPayload | null>(null);
	const [applying, setApplying] = useState(false);
	const fileInputRef = useRef<HTMLInputElement | null>(null);

	const exportedJson = serializeSplitsForExport(splits, exercises);

	async function handleCopy() {
		try {
			await navigator.clipboard.writeText(exportedJson);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2000);
		} catch {
			// Ignore clipboard failure
		}
	}

	function handleDownload() {
		const blob = new Blob([exportedJson], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `ironlog-splits-${new Date().toISOString().slice(0, 10)}.json`;
		document.body.appendChild(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
	}

	function handleValidate(text: string) {
		const res = parseImportedSplits(text);
		if (!res.ok) {
			setErrors(res.errors);
			setParsedPreview(null);
		} else {
			setErrors([]);
			setParsedPreview(res.data);
		}
	}

	async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		if (!file) return;
		const text = await file.text();
		setRawImport(text);
		handleValidate(text);
		e.target.value = '';
	}

	async function handleApply(mode: 'replace' | 'merge') {
		if (!parsedPreview) return;
		setApplying(true);
		const firstId = await applyImportedSplitsToDb(userId, parsedPreview, mode);
		const exCount = parsedPreview.splits.reduce((sum, s) => sum + s.exercises.length, 0);
		setApplying(false);
		onImported(
			firstId,
			`${mode === 'replace' ? 'Replaced with' : 'Merged'} ${parsedPreview.splits.length} splits (${exCount} exercises).`
		);
	}

	const totalImportExercises =
		parsedPreview?.splits.reduce((sum, s) => sum + s.exercises.length, 0) ?? 0;

	return (
		<div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
			<div className="w-full max-w-lg bg-zinc-900 border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-2xl max-h-[92dvh] overflow-y-auto p-5 space-y-4 pb-safe">
				<div className="flex items-start justify-between gap-2">
					<div>
						<div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
							<Layers className="w-3.5 h-3.5" />
							Routine JSON
						</div>
						<h2 className="text-lg font-bold mt-0.5">Export &amp; Import Splits</h2>
					</div>
					<button
						type="button"
						onClick={onClose}
						className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-300"
						aria-label="Close split transfer modal"
					>
						<X className="w-5 h-5" />
					</button>
				</div>

				{/* Mode Tabs */}
				<div className="flex rounded-xl bg-zinc-950 p-1 border border-zinc-800">
					<button
						type="button"
						onClick={() => setTab('export')}
						className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
							tab === 'export'
								? 'bg-zinc-800 text-zinc-50'
								: 'text-zinc-400 hover:text-zinc-200'
						}`}
					>
						Export Split JSON
					</button>
					<button
						type="button"
						onClick={() => setTab('import')}
						className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
							tab === 'import'
								? 'bg-zinc-800 text-zinc-50'
								: 'text-zinc-400 hover:text-zinc-200'
						}`}
					>
						Import Modified JSON
					</button>
				</div>

				{tab === 'export' ? (
					<div className="space-y-3">
						<p className="text-xs text-zinc-400">
							Copy or download your full routine, tweak exercises/sets/rest in any
							editor or AI chat, and re-import under the Import tab.
						</p>

						<div className="grid grid-cols-2 gap-2.5">
							<button
								type="button"
								onClick={() => void handleCopy()}
								className="h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5"
							>
								{copied ? (
									<>
										<Check className="w-4 h-4" />
										Copied JSON
									</>
								) : (
									<>
										<ClipboardCopy className="w-4 h-4" />
										Copy JSON
									</>
								)}
							</button>
							<button
								type="button"
								onClick={handleDownload}
								className="h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 font-semibold text-xs inline-flex items-center justify-center gap-1.5"
							>
								<Download className="w-4 h-4 text-emerald-400" />
								Download .json
							</button>
						</div>

						<pre className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-zinc-300 overflow-x-auto max-h-64">
							{exportedJson}
						</pre>
					</div>
				) : (
					<div className="space-y-3">
						<input
							ref={fileInputRef}
							type="file"
							accept="application/json,.json,.txt"
							onChange={(e) => void handleFileUpload(e)}
							className="hidden"
						/>

						<button
							type="button"
							onClick={() => fileInputRef.current?.click()}
							className="w-full h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-xs font-semibold inline-flex items-center justify-center gap-2"
						>
							<FileUp className="w-4 h-4 text-emerald-400" />
							Upload .json File
						</button>

						<div>
							<label className="block text-xs font-medium text-zinc-400 mb-1.5">
								Or Paste Modified Split JSON
							</label>
							<textarea
								rows={6}
								value={rawImport}
								onChange={(e) => {
									setRawImport(e.target.value);
									setErrors([]);
									setParsedPreview(null);
								}}
								placeholder='{"version":1,"splits":[{"name":"Day 1","exercises":[...]}]}'
								className="w-full p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
							/>
						</div>

						<button
							type="button"
							disabled={!rawImport.trim()}
							onClick={() => handleValidate(rawImport)}
							className="w-full h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-semibold disabled:opacity-40"
						>
							Validate JSON
						</button>

						{errors.length > 0 && (
							<div className="rounded-2xl bg-red-950/60 border border-red-500/40 p-3.5 space-y-1.5">
								<div className="flex items-center gap-1.5 text-xs font-semibold text-red-300">
									<AlertCircle className="w-4 h-4" />
									Invalid Split JSON
								</div>
								<ul className="list-disc list-inside text-xs text-red-200 space-y-1">
									{errors.map((err, i) => (
										<li key={i}>{err}</li>
									))}
								</ul>
							</div>
						)}

						{parsedPreview && (
							<div className="space-y-3">
								<div className="rounded-2xl bg-emerald-950/30 border border-emerald-500/30 p-3.5 space-y-2 text-xs">
									<div className="font-semibold text-emerald-300">
										Ready to import {parsedPreview.splits.length} splits •{' '}
										{totalImportExercises} exercises
									</div>
									<div className="space-y-1 text-zinc-300">
										{parsedPreview.splits.map((s, idx) => (
											<div key={idx} className="flex justify-between gap-2">
												<span className="truncate font-medium">{s.name}</span>
												<span className="text-zinc-400 shrink-0 tabular-nums">
													{s.exercises.length} exercises
												</span>
											</div>
										))}
									</div>
								</div>

								<div className="grid grid-cols-1 gap-2">
									<button
										type="button"
										disabled={applying}
										onClick={() => void handleApply('merge')}
										className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
									>
										<Upload className="w-4 h-4" />
										{applying ? 'Importing…' : 'Merge Into Existing Splits'}
									</button>
									<button
										type="button"
										disabled={applying}
										onClick={() => void handleApply('replace')}
										className="w-full h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 font-semibold text-sm disabled:opacity-50"
									>
										Replace All Splits
									</button>
								</div>
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
