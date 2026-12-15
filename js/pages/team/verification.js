/**
 * SIREK - Verifikasi administrasi (tim): kelengkapan dokumen, preview file
 * Drive, setujui/tolak dokumen dengan catatan, lalu keputusan kelulusan.
 */
import { pageHead, el, toast, badge, dataTable, confirmDialog, modal, field, setBtnLoading, loading, errorState, infoList, stageLine, drawer } from '../../ui.js';
import { listApplications, verificationDetail, decideStage, publishCbtResult } from '../../services/applications.js';
import { verifyDocument } from '../../services/documents.js';
import { previewDriveFile } from '../../drive.js';
import { writeLog } from '../../services/stats.js';
import { formationOptions } from '../../services/formations.js';
import { DOC_TYPES, docTypeName, stageName } from '../../constants.js';
import { datetimeID, fileSize, maskNIK } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Verifikasi Administrasi',
    'Periksa kelengkapan dokumen pelamar, verifikasi berkas, dan tetapkan kelulusan seleksi administrasi.'));
  const box = el('<div></div>');
  root.appendChild(box);

  const table = dataTable({
    columns: [
      { key: 'participant_no', label: 'Peserta', render: (r) => `<div class="row-title">${r.participant_no}</div><div class="small muted">${r.profiles?.full_name || '-'}</div>` },
      { key: 'formation', label: 'Formasi', render: (r) => `${r.formations?.code || '-'}<div class="small muted">${r.formations?.name || ''}</div>` },
      { key: 'current_stage', label: 'Tahap', render: (r) => stageName(r.current_stage) },
      { key: 'status', label: 'Status', render: (r) => badge(r.status) },
      { key: 'applied_at', label: 'Diajukan', render: (r) => datetimeID(r.applied_at) },
      { key: 'actions', label: 'Aksi', tdClass: 'actions', render: (r) => {
        const b = el('<button class="btn btn-primary btn-sm">Verifikasi</button>');
        b.onclick = () => openDetail(r, table);
        return b;
      } }
    ],
    perPage: 10,
    fetchPage: async (page, perPage, filters) => listApplications(page, perPage, filters),
    toolbar: async (container, apply) => {
      const formations = await formationOptions();
      container.appendChild(el(`<div class="filter-bar">
        ${field('Formasi', `<select class="input" id="v-f"><option value="">Semua Formasi</option>
          ${formations.map((f) => `<option value="${f.id}">${f.code} - ${f.name}</option>`).join('')}</select>`)}
        ${field('Status', `<select class="input" id="v-s">
          <option value="">Semua</option>
          <option value="submitted">Terkirim</option>
          <option value="under_review">Dalam Verifikasi</option>
          <option value="in_progress">Proses Seleksi</option>
          <option value="rejected">Tidak Lolos</option>
          <option value="completed">Selesai</option>
        </select>`)}
        ${field('Tahapan', `<select class="input" id="v-t">
          <option value="">Semua</option>
          ${[2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}">${stageName(n)}</option>`).join('')}
        </select>`)}
        <button class="btn btn-primary btn-sm" id="v-apply">Terapkan</button>
      </div>`));
      container.querySelector('#v-apply').onclick = () => apply({
        formation: container.querySelector('#v-f').value,
        status: container.querySelector('#v-s').value,
        stage: container.querySelector('#v-t').value
      });
    },
    emptyTitle: 'Tidak ada lamaran sesuai filter'
  });
  box.appendChild(table.root);
}

