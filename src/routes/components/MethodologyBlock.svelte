<script lang="ts">
	// How the numbers are made, in prose, folded away. Calm on purpose: it is the part the
	// Ministry will read first if it disagrees with a figure.
	import type { AtlasReport } from '$lib/atlas/types';
	import { SECTORS, SECTOR_LABEL } from '$lib/atlas/types';
	import { daysFromScan, fmtDateLong, fmtDayShort, fmtInt, provisionalPinIds } from './format';
	import { FEEDBACK_FORM, PUBLIC_REPO } from '$lib/atlas/url';

	let { report, open = $bindable(false) }: { report: AtlasReport; open?: boolean } = $props();

	const scans = $derived([...report.scans].sort((a, b) => a.id.localeCompare(b.id)));
	const complete = $derived(scans.filter((s) => s.complete).length);
	const time = $derived(report.scan.at.slice(11, 16));
	// The longest wait the scan saw: the catalogue's own search window is at least this long.
	const longest = $derived.by(() => {
		const days = report.providers.flatMap((p) => Object.values(p.firstDates ?? {}).map((d) => daysFromScan(d, report.scan.at))).filter((d): d is number => d != null && d >= 0);
		return days.length ? Math.max(...days) : null;
	});
	const provisional = $derived(provisionalPinIds(report).size);
</script>

