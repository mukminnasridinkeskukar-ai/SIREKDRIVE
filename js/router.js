/**
 * SIREK - Router hash + shell chrome (sidebar & topbar) + guard peran.
 * Setiap menu benar-benar memanggil fungsi render halaman (bukan tampilan kosong).
 */
import { icon, toast } from './ui.js';
import { getProfile, logout } from './auth.js';
import { supabase, configured } from './supabase.js';
import { CONFIG } from './config.js';
import { ROLES } from './constants.js';

import * as ApplicantDashboard from './pages/applicant/dashboard.js';
import * as ApplicantAnnouncements from './pages/applicant/announcements.js';
import * as ApplicantGuide from './pages/applicant/guide.js';
import * as ApplicantFormations from './pages/applicant/formations.js';
import * as ApplicantBiodata from './pages/applicant/biodata.js';
import * as ApplicantDocuments from './pages/applicant/documents.js';
import * as ApplicantCBT from './pages/applicant/cbt.js';
import * as ApplicantSkill from './pages/applicant/skill.js';
import * as ApplicantInterview from './pages/applicant/interview.js';
import * as ApplicantMedical from './pages/applicant/medical.js';
import * as ApplicantResults from './pages/applicant/results.js';
import * as ApplicantFinal from './pages/applicant/final.js';

import * as TeamDashboard from './pages/team/dashboard.js';
import * as TeamApplicants from './pages/team/applicants.js';
import * as TeamFormations from './pages/team/formations.js';
import * as TeamVerification from './pages/team/verification.js';
import * as TeamSchedules from './pages/team/schedules.js';
import * as TeamQuestionBank from './pages/team/questionbank.js';
import * as TeamRekap from './pages/team/rekap.js';
import * as TeamAnnouncements from './pages/team/announcements.js';
import * as TeamResults from './pages/team/results.js';
import * as TeamExports from './pages/team/exports.js';
import * as TeamLogs from './pages/team/logs.js';
import * as TeamSettings from './pages/team/settings.js';
import * as TeamUsers from './pages/team/users.js';

import { openChangePasswordModal } from './password.js';

import * as ExaminerDashboard from './pages/examiner/dashboard.js';
import * as ExaminerScoring from './pages/examiner/scoring.js';
import * as InterviewerDashboard from './pages/interviewer/dashboard.js';
import * as InterviewerScoring from './pages/interviewer/scoring.js';

