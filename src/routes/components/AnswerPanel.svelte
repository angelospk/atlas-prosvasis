<script lang="ts">
	// «I am here, I need this doctor»: for a prefecture × specialty, one sentence from the latest
	// scan, then each local public unit in plain words, then the nearest public units in Greece
	// with a date. Everything here is the latest scan; the 28-day counts live in the map and list.
	import type { AtlasData, Selection } from '$lib/atlas/types';
	import { answerFor, type LocalUnit } from './answer';
	import { buildIndex, daysFromScan, fmtDateLong, fmtDay, fmtDayShort, fmtKm, fmtOffset, offeredIds, plural, prefLabel, providerName, sectorsLabel, titleCase } from './format';
	import HistoryStrip from './HistoryStrip.svelte';
	import { selectionHistory } from './history';

	let {
		data,
		selection,
		onPickSpecialty = null,
		onPickPrefecture = null,
		historyEnd = null,
		frozen = false,
		onFreeze = null
	}: {
		data: AtlasData;
		selection: Selection;
		/** null: all specialties of the prefecture. */
		onPickSpecialty?: ((id: number | null) => void) | null;
		/** null: the specialty in all of Greece. */
		onPickPrefecture?: ((id: number | null) => void) | null;
		/** End of the 28-day strip; null = the history's asOf day. */
		historyEnd?: string | null;
		/** Showing a frozen scan link rather than the latest scan. */
		frozen?: boolean;
		/** Make this scan a permanent link (adds ?scan= to the address). */
		onFreeze?: (() => void) | null;
	} = $props();
	const uid = $props.id();

	const idx = $derived(buildIndex(data));
	const pref = $derived(selection.prefectureId == null ? null : (idx.prefById.get(selection.prefectureId) ?? null));
	const spec = $derived(selection.specialtyId == null ? null : (idx.specById.get(selection.specialtyId) ?? null));
	const answer = $derived(pref && spec ? answerFor(data, pref.id, spec.id, selection.sectors) : null);
	const history = $derived(pref && spec ? selectionHistory(data, pref.id, spec.id, selection.sectors, historyEnd) : null);
	const scanDate = $derived(fmtDateLong(data.scan.at));
	const beforeScan = (date: string | null) => date != null && (daysFromScan(date, data.scan.at) ?? 0) < 0;
	const dateLabel = (date: string) => beforeScan(date) ? `${fmtDay(date)} (πριν από τη σάρωση)` : fmtDay(date);
	const SHOW = 5;
	let allUnits = $state(false);
	const units = $derived(answer ? (allUnits ? answer.local : answer.local.slice(0, SHOW)) : []);

	function status(u: LocalUnit): string {
		const declaredOnly = spec != null && !offeredIds(u.provider).includes(spec.id);
		if (u.status === 'now') return u.date ? `Ραντεβού από ${dateLabel(u.date)}` : 'Ελεύθερο ραντεβού στη σάρωση';
		if (u.status === 'recent') return `Όχι σε αυτή τη σάρωση · τελευταία φορά ${fmtDayShort(u.date)}`;
		const known = spec != null && u.provider.lastBookable != null && String(spec.id) in u.provider.lastBookable;
		return `${declaredOnly ? 'Δηλωμένο ιατρείο · ' : ''}${known ? 'ποτέ στις σαρώσεις μας' : 'χωρίς ραντεβού στη σάρωση'}`;
	}
	const town = (city: string, prefectureId: number | null) => `${titleCase(city)}${prefectureId != null && prefectureId !== pref?.id ? `, ${prefLabel(idx.prefById.get(prefectureId))}` : ''}`;
</script>

