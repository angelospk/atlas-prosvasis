<script lang="ts">
	import DataLinks from './components/DataLinks.svelte';
	import { filterFor } from '$lib/atlas/datasets';
	import { onMount, tick } from 'svelte';
	import { pushState, replaceState } from '$app/navigation';
	import { readAtlasUrl, readWaitSort, writeAtlasUrl, writeWaitSort, type MapMetric, type WaitSort } from '$lib/atlas/url';
	import { snapshotForScan } from '$lib/atlas/snapshot';
	import AtlasNav from './components/AtlasNav.svelte';
	import AtlasFooter from './components/AtlasFooter.svelte';
	import ShareWidget from './components/ShareWidget.svelte';
	import HeroConstellation from './components/HeroConstellation.svelte';
	import KeyFindings from './components/KeyFindings.svelte';
	import AnswerPanel from './components/AnswerPanel.svelte';
	import Observatory from './components/Observatory.svelte';
	import type { Insight } from './components/insights';
	import './components/atlas.css';
	import type { AtlasData, AtlasReport, HistoryProviders, Metric, PrefectureBoundaries, Provider, Selection } from '$lib/atlas/types';
	import { SECTORS } from '$lib/atlas/types';
	import { calculateActiveSection, listOpenKey, SECTION_IDS, SECTION_ORDER, toggledKey, type Section } from './components/navigation';
	import { failureReasonText } from './components/history';
	import { comparableSpecialties, fmtDateLong, fmtDay, parseKey } from './components/format';
	import MetricSummary from './components/MetricSummary.svelte';
	import CoverageList from './components/CoverageList.svelte';
	import AccessMap from './components/AccessMap.svelte';
	import CoverageMatrix from './components/CoverageMatrix.svelte';
	import PrefectureChoropleth from './components/PrefectureChoropleth.svelte';
	import SpecialtyCoverageBars from './components/SpecialtyCoverageBars.svelte';
	import CoverageRanking from './components/CoverageRanking.svelte';
	import ScanChangeChart from './components/ScanChangeChart.svelte';
	import SelectionChanges from './components/SelectionChanges.svelte';
	import PrefectureComparison from './components/PrefectureComparison.svelte';
	import MethodologyBlock from './components/MethodologyBlock.svelte';
	import WaitDistribution from './components/WaitDistribution.svelte';

	let { data: page }: { data: { atlas: AtlasReport | null; boundaries: PrefectureBoundaries } } = $props();
	const data = $derived(page.atlas);

	const DEFAULT: Selection = { mode: 'place', prefectureId: null, specialtyId: null, sectors: [...SECTORS] };
	let selection = $state<Selection>({ ...DEFAULT, sectors: [...SECTORS] });
	let pendingSelection = $state<Selection | null>(null);
	let updating = $state(false);
	let sort = $state<Metric>('count');
	let matrixMetric = $state<Metric>('count');
	let selectedKey = $state<string | null>(null);
	/** true while selectedKey was set by a selection, not by a click on a list row. */
	let autoKey = $state(false);
	let mapMetric = $state<MapMetric>('coverage');
	let waitSort = $state<WaitSort>({ order: 'mean', dir: 'desc' });
	let syncingUrl = false;
	let scrollLockUntil = 0;
	let coverageExpanded = $state(false);
	let matrixPrefectureId = $state<number | null>(null);
	let compact = $state(true);
	let pointMapOpen = $state(false);
	/** A site picked in the list, shown on the point map; `n` lets the same site be picked again. */
	let focusSite = $state<{ id: string; n: number } | null>(null);
	let toolsOpen = $state(false);
	let methodOpen = $state(false);
	let activeSection = $state<Section>('map');
	let barHeight = $state(0);
	let pointHeading = $state<HTMLElement | null>(null);
	/** A frozen scan link (?scan=YYYY-MM-DD): the answer and the 28-day strip keep showing that day. */
	let frozenScan = $state<string | null>(null);
	let frozenData = $state<AtlasData | null>(null);
	let frozenLoading = $state(false);
	/** Explains an invalid, expired, or unavailable ?scan= link while latest data stays visible. */
	let scanNotice = $state<string | null>(null);
	let frozenToken = 0;
	let historyCache: HistoryProviders | null = null;
	let requestToken = 0;
	let mounted = false;
	let alive = true;
	const pendingFrames = new Set<number>();
	let sectionObserver: IntersectionObserver | null = null;

	const withMode = (s: Selection): Selection => ({
		...s,
		sectors: [...s.sectors],
		mode: s.specialtyId != null && s.prefectureId == null ? 'specialty' : 'place'
	});
	const focusKey = (s: Selection) => s.prefectureId != null && s.specialtyId != null ? `${s.prefectureId}:${s.specialtyId}` : null;
	// A prefecture and a specialty: the answer panel says it all. The summary beside the map and the
	// list's row would say the same again, so they give way: the list shows the prefecture and does not
	// open that row by itself. A click on the row still opens it (ΕΟΠΥΥ and private sites are only there).
	const answerKey = $derived(focusKey(selection));
	const listSelection = $derived<Selection>(answerKey ? { ...selection, sectors: [...selection.sectors], specialtyId: null } : selection);
	const listKey = $derived(listOpenKey(selectedKey, answerKey, autoKey));
	const firstMatrixPrefectureId = $derived(data ? [...data.prefectures].sort((a, b) => a.name.localeCompare(b.name, 'el'))[0]?.id ?? null : null);
	// The phone matrix follows the chosen prefecture until its own picker is used.
	const effectiveMatrixPrefectureId = $derived(matrixPrefectureId ?? selection.prefectureId ?? firstMatrixPrefectureId);
	const panelData = $derived<AtlasData | null>(frozenScan ? frozenData : data);
	// A scheduled scan after the latest complete one that failed upstream is stated on the page,
	// never silently rendered as a day with no measurement.
	const lastCompleteId = $derived(data ? (data.scans?.length ? data.scans[data.scans.length - 1].id : data.scan.at.slice(0, 10)) : null);
	const missedSince = $derived(data?.historyDays?.failed?.filter((f) => lastCompleteId != null && f.id > lastCompleteId) ?? []);

	function unavailableScanMessage(scanId: string): string {
		const latest = data ? fmtDateLong(data.scan.at) : '';
		const failed = data?.historyDays?.failed?.find((f) => f.id === scanId);
		if (failed) return `Η σάρωση της ${fmtDateLong(scanId)} απέτυχε (${failureReasonText(failed.reason)}). Βλέπεις την τελευταία πλήρη σάρωση (${latest}).`;
		if (!/^\d{4}-\d{2}-\d{2}$/.test(scanId) || fmtDateLong(scanId) === scanId) return `Ο σύνδεσμος ζητά άκυρη ημερομηνία σάρωσης. Βλέπεις την τελευταία πλήρη σάρωση (${latest}).`;
		return `Η σάρωση της ${fmtDateLong(scanId)} δεν υπάρχει πλέον στο ιστορικό των ${data?.historyDays?.windowDays ?? 28} ημερών. Βλέπεις την τελευταία πλήρη σάρωση (${latest}).`;
	}

	async function loadFrozen(scanId: string) {
		if (!data) return;
		const token = ++frozenToken;
		frozenLoading = true;
		try {
			const latestId = data.scans?.length ? data.scans[data.scans.length - 1].id : data.scan.at.slice(0, 10);
			let snapshot: AtlasData | null = null;
			if (scanId === latestId) snapshot = data;
			else {
				if (historyCache === null) {
					const response = await fetch('/history.json');
					historyCache = response.ok ? ((await response.json()) as HistoryProviders) : null;
				}
				snapshot = historyCache ? snapshotForScan(data as AtlasReport, historyCache, scanId) : null;
			}
			if (!alive || token !== frozenToken || frozenScan !== scanId) return;
			if (!snapshot) {
				// Never leave a frozen banner without the frozen data it promises.
				frozenScan = null;
				frozenData = null;
				scanNotice = `Το ιστορικό της σάρωσης ${fmtDateLong(scanId)} δεν φορτώθηκε. Βλέπεις την τελευταία πλήρη σάρωση (${fmtDateLong(data.scan.at)}).`;
				syncUrl();
				return;
			}
			frozenData = snapshot;
		} catch {
			if (token === frozenToken) {
				frozenScan = null;
				frozenData = null;
				scanNotice = `Το ιστορικό της σάρωσης ${fmtDateLong(scanId)} δεν φορτώθηκε. Βλέπεις την τελευταία πλήρη σάρωση (${fmtDateLong(data.scan.at)}).`;
				syncUrl();
			}
		} finally {
			if (token === frozenToken) frozenLoading = false;
		}
	}
	function clearFrozen() {
		if (!frozenScan) return;
		frozenScan = null;
		frozenData = null;
		frozenLoading = false;
		++frozenToken;
		syncUrl(true);
	}
	function freezeCurrentScan() {
		if (!data) return;
		const latestId = data.scans?.length ? data.scans[data.scans.length - 1].id : data.scan.at.slice(0, 10);
		frozenScan = latestId;
		frozenData = data;
		++frozenToken;
		frozenLoading = false;
		syncUrl(true);
	}

	function nextFrame(): Promise<void> {
		if (typeof requestAnimationFrame === 'undefined') return Promise.resolve();
		return new Promise((resolve) => {
			const id = requestAnimationFrame(() => {
				pendingFrames.delete(id);
				resolve();
			});
			pendingFrames.add(id);
		});
	}

	type SelectionRequest = {
		focusKey?: string | null;
		mapKey?: string | null;
		openPointMap?: boolean;
		/** Switch the prefecture map to this metric and scroll to it. */
		mapMetric?: MapMetric;
		/** Scroll to this section once the selection has applied. */
		section?: Section;
		/** Open this list of the summary beside the map, once the selection has applied. */
		openSummary?: 'sites';
		/** Bring the answer panel into view (a prefecture and a specialty were chosen). */
		answer?: boolean;
	};

	function requestSelection(next: Selection, request: SelectionRequest = {}) {
		const token = ++requestToken;
		const candidate = withMode(next);
		pendingSelection = candidate;
		updating = true;
		void (async () => {
			await tick();
			await nextFrame();
			await nextFrame();
			if (!alive || token !== requestToken) return;
			selection = candidate;
			pendingSelection = null;
			focusSite = null;
			if (request.mapMetric) mapMetric = request.mapMetric;
			const pushed = syncUrl(true);
			coverageExpanded = false;
			if (request.openPointMap) pointMapOpen = true;
			const requestedKey = request.focusKey ?? null;
			// With a prefecture and a specialty the list is that one row: it opens.
			selectedKey = (request.mapKey !== undefined ? request.mapKey : requestedKey) ?? focusKey(candidate);
			autoKey = true;
			const toAnswer = request.answer || (requestedKey != null && requestedKey === focusKey(candidate));
			if (requestedKey && !toAnswer && compact) coverageExpanded = true;
			await tick();
			if (!alive || token !== requestToken) return;
			updating = false;
			if (request.openSummary) summaryOpen = request.openSummary;
			await tick();
			if (!alive || token !== requestToken) return;
			if (request.openPointMap) focusPointMap();
			else if (request.mapMetric) navigate('map', !pushed);
			else if (request.section) navigate(request.section, !pushed);
			else if (toAnswer) showAnswer();
			else if (requestedKey) showRow(requestedKey);
		})();
	}

	function showRow(key: string) {
		if (typeof document === 'undefined') return;
		const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(key) : key.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
		const element = document.querySelector<HTMLElement>(`.coverage-list .row[data-key="${escaped}"]`);
		if (!element) return;
		element.scrollIntoView({ behavior: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
		element.focus({ preventScroll: true });
	}

	function showAnswer() {
		const element = typeof document === 'undefined' ? null : document.getElementById('atlas-answer');
		if (!element) return;
		scrollLockUntil = Date.now() + 1200;
		element.scrollIntoView({ behavior: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
		if (!element.hasAttribute('tabindex')) element.setAttribute('tabindex', '-1');
		element.focus({ preventScroll: true });
	}

	function focusPointMap() {
		if (!pointHeading) return;
		scrollLockUntil = Date.now() + 1200; syncUrl(false, 'atlas-point-map');
		pointHeading.scrollIntoView({ behavior: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
		pointHeading.focus({ preventScroll: true });
	}

	// A key finding: its selection on the prefecture map, in its own colouring.
	function insightOnMap(i: Insight) {
		requestSelection({ ...selection, ...i.selection, sectors: [...(i.selection.sectors ?? selection.sectors)] }, { focusKey: null, mapKey: i.evidenceKey, mapMetric: i.metric });
	}
	// Its detail: the sites on the point map, the list, or the sector counts beside the map.
	let summaryOpen = $state<'sites' | null>(null);
	function insightDetail(i: Insight) {
		const next = { ...selection, ...i.selection, sectors: [...(i.selection.sectors ?? selection.sectors)] };
		if (i.detail === 'points' && i.evidenceKey) requestSelection(next, { focusKey: i.evidenceKey, mapKey: i.evidenceKey, openPointMap: true });
		else if (i.detail === 'sites') requestSelection(next, { focusKey: null, mapKey: null, mapMetric: 'coverage', openSummary: 'sites' });
		else requestSelection(next, { focusKey: null, mapKey: null, section: 'list' });
	}
	function pickPrefecture(prefectureId: number | null) { requestSelection({ ...selection, prefectureId }); }
	// A site in the list: ring it on the point map. On a phone the map sits below the list.
	function showSite(p: Provider) {
		focusSite = { id: p.id, n: (focusSite?.n ?? 0) + 1 };
		if (!compact) return;
		pointMapOpen = true;
		void tick().then(focusPointMap);
	}
	function pickSpecialty(specialtyId: number | null) { requestSelection({ ...selection, specialtyId }); }
	// On the map a second tap on the chosen prefecture goes back to all of Greece.
	function togglePrefecture(prefectureId: number) { requestSelection({ ...selection, prefectureId: selection.prefectureId === prefectureId ? null : prefectureId }); }
	// The point map beside the list (desktop) selects the row. On a phone the list is far above:
	// a tap only names the site (its tooltip) and the view stays on the map.
	function pickOnPointMap(key: string) { if (!compact) openCell(key); }
	function openCell(key: string) {
		const parsed = parseKey(key);
		if (!parsed) return;
		requestSelection({ ...selection, prefectureId: parsed.prefectureId, specialtyId: parsed.specialtyId }, { focusKey: parsed.prefectureId == null ? null : key, mapKey: key });
	}
	// From the waits: the prefecture map, coloured by mean wait. Waits are per specialty, so
	// without one (no key) the map shows coverage instead.
	function showWaitOnMap(key: string | null) {
		const parsed = key ? parseKey(key) : null;
		const next = parsed ? { ...selection, prefectureId: parsed.prefectureId, specialtyId: parsed.specialtyId } : selection;
		requestSelection(next, { focusKey: null, mapKey: key, mapMetric: parsed ? 'mean' : 'coverage' });
	}
	// The nav pickers: both chosen → the answer panel comes into view. Otherwise, from the top of
	// the page the view moves to the map, so the pick visibly changes something.
	function pickFromNav(next: Selection) {
		const key = focusKey(withMode(next));
		const mapTop = document.getElementById('atlas-map')?.getBoundingClientRect().top ?? 0;
		if (key) requestSelection(next, { mapKey: key, answer: true });
		else requestSelection(next, { mapKey: key, section: mapTop > window.innerHeight * 0.6 ? 'map' : undefined });
	}
	// «Σημεία παροχής»: the sites of the current selection on the point map.
	function showSites() { requestSelection(selection, { focusKey: null, mapKey: selectedKey, openPointMap: true }); }
	function reset() { requestSelection({ ...DEFAULT, sectors: [...SECTORS] }, { focusKey: null, mapKey: null }); }
	function toggleCoverage(key: string | null) { selectedKey = toggledKey(listKey, key); autoKey = false; }
	function changeSort(next: Metric) { sort = next; coverageExpanded = false; selectedKey = null; }
	/** Returns whether a new history entry was pushed. */
	function syncUrl(push = false, hash?: string): boolean {
  if (!mounted || syncingUrl) return false;
  const url = writeWaitSort(writeAtlasUrl(new URL(window.location.href), selection, mapMetric, frozenScan), waitSort);
  if (hash) url.hash = hash;
  if (url.href === window.location.href) return false;
  (push ? pushState : replaceState)(url, {});
  return push;
 }
 function setMetric(metric: MapMetric) { mapMetric = metric; syncUrl(true); }
 // push = false when the selection change already made its own history entry.
 function navigate(section: Section, push = true) {
  if (section === 'details') toolsOpen = true;
  if (section === 'method') methodOpen = true;
  activeSection = section;
  scrollLockUntil = Date.now() + 1200;
  syncUrl(push, SECTION_IDS[section]);
  void tick().then(() => {
   const target = document.getElementById(SECTION_IDS[section]);
   if (!target) return;
   target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
   // Keyboard focus follows the view, so the next Tab starts in the section.
   if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
   target.focus({ preventScroll: true });
  });
 }
 async function restoreUrl() {
  if (!data) return;
  syncingUrl = true;
  ++requestToken;
  pendingSelection = null; updating = false;
  const currentUrl = new URL(window.location.href);
  const askedScan = currentUrl.searchParams.has('scan') ? (currentUrl.searchParams.get('scan')?.trim() ?? '') : null;
  const state = readAtlasUrl(currentUrl, data);
  const scanChanged = state.scan !== frozenScan;
  scanNotice = askedScan !== null && !state.scan ? unavailableScanMessage(askedScan) : null;
  frozenScan = state.scan;
  if (!frozenScan) { frozenData = null; frozenLoading = false; ++frozenToken; }
  else if (scanChanged || !frozenData) void loadFrozen(frozenScan);
  selection = state.selection; mapMetric = state.metric; selectedKey = focusKey(selection); autoKey = true; focusSite = null;
  waitSort = readWaitSort(new URL(window.location.href));
  coverageExpanded = false;
  const hash = window.location.hash.slice(1);
  if (hash === 'atlas-details') toolsOpen = true;
  if (hash === 'atlas-method') methodOpen = true;
  if (hash === 'atlas-point-map') pointMapOpen = true;
  const section = SECTION_ORDER.find((s) => SECTION_IDS[s] === hash);
  if (section) activeSection = section;
  scrollLockUntil = Date.now() + 1200;
  await tick(); await nextFrame();
  if (!alive) return;
  if (hash) document.getElementById(hash)?.scrollIntoView({ behavior: 'instant' });
  syncingUrl = false;
  // A shared link keeps only what was applied: unknown ids and bad values leave the address bar.
  syncUrl();
 }
	function togglePointMap() {
		pointMapOpen = !pointMapOpen;
		if (!pointMapOpen) return;
		void tick().then(focusPointMap);
	}

	function updateActiveSection() {
		if (typeof window === 'undefined' || typeof document === 'undefined' || syncingUrl || Date.now() < scrollLockUntil) return;
		const starts = SECTION_ORDER.map((section) => {
			const element = document.getElementById(SECTION_IDS[section]);
			return element ? { section, top: element.getBoundingClientRect().top } : null;
		}).filter((start): start is { section: Section; top: number } => start != null);
		const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
		const next = calculateActiveSection(starts, barHeight + 12, atBottom);
		if (activeSection !== next) { activeSection = next; syncUrl(false, SECTION_IDS[next]); }
	}
	function rebuildSectionObserver() {
		sectionObserver?.disconnect();
		sectionObserver = null;
		if (!mounted || typeof IntersectionObserver === 'undefined' || typeof document === 'undefined') return;
		const bottomBand = Math.max(80, window.innerHeight - barHeight - 140);
		sectionObserver = new IntersectionObserver(() => updateActiveSection(), {
			root: null,
			rootMargin: `-${barHeight + 12}px 0px -${bottomBand}px 0px`,
			threshold: [0, 1]
		});
		for (const section of SECTION_ORDER) {
			const element = document.getElementById(SECTION_IDS[section]);
			if (element) sectionObserver.observe(element);
		}
		updateActiveSection();
	}
	function publishBarHeight(height: number) {
		if (barHeight === height) return;
		barHeight = height;
		if (mounted) rebuildSectionObserver();
	}

	onMount(() => {
		mounted = true;
		alive = true;
		void restoreUrl();
		window.addEventListener('popstate', restoreUrl);
		window.addEventListener('hashchange', restoreUrl);
		const media = window.matchMedia('(max-width: 899px)');
		const syncCompact = () => (compact = media.matches);
		syncCompact();
		media.addEventListener?.('change', syncCompact);
		const onScroll = () => updateActiveSection();
		const onResize = () => { syncCompact(); rebuildSectionObserver(); updateActiveSection(); };
		window.addEventListener('scroll', onScroll, { passive: true });
		window.addEventListener('resize', onResize);
		rebuildSectionObserver();
		updateActiveSection();
		return () => {
			alive = false;
			window.removeEventListener('popstate', restoreUrl);
			window.removeEventListener('hashchange', restoreUrl);
			media.removeEventListener?.('change', syncCompact);
			window.removeEventListener('scroll', onScroll);
			window.removeEventListener('resize', onResize);
			sectionObserver?.disconnect();
			sectionObserver = null;
			for (const id of pendingFrames) cancelAnimationFrame(id);
			pendingFrames.clear();
		};
	});
</script>

<svelte:head>
	<title>Άτλας πρόσβασης · Δημόσια ιατρική φροντίδα, νομό προς νομό</title>
	<meta name="description" content="Ανοιχτά δεδομένα από το e-ραντεβού: ποιες ειδικότητες καλύπτει η δημόσια ασφάλιση σε κάθε νομό, πόσο απέχουν και πόσο περιμένεις για ραντεβού." />
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=Source+Serif+4:wght@600;700&display=swap" />
</svelte:head>

{#if !data}
	<div class="atlas page"><header class="top"><h1>Άτλας πρόσβασης</h1><p class="lede">Δεν υπάρχει ακόμη σάρωση. Τρέξε <code>scripts/ministry-scan/weekly.sh</code>.</p></header></div>
{:else}
	<div class="atlas site">
  <a class="skip-link" href="#atlas-map">Μετάβαση στον χάρτη</a>
  <AtlasNav {data} selection={pendingSelection ?? selection} onChange={pickFromNav} onReset={reset} {updating} {activeSection} onNavigate={navigate} onHeightChange={publishBarHeight} />
  <main class="page">
  <header class="top"><div class="intro"><h1>Δημόσια ιατρική φροντίδα, <span>νομό προς νομό.</span></h1><p class="lede">Ανοιχτά δεδομένα από το e-ραντεβού του Υπουργείου Υγείας: πού βρίσκεις την ειδικότητα που σου καλύπτει η δημόσια ασφάλιση, πόσο απέχει και πόσες ημέρες μέχρι το πρώτο ραντεβού.</p><p class="edition"><strong>{data.prefectures.length} νομοί</strong><span aria-hidden="true">·</span><strong>{comparableSpecialties(data).length} ειδικότητες</strong><span class="scan"><span aria-hidden="true">·</span>σάρωση {fmtDateLong(data.scan.at)}</span></p>{#if missedSince.length}<p class="missed">Αποτυχία σάρωσης: {#each missedSince as f, i (f.id)}{i ? ', ' : ''}{fmtDay(f.id)} ({failureReasonText(f.reason)}){/each}. {missedSince.length === 1 ? 'Η ημέρα δεν μετράει' : 'Οι ημέρες δεν μετράνε'} ως μέτρηση.</p>{/if}</div><div class="art"><HeroConstellation {data} boundaries={page.boundaries} /></div></header>

		<div class="results" aria-busy={updating}>
			{#if scanNotice}<div class="frozen scan-unavailable" role="status"><p>{scanNotice}</p></div>{/if}
			{#if frozenScan}
				<div class="frozen" role="status">
					<p><strong>Παγωμένη προβολή σάρωσης {fmtDateLong(frozenScan)}.</strong> Η απάντηση και το ιστορικό 28 ημερών αφορούν εκείνη τη σάρωση· οι υπόλοιπες ενότητες δείχνουν την τελευταία σάρωση ({fmtDateLong(data.scan.at)}).</p>
					<button type="button" onclick={clearFrozen}>Επιστροφή στην τελευταία σάρωση</button>
				</div>
			{/if}
			{#if answerKey}
				{#if panelData}<AnswerPanel data={panelData} {selection} onPickSpecialty={pickSpecialty} onPickPrefecture={pickPrefecture} historyEnd={frozenScan} frozen={frozenScan != null} onFreeze={freezeCurrentScan} />{/if}
				{#if frozenScan && !panelData && frozenLoading}<p class="frozen-loading" role="status">Φόρτωση παγωμένης σάρωσης…</p>{/if}
			{/if}
			<Observatory {data} onMap={insightOnMap} onDetail={insightDetail} />
			<KeyFindings {data} onMap={insightOnMap} onDetail={insightDetail} />

			<section id="atlas-map" class="mapblock" aria-label="Χάρτης κάλυψης">
				<div class="choro"><PrefectureChoropleth {data} boundaries={page.boundaries} selection={selection} onSelect={togglePrefecture} metric={mapMetric} onMetric={setMetric} /><ShareWidget widget="coverage" {selection} metric={mapMetric} /></div>
				<div class="side">{#if !answerKey}<MetricSummary {data} {selection} bind:request={summaryOpen} onPickSpecialty={pickSpecialty} onPickPrefecture={pickPrefecture} onShowSites={showSites} onShowList={() => navigate('list')} /><ShareWidget widget="summary" {selection} />{/if}<PrefectureComparison {data} {selection} /><SelectionChanges report={data} {selection} /></div>
			</section>

			<div class="explorer">
				<div class="pane list">
					<CoverageList data={data} selection={listSelection} {sort} onSort={changeSort} selectedKey={listKey} onSelect={toggleCoverage} {compact} expanded={coverageExpanded} onExpandedChange={(next) => (coverageExpanded = next)} onSite={showSite} /><ShareWidget widget="list" selection={listSelection} />
				</div>
				<div class="pane map">
					<div class="point-map-controls">
						{#if compact}<button type="button" aria-expanded={pointMapOpen} aria-controls="atlas-point-map" onclick={togglePointMap}>{pointMapOpen ? 'Απόκρυψη χάρτη σημείων' : 'Εμφάνιση χάρτη σημείων'}</button>{/if}
					</div>
					{#if !compact || pointMapOpen}
						<section id="atlas-point-map" class="point-map-panel" aria-labelledby="atlas-point-map-heading">
							<div class="h2row"><h2 id="atlas-point-map-heading" tabindex="-1" bind:this={pointHeading}>Χάρτης σημείων</h2><DataLinks dataset="sites" {data} filter={filterFor(selection)} /></div>
							<AccessMap data={data} selection={selection} {selectedKey} onSelect={pickOnPointMap} {focusSite} /><ShareWidget widget="points" {selection} />
						</section>
					{/if}
				</div>
			</div>

			<div class="wait-section"><WaitDistribution data={data} {selection} onShowOnMap={showWaitOnMap} specialtyPicker={false} bind:order={waitSort.order} bind:dir={waitSort.dir} onSortChange={() => syncUrl()} /><ShareWidget widget="waits" {selection} {waitSort} /></div>

			<details id="atlas-details" class="more" bind:open={toolsOpen} ontoggle={() => { toolsOpen = (document.getElementById('atlas-details') as HTMLDetailsElement | null)?.open ?? toolsOpen; void tick().then(() => { rebuildSectionObserver(); updateActiveSection(); }); }}>
				<summary>Αναλυτικά</summary>
				<CoverageMatrix data={data} sectors={selection.sectors} metric={matrixMetric} onMetric={(metric) => (matrixMetric = metric)} onSelect={openCell} {compact} prefectureId={effectiveMatrixPrefectureId} onPrefectureChange={(id) => (matrixPrefectureId = id)} /><ShareWidget widget="matrix" {selection} />
				<section class="pair"><div><SpecialtyCoverageBars data={data} sectors={selection.sectors} selectedSpecialtyId={selection.specialtyId} onSelect={pickSpecialty} /><ShareWidget widget="specialties" {selection} /></div><div><CoverageRanking data={data} selection={selection} onSelect={pickPrefecture} /><ShareWidget widget="ranking" {selection} /></div></section>
				<ScanChangeChart report={data} /><ShareWidget widget="changes" {selection} />
			</details>

			<MethodologyBlock report={data} bind:open={methodOpen} /><AtlasFooter />
		</div>
	</main></div>
{/if}

<style>
	.page { min-height: 100dvh; padding: clamp(1.25rem, 4vw, 2.5rem) clamp(1rem, 4vw, 2rem) 4rem; display: grid; gap: 1.6rem; max-width: 1360px; margin: 0 auto; min-width: 0; }
	.top { display:grid; grid-template-columns:minmax(0,1.6fr) minmax(0,1fr); gap:2.5rem; align-items:center; min-width:0; padding:.6rem 0 1.4rem; border-bottom:1px solid var(--line-2); }
	.intro { display:grid; gap:.9rem; min-width:0; }
	h1 { font-size: clamp(2rem, 3.6vw, 3.1rem); line-height: 1.08; margin: 0; letter-spacing: -0.01em; text-wrap: balance; }
	h1 span { display:block; color: var(--accent); }
	.edition { display:flex; flex-wrap:wrap; align-items:baseline; gap:.2rem .5rem; margin:0; font-size:.82rem; color:var(--ink-3); } .edition strong { color:var(--ink); font-weight:600; } .edition span { color:var(--line-2); } .edition .scan { color:inherit; white-space:nowrap; } .edition .scan > span { margin-right:.5rem; }
	.art { justify-self:end; width:100%; max-width:250px; }
	.lede { margin: 0; color: var(--ink-2); max-width: 56ch; text-wrap: pretty; }
	.missed { margin: -0.35rem 0 0; font-size: 0.8rem; color: var(--urgent); text-wrap: pretty; }
	.results { display: grid; gap: 3rem; min-width: 0; transition: opacity 120ms ease; }
	.frozen { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem 1rem; padding: 0.75rem 0.9rem; border: 1px solid var(--line-2); border-left: 3px solid var(--accent); border-radius: var(--r-ctl); background: var(--card); }
	.frozen p { margin: 0; font-size: 0.86rem; color: var(--ink-2); max-width: 72ch; }
	.frozen strong { color: var(--ink); }
	.frozen button { min-height: 40px; padding: 0 0.7rem; border: 1px solid var(--line-2); border-radius: var(--r-ctl); background: var(--paper); color: var(--accent-d); font: inherit; font-size: 0.82rem; font-weight: 600; cursor: pointer; }
	.frozen-loading { margin: 0; font-size: 0.86rem; color: var(--ink-2); }
	.scan-unavailable { border-left-color: var(--urgent); }
	.results[aria-busy='true'] { opacity: 0.72; }
	.mapblock, .pair, .explorer { display: grid; gap: 1.5rem; align-items: start; min-width: 0; }
	.point-map-panel { display: grid; gap: 0.65rem; min-width: 0; scroll-margin-top: calc(var(--atlas-bar-height, 0px) + 12px); }
	.point-map-panel h2 { font-size: clamp(1.35rem, 3vw, 1.8rem); scroll-margin-top: calc(var(--atlas-bar-height, 0px) + 12px); }
	.point-map-controls { min-width: 0; }
	.point-map-controls button { min-height: 44px; border: 1px solid var(--line-2); border-radius: var(--r-ctl); background: var(--card); color: var(--ink-2); padding: 0 0.8rem; font: inherit; font-size: 0.84rem; font-weight: 600; cursor: pointer; }
	.more { border-top: 1px solid var(--line); padding-top: 1rem; display: grid; gap: 2rem; min-width: 0; scroll-margin-top: calc(var(--atlas-bar-height, 0px) + 12px); }
	.more:not([open]) { gap: 0; }
	.more summary { cursor: pointer; font-weight: 600; font-size: 1.05rem; }
	@media (min-width: 900px) {
		.mapblock { grid-template-columns: minmax(0, 1.4fr) minmax(280px, 0.6fr); }
		.pair { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 2.5rem; }
		.explorer { grid-template-columns: minmax(0, 1.5fr) minmax(320px, 0.7fr); }
		/* The point map stays beside the long list while it scrolls. */
		.mapblock .side, .pane.map { position: sticky; top: calc(var(--atlas-bar-height, 0px) + 12px); }
	}
	@media (max-width: 899px) {
		.results { gap: 2rem; }
 /* Phone: the drawing sits small beside the title; the text runs full width below. */
 .top { grid-template-columns:minmax(0,1fr) 88px; grid-template-areas:'title art' 'lede lede' 'edition edition'; padding:.3rem 0 1rem; gap:.8rem; align-items:start; }
 .intro { display:contents; } h1 { grid-area:title; } .lede { grid-area:lede; } .edition { grid-area:edition; } .edition .scan { flex-basis:100%; } .edition .scan > span { display:none; } .art { grid-area:art; max-width:88px; }
		.point-map-panel h2 { margin-top: 0.2rem; }
	}
</style>
