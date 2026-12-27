import { describe, expect, it } from 'vitest';
import { GET } from './+server';

const event = (path: string) => ({
	params: { path },
	fetch: async (url: string) => {
		if (url === '/atlas.json') {
			const atlas = await import('../../../../../static/atlas.json');
			return new Response(JSON.stringify(atlas.default));
		}
		throw new Error(`unexpected fetch: ${url}`);
		}
}) as never;

describe('open-data endpoint contract', () => {
	it('returns catalog JSON with the expected content type', async () => {
		const response = await GET(event('index.json'));
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toContain('application/json');
		expect((await response.json()).datasets).toHaveLength(9);
	});

	it('returns filtered CSV with stable headers', async () => {
		const response = await GET(event('coverage/specialty-44.csv'));
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toContain('text/csv');
		expect((await response.text()).split('\r\n')[0]).toContain('prefectureId');
	});
});
