/**
 * SIREK - Jadwal seleksi (tim): jadwal umum per tahapan + jadwal massal
 * skill/wawancara/kesehatan per formasi + penugasan penguji/pewawancara.
 */
import { pageHead, el, toast, badge, dataTable, confirmDialog, modal, field, showFieldErrors, formValues, setBtnLoading } from '../../ui.js';
import * as sched from '../../services/schedules.js';
import { bulkCreateStageSchedule, bulkAssign } from '../../services/applications.js';
import { formationOptions } from '../../services/formations.js';
import { bankOptions } from '../../services/cbt.js';
import { listExaminers, listInterviewers } from '../../services/profiles.js';
import { writeLog } from '../../services/stats.js';
import { stageName, STAGES } from '../../constants.js';
import { rules, validate } from '../../validation.js';
import { datetimeID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Jadwal Seleksi',
    'Atur jadwal resmi tiap tahapan. Untuk tes skill, wawancara, dan kesehatan gunakan penjadwalan massal per formasi.',
    `<button class="btn btn-teal" id="btn-add">Tambah Jadwal Umum</button>
     <button class="btn btn-primary" id="btn-bulk">Jadwal Massal & Penugasan</button>`));
  const box = el('<div></div>');
  root.appendChild(box);

  const table = dataTable({
    columns: [
      { key: 'stage_no', label: 'Tahapan', render: (r) => `<span class="badge badge-teal">${stageName(r.stage_no)}</span>` },
      { key: 'title', label: 'Kegiatan', render: (r) => `<div class="row-title">${r.title}</div><div class="small muted">${r.location || 'Semua lokasi'}</div>` },
      { key: 'formation', label: 'Formasi', render: (r) => r.formations ? r.formations.code : '<span class="badge badge-blue">Semua</span>' },
      { key: 'start_at', label: 'Waktu', render: (r) => `<span class="small">${datetimeID(r.start_at)}<br>s/d ${datetimeID(r.end_at)}</span>` },
      { key: 'cbt_question_banks', label: 'Bank Soal', render: (r) => r.cbt_question_banks?.name || '-' },
      { key: 'is_active', label: 'Status', render: (r) => badge(r.is_active ? 'active' : 'inactive') },
      { key: 'actions', label: 'Aksi', tdClass: 'actions', render: (r) => {
        const wrap = el('<div class="flex gap-8"></div>');
        const edit = el('<button class="btn btn-outline btn-sm">Edit</button>');
        edit.onclick = () => scheduleDialog(r, table, ctx);
        wrap.appendChild(edit);
        const toggle = el(`<button class="btn btn-ghost btn-sm">${r.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>`);
        toggle.onclick = async () => {
          try {
            await sched.updateSchedule(r.id, { is_active: !r.is_active });
            toast('Jadwal diperbarui.', 'success');
            table.reload();
          } catch (e) { toast(e.message, 'error'); }
        };
        wrap.appendChild(toggle);
        const del = el('<button class="btn btn-danger-outline btn-sm">Hapus</button>');
        del.onclick = async () => {
          const ok = await confirmDialog({ title: 'Hapus jadwal?', message: `<b>${r.title}</b> akan dihapus permanen.`, okText: 'Hapus', danger: true });
          if (!ok) return;
          try {
            await sched.deleteSchedule(r.id);
            await writeLog('delete_schedule', 'selection_schedules', r.id);
            toast('Jadwal dihapus.', 'success');
            table.reload();
          } catch (e) { toast(e.message, 'error'); }
        };
        wrap.appendChild(del);
        return wrap;
      } }
    ],
    perPage: 10,
    fetchPage: (page, perPage) => sched.listSchedules(page, perPage),
    emptyTitle: 'Belum ada jadwal'
  });
  box.appendChild(table.root);

  root.querySelector('#btn-add').onclick = () => scheduleDialog(null, table, ctx);
  root.querySelector('#btn-bulk').onclick = () => bulkDialog();
}

