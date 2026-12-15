/**
 * SIREK v3 - Lembar penilaian tes skill (penguji).
 * Hanya peserta yang ditugaskan dan berada di unit penugasan penguji (server-side).
 * NIK disamarkan. Detail peserta menyediakan biodata + preview dokumen (validasi
 * unit di Apps Script). Penguji tidak dapat mengubah data lamaran/biodata/hasil
 * penguji lain, dan tidak dapat melakukan verifikasi administrasi.
 */
import { pageHead, el, toast, badge, loading, errorState, emptyState, confirmDialog, infoList, setBtnLoading, drawer } from '../../ui.js';
import { getExaminerAssignments, getAssessmentDetail, upsertSkillAssessment } from '../../services/applications.js';
import { openDocPreview } from '../../preview.js';
import { datetimeID, fileSize, num } from '../../format.js';
import { docTypeName } from '../../constants.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Lembar Penilaian Tes Skill',
    'Input nilai (0-100), catatan hasil pengujian, dan rekomendasi. Hasil terkirim langsung ke database.',
    unitBadge(ctx)));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const assignments = (await getExaminerAssignments()) || [];
    box.innerHTML = '';
    if (!assignments.length) return box.appendChild(emptyState('clipboard', 'Belum ada penugasan',
      'Anda akan menerima daftar peserta setelah Tim Rekrutmen/Superadmin menugaskan Anda pada unit formasi terkait.'));

    assignments.forEach((a) => {
      const asmt = a.assessment;
      const card = el(`<div class="app-card">
        <div class="flex-between wrap mb-8">
          <h3>${a.applicant_name} <span class="badge badge-teal">${a.participant_no}</span></h3>
          <div class="flex gap-8">
            <button class="btn btn-outline btn-sm" data-detail="${a.assignment_id}">Detail Peserta</button>
            ${asmt?.submitted_at ? badge('graded') : badge('pending')}
          </div>
        </div>
        <div class="small muted mb-12">${a.formation_name || '-'}${a.formation_unit ? ' &bull; Unit: ' + a.formation_unit : ''} &bull; ${a.skill_kind || '-'} &bull; NIK ${a.nik_masked || '-'}<br>
          Jadwal: ${datetimeID(a.scheduled_at)} ${a.location ? ' &bull; ' + a.location : ''}</div>
        ${a.instructions ? `<div class="alert alert-info small">${a.instructions}</div>` : ''}
      </div>`);

      const form = el(`<div class="score-form">
        <div class="score-row">
          <span class="sr-label">Nilai Tes Keterampilan</span>
          <span class="sr-max">0 - 100</span>
          <input type="number" min="0" max="100" step="0.5" id="sc-${a.assignment_id}" value="${asmt?.score ?? ''}" />
        </div>
        <div class="score-row">
          <span class="sr-label">Rekomendasi</span>
          <select class="input" id="rc-${a.assignment_id}" style="width:220px">
            <option value="recommended" ${asmt?.recommendation === 'recommended' ? 'selected' : ''}>Direkomendasikan</option>
            <option value="not_recommended" ${asmt?.recommendation === 'not_recommended' ? 'selected' : ''}>Tidak Direkomendasikan</option>
          </select>
        </div>
        <div class="mt-12">
          <textarea class="input" id="nt-${a.assignment_id}" placeholder="Catatan hasil pengujian (kekuatan, kelemahan, kualifikasi teknis)…">${asmt?.notes || ''}</textarea>
        </div>
        <div class="mt-12 flex gap-8 wrap">
          <button class="btn btn-primary" data-save="${a.assignment_id}">Simpan & Kirim Penilaian</button>
          ${asmt?.submitted_at ? `<span class="small muted">Terkirim: ${datetimeID(asmt.submitted_at)} (dapat diperbarui sebelum panitia memutuskan)</span>` : ''}
        </div>
      </div>`);
      card.appendChild(form);
      box.appendChild(card);

      card.querySelector(`[data-detail="${a.assignment_id}"]`).onclick = () => openAssessmentDetail(a.application_id, a);
      card.querySelector(`[data-save="${a.assignment_id}"]`).onclick = async (e) => {
        const btn = e.currentTarget;
        const score = card.querySelector(`#sc-${a.assignment_id}`).value;
        const recommendation = card.querySelector(`#rc-${a.assignment_id}`).value;
        const notes = card.querySelector(`#nt-${a.assignment_id}`).value.trim();
        if (score === '' || isNaN(Number(score)) || Number(score) < 0 || Number(score) > 100) {
          return toast('Nilai wajib diisi (0-100).', 'error');
        }
        const ok = await confirmDialog({
          title: 'Kirim penilaian?',
          message: `Nilai <b>${score}</b> (${recommendation === 'recommended' ? 'Direkomendasikan' : 'Tidak Direkomendasikan'}) untuk <b>${a.applicant_name}</b>.`,
          okText: 'Kirim'
        });
        if (!ok) return;
        setBtnLoading(btn, true);
        try {
          await upsertSkillAssessment(a.assignment_id, Number(score), notes, recommendation);
          toast('Penilaian terkirim ke sistem.', 'success');
          render(root, ctx);
        } catch (err) { toast(err.message, 'error', 5000); setBtnLoading(btn, false); }
      };
    });
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}

