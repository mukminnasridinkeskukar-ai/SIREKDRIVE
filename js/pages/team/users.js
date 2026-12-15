/** SIREK - Manajemen Pengguna (terpusat, penuh untuk Superadmin).
 *  Tabel: Nomor, Nama, Email/Username, Role, Status akun, Tgl registrasi,
 *  Terakhir login, Aksi (Detail, Edit, Ubah Role, Reset Password,
 *  Aktifkan/Nonaktifkan/Tangguhkan, Riwayat Aktivitas, Hapus).
 *  Filter: cari nama/email, role, status akun, rentang tanggal registrasi.
 *  Semua tindakan penting memakai dialog konfirmasi dan tercatat di audit log.
 */
import { pageHead, el, toast, dataTable, confirmDialog, modal, field, setBtnLoading, statCard } from '../../ui.js';
import {
  listAllUsers, getUserDetail, userActivity, changeUserRole, setUserAccountStatus,
  updateUserDetails, adminResetPassword, adminCreateAccount, adminUpdateEmail,
  adminSetStatus, adminDeleteUser
} from '../../services/profiles.js';
import { ROLES, accountStatusOf, DEFAULT_RESET_PASSWORD } from '../../constants.js';
import { datetimeID, escapeHtml } from '../../format.js';

const ROLE_BADGE = { applicant: 'badge-blue', team: 'badge-purple', examiner: 'badge-teal', interviewer: 'badge-teal', superadmin: 'badge-red' };

export async function render(root, ctx) {
  const me = ctx.role;
  root.appendChild(pageHead('Manajemen Pengguna',
    'Kendali penuh seluruh akun: buat, edit, ubah peran, reset password, aktif/nonaktif/tangguhkan. Setiap tindakan tercatat di audit log.'));

  // ringkasan status akun
  const box = el('<div></div>');
  root.appendChild(box);
  try {
    const { rows: firstPage, total } = await listAllUsers(1, 1000, {});
    const stats = { total, active: 0, inactive: 0, suspended: 0 };
    const all = total > firstPage.length ? await listAllUsers(1, Math.max(total, 1000), {}) : { rows: firstPage };
    for (const r of all.rows) {
      if (r.account_status === 'active') stats.active++;
      else if (r.account_status === 'inactive') stats.inactive++;
      else if (r.account_status === 'suspended') stats.suspended++;
    }
    const grid = el(`<div class="grid-4 mb-16"></div>`);
    grid.appendChild(statCard({ icon: 'users', tone: 'navy', label: 'Total Akun', value: stats.total }));
    grid.appendChild(statCard({ icon: 'check', tone: 'green', label: 'Aktif', value: stats.active }));
    grid.appendChild(statCard({ icon: 'x', tone: 'gray', label: 'Nonaktif', value: stats.inactive }));
    grid.appendChild(statCard({ icon: 'alert', tone: 'amber', label: 'Ditangguhkan', value: stats.suspended }));
    box.appendChild(grid);
  } catch { /* statistik gagal: tabel tetap tampil */ }

  const table = dataTable({
    columns: [
      { key: 'no', label: 'No', thClass: 'w-40', render: (r) => r._no },
      { key: 'full_name', label: 'Nama Pengguna', render: (r) =>
        `<div class="row-title">${escapeHtml(r.full_name || '-')}</div><div class="small muted">${escapeHtml(r.phone || '-')}</div>` },
      { key: 'email', label: 'Email / Username', render: (r) => `<span class="small">${escapeHtml(r.email || '-')}</span>` },
      { key: 'role', label: 'Role', render: (r) =>
        `<span class="badge ${ROLE_BADGE[r.role] || 'badge-gray'}">${ROLES[r.role] || r.role}</span>` },
      { key: 'account_status', label: 'Status Akun', render: (r) => {
        const s = accountStatusOf(r.account_status);
        return `<span class="badge badge-${s.tone}"><span class="dot"></span>${s.label}</span>`;
      } },
      { key: 'created_at', label: 'Tanggal Registrasi', render: (r) => datetimeID(r.created_at) },
      { key: 'last_login_at', label: 'Terakhir Login', render: (r) => r.last_login_at ? datetimeID(r.last_login_at) : '<span class="muted">Belum pernah</span>' },
      { key: 'actions', label: 'Aksi', tdClass: 'actions', render: (r) => actionsCell(r, table, me) }
    ],
    perPage: 10,
    fetchPage: async (page, perPage, filters) => {
      const out = await listAllUsers(page, perPage, filters);
      out.rows = out.rows.map((r, i) => ({ ...r, _no: (page - 1) * perPage + i + 1 }));
      return out;
    },
    toolbar: (container, apply) => {
      container.appendChild(el(`<div class="filter-bar">
        ${field('Cari nama / email', `<input class="input" id="u-search" placeholder="cari…" />`)}
        ${field('Role', `<select class="input" id="u-role">
          <option value="">Semua</option>
          <option value="applicant">Pelamar</option>
          <option value="team">Tim Rekrutmen</option>
          <option value="examiner">Penguji</option>
          <option value="interviewer">Pewawancara</option>
          <option value="superadmin">Superadmin</option>
        </select>`)}
        ${field('Status', `<select class="input" id="u-status">
          <option value="">Semua</option>
          <option value="active">Aktif</option>
          <option value="inactive">Nonaktif</option>
          <option value="suspended">Ditangguhkan</option>
        </select>`)}
        ${field('Registrasi dari', `<input type="date" class="input" id="u-from" />`)}
        ${field('s.d.', `<input type="date" class="input" id="u-to" />`)}
        <button class="btn btn-primary btn-sm" id="u-apply">Terapkan</button>
        <button class="btn btn-teal btn-sm" id="u-create">+ Buat Akun</button>
      </div>`));
      container.querySelector('#u-apply').onclick = () => apply({
        search: container.querySelector('#u-search').value.trim(),
        role: container.querySelector('#u-role').value,
        status: container.querySelector('#u-status').value,
        dateFrom: container.querySelector('#u-from').value,
        dateTo: container.querySelector('#u-to').value
      });
      container.querySelector('#u-create').onclick = () => createAccountDialog(table);
    },
    emptyTitle: 'Belum ada akun terdaftar'
  });
  box.appendChild(table.root);
}