{#if pref && spec && answer}
	{@const first = answer.first}
	<section id="atlas-answer" class="answer" aria-labelledby={`${uid}-title`}>
		<header>
			<h2 id={`${uid}-title`}>{pref.name} · {titleCase(spec.name)}</h2>
			<p class="scope">Δημόσιες μονάδες ({sectorsLabel(answer.sectors)}) · σάρωση {scanDate}</p>
		</header>

		<div class="verdict" class:found={first != null} role="status">
			<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
				<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.8" />
				{#if first}<path d="M6.2 10.3l2.6 2.6 5-5.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />{:else}<path d="M6 10h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />{/if}
			</svg>
			<div>
				{#if first}
					<p class="say">Βρέθηκε δημόσιο ηλεκτρονικό ραντεβού{#if first.date}: πρώτο στις <span class="num">{dateLabel(first.date)}</span>{/if}.</p>
					<p class="sub">{providerName(first.provider)}, {titleCase(first.provider.city)}{#if first.date} · {fmtOffset(daysFromScan(first.date, data.scan.at))}{/if} · στη σάρωση της {scanDate}.</p>
				{:else}
					<p class="say">Δεν βρέθηκε δημόσιο ηλεκτρονικό ραντεβού στη σάρωση της {scanDate}.</p>
					<p class="sub">{answer.local.length ? `Ελέγχθηκαν ${plural(answer.local.length, 'δημόσια μονάδα', 'δημόσιες μονάδες')} στον ${prefLabel(pref)}.` : `Καμία δημόσια μονάδα στον ${prefLabel(pref)} δεν έχει την ειδικότητα στον κατάλογο.`}</p>
				{/if}
			</div>
		</div>

		<HistoryStrip {history} />

		<div class="cols">
			{#if answer.local.length}
				<section class="local" aria-labelledby={`${uid}-local`}>
					<h3 id={`${uid}-local`}>{answer.local.length === 1 ? 'Η δημόσια μονάδα' : `Οι ${answer.local.length} δημόσιες μονάδες`} στον νομό</h3>
					<ul>
						{#each units as u (u.provider.id)}
							<li>
								<span class="uname">{providerName(u.provider)}</span>
								<span class="utown">{titleCase(u.provider.city)}</span>
								<span class="ustate {u.status}">{status(u)}</span>
							</li>
						{/each}
					</ul>
					{#if answer.local.length > SHOW}<button type="button" class="link" aria-expanded={allUnits} onclick={() => (allUnits = !allUnits)}>{allUnits ? 'Λιγότερες' : `Και άλλες ${answer.local.length - SHOW}`}</button>{/if}
				</section>
			{/if}

			<section class="options" aria-labelledby={`${uid}-near`}>
				<h3 id={`${uid}-near`}>Κοντινότερες επιλογές</h3>
				<p class="note">Από {pref.seat.label}, σε ευθεία. Δημόσιες μονάδες με ημερομηνία στη σάρωση.</p>
				{#if answer.options.length}
					<ol>
						{#each answer.options as o (o.provider.id)}
							<li class:earliest={o.earliest}>
								<span class="oname">{providerName(o.provider)}<small>{town(o.provider.city, o.provider.prefectureId)} · {fmtKm(o.km)}{o.provider.approx ? ' · θέση κατά προσέγγιση' : ''}</small></span>
								<span class="odate num">{dateLabel(o.date)}<small>{o.earliest ? `νωρίτερο από τα ${answer.options.length}` : fmtOffset(daysFromScan(o.date, data.scan.at))}</small></span>
							</li>
						{/each}
					</ol>
				{:else}
					<p class="empty">Δεν βρέθηκε μονάδα ({sectorsLabel(answer.sectors)}) με γνωστή θέση και ημερομηνία για την ειδικότητα σε αυτή τη σάρωση.</p>
				{/if}
			</section>
		</div>

		{#if onPickPrefecture || onPickSpecialty || (onFreeze && !frozen)}
			<div class="actions">
				{#if onPickPrefecture}<button type="button" onclick={() => onPickPrefecture!(null)}>{titleCase(spec.name)} σε όλη την Ελλάδα</button>{/if}
				{#if onPickSpecialty}<button type="button" onclick={() => onPickSpecialty!(null)}>Όλες οι ειδικότητες στον {prefLabel(pref)}</button>{/if}
				{#if onFreeze && !frozen}<button type="button" onclick={() => onFreeze!()}>Μόνιμος σύνδεσμος αυτής της σάρωσης</button>{/if}
			</div>
		{/if}
	</section>
{/if}

<style>
	.answer { display: grid; gap: 1rem; padding: 1.1rem 1.2rem 1.2rem; background: var(--card); border: 1px solid var(--line); border-top: 3px solid var(--accent); border-radius: var(--r-box); min-width: 0; scroll-margin-top: calc(var(--atlas-bar-height, 0px) + 12px); }
	header { display: grid; gap: 0.25rem; }
	h2 { margin: 0; font-size: clamp(1.3rem, 2.4vw, 1.7rem); line-height: 1.15; text-wrap: balance; }
	.scope { margin: 0; font-size: 0.82rem; color: var(--ink-3); }
	.verdict { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.7rem; align-items: start; padding: 0.9rem 1rem; border-radius: 10px; background: var(--warn-soft); color: var(--warn); }
	.verdict.found { background: var(--accent-soft); color: var(--accent-d); }
	.verdict svg { margin-top: 0.15rem; flex: none; }
	.say { margin: 0; font-size: clamp(1.1rem, 1.8vw, 1.3rem); font-weight: 600; line-height: 1.3; color: var(--ink); text-wrap: pretty; }
	.sub { margin: 0.3rem 0 0; font-size: 0.86rem; color: var(--ink-2); text-wrap: pretty; }
	.cols { display: grid; gap: 1.2rem; min-width: 0; align-items: start; }
	h3 { margin: 0 0 0.5rem; font: 600 0.95rem var(--sans); color: var(--ink); }
	.note { margin: -0.3rem 0 0.5rem; font-size: 0.78rem; color: var(--ink-3); }
	ul, ol { list-style: none; margin: 0; padding: 0; display: grid; align-content: start; }
	li + li { border-top: 1px solid var(--paper-2); }
	.local li { display: grid; gap: 0.1rem; padding: 0.55rem 0; }
	.uname { font-weight: 600; font-size: 0.92rem; overflow-wrap: anywhere; }
	.utown { font-size: 0.78rem; color: var(--ink-3); }
	.ustate { font-size: 0.84rem; font-weight: 600; }
	.ustate.now { color: var(--accent-d); }
	.ustate.recent { color: var(--warn); }
	.ustate.never { color: var(--ink-3); font-weight: 500; }
	.options li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.8rem; align-items: baseline; padding: 0.55rem 0; }
	.oname { font-weight: 600; font-size: 0.9rem; overflow-wrap: anywhere; }
	small { display: block; margin-top: 0.15rem; font-size: 0.76rem; font-weight: 400; color: var(--ink-3); }
	.odate { text-align: right; font-weight: 600; font-size: 0.9rem; color: var(--ink); white-space: nowrap; }
	.earliest .odate { color: var(--accent-d); }
	.earliest .odate small { color: var(--accent-d); font-weight: 600; }
	.num { font-variant-numeric: tabular-nums; }
	.empty { margin: 0; font-size: 0.86rem; color: var(--ink-2); }
	.actions { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; border-top: 1px solid var(--line); padding-top: 0.8rem; }
	.actions button, .link { min-height: 40px; padding: 0 0.2rem; border: 0; background: none; color: var(--accent-d); font: inherit; font-size: 0.84rem; font-weight: 600; cursor: pointer; text-decoration: underline; text-decoration-color: var(--line-2); text-underline-offset: 3px; text-align: left; }
	.actions button:hover, .link:hover { text-decoration-color: var(--accent); }
	.link { justify-self: start; }
	.local { display: grid; align-content: start; }
	button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }
	@media (min-width: 900px) {
		.cols { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 2rem; }
		.cols > :only-child { grid-column: 1 / -1; max-width: 44rem; }
	}
	@media (max-width: 600px) {
		.answer { padding: 0.95rem 0.9rem 1rem; }
		.verdict { padding: 0.8rem 0.85rem; }
	}
</style>
