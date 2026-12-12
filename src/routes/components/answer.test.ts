// The dual-audience additions: the answer for a prefecture × specialty (citizens), the national
// gap and wait charts with the flagship finding (press, Ministry), the period every count names,
// and «Χωρίς ειδικότητα» kept out of every comparison. Fixture-based: fixed cases only.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import type { AtlasData, AtlasReport, PrefectureBoundaries, Provider, Selection } from '$lib/atlas/types';
import { SECTORS } from '$lib/atlas/types';
import fixture from '$lib/atlas/fixture.json';
import { answerFor, answerSectors } from './answer';
import { coreGaps, flagshipGap, gapBars, niceAxis, waitPairs } from './observatory';
import { forSpecialty, insights } from './insights';
import { buildIndex, comparableSpecialties, deriveRows, isNoSpecialty, prefectureSentence, specialtiesCovered, uniqueSites, waitRows, WINDOW_TEXT } from './format';
import { listOpenKey, toggledKey } from './navigation';
import AnswerPanel from './AnswerPanel.svelte';
import Observatory from './Observatory.svelte';
import MetricSummary from './MetricSummary.svelte';
import PrefectureChoropleth from './PrefectureChoropleth.svelte';
import PrefectureComparison from './PrefectureComparison.svelte';
import CoverageMatrix from './CoverageMatrix.svelte';
import KeyFindings from './KeyFindings.svelte';

const data = fixture as unknown as AtlasData;
const report = fixture as unknown as AtlasReport;
const boundaries = JSON.parse(readFileSync(new URL('../../../static/prefectures.geojson', import.meta.url), 'utf8')) as PrefectureBoundaries;
const noop = () => {};
const PSY = 44; // Ψυχίατρος in the fixture
const SCAN = '2026-09-26';

function unit(id: string, over: Partial<Provider>): Provider {
	return { id, sector: 'esy', name: `ΜΟΝΑΔΑ ${id}`, city: 'ΑΘΗΝΑ', address: '', prefectureId: 5, lat: 37.98, lon: 23.73, approx: false, specialtyIds: [], firstDate: null, ...over };
}
// Κυκλάδες (29): Σύρος has a declared clinic only (never bookable), Νάξος offered it, last on 12/9.
// Αττική (5): three public units with a date, one without, a private doctor (sooner, nearer) and a
// public unit without a position.
const providers: Provider[] = [
	unit('syr', { name: 'ΓΕΝΙΚΟ ΝΟΣΟΚΟΜΕΙΟ ΣΥΡΟΥ', city: 'ΣΥΡΟΣ', prefectureId: 29, lat: 37.449, lon: 24.934, offeredSpecialtyIds: [], registeredSpecialtyIds: [PSY], lastBookable: { [PSY]: null } }),
	unit('nax', { name: 'ΓΕΝΙΚΟ ΝΟΣΟΚΟΜΕΙΟ - Κ.Υ. ΝΑΞΟΥ', city: 'ΝΑΞΟΣ', prefectureId: 29, lat: 37.106, lon: 25.375, offeredSpecialtyIds: [PSY], registeredSpecialtyIds: [PSY], lastBookable: { [PSY]: '2026-09-12' } }),
	unit('vou', { name: 'ΑΣΚΛΗΠΙΕΙΟ ΒΟΥΛΑΣ', city: 'ΒΟΥΛΑ', lat: 37.84, lon: 23.78, specialtyIds: [PSY], firstDates: { [PSY]: '2026-12-11' } }),
	unit('sot', { name: 'ΣΩΤΗΡΙΑ', sector: 'esy', lat: 37.99, lon: 23.77, specialtyIds: [PSY], firstDates: { [PSY]: '2026-10-02' } }),
	unit('kyp', { name: 'Κ.Υ. ΠΕΡΙΣΤΕΡΙΟΥ', sector: 'pfy', lat: 38.01, lon: 23.69, specialtyIds: [PSY], firstDates: { [PSY]: '2026-10-20' } }),
	unit('pir', { name: 'ΤΖΑΝΕΙΟ', lat: 37.94, lon: 23.65, specialtyIds: [PSY] }),
	unit('prv', { sector: 'private', lat: 37.6, lon: 24.5, specialtyIds: [PSY], firstDates: { [PSY]: '2026-09-27' } }),
	unit('nop', { name: 'ΧΩΡΙΣ ΘΕΣΗ', lat: null, lon: null, specialtyIds: [PSY], firstDates: { [PSY]: '2026-09-28' } })
];
const town = { ...structuredClone(data), providers } as AtlasData;

