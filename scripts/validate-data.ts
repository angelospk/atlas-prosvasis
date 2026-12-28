import { readFile } from 'node:fs/promises';
import { atlasValidationErrors, historyValidationErrors } from '../src/lib/atlas/validate';

const files = [
	['static/atlas.json', atlasValidationErrors],
	['static/history.json', historyValidationErrors]
] as const;

let failed = false;
for (const [file, validate] of files) {
	const value = JSON.parse(await readFile(file, 'utf8')) as unknown;
	const atlas = file === 'static/history.json' ? JSON.parse(await readFile('static/atlas.json', 'utf8')) as { providers?: { id?: unknown; sector?: unknown }[] } : null;
	const providerIds = atlas?.providers ? new Set(atlas.providers.flatMap((provider) => typeof provider.id === 'string' ? [provider.id] : [])) : undefined;
	const publicProviderIds = atlas?.providers ? new Set(atlas.providers.flatMap((provider) => typeof provider.id === 'string' && (provider.sector === 'esy' || provider.sector === 'pfy') ? [provider.id] : [])) : undefined;
	const errors = validate(value, providerIds, publicProviderIds);
	if (errors.length) {
		failed = true;
		console.error(`${file}: ${errors.length} error(s)`);
		for (const error of errors.slice(0, 20)) console.error(`  - ${error}`);
	} else {
		console.log(`${file}: valid`);
	}
}
if (failed) process.exit(1);
