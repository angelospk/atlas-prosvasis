export const SECTION_IDS = {
	map: 'atlas-map',
	list: 'atlas-list',
	waits: 'atlas-waits',
	details: 'atlas-details',
	method: 'atlas-method'
} as const;

export type Section = keyof typeof SECTION_IDS;

export const SECTION_ORDER: readonly Section[] = ['map', 'list', 'waits', 'details', 'method'];

export interface SectionStart {
	section: Section;
	top: number;
}

/**
 * Pick the last section start above the sticky reading band. Before the first start,
 * the first section remains active; at the document bottom the final section wins.
 * This is intentionally DOM-free so the scroll-spy policy can be tested on the server.
 */
export function calculateActiveSection(
	starts: readonly SectionStart[],
	bandTop: number,
	atBottom = false
): Section {
	if (atBottom) return SECTION_ORDER[SECTION_ORDER.length - 1];
	const ordered = SECTION_ORDER
		.map((section) => starts.find((start) => start.section === section))
		.filter((start): start is SectionStart => start != null)
		.sort((a, b) => a.top - b.top);
	return ordered.filter((start) => start.top <= bandTop).at(-1)?.section ?? ordered[0]?.section ?? 'map';
}

export const activeSectionFromStarts = calculateActiveSection;

/** The row the coverage list opens. When the selection auto-opened the row that the answer panel
 *  already shows (`auto`), the list leaves it closed; a click on it (auto = false) still opens it. */
export function listOpenKey(selectedKey: string | null, answerKey: string | null, auto: boolean): string | null {
	return auto && answerKey != null && selectedKey === answerKey ? null : selectedKey;
}

/** A click on a list row: open it, or close it when it is the row now open. */
export function toggledKey(openKey: string | null, key: string | null): string | null {
	return key != null && openKey !== key ? key : null;
}
