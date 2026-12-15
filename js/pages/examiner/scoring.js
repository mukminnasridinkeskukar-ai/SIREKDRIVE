/**
 * SIREK - Lembar penilaian tes skill (penguji).
 * Hanya peserta yang ditugaskan; NIK disamarkan; nilai dikirim via RPC dan
 * penguji tidak dapat mengubah data lamaran/biodata/hasil penguji lain.
 */
import { pageHead, el, toast, badge, loading, errorState, emptyState, confirmDialog, infoList, setBtnLoading } from '../../ui.js';
import { getExaminerAssignments } from '../../services/applications.js';
import { upsertSkillAssessment } from '../../services/applications.js';
import { datetimeID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Lembar Penilaian Tes Skill',
    'Input nilai (0-100), catatan hasil pengujian, dan rekomendasi. Hasil terkirim langsung ke database.'));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const assignments = (await getExaminerAssignments()) || [];
    box.innerHTML = '';
    if (!assignments.length) return box.appendChild(emptyState('clipboard', 'Belum ada penugasan',
      'Anda akan menerima daftar peserta setelah Tim Rekrutmen menugaskan Anda.'));

    assignments.forEach((a) => {
      const asmt = a.assessment;
      const card = el(`<div class="app-card">
        <div class="flex-between wrap mb-8">
          <h3>${a.applicant_name} <span class="badge badge-teal">${a.participant_no}</span></h3>
          ${asmt?.submitted_at ? badge('graded') : badge('pending')}
        </div>
        <div class="small muted mb-12">${a.formation_name || '-'} &bull; ${a.skill_kind || '-'} &bull; NIK ${a.nik_masked || '-'}<br>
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
