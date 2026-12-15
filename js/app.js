/**
 * SIREK - Entry point aplikasi (app.html).
 * Guard: wajib login; wajib profil aktif; menyuntikkan chrome lalu router.
 */
import { isConfigured } from './config.js';
import { getSession, loadProfile, logout } from './auth.js';
import { start } from './router.js';
import { icon } from './ui.js';

function setupScreen() {
  document.getElementById('view').innerHTML = `
    <div class="page">
      <div class="card"><div class="card-body">
        <div class="alert alert-warn">${icon('alert')}
          <div>
            <b>Konfigurasi diperlukan.</b> Platform SIREK belum terhubung ke database Supabase.
          </div>
        </div>
        <h2>Langkah setup</h2>
        <ol style="color:var(--text-2);line-height:1.9;padding-left:20px">
          <li>Buka berkas <code>js/config.js</code>.</li>
          <li>Isi <code>SUPABASE_URL</code> dan <code>SUPABASE_ANON_KEY</code> dari Supabase Dashboard (Settings &gt; API).</li>
          <li>Jalankan <code>supabase/migration.sql</code> di SQL Editor Supabase.</li>
          <li>Deploy <code>apps-script/Code.gs</code> dan isi <code>APPS_SCRIPT_URL</code>.</li>
          <li>Simpan lalu muat ulang halaman.</li>
        </ol>
        <p class="muted small">Panduan lengkap tersedia di README.md.</p>
      </div></div>
    </div>`;
}

(async function main() {
  // backdrop sidebar mobile
  const bd = document.createElement('div');
  bd.id = 'sidebar-backdrop';
  document.body.appendChild(bd);

  if (!isConfigured()) { setupScreen(); return; }

  const session = await getSession();
  if (!session) { window.location.href = './index.html'; return; }

  const profile = await loadProfile();
  if (!profile) { window.location.href = './index.html'; return; }
  if (!profile.is_active) {
    await logout();
    window.location.href = './index.html';
    return;
  }

  await start({ profile, role: profile.role, userId: profile.id });
})();