/* ---------- definisi rute ---------- */
// SUPERADMIN memiliki akses penuh: seluruh rute tim, pelamar, penguji, pewawancara.
export const ROUTES = {
  // Pelamar (+ superadmin)
  '/dashboard': { roles: ['applicant', 'team', 'examiner', 'interviewer', 'superadmin'], title: 'Dashboard', icon: 'dashboard',
    render: (v, ctx) => {
      if (ctx.role === 'applicant') return ApplicantDashboard.render(v, ctx);
      if (ctx.role === 'team' || ctx.role === 'superadmin') return TeamDashboard.render(v, ctx);
      if (ctx.role === 'examiner') return ExaminerDashboard.render(v, ctx);
      return InterviewerDashboard.render(v, ctx);
    } },
  '/pengumuman': { roles: ['applicant', 'superadmin'], title: 'Pengumuman', icon: 'bell', render: ApplicantAnnouncements.render },
  '/petunjuk': { roles: ['applicant', 'superadmin'], title: 'Petunjuk Penggunaan', icon: 'book', render: ApplicantGuide.render },
  '/formasi': { roles: ['applicant', 'superadmin'], title: 'Formasi & Lowongan', icon: 'briefcase', render: ApplicantFormations.render },
  '/biodata': { roles: ['applicant', 'superadmin'], title: 'Biodata', icon: 'user', render: ApplicantBiodata.render },
  '/dokumen': { roles: ['applicant', 'superadmin'], title: 'Dokumen Persyaratan', icon: 'file', render: ApplicantDocuments.render },
  '/cbt': { roles: ['applicant', 'superadmin'], title: 'Tes CBT', icon: 'monitor', render: ApplicantCBT.render },
  '/skill': { roles: ['applicant', 'superadmin'], title: 'Tes Keterampilan', icon: 'activity', render: ApplicantSkill.render },
  '/wawancara': { roles: ['applicant', 'superadmin'], title: 'Tes Wawancara', icon: 'users', render: ApplicantInterview.render },
  '/kesehatan': { roles: ['applicant', 'superadmin'], title: 'Tes Kesehatan', icon: 'heart', render: ApplicantMedical.render },
  '/hasil-seleksi': { roles: ['applicant', 'superadmin'], title: 'Hasil Seleksi', icon: 'chart', render: ApplicantResults.render },
  '/hasil-akhir': { roles: ['applicant', 'superadmin'], title: 'Hasil Akhir', icon: 'award', render: ApplicantFinal.render },

  // Tim Rekrutmen (+ superadmin)
  // Manajemen pengguna & bank soal CBT: KHUSUS Superadmin (matriks hak akses)
  '/pengguna': { roles: ['superadmin'], title: 'Manajemen Pengguna', icon: 'shield', render: TeamUsers.render },
  '/akun': { roles: ['team', 'superadmin'], title: 'Akun Pelamar', icon: 'users', render: TeamApplicants.render },
  '/verifikasi': { roles: ['team', 'superadmin'], title: 'Verifikasi Administrasi', icon: 'doccheck', render: TeamVerification.render },
  '/jadwal': { roles: ['team', 'superadmin'], title: 'Jadwal Seleksi', icon: 'calendar', render: TeamSchedules.render },
  '/bank-soal': { roles: ['superadmin'], title: 'Bank Soal CBT', icon: 'clipboard', render: TeamQuestionBank.render },
  '/rekap': { roles: ['team', 'superadmin'], title: 'Rekapitulasi Nilai', icon: 'chart', render: TeamRekap.render },
  '/kelola-formasi': { roles: ['team', 'superadmin'], title: 'Kelola Formasi', icon: 'building', render: TeamFormations.render },
  '/kelola-pengumuman': { roles: ['team', 'superadmin'], title: 'Kelola Pengumuman', icon: 'bell', render: TeamAnnouncements.render },
  // penetapan hasil akhir: khusus Superadmin (tim tidak berwenang)
  '/keputusan-akhir': { roles: ['superadmin'], title: 'Hasil Akhir', icon: 'award', render: TeamResults.render },
  '/export': { roles: ['team', 'superadmin'], title: 'Export Data', icon: 'download', render: TeamExports.render },
  '/log': { roles: ['team', 'superadmin'], title: 'Log Aktivitas', icon: 'shield', render: TeamLogs.render },
  '/pengaturan': { roles: ['team', 'superadmin'], title: 'Pengaturan Sistem', icon: 'settings', render: TeamSettings.render },

  // Penguji (+ superadmin)
  '/penilaian': { roles: ['examiner', 'superadmin'], title: 'Lembar Penilaian Skill', icon: 'clipboard', render: ExaminerScoring.render },

  // Pewawancara (+ superadmin)
  '/penilaian-wawancara': { roles: ['interviewer', 'superadmin'], title: 'Lembar Penilaian Wawancara', icon: 'clipboard', render: InterviewerScoring.render }
};

