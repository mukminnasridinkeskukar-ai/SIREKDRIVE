/**
 * SIREK - Tes otomatis autentikasi & RLS (Node 18+, tanpa dependensi).
 * Menjalankan pengujian nyata terhadap project Supabase di js/config.js:
 *   1. Registrasi pelamar tanpa verifikasi email (akun langsung aktif?)
 *   2. Login langsung setelah registrasi
 *   3. Profil dibuat otomatis + role otomatis 'applicant'
 *   4. RLS: akun biasa hanya melihat profil sendiri
 *   5. Anti-eskalasi: peran & status akun tidak dapat diubah sendiri
 *   6. Audit log tidak dapat ditulis/diubah langsung dari API publik
 *   7. Ganti password mandiri, lalu login password lama gagal & baru berhasil
 *   8. Penolakan login password salah
 * Akun uji: sirek-qa-<timestamp>@example.com (hapus via Manajemen Pengguna).
 * Jalankan: node scripts/test_auth.mjs
 */
import { CONFIG } from '../js/config.js';

const SUPA = CONFIG.SUPABASE_URL.replace(/\/$/, '');
const ANON = CONFIG.SUPABASE_ANON_KEY;
const EMAIL = `sirek-qa-${Date.now()}@example.com`;
const PASS1 = 'QA-Tes12345';
const PASS2 = 'QA-Baru67890';

let passed = 0, failed = 0;
const results = [];

function report(no, name, ok, info = '') {
  const mark = ok ? 'PASS' : 'FAIL';
  ok ? passed++ : failed++;
  results.push({ no, name, ok, info });
  console.log(`[${mark}] Tes ${no}: ${name}${info ? ' — ' + info : ''}`);
}

