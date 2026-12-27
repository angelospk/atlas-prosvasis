import type { PrefectureBoundaries } from './types';

const EARTH_KM = 6371;

/** Great-circle distance in kilometres. */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
	const r = Math.PI / 180;
	const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
	return 2 * EARTH_KM * Math.asin(Math.sqrt(a));
}

/** Equirectangular projection centred on Greece: x grows east, y grows south (SVG). */
const COS_LAT = Math.cos((38.5 * Math.PI) / 180);
export function projectLonLat(lon: number, lat: number): [number, number] {
	return [lon * COS_LAT, -lat];
}

export interface Ring {
	/** Projected points. */
	pts: [number, number][];
	/** Shoelace area in projected units (absolute). */
	area: number;
}

/** Project every ring of a Polygon / MultiPolygon; the first ring of each polygon is its outer ring. */
export function projectRings(geometry: PrefectureBoundaries['features'][number]['geometry']): Ring[][] {
	const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
	return polys.map((poly) =>
		poly.map((ring) => {
			const pts = ring.map(([lon, lat]) => projectLonLat(lon, lat));
			let a = 0;
			for (let i = 0; i < pts.length; i++) {
				const [x1, y1] = pts[i];
				const [x2, y2] = pts[(i + 1) % pts.length];
				a += x1 * y2 - x2 * y1;
			}
			return { pts, area: Math.abs(a) / 2 };
		})
	);
}

export interface Box {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

export function boxOf(points: readonly [number, number][], init?: Box): Box {
	const b: Box = init ? { ...init } : { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
	for (const [x, y] of points) {
		if (x < b.x0) b.x0 = x;
		if (y < b.y0) b.y0 = y;
		if (x > b.x1) b.x1 = x;
		if (y > b.y1) b.y1 = y;
	}
	return b;
}

/** SVG path data for a set of rings (M … Z per ring), with `digits` decimals. */
export function ringsPath(polys: Ring[][], digits = 2): string {
	const f = (n: number) => n.toFixed(digits);
	let d = '';
	for (const poly of polys) {
		for (const ring of poly) {
			if (ring.pts.length === 0) continue;
			d += `M${f(ring.pts[0][0])},${f(ring.pts[0][1])}`;
			for (let i = 1; i < ring.pts.length; i++) d += `L${f(ring.pts[i][0])},${f(ring.pts[i][1])}`;
			d += 'Z';
		}
	}
	return d;
}
