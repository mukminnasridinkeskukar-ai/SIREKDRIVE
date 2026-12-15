/** SIREK - Kelola formasi & lowongan (tim rekrutmen). */
import { pageHead, el, toast, badge, dataTable, confirmDialog, modal, field, showFieldErrors, formValues, setBtnLoading, emptyState } from '../../ui.js';
import { listFormationsPaginated, createFormation, updateFormation, setRequirements, getRequirements } from '../../services/formations.js';
import { writeLog } from '../../services/stats.js';
import { PROFESSIONS, DOC_TYPES, docTypeName } from '../../constants.js';
import { rules, validate } from '../../validation.js';
import { datetimeID } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Kelola Formasi & Lowongan',
    'Tambah, ubah, buka/tutup formasi. Persyaratan dan dokumen wajib diatur per formasi.',
    `<button class="btn btn-teal" id="btn-add">Tambah Formasi</button>`));
  const box = el('<div></div>');
  root.appendChild(box);

  const table = dataTable({
    columns: [
      { key: 'code', label: 'Kode', render: (r) => `<div class="row-title">${r.code}</div>` },
      { key: 'name', label: 'Formasi', render: (r) => `${r.name}<div class="small muted">${r.unit_placement} &bull; ${r.profession}</div>` },
      { key: 'quota', label: 'Kuota' },
      { key: 'registration_close', label: 'Pendaftaran', render: (r) => `<span class="small">${datetimeID(r.registration_open)}<br>s/d ${datetimeID(r.registration_close)}</span>` },
      { key: 'status', label: 'Status', render: (r) => badge(r.status) },
      { key: 'actions', label: 'Aksi', tdClass: 'actions', render: (r) => {
        const wrap = el('<div class="flex gap-8"></div>');
        const edit = el('<button class="btn btn-outline btn-sm">Edit</button>');
        edit.onclick = () => formationDialog(r, table, ctx);
        wrap.appendChild(edit);
        const toggle = el(`<button class="btn ${r.status === 'open' ? 'btn-danger-outline' : 'btn-success'} btn-sm">${r.status === 'open' ? 'Tutup' : 'Buka'}</button>`);
        toggle.onclick = async () => {
          const next = r.status === 'open' ? 'closed' : 'open';
          const ok = await confirmDialog({
            title: `${next === 'open' ? 'Buka' : 'Tutup'} formasi?`,
            message: `Formasi <b>${r.name}</b> akan ${next === 'open' ? 'dibuka untuk pendaftaran' : 'ditutup dari pendaftaran'}.`,
            okText: 'Ya', danger: next === 'closed'
          });
          if (!ok) return;
          try {
            await updateFormation(r.id, { status: next });
            await writeLog('toggle_formation', 'formations', r.id, { status: next });
            toast('Status formasi diperbarui.', 'success');
            table.reload();
          } catch (e) { toast(e.message, 'error'); }
        };
        wrap.appendChild(toggle);
        return wrap;
      } }
    ],
    perPage: 10,
    fetchPage: (page, perPage) => listFormationsPaginated(page, perPage),
    emptyTitle: 'Belum ada formasi',
    emptyDesc: 'Tambahkan formasi tenaga kesehatan yang dibutuhkan.'
  });
  box.appendChild(table.root);
  root.querySelector('#btn-add').onclick = () => formationDialog(null, table, ctx);
}

