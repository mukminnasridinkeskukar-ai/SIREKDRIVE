/** SIREK - Hasil akhir seleksi: kelulusan, penempatan, nomor peserta, cetak. */
import { pageHead, el, badge, emptyState, loading, errorState, infoList } from '../../ui.js';
import { myApplications, myFinalResult } from '../../services/applications.js';
import { datetimeID } from '../../format.js';

const CHECK_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`;
const X_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>`;

export async function render(root, ctx) {
  root.appendChild(pageHead('Hasil Akhir',
    'Pengumuman resmi hasil akhir seleksi SDM Kesehatan.',
    `<button class="btn btn-outline no-print" id="btn-print">Cetak / Simpan PDF</button>`));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const apps = await myApplications();
    box.innerHTML = '';
    if (!apps.length) return box.appendChild(emptyState('award', 'Belum ada lamaran'));

    let anyShown = false;
    for (const app of apps) {
      if (app.status !== 'completed' && app.current_stage < 7) continue;
      const fr = await myFinalResult(app.id);
      if (!fr || !fr.is_published) {
        card_ungpublished(box, app);
        anyShown = true;
        continue;
      }
      anyShown = true;
      const passed = fr.status === 'passed';
      const hero = el(`<div class="app-card">
        <div class="final-hero ${passed ? 'passed' : 'failed'}">
          <div class="fh-icon">${passed ? CHECK_SVG : X_SVG}</div>
          <div class="fh-title">${passed ? 'DINYATAKAN LULUS' : 'DINYATAKAN TIDAK LULUS'}</div>
          <div class="muted mt-8">Seleksi ${app.formation_name}</div>
        </div>
        <div class="mt-16"></div>
      </div>`);
      const info = el('<div></div>');
      info.appendChild(infoList([
        ['Nomor Peserta', `<b>${app.participant_no}</b>`],
        ['Formasi', app.formation_name],
        ['Unit Penempatan', fr.placement_unit || (passed ? 'Menunggu penetapan' : '-')],
        ['Status', badge(fr.status)],
        ['Ditetapkan', datetimeID(fr.published_at || fr.updated_at)],
        ['Tindak Lanjut', fr.follow_up || 'Pantau pengumuman resmi pada menu Pengumuman.']
      ]));
      hero.appendChild(info);
      box.appendChild(hero);
    }

    if (!anyShown) {
      box.appendChild(emptyState('award', 'Hasil akhir belum ditetapkan',
        'Pengumuman hasil akhir tampil di halaman ini setelah penetapan resmi panitia.'));
    }
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }

  root.querySelector('#btn-print').onclick = () => window.print();
}

function card_ungpublished(box, app) {
  box.appendChild(el(`<div class="app-card">
    <div class="flex-between wrap mb-8"><h3>${app.formation_name}</h3><span class="badge badge-gray">Menunggu Pengumuman</span></div>
    <div class="alert alert-info">Hasil akhir untuk lamaran <b>${app.participant_no}</b> belum dipublikasi. Pantau menu Pengumuman.</div>
  </div>`));
}
