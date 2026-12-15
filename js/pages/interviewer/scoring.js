/**
 * SIREK - Lembar penilaian wawancara (pewawancara).
 * Kriteria & indikator resmi (5 x 20 poin). Total dihitung server (anti
 * manipulasi). Hanya peserta yang ditugaskan dapat dinilai.
 */
import { pageHead, el, toast, badge, loading, errorState, emptyState, confirmDialog, setBtnLoading } from '../../ui.js';
import { getInterviewerAssignments, upsertInterviewAssessment } from '../../services/applications.js';
import { INTERVIEW_CRITERIA } from '../../constants.js';
import { datetimeID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Lembar Penilaian Wawancara',
    'Nilai tiap indikator (0-20). Total dihitung otomatis di server agar transparan dan dapat diaudit.'));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const assignments = (await getInterviewerAssignments()) || [];
    box.innerHTML = '';
    if (!assignments.length) return box.appendChild(emptyState('users', 'Belum ada penugasan'));

    assignments.forEach((a) => {
      const asmt = a.assessment;
      const scores = asmt?.scores || {};
      const card = el(`<div class="app-card">
        <div class="flex-between wrap mb-8">
          <h3>${a.applicant_name} <span class="badge badge-teal">${a.participant_no}</span></h3>
          ${asmt?.submitted_at ? badge('graded') : badge('pending')}
        </div>
        <div class="small muted mb-12">${a.formation_name || '-'} &bull; NIK ${a.nik_masked || '-'}<br>
          Jadwal: ${datetimeID(a.scheduled_at)} ${a.location ? ' &bull; ' + a.location : ''}${a.meet_link ? ` &bull; <a href="${a.meet_link}" target="_blank" rel="noopener">tautan wawancara</a>` : ''}</div>
        ${a.instructions ? `<div class="alert alert-info small">${a.instructions}</div>` : ''}
        <div id="crit-${a.assignment_id}"></div>
        <div class="mt-12">
          <textarea class="input" id="note-${a.assignment_id}" placeholder="Catatan hasil wawancara…">${asmt?.notes || ''}</textarea>
        </div>
        <div class="score-total"><span>Total Nilai Wawancara</span><span class="st-val" id="tot-${a.assignment_id}">0</span></div>
        <div class="mt-12">
          <label class="small strong" style="display:block;margin-bottom:6px">Rekomendasi</label>
          <select class="input" id="rec-${a.assignment_id}" style="width:240px">
            <option value="recommended" ${asmt?.recommendation === 'recommended' ? 'selected' : ''}>Direkomendasikan</option>
            <option value="not_recommended" ${asmt?.recommendation === 'not_recommended' ? 'selected' : ''}>Tidak Direkomendasikan</option>
          </select>
        </div>
        <div class="mt-12 flex gap-8 wrap">
          <button class="btn btn-primary" data-save="${a.assignment_id}">Simpan & Kirim Penilaian</button>
          ${asmt?.submitted_at ? `<span class="small muted">Terkirim: ${datetimeID(asmt.submitted_at)}</span>` : ''}
        </div>
      </div>`);

      const critBox = card.querySelector(`#crit-${a.assignment_id}`);
      const inputs = {};
      INTERVIEW_CRITERIA.forEach((c) => {
        const row = el(`<div class="score-row">
          <span class="sr-label">${c.label}</span>
          <span class="sr-max">0 - ${c.max}</span>
          <input type="number" min="0" max="${c.max}" step="0.5" data-key="${c.key}" value="${scores[c.key] ?? ''}" />
        </div>`);
        const input = row.querySelector('input');
        inputs[c.key] = { input, max: c.max };
        input.oninput = () => {
          const v = Number(input.value || 0);
          if (v > c.max) input.value = c.max;
          updateTotal();
        };
        critBox.appendChild(row);
      });

      const totEl = card.querySelector(`#tot-${a.assignment_id}`);
      function updateTotal() {
        totEl.textContent = INTERVIEW_CRITERIA.reduce((s, c) => s + (Number(inputs[c.key].input.value) || 0), 0);
      }
      updateTotal();

      card.querySelector(`[data-save="${a.assignment_id}"]`).onclick = async (e) => {
        const btn = e.currentTarget;
        const payload = {};
        for (const c of INTERVIEW_CRITERIA) {
          const v = inputs[c.key].input.value;
          if (v === '' || isNaN(Number(v))) return toast(`Indikator "${c.label}" belum dinilai.`, 'error');
          if (Number(v) < 0 || Number(v) > c.max) return toast(`Nilai ${c.label} harus 0-${c.max}.`, 'error');
          payload[c.key] = Number(v);
        }
        const total = INTERVIEW_CRITERIA.reduce((s, c) => s + payload[c.key], 0);
        const ok = await confirmDialog({
          title: 'Kirim penilaian wawancara?',
          message: `Total nilai <b>${total}/100</b> untuk <b>${a.applicant_name}</b>.`,
          okText: 'Kirim'
        });
        if (!ok) return;
        setBtnLoading(btn, true);
        try {
          await upsertInterviewAssessment(a.assignment_id, payload, card.querySelector(`#note-${a.assignment_id}`).value.trim(), card.querySelector(`#rec-${a.assignment_id}`).value);
          toast('Penilaian terkirim ke sistem.', 'success');
          render(root, ctx);
        } catch (err) { toast(err.message, 'error', 5000); setBtnLoading(btn, false); }
      };

      box.appendChild(card);
    });
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}
