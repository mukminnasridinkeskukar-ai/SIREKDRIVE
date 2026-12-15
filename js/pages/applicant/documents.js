/**
 * SIREK - Dokumen pelamar: unggah ke Google Drive (via Apps Script),
 * preview privat, ganti dokumen, status verifikasi & catatan panitia.
 */
import { pageHead, el, toast, badge, emptyState, loading, errorState, confirmDialog, modal, field } from '../../ui.js';
import { myDocuments, uploadDocument, replaceDocument } from '../../services/documents.js';
import { myApplications } from '../../services/applications.js';
import { previewDriveFile } from '../../drive.js';
import { CONFIG } from '../../config.js';
import { DOC_TYPES, docTypeName } from '../../constants.js';
import { fileSize, datetimeID } from '../../format.js';
import { validateFile } from '../../validation.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Dokumen Persyaratan',
    'Lengkapi Dokumen sesuai dengan persyaratan yang telah ditetapkan.'));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const [docs, apps] = await Promise.all([myDocuments(), myApplications()]);
    box.innerHTML = '';

    // daftar dokumen wajib dari formasi yang dilamar
    const required = new Set(['foto']);
    apps.forEach((a) => (a.formations?.required_documents || []).forEach((r) => required.add(r)));

    const missing = [...required].filter((t) => !docs.find((d) => d.doc_type === t));
    if (missing.length) {
      box.appendChild(el(`<div class="alert alert-warn"><b>${missing.length} dokumen wajib belum diunggah:</b> ${missing.map(docTypeName).join(', ')}</div>`));
    }

    const grid = el('<div class="doc-grid"></div>');
    box.appendChild(grid);

    // kartu dokumen wajib (terurut) + dokumen tambahan
    const typesShown = new Set();
    const ordered = [...required].map((t) => ({ type: t, doc: docs.find((d) => d.doc_type === t) }));
    docs.filter((d) => !required.has(d.doc_type)).forEach((d) => ordered.push({ type: d.doc_type, doc: d, extra: true }));

    for (const item of ordered) {
      grid.appendChild(docCard(item, root, ctx));
      typesShown.add(item.type);
    }

    // unggah dokumen tambahan
    const addCard = el(`<div class="doc-card" style="border-style:dashed;text-align:center">
      <div class="doc-icon" style="margin:0 auto 10px">+</div>
      <div class="strong">Unggah Dokumen Lainnya dalam satu file pdf</div>
      <div class="small muted mb-8">KTP, STR, Ijazah, Transkrip Nilai, Surat Lamaran Yang ditujukan ke Unit Penetapan/Pendayaguna, Sertifikat Keahlian.</div>
      <button class="btn btn-outline btn-sm" id="add-doc-btn">Pilih File</button>
      <input type="file" class="hidden" id="add-doc-input" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" />
    </div>`);
    const input = addCard.querySelector('#add-doc-input');
    addCard.querySelector('#add-doc-btn').onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      await uploadNewDoc(file, 'other', () => render(root, ctx));
    };
    grid.appendChild(addCard);
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}

