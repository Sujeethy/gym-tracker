type Config = { url?: string; key?: string; token?: string; owner?: string };

export async function review(request: Request, config: Config) {
	const { url, key, token, owner } = config;
	if (request.method !== 'GET') return new Response(null, { status: 405 });
	if (!url || !key || !token || token.length < 32 || !owner)
		return new Response(null, { status: 503 });
	const auth = request.headers.get('Authorization') ?? '';
	const hash = async (value: string) =>
		new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
	const [expected, received] = await Promise.all([hash('Bearer ' + token), hash(auth)]);
	if (expected.reduce((diff, n, i) => diff | (n ^ received[i]), 0))
		return new Response(null, { status: 401 });
	const params = new URL(request.url).searchParams;
	const days = Number(params.get('days') ?? 28);
	if (
		Array.from(params.keys()).some((k) => k !== 'days') ||
		!Number.isInteger(days) ||
		days < 1 ||
		days > 90
	)
		return new Response(null, { status: 400 });
	try {
		const response = await fetch(url + '/rest/v1/rpc/ironlog_review', {
			method: 'POST',
			headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
			body: JSON.stringify({ owner_id: owner, days }),
		});
		if (response.ok)
			return Response.json(await response.json(), { headers: { 'Cache-Control': 'no-store' } });
	} catch {
		/* Never return upstream errors or secrets. */
	}
	return new Response(null, { status: 502 });
}
