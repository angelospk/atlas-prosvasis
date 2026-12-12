// National figures behind «Πού σπάει η υπόσχεση του ψηφιακού ραντεβού;»: the public-coverage gaps
// of the core specialties (28-day basis, like the key findings) and the median wait to the first
// appointment, public against ΕΟΠΥΥ / private (latest scan). Pure, no DOM.
import type { AtlasData, Prefecture, Sector, Specialty } from '$lib/atlas/types';
import { buildIndex, cellKey, comparableSpecialties, daysFromScan, prefectureState, providerDate, sumCounts, waitStats } from './format';

const PUBLIC: Sector[] = ['esy', 'pfy'];
/** Specialties most people need; the gap findings and the gap chart look only at these. */
export const CORE = ['Παιδίατρος', 'Ψυχίατρος', 'Καρδιολόγος', 'Γενική/οικογενειακή ιατρική', 'Παθολόγος', 'Μαιευτήρας-γυναικολόγος', 'Οφθαλμίατρος', 'Ορθοπαιδικός', 'Ωτορινολαρυγγολόγος (ΩΡΛ)', 'Δερματολόγος', 'Πνευμονολόγος', 'Νευρολόγος', 'Ενδοκρινολόγος', 'Ουρολόγος'];

export interface Gap {
	specialty: Specialty;
	/** Prefectures with no public site offering it in the last 28 days. */
	missing: Prefecture[];
	/** Of those, the ones with a declared public clinic (never bookable in the window). */
	declared: number;
	residents: number;
}

/** Per core specialty, the prefectures without public coverage; most residents first. Zero gaps included. */
export function coreGaps(data: AtlasData): Gap[] {
	const idx = buildIndex(data);
	return comparableSpecialties(data)
		.filter((s) => CORE.includes(s.name))
		.map((s) => {
			const missing = data.prefectures.filter((p) => {
				const c = idx.cellByKey.get(cellKey(p.id, s.id));
				return !c || sumCounts(c.counts, PUBLIC) === 0;
			});
			// A declared clinic never closes a gap; it only splits it.
			const declared = missing.filter((p) => prefectureState(idx.cellByKey.get(cellKey(p.id, s.id)), PUBLIC) === 'registered').length;
			return { specialty: s, missing, declared, residents: missing.reduce((n, p) => n + p.population, 0) };
		})
		.sort((a, b) => b.residents - a.residents || b.missing.length - a.missing.length);
}

/** The gap with most residents: the flagship finding; null when no core specialty has a gap. */
export function flagshipGap(data: AtlasData): Gap | null {
	return coreGaps(data).find((g) => g.missing.length > 0) ?? null;
}

/** The chart «Πού λείπει η δημόσια κάλυψη;»: core specialties with a gap, most prefectures first. */
export function gapBars(data: AtlasData, max = 8): Gap[] {
	return coreGaps(data)
		.filter((g) => g.missing.length > 0)
		.sort((a, b) => b.missing.length - a.missing.length || b.residents - a.residents || a.specialty.name.localeCompare(b.specialty.name, 'el'))
		.slice(0, max);
}

export interface WaitPair {
	specialty: Specialty;
	/** Median days from the scan to the first free date, and the sites with a date. */
	pub: { median: number; n: number };
	other: { median: number; n: number };
}

/** Median wait, public against ΕΟΠΥΥ / private, for the `max` specialties with most dated sites,
 *  where each side has at least `minN` sites with a date; the longest public wait first. */
export function waitPairs(data: AtlasData, max = 6, minN = 5): WaitPair[] {
	const days = new Map<number, { pub: number[]; other: number[] }>();
	for (const s of comparableSpecialties(data)) days.set(s.id, { pub: [], other: [] });
	for (const p of data.providers) {
		for (const key of Object.keys(p.firstDates ?? {})) {
			const bucket = days.get(Number(key));
			if (!bucket) continue;
			const d = daysFromScan(providerDate(p, Number(key)), data.scan.at);
			if (d == null || d < 0) continue;
			(PUBLIC.includes(p.sector) ? bucket.pub : bucket.other).push(d);
		}
	}
	const pairs: (WaitPair & { total: number })[] = [];
	for (const s of comparableSpecialties(data)) {
		const b = days.get(s.id)!;
		if (b.pub.length < minN || b.other.length < minN) continue;
		const [a, o] = [waitStats(b.pub)!, waitStats(b.other)!];
		pairs.push({ specialty: s, pub: { median: a.median, n: a.n }, other: { median: o.median, n: o.n }, total: a.n + o.n });
	}
	return pairs
		.sort((a, b) => b.total - a.total)
		.slice(0, max)
		.sort((a, b) => b.pub.median - a.pub.median || b.pub.median - b.other.median - (a.pub.median - a.other.median) || a.specialty.name.localeCompare(b.specialty.name, 'el'))
		.map(({ specialty, pub, other }) => ({ specialty, pub, other }));
}

/** A round axis end and its ticks for a count or a number of days. */
export function niceAxis(max: number, steps = 4): { max: number; ticks: number[] } {
	const raw = Math.max(1, max) / steps;
	const pow = 10 ** Math.floor(Math.log10(raw));
	const step = [1, 2, 5, 10].map((k) => k * pow).find((k) => k >= raw)!;
	const end = Math.ceil(Math.max(1, max) / step) * step;
	const ticks: number[] = [];
	for (let t = 0; t <= end + 1e-9; t += step) ticks.push(Math.round(t * 100) / 100);
	return { max: end, ticks };
}
