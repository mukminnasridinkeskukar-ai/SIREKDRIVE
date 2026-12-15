/** SIREK - Dashboard Pewawancara: ringkasan penugasan wawancara. */
import { pageHead, el, statCard, loading, errorState, emptyState, badge, infoList } from '../../ui.js';
import { getInterviewerAssignments } from '../../services/applications.js';
import { datetimeID, num } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Dashboard Pewawancara',
    'Anda hanya melihat peserta yang ditugaskan kepadanya. NIK disamarkan sesuai kebijakan keamanan.',
    `<a class="btn btn-teal" href="#/penilaian-wawancara">Lembar Penilaian</a>`));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const assignments = (await getInterviewerAssignments()) || [];
    box.innerHTML = '';

    const done = assignments.filter((a) => a.assessment?.submitted_at);
    const g = el('<div class="grid grid-3"></div>');
    g.appendChild(statCard({ icon: 'clipboard', tone: 'navy', label: 'Total Penugasan', value: assignments.length }));
    g.appendChild(statCard({ icon: 'clock', tone: 'amber', label: 'Belum Dinilai', value: assignments.length - done.length }));
    g.appendChild(statCard({ icon: 'check', tone: 'green', label: 'Sudah Dinilai', value: done.length }));
    box.appendChild(g);

    const card = el(`<div class="card mt-16"><div class="card-head"><h2>Daftar Peserta Wawancara</h2></div><div class="card-body"></div></div>`);
    const body = card.querySelector('.card-body');
    if (!assignments.length) {
      body.appendChild(emptyState('users', 'Belum ada penugasan',
        'Penugasan dibuat oleh Tim Rekrutmen melalui jadwal massal tahap wawancara.'));
    } else {
      assignments.forEach((a) => {
        body.appendChild(infoList([
          [`${a.participant_no}`, `<b>${a.applicant_name}</b> &bull; NIK ${a.nik_masked || '-'}<br>
            <span class="small muted">${a.formation_name || '-'} &bull; ${a.profession || '-'}</span><br>
            <span class="small muted">${datetimeID(a.scheduled_at)} ${a.location ? ' &bull; ' + a.location : ''}${a.meet_link ? `<br><a href="${a.meet_link}" target="_blank" rel="noopener">${a.meet_link}</a>` : ''}</span><br>
            ${a.assessment ? `<span class="mt-4" style="display:inline-block">Total: <b>${num(a.assessment.total, 2)}</b> ${badge(a.assessment.recommendation)}</span>` : badge('pending')}
          `]
        ]));
      });
    }
    box.appendChild(card);
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}
