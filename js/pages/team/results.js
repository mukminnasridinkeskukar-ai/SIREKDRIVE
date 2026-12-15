/** SIREK - Penetapan & publikasi hasil akhir (tim). */
import { pageHead, el, toast, badge, dataTable, confirmDialog, modal, field } from '../../ui.js';
import { listApplications, setFinalResult } from '../../services/applications.js';
import { formationOptions } from '../../services/formations.js';
import { writeLog } from '../../services/stats.js';
import { stageName } from '../../constants.js';
import { datetimeID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Hasil Akhir Seleksi',
    'Tetapkan status akhir (LULUS/TIDAK LULUS), unit penempatan, dan instruksikan publikasi resmi.'));
  const box = el('<div></div>');
  root.appendChild(box);

  const table = dataTable({
    columns: [
      { key: 'participant_no', label: 'Peserta', render: (r) => `<div class="row-title">${r.participant_no}</div><div class="small muted">${r.profiles?.full_name || '-'}</div>` },
      { key: 'formation', label: 'Formasi', render: (r) => `${r.formations?.code || '-'}<div class="small muted">${r.formations?.name || ''}</div>` },
      { key: 'current_stage', label: 'Tahap', render: (r) => stageName(r.current_stage) },
      { key: 'status', label: 'Status Lamaran', render: (r) => badge(r.status) },
      { key: 'applied_at', label: 'Diajukan', render: (r) => datetimeID(r.applied_at) },
      { key: 'actions', label: 'Aksi', tdClass: 'actions', render: (r) => {
        const b = el(`<button class="btn btn-primary btn-sm" ${r.current_stage < 7 && r.status !== 'completed' ? 'disabled title="Selesaikan tahapan 6 (kesehatan) terlebih dahulu"' : ''}>Tetapkan Hasil</button>`);
        b.onclick = () => finalDialog(r, table);
        return b;
      } }
    ],
    perPage: 10,
    fetchPage: async (page, perPage, filters) => listApplications(page, perPage, filters),
    toolbar: async (container, apply) => {
      const formations = await formationOptions();
      container.appendChild(el(`<div class="filter-bar">
        ${field('Formasi', `<select class="input" id="fr-f"><option value="">Semua Formasi</option>
          ${formations.map((f) => `<option value="${f.id}">${f.code} - ${f.name}</option>`).join('')}</select>`)}
        <button class="btn btn-primary btn-sm" id="fr-apply">Terapkan</button>
      </div>`));
      container.querySelector('#fr-apply').onclick = () => apply({ formation: container.querySelector('#fr-f').value });
    },
    emptyTitle: 'Tidak ada lamaran'
  });
  box.appendChild(table.root);
}

function finalDialog(row, table) {
  const m = modal({
    title: `Hasil Akhir - ${row.participant_no}`,
    body: `
      <div class="info-list mb-12">
        <div class="info-row"><span class="k">Pelamar</span><span class="v">${row.profiles?.full_name || '-'}</span></div>
        <div class="info-row"><span class="k">Formasi</span><span class="v">${row.formations?.name || '-'}</span></div>
        <div class="info-row"><span class="k">Nomor Peserta</span><span class="v"><b>${row.participant_no}</b></span></div>
      </div>
      ${field('Status Akhir', `<select id="fin-status">
        <option value="passed">LULUS</option>
        <option value="failed">TIDAK LULUS</option>
      </select>`, { required: true })}
      ${field('Unit Penempatan (bila lulus)', `<input id="fin-placement" placeholder="contoh: Puskesmas Tenggarong" />`)}
      ${field('Instruksi Tindak Lanjut', `<textarea id="fin-followup" placeholder="Contoh: segera lengkapi berkas penempatan melalui notifikasi resmi"></textarea>`)}
      <label class="check-line mt-12"><input type="checkbox" id="fin-publish" /> Publikasi sekarang (terlihat pelamar + notifikasi)</label>`,
    footer: `<button class="btn btn-primary" id="fin-save">Simpan Hasil Akhir</button>`
  });
  m.root.querySelector('#fin-status').onchange = (e) => {
    m.root.querySelector('#fin-placement').disabled = e.target.value !== 'passed';
  };
  m.root.querySelector('#fin-save').onclick = async (e) => {
    const btn = e.currentTarget;
    const passed = m.root.querySelector('#fin-status').value === 'passed';
    const ok = await confirmDialog({
      title: 'Simpan hasil akhir?',
      message: `Pelamar <b>${row.profiles?.full_name}</b> akan ditetapkan <b>${passed ? 'LULUS' : 'TIDAK LULUS'}</b>. Tindakan ini tercatat di audit log.`,
      okText: 'Ya, Tetapkan', danger: !passed
    });
    if (!ok) return;
    setBtnLoading(btn, true);
    try {
      await setFinalResult(row.id, passed, {
        placement: m.root.querySelector('#fin-placement').value || null,
        followUp: m.root.querySelector('#fin-followup').value || null,
        publish: m.root.querySelector('#fin-publish').checked
      });
      await writeLog('final_result_ui', 'applications', row.id, { passed });
      toast('Hasil akhir tersimpan.', 'success');
      m.close();
      table.reload();
    } catch (err) { toast(err.message, 'error', 5000); setBtnLoading(btn, false); }
  };
}