/* ---------- menu per peran ---------- */
export const MENUS = {
  applicant: [
    { section: 'Utama', items: [
      { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
      { path: '/pengumuman', label: 'Pengumuman', icon: 'bell' },
      { path: '/petunjuk', label: 'Petunjuk Penggunaan', icon: 'book' }
    ] },
    { section: 'Pendaftaran', items: [
      { path: '/formasi', label: 'Formasi & Lowongan', icon: 'briefcase' },
      { path: '/biodata', label: 'Biodata', icon: 'user' },
      { path: '/dokumen', label: 'Dokumen', icon: 'file' }
    ] },
    { section: 'Tahapan Seleksi', items: [
      { path: '/cbt', label: 'Tes CBT', icon: 'monitor' },
      { path: '/skill', label: 'Tes Keterampilan', icon: 'activity' },
      { path: '/wawancara', label: 'Tes Wawancara', icon: 'users' },
      { path: '/kesehatan', label: 'Tes Kesehatan', icon: 'heart' },
      { path: '/hasil-seleksi', label: 'Hasil Seleksi', icon: 'chart' },
      { path: '/hasil-akhir', label: 'Hasil Akhir', icon: 'award' }
    ] }
  ],
  // TIM REKRUTMEN: hanya unit penugasannya. Tanpa: bank soal CBT, hasil akhir,
  // manajemen pengguna (matriks hak akses v3).
  team: [
    { section: 'Utama', items: [{ path: '/dashboard', label: 'Dashboard Monitoring', icon: 'dashboard' }] },
    { section: 'Manajemen', items: [
      { path: '/akun', label: 'Akun Pelamar', icon: 'users' },
      { path: '/kelola-formasi', label: 'Formasi & Lowongan', icon: 'building' },
      { path: '/kelola-pengumuman', label: 'Pengumuman', icon: 'bell' }
    ] },
    { section: 'Seleksi', items: [
      { path: '/verifikasi', label: 'Verifikasi Administrasi', icon: 'doccheck' },
      { path: '/jadwal', label: 'Jadwal Seleksi', icon: 'calendar' },
      { path: '/rekap', label: 'Rekapitulasi Nilai', icon: 'chart' }
    ] },
    { section: 'Sistem', items: [
      { path: '/export', label: 'Export Data', icon: 'download' },
      { path: '/log', label: 'Log Aktivitas', icon: 'shield' },
      { path: '/pengaturan', label: 'Pengaturan', icon: 'settings' }
    ] }
  ],
  // SUPERADMIN: hak akses penuh - seluruh menu tim + seluruh menu pelamar
  superadmin: [
    { section: 'Utama', items: [{ path: '/dashboard', label: 'Dashboard Monitoring', icon: 'dashboard' }] },
    { section: 'Administrasi Sistem', items: [
      { path: '/pengguna', label: 'Manajemen Pengguna', icon: 'shield' },
      { path: '/log', label: 'Log Aktivitas', icon: 'shield' },
      { path: '/pengaturan', label: 'Pengaturan', icon: 'settings' }
    ] },
    { section: 'Manajemen Rekrutmen', items: [
      { path: '/akun', label: 'Akun Pelamar', icon: 'users' },
      { path: '/kelola-formasi', label: 'Formasi & Lowongan', icon: 'building' },
      { path: '/kelola-pengumuman', label: 'Pengumuman', icon: 'bell' },
      { path: '/verifikasi', label: 'Verifikasi Administrasi', icon: 'doccheck' },
      { path: '/jadwal', label: 'Jadwal Seleksi', icon: 'calendar' },
      { path: '/bank-soal', label: 'Bank Soal CBT', icon: 'clipboard' },
      { path: '/rekap', label: 'Rekapitulasi Nilai', icon: 'chart' },
      { path: '/keputusan-akhir', label: 'Hasil Akhir', icon: 'award' },
      { path: '/export', label: 'Export Data', icon: 'download' }
    ] },
    { section: 'Akses Seluruh Modul', items: [
      { path: '/formasi', label: 'Formasi (Pelamar)', icon: 'briefcase' },
      { path: '/biodata', label: 'Biodata (Pelamar)', icon: 'user' },
      { path: '/dokumen', label: 'Dokumen (Pelamar)', icon: 'file' },
      { path: '/cbt', label: 'Tes CBT (Pelamar)', icon: 'monitor' },
      { path: '/skill', label: 'Tes Keterampilan (Pelamar)', icon: 'activity' },
      { path: '/wawancara', label: 'Tes Wawancara (Pelamar)', icon: 'users' },
      { path: '/kesehatan', label: 'Tes Kesehatan (Pelamar)', icon: 'heart' },
      { path: '/hasil-seleksi', label: 'Hasil Seleksi (Pelamar)', icon: 'chart' },
      { path: '/hasil-akhir', label: 'Hasil Akhir (Pelamar)', icon: 'award' },
      { path: '/penilaian', label: 'Penilaian Skill (Penguji)', icon: 'clipboard' },
      { path: '/penilaian-wawancara', label: 'Penilaian Wawancara', icon: 'clipboard' }
    ] }
  ],
  examiner: [
    { section: 'Utama', items: [
      { path: '/dashboard', label: 'Dashboard Penguji', icon: 'dashboard' },
      { path: '/penilaian', label: 'Penilaian Tes Skill', icon: 'clipboard' }
    ] }
  ],
  interviewer: [
    { section: 'Utama', items: [
      { path: '/dashboard', label: 'Dashboard Pewawancara', icon: 'dashboard' },
      { path: '/penilaian-wawancara', label: 'Penilaian Wawancara', icon: 'clipboard' }
    ] }
  ]
};

/* ---------- chrome ---------- */
function unitChipsHTML(units) {
  if (units === null) return '<div class="unit-chips"><span class="unit-chip all">Seluruh Unit (Akses Penuh)</span></div>';
  if (!units || !units.length) return '<div class="unit-chips"><span class="unit-chip none">Belum ada unit penugasan</span></div>';
  return `<div class="unit-chips">${units.map((u) => `<span class="unit-chip" title="${u}">${u}</span>`).join('')}</div>`;
}

function buildSidebar(role, units) {
  const sb = document.getElementById('sidebar');
  const profile = getProfile();
  const roleLabel = ROLES[role] || role;
  const admin = role !== 'applicant';
  sb.innerHTML = `
    <div class="brand">
      <div class="brand-logo">${icon('activity')}</div>
      <div>
        <div class="brand-name">${CONFIG.APP_NAME}</div>
        <div class="brand-sub">${CONFIG.APP_LONG_NAME}</div>
      </div>
    </div>
    <div class="nav-role">${roleLabel}</div>
    ${admin ? unitChipsHTML(units) : ''}
    <div class="nav-scroll">${MENUS[role].map((sec) => `
      <div class="nav-section">${sec.section}</div>
      <nav class="nav-menu">
        ${sec.items.map((it) => `
          <a class="nav-item" href="#${it.path}" data-path="${it.path}">
            ${icon(it.icon)}<span>${it.label}</span><span class="nav-badge hidden"></span>
          </a>`).join('')}
      </nav>`).join('')}
    </div>
    <div class="sidebar-foot">
      ${CONFIG.AGENCY}<br>SIREK v3.0 &bull; Supabase + Google Drive
    </div>`;

  // penyesuaian label rute yang sama antar modul tim
  if (role === 'team') {
    sb.querySelector('[data-path="/formasi"]')?.remove();
    sb.querySelector('[data-path="/pengumuman"]')?.remove();
  }
}

function buildTopbar(ctx) {
  const tb = document.getElementById('topbar');
  const profile = getProfile();
  const admin = ctx.role !== 'applicant';
  const ini = (profile?.full_name || profile?.email || '?').split(/\s+/).slice(0, 2)
    .map((w) => (w[0] || '').toUpperCase()).join('');
  const topUnits = admin && ctx.units
    ? `<div class="topbar-units"><span class="tu-label">Unit:</span>${ctx.units.length
        ? ctx.units.map((u) => `<span class="tu-chip" title="${u}">${u}</span>`).join('')
        : '<span class="tu-chip">Belum ditugaskan</span>'}</div>`
    : admin && ctx.units === null
      ? '<div class="topbar-units"><span class="tu-label">Unit:</span><span class="tu-chip all">Seluruh Unit</span></div>'
      : '';
  tb.innerHTML = `
    <button class="menu-btn" id="menu-btn" aria-label="Menu">${icon('dashboard')}</button>
    <div class="grow">
      <div class="topbar-title" id="tb-title">Dashboard</div>
      <div class="topbar-sub" id="tb-sub">${CONFIG.AGENCY}</div>
    </div>
    ${topUnits}
    <div class="dropdown" id="notif-dd">
      <button class="notif-btn" id="notif-btn" aria-label="Notifikasi">
        ${icon('bell')}<span class="notif-dot hidden" id="notif-dot">0</span>
      </button>
      <div class="notif-panel" id="notif-panel">
        <div class="notif-head">Notifikasi <button class="btn btn-ghost btn-sm" id="notif-readall">Tandai dibaca</button></div>
        <div class="notif-list" id="notif-list"><div class="state-box small">Memuat…</div></div>
      </div>
    </div>
    <div class="dropdown" id="profile-dd">
      <button class="profile-btn" id="profile-btn">
        <div class="avatar">${ini}</div>
        <div>
          <div class="profile-name">${profile?.full_name || profile?.email || 'Pengguna'}</div>
          <div class="profile-role">${ROLES[ctx.role] || ctx.role}</div>
        </div>
        <span class="caret">${icon('chevD')}</span>
      </button>
      <div class="dropdown-menu" id="profile-menu">
        <button class="dropdown-item" id="btn-change-password">${icon('shield')} Ganti Password</button>
        <button class="dropdown-item" id="refresh-session">${icon('refresh')} Muat Ulang Data</button>
        <div class="dropdown-sep"></div>
        <button class="dropdown-item danger" id="btn-logout">${icon('logout')} Keluar</button>
      </div>
    </div>`;

  // sidebar mobile
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  document.getElementById('menu-btn').onclick = () => {
    sidebar.classList.add('open');
    backdrop.classList.add('show');
  };
  backdrop.onclick = () => { sidebar.classList.remove('open'); backdrop.classList.remove('show'); };

  // profil dropdown
  const pm = document.getElementById('profile-menu');
  document.getElementById('profile-btn').onclick = (e) => {
    e.stopPropagation();
    pm.classList.toggle('open');
    document.getElementById('notif-panel').classList.remove('open');
  };
  pm.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => { pm.classList.remove('open'); document.getElementById('notif-panel').classList.remove('open'); });
  document.getElementById('btn-logout').onclick = async () => {
    await logout();
    window.location.href = './index.html';
  };
  document.getElementById('btn-change-password').onclick = () => {
    pm.classList.remove('open');
    openChangePasswordModal();
  };
  document.getElementById('refresh-session').onclick = () => window.location.reload();

  // notifikasi
  document.getElementById('notif-btn').onclick = async (e) => {
    e.stopPropagation();
    const panel = document.getElementById('notif-panel');
    pm.classList.remove('open');
    panel.classList.toggle('open');
    if (panel.classList.contains('open')) await renderNotifications();
  };
  document.getElementById('notif-panel').addEventListener('click', (e) => e.stopPropagation());
  document.getElementById('notif-readall').onclick = markAllRead;
  refreshNotifDot();
}

