/** SIREK - Kelola pengumuman (tim): CRUD, kategori, lampiran, publikasi + notifikasi. */
import { pageHead, el, toast, badge, dataTable, confirmDialog, modal, field, showFieldErrors, formValues, setBtnLoading } from '../../ui.js';
import * as api from '../../services/announcements.js';
import { writeLog } from '../../services/stats.js';
import { rules, validate } from '../../validation.js';
import { datetimeID, fileSize } from '../../format.js';
import { CONFIG } from '../../config.js';
import { validateFile } from '../../validation.js';
import { supabase, run } from '../../supabase.js';

async function supabaseAtts(announcementId) {
  return run(supabase().from('announcement_attachments').select('*').eq('announcement_id', announcementId));
}

export async function render(root, ctx) {
  root.appendChild(pageHead('Kelola Pengumuman',
    'Pengumuman resmi dengan kategori Segera/Penting/Biasa, lampiran PDF, dan notifikasi otomatis ke pelamar.',
    `<button class="btn btn-teal" id="btn-add">Buat Pengumuman</button>`));
  const box = el('<div></div>');
  root.appendChild(box);

  const table = dataTable({
    columns: [
      { key: 'title', label: 'Judul', render: (r) => `<div class="row-title">${r.title}</div><div class="small muted">${datetimeID(r.created_at)}</div>` },
      { key: 'category', label: 'Kategori', render: (r) => badge(r.category) },
      { key: 'attachments', label: 'Lampiran', render: (r) => {
        const n = r.announcement_attachments?.length || 0;
        return n ? `<span class="badge badge-blue">${n} file</span>` : '<span class="muted">-</span>';
      } },
      { key: 'is_published', label: 'Status', render: (r) => badge(r.is_published ? 'published' : 'unpublished') },
      { key: 'actions', label: 'Aksi', tdClass: 'actions', render: (r) => {
        const wrap = el('<div class="flex gap-8"></div>');
        const edit = el('<button class="btn btn-outline btn-sm">Edit</button>');
        edit.onclick = () => annDialog(r, table, ctx);
        wrap.appendChild(edit);
        const pub = el(`<button class="btn ${r.is_published ? 'btn-danger-outline' : 'btn-success'} btn-sm">${r.is_published ? 'Tarik' : 'Publikasi'}</button>`);
        pub.onclick = async () => {
          if (!r.is_published) {
            const ok = await confirmDialog({
              title: 'Publikasi pengumuman?',
              message: 'Pengumuman tampil ke pelamar dan <b>notifikasi dikirim ke seluruh pelamar aktif</b>.',
              okText: 'Publikasi'
            });
            if (!ok) return;
          }
          try {
            await api.updateAnnouncement(r.id, {
              is_published: !r.is_published,
              published_at: !r.is_published ? new Date().toISOString() : r.published_at
            });
            if (!r.is_published) {
              await api.notifyApplicants('Pengumuman Baru', r.title);
            }
            await writeLog(r.is_published ? 'unpublish_announcement' : 'publish_announcement', 'announcements', r.id);
            toast('Status pengumuman diperbarui.', 'success');
            table.reload();
          } catch (e) { toast(e.message, 'error'); }
        };
        wrap.appendChild(pub);
        const del = el('<button class="btn btn-danger-outline btn-sm">Hapus</button>');
        del.onclick = async () => {
          const ok = await confirmDialog({ title: 'Hapus pengumuman?', message: `<b>${r.title}</b> dan lampirannya akan dihapus.`, okText: 'Hapus', danger: true });
          if (!ok) return;
          try {
            await api.deleteAnnouncement(r.id);
            await writeLog('delete_announcement', 'announcements', r.id);
            toast('Pengumuman dihapus.', 'success');
            table.reload();
          } catch (e) { toast(e.message, 'error'); }
        };
        wrap.appendChild(del);
        return wrap;
      } }
    ],
    perPage: 10,
    fetchPage: (page, perPage) => api.listAnnouncements(page, perPage),
    emptyTitle: 'Belum ada pengumuman'
  });
  box.appendChild(table.root);
  root.querySelector('#btn-add').onclick = () => annDialog(null, table, ctx);
}

