/**
 * SIREK - Klien Supabase + helper query standar.
 * Menggunakan @supabase/supabase-js v2 (CDN). Satu-satunya database: Supabase.
 */
import { CONFIG, isConfigured } from './config.js';

let client = null;

export function supabase() {
  if (!isConfigured()) {
    throw new Error('SETUP: Konfigurasi Supabase belum diisi di js/config.js');
  }
  if (!client) {
    client = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }
  return client;
}

export function configured() { return isConfigured(); }

/** Normalisasi error Supabase jadi pesan ramah pengguna. */
export function errMessage(e) {
  if (!e) return 'Terjadi kesalahan.';
  if (typeof e === 'string') return e;
  let msg = e.message || e.error_description || e.error || 'Terjadi kesalahan.';
  if (String(msg).startsWith('SETUP:')) return msg;
  if (/duplicate key/i.test(msg)) return 'Data sudah ada (duplikat).';
  if (/row-level security/i.test(msg)) return 'Anda tidak memiliki izin untuk aksi ini.';
  if (/JWT|expired/i.test(msg)) return 'Sesi berakhir. Silakan login ulang.';
  return msg;
}

/** Wrapper query supabase yang melempar error agar mudah ditangkap UI. */
export async function run(promise) {
  const { data, error } = await promise;
  if (error) throw new Error(errMessage(error));
  return data;
}

export const q = {
  select: (table, cols = '*', opts = {}) => {
    let s = supabase().from(table).select(cols, opts);
    return s;
  }
};
