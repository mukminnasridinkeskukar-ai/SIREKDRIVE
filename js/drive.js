/**
 * SIREK - Layanan Google Drive via Apps Script (proxy server-side).
 * Dokumen fisik tersimpan di Google Drive; Supabase hanya metadata.
 * Kredensial (service key) TIDAK pernah berada di frontend.
 */
import { CONFIG } from './config.js';

function scriptUrl() {
  if (!CONFIG.APPS_SCRIPT_URL || CONFIG.APPS_SCRIPT_URL.startsWith('ISI_')) {
    throw new Error('SETUP: URL Google Apps Script belum diisi di js/config.js');
  }
  return CONFIG.APPS_SCRIPT_URL;
}

async function accessToken() {
  const { supabase } = await import('./supabase.js');
  const { data } = await supabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sesi berakhir. Login ulang.');
  return token;
}

export async function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Upload dokumen ke Google Drive (melalui Apps Script).
 * @returns {fileId, fileName, mimeType, size}
 */
export async function uploadToDrive(file, docType = 'other', extra = {}) {
  const token = await accessToken();
  const data = await fileToBase64(file);
  const body = new URLSearchParams({
    action: 'upload',
    token,
    doc_type: docType,
    file_name: file.name,
    mime_type: file.type,
    size: String(file.size),
    data,
    ...extra
  });
  const resp = await fetch(scriptUrl(), { method: 'POST', body });
  const out = await resp.json();
  if (!out.ok) throw new Error(out.error || 'Gagal mengunggah ke Google Drive.');
  return out;
}

/** Hapus file Drive (mis. saat penggantian dokumen). */
export async function deleteFromDrive(fileId) {
  const token = await accessToken();
  const body = new URLSearchParams({ action: 'delete', token, file_id: fileId });
  const resp = await fetch(scriptUrl(), { method: 'POST', body });
  const out = await resp.json();
  if (!out.ok) throw new Error(out.error || 'Gagal menghapus file di Drive.');
  return out;
}

/**
 * Preview / unduh dokumen (diproduksi sebagai object URL lokal).
 * Validasi kepemilikan dilakukan server Apps Script, bukan frontend.
 */
export async function fetchDriveBlob(fileId) {
  const token = await accessToken();
  const url = `${scriptUrl()}?action=download&token=${encodeURIComponent(token)}&file_id=${encodeURIComponent(fileId)}`;
  const resp = await fetch(url);
  if (!resp.ok) {
    let msg = 'Gagal mengambil dokumen.';
    try { const j = await resp.json(); msg = j.error || msg; } catch { /* bukan json */ }
    throw new Error(msg);
  }
  return resp.blob();
}

export async function previewDriveFile(fileId, mimeType) {
  const blob = await fetchDriveBlob(fileId);
  const objUrl = URL.createObjectURL(blob);
  return objUrl;
}

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