function scheduleDialog(existing, table, ctx) {
  const s = existing || {};
  const m = modal({
    title: existing ? 'Edit Jadwal' : 'Tambah Jadwal Umum',
    size: 'modal-lg',
    body: `<div class="state-box"><div class="spinner"></div>Memuat opsi…</div>`,
    footer: `<button class="btn btn-primary" id="s-save">Simpan</button>`
  });

  (async () => {
    const [formations, banks] = await Promise.all([formationOptions(), bankOptions()]);
    m.body.innerHTML = `<form id="s-form">
      <div class="form-grid">
        ${field('Tahapan', `<select name="stage_no">
          ${STAGES.filter((x) => x.no >= 2 && x.no <= 7).map((x) => `<option value="${x.no}" ${s.stage_no === x.no ? 'selected' : ''}>${x.name}</option>`).join('')}
        </select>`, { required: true })}
        ${field('Formasi', `<select name="formation_id">
          <option value="">Semua formasi</option>
          ${formations.map((f) => `<option value="${f.id}" ${s.formation_id === f.id ? 'selected' : ''}>${f.code} - ${f.name}</option>`).join('')}
        </select>`, { help: 'Kosongkan agar berlaku untuk semua formasi.' })}
        ${field('Nama Kegiatan', `<input name="title" value="${s.title || ''}" placeholder="contoh: Tes CBT Gelombang 1" />`, { required: true })}
        ${field('Lokasi', `<input name="location" value="${s.location || ''}" />`)}
        ${field('Mulai', `<input type="datetime-local" name="start_at" value="${s.start_at ? toLocal(s.start_at) : ''}" />`, { required: true })}
        ${field('Selesai', `<input type="datetime-local" name="end_at" value="${s.end_at ? toLocal(s.end_at) : ''}" />`, { required: true })}
        ${field('Bank Soal (khusus CBT)', `<select name="cbt_bank_id">
          <option value="">- tidak ada -</option>
          ${banks.map((b) => `<option value="${b.id}" ${s.cbt_bank_id === b.id ? 'selected' : ''}>${b.name}</option>`).join('')}
        </select>`, { help: 'Tahap CBT wajib memilih bank soal agar pelamar dapat memulai tes.' })}
      </div>
      ${field('Instruksi', `<textarea name="instructions">${s.instructions || ''}</textarea>`)}
    </form>`;

    m.root.querySelector('#s-save').onclick = async (e) => {
      const btn = e.currentTarget;
      const form = m.root.querySelector('#s-form');
      const data = formValues(form);
      const res = validate(data, { title: [rules.required], start_at: [rules.required], end_at: [rules.required] });
      showFieldErrors(form, res.errors);
      if (!res.ok) return toast('Periksa isian.', 'error');
      if (new Date(data.start_at) >= new Date(data.end_at)) return toast('Waktu selesai harus setelah waktu mulai.', 'error');
      setBtnLoading(btn, true);
      try {
        const payload = {
          stage_no: Number(data.stage_no), formation_id: data.formation_id || null,
          title: data.title, location: data.location || null,
          start_at: new Date(data.start_at).toISOString(), end_at: new Date(data.end_at).toISOString(),
          instructions: data.instructions || null,
          cbt_bank_id: data.cbt_bank_id || null,
          is_active: existing ? existing.is_active : true,
          created_by: ctx.userId
        };
        if (existing) await sched.updateSchedule(existing.id, payload);
        else await sched.createSchedule(payload);
        await writeLog(existing ? 'update_schedule' : 'create_schedule', 'selection_schedules', null, { title: data.title });
        toast('Jadwal tersimpan.', 'success');
        m.close();
        table.reload();
      } catch (err) { toast(err.message, 'error', 5000); setBtnLoading(btn, false); }
    };
  })().catch((e) => { m.body.innerHTML = `<div class="alert alert-danger">${e.message}</div>`; });
}