describe('answer for a prefecture × specialty', () => {
	it('none bookable in the latest scan: the local units by status, the nearest public units with a date', () => {
		const a = answerFor(town, 29, PSY, [...SECTORS])!;
		expect(a.first).toBeNull();
		expect(a.sectors).toEqual(['esy', 'pfy']);
		expect(a.local.map((u) => [u.provider.id, u.status, u.date])).toEqual([['nax', 'recent', '2026-09-12'], ['syr', 'never', null]]);
		// Public only, located, with a date for the specialty; nearest first from Ερμούπολη.
		const ids = a.options.map((o) => o.provider.id);
		expect(ids).toEqual(['vou', 'sot', 'kyp']);
		expect(a.options.every((o, i) => i === 0 || o.km >= a.options[i - 1].km)).toBe(true);
		expect(a.options.filter((o) => o.earliest).map((o) => o.provider.id)).toEqual(['sot']);
		expect(a.options[0].km).toBeGreaterThan(100);
	});
	it('bookable now: the soonest local date answers, and the options cap at n', () => {
		const a = answerFor(town, 5, PSY, ['esy', 'pfy'], 2)!;
		// A unit without a position still answers locally; only the distance list needs one.
		expect(a.first?.provider.id).toBe('nop');
		expect(a.first?.date).toBe('2026-09-28');
		expect(a.local[0].status).toBe('now');
		expect(a.local.map((u) => u.provider.id)).toEqual(['nop', 'sot', 'kyp', 'vou', 'pir']);
		expect(a.options).toHaveLength(2);
	});
	it('keeps to the chosen public sectors; without one it answers for ΕΣΥ + ΠΦΥ', () => {
		expect(answerSectors(['esy'])).toEqual(['esy']);
		expect(answerSectors(['private', 'eopyy'])).toEqual(['esy', 'pfy']);
		expect(answerFor(town, 5, PSY, ['esy'])!.options.map((o) => o.provider.id)).not.toContain('kyp');
		expect(answerFor(town, 99, PSY, ['esy'])).toBeNull();
	});
	it('the panel says it in one sentence that names the scan, then the units and the options', () => {
		const sel: Selection = { mode: 'place', prefectureId: 29, specialtyId: PSY, sectors: ['esy', 'pfy'] };
		const none = render(AnswerPanel, { props: { data: town, selection: sel } }).body;
		expect(none).toContain('Δεν βρέθηκε δημόσιο ηλεκτρονικό ραντεβού');
		expect(none).toContain('στη σάρωση της 26 Σεπτεμβρίου 2026');
		expect(none).toContain('τελευταία φορά 12 Σεπ');
		expect(none).toContain('ποτέ στις σαρώσεις μας');
		expect(none).toContain('Κοντινότερες επιλογές');
		expect(none).toContain('σε ευθεία');
		expect(none).toContain('Ερμούπολη');
		expect(none).toContain('νωρίτερο');
		const yes = render(AnswerPanel, { props: { data: town, selection: { ...sel, prefectureId: 5 } } }).body;
		expect(yes).toContain('Βρέθηκε δημόσιο ηλεκτρονικό ραντεβού');
		expect(yes).toContain('πρώτο στις');
		expect(yes).toContain('28 Σεπ');
		// Private doctors are never named, and not in a public answer at all.
		expect(yes).not.toContain('Ιδιώτης');
	});
});

