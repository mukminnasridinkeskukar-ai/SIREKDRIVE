/**
 * SIREK - Autentikasi & guard peran.
 * Supabase Auth; peran dari tabel profiles (RBAC). Sesi dipersist di device
 * oleh supabase-js (bukan sebagai "database", hanya sesi login).
 */
import { supabase, configured, run, errMessage } from './supabase.js';

let cachedProfile = null;

export function setProfile(p) { cachedProfile = p; }
export function getProfile() { return cachedProfile; }

export async function getSession() {
  if (!configured()) return null;
  const s = supabase();
  const { data } = await s.auth.getSession();
  return data.session || null;
}

export async function currentUserId() {
  const session = await getSession();
  return session?.user?.id || null;
}

/** Ambil profil terkini dari DB (role, is_active). */
export async function loadProfile() {
  const session = await getSession();
  if (!session) return null;
  const rows = await run(
    supabase().from('profiles').select('id, email, full_name, role, phone, is_active').eq('id', session.user.id).limit(1)
  );
  const profile = rows?.[0] || null;
  setProfile(profile);
  return profile;
}

/** Perbarui last_login (best effort). */
export async function touchLogin() {
  try {
    const session = await getSession();
    if (session) {
      await supabase().from('profiles').update({ last_login_at: new Date().toISOString() }).eq('id', session.user.id);
    }
  } catch { /* diamkan */ }
}

export async function login(email, password) {
  const s = supabase();
  const { data, error } = await s.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw new Error(prettyAuthError(error.message));
  const profile = await loadProfile();
  if (!profile) {
    await s.auth.signOut();
    throw new Error('Profil pengguna belum tersedia. Coba lagi beberapa saat.');
  }
  if (!profile.is_active) {
    await s.auth.signOut();
    throw new Error('Akun Anda dinonaktifkan. Hubungi panitia rekrutmen.');
  }
  await touchLogin();
  await run(supabase().rpc('write_log', { p_action: 'login', p_entity: 'auth' }));
  return profile;
}

export async function register(email, password, fullName, phone) {
  const s = supabase();
  const { data, error } = await s.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { data: { full_name: fullName } }
  });
  if (error) throw new Error(prettyAuthError(error.message));
  // trigger handle_new_user membuat profiles + applicants.
  // tunggu sebentar lalu isi data ringan.
  await new Promise((r) => setTimeout(r, 1200));
  try {
    await s.from('profiles').update({ full_name: fullName, phone: phone || null }).eq('id', data.user.id);
    await s.from('applicants').update({ full_name: fullName, phone: phone || null }).eq('id', data.user.id);
  } catch { /* RLS/latensi: diisi ulang saat login pertama */ }
  return data;
}

export async function logout() {
  try {
    await run(supabase().rpc('write_log', { p_action: 'logout', p_entity: 'auth' }));
  } catch { /* diamkan */ }
  setProfile(null);
  await supabase().auth.signOut();
}

export async function requestPasswordReset(email) {
  const { error } = await supabase().auth.resetPasswordForEmail(email.trim().toLowerCase());
  if (error) throw new Error(errMessage(error));
  return true;
}

function prettyAuthError(msg) {
  if (/invalid login credentials/i.test(msg)) return 'Email atau password salah.';
  if (/email not confirmed/i.test(msg)) return 'Email belum dikonfirmasi. Cek kotak masuk Anda.';
  if (/user already registered/i.test(msg)) return 'Email sudah terdaftar. Silakan login.';
  if (/rate limit/i.test(msg)) return 'Terlalu banyak percobaan. Tunggu beberapa menit.';
  if (/password/i.test(msg) && /at least|should be/i.test(msg)) return 'Password minimal 6 karakter.';
  return msg;
}
