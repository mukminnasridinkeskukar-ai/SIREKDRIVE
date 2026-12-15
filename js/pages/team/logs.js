/** SIREK - Log aktivitas pengguna (audit trail). */
import { pageHead, el, dataTable, field, badge } from '../../ui.js';
import { listLogs } from '../../services/stats.js';
import { datetimeID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Log Aktivitas',
    'Audit trail seluruh pengguna: login, keputusan tahapan, unggah dokumen, perubahan data, dan lainnya.'));
  const box = el('<div></div>');
  root.appendChild(box);

  const table = dataTable({
    columns: [
      { key: 'created_at', label: 'Waktu', render: (r) => datetimeID(r.created_at) },
      { key: 'user_email', label: 'Pengguna', render: (r) => `<div class="row-title">${r.user_email || '-'}</div><div class="small muted">${r.role || '-'}</div>` },
      { key: 'action', label: 'Aksi', render: (r) => `<span class="badge badge-teal">${r.action}</span>` },
      { key: 'entity', label: 'Objek', render: (r) => `${r.entity || '-'}${r.entity_id ? `<div class="small muted">${r.entity_id.slice(0, 8)}…</div>` : ''}` },
      { key: 'detail', label: 'Detail', render: (r) => {
        if (!r.detail) return '<span class="muted">-</span>';
        const s = JSON.stringify(r.detail);
        return `<span class="small" style="word-break:break-all">${s.length > 160 ? s.slice(0, 160) + '…' : s}</span>`;
      } }
    ],
    perPage: 20,
    fetchPage: (page, perPage, filters) => listLogs(page, perPage, filters),
    toolbar: (container, apply) => {
      container.appendChild(el(`<div class="filter-bar">
        ${field('Cari aksi/email', `<input class="input" id="l-q" placeholder="login, decide_stage…" />`)}
        ${field('Peran', `<select class="input" id="l-role">
          <option value="">Semua</option>
          <option value="applicant">Pelamar</option>
          <option value="team">Tim Rekrutmen</option>
          <option value="examiner">Penguji</option>
          <option value="interviewer">Pewawancara</option>
        </select>`)}
        <button class="btn btn-primary btn-sm" id="l-apply">Terapkan</button>
      </div>`));
      container.querySelector('#l-apply').onclick = () => apply({
        search: container.querySelector('#l-q').value.trim(),
        role: container.querySelector('#l-role').value
      });
    },
    emptyTitle: 'Belum ada aktivitas tercatat'
  });
  box.appendChild(table.root);
}