describe('every count names its period', () => {
	it('the prefecture map counts 28 days, never «Σημεία με ραντεβού»', () => {
		const sel: Selection = { mode: 'place', prefectureId: 20, specialtyId: 16, sectors: [...SECTORS] };
		const rate = render(PrefectureChoropleth, { props: { data, boundaries, selection: sel, onSelect: noop } }).body;
		expect(rate).not.toContain('Σημεία με ραντεβού');
		expect(rate).toContain('τελευταίες 28 ημέρες');
		const count = render(PrefectureChoropleth, { props: { data, boundaries, selection: { ...sel, specialtyId: null }, onSelect: noop } }).body;
		expect(count).not.toContain('Ειδικότητες με ραντεβού');
		expect(count).toContain('τελευταίες 28 ημέρες');
	});
	it('the summary for a prefecture × specialty says the latest scan and the 28 days apart', () => {
		// Νάξος offered it in the window, nothing bookable now: «1 σημείο» must not read as available.
		const html = render(MetricSummary, { props: { data: town, selection: { mode: 'place', prefectureId: 29, specialtyId: PSY, sectors: ['esy', 'pfy'] } } }).body;
		expect(html).toContain('δεν βρέθηκε ελεύθερο ηλεκτρονικό ραντεβού στη σάρωση της');
		expect(html).toContain('τελευταίες 28 ημέρες');
		const all = render(MetricSummary, { props: { data, selection: { mode: 'place', prefectureId: null, specialtyId: null, sectors: [...SECTORS] } } }).body;
		expect(all).toContain('τελευταίες 28 ημέρες');
		expect(all).not.toContain('σημεία με ραντεβού');
	});
	it('the comparison labels both periods', () => {
		const html = render(PrefectureComparison, { props: { data, selection: { mode: 'place', prefectureId: 20, specialtyId: 16, sectors: [...SECTORS] }, otherId: 5 } }).body;
		expect(html).toContain('28 ημέρες');
		expect(html).toContain('τελευταία σάρωση');
	});
	it('the card sentence names the scan when it has its date', () => {
		const idx = buildIndex(town);
		expect(prefectureSentence(idx, 29, PSY, ['esy', 'pfy'], SCAN)).toContain('στην τελευταία σάρωση (26 Σεπ)');
	});
});

describe('«Χωρίς ειδικότητα» is selectable, never compared', () => {
	const NO = 49;
	const withNo = structuredClone(data) as AtlasData;
	withNo.specialties.push({ id: NO, name: 'Χωρίς ειδικότητα' });
	for (const p of withNo.prefectures) withNo.cells.push({ ...withNo.cells[0], prefectureId: p.id, specialtyId: NO, counts: { esy: 1, pfy: 0, eopyy: 0, private: 0 } });
	withNo.providers.push(unit('gen', { prefectureId: 1, specialtyIds: [NO], firstDates: { [NO]: '2026-09-27' } }));
	const all: Selection = { mode: 'place', prefectureId: null, specialtyId: null, sectors: [...SECTORS] };

	it('is recognised by name, whatever its id', () => {
		expect(isNoSpecialty({ name: 'Χωρίς ειδικότητα' })).toBe(true);
		expect(isNoSpecialty({ name: 'ΧΩΡΙΣ ΕΙΔΙΚΟΤΗΤΑ' })).toBe(true);
		expect(isNoSpecialty({ name: 'Ψυχίατρος' })).toBe(false);
		expect(comparableSpecialties(withNo)).toHaveLength(withNo.specialties.length - 1);
	});
	it('stays out of coverage counts, lists, rankings and waits', () => {
		expect(specialtiesCovered(withNo, [...SECTORS])).toEqual(specialtiesCovered(data, [...SECTORS]));
		const idx = buildIndex(withNo);
		expect(deriveRows(withNo, idx, all).some((r) => r.name === 'Χωρίς Ειδικότητα' || r.key.endsWith(`:${NO}`))).toBe(false);
		expect(deriveRows(withNo, idx, { ...all, prefectureId: 1 }).some((r) => r.key === `1:${NO}`)).toBe(false);
		expect(waitRows(withNo, idx, all).some((r) => r.key.endsWith(`:${NO}`))).toBe(false);
		expect(waitPairs(withNo, 50, 1).some((p) => p.specialty.id === NO)).toBe(false);
	});
	it('chosen, it still gets its own row', () => {
		const idx = buildIndex(withNo);
		expect(deriveRows(withNo, idx, { ...all, prefectureId: 1, specialtyId: NO }).some((r) => r.key === `1:${NO}`)).toBe(true);
		expect(waitRows(withNo, idx, { ...all, prefectureId: 1, specialtyId: NO })).toHaveLength(1);
	});
	it('the map and the matrix count out of the comparable specialties', () => {
		const n = comparableSpecialties(withNo).length;
		const map = render(PrefectureChoropleth, { props: { data: withNo, boundaries, selection: all, onSelect: noop } }).body;
		expect(map).toContain(`από ${n} ειδικότητες`);
		const mx = render(CoverageMatrix, { props: { data: withNo, sectors: [...SECTORS], metric: 'count', onMetric: noop, onSelect: noop } }).body;
		expect(mx).not.toContain('Χωρίς ειδικότητα');
		expect(mx).not.toContain('Χωρίς Ειδικότητα');
	});
});

