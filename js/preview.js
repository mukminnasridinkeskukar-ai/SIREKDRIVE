/**
 * SIREK - Komponen preview dokumen profesional (akun superadmin/tim/penguji/
 * pewawancara). Fitur: indikator loading, pesan kesalahan informatif, tombol
 * Coba Lagi (retry), Buka di Tab Baru, Unduh, tampilan responsif mobile.
 * Mendukung PDF (iframe) dan JPG/JPEG/PNG (img); format lain ditawarkan unduh.
 * Isi dokumen diambil via Apps Script (preview_doc) dengan validasi unit
 * server-side; tidak ada file/URL Drive yang dijadikan publik.
 */
import { el, icon, modal, toast } from './ui.js';
import { fetchDriveBlobSecure, downloadBlob } from './drive.js';

const IMAGE_RE = /^image\/(jpeg|jpg|png|webp)$/i;

/** Kartu ikon format untuk header preview. */
function docIcon(mime) {
  if (/pdf/i.test(mime || '')) return icon('file');
  if (IMAGE_RE.test(mime || '')) return icon('eye');
  return icon('doccheck');
}

/**
 * Buka dialog preview dokumen.
 * @param {Object} opts { fileId, fileName, mimeType, title }
 */
export function openDocPreview({ fileId, fileName = 'dokumen', mimeType = '', title = '' } = {}) {
  if (!fileId) {
    toast('ID dokumen tidak tersedia.', 'error');
    return;
  }
  let objUrl = null;
  let aborted = false;

  const m = modal({
    title: `${title || 'Preview Dokumen'} — ${fileName}`.slice(0, 90),
    size: 'modal-lg',
    body: `<div class="doc-preview">
      <div class="dp-toolbar">
        <span class="dp-badge">${docIcon(mimeType)} ${escape_(mimeType || 'file')}</span>
        <div class="grow"></div>
        <button class="btn btn-outline btn-sm" data-dp="retry">${icon('refresh')} Muat Ulang</button>
        <button class="btn btn-outline btn-sm" data-dp="newtab">${icon('eye')} Buka Tab Baru</button>
        <button class="btn btn-primary btn-sm" data-dp="download">${icon('download')} Unduh</button>
      </div>
      <div class="dp-stage"></div>
    </div>`,
    footer: `<span class="small muted">Dokumen Google Drive diakses aman melalui server panitia — hanya untuk unit penugasan Anda.</span>`
  });
  const stage = m.root.querySelector('.dp-stage');
  const btn = (k) => m.root.querySelector(`[data-dp="${k}"]`);

  function cleanup() {
    if (objUrl) { URL.revokeObjectURL(objUrl); objUrl = null; }
  }
  m.root.addEventListener('click', (e) => {
    if (e.target === m.root || e.target.closest('.modal-close')) cleanup();
  });

  function showLoading() {
    stage.innerHTML = '';
    stage.appendChild(el(`<div class="dp-state">
      <div class="spinner"></div>
      <div class="dp-state-title">Memuat dokumen…</div>
      <div class="dp-state-desc small muted">${escape_(fileName)} • Jangan tutup jendela ini</div>
    </div>`));
  }

  function showError(msg) {
    cleanup();
    stage.innerHTML = '';
    const box = el(`<div class="dp-state">
      ${icon('alert')}
      <div class="dp-state-title">Dokumen gagal dimuat</div>
      <div class="dp-state-desc">${escape_(msg)}</div>
      <div class="flex gap-8 mt-8" style="justify-content:center">
        <button class="btn btn-primary btn-sm" data-r>${icon('refresh')} Coba Lagi</button>
        <button class="btn btn-outline btn-sm" data-d>${icon('download')} Unduh File</button>
      </div>
    </div>`);
    box.querySelector('[data-r]').onclick = () => load();
    box.querySelector('[data-d]').onclick = () => doDownload();
    stage.appendChild(box);
  }

  function renderBlob(blob, mime) {
    cleanup();
    objUrl = URL.createObjectURL(blob);
    stage.innerHTML = '';
    if (/pdf/i.test(mime)) {
      stage.appendChild(el(`<iframe class="preview-frame" src="${objUrl}" title="Preview PDF"></iframe>`));
    } else if (IMAGE_RE.test(mime)) {
      stage.appendChild(el(`<div class="dp-img-wrap"><img class="dp-img" src="${objUrl}" alt="${escape_(fileName)}" /></div>`));
    } else {
      stage.appendChild(el(`<div class="dp-state">
        ${icon('doccheck')}
        <div class="dp-state-title">Format tidak dapat ditampilkan langsung</div>
        <div class="dp-state-desc">Tipe <b>${escape_(mime || 'file')}</b>. Silakan unduh untuk membuka di aplikasi Office.</div>
        <button class="btn btn-primary btn-sm mt-8" data-d>${icon('download')} Unduh File</button>
      </div>`));
      stage.querySelector('[data-d]').onclick = () => doDownload();
    }
    btn('newtab').disabled = false;
    btn('download').disabled = false;
  }

  async function load() {
    btn('newtab').disabled = true;
    btn('download').disabled = true;
    showLoading();
    try {
      const blob = await fetchDriveBlobSecure(fileId);
      if (aborted) return;
      renderBlob(blob, blob.type || mimeType);
    } catch (err) {
      if (!aborted) showError(err.message || 'Terjadi kesalahan tak terduga.');
    }
  }

  async function doDownload() {
    try {
      const blob = await fetchDriveBlobSecure(fileId);
      downloadBlob(blob, fileName);
      toast('Dokumen diunduh.', 'success');
    } catch (err) { toast(err.message, 'error', 6000); }
  }

  btn('retry').onclick = () => load();
  btn('download').onclick = () => doDownload();
  btn('newtab').onclick = () => {
    if (objUrl) window.open(objUrl, '_blank', 'noopener');
    else toast('Muat dokumen terlebih dahulu.', 'warn');
  };

  load();
  return m;
}

function escape_(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