function formationDialog(existing, table, ctx) {
  const f = existing || {};
  const m = modal({
    title: existing ? 'Edit Formasi' : 'Tambah Formasi',
    size: 'modal-lg',
    body: `<form id="f-form" novalidate>
      <h3 class="mb-12">Informasi Formasi</h3>
      <div class="form-grid">
        ${field('Kode Formasi', `<input name="code" value="${f.code || ''}" placeholder="contoh: FM-NRS-01" />`, { required: true })}
        ${field('Nama Formasi', `<input name="name" value="${f.name || ''}" placeholder="contoh: Perawat Puskesmas Tenggarong" />`, { required: true })}
        ${field('Unit Penempatan', `<input name="unit_placement" value="${f.unit_placement || ''}" placeholder="contoh: Puskesmas Tenggarong" />`, { required: true })}
        ${field('Jenis Tenaga Kesehatan', `<select name="profession">
          <option value="">- pilih -</option>
          ${PROFESSIONS.map((p) => `<option ${f.profession === p ? 'selected' : ''}>${p}</option>`).join('')}
        </select>`, { required: true })}
        ${field('Kuota Kebutuhan', `<input type="number" name="quota" min="1" value="${f.quota || 1}" />`, { required: true })}
        ${field('Status', `<select name="status">
          ${['draft', 'open', 'closed'].map((s) => `<option value="${s}" ${f.status === s ? 'selected' : ''}>${{ draft: 'Draft', open: 'Dibuka', closed: 'Ditutup' }[s]}</option>`).join('')}
        </select>`)}
        ${field('Pendaftaran Dibuka', `<input type="datetime-local" name="registration_open" value="${f.registration_open ? toLocal(f.registration_open) : ''}" />`)}
        ${field('Pendaftaran Ditutup', `<input type="datetime-local" name="registration_close" value="${f.registration_close ? toLocal(f.registration_close) : ''}" />`)}
      </div>
      ${field('Deskripsi', `<textarea name="description">${f.description || ''}</textarea>`, {})}
      <h3 class="mt-16 mb-12">Dokumen Wajib</h3>
      <div class="form-grid" style="grid-template-columns:repeat(3,1fr)">
        ${Object.entries(DOC_TYPES).filter(([k]) => k !== 'other').map(([k, label]) => `
          <label class="check-line"><input type="checkbox" name="docs" value="${k}" ${(f.required_documents || []).includes(k) ? 'checked' : ''} /> ${label}</label>`).join('')}
      </div>
      <h3 class="mt-16 mb-12">Persyaratan (satu per baris)</h3>
      ${field('Persyaratan Umum', `<textarea name="req_general" id="req-general" placeholder="Warga negara Indonesia&#10;Usia maksimal 35 tahun&#10;…">${''}</textarea>`)}
      ${field('Persyaratan Khusus', `<textarea name="req_special" id="req-special" placeholder="STR aktif&#10;Pengalaman minimal 2 tahun&#10;…">${''}</textarea>`)}
    </form>`,
    footer: `<button class="btn btn-ghost" data-cancel>Batal</button><button class="btn btn-primary" id="f-save">Simpan Formasi</button>`
  });
  m.root.querySelector('[data-cancel]').onclick = m.close;

  // isi persyaratan lama
  if (existing) {
    getRequirements(existing.id).then((reqs) => {
      m.root.querySelector('#req-general').value = reqs.filter((r) => !r.is_special).map((r) => r.requirement).join('\n');
      m.root.querySelector('#req-special').value = reqs.filter((r) => r.is_special).map((r) => r.requirement).join('\n');
    });
  }

  m.root.querySelector('#f-save').onclick = async (e) => {
    const btn = e.currentTarget;
    const form = m.root.querySelector('#f-form');
    const data = formValues(form);
    const res = validate(data, {
      code: [rules.required],
      name: [rules.required],
      unit_placement: [rules.required],
      profession: [rules.required],
      quota: [rules.required, rules.number]
    });
    showFieldErrors(form, res.errors);
    if (!res.ok) return toast('Periksa isian yang ditandai.', 'error');

    const docs = [...form.querySelectorAll('input[name="docs"]:checked')].map((c) => c.value);
    const toRows = (txt) => txt.split('\n').map((t) => t.trim()).filter(Boolean).map((text) => ({ text, is_special: false }));
    const toRowsS = (txt) => txt.split('\n').map((t) => t.trim()).filter(Boolean).map((text) => ({ text, is_special: true }));

    setBtnLoading(btn, true);
    try {
      const payload = {
        code: data.code, name: data.name, unit_placement: data.unit_placement,
        profession: data.profession, quota: Number(data.quota),
        status: data.status || 'draft', description: data.description || null,
        required_documents: docs,
        registration_open: data.registration_open || null,
        registration_close: data.registration_close || null
      };
      const saved = existing
        ? await updateFormation(existing.id, payload)
        : await createFormation({ ...payload, created_by: ctx.userId });
      await setRequirements(saved.id, [...toRows(data.req_general || ''), ...toRowsS(data.req_special || '')]);
      await writeLog(existing ? 'update_formation' : 'create_formation', 'formations', saved.id, { code: saved.code });
      toast('Formasi tersimpan.', 'success');
      m.close();
      table.reload();
    } catch (err) {
      toast(err.message, 'error', 5000);
      setBtnLoading(btn, false);
    }
  };
}

function toLocal(iso) {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
