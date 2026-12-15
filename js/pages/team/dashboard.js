/** SIREK - Dashboard Tim Rekrutmen: statistik real-time + grafik + rekap. */
import { pageHead, statCard, el, loading, errorState, hbars, donut, badge } from '../../ui.js';
import { teamDashboardStats } from '../../services/stats.js';
import { num } from '../../format.js';
import { TONES } from '../../constants.js';

export async function render(root, ctx) {
  const isSuper = ctx?.role === 'superadmin';
  const unitInfo = isSuper
    ? 'Akses penuh seluruh unit & seluruh proses rekrutmen.'
    : (ctx?.units?.length
        ? `Statistik terbatas pada unit penugasan Anda: <b>${ctx.units.join(', ')}</b>.`
        : 'Belum ada unit penugasan — data kosong sampai Superadmin menetapkan unit Anda.');
  root.appendChild(pageHead(isSuper ? 'Dashboard Superadmin' : 'Dashboard Monitoring',
    'Statistik real-time proses rekrutmen. ' + unitInfo,
    `<button class="btn btn-outline btn-sm" id="refresh-stats">Muat Ulang</button>`));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  async function load() {
    box.innerHTML = '';
    box.appendChild(loading('Menghitung statistik…'));
    try {
      const s = await teamDashboardStats();
      box.innerHTML = '';
      if (!s.is_superadmin && (!s.units || !s.units.length)) {
        box.appendChild(el(`<div class="alert alert-warn"><b>Belum ada unit penugasan.</b>
          Statistik dan data rekrutmen akan terkunci sampai Superadmin menetapkan unit penugasan akun Anda
          (menu Manajemen Pengguna &gt; kolom Unit Penugasan).</div>`));
      }

      // statistik utama
      const g1 = el('<div class="grid grid-4"></div>');
      g1.appendChild(statCard({ icon: 'users', tone: 'navy', label: 'Akun Pelamar', value: num(s.applicants_total) }));
      g1.appendChild(statCard({ icon: 'briefcase', tone: 'teal', label: 'Lamaran Masuk', value: num(s.applications_total) }));
      g1.appendChild(statCard({ icon: 'building', tone: 'purple', label: 'Formasi Dibuat', value: num(s.formations_total) }));
      g1.appendChild(statCard({ icon: 'heart', tone: 'blue', label: 'Total Kebutuhan (Kuota)', value: num(s.quota_total) }));
      box.appendChild(g1);

      const g2 = el('<div class="grid grid-4 mt-16"></div>');
      g2.appendChild(statCard({ icon: 'doccheck', tone: 'amber', label: 'Dokumen Belum Diverifikasi', value: num(s.docs_pending) }));
      g2.appendChild(statCard({ icon: 'check', tone: 'green', label: 'Lulus Administrasi', value: num(s.admin_passed) }));
      g2.appendChild(statCard({ icon: 'monitor', tone: 'navy', label: 'Peserta CBT', value: num(s.cbt_participants), hint: `Lulus: ${s.cbt_passed}` }));
      g2.appendChild(statCard({ icon: 'activity', tone: 'teal', label: 'Peserta Tes Skill', value: num(s.skill_participants), hint: `Lulus: ${s.skill_passed}` }));
      box.appendChild(g2);

      const g3 = el('<div class="grid grid-4 mt-16"></div>');
      g3.appendChild(statCard({ icon: 'users', tone: 'blue', label: 'Peserta Wawancara', value: num(s.interview_participants), hint: `Lulus: ${s.interview_passed}` }));
      g3.appendChild(statCard({ icon: 'heart', tone: 'red', label: 'Peserta Tes Kesehatan', value: num(s.medical_participants), hint: `Layak: ${s.medical_passed}` }));
      g3.appendChild(statCard({ icon: 'award', tone: 'green', label: 'Hasil Akhir Lulus', value: num(s.final_passed) }));
      g3.appendChild(statCard({ icon: 'x', tone: 'red', label: 'Hasil Akhir Tidak Lulus', value: num(s.final_failed) }));
      box.appendChild(g3);

      // grafik
      const charts = el('<div class="grid grid-2 mt-16"></div>');
      const byFormation = el(`<div class="card chart-card"><div class="card-head"><h2>Pelamar per Formasi</h2></div><div class="card-body"></div></div>`);
      const bfBody = byFormation.querySelector('.card-body');
      if (s.per_formation.length) {
        bfBody.appendChild(hbars({ items: s.per_formation.map((f) => ({ label: `${f.code} - ${f.name}`, value: f.applicants })) }));
        bfBody.appendChild(el(`<div class="small muted mt-12">Kuota: ${s.per_formation.map((f) => `${f.code}: ${f.applicants}/${f.quota}`).join(' &bull; ')}</div>`));
      } else bfBody.appendChild(el('<div class="state-box small">Belum ada formasi.</div>'));

      const byStage = el(`<div class="card chart-card"><div class="card-head"><h2>Distribusi Tahapan Lamaran</h2></div><div class="card-body"></div></div>`);
      const bsBody = byStage.querySelector('.card-body');
      const stageLabels = { 2: 'Administrasi', 3: 'CBT', 4: 'Skill', 5: 'Wawancara', 6: 'Kesehatan', 7: 'Hasil Akhir' };
      const stageColors = { 2: TONES.gray, 3: TONES.blue, 4: TONES.purple, 5: TONES.amber, 6: TONES.red, 7: TONES.green };
      if (s.by_stage.length) {
        bsBody.appendChild(donut({
          segments: s.by_stage.map((x) => ({ label: stageLabels[x.stage_no] || x.stage_no, value: x.count, color: stageColors[x.stage_no] || TONES.gray })),
          centerLabel: 'Total Lamaran', centerValue: num(s.applications_total)
        }));
      } else bsBody.appendChild(el('<div class="state-box small">Belum ada lamaran.</div>'));

      const byProf = el(`<div class="card chart-card"><div class="card-head"><h2>Pelamar per Profesi</h2></div><div class="card-body"></div></div>`);
      const bpBody = byProf.querySelector('.card-body');
      if (s.by_profession.length) bpBody.appendChild(hbars({ items: s.by_profession.map((p) => ({ label: p.profession, value: p.count })), color: 'var(--navy-600)' }));
      else bpBody.appendChild(el('<div class="state-box small">Belum ada data.</div>'));

      charts.appendChild(byFormation);
      charts.appendChild(byStage);
      box.appendChild(charts);
      box.appendChild(byProf);

      // tabel rekap formasi
      const tbl = el(`<div class="card mt-16"><div class="card-head"><h2>Rekapitulasi Formasi</h2></div><div class="card-body"></div></div>`);
      const body = tbl.querySelector('.card-body');
      const tw = el(`<div class="table-wrap"><table class="data-table">
        <thead><tr><th>Kode</th><th>Formasi</th><th>Unit</th><th>Profesi</th><th>Kuota</th><th>Pelamar</th><th>Ketersediaan</th></tr></thead>
        <tbody>${s.per_formation.map((f) => `<tr>
          <td class="row-title">${f.code}</td><td>${f.name}</td><td>${f.unit}</td><td>${f.profession}</td>
          <td>${f.quota}</td><td>${f.applicants}</td>
          <td>${badge(f.applicants >= f.quota ? 'closed' : 'open')} ${f.applicants >= f.quota ? 'Terpenuhi' : 'Tersedia'}</td>
        </tr>`).join('') || '<tr><td colspan="7" class="text-center muted">Belum ada formasi</td></tr>'}</tbody>
      </table></div>`);
      body.appendChild(tw);
      box.appendChild(tbl);
    } catch (e) {
      box.innerHTML = '';
      box.appendChild(errorState(e.message, load));
    }
  }

  root.querySelector('#refresh-stats').onclick = load;
  await load();
}