/* ---------- sel aksi ---------- */
function actionsCell(r, table, me) {
  const wrap = document.createElement('div');
  wrap.className = 'flex gap-4 wrap';
  const add = (label, cls, fn) => {
    const b = document.createElement('button');
    b.className = `btn btn-sm ${cls}`;
    b.textContent = label;
    b.onclick = () => fn(r, table);
    wrap.appendChild(b);
    return b;
  };

  add('Detail', 'btn-outline', (u, t) => detailDialog(u, t, me));
  add('Edit', 'btn-ghost', editDialog);
  add('Ubah Role', 'btn-ghost', roleDialog);
  add('Reset Password', 'btn-ghost', resetPasswordDialog);
  if (r.account_status === 'active') {
    add('Nonaktifkan', 'btn-ghost', (u, t) => statusDialog(u, t, 'inactive'));
    add('Tangguhkan', 'btn-ghost', (u, t) => statusDialog(u, t, 'suspended'));
  } else {
    add('Aktifkan', 'btn-ghost', (u, t) => statusDialog(u, t, 'active'));
    if (r.account_status === 'suspended') add('Tangguhkan', 'btn-ghost', (u, t) => statusDialog(u, t, 'suspended'));
  }
  add('Riwayat', 'btn-ghost', activityDialog);
  if (me === 'superadmin' && r.role !== 'superadmin') add('Hapus', 'btn-danger btn-sm', deleteDialog);
  return wrap;
}

/* ---------- status akun ---------- */
async function statusDialog(u, table, status) {
  const labels = { active: 'aktifkan kembali', inactive: 'nonaktifkan', suspended: 'tangguhkan' };
  const msgs = {
    active: `Akun <b>${u.email}</b> dapat login dan menggunakan sistem kembali.`,
    inactive: `Akun <b>${u.email}</b> tidak akan dapat login atau mengakses platform (sesi aktif langsung dicabut).`,
    suspended: `Akun <b>${u.email}</b> dapat login tetapi tidak dapat melakukan aktivitas apa pun sampai diaktifkan kembali.`
  };
  const ok = await confirmDialog({
    title: `${labels[status][0].toUpperCase()}${labels[status].slice(1)} akun?`,
    message: msgs[status],
    okText: status === 'active' ? 'Aktifkan' : status === 'inactive' ? 'Nonaktifkan' : 'Tangguhkan',
    danger: status !== 'active'
  });
  if (!ok) return;
  try {
    // 1) status di database + audit log (before/after) + proteksi superadmin terakhir
    await setUserAccountStatus(u.id, status);
    // 2) sinkronisasi ban/unban di Supabase Auth (nonaktif = login langsung ditolak)
    try {
      await adminSetStatus(u.id, status);
    } catch (syncErr) {
      toast(`Status tersimpan, namun sinkronisasi Auth tertunda: ${syncErr.message}`, 'warn', 8000);
    }
    toast(`Status akun ${status === 'active' ? 'diaktifkan' : status === 'inactive' ? 'dinonaktifkan' : 'ditangguhkan'}: ${u.email}`, 'success');
    table.reload();
  } catch (e) { toast(e.message, 'error', 6000); }
}

