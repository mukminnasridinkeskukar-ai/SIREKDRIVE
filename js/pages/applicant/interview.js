/** SIREK - Tes Wawancara: jadwal, pewawancara, status, hasil. */
import { pageHead, el, badge, emptyState, loading, errorState, infoList } from '../../ui.js';
import { myApplications, myStageProgress } from '../../services/applications.js';
import { myApplicationRecords, myAssessments } from '../../services/schedules.js';
import { datetimeID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Tes Wawancara',
    'Jadwal wawancara, informasi pewawancara (bila dipublikasi), status kehadiran, dan hasil.'));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const apps = await myApplications();
    box.innerHTML = '';
    if (!apps.length) return box.appendChild(emptyState('users', 'Belum ada lamaran'));

    for (const app of apps) {
      if (app.status === 'rejected') continue;
      const card = el(`<div class="app-card"></div>`);
      box.appendChild(card);
      card.appendChild(el(`<div class="flex-between wrap mb-8"><h3>${app.formation_name}</h3>${badge(app.status)}</div>`));

      if (app.current_stage < 5) {
        card.appendChild(el(`<div class="alert alert-info">Tahap wawancara belum aktif untuk Anda. Status saat ini: <b>tahap ${app.current_stage}</b>.</div>`));
        continue;
      }

      const [rec, prog, assess] = await Promise.all([
        myApplicationRecords(app.id), myStageProgress(app.id), myAssessments(app.id)
      ]);
      const stage = (prog || []).find((s) => s.stage_no === 5);
      const iv = rec.interview;

      if (!iv) {
        card.appendChild(el(`<div class="alert alert-warn">Jadwal wawancara belum ditetapkan panitia.</div>`));
      } else {
        card.appendChild(infoList([
          ['Jadwal', datetimeID(iv.scheduled_at)],
          ['Lokasi / Tautan', iv.meet_link ? `<a href="${iv.meet_link}" target="_blank" rel="noopener">${iv.meet_link}</a>` : (iv.location || '-')],
          ['Instruksi', iv.instructions || '-'],
          ['Status', badge(iv.status)]
        ]));
      }

      if (stage) {
        card.appendChild(el(`<div class="alert ${stage.status === 'passed' ? 'alert-success' : stage.status === 'failed' ? 'alert-danger' : 'alert-info'} mt-12">
          <b>Status kelulusan:</b> ${badge(stage.status)}
          ${stage.score != null ? ` &bull; <b>Nilai: ${stage.score}</b>` : ''}
          ${stage.notes ? `<br><span class="small">${stage.notes}</span>` : ''}
        </div>`));
      }

      if (assess.interview.length) {
        const b = el(`<div class="mt-12"><h3 class="mb-8">Hasil Wawancara</h3></div>`);
        assess.interview.forEach((ia) => {
          b.appendChild(infoList([
            ['Pewawancara', ia.profiles?.full_name || '-'],
            ['Nilai Total', `<b>${ia.total ?? '-'}</b>`],
            ['Rekomendasi', badge(ia.recommendation)],
            ['Catatan', ia.notes || '-']
          ]));
        });
        card.appendChild(b);
      }
    }
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}
