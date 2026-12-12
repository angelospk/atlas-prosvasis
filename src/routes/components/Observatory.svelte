<script lang="ts">
	// «Πού σπάει η υπόσχεση του ψηφιακού ραντεβού;» for the press and the Ministry: the flagship gap
	// with its residents and period, then two charts (gaps per core specialty, 28 days; median wait
	// public against ΕΟΠΥΥ / private, latest scan). Inline SVG, x in percent so the marks keep their
	// shape at any width; each chart has a title, a description and its conclusion in words.
	import type { AtlasData } from '$lib/atlas/types';
	import { fmtDateLong, fmtDayShort, fmtInt, fmtStat, OFFER_WINDOW_DAYS, parseDay, WINDOW_TEXT } from './format';
	import { forSpecialty, insights, type Insight } from './insights';
	import { coreGaps, flagshipGap, gapBars, niceAxis, waitPairs } from './observatory';

	let { data, onMap = null, onDetail = null }: { data: AtlasData; onMap?: ((i: Insight) => void) | null; onDetail?: ((i: Insight) => void) | null } = $props();
	const uid = $props.id();

	const total = $derived(data.prefectures.length);
	const flag = $derived(flagshipGap(data));
	const flagInsight = $derived(insights(data).find((i) => i.id === 'gap-worst') ?? null);
	const scanDate = $derived(fmtDateLong(data.scan.at));
	// The window the gaps count: the 28 days that end with the latest scan.
	const windowStart = $derived.by(() => {
		const d = parseDay(data.scan.at);
		return d ? fmtDayShort(new Date(d.getTime() - (OFFER_WINDOW_DAYS - 1) * 86_400_000).toISOString()) : '';
	});

	// ---- gaps ----
	const bars = $derived(gapBars(data));
	const gapAxis = $derived(niceAxis(Math.max(1, ...bars.map((b) => b.missing.length))));
	const covered = $derived(coreGaps(data).filter((g) => g.missing.length === 0).length);
	const ROW = 40;
	const TOP = 22;
	const gx = (v: number) => (v / gapAxis.max) * 88;
	const gapH = $derived(TOP + bars.length * ROW + 4);
	const gapDesc = $derived(bars.map((b) => `${b.specialty.name}: ${b.missing.length} νομοί (${b.missing.length - b.declared} χωρίς δημόσιο ιατρείο, ${b.declared} με δηλωμένο)`).join('. '));

	// ---- waits ----
	const pairs = $derived(waitPairs(data));
	const waitAxis = $derived(niceAxis(Math.max(1, ...pairs.flatMap((p) => [p.pub.median, p.other.median]))));
	const WROW = 66;
	const wx = (v: number) => 3 + (v / waitAxis.max) * 94;
	const waitH = $derived(TOP + pairs.length * WROW);
	const days = (v: number) => `${fmtStat(v)} ${v === 1 ? 'ημέρα' : 'ημέρες'}`;
	const waitDesc = $derived(pairs.map((p) => `${p.specialty.name}: δημόσιο ${days(p.pub.median)} (${p.pub.n} σημεία), ΕΟΠΥΥ και ιδιώτες ${days(p.other.median)} (${p.other.n} σημεία)`).join('. '));
	const widest = $derived([...pairs].sort((a, b) => b.pub.median - b.other.median - (a.pub.median - a.other.median))[0] ?? null);
</script>

