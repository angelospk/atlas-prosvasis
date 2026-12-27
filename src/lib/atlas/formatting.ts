import type { AtlasData, Metric, Sector, Specialty } from './types';
import { parseDay } from './dates';

/** Short sector names for marks and chips (the long ones live in SECTOR_LABEL). */
export const SECTOR_SHORT: Record<Sector, string> = {
	esy: 'ΕΣΥ',
	pfy: 'ΠΦΥ',
	eopyy: 'ΕΟΠΥΥ',
	private: 'Ιδιώτες'
};

export const METRIC_LABEL: Record<Metric, string> = {
	count: 'Σημεία',
	per100k: 'Ανά 100 χιλ.',
	nearestKm: 'Πλησιέστερος',
	earliestDate: 'Πρώτο ραντεβού'
};

export const METRICS: Metric[] = ['count', 'per100k', 'nearestKm', 'earliestDate'];

// ---------- text ----------

/** «ΚΑΡΔΙΟΛΟΓΟΣ» → «Καρδιολόγος». Greek-aware; keeps a capital after «/», «-», quotes. */
export function titleCase(s: string): string {
	// Already cased («Ιατρική της εργασίας», «Έβρος»): leave it; only SHOUTING is recased.
	if (/\p{Ll}/u.test(s)) return s.replace(/\s+/g, ' ').trim();
	return s
		.toLocaleLowerCase('el-GR')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/(^|[\s«("'/-])(\p{Ll})/gu, (_: string, p: string, c: string) => p + c.toUpperCase()) // not el-GR: it drops the accent («έ» → «Ε»)
		// A final sigma inside a lower-cased word: «ΓΕΝΙΚΟΣ» → «Γενικοσ» → «Γενικός».
		.replace(/σ(?=[\s.,;:)»"']|$)/gu, 'ς');
}

/** Accent-/case-insensitive key for searching Greek names. */
export function fold(s: string): string {
	return s
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLocaleLowerCase('el-GR')
		.replace(/ς/g, 'σ');
}

// ---------- periods and comparable specialties ----------

/** A site offers a specialty when it was listed for it in a scan of the last 28 days (the
 *  coverage basis of cells, counts and gaps). Dates and «bookable» come from the latest scan. */
export const OFFER_WINDOW_DAYS = 28;
/** The period every 28-day count names, so it never reads as today's availability. */
export const WINDOW_TEXT = `τις τελευταίες ${OFFER_WINDOW_DAYS} ημέρες`;

/** «Χωρίς ειδικότητα» (general appointments with no specialty): selectable, never compared. */
export function isNoSpecialty(s: Pick<Specialty, 'name'>): boolean {
	return fold(s.name).trim() === 'χωρισ ειδικοτητα';
}
/** The specialties that rankings, charts and «N από M ειδικότητες» count. */
export function comparableSpecialties(data: Pick<AtlasData, 'specialties'>): Specialty[] {
	return data.specialties.filter((s) => !isNoSpecialty(s));
}

// ---------- numbers ----------

const intFmt = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 0 });
const oneFmt = new Intl.NumberFormat('el-GR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const statFmt = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 1 });

export function fmtInt(n: number): string {
	return intFmt.format(n);
}

/** An empty numeric cell. An en dash, never used as punctuation inside a sentence. */
export const EMPTY = '–';

/** Providers per 100 000: one decimal, «–» for null. */
export function fmtPer100k(n: number | null): string {
	if (n == null) return EMPTY;
	return oneFmt.format(n);
}

/** Decimal statistics in prose: at most one Greek decimal place. */
export function fmtStat(n: number): string {
	return statFmt.format(n);
}

/** Kilometres with one decimal for < 100, whole above («152 χλμ», «12,4 χλμ»). */
export function fmtKm(km: number | null): string {
	if (km == null) return EMPTY;
	return (km < 100 ? oneFmt.format(km) : intFmt.format(km)) + ' χλμ';
}

// ---------- dates (always relative to the scan, never to "today") ----------

export const DAY = 86_400_000;
const WEEKDAYS = ['Κυρ', 'Δευ', 'Τρί', 'Τετ', 'Πέμ', 'Παρ', 'Σάβ'];
export const MONTHS = ['Ιαν', 'Φεβ', 'Μαρ', 'Απρ', 'Μαΐ', 'Ιουν', 'Ιουλ', 'Αυγ', 'Σεπ', 'Οκτ', 'Νοε', 'Δεκ'];

/** «Δευ 29 Σεπ» */
export function fmtDay(iso: string | null): string {
	const d = parseDay(iso);
	if (!d) return EMPTY;
	return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** «26 Σεπτεμβρίου 2026», for the notice. */
export function fmtDateLong(iso: string): string {
	const d = parseDay(iso);
	if (!d) return iso;
	return d.toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Whole days from the scan date to `iso`; null when either is missing. */
export function daysFromScan(iso: string | null, scanAt: string): number | null {
	const a = parseDay(scanAt);
	const b = parseDay(iso);
	if (!a || !b) return null;
	return Math.round((b.getTime() - a.getTime()) / DAY);
}

/** «+3 ημ.», «την ημέρα της σάρωσης», «+2 εβδ.» */
export function fmtOffset(days: number | null): string {
	if (days == null) return '';
	if (days === 0) return 'την ημέρα της σάρωσης';
	if (days < 0) return `${days} ημ.`;
	if (days < 14) return `+${days} ημ.`;
	if (days < 60) return `+${Math.round(days / 7)} εβδ.`;
	return `+${Math.round(days / 30)} μήν.`;
}

/** Compact mobile date copy, measured from the scan rather than from today. */
export function fmtWaitCompact(iso: string | null, scanAt: string): string {
	const days = daysFromScan(iso, scanAt);
	if (days == null || days < 0) return 'Χωρίς ημερομηνία';
	if (days === 0) return 'ίδια μέρα';
	return `σε ${fmtInt(days)} ημ.`;
}
