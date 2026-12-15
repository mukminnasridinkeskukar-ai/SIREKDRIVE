/**
 * SIREK v3 - Lembar penilaian wawancara (pewawancara).
 * Hanya peserta yang ditugaskan dan berada di unit penugasan pewawancara
 * (server-side). NIK disamarkan; nilai per indikator dihitung server.
 * Pewawancara tidak dapat melakukan verifikasi administrasi maupun penilaian skill.
 */
import { pageHead, el, toast, badge, loading, errorState, emptyState, confirmDialog, setBtnLoading, infoList } from '../../ui.js';
import { getInterviewerAssignments, getAssessmentDetail, upsertInterviewAssessment } from '../../services/applications.js';
import { openAssessmentDetail } from '../examiner/scoring.js';
import { datetimeID } from '../../format.js';
import { INTERVIEW_CRITERIA } from '../../constants.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Lembar Penilaian Wawancara',
    'Input nilai per indikator (0-20), catatan, dan rekomendasi. Total dihitung otomatis oleh sistem.',
    unitBadge(ctx)));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const assignments = (await getInterviewerAssignments()) || [];
    box.innerHTML = '';
    if (!assignments.length) return box.appendChild(emptyState('clipboard', 'Belum ada penugasan',
      'Anda akan menerima daftar peserta setelah Tim Rekrutmen/Superadmin menjadwalkan wawancara pada unit formasi terkait.'));

    assignments.forEach((a) => {
      const asmt = a.assessment;
      const scores = asmt?.scores || {};
      const card = el(`<div class="app-card">
        <div class="flex-between wrap mb-8">
          <h3>${a.applicant_name} <span class="badge badge-teal">${a.participant_no}</span></h3>
          <div class="flex gap-8">
            <button class="btn btn-outline btn-sm" data-detail="${a.assignment_id}">Detail Peserta</button>
            ${asmt?.submitted_at ? badge('graded') : badge('pending')}
          </div>
        </div>
        <div class="small muted mb-12">${a.formation_name || '-'}${a.formation_unit ? ' &bull; Unit: ' + a.formation_unit : ''} &bull; ${a.profession || '-'} &bull; NIK ${a.nik_masked || '-'}<br>
          Jadwal: ${datetimeID(a.scheduled_at)} ${a.location ? ' &bull; ' + a.location : ''}
          ${a.meet_link ? `<br><a href="${a.meet_link}" target="_blank" rel="noopener">${a.meet_link}</a>` : ''}</div>
        ${a.instructions ? `<div class="alert alert-info small">${a.instructions}</div>` : ''}
      </div>`);

      const rows = INTERVIEW_CRITERIA.map((c) => `
        <div class="score-row">
          <span class="sr-label">${c.label}</span>
          <span class="sr-max">0 - ${c.max}</span>
          <input type="number" min="0" max="${c.max}" step="0.5" data-crit="${c.key}" value="${scores[c.key] ?? ''}" />
        </div>`).join('');
      const form = el(`<div class="score-form">
        ${rows}
        <div class="score-row">
          <span class="sr-label">Rekomendasi</span>
          <select class="input" id="rc-${a.assignment_id}" style="width:220px">
            <option value="recommended" ${asmt?.recommendation === 'recommended' ? 'selected' : ''}>Direkomendasikan</option>
            <option value="not_recommended" ${asmt?.recommendation === 'not_recommended' ? 'selected' : ''}>Tidak Direkomendasikan</option>
          </select>
        </div>
        <div class="mt-12">
          <textarea class="input" id="nt-${a.assignment_id}" placeholder="Catatan & rekomendasi wawancara…">${asmt?.notes || ''}</textarea>
        </div>
        <div class="score-total"><span>Total Indikator</span><span class="st-val" id="tt-${a.assignment_id}">${asmt?.total ?? 0}</span></div>
        <div class="mt-12 flex gap-8 wrap">
          <button class="btn btn-primary" data-save="${a.assignment_id}">Simpan & Kirim Hasil Wawancara</button>
          ${asmt?.submitted_at ? `<span class="small muted">Terkirim: ${datetimeID(asmt.submitted_at)} (dapat diperbarui sebelum panitia memutuskan)</span>` : ''}
        </div>
      </div>`);
      card.appendChild(form);
      box.appendChild(card);

      form.querySelectorAll('[data-crit]').forEach((inp) => {
        inp.oninput = () => {
          let t = 0;
          form.querySelectorAll('[data-crit]').forEach((i2) => { t += Number(i2.value) || 0; });
          form.querySelector(`#tt-${a.assignment_id}`).textContent = String(t);
        };
      });

      card.querySelector(`[data-detail="${a.assignment_id}"]`).onclick = () => openAssessmentDetail(a.application_id, a);
      card.querySelector(`[data-save="${a.assignment_id}"]`).onclick = async (e) => {
        const btn = e.currentTarget;
        const s = {};
        let total = 0;
        form.querySelectorAll('[data-crit]').forEach((i2) => { s[i2.dataset.crit] = Number(i2.value) || 0; total += s[i2.dataset.crit]; });
        const recommendation = form.querySelector(`#rc-${a.assignment_id}`).value;
        const notes = form.querySelector(`#nt-${a.assignment_id}`).value.trim();
        if (total <= 0) return toast('Isi minimal satu indikator penilaian.', 'error');
        const ok = await confirmDialog({
          title: 'Kirim hasil wawancara?',
          message: `Total nilai <b>${total}</b> (${recommendation === 'recommended' ? 'Direkomendasikan' : 'Tidak Direkomendasikan'}) untuk <b>${a.applicant_name}</b>.`,
          okText: 'Kirim'
        });
        if (!ok) return;
        setBtnLoading(btn, true);
        try {
          await upsertInterviewAssessment(a.assignment_id, s, notes, recommendation);
          toast('Hasil wawancara terkirim ke sistem.', 'success');
          render(root, ctx);
        } catch (err) { toast(err.message, 'error', 5000); setBtnLoading(btn, false); }
      };
    });
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}

function unitBadge(ctx) {
  if (!ctx) return '';
  if (ctx.units === null) return '<span class="unit-counter">Akses penuh (Superadmin)</span>';
  if (!ctx.units?.length) return '';
  return `<span class="unit-counter">${ctx.units.length} unit: ${ctx.units.slice(0, 2).join(', ')}${ctx.units.length > 2 ? '…' : ''}</span>`;
}

void infoList;