<details id="atlas-method" class="method" bind:open>
	<summary>
		<span class="t">Μεθοδολογία</span>
		<span class="s">
			Πηγή, σαρώσεις, τι μετράμε και τι όχι · έκδοση <span class="num">{report.methodologyVersion}</span>
		</span>
		<span class="more" aria-hidden="true">Ανάγνωση</span>
	</summary>

	<div class="body">
		<section>
			<h3>Τι μετράει ο άτλας</h3>
			<p>
				Μετράει διαθεσιμότητα μέσω ηλεκτρονικού ραντεβού: ποιοι δέχονται ραντεβού στον κατάλογο του Υπουργείου
				και πόσο νωρίς. Ένα κενό στον κατάλογο δεν σημαίνει ότι λείπει η ιατρική φροντίδα. Μπορεί να υπάρχει
				γιατρός που κλείνει ραντεβού μόνο με τηλέφωνο ή στο γκισέ. Ξεχωρίζουμε τρεις περιπτώσεις:
			</p>
			<ul class="cases">
				<li><span class="strong">Καμία μονάδα στον κατάλογο.</span> Για τον νομό και την ειδικότητα ο κατάλογος δεν επέστρεψε κανένα σημείο. Μετράει 0.</li>
				<li><span class="strong">Κανένα ελεύθερο ραντεβού.</span> Το σημείο προσφέρει την ειδικότητα, αλλά στην τελευταία σάρωση ο κατάλογος δεν βρήκε ελεύθερη ημέρα ή δεν το έδειξε καθόλου. Μετράει στα σημεία, όχι στην αναμονή («με ημερομηνία» στο γράφημα).</li>
				<li><span class="strong">Αποτυχημένος έλεγχος.</span> Ο κατάλογος δεν απάντησε για το σημείο. Το σημείο μετράει, αλλά μένει έξω από την αναμονή και δεν μετράει ως έλλειψη. Αν δεν απαντήσει η αναζήτηση μιας ολόκληρης ειδικότητας, η σάρωση σημειώνεται ελλιπής και δεν συγκρίνεται.</li>
			</ul>
			<p>
				Ο κατάλογος δείχνει μια μονάδα μόνο όσο έχει ανοιχτό πρόγραμμα ραντεβού. Μια μονάδα μπορεί λοιπόν να λείπει μερικές
				ημέρες χωρίς να έχει σταματήσει την ειδικότητα. Γι' αυτό ένα σημείο προσφέρει μια ειδικότητα αν εμφανίστηκε
				γι' αυτήν σε κάποια σάρωση των τελευταίων 28 ημερών. Η σάρωση γίνεται καθημερινά από τις 12/12/2026 (πριν, κάθε εβδομάδα).
			</p>
			<p>
				Το «Ιστορικό 28 ημερών» δείχνει ξεχωριστά κάθε σάρωση του διαστήματος: «Βρέθηκε» αν ο κατάλογος έδωσε ελεύθερο
				ραντεβού, «Κανένα» αν η σάρωση ολοκληρώθηκε χωρίς εύρημα και «Χωρίς στοιχεία» για ημέρες χωρίς σάρωση. Μια
				ημέρα που η σάρωση απέτυχε στον πάροχο φαίνεται ρητά ως «Απέτυχε η σάρωση» και δεν μετράει ως έγκυρος έλεγχος.
				Ο δείκτης σταθερότητας μετρά μόνο τις έγκυρες σαρώσεις του διαστήματος. Ένας σύνδεσμος με <code>?scan=YYYY-MM-DD</code>
				παγώνει την απάντηση και το ιστορικό σε εκείνη τη σάρωση.
			</p>
			{#if report.doors}
				<p>
					Ελέγχουμε επίσης τα δηλωμένα ιατρεία κάθε δημόσιας μονάδας στον ίδιο κατάλογο. Ένα δηλωμένο ιατρείο
					σημαίνει ότι η μονάδα έχει δηλώσει την ειδικότητα, όχι ότι δίνει ραντεβού. Όταν δεν βρίσκουμε ελεύθερο
					ηλεκτρονικό ραντεβού, δεν ξέρουμε αν οι θέσεις είναι κλεισμένες ή αν το ιατρείο δεν έχει ανοίξει ηλεκτρονικό
					πρόγραμμα. Η ημερομηνία «τελευταία φορά» δίνει μόνο μια ένδειξη. Το δηλωμένο ιατρείο δεν μετράει ποτέ ως
					κάλυψη: δείχνει μόνο τον νομό με διαγράμμιση και τη μονάδα με κούφιο κύκλο. Τελευταίος έλεγχος:
					<span class="strong">{fmtDateLong(report.doors.checkedAt)}</span>{#if report.doors.fullAt !== report.doors.checkedAt}{' '}(πλήρης:
						{fmtDateLong(report.doors.fullAt)}){/if}. Η λίστα των μονάδων:
					<a href="/dedomena#off-list">χωρίς ελεύθερο ηλεκτρονικό ραντεβού</a>.
				</p>
				<p>
					Ο χάρτης σημείων δείχνει τι κλείνεται ηλεκτρονικά στην τελευταία σάρωση. Οι νομοί και τα ευρήματα
					μετρούν τις σαρώσεις των τελευταίων 28 ημερών, άρα μπορεί να διαφωνούν για έως 4 εβδομάδες.
				</p>
			{/if}
			<p>
				Το πόσο μπροστά ψάχνει ο κατάλογος το ορίζει ο ίδιος, όχι εμείς.{#if longest != null}{' '}Η μακρύτερη αναμονή που
				βρήκε αυτή η σάρωση είναι <span class="num">{fmtInt(longest)}</span> ημέρες.{/if}
			</p>
		</section>

		<section>
			<h3>Πηγή και σαρώσεις</h3>
			<p>
				Ο κατάλογος ηλεκτρονικών ραντεβού του Υπουργείου Υγείας ({report.scan.source}). Κάθε ημέρα από τις 12/12/2026
				(πριν, κάθε εβδομάδα) σαρώνουμε ολόκληρο τον κατάλογο. Η σελίδα δείχνει τη σάρωση της
				<span class="strong">{fmtDateLong(report.scan.at)}</span>{#if time}{" "}(ολοκληρώθηκε στις <span class="num">{time}</span>){/if}. Οι ημερομηνίες ραντεβού είναι στιγμιότυπα
				εκείνης της ημέρας, όχι σημερινή διαθεσιμότητα.
			</p>
			{#if scans.length > 0}
				<ul class="scans">
					{#each scans as s (s.id)}
						<li>
							<span class="strong num">{fmtDayShort(s.id)}</span>
							<span class="num">{fmtInt(s.units)} μονάδες · {fmtInt(s.doctors)} ιατροί</span>
							{#if !s.complete}<span class="inc">ελλιπής, δεν συγκρίνεται</span>{/if}
						</li>
					{/each}
				</ul>
				<p class="muted">
					{fmtInt(complete)} από {fmtInt(scans.length)} σαρώσεις πλήρεις. Συγκρίνονται και δημοσιεύονται μόνο πλήρεις σαρώσεις.
				</p>
			{/if}
		</section>

		<section>
			<h3>Φορείς</h3>
			<p>
				{#each SECTORS as s, i (s)}<span class="smark {s}" aria-hidden="true"></span> {SECTOR_LABEL[s]}{i < SECTORS.length - 1 ? ' · ' : ''}{/each}
			</p>
			<p>
				Δημόσια σημεία = νοσοκομεία ΕΣΥ και κέντρα υγείας / ΠΦΥ. Οι ημερομηνίες πρώτου ραντεβού
				αφορούν όλους τους φορείς, όπως τις έδωσε ο κατάλογος την ημέρα της σάρωσης.
			</p>
			<p>
				Ονομαστικά εμφανίζονται μόνο οι δημόσιες μονάδες. Οι ιδιώτες και οι συμβεβλημένοι με τον ΕΟΠΥΥ
				ιατροί μετρούν σε όλους τους αριθμούς, αλλά χωρίς όνομα και διεύθυνση, με θέση το κέντρο της
				πόλης τους.
			</p>
		</section>

		<section>
			<h3>Αναμονή</h3>
			<p>
				Για κάθε σημείο παροχής κρατάμε την πρώτη ελεύθερη ημέρα ραντεβού που έδωσε ο κατάλογος, ανά ειδικότητα, και
				μετράμε τις ημέρες από τη σάρωση. Στο γράφημα αναμονής κάθε γραμμή είναι μια ειδικότητα ή ένας νομός:
				κάθε τελεία είναι μια ημέρα αναμονής (σημεία με την ίδια ημέρα μαζί), η μπάρα πάει από το πρώτο ως το
				τελευταίο ραντεβού και η σκούρα γραμμή είναι ο μέσος όρος.
			</p>
		</section>

		<section>
			<h3>Τι είναι ένα «σημείο παροχής»</h3>
			<p>
				Μια μονάδα ή ένας ιατρός που δέχεται ραντεβού μέσω της πλατφόρμας για μια ειδικότητα. Μετράμε σημεία,
				όχι ιατρούς ούτε δυναμικότητα. Ένας ιατρός με δύο ιατρεία, ή καταχωρισμένος και ως συμβεβλημένος
				ΕΟΠΥΥ και ως ιδιώτης, μετράει δύο φορές. Έτσι τον βλέπει και ο πολίτης στον κατάλογο.
				{#if !report.scan.unitSpecialtiesComplete}
					Σε αυτή τη σάρωση κρατήθηκε μία ειδικότητα ανά νοσοκομείο/κέντρο υγείας, οπότε οι δημόσιοι αριθμοί
					είναι κατώτατο όριο.
				{/if}
			</p>
		</section>

		<section>
			<h3>Ειδικότητες</h3>
			<p>
				Οι ειδικότητες είναι όπως τις ονομάζει ο κατάλογος· ενώνουμε μόνο προφανείς παραλλαγές γραφής και
				αποδίδουμε τόνους. Ό,τι δεν αναγνωρίζουμε μένει με κεφαλαία, όπως στην πηγή.
			</p>
		</section>

		<section>
			<h3>Πληθυσμός και νομοί</h3>
			<p>
				Οι αναλογίες ανά 100.000 κατοίκους χρησιμοποιούν την απογραφή ΕΛΣΤΑΤ {report.populationYear} στους
				51 παλαιούς νομούς, όπως τους χρησιμοποιεί και ο κατάλογος. Ένα μηδέν σημαίνει «δεν καταγράφεται στον
				κατάλογο», όχι απουσία υγειονομικής φροντίδας.
			</p>
		</section>

		<section>
			<h3>Αποστάσεις και θέσεις</h3>
			<p>
				Οι αποστάσεις μετρούν από την έδρα του νομού ως το πλησιέστερο σημείο, σε ευθεία γραμμή· δεν είναι
				χρόνος διαδρομής. Στα νησιά η ευθεία περνάει πάνω από θάλασσα· η πραγματική διαδρομή (πλοίο, αεροπλάνο)
				είναι πολύ μεγαλύτερη. Τα {report.distanceFlagKm} χλμ είναι όριο επισκόπησης, όχι κλινικό πρότυπο.
				Καταχωρίσεις με λάθος θέση από το Υπουργείο (μηδενικές συντεταγμένες, εκτός Ελλάδας, ή σε άλλη πόλη)
				τοποθετούνται στο κέντρο της πόλης τους, σημειώνονται «περίπου» και μετρούν στις αποστάσεις
				(απόκλιση λίγων χιλιομέτρων). Εξαιρούνται μόνο όταν δεν ξέρουμε ούτε την πόλη.
			</p>
			<p>
				Σε αυτή τη σάρωση <span class="num">{fmtInt(provisional)}</span> καταχωρίσεις έχουν ακόμη λάθος θέση.
				Οι αποστάσεις προς αυτές είναι προσωρινές και η σύνοψη το γράφει δίπλα στον αριθμό.
			</p>
			<p class="h2row">Μονάδες με λάθος θέση στον κατάλογο: <a href="/data/v1/pin-issues.csv" download>CSV</a> · <a href="/data/v1/pin-issues.json" target="_blank" rel="noopener">JSON</a> · <a href="/dedomena">όλα τα δεδομένα</a></p>
		</section>

		<section>
			<h3>Εβδομαδιαίες αλλαγές</h3>
			<p>
				Συγκρίνουμε μόνο διαδοχικές πλήρεις σαρώσεις. «Δεν επιστρέφεται πια» σημαίνει ότι ο κατάλογος έπαψε
				να επιστρέφει την καταχώριση, όχι ότι το ιατρείο έκλεισε.
			</p>
		</section>

		<section>
			<h3>Διορθώσεις</h3>
			<p>
				Βρήκες λάθος; Γράψε μας στην <a href={FEEDBACK_FORM} target="_blank" rel="noopener">ανώνυμη φόρμα</a>
				ή άνοιξε θέμα στο <a href={`${PUBLIC_REPO}/issues`} target="_blank" rel="noopener">GitHub</a>. Διορθώνουμε
				στην επόμενη σάρωση.
			</p>
		</section>

		<p class="version">Έκδοση μεθοδολογίας {report.methodologyVersion}.</p>
	</div>
</details>

<style>
	.method {
		border-top: 1px solid var(--line);
		padding: 0.5rem 0;
		color: var(--ink-2);
	}
	summary {
		list-style: none;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 1rem;
		align-items: baseline;
		cursor: pointer;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	.t {
		font-family: var(--sans);
		font-size: 1.125rem;
		font-weight: 500;
		color: var(--ink);
	}
	.s {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.more {
		font-size: 0.8125rem;
		color: var(--accent-d);
		font-weight: 500;
		text-decoration: underline;
		text-decoration-color: var(--line-2);
		text-underline-offset: 3px;
	}
	.method[open] .more {
		color: var(--ink-3);
	}
	.cases {
		margin: 0;
		padding-left: 1rem;
		display: grid;
		gap: 0.25rem;
	}
	.body {
		display: grid;
		gap: 1rem;
		padding: 1rem 0 0.25rem;
		font-size: 0.875rem;
		line-height: 1.5;
	}
	h3 {
		font-family: var(--sans);
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--ink);
		margin-bottom: 0.25rem;
	}
	p {
		margin: 0;
	}
	p + p {
		margin-top: 0.25rem;
	}
	.strong {
		color: var(--ink);
		font-weight: 500;
	}
	.num {
		font-variant-numeric: tabular-nums;
	}
	.scans {
		list-style: none;
		margin: 0.5rem 0 0.25rem;
		padding: 0;
		display: grid;
		gap: 0.125rem;
	}
	.scans li {
		display: grid;
		grid-template-columns: 4.5rem minmax(0, 1fr) auto;
		gap: 0.75rem;
		font-size: 0.8125rem;
	}
	.inc {
		color: var(--warn);
	}
	.muted {
		color: var(--ink-3);
		font-size: 0.8125rem;
	}
	.version {
		font-size: 0.75rem;
		color: var(--ink-3);
	}
	@media (max-width: 600px) {
		summary {
			grid-template-columns: minmax(0, 1fr) auto;
		}
		.s {
			grid-column: 1 / -1;
		}
	}
</style>
