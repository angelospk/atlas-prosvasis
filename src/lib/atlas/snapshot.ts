// Rebuild a past complete scan's public AtlasData from the compact provider observations in
// static/history.json, so a frozen link (?scan=YYYY-MM-DD) keeps showing the same result
// after later scans are published. Uses only the scan's own bookable state and dates.
import type {
	AtlasData,
	AtlasReport,
	CoverageCell,
	HistoryProviders,
	Provider,
	Sector,
	SectorCounts
} from './types';
import { SECTORS } from './types';
import { haversineKm } from './geo';
import { parseDay } from './dates';

const DAY = 86_400_000;
const ALL_SECTORS = SECTORS;

function dayMs(iso: string): number | null {
	const d = parseDay(iso);
	return d ? d.getTime() : null;
}

function emptyCounts(): SectorCounts {
	return { esy: 0, pfy: 0, eopyy: 0, private: 0 };
}

export function snapshotForScan(
	latest: AtlasReport,
	history: HistoryProviders | null | undefined,
	scanId: string
): AtlasData | null {
	if (!history || !history.scans?.length || !history.scans.includes(scanId)) return null;
	const targetMs = dayMs(scanId);
	if (targetMs == null) return null;
	const idx = history.scans.indexOf(scanId);
	const summary = latest.scans?.find((s) => s.id === scanId);

	type Obs = Map<number, string | null>;
	const obsByScan = new Map<string, Map<string, Obs>>();
	for (let j = 0; j <= idx; j++) {
		const date = history.scans[j];
		const per = history.providers?.[date] ?? {};
		const map = new Map<string, Obs>();
		for (const [pid, entries] of Object.entries(per)) {
			const obs: Obs = new Map();
			for (const entry of entries) {
				obs.set(entry[0], entry.length > 1 ? (entry[1] ?? null) : null);
			}
			map.set(pid, obs);
		}
		obsByScan.set(date, map);
	}

	// The offer window ends at the frozen scan: scans of the last 28 days, that scan included.
	const windowDates = history.scans.filter((d, j) => {
		const ms = dayMs(d);
		return j <= idx && ms != null && ms > targetMs - 28 * DAY;
	});
	const offeredByProvider = new Map<string, Set<number>>();
	for (const date of windowDates) {
		for (const [pid, obs] of obsByScan.get(date) ?? []) {
			let set = offeredByProvider.get(pid);
			if (!set) offeredByProvider.set(pid, (set = new Set()));
			for (const sid of obs.keys()) set.add(sid);
		}
	}
	const lastOn = new Map<string, Map<number, string>>();
	for (let j = 0; j <= idx; j++) {
		const date = history.scans[j];
		for (const [pid, obs] of obsByScan.get(date) ?? []) {
			let per = lastOn.get(pid);
			if (!per) lastOn.set(pid, (per = new Map()));
			for (const sid of obs.keys()) per.set(sid, date);
		}
	}

	const targetObs = obsByScan.get(scanId) ?? new Map<string, Obs>();
	const providers: Provider[] = [];
	for (const base of latest.providers) {
		const obs = targetObs.get(base.id);
		const offered = [...(offeredByProvider.get(base.id) ?? new Set<number>())].sort((a, b) => a - b);
		const registered =
			base.sector === 'esy' || base.sector === 'pfy' ? [...(base.registeredSpecialtyIds ?? [])].sort((a, b) => a - b) : [];
		const listed = obs ? [...obs.keys()].sort((a, b) => a - b) : [];
		if (!listed.length && !offered.length && !registered.length) continue;
		const firstDates: Record<string, string> = {};
		if (obs) {
			for (const [sid, date] of obs) if (date) firstDates[String(sid)] = date;
		}
		const dates = Object.values(firstDates).sort();
		const bookable = new Set(listed);
		const lastBookable: Record<string, string | null> = {};
		for (const sid of [...new Set([...offered, ...registered, ...listed])].sort((a, b) => a - b)) {
			if (bookable.has(sid)) continue;
			let date = lastOn.get(base.id)?.get(sid) ?? null;
			if (!date) {
				const fallback = base.lastBookable?.[String(sid)] ?? null;
				if (fallback && fallback <= scanId) date = fallback;
			}
			lastBookable[String(sid)] = date;
		}
		providers.push({
			...base,
			specialtyIds: listed,
			offeredSpecialtyIds: offered,
			registeredSpecialtyIds: registered,
			lastBookable,
			firstDate: dates[0] ?? null,
			firstDates
		});
	}

	const specIds = latest.specialties.map((s) => s.id);
	const bySpecialty = new Map<number, Provider[]>();
	for (const sid of specIds) bySpecialty.set(sid, []);
	for (const p of providers) {
		for (const sid of p.offeredSpecialtyIds ?? []) {
			const bucket = bySpecialty.get(sid);
			if (bucket) bucket.push(p);
		}
	}
	const cells: CoverageCell[] = [];
	for (const pref of latest.prefectures) {
		const seat = pref.seat;
		for (const sid of specIds) {
			const offering = bySpecialty.get(sid) ?? [];
			const here = offering.filter((p) => p.prefectureId === pref.id);
			const counts = emptyCounts();
			for (const p of here) counts[p.sector as Sector]++;
			const regHere = providers.filter(
				(p) =>
					p.prefectureId === pref.id &&
					(p.registeredSpecialtyIds ?? []).includes(sid) &&
					!(p.offeredSpecialtyIds ?? []).includes(sid)
			);
			const registeredCounts = emptyCounts();
			for (const p of regHere) registeredCounts[p.sector as Sector]++;
			const nearest = (pool: Provider[]): [number | null, string | null] => {
				let km: number | null = null;
				let id: string | null = null;
				for (const p of pool) {
					if (p.lat == null || p.lon == null) continue;
					const d = Math.round(haversineKm(seat.lat, seat.lon, p.lat, p.lon) * 10) / 10;
					if (km == null || d < km) {
						km = d;
						id = p.id;
					}
				}
				return [km, id];
			};
			const [nearestKm, nearestProviderId] = nearest(offering);
			const [nearestPublicKm, nearestPublicProviderId] = nearest(
				offering.filter((p) => p.sector === 'esy' || p.sector === 'pfy')
			);
			const dates = here
				.map((p) => p.firstDates?.[String(sid)] ?? null)
				.filter((d): d is string => d != null)
				.sort();
			const total = ALL_SECTORS.reduce((n, s) => n + counts[s], 0);
			cells.push({
				prefectureId: pref.id,
				specialtyId: sid,
				counts,
				registeredCounts,
				per100k: total && pref.population > 0 ? Math.round((total * 100000 * 100) / pref.population) / 100 : 0,
				earliestDate: dates[0] ?? null,
				nearestKm,
				nearestProviderId,
				nearestPublicKm,
				nearestPublicProviderId
			});
		}
	}

	const scan = {
		...latest.scan,
		at: summary?.at ?? scanId,
		units: summary?.units ?? latest.scan.units,
		doctors: summary?.doctors ?? latest.scan.doctors,
		errors: 0,
		unitSpecialtiesComplete: true
	};
	return { ...latest, scan, providers, cells } as AtlasData;
}
