/** SIREK - Service profil, biodata (autosave), dan manajemen akun. */
import { supabase, run } from '../supabase.js';

/* ---------- biodata pelamar ---------- */
export async function myBiodata() {
  const rows = await run(supabase().from('applicant_biodata').select('*').limit(1));
  return rows?.[0] || null;
}

export async function saveBiodata(payload) {
  return run(supabase().from('applicant_biodata').upsert(payload).select().single());
}

export async function updateProfile(payload) {
  const uid = (await supabase().auth.getUser()).data.user.id;
  return run(supabase().from('profiles').update(payload).eq('id', uid).select().single());
}

export async function markProfileComplete() {
  const uid = (await supabase().auth.getUser()).data.user.id;
  return run(supabase().from('applicants').update({ is_profile_complete: true }).eq('id', uid));
}

/* ---------- tim: manajemen akun ---------- */
export async function listAccounts(page, perPage, { role = '', search = '' } = {}) {
  let s = supabase().from('profiles').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  if (role) s = s.eq('role', role);
  if (search) s = s.or(`full_name.ilike.%${search}%,email.ilike.%${search}%`);
  s = s.range((page - 1) * perPage, page * perPage - 1);
  const { data, count, error } = await s;
  if (error) throw new Error(error.message);
  return { rows: data || [], total: count || 0 };
}

export async function setUserRole(userId, role) {
  return run(supabase().rpc('set_user_role', { p_user_id: userId, p_role: role }));
}

export async function setUserActive(userId, active) {
  return run(supabase().rpc('set_user_active', { p_user_id: userId, p_active: active }));
}

export async function sendPasswordReset(email) {
  const { error } = await supabase().auth.resetPasswordForEmail(email);
  if (error) throw new Error(error.message);
  return true;
}

/* ---------- penguji/pewawancara registry ---------- */
export async function listExaminers() {
  return run(supabase().from('profiles').select('id, full_name, email, examiners (employee_no, expertise, is_active)').eq('role', 'examiner'));
}

export async function listInterviewers() {
  return run(supabase().from('profiles').select('id, full_name, email, interviewers (employee_no, expertise, is_active)').eq('role', 'interviewer'));
}
