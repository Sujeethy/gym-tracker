import { describe, expect, it } from 'vitest';
import { validateSupabaseConfig } from '../supabase';

describe('validateSupabaseConfig', () => {
	it('accepts valid https Supabase URL and publishable key', () => {
		const res = validateSupabaseConfig(
			'https://abcxyz.supabase.co/',
			'sb_publishable_1234567890'
		);
		expect(res).toEqual({
			ok: true,
			url: 'https://abcxyz.supabase.co',
			key: 'sb_publishable_1234567890',
		});
	});

	it('rejects secret/service_role keys and non-https URLs', () => {
		const secretRes = validateSupabaseConfig(
			'https://abcxyz.supabase.co',
			'sb_secret_should_never_be_in_browser'
		);
		expect(secretRes.ok).toBe(false);

		const roleRes = validateSupabaseConfig(
			'https://abcxyz.supabase.co',
			'my_service_role_key'
		);
		expect(roleRes.ok).toBe(false);

		const httpRes = validateSupabaseConfig(
			'http://abcxyz.supabase.co',
			'sb_publishable_123'
		);
		expect(httpRes.ok).toBe(false);
	});
});