/* ---------- ubah role ---------- */
function roleDialog(u, table) {
  const isLastSuperadminWarning = u.role === 'superadmin'
    ? '<div class="alert alert-warn small">Proteksi: Superadmin terakhir tidak dapat diturunkan perannya.</div>' : '';
  const m = modal({
    title: 'Ubah Role - ' + (u.full_name || u.email),
    body: `<div class="col gap-8">
      <p class="small muted">Peran menentukan menu dan hak akses (RBAC). Perubahan langsung berlaku pada sistem
      autentikasi dan kebijakan RLS database, dan tercatat di audit log.</p>
      <select class="input" id="role-select">
        <option value="applicant" ${u.role === 'applicant' ? 'selected' : ''}>Pelamar</option>
        <option value="team" ${u.role === 'team' ? 'selected' : ''}>Tim Rekrutmen</option>
        <option value="examiner" ${u.role === 'examiner' ? 'selected' : ''}>Penguji</option>
        <option value="interviewer" ${u.role === 'interviewer' ? 'selected' : ''}>Pewawancara</option>
        <option value="superadmin" ${u.role === 'superadmin' ? 'selected' : ''}>Superadmin</option>
      </select>
      ${isLastSuperadminWarning}
    </div>`,
    footer: `<button class="btn btn-primary" id="role-save">Simpan</button>`
  });
  m.root.querySelector('#role-save').onclick = async (e) => {
    const role = m.root.querySelector('#role-select').value;
    const btn = e.currentTarget;
    setBtnLoading(btn, true);
    try {
      await changeUserRole(u.id, role);
      toast(`Peran ${u.email} diubah menjadi ${ROLES[role]}.`, 'success');
      m.close();
      table.reload();
    } catch (err) {
      toast(err.message, 'error', 6000);
      setBtnLoading(btn, false);
    }
  };
}

/* ---------- reset password ---------- */
async function resetPasswordDialog(u, table) {
  const ok = await confirmDialog({
    title: 'Reset password akun?',
    message: `Password akun <b>${u.email}</b> akan direset menjadi password sementara
      <code><b>${DEFAULT_RESET_PASSWORD}</b></code>.<br>
      Pengguna <b>wajib mengganti password</b> saat login pertama setelah reset. Tanpa konfirmasi email.`,
    okText: 'Reset Password',
    danger: false
  });
  if (!ok) return;
  try {
    const out = await adminResetPassword(u.id);
    toast(`Password ${out.email || u.email} direset. Password sementara: ${out.default_password || DEFAULT_RESET_PASSWORD}`, 'success', 8000);
    table.reload();
  } catch (e) { toast(e.message, 'error', 7000); }
}

/* ---------- hapus akun permanen (khusus superadmin) ---------- */
async function deleteDialog(u, table) {
  const ok = await confirmDialog({
    title: 'Hapus akun permanen?',
    message: `Akun <b>${u.email}</b> dan seluruh data terkait akan <b>dihapus permanen</b> dari sistem autentikasi dan database. Tindakan ini tidak dapat dibatalkan. Untuk retensi data, gunakan Nonaktifkan.`,
    okText: 'Ya, Hapus Permanen',
    danger: true
  });
  if (!ok) return;
  try {
    await adminDeleteUser(u.id);
    toast(`Akun ${u.email} dihapus permanen.`, 'success');
    table.reload();
  } catch (e) { toast(e.message, 'error', 7000); }
}

