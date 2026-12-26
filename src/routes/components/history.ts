// The 28-day scan strip and stability index for a prefecture × specialty, from the public
// historyDays in atlas.json. A day without a scan is «χωρίς στοιχεία»; a scheduled day whose
// scan failed upstream is shown as failed and is not counted as a valid check. Pure, no DOM.
import type { AtlasData, AtlasReport, FailedScan, Sector } from '$lib/atlas/types';
import { fmtDay, fmtDayShort, parseDay } from './format';
import { answerSectors } from './answer';

export type DayState = 'found' | 'none' | 'failed' | 'unknown';

export interface HistoryDay {
	date: string;
	state: DayState;
	scanIndex: number | null;
	failedReason: string | null;
}

export interface SelectionHistory {
	days: HistoryDay[];
	/** Complete scans in the window that found a public booking; valid = all complete scans. */
	found: number;
	valid: number;
	failed: FailedScan[];
	start: string;
	end: string;
	windowDays: number;
}

const DAY = 86_400_000;

function shiftDay(iso: string, delta: number): string {
	const d = parseDay(iso);
	if (!d) return iso;
	return new Date(d.getTime() + delta * DAY).toISOString().slice(0, 10);
}

/** Which public sectors a day's bit character represents (the answer's scope, so a user who
 *  chose private-only still reads the public answer). */
function hasBooking(bit: string, sectors: readonly Sector[]): boolean {
	const n = Number(bit) || 0;
	return (sectors.includes('esy') && (n & 1) !== 0) || (sectors.includes('pfy') && (n & 2) !== 0);
}

/** The 28-day window ending at `endDate` (default: the history's asOf day, which includes a
 *  newer failed scan day such as 26/12) for one prefecture × specialty and chosen sectors. */
export function selectionHistory(
	data: AtlasData,
	prefectureId: number,
	specialtyId: number,
	sectors: readonly Sector[],
	endDate?: string | null
): SelectionHistory | null {
	const hd = (data as Partial<AtlasReport>).historyDays;
	if (!hd || !hd.scans?.length) return null;
	const end = endDate && parseDay(endDate) ? endDate : hd.asOf;
	const windowDays = hd.windowDays || 28;
	const scope = answerSectors(sectors);
	const scanIndex = new Map(hd.scans.map((id, i) => [id, i]));
	const failedReason = new Map((hd.failed ?? []).map((f) => [f.id, f.reason]));
	const bits = hd.cells?.[`${prefectureId}:${specialtyId}`] ?? '';
	const start = shiftDay(end, -(windowDays - 1));
	const days: HistoryDay[] = [];
	let found = 0;
	let valid = 0;
	const failed: FailedScan[] = [];
	for (let i = 0; i < windowDays; i++) {
		const date = shiftDay(start, i);
		const idx = scanIndex.get(date);
		if (idx != null) {
			valid++;
			const hit = hasBooking(bits[idx] ?? '0', scope);
			if (hit) found++;
			days.push({ date, state: hit ? 'found' : 'none', scanIndex: idx, failedReason: null });
		} else if (failedReason.has(date)) {
			const reason = failedReason.get(date)!;
			failed.push({ id: date, reason });
			days.push({ date, state: 'failed', scanIndex: null, failedReason: reason });
		} else {
			days.push({ date, state: 'unknown', scanIndex: null, failedReason: null });
		}
	}
	return { days, found, valid, failed, start, end, windowDays };
}

/** The strip's accessible sentence. */
export function stripLabel(history: SelectionHistory): string {
	const found = history.days.filter((d) => d.state === 'found').map((d) => fmtDayShort(d.date));
	const none = history.days.filter((d) => d.state === 'none').map((d) => fmtDayShort(d.date));
	const failed = history.days.filter((d) => d.state === 'failed').map((d) => fmtDayShort(d.date));
	const parts = [`${fmtDayShort(history.start)} έως ${fmtDayShort(history.end)}.`];
	if (found.length) parts.push(`Βρέθηκε δημόσιο ραντεβού: ${found.join(', ')}.`);
	if (none.length) parts.push(`Δεν βρέθηκε: ${none.join(', ')}.`);
	if (failed.length) parts.push(`Η σάρωση απέτυχε: ${failed.join(', ')}.`);
	const unknown = history.days.filter((d) => d.state === 'unknown').length;
	if (unknown) parts.push(`${unknown} ημέρες χωρίς στοιχεία.`);
	return parts.join(' ');
}

/** The stability index in words, tied to the period it covers. */
export function stabilitySentence(history: SelectionHistory): string {
	if (history.valid === 0) return `Καμία έγκυρη σάρωση στο διάστημα των ${history.windowDays} ημερών.`;
	const scans = history.valid === 1 ? 'έγκυρη σάρωση' : 'έγκυρες σαρώσεις';
	return `Βρέθηκε δημόσιο ηλεκτρονικό ραντεβού σε ${history.found} από ${history.valid} ${scans} των τελευταίων ${history.windowDays} ημερών.`;
}

export function failureReasonText(reason: string): string {
	if (reason === 'upstream') return 'ο πάροχος δεν απάντησε';
	if (reason === 'guard') return 'απορρίφθηκε από τον έλεγχο πληρότητας';
	return reason;
}

/** «Η σάρωση της 26 Δεκ απέτυχε (ο πάροχος δεν απάντησε) και δεν μετράει στις έγκυρες.» */
export function failedSentence(failed: readonly FailedScan[]): string {
	if (!failed.length) return '';
	if (failed.length === 1) return `Η σάρωση της ${fmtDay(failed[0].id)} απέτυχε (${failureReasonText(failed[0].reason)}) και δεν μετράει στις έγκυρες.`;
	return `Οι σαρώσεις ${failed.map((f) => fmtDay(f.id)).join(', ')} απέτυχαν και δεν μετράνε στις έγκυρες.`;
}
