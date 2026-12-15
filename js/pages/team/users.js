/** SIREK v3 - Manajemen Pengguna (KHUSUS SUPERADMIN).
 *  Tabel: No | Nama | Email | Role | Unit Penugasan | Status | Aksi
 *  Fitur: tambah/edit akun, ubah role, atur unit penugasan (multi-select,
 *  maksimal 4 unit, dari master unit formasi), reset password, aktif/nonaktif,
 *  detail akun, riwayat aktivitas, hapus (proteksi superadmin terakhir).
 *  Semua tindakan memakai dialog konfirmasi dan tercatat di audit log.
 */
import { pageHead, el, toast, dataTable, confirmDialog, modal, field, setBtnLoading, statCard } from '../../ui.js';
import {
  listAllUsers, userActivity, changeUserRole, setUserAccountStatus,
  updateUserDetails, adminResetPassword, adminCreateAccount, adminUpdateEmail,
  adminSetStatus, adminDeleteUser, getUserUnits, setUserUnits, listMasterUnits
} from '../../services/profiles.js';
import { ROLES, accountStatusOf, DEFAULT_RESET_PASSWORD } from '../../constants.js';
import { datetimeID, escapeHtml } from '../../format.js';

const ROLE_BADGE = { applicant: 'badge-blue', team: 'badge-purple', examiner: 'badge-teal', interviewer: 'badge-cyan', superadmin: 'badge-red' };

function unitsBadges(r) {
  const units = (r.user_units || []).map((u) => u.unit_name);
  if (!units.length) return '<span class="muted small">-</span>';
  if (r.role === 'applicant') return '<span class="muted small">tidak berlaku</span>';
  return `<div class="flex gap-4 wrap">${units.map((u) =>
    `<span class="tu-chip" title="${escapeHtml(u)}">${escapeHtml(u)}</span>`).join('')}</div>`;
}