async function renderNotifications() {
  const list = document.getElementById('notif-list');
  list.innerHTML = '<div class="state-box small">Memuat…</div>';
  try {
    const { data, error } = await supabase().from('notifications')
      .select('id, title, body, type, is_read, created_at')
      .order('created_at', { ascending: false }).limit(15);
    if (error) throw error;
    if (!data?.length) {
      list.innerHTML = '<div class="state-box small">Belum ada notifikasi.</div>';
      return;
    }
    list.innerHTML = data.map((n) => `
      <div class="notif-item ${n.is_read ? 'read' : ''}" data-id="${n.id}">
        <span class="n-dot"></span>
        <div class="grow">
          <div class="n-title">${n.title}</div>
          ${n.body ? `<div class="n-body">${n.body}</div>` : ''}
          <div class="n-time">${new Date(n.created_at).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
        </div>
      </div>`).join('');
    list.querySelectorAll('.notif-item').forEach((item) => {
      item.onclick = async () => {
        if (item.classList.contains('read')) return;
        await supabase().from('notifications').update({ is_read: true }).eq('id', item.dataset.id);
        refreshNotifDot();
        renderNotifications();
      };
    });
  } catch (e) {
    list.innerHTML = `<div class="state-box small">${e.message}</div>`;
  }
}