describe('observatory', () => {
	it('the gaps agree with the gap findings, the flagship is the gap with most residents', () => {
		const gaps = coreGaps(data);
		const top = flagshipGap(data)!;
		expect(top.specialty.id).toBe(gaps.find((g) => g.missing.length > 0)!.specialty.id);
		expect(top.residents).toBe(top.missing.reduce((n, p) => n + p.population, 0));
		const worst = insights(data).find((i) => i.id === 'gap-worst')!;
		expect(worst.text.startsWith(`${top.specialty.name}:`)).toBe(true);
		const bars = gapBars(data);
		expect(bars.every((b, i) => i === 0 || b.missing.length <= bars[i - 1].missing.length)).toBe(true);
		expect(bars.every((b) => b.missing.length > 0 && b.declared <= b.missing.length)).toBe(true);
	});
	it('median waits, public against ΕΟΠΥΥ / private, only with enough dated sites on each side', () => {
		const base = structuredClone(data) as AtlasData;
		const day = (d: number) => new Date(Date.UTC(2026, 8, 26 + d)).toISOString().slice(0, 10);
		base.providers = [
			...[2, 4, 8, 10, 12].map((d, i) => unit(`p${i}`, { specialtyIds: [16], firstDates: { '16': day(d) } })),
			...[1, 1, 2, 3, 30].map((d, i) => unit(`o${i}`, { sector: i % 2 ? 'eopyy' : 'private', specialtyIds: [16], firstDates: { '16': day(d) } })),
			...[1, 2].map((d, i) => unit(`x${i}`, { specialtyIds: [28], firstDates: { '28': day(d) } }))
		];
		const pairs = waitPairs(base);
		expect(pairs.map((p) => [p.specialty.id, p.pub, p.other])).toEqual([[16, { median: 8, n: 5 }, { median: 2, n: 5 }]]);
	});
	it('the accusative keeps an accented ending', () => {
		expect(forSpecialty('Ορθοπαιδικός')).toBe('ορθοπαιδικό');
		expect(forSpecialty('Ψυχίατρος')).toBe('ψυχίατρο');
	});
	it('round axes', () => {
		expect(niceAxis(18)).toEqual({ max: 20, ticks: [0, 5, 10, 15, 20] });
		expect(niceAxis(9)).toEqual({ max: 10, ticks: [0, 5, 10] });
		expect(niceAxis(0).max).toBeGreaterThan(0);
	});
	it('renders the flagship number with its period, two accessible charts with a conclusion', () => {
		const html = render(Observatory, { props: { data: report } }).body;
		const top = flagshipGap(data)!;
		expect(html).toContain(new Intl.NumberFormat('el-GR').format(top.residents));
		expect(html).toContain('τελευταίες 28 ημέρες');
		expect(html).toContain('Πού λείπει η δημόσια κάλυψη;');
		expect(html).toContain('Πόσες ημέρες περιμένεις;');
		expect((html.match(/<svg[^>]*role="img"/g) ?? []).length).toBeGreaterThanOrEqual(1);
		expect(html).toMatch(/<title[^>]*>/);
		expect(html).toMatch(/<desc[^>]*>/);
		expect(html).toContain('class="conclusion');
	});
	it('the key findings do not repeat the flagship gap', () => {
		const html = render(KeyFindings, { props: { data, onMap: noop, onDetail: noop } }).body;
		expect(html).not.toContain('id="key-gap-worst"');
	});
});

