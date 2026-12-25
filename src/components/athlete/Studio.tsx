import { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../lib/db';
import { type AthleteData, updateProfile } from '../../hooks/useAthlete';
import { dayKey } from '../../lib/training';
import { seal, unseal, saveFile } from '../../lib/vault';
import { resizeImage } from '../workout/Coach';
import { Body } from './Body';
import { Share } from './Rewards';
import { appConfirm } from '../common/DialogHost';
const measures = ['Shoulders', 'Chest', 'Waist', 'Arm', 'Thigh', 'Calf'];
const ratios = (v: Record<string, number>) =>
	v.Shoulders && v.Waist ? (v.Shoulders / v.Waist).toFixed(2) : '—';
export function Shape({ data }: { data: AthleteData }) {
	const { p, uid, today, stats } = data;
	const entries = Object.entries(p.measurements ?? {})
		.filter(([, v]) => Object.keys(v).length)
		.sort(([a], [b]) => a.localeCompare(b));
	const [back, set] = useState(0),
		[target, goal] = useState<Record<string, number>>(p.goals || {}),
		[note, say] = useState('');
	const index = Math.max(0, entries.length - 1 - back);
	const [day, v] = entries[index] ?? [dayKey(today), {}];
	const [prevDay, prior] = entries
		.slice(0, index)
		.reverse()
		.find(([d]) => !d.startsWith(day.slice(0, 7))) ??
		entries[index - 1] ?? ['', {}];
	const month = day.slice(0, 7);
	const logs = stats.events.filter((e) => e.day.startsWith(month));
	const ratio = Number(ratios(target));
	const width = Number.isFinite(ratio) ? Math.min(86, Math.max(35, ratio * 40)) : 40;
	const lines = measures
		.filter((m) => v[m])
		.map(
			(m) =>
				m +
				' · ' +
				v[m] +
				' cm ' +
				(prior[m] ? ' · ' + (v[m] - prior[m] >= 0 ? '+' : '') + (v[m] - prior[m]).toFixed(1) : '')
		);
	const last = entries.at(-1)?.[0];
	const ratiosOverTime = entries
		.filter(([, m]) => m.Waist && m.Shoulders)
		.map(([d, m]) => ({ date: d, ratio: Number(ratios(m)) }));
	const min = Math.min(...ratiosOverTime.map((v) => v.ratio)),
		range = Math.max(0.01, Math.max(...ratiosOverTime.map((v) => v.ratio)) - min);
	return (
		<section className="surface lab private">
			<h2>Proportion studio</h2>
			<p>
				{last ? 'Last entry · ' + last : 'Start with a Profile measurement.'}{' '}
				{(!last || last < dayKey(today, -27)) &&
					'Monthly check due. Use the same tape position, posture and time of day.'}
			</p>
			<div className="duo">
				<svg viewBox="0 0 200 184" className="guide">
					<g transform="translate(4 0)">
						<BodyFigure />
					</g>
					{measures.map((m, i) => {
						const y = [36, 50, 76, 60, 108, 146][i];
						return (
							<g key={m}>
								<path
									d={'M' + [16, 30, 34, 17, 28, 30][i] + ' ' + y + 'H109'}
									stroke="var(--accent)"
									strokeDasharray="3 2"
								/>
								<text x="112" y={y + 3} fill="white" fontSize="10">
									{m}
								</text>
							</g>
						);
					})}
				</svg>
				<div>
					<small>Shoulders / waist</small>
					<h2>{ratios(v)}</h2>
					<p>{day}</p>
					<p>Goal · {ratios(target)}</p>
					<svg viewBox="0 0 180 110">
						<path
							d={'M' + (90 - width) + ' 12H' + (90 + width) + 'L130 98H50Z'}
							stroke="var(--accent)"
							strokeWidth="2"
							fill="var(--accent)"
							fillOpacity=".15"
						/>
						<text x="90" y="62" textAnchor="middle" fill="white" fontSize="13">
							Ratio sketch
						</text>
					</svg>
				</div>
			</div>
			{ratiosOverTime.length > 1 && (
				<svg viewBox="0 0 300 65" role="img" aria-label="Shoulder to waist ratio over time">
					<polyline
						points={ratiosOverTime
							.map(
								(r, i) =>
									5 +
									(290 * i) / (ratiosOverTime.length - 1) +
									',' +
									(55 - (45 * (r.ratio - min)) / range)
							)
							.join(' ')}
						fill="none"
						stroke="var(--accent)"
						strokeWidth="2"
					/>
					{ratiosOverTime.map((r, i) => (
						<circle
							key={r.date}
							fill={day === r.date ? 'white' : 'var(--accent)'}
							r={day === r.date ? 5 : 2}
							cx={5 + (290 * i) / (ratiosOverTime.length - 1)}
							cy={55 - (45 * (r.ratio - min)) / range}
						/>
					))}
				</svg>
			)}
			<label>
				Measurement timeline
				<input
					type="range"
					min="0"
					max={Math.max(0, entries.length - 1)}
					value={index}
					onChange={(e) => set(entries.length - 1 - Number(e.target.value))}
				/>
			</label>
			<p>
				{month} · {logs.length} sessions · {logs.flatMap((e) => e.wins).length} records{' '}
				{prevDay ? '· vs ' + prevDay : ''}
			</p>
			{lines.map((line) => (
				<p key={line}>{line}</p>
			))}
			{entries.length > 0 && (
				<Share
					title={month + ' · Physique'}
					lines={['Shoulder / waist ' + ratios(v), logs.length + ' workouts', ...lines]}
				/>
			)}
			<details>
				<summary>Simulate measurements & set milestones</summary>
				<p>
					Illustrative circumference ratio only. Set your own targets in cm. A goal is reached
					within 0.5 cm.
				</p>
				<div className="duo">
					{measures.map((k) => (
						<label key={k}>
							{k} {v[k] && target[k] && Math.abs(v[k] - target[k]) <= 0.5 ? '✓' : ''}
							<input
								type="number"
								min="1"
								max="350"
								step=".1"
								value={target[k] || ''}
								onChange={(e) => goal({ ...target, [k]: Number(e.target.value) })}
							/>
						</label>
					))}
				</div>
				<button className="secondary" onClick={() => goal({ ...v })}>
					Use selected measurements
				</button>
				<button
					className="cta"
					onClick={async () => {
						if (Object.values(target).some((n) => n < 0 || n > 350))
							return say('Check measurements');
						await updateProfile(uid, (x) => ({ ...x, goals: target }));
						say('Milestones saved');
					}}
				>
					Save milestones
				</button>
				{note}
			</details>
		</section>
	);
}
function BodyFigure() {
	return (
		<svg width="103" height="184">
			<Body paint={() => '#605987'} />
		</svg>
	);
}
export function Photos({ data }: { data: AthleteData }) {
	const { uid, today, stats, p } = data;
	const prefix = 'pose:' + uid + ':';
	const media = useLiveQuery(
		() => db.appMeta.where('key').startsWith(prefix).toArray(),
		[prefix],
		[]
	);
	const [pendingFile, holdFile] = useState<File>();
	const [pose, select] = useState('Front'),
		[date, change] = useState(dayKey(today)),
		[pw, password] = useState(''),
		[secure, lock] = useState(false),
		[open, unlock] = useState<Record<string, string>>({}),
		[message, msg] = useState(''),
		[a, start] = useState(''),
		[b, end] = useState(''),
		[slider, slide] = useState(50),
		[mode, view] = useState('Split'),
		[play, run] = useState(false),
		[frame, advance] = useState(0);
	const rows = media.filter((m) => (m.key.slice(prefix.length).split(':')[1] || 'Front') === pose);
	const visible = rows.flatMap((r) => {
		const src = r.value.startsWith('locked:') ? open[r.key] : r.value;
		return src ? [{ ...r, src }] : [];
	});
	const first = visible.find((r) => r.key === a) || visible[0],
		last = visible.find((r) => r.key === b) || visible.at(-1);
	const current = play ? visible[frame % visible.length] : last;
	useEffect(() => {
		if (!play) return;
		const id = setInterval(() => advance((v) => v + 1), 850);
		return () => clearInterval(id);
	}, [play]);
	useEffect(() => {
		const hide = () => {
			if (document.hidden) {
				unlock({});
				password('');
				run(false);
			}
		};
		document.addEventListener('visibilitychange', hide);
		return () => document.removeEventListener('visibilitychange', hide);
	}, []);
	const valid = pw.length >= 12;
	async function addPhoto(file: File) {
		if (!date || date > dayKey(today)) return msg('Choose a valid photo date.');
		if (secure && !valid) {
			holdFile(file);
			return msg('Enter a passphrase of at least 12 characters, then save the selected photo.');
		}
		if (rows.some((r) => label(r.key) === date))
			return msg('This pose already exists for this date.');
		if (
			!secure &&
			!(await appConfirm({
				title: 'Save unencrypted photo?',
				description: 'This photo will be stored unencrypted in this device’s local storage.',
				confirmLabel: 'Save Photo',
				destructive: false,
			}))
		)
			return;
		try {
			const src = await resizeImage(file),
				key = prefix + date + ':' + pose;
			await db.appMeta.add({ key, value: secure ? 'locked:' + (await seal(src, pw)) : src });
			holdFile(undefined);
			end(key);
			if (secure && !document.hidden) unlock({ ...open, [key]: src });
			msg('Photo saved');
		} catch {
			msg('Could not save photo. Check storage or image format.');
		}
	}

	async function protect() {
		if (!valid) return msg('Use at least 12 characters and keep a copy of your passphrase.');
		try {
			const encrypted = await Promise.all(
				media
					.filter((r) => !r.value.startsWith('locked:'))
					.map(async (r) => ({ ...r, encrypted: 'locked:' + (await seal(r.value, pw)) }))
			);
			await db.transaction('rw', db.appMeta, async () => {
				for (const r of encrypted) {
					if ((await db.appMeta.get(r.key))?.value !== r.value) throw Error();
					await db.appMeta.put({ key: r.key, value: r.encrypted });
				}
			});
			unlock({});
			lock(true);
			msg('Photos encrypted. Keep this passphrase for recovery.');
		} catch {
			msg('Unable to lock existing photos. Check storage.');
		}
	}
	const label = (key: string) => key.slice(prefix.length, prefix.length + 10);
	const stamp = current ? label(current.key).slice(0, 7) : date.slice(0, 7);
	return (
		<section className="surface lab private">
			<h2>Physique timeline</h2>
			<p>
				Device only. Use the same light and framing. Only encrypted full transfers include photos.
			</p>
			<div className="switcher">
				{['Front', 'Side', 'Back'].map((n) => (
					<button
						aria-pressed={pose === n}
						key={n}
						onClick={() => {
							select(n);
							run(false);
						}}
					>
						{n}
					</button>
				))}
			</div>
			<div className="studio">
				{first && <img src={first.src} alt="Before" />}
				{current && (
					<img
						src={current.src}
						alt="After"
						style={
							play
								? {}
								: mode === 'Split'
									? { clipPath: 'inset(0 0 0 ' + slider + '%)' }
									: { opacity: slider / 100 }
						}
					/>
				)}
				{(!first || mode === 'Guide') && (
					<div style={{ transform: pose === 'Side' ? 'scaleX(.6)' : '' }}>
						<Body rear={pose === 'Back'} paint={() => '#b4b1dd'} />
					</div>
				)}
				<span>
					{pose} · {current ? label(current.key) : 'Pose guide'}
				</span>
			</div>
			{current && (
				<>
					<div className="duo">
						{[first, current].map((r, i) => (
							<select
								key={i}
								aria-label={i ? 'After' : 'Before'}
								value={r.key}
								onChange={(e) => {
									run(false);
									(i ? end : start)(e.target.value);
								}}
							>
								{visible.map((v) => (
									<option key={v.key} value={v.key}>
										{label(v.key)}
									</option>
								))}
							</select>
						))}
					</div>
					<label>
						Comparison · {mode}
						<input type="range" value={slider} onChange={(e) => slide(+e.target.value)} />
					</label>
					<div className="switcher">
						{['Split', 'Overlay', 'Guide'].map((n) => (
							<button
								key={n}
								aria-pressed={mode === n}
								onClick={() => {
									view(n);
									run(false);
								}}
							>
								{n}
							</button>
						))}
					</div>
					<p>
						{stamp} · {stats.events.filter((e) => e.day.startsWith(stamp)).length} workouts ·{' '}
						{Object.entries(p.measurements ?? {})
							.filter(([k]) => k.startsWith(stamp))
							.map(([k, v]) => k + ' ratio ' + ratios(v))
							.join(', ')}
					</p>
					{visible.length > 1 && (
						<button
							className="secondary"
							onClick={() => {
								advance(0);
								run(!play);
							}}
						>
							{play ? 'Stop playback' : 'Play timelapse'}
						</button>
					)}
					{!play && (
						<button
							className="link"
							onClick={async () => {
								if (
									await appConfirm({
										title: 'Delete progress photo?',
										description: `Permanently remove the ${label(current.key)} ${pose} photo from this device?`,
										confirmLabel: 'Delete Photo',
									})
								) {
									await db.appMeta.delete(current.key);
									unlock({});
								}
							}}
						>
							Remove selected photo
						</button>
					)}
				</>
			)}
			<label>
				Photo date
				<input
					type="date"
					max={dayKey(today)}
					value={date}
					onChange={(e) => change(e.target.value)}
				/>
			</label>
			<label>
				<input type="checkbox" checked={secure} onChange={(e) => lock(e.target.checked)} /> Encrypt
				new photo
			</label>
			<label>
				Photo passphrase
				<input
					type="password"
					autoComplete="off"
					value={pw}
					onChange={(e) => password(e.target.value)}
				/>
			</label>
			<label>
				Add progress photo
				<input
					type="file"
					accept="image/jpeg,image/png,image/webp"
					onChange={async (e) => {
						const file = e.target.files?.[0];
						e.target.value = '';
						if (file) await addPhoto(file);
					}}
				/>
			</label>
			<p>
				{pendingFile && (
					<>
						<button className="secondary" onClick={() => void addPhoto(pendingFile)}>
							Save selected photo
						</button>
						<button className="link" onClick={() => holdFile(undefined)}>
							Cancel
						</button>
					</>
				)}
				{media.length} photos · {media.filter((r) => r.value.startsWith('locked:')).length}{' '}
				encrypted across all poses. Passphrases cannot be reset.
			</p>
			<button
				className="secondary"
				onClick={async () => {
					const unlocked: Record<string, string> = {};
					for (const r of rows)
						if (r.value.startsWith('locked:'))
							try {
								const src = await unseal(r.value.slice(7), pw);
								if (src.startsWith('data:image/jpeg;base64,')) unlocked[r.key] = src;
							} catch {
								continue;
							}
					unlock(unlocked);
					msg(Object.keys(unlocked).length + ' unlocked for this pose');
				}}
			>
				Unlock pose
			</button>
			<button
				className="link"
				onClick={() => {
					unlock({});
					password('');
					run(false);
					msg('Encrypted photos locked');
				}}
			>
				Lock
			</button>
			<details>
				<summary>Protect photos</summary>
				<button
					className="secondary"
					onClick={async () => {
						if (
							await appConfirm({
								title: 'Encrypt existing photos?',
								description:
									'Encrypt all existing unencrypted physique photos? Losing this passphrase will make these photos inaccessible.',
								confirmLabel: 'Encrypt All',
								destructive: false,
							})
						)
							void protect();
					}}
				>
					Encrypt all existing photos
				</button>
				<button
					className="secondary"
					onClick={async () => {
						if (!valid) return msg('Use at least 12 characters');
						try {
							saveFile(await seal(JSON.stringify({ photos: media }), pw), 'ironlog-photos.json');
							msg('Photo archive requested');
						} catch {
							msg('Could not create archive');
						}
					}}
				>
					Download encrypted photos
				</button>
				<label>
					Merge encrypted photo archive
					<input
						type="file"
						accept=".json"
						onChange={async (e) => {
							const file = e.target.files?.[0];
							e.target.value = '';
							if (!file) return;
							try {
								const list = JSON.parse(await unseal(await file.text(), pw)).photos as typeof media;
								if (
									!Array.isArray(list) ||
									list.some(
										(r) =>
											!r.key.startsWith(prefix) ||
											(!r.value.startsWith('locked:') &&
												!r.value.startsWith('data:image/jpeg;base64,'))
									)
								)
									throw Error();
								const add = list.filter((r) => !media.some((m) => m.key === r.key));
								if (
									await appConfirm({
										title: `Merge ${add.length} missing photo${add.length === 1 ? '' : 's'}?`,
										description: 'Existing photos on this device will stay untouched.',
										confirmLabel: 'Merge Photos',
										destructive: false,
									})
								) {
									await db.transaction('rw', db.appMeta, () => db.appMeta.bulkAdd(add));
									msg('Archive merged');
								}
							} catch {
								msg('Check archive and passphrase. No photos added.');
							}
						}}
					/>
				</label>
			</details>
			<p role="status">{message}</p>
		</section>
	);
}
