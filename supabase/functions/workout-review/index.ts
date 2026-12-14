import { review } from './review.ts';

Deno.serve((request) =>
	review(request, {
		url: Deno.env.get('SUPABASE_URL'),
		key: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
		token: Deno.env.get('IRONLOG_REVIEW_TOKEN'),
		owner: Deno.env.get('IRONLOG_OWNER_ID'),
	})
);
