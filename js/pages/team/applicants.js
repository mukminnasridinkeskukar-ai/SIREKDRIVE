/** SIREK - Manajemen akun pelamar & pengguna (tim rekrutmen). */
import { pageHead, el, toast, badge, dataTable, confirmDialog, field } from '../../ui.js';
import { listAccounts, setUserActive } from '../../services/profiles.js';
import { writeLog } from '../../services/stats.js';
import { ROLES } from '../../constants.js';
import { datetimeID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Akun Pelamar',
    'Aktifkan / nonaktifkan akun pelamar unit Anda. Ubah role, reset password, dan unit penugasan ditangani Superadmin melalui menu Manajemen Pengguna.'));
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
        if (r.role !== 'applicant' && ctx.role !== 'superadmin') {
          wrap.appendChild(el('<span class="small muted">kelola via Superadmin</span>'));
          return wrap;
        }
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
