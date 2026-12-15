/** SIREK v3 - Dashboard Pewawancara: statistik peserta & penilaian wawancara unit penugasan. */
import { pageHead, el, statCard, loading, errorState, emptyState, badge, hbars, infoList } from '../../ui.js';
import { getInterviewerAssignments } from '../../services/applications.js';
import { openAssessmentDetail } from '../examiner/scoring.js';
import { datetimeID, num } from '../../format.js';

export async function render(root, ctx) {
  const isSuper = ctx?.role === 'superadmin';
  const unitLine = isSuper
    ? 'Akses penuh seluruh unit (Superadmin). NIK peserta disamarkan.'
    : (ctx?.units?.length
        ? `Unit penugasan Anda: <b>${ctx.units.join(', ')}</b>. NIK peserta disamarkan.`
        : 'Belum ada unit penugasan — hubungi Superadmin untuk penugasan unit.');
  root.appendChild(pageHead('Dashboard Pewawancara', unitLine,
    `<a class="btn btn-teal" href="#/penilaian-wawancara">Lembar Penilaian</a>`));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const assignments = (await getInterviewerAssignments()) || [];
    box.innerHTML = '';

    const done = assignments.filter((a) => a.assessment?.submitted_at);
    const todo = assignments.filter((a) => !a.assessment?.submitted_at);
    const scored = done.filter((a) => a.assessment?.total != null);
    const avg = scored.length
      ? Math.round(scored.reduce((s, a) => s + Number(a.assessment.total), 0) / scored.length * 100) / 100
      : null;
    const rec = done.filter((a) => a.assessment?.recommendation === 'recommended').length;

    const g = el('<div class="grid grid-4"></div>');
    g.appendChild(statCard({ icon: 'users', tone: 'navy', label: 'Total Peserta Wawancara', value: assignments.length }));
    g.appendChild(statCard({ icon: 'clock', tone: 'amber', label: 'Belum Dinilai', value: todo.length }));
    g.appendChild(statCard({ icon: 'check', tone: 'green', label: 'Sudah Dinilai', value: done.length }));
    g.appendChild(statCard({ icon: 'chart', tone: 'teal', label: 'Rata-rata Total Nilai', value: avg === null ? '-' : avg, hint: `Direkomendasikan: ${rec}/${done.length}` }));
    box.appendChild(g);

    const charts = el('<div class="grid grid-2 mt-16"></div>');
    const byForm = {};
    for (const a of assignments) {
      const k = a.formation_name || '-';
      byForm[k] = byForm[k] || { total: 0, done: 0 };
      byForm[k].total++;
      if (a.assessment?.submitted_at) byForm[k].done++;
    }
    const chart1 = el(`<div class="card chart-card"><div class="card-head"><h2>Progres Wawancara per Formasi</h2></div><div class="card-body"></div></div>`);
    const c1 = chart1.querySelector('.card-body');
    const formKeys = Object.keys(byForm);
    if (formKeys.length) {
      c1.appendChild(hbars({ items: formKeys.map((k) => ({ label: k, value: `${byForm[k].done}/${byForm[k].total}` })), color: 'linear-gradient(90deg,#0f9d8f,#22d3ee)' }));
    } else c1.appendChild(el('<div class="state-box small">Belum ada data penugasan.</div>'));

    const chart2 = el(`<div class="card chart-card"><div class="card-head"><h2>Jadwal Wawancara Terdekat</h2></div><div class="card-body"></div></div>`);
    const c2 = chart2.querySelector('.card-body');
    const upcoming = assignments
      .filter((a) => !a.assessment?.submitted_at && a.scheduled_at)
      .sort((x, y) => new Date(x.scheduled_at) - new Date(y.scheduled_at)).slice(0, 5);
    if (upcoming.length) {
      for (const a of upcoming) {
        c2.appendChild(infoList([
          [datetimeID(a.scheduled_at), `<b>${a.applicant_name}</b> <span class="badge badge-teal">${a.participant_no}</span><br>
            <span class="small muted">${a.formation_name || '-'}${a.formation_unit ? ' • ' + a.formation_unit : ''} ${a.location ? '• ' + a.location : ''}${a.meet_link ? `<br><a href="${a.meet_link}" target="_blank" rel="noopener">${a.meet_link}</a>` : ''}</span>`]
        ]));
      }
    } else c2.appendChild(el('<div class="state-box small">Tidak ada jadwal menunggu penilaian.</div>'));
    charts.appendChild(chart1);
    charts.appendChild(chart2);
    box.appendChild(charts);

    const card = el(`<div class="card mt-16"><div class="card-head"><h2>Daftar Peserta Wawancara</h2></div><div class="card-body"></div></div>`);
    const body = card.querySelector('.card-body');
    if (!assignments.length) {
      body.appendChild(emptyState('users', 'Belum ada penugasan',
        'Penugasan dibuat oleh Tim Rekrutmen melalui jadwal massal tahap wawancara.'));
    } else {
      assignments.forEach((a) => {
        const row = el(`<div class="doc-item mb-8">
          <div class="di-meta">
            <div class="di-name"><b>${a.applicant_name}</b> <span class="badge badge-teal">${a.participant_no}</span></div>
            <div class="di-sub">NIK ${a.nik_masked || '-'} • ${a.formation_name || '-'}${a.formation_unit ? ' • Unit: ' + a.formation_unit : ''} • ${datetimeID(a.scheduled_at)} ${a.location ? '• ' + a.location : ''}</div>
          </div>
          ${a.assessment ? `<span style="display:inline-flex;gap:6px;align-items:center">Total: <b>${num(a.assessment.total, 2)}</b> ${badge(a.assessment.recommendation)}</span>` : badge('pending')}
          <button class="btn btn-outline btn-sm">Detail</button>
        </div>`);
        row.querySelector('button').onclick = () => openAssessmentDetail(a.application_id, a);
        body.appendChild(row);
      });
    }
    box.appendChild(card);
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}
