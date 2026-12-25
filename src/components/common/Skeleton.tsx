export function ScreenSkeleton({ label = 'Loading…' }: { label?: string }) {
	return (
		<div className="space-y-3 py-2" role="status" aria-busy="true">
			<span className="sr-only">{label}</span>
			<div className="skeleton h-28 rounded-2xl" />
			<div className="grid grid-cols-2 gap-3">
				<div className="skeleton h-20 rounded-2xl" />
				<div className="skeleton h-20 rounded-2xl" />
			</div>
			<div className="skeleton h-40 rounded-2xl" />
		</div>
	);
}
