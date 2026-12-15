/** SIREK - Service formasi & lowongan. */
import { supabase, run } from '../supabase.js';

export async function listFormations({ includeAll = false } = {}) {
  let s = supabase().from('formations').select('*').order('created_at', { ascending: false });
  if (!includeAll) s = s.eq('status', 'open');
  return run(s);
}

export async function listFormationsPaginated(page, perPage) {
  const s = supabase().from('formations').select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * perPage, page * perPage - 1);
  const { data, count, error } = await s;
  if (error) throw new Error(error.message);
  return { rows: data || [], total: count || 0 };
}

export async function getFormation(id) {
  const rows = await run(supabase().from('formations').select('*').eq('id', id).limit(1));
  return rows?.[0] || null;
}

export async function getRequirements(formationId) {
  return run(supabase().from('formation_requirements').select('*').eq('formation_id', formationId).order('sort_order'));
}

export async function createFormation(payload) {
  return run(supabase().from('formations').insert(payload).select().single());
}

export async function updateFormation(id, payload) {
  return run(supabase().from('formations').update(payload).eq('id', id).select().single());
}

export async function setRequirements(formationId, items) {
  await run(supabase().from('formation_requirements').delete().eq('formation_id', formationId));
  if (items?.length) {
    return run(supabase().from('formation_requirements')
      .insert(items.map((r, i) => ({ formation_id: formationId, requirement: r.text, is_special: !!r.is_special, sort_order: i }))));
  }
  return [];
}

export async function formationOptions() {
  const rows = await run(supabase().from('formations').select('id, code, name, unit_placement, profession, quota').order('code'));
  return rows || [];
}
