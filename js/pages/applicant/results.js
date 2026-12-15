/** SIREK - Hasil seleksi: progres seluruh tahapan + nilai yang dipublikasi. */
import { pageHead, el, badge, emptyState, loading, errorState, stageLine, infoList } from '../../ui.js';
import { myApplications, myStageProgress } from '../../services/applications.js';
import { STAGES, stageName } from '../../constants.js';
import { datetimeID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Hasil Seleksi',
    'Status kelulusan tiap tahapan. Nilai/catatan tampil setelah dipublikasi panitia.'));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const apps = await myApplications();
    box.innerHTML = '';
    if (!apps.length) return box.appendChild(emptyState('chart', 'Belum ada lamaran'));

    for (const app of apps) {
      const prog = await myStageProgress(app.id);
      const card = el(`<div class="app-card"></div>`);
      box.appendChild(card);
      card.appendChild(el(`<div class="flex-between wrap mb-8"><h3>${app.formation_name} <span class="badge badge-teal">${app.participant_no}</span></h3>${badge(app.status)}</div>`));
      const statuses = {};
      (prog || []).forEach((s) => { statuses[s.stage_no] = s.status; });
      card.appendChild(stageLine(app.current_stage, statuses));

      const rows = el('<div class="mt-12"></div>');
      for (const s of prog || []) {
        rows.appendChild(infoList([
          [stageName(s.stage_no), `${badge(s.status)}${s.score != null ? ` &bull; Nilai: <b>${s.score}</b>` : ''}${s.decided_at ? ` &bull; ${datetimeID(s.decided_at)}` : ''}${s.notes ? `<br><span class="small muted">Catatan: ${s.notes}</span>` : ''}`]
        ]));
      }
      card.appendChild(rows);
    }
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}
