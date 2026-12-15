/** SIREK - Formasi & lowongan untuk pelamar + pengajuan lamaran. */
import { pageHead, el, badge, emptyState, loading, errorState, confirmDialog, toast, infoList, field } from '../../ui.js';
import { listFormations, getRequirements } from '../../services/formations.js';
import { myApplications, applyToFormation } from '../../services/applications.js';
import { myBiodata } from '../../services/profiles.js';
import { datetimeID, dateID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Formasi & Lowongan',
    'Daftar formasi tenaga kesehatan yang tersedia beserta persyaratan dan kuotanya.'));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const [formations, apps, bio] = await Promise.all([listFormations(), myApplications(), myBiodata()]);
    box.innerHTML = '';

    if (!formations.length) {
      box.appendChild(emptyState('briefcase', 'Belum ada formasi dibuka',
        'Formasi akan tampil di sini setelah panitia membuka lowongan.'));
      return;
    }

    const bioOk = !!(bio && bio.nik && bio.date_of_birth);
    const grid = el('<div class="grid grid-2"></div>');
    box.appendChild(grid);

    for (const f of formations) {
      const applied = apps.find((a) => a.formation_id === f.id);
      const card = el(`<div class="app-card">
        <div class="flex-between wrap mb-8">
          <h3>${f.name}</h3>
          ${badge(f.status)}
        </div>
        <div class="small muted mb-8">Kode: <b>${f.code}</b> &bull; Unit: <b>${f.unit_placement}</b> &bull; Profesi: <b>${f.profession}</b></div>
        <div class="flex gap-8 wrap small mb-12">
          <span class="badge badge-blue">Kuota: ${f.quota}</span>
          <span class="badge badge-gray">Daftar: ${f.registration_open ? datetimeID(f.registration_open) : '-'} s/d ${f.registration_close ? datetimeID(f.registration_close) : '-'}</span>
        </div>
        <div class="btn-actions flex gap-8 wrap"></div>
      </div>`);
      const actions = card.querySelector('.btn-actions');
      const detailBtn = el('<button class="btn btn-outline btn-sm">Lihat Persyaratan</button>');
      detailBtn.onclick = () => showRequirements(f);
      actions.appendChild(detailBtn);
      if (applied) {
        actions.appendChild(el(`<span class="badge badge-green">Sudah Dilamar &bull; ${applied.participant_no}</span>`));
      } else {
        const applyBtn = el('<button class="btn btn-teal btn-sm">Ajukan Lamaran</button>');
        applyBtn.onclick = () => apply(f, applyBtn, bioOk);
        actions.appendChild(applyBtn);
      }
      grid.appendChild(card);
    }

    // riwayat lamaran
    if (apps.length) {
      const hist = el(`<div class="card mt-16"><div class="card-head"><h2>Lamaran Saya</h2></div><div class="card-body"></div></div>`);
      apps.forEach((a) => {
        hist.querySelector('.card-body').appendChild(infoList([
          ['Formasi', a.formations?.name],
          ['Nomor Peserta', `<b>${a.participant_no}</b>`],
          ['Status', badge(a.status)],
          ['Diajukan', datetimeID(a.applied_at)]
        ]));
      });
      box.appendChild(hist);
    }
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}

async function showRequirements(f) {
  const reqs = await getRequirements(f.id);
  const umum = reqs.filter((r) => !r.is_special);
  const khusus = reqs.filter((r) => r.is_special);
  const m = modal({
    title: `Persyaratan - ${f.name}`,
    body: `
      <div class="info-list">
        <div class="info-row"><span class="k">Unit Penempatan</span><span class="v">${f.unit_placement}</span></div>
        <div class="info-row"><span class="k">Jenis Tenaga</span><span class="v">${f.profession}</span></div>
        <div class="info-row"><span class="k">Kuota</span><span class="v">${f.quota}</span></div>
        <div class="info-row"><span class="k">Jadwal</span><span class="v">${f.registration_open ? datetimeID(f.registration_open) : '-'} s/d ${f.registration_close ? datetimeID(f.registration_close) : '-'}</span></div>
        <div class="info-row"><span class="k">Status</span><span class="v">${badge(f.status)}</span></div>
      </div>
      ${f.description ? `<p class="mt-12">${f.description}</p>` : ''}
      <h3 class="mt-12">Persyaratan Umum</h3>
      <ul>${umum.map((r) => `<li>${r.requirement}</li>`).join('') || '<li class="muted">Belum diisi panitia.</li>'}</ul>
      <h3 class="mt-12">Persyaratan Khusus</h3>
      <ul>${khusus.map((r) => `<li>${r.requirement}</li>`).join('') || '<li class="muted">Tidak ada.</li>'}</ul>`,
    footer: `<button class="btn btn-primary" data-close>Tutup</button>`
  });
  m.root.querySelector('[data-close]').onclick = m.close;
}

async function apply(f, btn, bioOk) {
  if (!bioOk) {
    toast('Lengkapi biodata (NIK, tanggal lahir, alamat) sebelum melamar.', 'warn', 5000);
    window.location.hash = '#/biodata';
    return;
  }
  const ok = await confirmDialog({
    title: 'Ajukan Lamaran?',
    message: `Anda akan mengajukan lamaran untuk formasi <b>${f.name}</b> (unit ${f.unit_placement}). Pastikan Anda memenuhi seluruh persyaratan. Data lamaran tidak dapat dihapus setelah dikirim.`,
    okText: 'Ya, Ajukan Lamaran'
  });
  if (!ok) return;
  btn.disabled = true;
  try {
    const app = await applyToFormation(f.id);
    toast(`Lamaran terkirim! Nomor peserta Anda: ${app.participant_no}`, 'success', 6000);
    render(root, { role: 'applicant', profile: null });
    window.location.hash = '#/hasil-seleksi';
  } catch (e) {
    toast(e.message, 'error', 6000);
    btn.disabled = false;
  }
}
