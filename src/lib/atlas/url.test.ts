import { describe, expect, it } from 'vitest';
import fixture from './fixture.json';
import { SECTORS, type AtlasData, type Selection } from './types';
import { readAtlasUrl, writeAtlasUrl } from './url';

const data = fixture as unknown as AtlasData;

describe('atlas URL contract', () => {
	it('round-trips numeric selection and sector order', () => {
		const selection: Selection = { mode: 'place', prefectureId: 29, specialtyId: 44, sectors: ['pfy', 'esy'] };
			const url = writeAtlasUrl(new URL('https://atlas.test/?utm_source=test'), selection, 'mean', '2026-09-19');
			expect(url.search).toBe('?utm_source=test&prefecture=29&specialty=44&sectors=esy%2Cpfy&metric=mean&scan=2026-09-19');
			expect(readAtlasUrl(url, data)).toEqual({ selection: { ...selection, mode: 'place', sectors: ['esy', 'pfy'] }, metric: 'mean', scan: '2026-09-19' });
	});

	it('accepts Greek names and rejects unknown values', () => {
		const url = new URL('https://atlas.test/?prefecture=Άρτα&specialty=ΚΑΡΔΙΟΛΟΓΟΣ&sectors=bad');
		const result = readAtlasUrl(url, data);
		expect(result.selection.prefectureId).toBe(data.prefectures.find((p) => p.name === 'Άρτα')?.id);
		expect(result.selection.specialtyId).toBe(data.specialties.find((s) => s.name === 'Καρδιολόγος')?.id);
		expect(result.selection.sectors).toEqual([...SECTORS]);
		expect(result.metric).toBe('coverage');
	});
});