function annDialog(existing, table, ctx) {
  const a = existing || {};
  const m = modal({
    title: existing ? 'Edit Pengumuman' : 'Buat Pengumuman',
    size: 'modal-lg',
    body: `<form id="a-form">
      <div class="form-grid">
        ${field('Judul', `<input name="title" value="${a.title || ''}" />`, { required: true })}
        ${field('Kategori', `<select name="category">
          <option value="normal" ${a.category === 'normal' ? 'selected' : ''}>Biasa (biru)</option>
          <option value="important" ${a.category === 'important' ? 'selected' : ''}>Penting (oranye)</option>
          <option value="urgent" ${a.category === 'urgent' ? 'selected' : ''}>Segera (merah)</option>
        </select>`)}
      </div>
      ${field('Isi Pengumuman', `<textarea name="content" style="min-height:160px">${a.content || ''}</textarea>`, { required: true })}
      <h3 class="mt-16 mb-8">Lampiran</h3>
      <div id="att-list" class="col gap-8"><span class="small muted">Memuat…</span></div>
      <div class="flex gap-8 mt-8 wrap">
        <input type="file" class="hidden" id="att-file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" />
        <button class="btn btn-outline btn-sm" id="att-add" type="button">Tambah Lampiran</button>
        <span class="small muted">Maksimal ${CONFIG.UPLOAD_MAX_MB} MB per file, tersimpan di Google Drive.</span>
      </div>
    </form>`,
    footer: `<button class="btn btn-primary" id="a-save">Simpan Pengumuman</button>`
  });

  async function loadAtts() {
    const list = m.root.querySelector('#att-list');
    if (!existing) {
      list.innerHTML = '<span class="small muted">Lampiran dapat ditambahkan setelah pengumuman disimpan.</span>';
      return;
    }
    try {
      const rows = await supabaseAtts(existing.id);
      if (!rows.length) { list.innerHTML = '<span class="small muted">Belum ada lampiran.</span>'; return; }
      list.innerHTML = '';
      rows.forEach((att) => {
        const row = el(`<div class="flex-between" style="border:1px solid var(--border);border-radius:8px;padding:8px 12px">
          <span class="small">${att.file_name} <span class="muted">(${fileSize(att.file_size)})</span></span>
          <button class="btn btn-danger-outline btn-sm" data-rm>Hapus</button>
        </div>`);
        row.querySelector('[data-rm]').onclick = async () => {
          try { await api.removeAttachment(att); loadAtts(); }
          catch (e) { toast(e.message, 'error'); }
        };
        list.appendChild(row);
      });
    } catch (e) {
      list.innerHTML = `<span class="small red-text">${e.message}</span>`;
    }
  }
  loadAtts();

  m.root.querySelector('#att-add').onclick = () => {
    if (!existing) return toast('Simpan pengumuman terlebih dahulu, lalu tambah lampiran.', 'warn');
    m.root.querySelector('#att-file').click();
  };
  m.root.querySelector('#att-file').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const err = validateFile(file, { maxMB: CONFIG.UPLOAD_MAX_MB, allowedMime: CONFIG.UPLOAD_ALLOWED_MIME });
    if (err) return toast(err, 'error');
    try {
      await api.addAttachment(existing.id, file);
      toast('Lampiran terunggah ke Drive.', 'success');
      loadAtts();
    } catch (err2) { toast(err2.message, 'error', 5000); }
    e.target.value = '';
  };

  m.root.querySelector('#a-save').onclick = async (e) => {
    const btn = e.currentTarget;
    const form = m.root.querySelector('#a-form');
    const data = formValues(form);
    const res = validate(data, { title: [rules.required], content: [rules.required] });
    showFieldErrors(form, res.errors);
    if (!res.ok) return toast('Periksa isian.', 'error');
    setBtnLoading(btn, true);
    try {
      if (existing) await api.updateAnnouncement(existing.id, data);
      else await api.createAnnouncement({ ...data, audience: 'applicant', is_published: false, created_by: ctx.userId });
      await writeLog(existing ? 'update_announcement' : 'create_announcement', 'announcements', null, { title: data.title });
      toast('Pengumuman tersimpan.', 'success');
      m.close();
      table.reload();
    } catch (err) { toast(err.message, 'error', 5000); setBtnLoading(btn, false); }
  };
}
