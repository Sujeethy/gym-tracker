export interface ParsedWarmup {
	label: string;
	prescription: string;
	targetRestSec: number;
}

export interface ParsedWarmupResult {
	warmups: ParsedWarmup[];
	cleanNotes: string;
}

const DURATION_SUFFIX_RE = /\((\d+)\s*s\)\s*$/i;

function extractItemAndDuration(rawItem: string): {
	prescription: string;
	targetRestSec: number;
} {
	const trimmed = rawItem.trim();
	const match = trimmed.match(DURATION_SUFFIX_RE);
	if (match) {
		const sec = Math.max(15, Number(match[1]) || 60);
		return {
			prescription: trimmed.replace(DURATION_SUFFIX_RE, '').trim(),
			targetRestSec: sec,
		};
	}
	return {
		prescription: trimmed,
		targetRestSec: 60,
	};
}

/**
 * Parses `WU: ...` and `Feeler: ...` segments from `split_exercises.notes`
 * into interactive warm-up/feeler rows with rest durations while preserving
 * remaining form/progression cues in `cleanNotes`.
 */
export function parseWarmupsFromNotes(notes: string): ParsedWarmupResult {
	if (!notes || !notes.trim()) {
		return { warmups: [], cleanNotes: '' };
	}

	const segments = notes
		.split('|')
		.map((s) => s.trim())
		.filter(Boolean);

	const warmups: ParsedWarmup[] = [];
	const remainingNotes: string[] = [];
	let wuIndex = 1;

	for (const seg of segments) {
		const wuMatch = seg.match(/^WU:\s*(.+)$/i);
		const feelerMatch = seg.match(/^Feeler:\s*(.+)$/i);

		if (!wuMatch && !feelerMatch) {
			remainingNotes.push(seg);
			continue;
		}

		const isFeelerSection = Boolean(feelerMatch);
		const body = (wuMatch?.[1] ?? feelerMatch?.[1] ?? '').trim();
		const parts = body
			.split(',')
			.map((p) => p.trim())
			.filter(Boolean);

		for (const part of parts) {
			const inlineFeeler = part.match(/^Feeler:\s*(.+)$/i);
			const inlineWu = part.match(/^WU:\s*(.+)$/i);

			if (inlineFeeler) {
				const { prescription, targetRestSec } = extractItemAndDuration(inlineFeeler[1]);
				if (prescription) {
					warmups.push({ label: 'Feeler', prescription, targetRestSec });
				}
				continue;
			}

			if (inlineWu) {
				const { prescription, targetRestSec } = extractItemAndDuration(inlineWu[1]);
				if (prescription) {
					warmups.push({ label: `WU ${wuIndex++}`, prescription, targetRestSec });
				}
				continue;
			}

			const { prescription, targetRestSec } = extractItemAndDuration(part);
			if (!prescription) continue;

			if (isFeelerSection) {
				warmups.push({ label: 'Feeler', prescription, targetRestSec });
			} else {
				warmups.push({ label: `WU ${wuIndex++}`, prescription, targetRestSec });
			}
		}
	}

	return {
		warmups,
		cleanNotes: remainingNotes.join(' | '),
	};
}
