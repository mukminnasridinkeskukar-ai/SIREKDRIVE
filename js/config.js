/**
 * ============================================================
 *  SIREK - KONFIGURASI TERPUSAT
 *  Dinas Kesehatan Kabupaten Kutai Kartanegara
 * ============================================================
 *  SATU-SATUNYA file yang perlu diubah saat deployment.
 *  Jangan pernah menaruh SERVICE ROLE KEY di file ini.
 *  Service role key hanya disimpan di Google Apps Script
 *  (Script Properties) sebagai layanan server-side.
 * ============================================================
 */

export const CONFIG = {
  /* ------------------------------------------------------------------
   * 1) SUPABASE  (isi sesuai project Anda di https://supabase.com)
   *    Dashboard Supabase > Settings > API
   * ------------------------------------------------------------------ */
  SUPABASE_URL: 'https://qtgrgczgggapitfnqhat.supabase.co', // contoh: https://abcdefgh.supabase.co
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF0Z3JnY3pnZ2dhcGl0Zm5xaGF0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTczNDE1MzIsImV4cCI6MjExMjkxNzUzMn0.HG2zl4JYCjSEDOBmLsQA3tv8PHCgdWYeRyfDbLMXy3M',

  /* ------------------------------------------------------------------
   * 2) GOOGLE APPS SCRIPT (proxy penyimpanan dokumen ke Google Drive)
   *    Deploy Apps Script (apps-script/Code.gs) sebagai Web App
   *    akses "Anyone", lalu tempel URL /exec di sini.
   * ------------------------------------------------------------------ */
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbz3F4kTsOE3YA5pPza87M0yEKhJkiVh7tF25ZBQeil8esR0e_FCVQE1WUFqox8ne3LDFA/exec',

  /* ------------------------------------------------------------------
   * 3) IDENTITAS PLATFORM
   * ------------------------------------------------------------------ */
  APP_NAME: 'SIREK',
  APP_LONG_NAME: 'Sistem Rekrutmen SDM Kesehatan',
  AGENCY: 'Dinas Kesehatan Kabupaten Kutai Kartanegara',
  REGION: 'Kabupaten Kutai Kartanegara',

  /* ------------------------------------------------------------------
   * 4) PENGATURAN TEKNIS FRONTEND
   * ------------------------------------------------------------------ */
  UPLOAD_MAX_MB: 5, // ukuran maksimum dokumen per file (MB)
  UPLOAD_ALLOWED_MIME: [
    'application/pdf',
    'image/jpeg',
    'image/png',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ],
  CBT_AUTOSAVE_SECONDS: 15,      // interval autosave jawaban CBT
  BIODATA_AUTOSAVE_MS: 1500,     // debounce autosave biodata
  TABLE_PER_PAGE: 10,            // default pagination tabel
  SESSION_CHECK_MS: 60 * 1000    // interval cek sesi auth
};

/** Cek apakah konfigurasi sudah diisi (bukan placeholder). */
export function isConfigured() {
  return (
    CONFIG.SUPABASE_URL &&
    !CONFIG.SUPABASE_URL.startsWith('ISI_') &&
    CONFIG.SUPABASE_URL.startsWith('https://') &&
    CONFIG.SUPABASE_ANON_KEY &&
    !CONFIG.SUPABASE_ANON_KEY.startsWith('ISI_')
  );
}
