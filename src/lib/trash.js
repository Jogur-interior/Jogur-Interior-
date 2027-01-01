import { supabase } from './supabaseClient';
import { uid } from './utils';

// Admin-only recycle bin stored on the oldest Admin profile: permissions.deleted_items
export function adminProfileOf(profiles) {
  return [...(profiles || [])].filter((x) => x.is_admin)
    .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0))[0];
}
export async function saveDeletedItems(profiles, next) {
  const admin = adminProfileOf(profiles);
  if (!admin) return;
  const { data: latest } = await supabase.from('profiles').select('permissions').eq('id', admin.id).single();
  await supabase.from('profiles').update({
    permissions: { ...(latest?.permissions || admin.permissions || {}), deleted_items: next },
  }).eq('id', admin.id);
}
export async function moveToDeleted(profiles, entries) {
  if (!entries?.length) return;
  const admin = adminProfileOf(profiles);
  const { data: latest } = admin ? await supabase.from('profiles').select('permissions').eq('id', admin.id).single() : { data: null };
  const current = latest?.permissions?.deleted_items || admin?.permissions?.deleted_items || [];
  const stamped = entries.map((e) => ({
    id: uid(), deleted_by: window.__actor || 'Team member',
    deleted_at: new Date().toISOString(), ...e,
  }));
  await saveDeletedItems(profiles, [...stamped, ...current]);
}
