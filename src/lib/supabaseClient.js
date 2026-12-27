import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && anonKey && !url.includes('YOUR-PROJECT'));
export const supabase = isConfigured ? createClient(url, anonKey, {
  auth: {
    persistSession: true,        // stay logged in on this phone/browser
    autoRefreshToken: true,      // renew the login automatically before it expires
    detectSessionInUrl: true,
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
  },
}) : null;
export const BUCKET = 'client-files';
