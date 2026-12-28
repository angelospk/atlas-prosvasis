import type { AtlasReport, HistoryProviders } from './types';
import { SECTORS } from './types';

const sectors = new Set<string>(SECTORS);
const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const publicSectors = new Set(['esy', 'pfy']);

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

/** Return data contract problems without changing how the page handles a bad response. */
export function atlasValidationErrors(value: unknown): string[] {
	const errors: string[] = [];
	if (!isRecord(value)) return ['atlas must be an object'];
	for (const key of ['scan', 'prefectures', 'specialties', 'providers', 'cells', 'scans', 'history', 'pinIssues', 'findings']) {
		if (!(key in value)) errors.push(`atlas.${key} is missing`);
	}
	if (!isRecord(value.scan)) errors.push('atlas.scan must be an object');
	if (!Array.isArray(value.prefectures) || value.prefectures.length === 0) errors.push('atlas.prefectures must be a non-empty array');
	if (!Array.isArray(value.specialties) || value.specialties.length === 0) errors.push('atlas.specialties must be a non-empty array');
	if (!Array.isArray(value.providers)) errors.push('atlas.providers must be an array');
	if (!Array.isArray(value.cells)) errors.push('atlas.cells must be an array');
	if (!Array.isArray(value.scans)) errors.push('atlas.scans must be an array');
	for (const key of ['history', 'pinIssues', 'findings']) if (!Array.isArray(value[key])) errors.push(`atlas.${key} must be an array`);
	if (!hasFiniteNumber(value.populationYear)) errors.push('atlas.populationYear must be a number');
	if (!hasFiniteNumber(value.distanceFlagKm) || value.distanceFlagKm < 0) errors.push('atlas.distanceFlagKm must be a non-negative number');

	const prefectureIds = new Set<number>();
	if (Array.isArray(value.prefectures)) {
		for (const [index, pref] of value.prefectures.entries()) {
			if (!isRecord(pref) || !hasFiniteNumber(pref.id) || typeof pref.name !== 'string' || !hasFiniteNumber(pref.population)) {
				errors.push(`atlas.prefectures[${index}] has invalid id, name or population`);
				continue;
			}
			if (prefectureIds.has(pref.id)) errors.push(`atlas.prefectures has duplicate id ${pref.id}`);
			prefectureIds.add(pref.id);
		}
	}

	const specialtyIds = new Set<number>();
	if (Array.isArray(value.specialties)) {
		for (const [index, specialty] of value.specialties.entries()) {
			if (!isRecord(specialty) || !hasFiniteNumber(specialty.id) || typeof specialty.name !== 'string') {
				errors.push(`atlas.specialties[${index}] has invalid id or name`);
				continue;
			}
			if (specialtyIds.has(specialty.id)) errors.push(`atlas.specialties has duplicate id ${specialty.id}`);
			specialtyIds.add(specialty.id);
		}
	}

	if (Array.isArray(value.providers)) {
		for (const [index, provider] of value.providers.entries()) {
			if (!isRecord(provider) || typeof provider.id !== 'string' || !sectors.has(String(provider.sector))) {
				errors.push(`atlas.providers[${index}] has invalid id or sector`);
				continue;
			}
			// Private and EOPYY records are used only for aggregate counts and distances.
			// Their stable anonymous id and city-centre position are not a public identity.
			// Names and addresses would be a direct leak, so reject them at the data boundary.
			if ((provider.sector === 'private' || provider.sector === 'eopyy') && (provider.name !== '' || provider.address !== '')) {
				errors.push(`atlas.providers[${index}] exposes a private or EOPYY name/address`);
			}
		}
	}

	const checkPublicChangeItems = (items: unknown, path: string) => {
		if (!Array.isArray(items)) return;
		for (const [index, item] of items.entries()) {
			if (isRecord(item) && typeof item.sector === 'string' && !publicSectors.has(item.sector)) {
				errors.push(`${path}[${index}] exposes a private or EOPYY change`);
			}
		}
	};
	if (Array.isArray(value.history)) {
		for (const [index, delta] of value.history.entries()) {
			if (isRecord(delta)) {
				checkPublicChangeItems(delta.addedItems, `atlas.history[${index}].addedItems`);
				checkPublicChangeItems(delta.removedItems, `atlas.history[${index}].removedItems`);
			}
		}
	}
	checkPublicChangeItems(value.pinIssues, 'atlas.pinIssues');

	if (Array.isArray(value.cells)) {
		for (const [index, cell] of value.cells.entries()) {
			if (!isRecord(cell) || !hasFiniteNumber(cell.prefectureId) || !hasFiniteNumber(cell.specialtyId) || !isRecord(cell.counts)) {
				errors.push(`atlas.cells[${index}] has invalid prefecture, specialty or counts`);
				continue;
			}
			if (!prefectureIds.has(cell.prefectureId)) errors.push(`atlas.cells[${index}] references unknown prefecture ${cell.prefectureId}`);
			if (!specialtyIds.has(cell.specialtyId)) errors.push(`atlas.cells[${index}] references unknown specialty ${cell.specialtyId}`);
			for (const sector of SECTORS) if (!hasFiniteNumber(cell.counts[sector])) errors.push(`atlas.cells[${index}].counts.${sector} must be a number`);
		}
	}

	return errors;
}