/** Chip unit penugasan untuk header halaman. */
function unitBadge(ctx) {
  if (!ctx) return '';
  if (ctx.units === null) return '<span class="unit-counter">Akses penuh (Superadmin)</span>';
  if (!ctx.units?.length) return '';
  return `<span class="unit-counter">${ctx.units.length} unit: ${ctx.units.slice(0, 2).join(', ')}${ctx.units.length > 2 ? '…' : ''}</span>`;
}

/** Drawer detail peserta: biodata + dokumen (preview via Apps Script). */
export async function openAssessmentDetail(applicationId, assign) {
  const d = drawer('Detail Peserta');
  d.body.appendChild(loading('Memuat detail peserta…'));
  let det;
  try {
    det = await getAssessmentDetail(applicationId);
  } catch (e) {
    d.body.innerHTML = '';
    d.body.appendChild(errorState(e.message));
    return;
  }
  d.body.innerHTML = '';

  const bio = det.biodata || {};
  const prof = det.profile || {};
  const app = det.application || {};
  const form = det.formation || {};

  d.body.appendChild(el(`<div class="flex-between wrap mb-8">
    <h3>${prof.full_name || '-'}</h3>
    <span class="badge badge-teal">${app.participant_no || '-'}</span>
  </div>`));
  d.body.appendChild(infoList([
    ['Formasi', `${form.code || '-'} - ${form.name || '-'}`],
    ['Unit Penempatan', form.unit || '-'],
    ['Profesi', form.profession || '-'],
    ['Email', prof.email || '-'],
    ['NIK (disamarkan)', bio.nik_masked || '-'],
    ['TTL', `${bio.place_of_birth || '-'}${bio.date_of_birth ? ', ' + datetimeID(bio.date_of_birth) : ''}`],
    ['Jenis Kelamin', bio.gender === 'L' ? 'Laki-laki' : bio.gender === 'P' ? 'Perempuan' : '-'],
    ['Pendidikan', `${bio.education_level || '-'} - ${bio.major || '-'} (${bio.institution || '-'})`],
    ['Profesi / STR', `${bio.profession || '-'}${bio.str_number ? ' &bull; STR ' + bio.str_number : ''}`],
    ['Pengalaman', bio.work_experience || '-']
  ]));

  if (assign) {
    d.body.appendChild(el(`<h3 class="mt-16">Jadwal ${assign.skill_kind ? 'Tes Skill' : 'Penugasan'}</h3>`));
    d.body.appendChild(infoList([
      ['Jenis', assign.skill_kind || '-'],
      ['Jadwal', datetimeID(assign.scheduled_at)],
      ['Lokasi', assign.location || '-'],
      ['Instruksi', assign.instructions || '-']
    ]));
  }

  d.body.appendChild(el('<h3 class="mt-16">Dokumen Pelamar</h3>'));
  const docs = det.documents || [];
  if (!docs.length) {
    d.body.appendChild(el('<div class="alert alert-warn">Belum ada dokumen diunggah pelamar.</div>'));
  } else {
    const list = el('<div class="doc-list"></div>');
    for (const doc of docs) {
      const item = el(`<div class="doc-item">
        <div class="di-icon">${/pdf/i.test(doc.mime_type) ? 'PDF' : /image/i.test(doc.mime_type) ? 'IMG' : 'DOC'}</div>
        <div class="di-meta">
          <div class="di-name">${docTypeName(doc.doc_type)}</div>
          <div class="di-sub">${doc.file_name} &bull; ${fileSize(doc.file_size)}</div>
        </div>
        ${badge(doc.verification_status)}
        <button class="btn btn-outline btn-sm">Preview</button>
      </div>`);
      item.querySelector('button').onclick = () => openDocPreview({
        fileId: doc.drive_file_id,
        fileName: doc.file_name,
        mimeType: doc.mime_type,
        title: docTypeName(doc.doc_type)
      });
      list.appendChild(item);
    }
    d.body.appendChild(list);
    d.body.appendChild(el('<div class="small muted mt-8">Preview dokumen divalidasi unit penugasan Anda oleh server panitia.</div>'));
  }
  void num;
}