<section class="obs" aria-labelledby={`${uid}-title`}>
	<h2 id={`${uid}-title`}>Πού σπάει η υπόσχεση του ψηφιακού ραντεβού;</h2>

	{#if flag}
		{@const none = flag.missing.length - flag.declared}
		<article class="flag" aria-labelledby={`${uid}-flag`}>
			<div class="lead">
				<p class="big num">{fmtInt(flag.residents)}</p>
				<p id={`${uid}-flag`} class="claim">κάτοικοι ζουν σε {flag.missing.length} από τους {total} νομούς όπου δεν βρήκαμε δημόσιο ηλεκτρονικό ραντεβού για {forSpecialty(flag.specialty.name)} {WINDOW_TEXT}.</p>
			</div>
			<div class="split">
				<ul>
					{#if none > 0}<li><b class="num">{none}</b><span>{none === 1 ? 'νομός' : 'νομοί'} χωρίς δημόσιο ιατρείο στον κατάλογο ηλεκτρονικών ραντεβού</span></li>{/if}
					{#if flag.declared > 0}<li><b class="num">{flag.declared}</b><span>με δηλωμένο δημόσιο ιατρείο, αλλά χωρίς ελεύθερο ηλεκτρονικό ραντεβού</span></li>{/if}
				</ul>
				<p class="period">Περίοδος: σαρώσεις {windowStart} έως {scanDate} ({OFFER_WINDOW_DAYS} ημέρες) · ΕΣΥ + ΠΦΥ · κάτοικοι ΕΛΣΤΑΤ {data.populationYear}</p>
				{#if flagInsight && (onMap || onDetail)}
					<div class="actions">
						{#if onMap}<button type="button" class="primary" aria-describedby={`${uid}-flag`} onclick={() => onMap!(flagInsight)}>Φόρτωσε στον χάρτη</button>{/if}
						{#if onDetail}<button type="button" aria-describedby={`${uid}-flag`} onclick={() => onDetail!(flagInsight)}>Δες αναλυτικά</button>{/if}
					</div>
				{/if}
			</div>
		</article>
	{/if}

	<div class="charts">
		<figure class="chart">
			<figcaption>
				<h3 id={`${uid}-gap-h`}>Πού λείπει η δημόσια κάλυψη;</h3>
				<p class="sub">Νομοί χωρίς δημόσια κάλυψη, από τους {total} · βασικές ειδικότητες · {WINDOW_TEXT}</p>
			</figcaption>
			{#if bars.length}
				<svg width="100%" height={gapH} role="img" aria-labelledby={`${uid}-gt ${uid}-gd`}>
					<title id={`${uid}-gt`}>Νομοί χωρίς δημόσια κάλυψη ανά βασική ειδικότητα, {WINDOW_TEXT}</title>
					<desc id={`${uid}-gd`}>{gapDesc}.</desc>
					<defs>
						<pattern id={`${uid}-decl`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
							<rect width="5" height="5" fill="#edf3f6" />
							<rect width="2" height="5" fill="#5894b8" />
						</pattern>
					</defs>
					{#each gapAxis.ticks as t, i (t)}
						<line class="grid" x1={`${gx(t)}%`} x2={`${gx(t)}%`} y1={TOP - 6} y2={gapH} />
						<text class="tick" x={`${gx(t)}%`} y="12" text-anchor={i === 0 ? 'start' : 'middle'}>{fmtInt(t)}</text>
					{/each}
					{#each bars as b, i (b.specialty.id)}
						{@const y = TOP + i * ROW}
						{@const n = b.missing.length - b.declared}
						<text class="label" class:hl={b.specialty.id === flag?.specialty.id} x="0" y={y + 13}>{b.specialty.name}</text>
						{#if n > 0}<rect class="none" x="0" y={y + 19} width={`${gx(n)}%`} height="12" />{/if}
						{#if b.declared > 0}<rect x={`${gx(n)}%`} y={y + 19} width={`${gx(b.declared)}%`} height="12" fill={`url(#${uid}-decl)`} stroke="#5894b8" stroke-width="1" />{/if}
						<text class="value" x={`${gx(b.missing.length)}%`} dx="6" y={y + 29}>{b.missing.length}</text>
					{/each}
				</svg>
				<ul class="legend">
					<li><span class="sw none" aria-hidden="true"></span>χωρίς δημόσιο ιατρείο στον κατάλογο</li>
					<li><span class="sw decl" aria-hidden="true"></span>δηλωμένο ιατρείο, χωρίς ελεύθερο ραντεβού</li>
				</ul>
				<p class="conclusion">{bars[0].specialty.name}: χωρίς δημόσια κάλυψη σε {bars[0].missing.length} από τους {total} νομούς, τα περισσότερα κενά στις βασικές ειδικότητες.{#if covered > 0}{' '}{covered === 1 ? 'Μία βασική ειδικότητα καλύπτεται' : `${covered} βασικές ειδικότητες καλύπτονται`} σε όλους τους νομούς.{/if}</p>
			{:else}
				<p class="conclusion">Κάθε βασική ειδικότητα είχε δημόσια κάλυψη σε όλους τους νομούς {WINDOW_TEXT}.</p>
			{/if}
		</figure>

		<figure class="chart">
			<figcaption>
				<h3>Πόσες ημέρες περιμένεις;</h3>
				<p class="sub">Διάμεση αναμονή ως το πρώτο ελεύθερο ραντεβού · σάρωση {scanDate} · μόνο σημεία με ημερομηνία</p>
			</figcaption>
			{#if pairs.length}
				<ul class="legend">
					<li><svg width="12" height="12" aria-hidden="true"><circle class="pub" cx="6" cy="6" r="5" /></svg>Δημόσιο (ΕΣΥ + ΠΦΥ)</li>
					<li><svg width="12" height="12" aria-hidden="true"><rect class="oth" x="1.5" y="1.5" width="9" height="9" /></svg>ΕΟΠΥΥ και ιδιώτες</li>
				</ul>
				<svg width="100%" height={waitH} role="img" aria-labelledby={`${uid}-wt ${uid}-wd`}>
					<title id={`${uid}-wt`}>Διάμεσες ημέρες ως το πρώτο ραντεβού, δημόσιο και ΕΟΠΥΥ ή ιδιώτες, σάρωση {scanDate}</title>
					<desc id={`${uid}-wd`}>{waitDesc}.</desc>
					{#each waitAxis.ticks as t, i (t)}
						<line class="grid" x1={`${wx(t)}%`} x2={`${wx(t)}%`} y1={TOP - 6} y2={waitH} />
						<text class="tick" x={`${wx(t)}%`} y="12" text-anchor={i === waitAxis.ticks.length - 1 ? 'end' : 'middle'}>{fmtStat(t)}{i === waitAxis.ticks.length - 1 ? ' ημ.' : ''}</text>
					{/each}
					{#each pairs as p, i (p.specialty.id)}
						{@const y = TOP + i * WROW}
						{@const [a, b] = [wx(p.pub.median), wx(p.other.median)]}
						<text class="label" x="0" y={y + 14}>{p.specialty.name}</text>
						<g class="vals">
							<circle class="pub" cx="5" cy={y + 28} r="4" />
							<text x="13" y={y + 32}>{days(p.pub.median)} · n {fmtInt(p.pub.n)}</text>
							<rect class="oth" x="139" y={y + 24} width="8" height="8" />
							<text x="152" y={y + 32}>{days(p.other.median)} · n {fmtInt(p.other.n)}</text>
						</g>
						<line class="link" x1={`${Math.min(a, b)}%`} x2={`${Math.max(a, b)}%`} y1={y + 50} y2={y + 50} />
						<!-- The square is larger than the circle, so equal waits still show both marks. -->
						<rect class="oth" x={`${b}%`} y={y + 43.5} width="13" height="13" transform="translate(-6.5 0)" />
						<circle class="pub mark" cx={`${a}%`} cy={y + 50} r="5" />
					{/each}
				</svg>
				{#if widest}
					<p class="conclusion">{widest.pub.median > widest.other.median ? `Το πρώτο δημόσιο ραντεβού για ${forSpecialty(widest.specialty.name)} αργεί ${days(widest.pub.median)} (διάμεση τιμή), στους ΕΟΠΥΥ και τους ιδιώτες ${days(widest.other.median)}.` : 'Σε αυτές τις ειδικότητες το δημόσιο δεν αργεί περισσότερο από ΕΟΠΥΥ και ιδιώτες.'}</p>
				{/if}
			{:else}
				<p class="conclusion">Η σάρωση δεν έχει αρκετά σημεία με ημερομηνία για σύγκριση.</p>
			{/if}
		</figure>
	</div>
</section>

<style>
	.obs { display: grid; gap: 1rem; min-width: 0; }
	h2 { font-size: clamp(1.3rem, 2.4vw, 1.7rem); text-wrap: balance; }
	.flag { display: grid; gap: 1rem 2.5rem; padding: 1.1rem 1.2rem 1.2rem; background: var(--card); border: 1px solid var(--line); border-top: 3px solid var(--accent); border-radius: var(--r-box); min-width: 0; }
	.lead { display: grid; gap: 0.35rem; align-content: start; }
	.big { margin: 0; font-size: clamp(2.5rem, 6vw, 3.6rem); line-height: 1; font-weight: 600; letter-spacing: -0.02em; color: var(--ink); }
	.claim { margin: 0; font-size: clamp(1.05rem, 1.6vw, 1.25rem); line-height: 1.35; color: var(--ink); max-width: 40ch; text-wrap: pretty; }
	.split { display: grid; gap: 0.7rem; align-content: start; min-width: 0; }
	.split ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
	.split li { display: grid; grid-template-columns: 2.6rem minmax(0, 1fr); gap: 0.6rem; align-items: baseline; font-size: 0.92rem; color: var(--ink-2); }
	.split b { font-size: 1.6rem; font-weight: 600; color: var(--urgent); text-align: right; line-height: 1; }
	.period { margin: 0; font-size: 0.78rem; color: var(--ink-3); border-top: 1px solid var(--line); padding-top: 0.6rem; }
	.actions { display: flex; flex-wrap: wrap; gap: 0.4rem; }
	.actions button { min-height: 40px; padding: 0 0.8rem; border: 1px solid var(--line-2); border-radius: var(--r-ctl); background: var(--card); color: var(--accent-d); font: inherit; font-size: 0.8rem; font-weight: 600; cursor: pointer; }
	.actions button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
	.actions button.primary:hover { background: var(--accent-d); }
	.actions button:not(.primary) { border-color: transparent; background: none; padding: 0 0.4rem; text-decoration: underline; text-decoration-color: var(--line-2); text-underline-offset: 3px; }
	.actions button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	.charts { display: grid; gap: 1rem; min-width: 0; }
	.chart { margin: 0; display: grid; gap: 0.7rem; align-content: start; padding: 1rem 1.1rem; background: var(--card); border: 1px solid var(--line); border-radius: var(--r-box); min-width: 0; }
	h3 { margin: 0; font: 600 1.05rem var(--sans); color: var(--ink); }
	.sub { margin: 0.25rem 0 0; font-size: 0.8rem; color: var(--ink-3); text-wrap: pretty; }
	svg { display: block; overflow: visible; }
	.grid { stroke: var(--paper-2); stroke-width: 1; }
	.tick { font-size: 11px; fill: var(--ink-3); font-variant-numeric: tabular-nums; }
	.label { font-size: 13px; font-weight: 500; fill: var(--ink); }
	.label.hl { font-weight: 700; }
	.value { font-size: 12px; font-weight: 600; fill: var(--ink); font-variant-numeric: tabular-nums; }
	.none { fill: var(--urgent); }
	.vals text { font-size: 12px; fill: var(--ink-2); font-variant-numeric: tabular-nums; }
	.pub { fill: var(--accent); }
	.pub.mark { stroke: var(--card); stroke-width: 1.5; }
	.oth { fill: var(--warn); }
	.link { stroke: var(--line-2); stroke-width: 3; stroke-linecap: round; }
	.legend { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.3rem 1.1rem; font-size: 0.78rem; color: var(--ink-2); }
	.legend li { display: inline-flex; align-items: center; gap: 0.4rem; }
	.sw { display: inline-block; width: 16px; height: 11px; border-radius: 2px; }
	.sw.none { background: var(--urgent); }
	.sw.decl { border: 1px solid #5894b8; background: repeating-linear-gradient(-45deg, #edf3f6 0 2px, #5894b8 2px 4px); }
	.conclusion { margin: 0; font-size: 0.9rem; line-height: 1.4; color: var(--ink); border-top: 1px solid var(--line); padding-top: 0.6rem; text-wrap: pretty; }
	.num { font-variant-numeric: tabular-nums; }
	@media (min-width: 900px) {
		.flag { grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); align-items: start; }
		.split { border-left: 1px solid var(--line); padding-left: 2rem; }
		.charts { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
	}
	@media (max-width: 600px) {
		.flag { padding: 0.95rem 0.9rem 1rem; }
		.chart { padding: 0.9rem 0.85rem; }
	}
</style>