/* ---------- detail akun ---------- */
function detailDialog(u, table, me) {
  const s = accountStatusOf(u.account_status);
  const m = modal({
    title: 'Detail Akun',
    size: 'md',
    body: `<div class="info-list">
      <div class="info-row"><span class="k">Nama Pengguna</span><span class="v">${escapeHtml(u.full_name || '-')}</span></div>
      <div class="info-row"><span class="k">Email / Username</span><span class="v">${escapeHtml(u.email)}</span></div>
      <div class="info-row"><span class="k">Role</span><span class="v">${ROLES[u.role] || u.role}</span></div>
      <div class="info-row"><span class="k">Status Akun</span><span class="v">${s.label}</span></div>
      <div class="info-row"><span class="k">Nomor HP</span><span class="v">${escapeHtml(u.phone || '-')}</span></div>
      <div class="info-row"><span class="k">Tanggal Registrasi</span><span class="v">${datetimeID(u.created_at)}</span></div>
      <div class="info-row"><span class="k">Terakhir Login</span><span class="v">${u.last_login_at ? datetimeID(u.last_login_at) : 'Belum pernah'}</span></div>
      <div class="info-row"><span class="k">ID Akun</span><span class="v small" style="word-break:break-all">${u.id}</span></div>
    </div>
    ${me === 'superadmin' && u.role !== 'superadmin'
      ? `<div class="mt-16"><button class="btn btn-danger btn-sm" id="user-del">Hapus Akun Permanen</button>
         <div class="help">Sesuai kebijakan pengelolaan data. Gunakan Nonaktifkan untuk retensi data.</div></div>`
      : ''}`,
    footer: `<button class="btn btn-outline" data-close>Tutup</button>
             <button class="btn btn-primary" id="user-history">Riwayat Aktivitas</button>`
  });
  m.root.querySelector('[data-close]').onclick = () => m.close();
  m.root.querySelector('#user-history').onclick = () => { m.close(); activityDialog(u, table); };
  m.root.querySelector('#user-del')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Hapus akun permanen?',
      message: `Akun <b>${u.email}</b> dan seluruh data terkait akan <b>dihapus permanen</b> dari sistem autentikasi dan database. Tindakan ini tidak dapat dibatalkan.`,
      okText: 'Ya, Hapus Permanen',
      danger: true
    });
    if (!ok) return;
    try {
      await adminDeleteUser(u.id);
      toast(`Akun ${u.email} dihapus permanen.`, 'success');
      m.close();
      table.reload();
    } catch (e) { toast(e.message, 'error', 7000); }
  });
}

