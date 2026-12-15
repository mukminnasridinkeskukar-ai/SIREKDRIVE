/** SIREK - Tes Keterampilan (skill): jadwal, instruksi, status, hasil penguji. */
import { pageHead, el, badge, emptyState, loading, errorState, infoList } from '../../ui.js';
import { myApplications, myStageProgress } from '../../services/applications.js';
import { myApplicationRecords, myAssessments } from '../../services/schedules.js';
import { datetimeID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Tes Keterampilan',
    'Jadwal pelaksanaan, jenis keterampilan yang diuji, dan hasil penilaian penguji (sesuai publikasi panitia).'));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const apps = await myApplications();
    box.innerHTML = '';
    if (!apps.length) return box.appendChild(emptyState('activity', 'Belum ada lamaran'));

    for (const app of apps) {
      if (app.status === 'rejected') continue;
      const card = el(`<div class="app-card"></div>`);
      box.appendChild(card);
      card.appendChild(el(`<div class="flex-between wrap mb-8"><h3>${app.formation_name}</h3>${badge(app.status)}</div>`));

      if (app.current_stage < 4) {
        card.appendChild(el(`<div class="alert alert-info">Tahap tes keterampilan belum aktif untuk Anda. Status saat ini: <b>tahap ${app.current_stage}</b>.</div>`));
        continue;
      }

      const [rec, prog, assess] = await Promise.all([
        myApplicationRecords(app.id), myStageProgress(app.id), myAssessments(app.id)
      ]);
      const stage = (prog || []).find((s) => s.stage_no === 4);
      const skill = rec.skill;

      if (!skill) {
        card.appendChild(el(`<div class="alert alert-warn">Jadwal tes keterampilan belum ditetapkan panitia.</div>`));
      } else {
        card.appendChild(infoList([
          ['Jenis Keterampilan', `<b>${skill.skill_kind}</b>`],
          ['Kegiatan', skill.title],
          ['Jadwal', datetimeID(skill.scheduled_at)],
          ['Lokasi', skill.location || '-'],
          ['Instruksi', skill.instructions || '-'],
          ['Status Pelaksanaan', badge(skill.status)]
        ]));
      }

      if (stage) {
        card.appendChild(el(`<div class="alert ${stage.status === 'passed' ? 'alert-success' : stage.status === 'failed' ? 'alert-danger' : 'alert-info'} mt-12">
          <b>Status kelulusan:</b> ${badge(stage.status)}
          ${stage.score != null ? ` &bull; <b>Nilai: ${stage.score}</b>` : ''}
          ${stage.notes ? `<br><span class="small">${stage.notes}</span>` : ''}
        </div>`));
      }

      if (assess.skill.length) {
        const box2 = el(`<div class="mt-12"><h3 class="mb-8">Penilaian Penguji</h3></div>`);
        assess.skill.forEach((sa) => {
          box2.appendChild(infoList([
            ['Penguji', sa.profiles?.full_name || '-'],
            ['Nilai', `<b>${sa.score ?? '-'}</b>`],
            ['Rekomendasi', badge(sa.recommendation)],
            ['Catatan', sa.notes || '-']
          ]));
        });
        card.appendChild(box2);
      }
    }
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}
