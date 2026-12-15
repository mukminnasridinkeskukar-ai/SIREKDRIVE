/** SIREK - Dashboard Pelamar: ringkasan status, progres, jadwal, notifikasi. */
import { pageHead, statCard, el, badge, emptyState, loading, errorState, stageLine } from '../../ui.js';
import { applicantDashboard } from '../../services/stats.js';
import { stageName, statusOf } from '../../constants.js';
import { datetimeID, dateID, initials } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead(
    `Selamat datang, ${(ctx.profile?.full_name || 'Pelamar').split(' ')[0]}`,
    'Ringkasan status pendaftaran dan tahapan seleksi Anda.',
    `<a class="btn btn-teal" href="#/formasi">Ajukan Lamaran</a>`
  ));

  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading('Memuat ringkasan…'));

  try {
    const d = await applicantDashboard();
    box.innerHTML = '';

    const bio = d.biodata;
    const complete = !!(bio && bio.nik && bio.date_of_birth && bio.address && bio.phone);

    // kartu statistik
    const stats = el('<div class="grid grid-4"></div>');
    stats.appendChild(statCard({ icon: 'briefcase', tone: 'navy', label: 'Lamaran Diajukan', value: d.applications.length }));
    stats.appendChild(statCard({ icon: 'file', tone: 'teal',
      label: 'Dokumen', value: `${d.docs.approved}/${d.docs.total}`,
      hint: d.docs.pending ? `${d.docs.pending} menunggu verifikasi` : 'Semua terverifikasi' }));
    stats.appendChild(statCard({ icon: 'clock', tone: 'amber', label: 'Jadwal Terdekat', value: d.next_schedules.length || '-' }));
    stats.appendChild(statCard({ icon: 'bell', tone: 'blue', label: 'Notifikasi Baru', value: d.unread_notifications }));
    box.appendChild(stats);

    if (!complete) {
      box.appendChild(el(`<div class="alert alert-warn mt-16">
        <b>Biodata belum lengkap.</b> Lengkapi biodata (termasuk NIK) sebelum mengajukan lamaran.
        <a href="#/biodata">Isi biodata sekarang &rarr;</a></div>`));
    }

    // lamaran + progres tahapan
    const sec = el(`<div class="card mt-16"><div class="card-head"><h2>Lamaran &amp; Progres Seleksi</h2>
      <a class="btn btn-ghost btn-sm" href="#/hasil-seleksi">Detail Hasil Seleksi</a></div>
      <div class="card-body"></div></div>`);
    const secBody = sec.querySelector('.card-body');
    if (!d.applications.length) {
      secBody.appendChild(emptyState('briefcase', 'Belum ada lamaran', 'Pilih formasi lowongan yang tersedia lalu ajukan lamaran Anda.'));
    } else {
      for (const app of d.applications) {
        const statuses = {};
        for (const s of d.stages) if (s.application_id === app.id) statuses[s.stage_no] = s.status;
        const card = el(`<div class="app-card">
          <div class="flex-between wrap mb-8">
            <h3>${app.formation_name} <span class="badge badge-teal">${app.participant_no}</span></h3>
            ${badge(app.status)}
          </div>
          <div class="small muted mb-12">Unit penempatan: ${app.formation_unit} &bull; Diajukan ${datetimeID(app.applied_at)}</div>
        </div>`);
        card.appendChild(stageLine(app.current_stage, statuses));
        const cur = stageName(app.current_stage);
        card.appendChild(el(`<div class="small muted mt-8">Tahapan aktif: <b>${cur}</b></div>`));
        secBody.appendChild(card);
      }
    }
    box.appendChild(sec);

    // jadwal terdekat
    const sched = el(`<div class="grid grid-2 mt-16"></div>`);
    const schedCard = el(`<div class="card"><div class="card-head"><h2>Jadwal Tes Terdekat</h2></div><div class="card-body"></div></div>`);
    const scb = schedCard.querySelector('.card-body');
    if (!d.next_schedules.length) {
      scb.appendChild(emptyState('calendar', 'Belum ada jadwal aktif', 'Jadwal tes akan muncul di sini setelah panitia menetapkannya.'));
    } else {
      d.next_schedules.forEach((s) => {
        scb.appendChild(el(`<div class="info-row">
          <span class="k">${stageName(s.stage_no)}</span>
          <span class="v">${s.title}<br><small>${datetimeID(s.start_at)}${s.location ? ` &bull; ${s.location}` : ''}</small></span>
        </div>`));
      });
      scb.appendChild(el(`<div class="mt-12 small muted">Pantau menu Tahapan Seleksi untuk instruksi lengkap.</div>`));
    }
    sched.appendChild(schedCard);

    // pengumuman terbaru
    const annCard = el(`<div class="card"><div class="card-head"><h2>Pengumuman Terbaru</h2>
      <a class="btn btn-ghost btn-sm" href="#/pengumuman">Lihat Semua</a></div><div class="card-body"></div></div>`);
    const ab = annCard.querySelector('.card-body');
    if (!d.announcements.length) {
      ab.appendChild(emptyState('bell', 'Belum ada pengumuman'));
    } else {
      d.announcements.forEach((a) => {
        ab.appendChild(el(`<div class="ann-card cat-${a.category}" style="margin-bottom:10px">
          <div class="flex-between"><b>${a.title}</b>${badge(a.category)}</div>
          <div class="small muted mt-4">${datetimeID(a.published_at)}</div>
        </div>`));
      });
    }
    sched.appendChild(annCard);
    box.appendChild(sched);
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}
