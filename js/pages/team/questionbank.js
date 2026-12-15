/** SIREK - Bank soal CBT (tim): kelola bank, soal pilihan ganda + kunci, import JSON. */
import { pageHead, el, toast, badge, dataTable, confirmDialog, modal, field, showFieldErrors, formValues, setBtnLoading } from '../../ui.js';
import * as api from '../../services/cbt.js';
import { formationOptions } from '../../services/formations.js';
import { writeLog } from '../../services/stats.js';
import { rules, validate } from '../../validation.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Bank Soal CBT',
    'Kelola bank soal, soal pilihan ganda beserta kunci jawaban. Soal diacak saat sesi dibuat; kunci jawaban tidak pernah dikirim ke pelamar.',
    `<button class="btn btn-teal" id="btn-add">Tambah Bank Soal</button>`));
  const box = el('<div></div>');
  root.appendChild(box);

  const table = dataTable({
    columns: [
      { key: 'name', label: 'Bank Soal', render: (r) => `<div class="row-title">${r.name}</div><div class="small muted">${r.description || ''}</div>` },
      { key: 'formation', label: 'Formasi', render: (r) => r.formations?.code || 'Semua' },
      { key: 'question_count', label: 'Soal', render: (r) => `<span class="badge badge-blue">${r.question_count} soal</span>` },
      { key: 'meta', label: 'Pengaturan', render: (r) => `<span class="small">${r.duration_minutes} menit &bull; ambil ${r.number_of_questions} soal &bull; lulus &ge; ${r.passing_score}</span>` },
      { key: 'is_active', label: 'Status', render: (r) => badge(r.is_active ? 'active' : 'inactive') },
      { key: 'actions', label: 'Aksi', tdClass: 'actions', render: (r) => {
        const wrap = el('<div class="flex gap-8"></div>');
        const qs = el('<button class="btn btn-primary btn-sm">Kelola Soal</button>');
        qs.onclick = () => questionsDialog(r);
        wrap.appendChild(qs);
        const edit = el('<button class="btn btn-outline btn-sm">Edit</button>');
        edit.onclick = () => bankDialog(r, table, ctx);
        wrap.appendChild(edit);
        const toggle = el(`<button class="btn btn-ghost btn-sm">${r.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>`);
        toggle.onclick = async () => {
          try { await api.updateBank(r.id, { is_active: !r.is_active }); table.reload(); }
          catch (e) { toast(e.message, 'error'); }
        };
        wrap.appendChild(toggle);
        const del = el('<button class="btn btn-danger-outline btn-sm">Hapus</button>');
        del.onclick = async () => {
          const ok = await confirmDialog({
            title: 'Hapus bank soal?',
            message: `Bank <b>${r.name}</b> beserta seluruh soalnya akan dihapus. Sesi CBT yang sudah berjalan tidak terpengaruh.`,
            okText: 'Hapus', danger: true
          });
          if (!ok) return;
          try {
            await api.deleteBank(r.id);
            await writeLog('delete_bank', 'cbt_question_banks', r.id);
            toast('Bank soal dihapus.', 'success');
            table.reload();
          } catch (e) { toast(e.message, 'error'); }
        };
        wrap.appendChild(del);
        return wrap;
      } }
    ],
    perPage: 10,
    fetchPage: (page, perPage) => api.listBanks(page, perPage),
    emptyTitle: 'Belum ada bank soal',
    emptyDesc: 'Buat bank soal lalu jadwalkan pada tahap CBT.'
  });
  box.appendChild(table.root);
  root.querySelector('#btn-add').onclick = () => bankDialog(null, table, ctx);
}

