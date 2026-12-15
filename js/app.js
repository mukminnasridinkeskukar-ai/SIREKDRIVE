/**
 * SIREK - Entry point aplikasi (app.html).
 * Guard: wajib login; wajib profil aktif; wajib ganti password hasil reset;
 * menyuntikkan chrome lalu router. Sesi divalidasi ulang berkala sehingga
 * akun yang dinonaktifkan/ditangguhkan segera keluar dari sistem.
 */
import { isConfigured } from './config.js';
import { getSession, loadProfile, logout, mustChangePassword, getUnits } from './auth.js';
import { start } from './router.js';
import { icon, toast } from './ui.js';
import { renderForcedPasswordChange } from './password.js';
import { CONFIG } from './config.js';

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
          <li>Jalankan <code>supabase/migration.sql</code> lalu <code>supabase/migration_auth_upgrade.sql</code> di SQL Editor Supabase.</li>
          <li>Deploy <code>apps-script/Code.gs</code> dan isi <code>APPS_SCRIPT_URL</code>.</li>
          <li>Simpan lalu muat ulang halaman.</li>
        </ol>
        <p class="muted small">Panduan lengkap tersedia di README.md.</p>
      </div></div>
    </div>`;
}

function suspendedBanner() {
  // pita peringatan akun ditangguhkan (read-only)
  if (document.getElementById('suspended-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'suspended-bar';
  bar.className = 'alert alert-warn';
  bar.style.cssText = 'margin:0;border-radius:0;border-left:none;border-right:none';
  bar.innerHTML = `${icon('alert')}<div><b>Akun Anda ditangguhkan.</b> Anda dapat melihat data, tetapi tidak dapat melakukan aktivitas apa pun sampai akun diaktifkan kembali oleh Superadmin.</div>`;
  document.querySelector('.app-main').prepend(bar);
}

async function revalidateSession() {
  try {
    const session = await getSession();
    if (!session) { window.location.href = './index.html'; return; }
    const profile = await loadProfile();
    if (!profile || profile.is_active === false || profile.account_status === 'inactive') {
      await logout();
      window.location.href = './index.html';
      return;
    }
    if (profile.account_status === 'suspended') suspendedBanner();
    else document.getElementById('suspended-bar')?.remove();
  } catch { /* gangguan jaringan: biarkan sesi berjalan */ }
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
  if (profile.is_active === false || profile.account_status === 'inactive') {
    await logout();
    window.location.href = './index.html';
    return;
  }

  // wajib ganti password setelah admin mereset password (belum bisa dinavigasi)
  if (await mustChangePassword()) {
    renderForcedPasswordChange(document.getElementById('view'), async () => {
      // setelah ganti password, muat ulang seluruh shell
      window.location.reload();
    });
    return;
  }

  // UI admin premium hanya untuk akun pengelola; tampilan pelamar tetap asli
  document.body.classList.toggle('mode-admin', profile.role !== 'applicant');

  const units = await getUnits(true);
  await start({ profile, role: profile.role, userId: profile.id, units });

  if (profile.account_status === 'suspended') suspendedBanner();

  // validasi ulang sesi & status akun berkala (penonaktifan berlaku segera)
  setInterval(revalidateSession, CONFIG.SESSION_CHECK_MS);
})();
