import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';

export const isSupabaseConfigured =
	supabaseUrl.length > 0 &&
	supabasePublishableKey.length > 0 &&
	!supabaseUrl.includes('your-project-ref') &&
	!supabasePublishableKey.includes('your_key_here');

export const supabase: SupabaseClient | null = isSupabaseConfigured
	? createClient(supabaseUrl, supabasePublishableKey, {
			auth: {
				persistSession: true,
				autoRefreshToken: true,
				detectSessionInUrl: true,
			},
		})
	: null;