function docCard({ type, doc, extra }, root, ctx) {
  const card = el(`<div class="doc-card">
    <div class="flex gap-12 mb-8">
      <div class="doc-icon">${type === 'photo' ? 'F' : iconFile()}</div>
      <div class="grow">
        <div class="strong">${docTypeName(type)} ${extra ? '<span class="badge badge-gray">Tambahan</span>' : ''}</div>
        ${doc
          ? `<div class="doc-file">${doc.file_name}<br>${fileSize(doc.file_size)} &bull; ${datetimeID(doc.created_at)}</div>`
          : '<div class="small muted">Belum diunggah</div>'}
      </div>
    </div>
    ${doc ? `<div class="mb-8">${badge(doc.verification_status)}${doc.verification_notes ? `<div class="small mt-8" style="color:var(--red)"><b>Catatan panitia:</b> ${doc.verification_notes}</div>` : ''}</div>` : ''}
    <div class="actions flex gap-8 wrap"></div>
    <input type="file" class="hidden" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" />
  </div>`);

  const actions = card.querySelector('.actions');
  const input = card.querySelector('input[type="file"]');

  if (doc) {
    const viewBtn = el('<button class="btn btn-outline btn-sm">Preview</button>');
    viewBtn.onclick = () => previewDoc(doc, viewBtn);
    actions.appendChild(viewBtn);

    // penggantian diperbolehkan bila belum disetujui
    const canReplace = doc.verification_status !== 'approved';
    const replaceBtn = el(`<button class="btn btn-primary btn-sm" ${canReplace ? '' : 'disabled'}>Ganti File</button>`);
    if (canReplace) {
      replaceBtn.onclick = async () => {
        const ok = await confirmDialog({
          title: 'Ganti Dokumen?',
          message: 'Dokumen lama akan dihapus dari Drive dan status verifikasi kembali ke "Belum Diverifikasi".',
          okText: 'Pilih File Baru'
        });
        if (ok) input.click();
      };
    }
    actions.appendChild(replaceBtn);
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      const err = validateFile(file, { maxMB: CONFIG.UPLOAD_MAX_MB, allowedMime: CONFIG.UPLOAD_ALLOWED_MIME });
      if (err) return toast(err, 'error');
      replaceBtn.disabled = true;
      try {
        await replaceDocument(doc, file);
        toast('Dokumen berhasil diganti.', 'success');
        render(root, ctx);
      } catch (e) { toast(e.message, 'error', 5000); replaceBtn.disabled = false; }
    };
  } else {
    const upBtn = el(`<button class="btn btn-teal btn-sm">Unggah ${docTypeName(type)}</button>`);
    upBtn.onclick = () => input.click();
    actions.appendChild(upBtn);
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      await uploadNewDoc(file, type, () => render(root, ctx), upBtn);
    };
  }
  return card;
}

async function uploadNewDoc(file, type, refresh, btn) {
  const err = validateFile(file, { maxMB: CONFIG.UPLOAD_MAX_MB, allowedMime: CONFIG.UPLOAD_ALLOWED_MIME });
  if (err) return toast(err, 'error');
  if (btn) btn.disabled = true;
  try {
    await uploadDocument(file, type);
    toast('Dokumen berhasil diunggah dan menunggu verifikasi.', 'success');
    refresh();
  } catch (e) {
    toast(e.message, 'error', 6000);
    if (btn) btn.disabled = false;
  }
}

async function previewDoc(doc, btn) {
  btn.disabled = true;
  try {
    const url = await previewDriveFile(doc.drive_file_id, doc.mime_type);
    const isImg = /image\//.test(doc.mime_type);
    const isPdf = /pdf/.test(doc.mime_type);
    const m = modal({
      title: `Preview - ${doc.file_name}`,
      size: 'modal-lg',
      body: isImg
        ? `<img src="${url}" style="max-width:100%;max-height:60vh" />`
        : isPdf
          ? `<iframe class="preview-frame" src="${url}"></iframe>`
          : `<div class="alert alert-info">Pratinjau tidak tersedia untuk format ini. Gunakan tombol unduh di bawah.</div>`,
      footer: `<a class="btn btn-primary" href="${url}" download="${doc.file_name}">Unduh File</a>`
    });
    // revoke object URL saat modal ditutup
    const obs = new MutationObserver(() => {
      if (!document.body.contains(m.root)) { URL.revokeObjectURL(url); obs.disconnect(); }
    });
    obs.observe(document.body, { childList: true, subtree: false });
  } catch (e) {
    toast(e.message, 'error', 5000);
  }
  btn.disabled = false;
}

function iconFile() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:20px;height:20px"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8M16 17H8M10 9H8"/></svg>`;
}
