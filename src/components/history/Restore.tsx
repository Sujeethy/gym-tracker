import { useRef, useState } from 'react';
import { readSnapshot, restoreSnapshot, type Snapshot } from '../../lib/restore';
import { Sheet } from '../workout/Tools';

export function Restore() {
	const file = useRef<HTMLInputElement>(null);
	const [pending, setPending] = useState<Snapshot>();
	const [message, setMessage] = useState('');
	return (
		<div>
			<input
				ref={file}
				hidden
				type="file"
				accept=".json,application/json"
				onChange={async (e) => {
					const doc = e.currentTarget.files?.[0];
					e.currentTarget.value = '';
					if (!doc) return;
					try {
						setMessage('');
						setPending(readSnapshot(await doc.text()));
					} catch {
						setMessage('Choose a valid device-only IronLog backup. No records changed.');
					}
				}}
			/>
			<button className="link" onClick={() => file.current?.click()}>
				Restore backup on an empty device
			</button>
			{message && (
				<p role="status" className="fine mt-2">
					{message}
				</p>
			)}
			{pending && (
				<Sheet title="Restore device backup" close={() => setPending(undefined)}>
					<p className="fine">Exported {new Date(pending.exportedAt).toLocaleString()}</p>
					<p className="my-4">
						{pending.splits.length} splits · {pending.sessions.length} workouts ·{' '}
						{pending.sets.length} sets · {pending.checkIns.length} check-ins
						{pending.activeSession ? ' · 1 active workout' : ''}
					</p>
					<p className="fine">
						Restore works only with empty device-only storage. Existing records are protected.
					</p>
					<button
						className="cta mt-4 w-full"
						onClick={async () => {
							try {
								await restoreSnapshot(pending);
								setMessage('Backup restored. Open Training to continue.');
							} catch {
								setMessage(
									'Restore stopped. Check that local storage is empty and there is enough space. No records changed.'
								);
							}
							setPending(undefined);
						}}
					>
						Restore records
					</button>
				</Sheet>
			)}
		</div>
	);
}