/* ---------- edit akun ---------- */
function editDialog(u, table) {
  const m = modal({
    title: 'Edit Akun - ' + (u.full_name || u.email),
    body: `<div class="col gap-8">
      ${field('Nama Pengguna', `<input class="input" id="ed-name" value="${escapeHtml(u.full_name || '')}" />`)}
      ${field('Nomor HP', `<input class="input" id="ed-phone" value="${escapeHtml(u.phone || '')}" placeholder="08xxxxxxxxxx" />`)}
      ${field('Email / Username', `<input type="email" class="input" id="ed-email" value="${escapeHtml(u.email)}" />`,
        { help: 'Mengubah email juga mengubah username login (validasi unik oleh Supabase Auth, langsung aktif).' })}
      <div id="ed-error"></div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-cancel>Batal</button>
             <button class="btn btn-primary" id="ed-save">Simpan</button>`
  });
  m.root.querySelector('[data-cancel]').onclick = () => m.close();
  m.root.querySelector('#ed-save').onclick = async (e) => {
    const btn = e.currentTarget;
    const fullName = m.root.querySelector('#ed-name').value.trim();
    const phone = m.root.querySelector('#ed-phone').value.trim();
    const email = m.root.querySelector('#ed-email').value.trim().toLowerCase();
    const errBox = m.root.querySelector('#ed-error');
    errBox.innerHTML = '';
    if (!fullName) { errBox.innerHTML = '<div class="alert alert-danger">Nama wajib diisi.</div>'; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { errBox.innerHTML = '<div class="alert alert-danger">Format email tidak valid.</div>'; return; }
    setBtnLoading(btn, true);
    try {
      await updateUserDetails(u.id, fullName, phone);
      if (email !== u.email) await adminUpdateEmail(u.id, email);
      toast('Data akun diperbarui.', 'success');
      m.close();
      table.reload();
    } catch (err) {
      errBox.innerHTML = `<div class="alert alert-danger">${err.message}</div>`;
      setBtnLoading(btn, false);
    }
  };
}

/* ---------- riwayat aktivitas ---------- */
async function activityDialog(u) {
  const m = modal({
    title: `Riwayat Aktivitas - ${u.full_name || u.email}`,
    size: 'md',
    body: `<div class="state-box small" style="padding:24px"><div class="spinner"></div><div>Memuat…</div></div>`,
    footer: `<button class="btn btn-outline" data-close>Tutup</button>`
  });
  m.root.querySelector('[data-close]').onclick = () => m.close();
  try {
    const logs = await userActivity(u.id, 100);
    const body = m.body;
    if (!logs.length) {
      body.innerHTML = '<div class="state-box small">Belum ada aktivitas tercatat untuk akun ini.</div>';
      return;
    }
    body.innerHTML = `<div style="max-height:420px;overflow:auto">
      ${logs.map((l) => `
        <div class="info-row" style="align-items:flex-start">
          <span class="k" style="min-width:150px">${datetimeID(l.created_at)}<div class="small muted">${l.user_email || ''}</div></span>
          <span class="v">
            <span class="badge badge-teal">${escapeHtml(l.action)}</span>
            ${l.detail?.note ? `<div class="small mt-4">${escapeHtml(l.detail.note)}</div>` : ''}
            ${l.detail ? `<div class="small muted" style="word-break:break-all">${escapeHtml(JSON.stringify(l.detail)).slice(0, 220)}</div>` : ''}
          </span>
        </div>`).join('')}
    </div>`;
  } catch (e) {
    m.body.innerHTML = `<div class="state-box small">${e.message}</div>`;
  }
}

/* ---------- buat akun baru ---------- */
function createAccountDialog(table) {
  const m = modal({
    title: 'Buat Akun Baru',
    body: `<div class="col gap-8">
      <div class="alert alert-info small">Akun dibuat <b>langsung aktif tanpa verifikasi email</b>.
      Profil dan peran ditetapkan otomatis; aksi tercatat di audit log.</div>
      ${field('Nama Pengguna', `<input class="input" id="cr-name" placeholder="Nama lengkap" />`)}
      ${field('Email / Username', `<input type="email" class="input" id="cr-email" placeholder="nama@dinkes.kukar.go.id" />`)}
      ${field('Password Awal', `<input class="input" id="cr-pass" value="${DEFAULT_RESET_PASSWORD}" />`,
        { help: 'Minimal 8 karakter. Disarankan tetap default agar konsisten dengan kebijakan reset.' })}
      ${field('Role', `<select class="input" id="cr-role">
        <option value="applicant">Pelamar</option>
        <option value="team">Tim Rekrutmen</option>
        <option value="examiner">Penguji</option>
        <option value="interviewer">Pewawancara</option>
        <option value="superadmin">Superadmin</option>
      </select>`)}
      <div id="cr-error"></div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-cancel>Batal</button>
             <button class="btn btn-teal" id="cr-save">Buat Akun</button>`
  });
  m.root.querySelector('[data-cancel]').onclick = () => m.close();
  m.root.querySelector('#cr-save').onclick = async (e) => {
    const btn = e.currentTarget;
    const fullName = m.root.querySelector('#cr-name').value.trim();
    const email = m.root.querySelector('#cr-email').value.trim().toLowerCase();
    const password = m.root.querySelector('#cr-pass').value;
    const role = m.root.querySelector('#cr-role').value;
    const errBox = m.root.querySelector('#cr-error');
    errBox.innerHTML = '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { errBox.innerHTML = '<div class="alert alert-danger">Email tidak valid.</div>'; return; }
    if (password.length < 8) { errBox.innerHTML = '<div class="alert alert-danger">Password minimal 8 karakter.</div>'; return; }
    setBtnLoading(btn, true);
    try {
      await adminCreateAccount({ email, password, full_name: fullName, role });
      toast(`Akun ${email} berhasil dibuat (role: ${ROLES[role]}).`, 'success', 6000);
      m.close();
      table.reload();
    } catch (err) {
      errBox.innerHTML = `<div class="alert alert-danger">${err.message}</div>`;
      setBtnLoading(btn, false);
    }
  };
}