export async function render(root, ctx) {
  root.appendChild(pageHead('Manajemen Pengguna',
    'Kendali penuh seluruh akun: role, unit penugasan (maks 4 unit), status, reset password. Setiap tindakan tercatat di audit log.'));

  const box = el('<div></div>');
  root.appendChild(box);
  try {
    const { rows: firstPage, total } = await listAllUsers(1, 1000, {});
    const stats = { total, active: 0, inactive: 0, suspended: 0, staff: 0 };
    const all = total > firstPage.length ? await listAllUsers(1, Math.max(total, 1000), {}) : { rows: firstPage };
    for (const r of all.rows) {
      if (r.account_status === 'active') stats.active++;
      else if (r.account_status === 'inactive') stats.inactive++;
      else if (r.account_status === 'suspended') stats.suspended++;
      if (['team', 'examiner', 'interviewer'].includes(r.role)) stats.staff++;
    }
    const grid = el(`<div class="grid grid-4 mb-16"></div>`);
    grid.appendChild(statCard({ icon: 'users', tone: 'navy', label: 'Total Akun', value: stats.total }));
    grid.appendChild(statCard({ icon: 'check', tone: 'green', label: 'Aktif', value: stats.active }));
    grid.appendChild(statCard({ icon: 'building', tone: 'teal', label: 'Akun Pengelola (tim/penguji/pewawancara)', value: stats.staff }));
    grid.appendChild(statCard({ icon: 'alert', tone: 'amber', label: 'Nonaktif / Ditangguhkan', value: stats.inactive + stats.suspended }));
    box.appendChild(grid);
  } catch { /* statistik gagal: tabel tetap tampil */ }

  const table = dataTable({
    columns: [
      { key: 'no', label: 'No', thClass: 'w-40', render: (r) => r._no },
      { key: 'full_name', label: 'Nama', render: (r) =>
        `<div class="row-title">${escapeHtml(r.full_name || '-')}</div><div class="small muted">${escapeHtml(r.phone || '-')}</div>` },
      { key: 'email', label: 'Email', render: (r) => `<span class="small">${escapeHtml(r.email || '-')}</span>` },
      { key: 'role', label: 'Role', render: (r) =>
        `<span class="badge ${ROLE_BADGE[r.role] || 'badge-gray'}">${ROLES[r.role] || r.role}</span>` },
      { key: 'units', label: 'Unit Penugasan', render: (r) => unitsBadges(r) },
      { key: 'account_status', label: 'Status', render: (r) => {
        const s = accountStatusOf(r.account_status);
        return `<span class="badge badge-${s.tone}"><span class="dot"></span>${s.label}</span>`;
      } },
      { key: 'actions', label: 'Aksi', tdClass: 'actions', render: (r) => actionsCell(r, table) }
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
        <button class="btn btn-primary btn-sm" id="u-apply">Terapkan</button>
        <button class="btn btn-teal btn-sm" id="u-create">+ Buat Akun</button>
      </div>`));
      container.querySelector('#u-apply').onclick = () => apply({
        search: container.querySelector('#u-search').value.trim(),
        role: container.querySelector('#u-role').value,
        status: container.querySelector('#u-status').value
      });
      container.querySelector('#u-create').onclick = () => createAccountDialog(table);
    },
    emptyTitle: 'Belum ada akun terdaftar'
  });
  box.appendChild(table.root);
}

/* ---------- sel aksi ---------- */
function actionsCell(r, table) {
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

  add('Detail', 'btn-outline', (u, t) => detailDialog(u, t));
  add('Edit', 'btn-ghost', editDialog);
  add('Unit', 'btn-ghost', unitsDialog);
  add('Ubah Role', 'btn-ghost', roleDialog);
  add('Reset Password', 'btn-ghost', resetPasswordDialog);
  if (r.account_status === 'active') {
    add('Nonaktifkan', 'btn-ghost', (u, t) => statusDialog(u, t, 'inactive'));
    add('Tangguhkan', 'btn-ghost', (u, t) => statusDialog(u, t, 'suspended'));
  } else {
    add('Aktifkan', 'btn-ghost', (u, t) => statusDialog(u, t, 'active'));
  }
  add('Riwayat', 'btn-ghost', activityDialog);
  if (r.role !== 'superadmin') add('Hapus', 'btn-danger btn-sm', deleteDialog);
  return wrap;
}

/* ---------- status akun ---------- */
async function statusDialog(u, table, status) {
  const labels = { active: 'aktifkan kembali', inactive: 'nonaktifkan', suspended: 'tangguhkan' };
  const msgs = {
    active: `Akun <b>${u.email}</b> dapat login dan menggunakan sistem kembali.`,
    inactive: `Akun <b>${u.email}</b> tidak akan dapat login atau mengakses platform (sesi aktif langsung dicabut; dokumen & data terkunci).`,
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
    ? '<div class="alert alert-warn small">Proteksi: Superadmin terakhir tidak dapat diturunkan perannya.</div>'
    : '<div class="alert alert-info small">Perubahan role langsung berlaku terhadap seluruh menu, RLS database, dan akses dokumen. Unit penugasan sebaiknya disesuaikan setelah role berubah.</div>';
  const m = modal({
    title: 'Ubah Role - ' + (u.full_name || u.email),
    body: `<div class="col gap-8">
      <p class="small muted">Peran menentukan menu dan hak akses (RBAC + Unit-Based Access Control). Perubahan tercatat di audit log.</p>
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

/* ---------- ATUR UNIT PENUGASAN (multi-select, maks 4) ---------- */
async function unitsDialog(u, table) {
  if (u.role === 'applicant') {
    return toast('Akun pelamar tidak menggunakan unit penugasan internal.', 'warn');
  }
  let units = [];
  let current = [];
  const m = modal({
    title: `Unit Penugasan - ${u.full_name || u.email}`,
    size: 'md',
    body: `<div class="col gap-8">
      <div class="alert alert-info small">Pilih 1–4 unit dari master unit formasi. Satu unit dapat ditangani beberapa akun.
      Perubahan <b>langsung berlaku</b> terhadap akses data (RLS) dan dokumen (Apps Script), dan tercatat di audit log.</div>
      <div class="flex-between">
        <span class="unit-counter" id="uu-count">0 / 4 unit dipilih</span>
        <span class="small muted" id="uu-cur"></span>
      </div>
      <div class="unit-select" id="uu-list"><div class="state-box small"><div class="spinner"></div><div>Memuat master unit…</div></div></div>
      <div id="uu-error"></div>
    </div>`,
    footer: `<button class="btn btn-ghost" data-cancel>Batal</button>
             <button class="btn btn-primary" id="uu-save">Simpan Penugasan</button>`
  });
  m.root.querySelector('[data-cancel]').onclick = () => m.close();

  try {
    [units, current] = await Promise.all([listMasterUnits(), getUserUnits(u.id)]);
    units = units || [];
    current = current || [];
  } catch (e) {
    m.body.querySelector('#uu-list').innerHTML = `<div class="state-box small">${e.message}</div>`;
    return;
  }
  if (!units.length) {
    m.body.querySelector('#uu-list').innerHTML =
      '<div class="state-box small">Belum ada unit pada master formasi. Buat formasi terlebih dahulu (nama unit diambil dari kolom Unit Penempatan formasi).</div>';
    m.root.querySelector('#uu-save').disabled = true;
    return;
  }

  function refresh() {
    const sel = m.body.querySelectorAll('.unit-option.selected').length;
    const c = m.body.querySelector('#uu-count');
    c.textContent = `${sel} / 4 unit dipilih`;
    c.classList.toggle('limit', sel > 4);
  }

  const list = m.body.querySelector('#uu-list');
  list.innerHTML = units.map((unit) => `
    <label class="unit-option ${current.includes(unit) ? 'selected' : ''}">
      <input type="checkbox" value="${escapeHtml(unit)}" ${current.includes(unit) ? 'checked' : ''} />
      <span>${escapeHtml(unit)}</span>
    </label>`).join('');
  list.querySelectorAll('.unit-option').forEach((opt) => {
    opt.querySelector('input').onchange = () => {
      const checked = list.querySelectorAll('input:checked');
      if (checked.length > 4) {
        opt.querySelector('input').checked = false;
        toast('Maksimal 4 unit per akun. Pilihan tidak ditambahkan.', 'warn', 5000);
        return;
      }
      opt.classList.toggle('selected', opt.querySelector('input').checked);
      refresh();
    };
  });
  m.body.querySelector('#uu-cur').textContent = current.length ? `Saat ini: ${current.join(', ')}` : 'Saat ini: belum ada unit';

  m.root.querySelector('#uu-save').onclick = async (e) => {
    const btn = e.currentTarget;
    const chosen = [...list.querySelectorAll('input:checked')].map((i) => i.value);
    const errBox = m.body.querySelector('#uu-error');
    errBox.innerHTML = '';
    if (!chosen.length) {
      errBox.innerHTML = '<div class="alert alert-danger">Pilih minimal 1 unit.</div>';
      return;
    }
    if (chosen.length > 4) {
      errBox.innerHTML = '<div class="alert alert-danger">Maksimal 4 unit per akun.</div>';
      return;
    }
    setBtnLoading(btn, true);
    try {
      await setUserUnits(u.id, chosen);
      toast(`Unit penugasan ${u.email} tersimpan (${chosen.length} unit). Berlaku segera.`, 'success', 6000);
      m.close();
      table.reload();
    } catch (err) {
      errBox.innerHTML = `<div class="alert alert-danger">${err.message}</div>`;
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

/* ---------- hapus akun permanen ---------- */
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
function detailDialog(u, table) {
  const s = accountStatusOf(u.account_status);
  const units = (u.user_units || []).map((x) => x.unit_name);
  const m = modal({
    title: 'Detail Akun',
    size: 'md',
    body: `<div class="info-list">
      <div class="info-row"><span class="k">Nama Pengguna</span><span class="v">${escapeHtml(u.full_name || '-')}</span></div>
      <div class="info-row"><span class="k">Email</span><span class="v">${escapeHtml(u.email)}</span></div>
      <div class="info-row"><span class="k">Role</span><span class="v">${ROLES[u.role] || u.role}</span></div>
      <div class="info-row"><span class="k">Unit Penugasan</span><span class="v">${u.role === 'applicant' ? 'tidak berlaku untuk pelamar' : (units.length ? units.join(', ') : 'belum ada unit')}</span></div>
      <div class="info-row"><span class="k">Status Akun</span><span class="v">${s.label}</span></div>
      <div class="info-row"><span class="k">Nomor HP</span><span class="v">${escapeHtml(u.phone || '-')}</span></div>
      <div class="info-row"><span class="k">Tanggal Registrasi</span><span class="v">${datetimeID(u.created_at)}</span></div>
      <div class="info-row"><span class="k">Terakhir Login</span><span class="v">${u.last_login_at ? datetimeID(u.last_login_at) : 'Belum pernah'}</span></div>
      <div class="info-row"><span class="k">ID Akun</span><span class="v small" style="word-break:break-all">${u.id}</span></div>
    </div>`,
    footer: `<button class="btn btn-outline" data-close>Tutup</button>
             <button class="btn btn-primary" id="user-history">Riwayat Aktivitas</button>
             ${u.role !== 'applicant' ? '<button class="btn btn-teal" id="user-units">Atur Unit</button>' : ''}`
  });
  m.root.querySelector('[data-close]').onclick = () => m.close();
  m.root.querySelector('#user-history').onclick = () => { m.close(); activityDialog(u, table); };
  m.root.querySelector('#user-units')?.addEventListener('click', () => { m.close(); unitsDialog(u, table); });
}

/* ---------- edit akun ---------- */
function editDialog(u, table) {
  const isApplicant = u.role === 'applicant';
  const m = modal({
    title: 'Edit Akun - ' + (u.full_name || u.email),
    body: `<div class="col gap-8">
      ${field('Nama Pengguna', `<input class="input" id="ed-name" value="${escapeHtml(u.full_name || '')}" />`)}
      ${field('Nomor HP', `<input class="input" id="ed-phone" value="${escapeHtml(u.phone || '')}" placeholder="08xxxxxxxxxx" />`)}
      ${field('Email', `<input type="email" class="input" id="ed-email" value="${escapeHtml(u.email)}" />`,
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
  void isApplicant;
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
      Setelah akun dibuat, tetapkan unit penugasan melalui tombol <b>Unit</b> pada tabel.</div>
      ${field('Nama Pengguna', `<input class="input" id="cr-name" placeholder="Nama lengkap" />`)}
      ${field('Email', `<input type="email" class="input" id="cr-email" placeholder="nama@dinkes.kukar.go.id" />`)}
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
