/**
 * SIREK - Autentikasi & guard peran.
 * Supabase Auth; peran dari tabel profiles (RBAC). Sesi dipersist di device
 * oleh supabase-js (bukan sebagai "database", hanya sesi login).
 *
 * Penyempurnaan (v2):
 * - Registrasi pelamar TANPA verifikasi email: akun langsung aktif, profil
 *   dibuat otomatis (trigger), role otomatis 'applicant', langsung login.
 * - Ganti password mandiri (menu "Ganti Password") via Supabase Auth.
 * - Penanda must_change_password (hasil reset oleh admin) divalidasi di sini.
 * - Status akun active/inactive/suspended divalidasi saat login.
 */
import { supabase, configured, run, errMessage } from './supabase.js';
import { adminApi } from './admin-api.js';

let cachedProfile = null;
let cachedUnits = null;          // null = belum dimuat / superadmin (tak dibatasi)
let unitsLoaded = false;

export function setProfile(p) { cachedProfile = p; }
export function getProfile() { return cachedProfile; }

/**
 * Unit penugasan akun (team/examiner/interviewer) dari tabel user_units.
 * Superadmin tidak dibatasi unit (return null). Pelamar selalu array kosong.
 */
export async function getUnits(force = false) {
  if (unitsLoaded && !force) return cachedUnits;
  unitsLoaded = true;
  try {
    const profile = cachedProfile || (await loadProfile());
    if (!profile) { cachedUnits = []; return cachedUnits; }
    if (profile.role === 'superadmin') { cachedUnits = null; return null; }
    if (profile.role === 'applicant') { cachedUnits = []; return cachedUnits; }
    const rows = await run(supabase().from('user_units').select('unit_name').eq('user_id', profile.id));
    cachedUnits = (rows || []).map((r) => r.unit_name).sort((a, b) => a.localeCompare(b, 'id'));
    return cachedUnits;
  } catch {
    cachedUnits = [];
    return cachedUnits;
  }
}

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

/** Ambil profil terkini dari DB (role, is_active, account_status). */
export async function loadProfile() {
  const session = await getSession();
  if (!session) return null;
  const rows = await run(
    supabase().from('profiles').select('id, email, full_name, role, phone, is_active, account_status').eq('id', session.user.id).limit(1)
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

/** Penanda wajib ganti password (dipasang server saat reset oleh admin). */
export async function mustChangePassword() {
  try {
    const session = await getSession();
    return session?.user?.user_metadata?.must_change_password === true;
  } catch { return false; }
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
  // Akun nonaktif ditolak; akun ditangguhkan boleh masuk namun tanpa aktivitas.
  if (profile.account_status === 'inactive' || profile.is_active === false) {
    await s.auth.signOut();
    throw new Error('Akun Anda dinonaktifkan. Hubungi panitia rekrutmen.');
  }
  await touchLogin();
  await run(supabase().rpc('write_log', { p_action: 'login', p_entity: 'auth' })).catch(() => {});
  return profile;
}

/**
 * Registrasi pelamar: hanya email + password, TANPA verifikasi email,
 * akun langsung aktif, role otomatis 'applicant' (trigger handle_new_user).
 * Berlapis tiga agar selalu berhasil tanpa verifikasi email:
 *   1) trigger DB auto-confirm (migration_auth_upgrade.sql) - utama;
 *   2) konfigurasi "Confirm email" nonaktif di Supabase Dashboard;
 *   3) jembatan Admin API (Apps Script) sebagai cadangan.
 */
export async function register(email, password) {
  const s = supabase();
  email = email.trim().toLowerCase();

  const { data, error } = await s.auth.signUp({
    email,
    password,
    options: { data: { full_name: email.split('@')[0] } }
  });
  if (error) throw new Error(prettyAuthError(error.message));
  if (!data.user) throw new Error('Registrasi gagal. Coba beberapa saat lagi.');

  // Sesi tersedia = konfirmasi email nonaktif di project -> langsung masuk.
  if (data.session) return data;

  // Trigger DB auto-confirm telah mengonfirmasi akun -> login langsung berhasil.
  try {
    await login(email, password);
    return data;
  } catch { /* belum terkonfirmasi -> coba jembatan Admin API */ }

  // Cadangan: konfirmasi otomatis via jembatan Admin API (Apps Script).
  try {
    await adminApi('admin_confirm_email', { user_id: data.user.id });
  } catch (e) {
    throw new Error('Akun dibuat namun verifikasi otomatis gagal: ' + e.message);
  }
  return data;
}

/** Ganti password mandiri: verifikasi password lama, lalu perbarui di Supabase Auth. */
export async function changeOwnPassword(currentPassword, newPassword) {
  const s = supabase();
  const session = await getSession();
  const email = session?.user?.email;
  if (!email) throw new Error('Sesi berakhir. Login ulang.');

  // verifikasi identitas: password lama harus benar
  const { error: reErr } = await s.auth.signInWithPassword({ email, password: currentPassword });
  if (reErr) throw new Error('Password lama tidak benar.');

  const { error } = await s.auth.updateUser({
    password: newPassword,
    data: { must_change_password: false }
  });
  if (error) throw new Error(prettyAuthError(error.message));
  await run(supabase().rpc('write_log', { p_action: 'change_own_password', p_entity: 'auth' })).catch(() => {});
  return true;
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
  if (/banned/i.test(msg)) return 'Akun dinonaktifkan. Hubungi panitia rekrutmen.';
  if (/password/i.test(msg) && /at least|should be/i.test(msg)) return 'Password minimal 6 karakter.';
  return msg;
}
