/**
 * SIREK - Klien jembatan Supabase Admin API via Google Apps Script.
 * Operasi sensitif (reset password, buat akun, ubah email/status, hapus akun)
 * dieksekusi server-side oleh Apps Script yang memegang service role key.
 * Frontend HANYA mengirim action + parameter; service key tidak pernah di sini.
 */
import { CONFIG } from './config.js';

function scriptUrl() {
  if (!CONFIG.APPS_SCRIPT_URL || CONFIG.APPS_SCRIPT_URL.startsWith('ISI_')) {
    throw new Error('SETUP: URL Google Apps Script belum diisi di js/config.js (APPS_SCRIPT_URL).');
  }
  return CONFIG.APPS_SCRIPT_URL;
}

async function accessToken() {
  const { supabase } = await import('./supabase.js');
  const { data } = await supabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sesi berakhir. Login ulang.');
  return token;
}

/**
 * Panggil action admin di Apps Script.
 * @param {string} action  admin_reset_password | admin_create_account |
 *                         admin_update_email | admin_set_status |
 *                         admin_delete_user | admin_confirm_email
 * @param {Object} params  parameter tambahan
 */
export async function adminApi(action, params = {}) {
  const token = await accessToken();
  const body = new URLSearchParams({ action, token, ...params });
  let resp;
  try {
    resp = await fetch(scriptUrl(), { method: 'POST', body });
  } catch {
    throw new Error('Tidak dapat menghubungi server administrasi (Apps Script). Periksa koneksi / URL APPS_SCRIPT_URL.');
  }
  const out = await resp.json();
  if (!out.ok) throw new Error(out.error || 'Aksi administrasi gagal di server.');
  return out;
}