async function openDetail(appRow, table) {
  const d = drawer('Detail Verifikasi Lamaran');
  d.body.appendChild(loading('Memuat detail pelamar…'));
  let detail;
  try {
    detail = await verificationDetail(appRow.id);
  } catch (e) {
    d.body.innerHTML = '';
    d.body.appendChild(errorState(e.message));
    return;
  }
  d.body.innerHTML = '';

  const bio = detail.biodata || {};
  const app = detail.application || {};

  // identitas (untuk verifikator, NIK boleh penuh)
  d.body.appendChild(el(`<h3>Identitas & Biodata</h3>`));
  d.body.appendChild(infoList([
    ['Nama', detail.profile?.full_name],
    ['Email', detail.profile?.email],
    ['NIK', `<b>${bio.nik || '-'}</b>`],
    ['TTL', `${bio.place_of_birth || '-'}${bio.date_of_birth ? ', ' + datetimeID(bio.date_of_birth) : ''}`],
    ['Jenis Kelamin', bio.gender === 'L' ? 'Laki-laki' : bio.gender === 'P' ? 'Perempuan' : '-'],
    ['Alamat', bio.address],
    ['HP / Email biodata', `${bio.phone || '-'} / ${bio.email || '-'}`],
    ['Pendidikan', `${bio.education_level || '-'} - ${bio.major || '-'} (${bio.institution || '-'}, ${bio.graduation_year || '-'})`],
    ['Profesi', bio.profession || '-'],
    ['STR/SIP', `${bio.str_number || '-'}${bio.str_expiry_date ? ' (s.d. ' + datetimeID(bio.str_expiry_date) + ')' : ''}`],
    ['Pengalaman', bio.work_experience || '-'],
    ['Nomor Peserta', `<b>${app.participant_no || '-'}</b>`],
    ['Formasi', `${detail.formation?.code || '-'} - ${detail.formation?.name || '-'}`]
  ]));

  // progres tahapan
  d.body.appendChild(el('<h3 class="mt-16">Progres Tahapan</h3>'));
  const statuses = {};
  (detail.stages || []).forEach((s) => { statuses[s.stage_no] = s.status; });
  d.body.appendChild(stageLine(app.current_stage || 2, statuses));
  const stagesBox = el('<div></div>');
  (detail.stages || []).forEach((s) => {
    if (s.stage_no === 1) return;
    stagesBox.appendChild(infoList([
      [stageName(s.stage_no), `${badge(s.status)}${s.score != null ? ` &bull; Nilai: <b>${s.score}</b>` : ''}`]
    ]));
  });
  d.body.appendChild(stagesBox);

  // dokumen + verifikasi per dokumen
  d.body.appendChild(el('<h3 class="mt-16">Dokumen Persyaratan</h3>'));
  const docsBox = el('<div class="col gap-12"></div>');
  if (!detail.documents.length) docsBox.appendChild(el('<div class="alert alert-warn">Belum ada dokumen diunggah.</div>'));
  for (const doc of detail.documents) {
    const item = el(`<div class="doc-card">
      <div class="flex-between wrap">
        <div><b>${docTypeName(doc.doc_type)}</b>
          <div class="doc-file">${doc.file_name} &bull; ${fileSize(doc.file_size)} &bull; ${datetimeID(doc.created_at)}</div></div>
        <div class="flex gap-8">${badge(doc.verification_status)}</div>
      </div>
      ${doc.verification_notes ? `<div class="small mt-8" style="color:var(--red)"><b>Catatan:</b> ${doc.verification_notes}</div>` : ''}
      <div class="flex gap-8 mt-12 wrap">
        <button class="btn btn-outline btn-sm" data-act="view">Preview</button>
        <button class="btn btn-success btn-sm" data-act="approve">Setujui</button>
        <button class="btn btn-danger-outline btn-sm" data-act="revision">Minta Perbaikan</button>
      </div>
    </div>`);
    item.querySelector('[data-act="view"]').onclick = async (e) => {
      e.currentTarget.disabled = true;
      try {
        const url = await previewDriveFile(doc.drive_file_id, doc.mime_type);
        const m = modal({
          title: `Preview - ${doc.file_name}`,
          size: 'modal-lg',
          body: /pdf/.test(doc.mime_type)
            ? `<iframe class="preview-frame" src="${url}"></iframe>`
            : /image\//.test(doc.mime_type)
              ? `<img src="${url}" style="max-width:100%;max-height:60vh" />`
              : `<div class="alert alert-info">Format tidak dapat dipratinjau. Gunakan unduh.</div>`,
          footer: `<a class="btn btn-primary" href="${url}" download="${doc.file_name}">Unduh</a>`
        });
      } catch (err) { toast(err.message, 'error'); }
      e.currentTarget.disabled = false;
    };
    item.querySelector('[data-act="approve"]').onclick = async () => {
      try {
        await verifyDocument(doc.id, 'approved', '');
        toast('Dokumen disetujui.', 'success');
        openDetail(appRow, table); // refresh drawer
      } catch (err) { toast(err.message, 'error'); }
    };
    item.querySelector('[data-act="revision"]').onclick = async () => {
      const notes = prompt('Catatan perbaikan untuk pelamar:', doc.verification_notes || '');
      if (notes === null) return;
      try {
        await verifyDocument(doc.id, 'revision', notes);
        toast('Catatan perbaikan terkirim.', 'success');
        openDetail(appRow, table);
      } catch (err) { toast(err.message, 'error'); }
    };
    docsBox.appendChild(item);
  }
  d.body.appendChild(docsBox);

  // nilai & publikasi CBT (jika sudah)
  if (detail.cbt_result) {
    d.body.appendChild(el('<h3 class="mt-16">Hasil CBT</h3>'));
    const cbt = detail.cbt_result;
    const row = el(`<div class="flex gap-12 wrap">
      <span>${badge(cbt.is_published ? 'published' : 'unpublished')}</span>
      <b>Nilai: ${cbt.score}</b> <span class="small muted">(benar ${cbt.correct_count}/${cbt.total_questions})</span>
      <button class="btn btn-outline btn-sm" id="cbt-publish">${cbt.is_published ? 'Sembunyikan Nilai' : 'Publikasi Nilai'}</button>
    </div>`);
    row.querySelector('#cbt-publish').onclick = async () => {
      try {
        await publishCbtResult(appRow.id, !cbt.is_published);
        toast('Status publikasi nilai CBT diperbarui.', 'success');
        openDetail(appRow, table);
      } catch (err) { toast(err.message, 'error'); }
    };
    d.body.appendChild(row);
  }

  // penilaian penguji/pewawancara
  if (detail.skill_assessments?.length) {
    d.body.appendChild(el('<h3 class="mt-16">Penilaian Tes Skill</h3>'));
    detail.skill_assessments.forEach((sa) => {
      d.body.appendChild(infoList([
        ['Penguji', sa.examiner_id],
        ['Nilai', `<b>${sa.score ?? '-'}</b>`],
        ['Rekomendasi', badge(sa.recommendation)],
        ['Catatan', sa.notes || '-']
      ]));
    });
  }
  if (detail.interview_assessments?.length) {
    d.body.appendChild(el('<h3 class="mt-16">Penilaian Wawancara</h3>'));
    detail.interview_assessments.forEach((ia) => {
      d.body.appendChild(infoList([
        ['Pewawancara', ia.interviewer_id],
        ['Total', `<b>${ia.total ?? '-'}</b>`],
        ['Rekomendasi', badge(ia.recommendation)],
        ['Catatan', ia.notes || '-']
      ]));
    });
  }
  if (detail.medical) {
    d.body.appendChild(el('<h3 class="mt-16">Tes Kesehatan</h3>'));
    d.body.appendChild(infoList([
      ['Status', badge(detail.medical.status)],
      ['Ringkasan', detail.medical.result_summary || '-']
    ]));
  }

  // keputusan tahapan aktif
  d.body.appendChild(el('<h3 class="mt-16">Keputusan Kelulusan Tahapan</h3>'));
  d.body.appendChild(el(`<div class="alert alert-info small">Kelulusan bertahap: pelamar hanya naik ke tahap berikutnya jika tahap aktif dinyatakan LULUS. Semua keputusan tercatat di audit log.</div>`));
  const decision = el(`<div class="col gap-12">
    ${field('Nilai / Skor (opsional)', `<input type="number" step="0.01" id="dec-score" placeholder="contoh: 78.5" />`)}
    ${field('Catatan evaluasi', `<textarea id="dec-notes" placeholder="Catatan keputusan (terlihat pelamar bila dipublikasi)"></textarea>`)}
    <div class="flex gap-8 wrap">
      <button class="btn btn-success" id="dec-pass">Lulus Tahap Aktif</button>
      <button class="btn btn-danger" id="dec-fail">Tidak Lulus</button>
    </div>
  </div>`);
  d.body.appendChild(decision);

  const activeStage = app.status === 'completed' ? null : app.current_stage;
  if (!activeStage || activeStage > 6) {
    decision.appendChild(el('<div class="small muted">Seluruh tahapan proses seleksi sudah selesai; gunakan menu Hasil Akhir untuk penetapan.</div>'));
    decision.querySelector('#dec-pass').disabled = true;
    decision.querySelector('#dec-fail').disabled = true;
  } else {
    decision.querySelector('#dec-pass').textContent = `Lulus ${stageName(activeStage)}`;
    decision.querySelector('#dec-fail').textContent = `Tidak Lulus ${stageName(activeStage)}`;
  }

  decision.querySelector('#dec-pass').onclick = async () => {
    if (!activeStage) return;
    const ok = await confirmDialog({
      title: `Lulus ${stageName(activeStage)}?`,
      message: `Pelamar <b>${detail.profile?.full_name}</b> akan dinyatakan LULUS pada ${stageName(activeStage)} dan naik ke tahap berikutnya.`,
      okText: 'Ya, Luluskan'
    });
    if (!ok) return;
    try {
      await decideStage(appRow.id, activeStage, true, {
        score: decision.querySelector('#dec-score').value || null,
        notes: decision.querySelector('#dec-notes').value || null,
        publish: true
      });
      toast('Keputusan tersimpan. Pelamar dinotifikasi.', 'success');
      table.reload();
      openDetail(appRow, table);
    } catch (err) { toast(err.message, 'error', 6000); }
  };
  decision.querySelector('#dec-fail').onclick = async () => {
    if (!activeStage) return;
    const ok = await confirmDialog({
      title: `Tidak Lulus ${stageName(activeStage)}?`,
      message: `Pelamar <b>${detail.profile?.full_name}</b> akan dinyatakan TIDAK LULUS pada ${stageName(activeStage)}. Tindakan ini menghentikan proses seleksi.`,
      okText: 'Ya, Tetapkan', danger: true
    });
    if (!ok) return;
    try {
      await decideStage(appRow.id, activeStage, false, {
        notes: decision.querySelector('#dec-notes').value || null,
        publish: true
      });
      toast('Keputusan tersimpan. Pelamar dinotifikasi.', 'success');
      table.reload();
      openDetail(appRow, table);
    } catch (err) { toast(err.message, 'error', 6000); }
  };
}

