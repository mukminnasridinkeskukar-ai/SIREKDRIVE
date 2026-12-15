/** SIREK - Tes Kesehatan: jadwal, instruksi, status pelaksanaan & kelayakan. */
import { pageHead, el, badge, emptyState, loading, errorState, infoList } from '../../ui.js';
import { myApplications, myStageProgress } from '../../services/applications.js';
import { myApplicationRecords } from '../../services/schedules.js';
import { datetimeID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Tes Kesehatan',
    'Jadwal dan instruksi pemeriksaan kesehatan, status pelaksanaan, dan kelayakan sesuai kewenangan panitia.'));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const apps = await myApplications();
    box.innerHTML = '';
    if (!apps.length) return box.appendChild(emptyState('heart', 'Belum ada lamaran'));

    for (const app of apps) {
      if (app.status === 'rejected') continue;
      const card = el(`<div class="app-card"></div>`);
      box.appendChild(card);
      card.appendChild(el(`<div class="flex-between wrap mb-8"><h3>${app.formation_name}</h3>${badge(app.status)}</div>`));

      if (app.current_stage < 6) {
        card.appendChild(el(`<div class="alert alert-info">Tahap tes kesehatan belum aktif untuk Anda. Status saat ini: <b>tahap ${app.current_stage}</b>.</div>`));
        continue;
      }

      const [rec, prog] = await Promise.all([myApplicationRecords(app.id), myStageProgress(app.id)]);
      const stage = (prog || []).find((s) => s.stage_no === 6);
      const med = rec.medical;

      if (!med) {
        card.appendChild(el(`<div class="alert alert-warn">Jadwal tes kesehatan belum ditetapkan panitia.</div>`));
      } else {
        card.appendChild(infoList([
          ['Jadwal', datetimeID(med.scheduled_at)],
          ['Lokasi', med.location || '-'],
          ['Instruksi', med.instructions || '-'],
          ['Status Pelaksanaan', badge(med.status)],
          ['Ringkasan Hasil', med.result_summary || 'Belum ada (dirahasiakan sesuai kewenangan)'],
          ['Diperiksa oleh', med.examined_by || '-']
        ]));
      }

      if (stage) {
        card.appendChild(el(`<div class="alert ${stage.status === 'passed' ? 'alert-success' : stage.status === 'failed' ? 'alert-danger' : 'alert-info'} mt-12">
          <b>Kelayakan kesehatan:</b> ${badge(stage.status)}
          ${stage.notes ? `<br><span class="small">${stage.notes}</span>` : ''}
        </div>`));
      }
    }
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}