export async function refreshNotifDot() {
  try {
    const { count, error } = await supabase().from('notifications')
      .select('id', { count: 'exact', head: true }).eq('is_read', false);
    if (error) throw error;
    const dot = document.getElementById('notif-dot');
    if (!dot) return;
    if (count > 0) { dot.textContent = count > 99 ? '99+' : count; dot.classList.remove('hidden'); }
    else dot.classList.add('hidden');
    // badge di sidebar (menu pengumuman pelamar)
    const badgeEl = document.querySelector('[data-path="/pengumuman"] .nav-badge');
    if (badgeEl) {
      if (count > 0) { badgeEl.textContent = count; badgeEl.classList.remove('hidden'); }
      else badgeEl.classList.add('hidden');
    }
  } catch { /* diamkan */ }
}

async function markAllRead() {
  try {
    await supabase().from('notifications').update({ is_read: true }).eq('is_read', false);
    refreshNotifDot();
    renderNotifications();
  } catch (e) { toast(e.message, 'error'); }
}

/* ---------- guard & render ---------- */
let started = false;

export async function start(ctx) {
  if (started) return;
  started = true;
  buildSidebar(ctx.role, ctx.units);
  buildTopbar(ctx);
  window.addEventListener('hashchange', () => render(ctx));
  if (!window.location.hash) window.location.hash = '#/dashboard';
  await render(ctx);
  // polling notifikasi tiap 60 detik
  setInterval(refreshNotifDot, CONFIG.SESSION_CHECK_MS);
}

export async function render(ctx) {
  const view = document.getElementById('view');
  const path = (window.location.hash || '#/dashboard').slice(1).split('?')[0];
  const route = ROUTES[path];
  const sidebar = document.getElementById('sidebar');

  // fallback: rute tidak ada / tidak berhak -> dashboard sesuai peran
  let target = route;
  if (!route || !route.roles.includes(ctx.role)) {
    window.location.hash = '#/dashboard';
    return;
  }

  document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.path === path));
  document.getElementById('tb-title').textContent = target.title;
  sidebar.classList.remove('open');
  document.getElementById('sidebar-backdrop')?.classList.remove('show');

  view.innerHTML = '';
  const wrap = document.createElement('div');
  view.appendChild(wrap);
  try {
    await target.render(wrap, ctx);
    window.scrollTo({ top: 0 });
  } catch (e) {
    view.innerHTML = '';
    import('./ui.js').then(({ errorState, pageHead }) => {
      view.appendChild(pageHead(target.title));
      view.appendChild(errorState(e.message || 'Terjadi kesalahan.', () => window.location.reload()));
    });
  }
}