async function bankDialog(existing, table, ctx) {
  const formations = await formationOptions();
  const b = existing || {};
  const m = modal({
    title: existing ? 'Edit Bank Soal' : 'Tambah Bank Soal',
    size: 'modal-lg',
    body: `<form id="b-form">
      <div class="form-grid">
        ${field('Nama Bank', `<input name="name" value="${b.name || ''}" placeholder="contoh: CBT Perawat 2025" />`, { required: true })}
        ${field('Formasi (opsional)', `<select name="formation_id"><option value="">Semua formasi</option>
          ${formations.map((f) => `<option value="${f.id}" ${b.formation_id === f.id ? 'selected' : ''}>${f.code} - ${f.name}</option>`).join('')}</select>`)}
        ${field('Durasi (menit)', `<input type="number" name="duration_minutes" min="5" max="300" value="${b.duration_minutes || 60}" />`, { required: true })}
        ${field('Jumlah Soal Diacak', `<input type="number" name="number_of_questions" min="1" max="200" value="${b.number_of_questions || 20}" />`, { required: true })}
        ${field('Nilai Kelulusan (%)', `<input type="number" name="passing_score" min="0" max="100" step="0.5" value="${b.passing_score ?? 60}" />`, { required: true })}
      </div>
      ${field('Deskripsi', `<textarea name="description">${b.description || ''}</textarea>`)}
    </form>`,
    footer: `<button class="btn btn-primary" id="b-save">Simpan</button>`
  });
  m.root.querySelector('#b-save').onclick = async (e) => {
    const btn = e.currentTarget;
    const form = m.root.querySelector('#b-form');
    const data = formValues(form);
    const res = validate(data, { name: [rules.required], duration_minutes: [rules.number], number_of_questions: [rules.number], passing_score: [rules.number] });
    showFieldErrors(form, res.errors);
    if (!res.ok) return toast('Periksa isian.', 'error');
    setBtnLoading(btn, true);
    try {
      const payload = {
        name: data.name, description: data.description || null,
        formation_id: data.formation_id || null,
        duration_minutes: Number(data.duration_minutes),
        number_of_questions: Number(data.number_of_questions),
        passing_score: Number(data.passing_score)
      };
      if (existing) await api.updateBank(existing.id, payload);
      else await api.createBank({ ...payload, created_by: ctx.userId });
      await writeLog(existing ? 'update_bank' : 'create_bank', 'cbt_question_banks', null, { name: data.name });
      toast('Bank soal tersimpan.', 'success');
      m.close();
      table.reload();
    } catch (err) { toast(err.message, 'error', 5000); setBtnLoading(btn, false); }
  };
}

/* ---------------- kelola soal dalam satu bank ---------------- */
async function questionsDialog(bank) {
  const m = modal({
    title: `Soal - ${bank.name}`,
    size: 'modal-lg',
    body: `<div class="flex-between mb-12">
        <span id="q-count" class="small muted">Memuat…</span>
        <div class="flex gap-8">
          <button class="btn btn-outline btn-sm" id="q-import">Import JSON</button>
          <button class="btn btn-teal btn-sm" id="q-add">Tambah Soal</button>
        </div>
      </div>
      <div id="q-list"><div class="state-box"><div class="spinner"></div></div></div>`,
    footer: `<button class="btn btn-ghost" data-close>Tutup</button>`
  });
  m.root.querySelector('[data-close]').onclick = m.close;
  m.root.querySelector('#q-add').onclick = () => questionDialog(bank, null, refresh);
  m.root.querySelector('#q-import').onclick = () => importDialog(bank, refresh);

  await refresh();

  async function refresh() {
    const list = m.root.querySelector('#q-list');
    try {
      const questions = await api.listQuestions(bank.id);
      m.root.querySelector('#q-count').textContent = `${questions.length} soal terdaftar (bank mengambil ${bank.number_of_questions} soal acak)`;
      if (!questions.length) {
        list.innerHTML = `<div class="state-box">Belum ada soal. Tambahkan soal pertama atau import JSON.</div>`;
        return;
      }
      list.innerHTML = '';
      questions.forEach((q, i) => {
        const item = el(`<div class="doc-card mb-12">
          <div class="flex-between wrap">
            <div class="grow"><b>${i + 1}.</b> ${q.question_text}
              <div class="small muted mt-4">Poin: ${q.points} &bull; ${q.cbt_options.length} opsi &bull; Kunci: <b>${(q.cbt_options.find((o) => o.is_correct)?.option_text || '-').slice(0, 40)}</b></div>
            </div>
            <div class="flex gap-8">
              <button class="btn btn-outline btn-sm" data-edit>Edit</button>
              <button class="btn btn-danger-outline btn-sm" data-del>Hapus</button>
            </div>
          </div>
        </div>`);
        item.querySelector('[data-edit]').onclick = () => questionDialog(bank, q, refresh);
        item.querySelector('[data-del]').onclick = async () => {
          const ok = await confirmDialog({ title: 'Hapus soal?', message: 'Soal beserta opsinya akan dihapus.', okText: 'Hapus', danger: true });
          if (!ok) return;
          try { await api.deleteQuestion(q.id); refresh(); }
          catch (e) { toast(e.message, 'error'); }
        };
        list.appendChild(item);
      });
    } catch (e) {
      list.innerHTML = `<div class="alert alert-danger">${e.message}</div>`;
    }
  }
}

