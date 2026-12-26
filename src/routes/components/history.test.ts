// The 28-day scan strip, the stability index, failed scan days and frozen-scan links.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import type { AtlasData, AtlasReport, HistoryDays, HistoryProviders, Prefecture, Provider, Selection, Specialty } from '$lib/atlas/types';
import { readAtlasUrl, writeAtlasUrl } from '$lib/atlas/url';
import { snapshotForScan } from '$lib/atlas/snapshot';
import fixture from '$lib/atlas/fixture.json';
import { failedSentence, failureReasonText, selectionHistory, stabilitySentence, stripLabel } from './history';
import AnswerPanel from './AnswerPanel.svelte';
import HistoryStrip from './HistoryStrip.svelte';

const PSY = 44;

function withHistory(historyDays?: HistoryDays): AtlasData {
	const data = structuredClone(fixture) as unknown as AtlasReport;
	if (historyDays) data.historyDays = historyDays;
	return data as unknown as AtlasData;
}

const historyDays: HistoryDays = {
	asOf: '2026-12-26',
	windowDays: 28,
	scans: ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'],
	failed: [{ id: '2026-12-26', reason: 'upstream' }],
	cells: { [`29:${PSY}`]: '1230' }
};

describe('failure disclosures', () => {
	it('names provider failures and completeness-guard rejections separately', () => {
		expect(failureReasonText('upstream')).toBe('ο πάροχος δεν απάντησε');
		expect(failureReasonText('guard')).toBe('απορρίφθηκε από τον έλεγχο πληρότητας');
	});
});

describe('28-day history for a prefecture × specialty', () => {
	it('marks scans found / none, failed days and days without data, and counts only complete scans', () => {
		const h = selectionHistory(withHistory(historyDays), 29, PSY, ['esy', 'pfy'])!;
		expect([h.start, h.end, h.windowDays]).toEqual(['2026-11-29', '2026-12-26', 28]);
		expect(h.days).toHaveLength(28);
		expect(h.found).toBe(3); // '1', '2', '3' all have a public booking
		expect(h.valid).toBe(4);
		expect(h.failed).toEqual([{ id: '2026-12-26', reason: 'upstream' }]);
		const state = (date: string) => h.days.find((d) => d.date === date)!.state;
		expect(state('2026-12-12')).toBe('found');
		expect(state('2026-12-15')).toBe('none'); // '0'
		expect(state('2026-12-25')).toBe('unknown'); // no scan that day in this fixture
		expect(state('2026-12-26')).toBe('failed');
		expect(stripLabel(h)).toContain('Η σάρωση απέτυχε');
		expect(stabilitySentence(h)).toBe('Βρέθηκε δημόσιο ηλεκτρονικό ραντεβού σε 3 από 4 έγκυρες σαρώσεις των τελευταίων 28 ημερών.');
		expect(failedSentence(h.failed)).toContain('26 Δεκ');
		expect(failedSentence(h.failed)).toContain('δεν μετράει');
	});

	it('reads the bit per chosen public sector; private-only falls back to the public answer', () => {
		// '1' = ΕΣΥ only, '2' = ΠΦΥ only, '3' = both, '0' = none
		const data = withHistory(historyDays);
		const esy = selectionHistory(data, 29, PSY, ['esy'])!;
		expect(esy.found).toBe(2); // '1' (ΕΣΥ only) and '3' (both)
		const pfy = selectionHistory(data, 29, PSY, ['pfy'])!;
		expect(pfy.found).toBe(2); // '2' (ΠΦΥ only) and '3' (both)
		expect(pfy.days.find((d) => d.date === '2026-12-12')!.state).toBe('none'); // '1' is ΕΣΥ only
		// A private-only selection asks the same public answer, as AnswerPanel does.
		expect(selectionHistory(data, 29, PSY, ['private'])!.found).toBe(3);
		// Missing cell key = no booking in any scan.
		const empty = selectionHistory(data, 1, PSY, ['esy', 'pfy'])!;
		expect(empty.found).toBe(0);
		expect(empty.valid).toBe(4);
	});

	it('a frozen scan ends its window at that scan and ignores failures after it', () => {
		const h = selectionHistory(withHistory(historyDays), 29, PSY, ['esy', 'pfy'], '2026-12-14')!;
		expect([h.start, h.end]).toEqual(['2026-11-17', '2026-12-14']);
		expect(h.days.some((d) => d.state === 'failed')).toBe(false);
		expect(h.valid).toBe(3);
		expect(h.found).toBe(3);
	});

	it('without historyDays (older data) the strip is simply not shown', () => {
		const data = withHistory(undefined);
		expect(selectionHistory(data, 29, PSY, ['esy', 'pfy'])).toBeNull();
		const html = render(HistoryStrip, { props: { history: null } }).body;
		expect(html).not.toContain('Ιστορικό 28 ημερών');
		const panel = render(AnswerPanel, {
			props: { data, selection: { mode: 'place', prefectureId: 29, specialtyId: PSY, sectors: ['esy', 'pfy'] } as Selection }
		}).body;
		expect(panel).not.toContain('Ιστορικό 28 ημερών');
	});

	it('renders the strip and stability in the answer panel, with a freeze action', () => {
		const html = render(AnswerPanel, {
			props: {
				data: withHistory(historyDays),
				selection: { mode: 'place', prefectureId: 29, specialtyId: PSY, sectors: ['esy', 'pfy'] } as Selection,
				onPickPrefecture: () => {},
				onPickSpecialty: () => {},
				onFreeze: () => {}
			}
		}).body;
		expect(html).toContain('Ιστορικό 28 ημερών');
		expect(html).toContain('Βρέθηκε δημόσιο ηλεκτρονικό ραντεβού σε');
		expect(html).toContain('Απέτυχε η σάρωση');
		expect(html).toContain('Μόνιμος σύνδεσμος αυτής της σάρωσης');
		// The frozen view does not offer to freeze itself again.
		const frozen = render(AnswerPanel, {
			props: {
				data: withHistory(historyDays),
				selection: { mode: 'place', prefectureId: 29, specialtyId: PSY, sectors: ['esy', 'pfy'] } as Selection,
				historyEnd: '2026-12-14',
				frozen: true,
				onFreeze: () => {}
			}
		}).body;
		expect(frozen).not.toContain('Μόνιμος σύνδεσμος αυτής της σάρωσης');
		expect(frozen).not.toContain('Απέτυχε η σάρωση');
	});
});

