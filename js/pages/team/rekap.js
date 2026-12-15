/** SIREK - Rekapitulasi nilai seluruh tahapan + export CSV/PDF. */
import { pageHead, el, toast, badge, dataTable, field } from '../../ui.js';
import { getRekap } from '../../services/applications.js';
import { formationOptions } from '../../services/formations.js';
import { toCSV, downloadCSV, writeLog } from '../../services/stats.js';
import { num } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Rekapitulasi Nilai',
    'Nilai seluruh tahapan per pelamar. Dapat difilter per formasi dan diekspor.',
    `<button class="btn btn-outline btn-sm" id="r-csv">Export Excel (CSV)</button>
     <button class="btn btn-outline btn-sm" id="r-pdf">Cetak PDF</button>`));
  const box = el('<div></div>');
  root.appendChild(box);

  let currentRows = [];

  const table = dataTable({
    columns: [
      { key: 'participant_no', label: 'Peserta', render: (r) => `<div class="row-title">${r.participant_no}</div><div class="small muted">${r.applicant_name}</div>` },
      { key: 'formation_name', label: 'Formasi', render: (r) => `${r.formation_name || '-'}<div class="small muted">${r.profession || ''}</div>` },
      { key: 'admin_score', label: 'Admin', render: (r) => scoreCell(r.admin_score, r.admin_status) },
      { key: 'cbt_score', label: 'CBT', render: (r) => scoreCell(r.cbt_score, r.cbt_status) },
      { key: 'skill_score', label: 'Skill', render: (r) => scoreCell(r.skill_score, r.skill_status) },
      { key: 'interview_score', label: 'Wawancara', render: (r) => scoreCell(r.interview_score, r.interview_status) },
      { key: 'medical_status', label: 'Kesehatan', render: (r) => statusCell(r.medical_status) },
      { key: 'final_status', label: 'Hasil Akhir', render: (r) => r.final_status ? badge(r.final_status) : '<span class="muted">-</span>' }
    ],
    perPage: 10,
    fetchPage: async (page, perPage, filters) => {
      const rows = (await getRekap(filters.formation || null)) || [];
      currentRows = rows;
      return { rows: rows.slice((page - 1) * perPage, page * perPage), total: rows.length };
    },
    toolbar: async (container, apply) => {
      const formations = await formationOptions();
      container.appendChild(el(`<div class="filter-bar">
        ${field('Formasi', `<select class="input" id="r-f"><option value="">Semua Formasi</option>
          ${formations.map((f) => `<option value="${f.id}">${f.code} - ${f.name}</option>`).join('')}</select>`)}
        <button class="btn btn-primary btn-sm" id="r-apply">Terapkan</button>
      </div>`));
      container.querySelector('#r-apply').onclick = () => apply({ formation: container.querySelector('#r-f').value });
    },
    emptyTitle: 'Belum ada data rekap'
  });
  box.appendChild(table.root);

  root.querySelector('#r-csv').onclick = () => {
    if (!currentRows.length) return toast('Belum ada data untuk diekspor.', 'warn');
    const csv = toCSV([
      { label: 'No Peserta', key: 'participant_no' },
      { label: 'Nama', key: 'applicant_name' },
      { label: 'Formasi', key: 'formation_name' },
      { label: 'Profesi', key: 'profession' },
      { label: 'Nilai Administrasi', value: (r) => r.admin_score ?? '' },
      { label: 'Status Admin', value: (r) => r.admin_status || '' },
      { label: 'Nilai CBT', value: (r) => r.cbt_score ?? '' },
      { label: 'Status CBT', value: (r) => r.cbt_status || '' },
      { label: 'Nilai Skill', value: (r) => r.skill_score ?? '' },
      { label: 'Status Skill', value: (r) => r.skill_status || '' },
      { label: 'Nilai Wawancara', value: (r) => r.interview_score ?? '' },
      { label: 'Status Wawancara', value: (r) => r.interview_status || '' },
      { label: 'Status Kesehatan', value: (r) => r.medical_status || '' },
      { label: 'Hasil Akhir', value: (r) => r.final_status || '' }
    ], currentRows);
    downloadCSV(`rekap-nilai-sirek-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    writeLog('export_rekap_csv', null, null, { rows: currentRows.length });
    toast('File CSV diunduh (buka dengan Excel).', 'success');
  };
  root.querySelector('#r-pdf').onclick = () => window.print();
}

function scoreCell(score, status) {
  return `<div>${score != null ? `<b>${num(score, 2)}</b>` : '<span class="muted">-</span>'} ${statusCell(status)}</div>`;
}
function statusCell(status) {
  if (!status) return '';
  const b = badge(status);
  return b;
}
