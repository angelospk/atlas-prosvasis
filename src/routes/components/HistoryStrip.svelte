<script lang="ts">
	// «Ιστορικό 28 ημερών»: one box per day, found / none / failed / no data, plus the stability
	// index. Every number names its period; a failed scan is shown, never hidden or counted.
	import { failedSentence, stabilitySentence, stripLabel, type SelectionHistory } from './history';
	import { fmtDayShort } from './format';

	let { history }: { history: SelectionHistory | null } = $props();
	const STATE_LABEL: Record<string, string> = {
		found: 'Βρέθηκε',
		none: 'Κανένα',
		failed: 'Απέτυχε η σάρωση',
		unknown: 'Χωρίς στοιχεία'
	};
	const marks = $derived(history ? [0, 7, 14, 21, history.days.length - 1].filter((v, i, a) => v >= 0 && a.indexOf(v) === i) : []);
	const hasFailed = $derived(history?.days.some((d) => d.state === 'failed') ?? false);
</script>

{#if history}
	<section class="history" aria-labelledby="atlas-history-title">
		<header>
			<h3 id="atlas-history-title">Ιστορικό {history.windowDays} ημερών</h3>
			<span class="period">{fmtDayShort(history.start)} · {fmtDayShort(history.end)}</span>
		</header>
		<p class="meta">Πότε βρέθηκε δημόσιο ηλεκτρονικό ραντεβού σε σάρωση</p>
		<div class="strip" role="img" aria-label={stripLabel(history)}>
			{#each history.days as day (day.date)}
				<i
					class={day.state}
					title={`${fmtDayShort(day.date)} · ${STATE_LABEL[day.state]}`}
					aria-hidden="true"
				></i>
			{/each}
		</div>
		<div class="dates" aria-hidden="true">
			{#each marks as i (i)}
				<span class:last={i === history.days.length - 1}>{fmtDayShort(history.days[i].date)}</span>
			{/each}
		</div>
		<ul class="legend" aria-label="Υπόμνημα">
			<li><i class="key found" aria-hidden="true"></i>Βρέθηκε</li>
			<li><i class="key none" aria-hidden="true"></i>Κανένα</li>
			<li><i class="key unknown" aria-hidden="true"></i>Χωρίς στοιχεία</li>
			{#if hasFailed}<li><i class="key failed" aria-hidden="true"></i>Απέτυχε η σάρωση</li>{/if}
		</ul>
		<p class="stability">{stabilitySentence(history)}</p>
		{#if history.failed.length}<p class="failure">{failedSentence(history.failed)}</p>{/if}
	</section>
{/if}

<style>
	.history { display: grid; gap: 0.35rem; padding-top: 0.85rem; border-top: 1px solid var(--line); min-width: 0; }
	header { display: flex; align-items: baseline; justify-content: space-between; gap: 0.6rem; flex-wrap: wrap; }
	h3 { margin: 0; font-size: 0.95rem; font-weight: 600; font-family: var(--sans); }
	.period { font-size: 0.76rem; color: var(--ink-3); white-space: nowrap; }
	.meta { margin: 0 0 0.25rem; font-size: 0.78rem; color: var(--ink-3); }
	.strip { display: grid; grid-template-columns: repeat(28, minmax(0, 1fr)); gap: 3px; }
	.strip i { display: block; height: 26px; border-radius: 3px; border: 1px solid var(--line); background: var(--card); }
	.strip .found { background: var(--accent); border-color: var(--accent); }
	.strip .none { background: #e7b56d; border-color: #cf9540; }
	.strip .unknown { background: var(--hatch); }
	.strip .failed { background: var(--urgent-soft); border: 1px dashed var(--urgent); }
	.strip i:last-child { outline: 2px solid var(--ink-3); outline-offset: 1px; }
	.dates { display: flex; justify-content: space-between; gap: 0.4rem; font-size: 0.66rem; color: var(--ink-3); line-height: 1.2; }
	.dates span { white-space: nowrap; }
	.dates span.last { color: var(--ink); font-weight: 600; }
	.legend { list-style: none; display: flex; flex-wrap: wrap; gap: 0.25rem 0.85rem; margin: 0.35rem 0 0; padding: 0; font-size: 0.74rem; color: var(--ink-3); }
	.legend li { display: flex; align-items: center; gap: 0.3rem; }
	.key { display: inline-block; width: 10px; height: 12px; border-radius: 2px; border: 1px solid var(--line); background: var(--card); }
	.key.found { background: var(--accent); border-color: var(--accent); }
	.key.none { background: #e7b56d; border-color: #cf9540; }
	.key.unknown { background: var(--hatch); }
	.key.failed { background: var(--urgent-soft); border: 1px dashed var(--urgent); }
	.stability { margin: 0.3rem 0 0; font-size: 0.84rem; font-weight: 600; color: var(--ink); }
	.failure { margin: 0; font-size: 0.78rem; color: var(--ink-2); }
	@media (max-width: 350px) {
		.strip { gap: 2px; }
		.strip i { height: 22px; }
		.dates { font-size: 0.6rem; gap: 0.2rem; }
	}
</style>