describe('frozen scan links (?scan=)', () => {
	it('reads a complete scan from the history and drops unknown or malformed ones', () => {
		const data = withHistory(historyDays);
		expect(readAtlasUrl(new URL('https://x.test/?prefecture=29&specialty=44&scan=2026-12-14'), data).scan).toBe('2026-12-14');
		expect(readAtlasUrl(new URL('https://x.test/?scan=2026-12-26'), data).scan).toBeNull(); // failed, not complete
		expect(readAtlasUrl(new URL('https://x.test/?scan=1999-01-01'), data).scan).toBeNull();
		expect(readAtlasUrl(new URL('https://x.test/?scan=bad'), data).scan).toBeNull();
	});

	it('writes and removes scan while preserving unrelated params', () => {
		const s: Selection = { mode: 'place', prefectureId: 29, specialtyId: PSY, sectors: ['esy', 'pfy'] };
		const url = writeAtlasUrl(new URL('https://x.test/?utm=1#atlas-waits'), s, 'coverage', '2026-12-14');
		expect(url.searchParams.get('scan')).toBe('2026-12-14');
		expect(writeAtlasUrl(url, s, 'coverage', null).searchParams.has('scan')).toBe(false);
		expect(readAtlasUrl(url, withHistory(historyDays)).scan).toBe('2026-12-14');
	});
});