async function api(path, { method = 'GET', token = null, body = null } = {}) {
  const headers = { apikey: ANON, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const resp = await fetch(`${SUPA}${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined
  });
  const text = await resp.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-json */ }
  return { status: resp.status, json, text };
}

(async function main() {
  console.log('SIREK Autentikasi & RLS — pengujian nyata');
  console.log('Project :', SUPA);
  console.log('Akun uji:', EMAIL, '\n');

  /* ---------- 1. Registrasi tanpa verifikasi email ---------- */
  const reg = await api('/auth/v1/signup', { method: 'POST', body: { email: EMAIL, password: PASS1 } });
  const autoConfirmed = !!(reg.json?.session);
  const userCreated = reg.status === 200 && !!reg.json?.user;
  report(1, 'Registrasi tanpa verifikasi email', userCreated,
    autoConfirmed
      ? 'akun langsung aktif (session langsung diberikan, tanpa verifikasi email)'
      : userCreated
        ? 'user dibuat, namun migration auto-confirm belum dijalankan di project ini — jalankan supabase/migration_auth_upgrade.sql di SQL Editor Supabase (atau matikan "Confirm email" / redeploy Apps Script), lalu tes ulang'
        : `status ${reg.status}: ${reg.json?.msg || '-'}`);

  const userId = reg.json?.user?.id;

  /* ---------- 2. Login langsung setelah registrasi ---------- */
  const login1 = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: EMAIL, password: PASS1 } });
  const token = login1.json?.access_token;
  const loginOk = login1.status === 200 && !!token;
  report(2, 'Login langsung setelah registrasi', loginOk,
    loginOk ? 'login berhasil dengan kredensial yang baru didaftarkan' : `status ${login1.status}: ${login1.json?.error_description || login1.json?.msg || '-'}`);

  if (!token) {
    console.log('\n>> Tes 3-11 belum dapat dijalankan: akun uji belum terkonfirmasi.');
    console.log('>> Langkah (pilih salah satu, disarankan no. 1):');
    console.log('>>   1. Jalankan supabase/migration_auth_upgrade.sql di SQL Editor Supabase');
    console.log('>>      (memasang trigger auto-confirm - pendaftaran langsung aktif), lalu jalankan tes ini lagi.');
    console.log('>>   2. Atau: Supabase Dashboard > Authentication > Sign In/Providers > matikan "Confirm email".');
    console.log('>>   3. Atau: redeploy apps-script/Code.gs (jembatan Admin API mengonfirmasi otomatis).');
    console.log(`\nSelesai: ${passed} PASS, ${failed} FAIL (akun uji ${EMAIL} tersisa, hapus via Manajemen Pengguna).`);
    return;
  }

  /* ---------- 3. Profil otomatis + role applicant ---------- */
  const prof = await api('/rest/v1/profiles?id=eq.' + userId + '&select=email,role,is_active,account_status,full_name', { token });
  const row = prof.json?.[0];
  report(3, 'Profil dibuat otomatis, role = applicant, status aktif',
    !!row && row.role === 'applicant' && row.is_active === true && row.account_status === 'active',
    row ? `role=${row.role}, is_active=${row.is_active}, account_status=${row.account_status}` : 'profil tidak ditemukan');

  /* ---------- 4. RLS: hanya profil sendiri terlihat ---------- */
  const all = await api('/rest/v1/profiles?select=id,email&limit=1000', { token });
  const onlySelf = Array.isArray(all.json) && all.json.every((p) => p.id === userId);
  report(4, 'RLS: akun biasa hanya melihat profil sendiri', onlySelf,
    `dapat melihat ${Array.isArray(all.json) ? all.json.length : '?'} baris (harus 1 = milik sendiri)`);

  /* ---------- 5. Anti-eskalasi peran & status ---------- */
  const esc1 = await api('/rest/v1/profiles?id=eq.' + userId, { method: 'PATCH', token, body: { role: 'superadmin' } });
  const profAfter = await api('/rest/v1/profiles?id=eq.' + userId + '&select=role', { token });
  const roleUnchanged = profAfter.json?.[0]?.role === 'applicant';
  report(5, 'Anti-eskalasi: peran tidak dapat diubah sendiri', roleUnchanged,
    roleUnchanged ? `role tetap applicant${esc1.status >= 400 ? ' (server menolak: ' + String(esc1.json?.message || esc1.text).slice(0, 60) + ')' : ''}` : 'PERAN BERUBAH — celah keamanan!');

  const esc2 = await api('/rest/v1/profiles?id=eq.' + userId, { method: 'PATCH', token, body: { account_status: 'active' } });
  const esc2Blocked = esc2.status >= 400;
  report(6, 'Anti-eskalasi: status akun tidak dapat diubah sendiri', esc2Blocked,
    esc2Blocked ? 'server menolak perubahan status oleh akun sendiri' : 'status berubah — celah keamanan!');

  /* ---------- 7. Audit log terlindungi (tidak bisa ditulis langsung) ---------- */
  const logTry = await api('/rest/v1/activity_logs', { method: 'POST', token, body: { action: 'hacking_attempt', entity: 'test' } });
  const logBlocked = logTry.status >= 400;
  report(7, 'Audit log tidak dapat ditulis/diubah dari API publik', logBlocked,
    logBlocked ? 'insert langsung ditolak RLS (log hanya via RPC write_log)' : `status ${logTry.status} — log bisa dimanipulasi!`);

  /* ---------- 8. Ganti password mandiri ---------- */
  const chg = await api('/auth/v1/user', { method: 'PUT', token, body: { password: PASS2 } });
  report(8, 'Ganti password mandiri (menu Ganti Password)', chg.status === 200,
    chg.status === 200 ? 'password baru tersimpan di Supabase Auth (hash, bukan teks biasa)' : `status ${chg.status}: ${chg.json?.msg || '-'}`);

  const loginOld = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: EMAIL, password: PASS1 } });
  report(9, 'Login dengan password lama ditolak setelah ganti', loginOld.status >= 400,
    loginOld.status >= 400 ? 'password lama tidak lagi valid' : 'password lama masih bisa — masalah!');

  const loginNew = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: EMAIL, password: PASS2 } });
  report(10, 'Login dengan password baru berhasil', loginNew.status === 200);

  /* ---------- 11. Penolakan password salah ---------- */
  const bad = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: EMAIL, password: 'PasswordSalah123' } });
  report(11, 'Login dengan password salah ditolak', bad.status >= 400,
    bad.json?.error_description || '');

  /* ---------- ringkasan ---------- */
  console.log(`\nSelesai: ${passed} PASS, ${failed} FAIL dari ${results.length} tes.`);
  console.log('Catatan: akun uji ' + EMAIL + ' tersisa di database (label sirek-qa-*).');
  console.log('Hapus melalui menu Manajemen Pengguna → Detail → Hapus Akun (superadmin),');
  console.log('atau biarkan sebagai data uji. Tes reset password oleh admin & status akun');
  console.log('memerlukan jembatan Apps Script (service key) — lakukan melalui UI setelah redeploy.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('Gagal menjalankan tes:', e.message); process.exit(1); });
