import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { restorePreview, readSnapshot, restoreSnapshot, type Snapshot } from '../../lib/restore';
import { compareBackup, unseal } from '../../lib/vault';
import { Sheet } from '../workout/Tools';
export function Restore() {
	const file = useRef<HTMLInputElement>(null);
	const [pending, setPending] = useState<Snapshot>();
	const check = useLiveQuery(
		() => (pending ? restorePreview(pending) : Promise.resolve('')),
		[pending]
	);
	const [encrypted, unlock] = useState('');
	const [merge, compare] = useState<Awaited<ReturnType<typeof compareBackup>>>();
	const [message, setMessage] = useState('');
	return (
		<div>
			<input
				ref={file}
				hidden
				type="file"
				accept=".json,application/json"
				onChange={async (e) => {
					const doc = e.target.files?.[0];
					e.target.value = '';
					if (!doc) return;
					try {
						const text = await doc.text();
						compare(undefined);
						setMessage('');
						if (JSON.parse(text).ironlogEncrypted) unlock(text);
						else setPending(readSnapshot(text));
					} catch {
						setMessage('Choose a valid device-only IronLog backup. No records changed.');
					}
				}}
			/>
			<button className="link" onClick={() => file.current?.click()}>
				Verify, restore or merge backup
			</button>
			{message && (
				<p role="status" className="fine">
					{message}
				</p>
			)}
			{encrypted && (
				<Sheet title="Unlock backup" close={() => unlock('')}>
					<form
						onSubmit={async (e) => {
							e.preventDefault();
							try {
								setPending(
									readSnapshot(
										await unseal(encrypted, String(new FormData(e.currentTarget).get('pw')))
									)
								);
								unlock('');
								setMessage('');
							} catch {
								setMessage('Wrong passphrase or damaged file');
							}
						}}
					>
						<label>
							Passphrase
							<input type="password" name="pw" required />
						</label>
						<button className="cta mt-4">Unlock</button>
						<p>{message}</p>
					</form>
				</Sheet>
			)}
			{pending && (
				<Sheet title="Restore device backup" close={() => setPending(undefined)}>
					<p className="fine">Exported {new Date(pending.exportedAt).toLocaleString()}</p>
					<p role="status">{check}</p>
					<p className="my-4">
						{pending.versions?.length ? pending.versions.length + ' saved versions · ' : ''}
						{pending.media?.length ? pending.media.length + ' photos · ' : ''}
						{pending.splits.length} splits · {pending.sessions.length} workouts ·{' '}
						{pending.sets.length} sets · {pending.checkIns.length} check-ins
						{pending.activeSession ? ' · 1 active workout' : ''}
					</p>
					<p className="fine">
						File structure verified. Close to leave data unchanged. Restore requires empty device
						storage. Merge adds only missing workouts and check-ins, keeping existing data,
						routines, drafts and preferences. Only full restore includes transferred photos.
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
					<button
						className="link mt-4"
						onClick={async () => {
							try {
								compare(await compareBackup(pending));
							} catch {
								setMessage('Conflicting set IDs. No changes.');
								setPending(undefined);
							}
						}}
					>
						Preview merge
					</button>
					{merge && (
						<>
							<p className="fine">
								Add {merge.newSessions} workouts, {merge.newSets} sets and {merge.newChecks}{' '}
								check-ins. Skip {merge.skipped} matching IDs, workout times or check-in dates.
							</p>
							<button
								disabled={!merge.newSessions && !merge.newChecks}
								className="cta"
								onClick={async () => {
									try {
										await compareBackup(pending, merge.token);
										setMessage('Merge complete');
									} catch {
										setMessage('Conflict detected. Nothing imported.');
									}
									setPending(undefined);
								}}
							>
								Merge missing records
							</button>
						</>
					)}
				</Sheet>
			)}
		</div>
	);
}