describe('snapshotForScan rebuilds a past scan', () => {
	const pref: Prefecture = {
		id: 1, name: 'Δοκιμή', genitive: 'Δοκιμής', population: 100000, seat: { label: 'Έδρα', lat: 0, lon: 0 }
	};
	const spec: Specialty = { id: 10, name: 'ΨΥΧΙΑΤΡΟΣ' };
	const base: Provider = {
		id: 'u1', sector: 'esy', name: 'ΜΟΝΑΔΑ', city: 'ΠΟΛΗ', address: '', prefectureId: 1,
		lat: 0, lon: 0, approx: false, specialtyIds: [10], offeredSpecialtyIds: [10],
		registeredSpecialtyIds: [], lastBookable: {}, firstDate: '2026-12-20', firstDates: { '10': '2026-12-20' }
	};
	const later: Provider = { ...base, id: 'u2', name: 'ΝΕΑ', specialtyIds: [10], offeredSpecialtyIds: [10], firstDates: { '10': '2026-12-25' } };
	const latest = {
		scan: { at: '2026-12-13T04:00:00', source: 's', units: 2, doctors: 0, errors: 0, providersWithoutPin: 0, providersWithoutPrefecture: 0, unitSpecialtiesComplete: true },
		populationYear: 2021, distanceFlagKm: 50,
		prefectures: [pref], specialties: [spec], providers: [base, later], cells: [],
		scans: [
			{ id: '2026-12-12', at: '2026-12-12T04:00:00', units: 1, doctors: 0, complete: true },
			{ id: '2026-12-13', at: '2026-12-13T04:00:00', units: 2, doctors: 0, complete: true }
		],
		methodologyVersion: '4', history: [], pinIssues: [], findings: []
	} as unknown as AtlasReport;
	const hist: HistoryProviders = {
		asOf: '2026-12-13', windowDays: 28, scans: ['2026-12-12', '2026-12-13'], failed: [],
		providers: {
			'2026-12-12': { u1: [[10, '2026-12-20']] },
			'2026-12-13': {}
		}
	};

	it('keeps only providers seen in that scan and recomputes cells from its bookable state', () => {
		const snap = snapshotForScan(latest, hist, '2026-12-12')!;
		expect(snap.providers.map((p) => p.id)).toEqual(['u1']);
		expect(snap.providers[0].specialtyIds).toEqual([10]);
		expect(snap.providers[0].firstDates).toEqual({ '10': '2026-12-20' });
		expect(snap.cells).toHaveLength(1);
		expect(snap.cells[0]).toMatchObject({
			prefectureId: 1, specialtyId: 10,
			counts: { esy: 1, pfy: 0, eopyy: 0, private: 0 },
			earliestDate: '2026-12-20'
		});
		expect(snap.scan.at).toBe('2026-12-12T04:00:00');
	});

	it('after a later scan dropped the specialty, the window still counts it as offered but not bookable', () => {
		const snap = snapshotForScan(latest, hist, '2026-12-13')!;
		expect(snap.providers.map((p) => p.id)).toEqual(['u1']); // u2 was never seen in this scan
		const u1 = snap.providers[0];
		expect(u1.specialtyIds).toEqual([]);
		expect(u1.offeredSpecialtyIds).toEqual([10]);
		expect(u1.lastBookable).toEqual({ '10': '2026-12-12' });
		expect(snap.cells[0].counts.esy).toBe(1); // offered in window
		expect(snap.cells[0].earliestDate).toBeNull(); // nothing bookable in this scan
	});

	it('rejects a scan outside the history', () => {
		expect(snapshotForScan(latest, hist, '2026-12-26')).toBeNull();
		expect(snapshotForScan(latest, null, '2026-12-12')).toBeNull();
	});
});

describe('the shipped history.json fits atlas.json', () => {
	it('every history provider id exists in atlas.json and no private name rides along', () => {
		const atlas = JSON.parse(readFileSync(new URL('../../../static/atlas.json', import.meta.url), 'utf8')) as AtlasReport;
		const hist = JSON.parse(readFileSync(new URL('../../../static/history.json', import.meta.url), 'utf8')) as HistoryProviders;
		const ids = new Set(atlas.providers.map((p) => p.id));
		for (const per of Object.values(hist.providers)) {
			for (const id of Object.keys(per)) expect(ids.has(id)).toBe(true);
		}
		const text = readFileSync(new URL('../../../static/history.json', import.meta.url), 'utf8');
		for (const p of atlas.providers) {
			if (p.name) expect(text).not.toContain(p.name);
			if (p.address) expect(text).not.toContain(p.address);
		}
		const hd = atlas.historyDays!;
		expect(hd.scans.length).toBeGreaterThan(0);
		expect(hd.asOf >= hd.scans[hd.scans.length - 1]).toBe(true);
		for (const f of hd.failed) {
			expect(hd.scans).not.toContain(f.id);
			expect(f.reason.length).toBeGreaterThan(0);
		}
		for (const bits of Object.values(hd.cells)) expect(bits).toHaveLength(hd.scans.length);
		// The history helper agrees with the shipped scans for one real selection.
		const psy = atlas.specialties.find((s) => s.name === 'Ψυχίατρος')!;
		const h = selectionHistory(atlas, 29, psy.id, ['esy', 'pfy'])!;
		expect(h.windowDays).toBe(28);
		expect(h.days).toHaveLength(28);
		expect(h.valid).toBe(hd.scans.length);
		expect(h.found).toBeLessThanOrEqual(h.valid);
	});
});
