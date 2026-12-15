/** SIREK - Service profil, biodata (autosave), dan manajemen akun. */
import { supabase, run } from '../supabase.js';
import { adminApi } from '../admin-api.js';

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

/* ---------- tim: manajemen akun (halaman Akun Pelamar - kompatibilitas) ---------- */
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

/* ---------- manajemen pengguna terpusat (menu Manajemen Pengguna) ---------- */

/**
 * Daftar seluruh akun dengan pencarian & filter lengkap:
 * search (nama/email), role, status akun, rentang tanggal registrasi.
 */
export async function listAllUsers(page, perPage, { search = '', role = '', status = '', dateFrom = '', dateTo = '' } = {}) {
  let s = supabase().from('profiles').select('*, user_units(unit_name)', { count: 'exact' })
    .order('created_at', { ascending: false });
  if (role) s = s.eq('role', role);
  if (status) s = s.eq('account_status', status);
  if (search) s = s.or(`full_name.ilike.%${search}%,email.ilike.%${search}%`);
  if (dateFrom) s = s.gte('created_at', `${dateFrom}T00:00:00Z`);
  if (dateTo) s = s.lte('created_at', `${dateTo}T23:59:59Z`);
  s = s.range((page - 1) * perPage, page * perPage - 1);
  const { data, count, error } = await s;
  if (error) throw new Error(error.message);
  return { rows: data || [], total: count || 0 };
}

/** Detail satu akun (untuk modal Detail). */
export async function getUserDetail(userId) {
  const rows = await run(supabase().from('profiles').select('*').eq('id', userId).limit(1));
  return rows?.[0] || null;
}

/** Riwayat aktivitas satu akun (sebagai pelaku atau objek tindakan). */
export async function userActivity(userId, limit = 50) {
  return run(supabase().rpc('get_user_activity', { p_user_id: userId, p_limit: limit }));
}

/** Ubah peran akun (applicant/team/examiner/interviewer/superadmin). */
export async function changeUserRole(userId, role) {
  return run(supabase().rpc('set_user_role', { p_user_id: userId, p_role: role }));
}

/** Status akun: active / inactive / suspended (dengan keterangan opsional). */
export async function setUserAccountStatus(userId, status, note = null) {
  return run(supabase().rpc('set_account_status', { p_user_id: userId, p_status: status, p_note: note }));
}

/** Edit data akun: nama lengkap & nomor HP (teraudit before/after). */
export async function updateUserDetails(userId, fullName, phone) {
  return run(supabase().rpc('admin_set_user_details', {
    p_user_id: userId, p_full_name: fullName || null, p_phone: phone || null
  }));
}

/** Reset password akun ke password sementara default (@sirek2026) via Admin API. */
export async function adminResetPassword(userId) {
  return adminApi('admin_reset_password', { user_id: userId });
}

/** Buat akun baru langsung aktif (tanpa verifikasi email) via Admin API. */
export async function adminCreateAccount({ email, password, full_name, role }) {
  return adminApi('admin_create_account', {
    email, password,
    full_name: full_name || '',
    role: role || 'applicant'
  });
}

/** Ubah email/username akun via Admin API (validasi unik oleh Supabase Auth). */
export async function adminUpdateEmail(userId, email) {
  return adminApi('admin_update_email', { user_id: userId, email });
}

/** Status akun via Admin API (ban/unban Supabase Auth + profil DB). */
export async function adminSetStatus(userId, status, note) {
  return adminApi('admin_set_status', { user_id: userId, status, note: note || '' });
}

/** Hapus akun permanen (khusus superadmin) via Admin API. */
export async function adminDeleteUser(userId) {
  return adminApi('admin_delete_user', { user_id: userId });
}

/* ---------- penguji/pewawancara registry ---------- */
export async function listExaminers() {
  return run(supabase().from('profiles').select('id, full_name, email, examiners (employee_no, expertise, is_active)').eq('role', 'examiner'));
}

export async function listInterviewers() {
  return run(supabase().from('profiles').select('id, full_name, email, interviewers (employee_no, expertise, is_active)').eq('role', 'interviewer'));
}

/* ---------- unit penugasan (unit-based access control) ---------- */

/** Daftar unit master dari tabel formasi (bukan daftar hardcode). */
export async function listMasterUnits() {
  return run(supabase().rpc('list_master_units'));
}

/** Unit penugasan satu akun (RPC: diri sendiri atau superadmin). */
export async function getUserUnits(userId) {
  return run(supabase().rpc('admin_get_user_units', { p_user_id: userId }));
}

/** Tetapkan unit penugasan akun (superadmin; maksimal 4, dari master unit). */
export async function setUserUnits(userId, units) {
  return run(supabase().rpc('admin_set_user_units', { p_user_id: userId, p_units: units || [] }));
}

/** Baca seluruh penugasan unit (halaman manajemen pengguna). */
export async function listAllUserUnits() {
  return run(supabase().from('user_units').select('user_id, unit_name'));
}
