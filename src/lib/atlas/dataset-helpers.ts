import type { CoverageCell, Provider, Sector } from './types';
import { daysFromScan, titleCase } from './formatting';

/** What a site offers in the rolling coverage window. */
export function offeredIds(p: Provider): number[] {
	return p.offeredSpecialtyIds ?? p.specialtyIds;
}

/** Specialties with a declared clinic. */
export function registeredIds(p: Provider): number[] {
	return p.registeredSpecialtyIds ?? [];
}

export function providerDate(p: Provider, specialtyId: number): string | null {
	return p.firstDates?.[String(specialtyId)] ?? null;
}

/** Public display name. Private and ΕΟΠΥΥ names stay hidden. */
export function providerName(p: Pick<Provider, 'sector' | 'name'>): string {
	if (p.sector === 'eopyy') return 'Ιατρός συμβεβλημένος με τον ΕΟΠΥΥ';
	if (p.sector === 'private') return 'Ιδιώτης ιατρός';
	return p.name ? titleCase(p.name) : 'Δημόσια μονάδα';
}

function sumCounts(counts: Record<Sector, number>, sectors: readonly Sector[]): number {
	let total = 0;
	for (const sector of sectors) total += counts[sector] ?? 0;
	return total;
}

export type PrefState = 'booking' | 'registered' | 'none';
export function prefectureState(cell: CoverageCell | undefined, sectors: readonly Sector[]): PrefState {
	if (!cell) return 'none';
	if (sumCounts(cell.counts, sectors) > 0) return 'booking';
	return cell.registeredCounts && sumCounts(cell.registeredCounts, sectors) > 0 ? 'registered' : 'none';
}

export interface WaitStats {
	n: number;
	min: number;
	max: number;
	q1: number;
	median: number;
	q3: number;
	mean: number;
	lo: number;
	hi: number;
	outliers: number[];
}

function quantile(sorted: number[], q: number): number {
	const pos = (sorted.length - 1) * q;
	const i = Math.floor(pos);
	const f = pos - i;
	return i + 1 < sorted.length ? sorted[i] + f * (sorted[i + 1] - sorted[i]) : sorted[i];
}

export function waitStats(values: readonly number[]): WaitStats | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const q1 = quantile(sorted, 0.25);
	const q3 = quantile(sorted, 0.75);
	const fence = 1.5 * (q3 - q1);
	const inside = sorted.filter((x) => x >= q1 - fence && x <= q3 + fence);
	return {
		n: sorted.length,
		min: sorted[0],
		max: sorted[sorted.length - 1],
		q1,
		median: quantile(sorted, 0.5),
		q3,
		mean: sorted.reduce((sum, x) => sum + x, 0) / sorted.length,
		lo: inside[0],
		hi: inside[inside.length - 1],
		outliers: sorted.filter((x) => x < q1 - fence || x > q3 + fence)
	};
}

export { daysFromScan };