describe('periods and scope, after review', () => {
	const NO = 49;
	const extra = structuredClone(data) as AtlasData;
	extra.specialties.push({ id: NO, name: 'Χωρίς ειδικότητα' });
	// A unit that offers only «Χωρίς ειδικότητα», and one with a declared clinic and nothing offered.
	extra.providers.push(unit('gen', { specialtyIds: [NO] }), unit('dec', { specialtyIds: [], offeredSpecialtyIds: [], registeredSpecialtyIds: [PSY] }));
	const all: Selection = { mode: 'place', prefectureId: null, specialtyId: null, sectors: [...SECTORS] };

	it('the 28-day findings name their period', () => {
		for (const id of ['thinnest', 'concentration', 'private-share']) {
			const text = insights(data).find((i) => i.id === id)?.text;
			expect(text, id).toContain(WINDOW_TEXT);
		}
		expect(insights(data).find((i) => i.id === 'thinnest')!.text).not.toContain('δίνει ηλεκτρονικό ραντεβού');
	});
	it('site totals and shares count only sites that offer a comparable specialty', () => {
		expect(uniqueSites(extra, all)).toHaveLength(uniqueSites(data, all).length);
		expect(uniqueSites(extra, { ...all, prefectureId: 5 })).toHaveLength(uniqueSites(data, { ...all, prefectureId: 5 }).length);
		// Chosen, «Χωρίς ειδικότητα» still counts its own sites.
		expect(uniqueSites(extra, { ...all, specialtyId: NO }).map((p) => p.id)).toEqual(['gen']);
		const text = (d: AtlasData, id: string) => insights(d).find((i) => i.id === id)?.text;
		expect(text(extra, 'concentration')).toBe(text(data, 'concentration'));
		expect(text(extra, 'private-share')).toBe(text(data, 'private-share'));
	});
	it('the list does not open the answered row by itself, a click still opens it', () => {
		expect(listOpenKey('5:44', '5:44', true)).toBeNull();
		expect(listOpenKey('5:44', '5:44', false)).toBe('5:44');
		expect(listOpenKey('5:16', '5:44', true)).toBe('5:16');
		// The row looks closed, so a click opens it; a second click closes it.
		expect(toggledKey(listOpenKey('5:44', '5:44', true), '5:44')).toBe('5:44');
		expect(toggledKey('5:44', '5:44')).toBeNull();
	});
	it('no nearest option: says none located and dated in the chosen sectors', () => {
		// Only a dated unit without a position: no option, but a unit with a date exists.
		const unlocated = { ...structuredClone(data), providers: providers.filter((p) => p.id === 'nop' || p.prefectureId === 29) } as AtlasData;
		const html = render(AnswerPanel, { props: { data: unlocated, selection: { mode: 'place', prefectureId: 29, specialtyId: PSY, sectors: ['esy', 'pfy'] } } }).body;
		expect(html).not.toContain('Καμία δημόσια μονάδα στην Ελλάδα δεν έδειξε ημερομηνία');
		expect(html).toContain('με γνωστή θέση και ημερομηνία');
		expect(html).toContain('ΕΣΥ + ΠΦΥ');
	});
	it('the matrix names the 28 days and the latest scan in both layouts', () => {
		const props = { data, sectors: [...SECTORS], metric: 'count' as const, onMetric: noop, onSelect: noop };
		const desktop = render(CoverageMatrix, { props }).body;
		const phone = render(CoverageMatrix, { props: { ...props, compact: true, prefectureId: 20 } }).body;
		for (const html of [desktop, phone]) {
			expect(html).toContain(WINDOW_TEXT);
			expect(html).toContain('τελευταία σάρωση');
		}
		// Each cell's readout says the period of its count and of its date.
		const label = desktop.match(/aria-label="([^"]*σημεί[^"]*)"/)?.[1] ?? '';
		expect(label).toContain(WINDOW_TEXT);
		const dated = desktop.match(/aria-label="([^"]*πρώτο ραντεβού[^"]*)"/)?.[1] ?? '';
		expect(dated).toContain('τελευταία σάρωση');
	});
});
