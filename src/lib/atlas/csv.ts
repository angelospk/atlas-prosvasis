export type CsvValue = string | number | null | undefined;

/** RFC 4180 CSV with a UTF-8 BOM so Excel opens Greek correctly. */
export function toCsv(rows: readonly (readonly CsvValue[])[]): string {
	const cell = (v: CsvValue) => {
		if (v == null) return '';
		const s = typeof v === 'number' ? String(v) : v;
		return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
	};
	return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
