import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
	open: boolean;
	title: string;
	description: string;
	confirmLabel?: string;
	cancelLabel?: string;
	destructive?: boolean;
	loading?: boolean;
	onCancel: () => void;
	onConfirm: () => void | Promise<void>;
}

export function ConfirmDialog({
	open,
	title,
	description,
	confirmLabel = 'Delete',
	cancelLabel = 'Cancel',
	destructive = true,
	loading = false,
	onCancel,
	onConfirm,
}: ConfirmDialogProps) {
	if (!open) return null;

	return (
		<div
			className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
			role="dialog"
			aria-modal="true"
		>
			<div className="w-full max-w-sm bg-zinc-900 border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-2xl p-5 space-y-4 pb-safe">
				<div className="flex items-start justify-between gap-3">
					<div className="flex items-start gap-3">
						<div
							className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
								destructive
									? 'bg-red-500/15 border border-red-500/30 text-red-400'
									: 'bg-amber-500/15 border border-amber-500/30 text-amber-400'
							}`}
						>
							<AlertTriangle className="w-5 h-5" />
						</div>
						<div className="space-y-1">
							<h2 className="text-base font-bold text-zinc-50 leading-snug">
								{title}
							</h2>
							<p className="text-xs text-zinc-400 leading-relaxed">{description}</p>
						</div>
					</div>
					<button
						type="button"
						data-modal-close="true"
						onClick={onCancel}
						className="w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-zinc-200 shrink-0"
						aria-label="Close confirmation dialog"
					>
						<X className="w-4 h-4" />
					</button>
				</div>

				<div className="grid grid-cols-2 gap-2.5 pt-1">
					<button
						type="button"
						disabled={loading}
						onClick={onCancel}
						className="h-11 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-semibold transition disabled:opacity-50"
					>
						{cancelLabel}
					</button>
					<button
						type="button"
						disabled={loading}
						onClick={() => void onConfirm()}
						className={`h-11 rounded-xl text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50 ${
							destructive
								? 'bg-red-500 hover:bg-red-400 text-zinc-950'
								: 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
						}`}
					>
						{loading ? 'Working…' : confirmLabel}
					</button>
				</div>
			</div>
		</div>
	);
}
