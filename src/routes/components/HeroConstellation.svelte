<script lang="ts">
	// The header drawing, set like a sheet of a printed atlas: sea, land, the graticule with its
	// degrees, and every seat a point sized by how many specialties public care (ΕΣΥ + ΠΦΥ) offers
	// there. One wave of rings crosses west to east on load; still under reduced motion.
	import type { AtlasData, PrefectureBoundaries } from '$lib/atlas/types';
	import { boxOf, comparableSpecialties, projectLonLat, projectRings, ringsPath, specialtiesCovered, type Box } from './format';

	let { data, boundaries }: { data: AtlasData; boundaries: PrefectureBoundaries } = $props();

	const W = 300;
	const PAD = 18;
	const MERIDIANS = [20, 22, 24, 26, 28];
	const PARALLELS = [35, 37, 39, 41];

	const geo = $derived.by(() => {
		const polys = boundaries.features.flatMap((f) => projectRings(f.geometry));
		let box: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
		for (const poly of polys) for (const ring of poly) box = boxOf(ring.pts, box);
		const k = (W - 2 * PAD) / (box.x1 - box.x0);
		const fit = ([x, y]: [number, number]): [number, number] => [(x - box.x0) * k + PAD, (y - box.y0) * k + PAD];
		const d = ringsPath(polys.map((poly) => poly.map((r) => ({ pts: r.pts.map(fit), area: r.area }))), 0);
		const covered = specialtiesCovered(data, ['esy', 'pfy']);
		const max = Math.max(1, comparableSpecialties(data).length);
		const points = data.prefectures.map((p) => {
			const [x, y] = fit(projectLonLat(p.seat.lon, p.seat.lat));
			return { id: p.id, x, y, r: 1.4 + ((covered.get(p.id) ?? 0) / max) * 5.6, delay: ((x - PAD) / (W - 2 * PAD)) * 0.9 };
		});
		const meridians = MERIDIANS.map((lon) => ({ deg: lon, x: fit(projectLonLat(lon, 38))[0] }));
		const parallels = PARALLELS.map((lat) => ({ deg: lat, y: fit(projectLonLat(24, lat))[1] }));
		return { d, points, meridians, parallels, H: Math.round((box.y1 - box.y0) * k + 2 * PAD) };
	});
</script>

<svg class="constellation" viewBox={`0 0 ${W} ${geo.H}`} aria-hidden="true">
	{#each geo.meridians as m (m.deg)}<line class="grat" x1={m.x} x2={m.x} y1="0" y2={geo.H} />{/each}
	{#each geo.parallels as p (p.deg)}<line class="grat" x1="0" x2={W} y1={p.y} y2={p.y} />{/each}
	<path class="land" d={geo.d} />
	{#each geo.meridians as m (m.deg)}<text class="deg" x={m.x + 2.5} y={geo.H - 4}>{m.deg}°</text>{/each}
	{#each geo.parallels as p (p.deg)}<text class="deg" x="4" y={p.y - 2.5}>{p.deg}°</text>{/each}
	{#each geo.points as p (p.id)}
		<circle class="ring" cx={p.x} cy={p.y} r={p.r} style:animation-delay={`${p.delay.toFixed(2)}s`} />
		<circle class="dot" cx={p.x} cy={p.y} r={p.r} />
	{/each}
</svg>

<style>
	.constellation { display: block; width: 100%; height: auto; border-radius: var(--r-box); background: #d5e3ec; }
	.grat { stroke: #b9cedb; stroke-width: 1; vector-effect: non-scaling-stroke; }
	.deg { font-size: 6.5px; fill: var(--ink-3); font-variant-numeric: tabular-nums; }
	.land { fill: var(--card); stroke: #9db9ca; stroke-width: 0.75; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
	.dot { fill: var(--accent); stroke: var(--card); stroke-width: 0.8; }
	.ring { fill: none; stroke: var(--accent); stroke-width: 1; opacity: 0; transform-box: fill-box; transform-origin: center; animation: ping 0.9s cubic-bezier(0.22, 1, 0.36, 1); }
	@keyframes ping {
		0% { transform: scale(1); opacity: 0.7; }
		100% { transform: scale(2.4); opacity: 0; }
	}
	@media (max-width: 899px) { .deg { font-size: 9px; } }
	@media (prefers-reduced-motion: reduce) {
		.ring { animation: none; }
	}
</style>
