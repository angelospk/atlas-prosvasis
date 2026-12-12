// The answer for one prefecture × specialty, for someone who needs that doctor: did the latest
// scan find a public e-appointment there, what each local public unit shows, and the nearest
// public units in Greece with a date. Everything here is the LATEST scan (bookable now, first
// dates); «last available» is the last scan date the unit had one. Pure, no DOM.
import type { AtlasData, Provider, Sector } from '$lib/atlas/types';
import { buildIndex, haversineKm, providerDate, providersIn, registeredOnlyIn } from './format';

export const PUBLIC_SECTORS: readonly Sector[] = ['esy', 'pfy'];

/** now = a free e-appointment in the latest scan; recent = had one in an earlier scan;
 *  never = declared or offered, never one in our scans (or older data without the date). */
export type UnitStatus = 'now' | 'recent' | 'never';
export interface LocalUnit {
	provider: Provider;
	status: UnitStatus;
	/** now: the first free date; recent: the last scan date with one; never: null. */
	date: string | null;
}
export interface NearOption {
	provider: Provider;
	/** Seat of the prefecture → the unit, straight line, km (one decimal). */
	km: number;
	date: string;
	/** The soonest date of the options shown. */
	earliest: boolean;
}
export interface Answer {
	/** The public sectors the answer covers (the chosen ones, else ΕΣΥ + ΠΦΥ). */
	sectors: Sector[];
	/** The soonest free e-appointment in the prefecture in the latest scan; null = none found. */
	first: { provider: Provider; date: string | null } | null;
	local: LocalUnit[];
	options: NearOption[];
}

/** The public part of the chosen sectors; ΕΣΥ + ΠΦΥ when none of them is public. */
export function answerSectors(sectors: readonly Sector[]): Sector[] {
	const pub = sectors.filter((s) => PUBLIC_SECTORS.includes(s));
	return pub.length ? pub : [...PUBLIC_SECTORS];
}

const RANK: Record<UnitStatus, number> = { now: 0, recent: 1, never: 2 };

export function answerFor(data: AtlasData, prefectureId: number, specialtyId: number, sectors: readonly Sector[], n = 6): Answer | null {
	const idx = buildIndex(data);
	const pref = idx.prefById.get(prefectureId);
	if (!pref || !idx.specById.has(specialtyId)) return null;
	const scope = answerSectors(sectors);
	const key = String(specialtyId);

	const seen = new Set<string>();
	const local: LocalUnit[] = [];
	for (const p of [...providersIn(idx, prefectureId, specialtyId, scope), ...registeredOnlyIn(idx, prefectureId, specialtyId, scope)]) {
		if (seen.has(p.id)) continue;
		seen.add(p.id);
		if (p.specialtyIds.includes(specialtyId)) local.push({ provider: p, status: 'now', date: providerDate(p, specialtyId) });
		else {
			const last = p.lastBookable?.[key] ?? null;
			local.push({ provider: p, status: last ? 'recent' : 'never', date: last });
		}
	}
	// Bookable first (soonest first), then the most recently bookable, then the rest.
	local.sort((a, b) => {
		const r = RANK[a.status] - RANK[b.status];
		if (r) return r;
		const [da, db] = [a.date ?? '', b.date ?? ''];
		if (da !== db) return a.status === 'now' ? (da && db ? da.localeCompare(db) : da ? -1 : 1) : db.localeCompare(da);
		return a.provider.name.localeCompare(b.provider.name, 'el');
	});
	const bookable = local.filter((u) => u.status === 'now');
	const first = bookable.length ? { provider: bookable[0].provider, date: bookable[0].date } : null;

	const near = (idx.provBySpec.get(specialtyId) ?? [])
		.filter((p) => scope.includes(p.sector) && p.specialtyIds.includes(specialtyId) && p.lat != null && p.lon != null && providerDate(p, specialtyId) != null)
		.map((p) => ({ provider: p, km: Math.round(haversineKm(pref.seat.lat, pref.seat.lon, p.lat!, p.lon!) * 10) / 10, date: providerDate(p, specialtyId)!, earliest: false }))
		.sort((a, b) => a.km - b.km || a.provider.id.localeCompare(b.provider.id))
		.slice(0, n);
	const soonest = near.reduce<NearOption | null>((m, o) => (m == null || o.date < m.date ? o : m), null);
	if (soonest) soonest.earliest = true;
	return { sectors: scope, first, local, options: near };
}