async function bulkDialog() {
  const [formations, examiners, interviewers] = await Promise.all([formationOptions(), listExaminers(), listInterviewers()]);
  const m = modal({
    title: 'Jadwal Massal & Penugasan Penguji',
    size: 'modal-lg',
    body: `
      <div class="alert alert-info small">Jadwal massal dibuat untuk <b>seluruh pelamar pada formasi terpilih yang sudah berada di tahapan tersebut</b>. Pelamar pada tahap sebelumnya tidak ikut.</div>
      <div class="form-grid">
        ${field('Tahapan', `<select id="b-stage">
          <option value="4">4 - Tes Keterampilan</option>
          <option value="5">5 - Tes Wawancara</option>
          <option value="6">6 - Tes Kesehatan</option>
        </select>`)}
        ${field('Formasi', `<select id="b-formation">
          ${formations.map((f) => `<option value="${f.id}">${f.code} - ${f.name}</option>`).join('')}
        </select>`)}
        ${field('Nama Kegiatan', `<input id="b-title" placeholder="contoh: Tes Skill Perawat Gel. 1" />`, { required: true })}
        ${field('Waktu Pelaksanaan', `<input type="datetime-local" id="b-time" />`, { required: true })}
        ${field('Lokasi', `<input id="b-location" />`)}
        ${field('Jenis Keterampilan (tahap skill)', `<select id="b-kind">
          ${['Keterampilan Klinis', 'Keterampilan Prosedur', 'Praktik Laboratorium', 'Praktik Komputer & Sistem Informasi', 'Pelayanan Publik', 'Lainnya'].map((k) => `<option>${k}</option>`).join('')}
        </select>`)}
        ${field('Penguji/Pewawancara (penugasan)', `<select id="b-user">
          <option value="">- tidak menugaskan -</option>
          <optgroup label="Penguji" id="b-ex"></optgroup>
          <optgroup label="Pewawancara" id="b-in"></optgroup>
        </select>`)}
      </div>
      ${field('Instruksi', `<textarea id="b-instr"></textarea>`)}
      <div id="b-msg" class="mt-8"></div>`,
    footer: `<button class="btn btn-primary" id="b-save">Buat Jadwal & Penugasan</button>`
  });
  const exOpt = m.root.querySelector('#b-ex');
  const inOpt = m.root.querySelector('#b-in');
  examiners.forEach((u) => exOpt.appendChild(el(`<option value="${u.id}">${u.full_name} (Penguji)</option>`)));
  interviewers.forEach((u) => inOpt.appendChild(el(`<option value="${u.id}">${u.full_name} (Pewawancara)</option>`)));

  m.root.querySelector('#b-save').onclick = async (e) => {
    const btn = e.currentTarget;
    const stageNo = Number(m.root.querySelector('#b-stage').value);
    const formationId = m.root.querySelector('#b-formation').value;
    const title = m.root.querySelector('#b-title').value.trim();
    const time = m.root.querySelector('#b-time').value;
    const location = m.root.querySelector('#b-location').value.trim();
    const kind = m.root.querySelector('#b-kind').value;
    const instr = m.root.querySelector('#b-instr').value.trim();
    const userId = m.root.querySelector('#b-user').value;
    const msg = m.root.querySelector('#b-msg');
    if (!title || !time) return toast('Nama kegiatan dan waktu wajib diisi.', 'error');

    setBtnLoading(btn, true);
    try {
      const n = await bulkCreateStageSchedule(stageNo, formationId, title, new Date(time).toISOString(), location, instr, kind);
      let assignMsg = '';
      if (userId) {
        const cnt = await bulkAssign(stageNo, formationId, userId);
        assignMsg = ` Penugasan dibuat untuk ${cnt} peserta.`;
      }
      await writeLog('bulk_schedule_ui', 'selection_schedules', null, { stage: stageNo, count: n });
      msg.innerHTML = `<div class="alert alert-success">Jadwal dibuat/diperbarui untuk <b>${n} pelamar</b>.${assignMsg}</div>`;
      toast(`Jadwal massal tersimpan (${n} pelamar).`, 'success', 5000);
    } catch (err) {
      msg.innerHTML = `<div class="alert alert-danger">${err.message}</div>`;
    }
    setBtnLoading(btn, false);
  };
}

function toLocal(iso) {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