/** Validate the separately loaded frozen-scan file. */
export function historyValidationErrors(value: unknown, providerIds?: ReadonlySet<string>, publicProviderIds?: ReadonlySet<string>): string[] {
	const errors: string[] = [];
	if (!isRecord(value)) return ['history must be an object'];
	if (typeof value.asOf !== 'string' || !isoDate.test(value.asOf)) errors.push('history.asOf must be an ISO date');
	if (!hasFiniteNumber(value.windowDays) || value.windowDays <= 0) errors.push('history.windowDays must be positive');
	if (!Array.isArray(value.scans) || value.scans.length === 0 || value.scans.some((scan) => typeof scan !== 'string' || !isoDate.test(scan))) {
		errors.push('history.scans must contain ISO dates');
	}
	if (!Array.isArray(value.failed)) errors.push('history.failed must be an array');
	if (!isRecord(value.providers)) errors.push('history.providers must be an object');
	if (Array.isArray(value.scans) && isRecord(value.providers)) {
		const scans = new Set(value.scans as string[]);
		for (const [scan, observations] of Object.entries(value.providers)) {
			if (!scans.has(scan) || !isRecord(observations)) {
				errors.push(`history.providers.${scan} must be a scan object`);
				continue;
			}
			for (const [providerId, entries] of Object.entries(observations)) {
				if (providerIds && !providerIds.has(providerId)) errors.push(`history.providers.${scan}.${providerId} is not in atlas.providers`);
				if (publicProviderIds && !publicProviderIds.has(providerId)) errors.push(`history.providers.${scan}.${providerId} is not a public provider`);
				if (!Array.isArray(entries)) {
					errors.push(`history.providers.${scan}.${providerId} must be an array`);
					continue;
				}
				for (const [index, entry] of entries.entries()) {
					if (!Array.isArray(entry) || (entry.length !== 1 && entry.length !== 2) || !Number.isInteger(entry[0]) || (entry.length === 2 && (typeof entry[1] !== 'string' || !isoDate.test(entry[1])))) {
						errors.push(`history.providers.${scan}.${providerId}[${index}] has invalid specialty/date tuple`);
					}
				}
			}
		}
	}
	return errors;
}

export function assertAtlasReport(value: unknown): asserts value is AtlasReport {
	const errors = atlasValidationErrors(value);
	if (errors.length) throw new Error(`Invalid atlas.json\n${errors.join('\n')}`);
}

export function assertHistoryProviders(value: unknown): asserts value is HistoryProviders {
	const errors = historyValidationErrors(value);
	if (errors.length) throw new Error(`Invalid history.json\n${errors.join('\n')}`);
}