function questionDialog(bank, existing, onSaved) {
  const q = existing || { options: [1, 2, 3, 4].map(() => ({ option_text: '', is_correct: false })) };
  const opts = (existing ? existing.cbt_options.map((o) => ({ text: o.option_text, is_correct: o.is_correct })) : q.options);
  const m = modal({
    title: existing ? 'Edit Soal' : 'Tambah Soal',
    size: 'modal-lg',
    body: `
      ${field('Teks Soal', `<textarea id="qq-text">${existing ? existing.question_text : ''}</textarea>`, { required: true })}
      ${field('Poin', `<input type="number" id="qq-points" min="1" max="100" value="${existing ? existing.points : 1}" />`)}
      <div class="alert alert-info small">Pilih opsi sebagai <b>kunci jawaban</b> dengan menekan tanda centang. Hanya satu kunci (pilihan ganda).</div>
      <div id="opt-list"></div>
      <button class="btn btn-ghost btn-sm mt-8" id="opt-add">+ Tambah Opsi</button>`,
    footer: `<button class="btn btn-primary" id="qq-save">Simpan Soal</button>`
  });

  function renderOpts() {
    const list = m.root.querySelector('#opt-list');
    list.innerHTML = '';
    opts.forEach((o, i) => {
      const row = el(`<div class="option-edit-row">
        <input type="text" value="${o.text.replace(/"/g, '&quot;')}" placeholder="Teks opsi ${i + 1}" />
        <button class="radio-mark ${o.is_correct ? 'is-correct' : ''}" title="Tandai kunci jawaban">&#10003;</button>
        <button class="btn btn-ghost btn-sm" data-rm>&times;</button>
      </div>`);
      row.querySelector('input').oninput = (e) => { o.text = e.target.value; };
      row.querySelector('.radio-mark').onclick = () => {
        const val = o.is_correct;
        opts.forEach((x) => { x.is_correct = false; });
        o.is_correct = !val;
        renderOpts();
      };
      row.querySelector('[data-rm]').onclick = () => {
        if (opts.length <= 2) return toast('Minimal 2 opsi.', 'warn');
        opts.splice(i, 1);
        renderOpts();
      };
      list.appendChild(row);
    });
  }
  renderOpts();
  m.root.querySelector('#opt-add').onclick = () => {
    if (opts.length >= 5) return toast('Maksimal 5 opsi.', 'warn');
    opts.push({ text: '', is_correct: false });
    renderOpts();
  };

  m.root.querySelector('#qq-save').onclick = async (e) => {
    const btn = e.currentTarget;
    const text = m.root.querySelector('#qq-text').value.trim();
    const points = Number(m.root.querySelector('#qq-points').value || 1);
    if (!text) return toast('Teks soal wajib diisi.', 'error');
    if (opts.some((o) => !o.text.trim())) return toast('Ada opsi yang belum diisi teksnya.', 'error');
    if (!opts.some((o) => o.is_correct)) return toast('Tandai satu opsi sebagai kunci jawaban.', 'error');
    setBtnLoading(btn, true);
    try {
      const clean = opts.map((o) => ({ text: o.text.trim(), is_correct: o.is_correct }));
      if (existing) await api.updateQuestion(existing.id, text, points, clean);
      else await api.createQuestion(bank.id, text, points, clean);
      await writeLog(existing ? 'update_question' : 'create_question', 'cbt_questions', null, { bank: bank.name });
      toast('Soal tersimpan.', 'success');
      m.close();
      onSaved();
    } catch (err) { toast(err.message, 'error', 5000); setBtnLoading(btn, false); }
  };
}

function importDialog(bank, onDone) {
  const m = modal({
    title: 'Import Soal (JSON)',
    size: 'modal-lg',
    body: `
      <div class="alert alert-info small">Format: array berisi objek soal. Contoh:<br>
      <code>[{"question_text":"Ibu kota Provinsi Kaltim?","points":1,"options":[{"text":"Samarinda","is_correct":true},{"text":"Tenggarong","is_correct":false}]}]</code></div>
      ${field('Data JSON', `<textarea id="imp-json" style="min-height:220px;font-family:monospace"></textarea>`)}
      <div id="imp-msg"></div>`,
    footer: `<button class="btn btn-primary" id="imp-save">Import</button>`
  });
  m.root.querySelector('#imp-save').onclick = async (e) => {
    const btn = e.currentTarget;
    setBtnLoading(btn, true);
    try {
      const arr = JSON.parse(m.root.querySelector('#imp-json').value);
      if (!Array.isArray(arr)) throw new Error('Data harus berupa array.');
      let n = 0;
      for (const item of arr) {
        if (!item.question_text || !Array.isArray(item.options) || item.options.length < 2) {
          throw new Error(`Soal ke-${n + 1} tidak valid (butuh question_text dan minimal 2 opsi).`);
        }
        if (!item.options.some((o) => o.is_correct)) throw new Error(`Soal ke-${n + 1} belum punya kunci jawaban.`);
        await api.createQuestion(bank.id, item.question_text, item.points || 1,
          item.options.map((o) => ({ text: o.text, is_correct: !!o.is_correct })));
        n++;
      }
      await writeLog('import_questions', 'cbt_question_banks', bank.id, { count: n });
      toast(`${n} soal berhasil diimport.`, 'success');
      m.close();
      onDone();
    } catch (err) {
      m.root.querySelector('#imp-msg').innerHTML = `<div class="alert alert-danger">${err.message}</div>`;
      setBtnLoading(btn, false);
    }
  };
}
