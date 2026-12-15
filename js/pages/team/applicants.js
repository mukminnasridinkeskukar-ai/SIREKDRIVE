/** SIREK - Manajemen akun pelamar & pengguna (tim rekrutmen). */
import { pageHead, el, toast, badge, dataTable, confirmDialog, field } from '../../ui.js';
import { listAccounts, setUserRole, setUserActive, adminResetPassword } from '../../services/profiles.js';
import { writeLog } from '../../services/stats.js';
import { ROLES, DEFAULT_RESET_PASSWORD } from '../../constants.js';
import { datetimeID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Akun Pengguna',
    'Kelola akun pelamar dan penguji/pewawancara: aktif/nonaktif, peran, dan reset password. Manajemen penuh tersedia di menu Manajemen Pengguna.'));
  const box = el('<div></div>');
  root.appendChild(box);

  const table = dataTable({
    columns: [
      { key: 'full_name', label: 'Nama', render: (r) => `<div class="row-title">${r.full_name || '-'}</div><div class="small muted">${r.email}</div>` },
      { key: 'role', label: 'Peran', render: (r) => `<span class="badge ${r.role === 'applicant' ? 'badge-blue' : r.role === 'team' ? 'badge-purple' : 'badge-teal'}">${ROLES[r.role] || r.role}</span>` },
      { key: 'is_active', label: 'Status', render: (r) => badge(r.is_active ? 'active' : 'inactive') },
      { key: 'created_at', label: 'Terdaftar', render: (r) => datetimeID(r.created_at) },
      { key: 'actions', label: 'Aksi', tdClass: 'actions', render: (r) => {
        const wrap = document.createElement('div');
        wrap.className = 'flex gap-8';
        const toggle = document.createElement('button');
        toggle.className = 'btn btn-outline btn-sm';
        toggle.textContent = r.is_active ? 'Nonaktifkan' : 'Aktifkan';
        toggle.onclick = async () => {
          const ok = await confirmDialog({
            title: r.is_active ? 'Nonaktifkan akun?' : 'Aktifkan akun?',
            message: r.is_active
              ? 'Pengguna tidak akan dapat login/menggunakan sistem.'
              : 'Pengguna dapat login kembali.',
            okText: r.is_active ? 'Nonaktifkan' : 'Aktifkan',
            danger: r.is_active
          });
          if (!ok) return;
          try {
            await setUserActive(r.id, !r.is_active);
            await writeLog('toggle_account', 'profiles', r.id, { active: !r.is_active });
            toast('Status akun diperbarui.', 'success');
            table.reload();
          } catch (e) { toast(e.message, 'error'); }
        };
        wrap.appendChild(toggle);

        const roleBtn = document.createElement('button');
        roleBtn.className = 'btn btn-ghost btn-sm';
        roleBtn.textContent = 'Ubah Peran';
        roleBtn.onclick = () => roleDialog(r, table);
        wrap.appendChild(roleBtn);

        if (r.role === 'applicant') {
          const reset = document.createElement('button');
          reset.className = 'btn btn-ghost btn-sm';
          reset.textContent = 'Reset Password';
          reset.onclick = async () => {
            const ok = await confirmDialog({
              title: 'Reset password akun?',
              message: `Password akun <b>${r.email}</b> direset menjadi password sementara <code><b>${DEFAULT_RESET_PASSWORD}</b></code>. Pengguna wajib menggantinya saat login berikutnya.`,
              okText: 'Reset Password'
            });
            if (!ok) return;
            try {
              await adminResetPassword(r.id);
              await writeLog('admin_reset_password', 'profiles', r.id, { via: 'akun_pelamar' });
              toast(`Password ${r.email} direset ke password sementara.`, 'success', 7000);
            } catch (e) { toast(e.message, 'error', 6000); }
          };
          wrap.appendChild(reset);
        }
        return wrap;
      } }
    ],
    perPage: 10,
    fetchPage: async (page, perPage, filters) => listAccounts(page, perPage, filters),
    toolbar: (container, apply) => {
      container.appendChild(el(`<div class="filter-bar">
        ${field('Cari nama/email', `<input class="input" id="f-search" placeholder="cari…" />`)}
        ${field('Peran', `<select class="input" id="f-role">
          <option value="">Semua</option>
          <option value="applicant">Pelamar</option>
          <option value="team">Tim Rekrutmen</option>
          <option value="examiner">Penguji</option>
          <option value="interviewer">Pewawancara</option>
        </select>`)}
        <button class="btn btn-primary btn-sm" id="f-apply">Terapkan</button>
      </div>`));
      container.querySelector('#f-apply').onclick = () => apply({
        search: container.querySelector('#f-search').value.trim(),
        role: container.querySelector('#f-role').value
      });
    },
    emptyTitle: 'Belum ada akun terdaftar'
  });
  box.appendChild(table.root);
}

function roleDialog(user, table) {
  import('../../ui.js').then(({ modal }) => {
    const m = modal({
      title: 'Ubah Peran - ' + (user.full_name || user.email),
      body: `<div class="col gap-8">
        <p class="small muted">Peran menentukan menu dan hak akses (RBAC). Perubahan dicatat di audit log.</p>
        <select class="input" id="role-select">
          <option value="applicant" ${user.role === 'applicant' ? 'selected' : ''}>Pelamar</option>
          <option value="team" ${user.role === 'team' ? 'selected' : ''}>Tim Rekrutmen</option>
          <option value="examiner" ${user.role === 'examiner' ? 'selected' : ''}>Penguji</option>
          <option value="interviewer" ${user.role === 'interviewer' ? 'selected' : ''}>Pewawancara</option>
        </select>
        <div class="alert alert-warn small">Akun penguji/pewawancara juga perlu diaktifkan registri terkait bila ada kebutuhan khusus.</div>
      </div>`,
      footer: `<button class="btn btn-primary" id="role-save">Simpan</button>`
    });
    m.root.querySelector('#role-save').onclick = async () => {
      const role = m.root.querySelector('#role-select').value;
      try {
        await setUserRole(user.id, role);
        await writeLog('change_role', 'profiles', user.id, { role });
        toast('Peran diperbarui.', 'success');
        m.close();
        table.reload();
      } catch (e) { toast(e.message, 'error', 5000); }
    };
  });
}
