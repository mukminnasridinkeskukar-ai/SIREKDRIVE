/** SIREK - Helper format tampilan (tanggal Indonesia, ukuran file, dsb). */

const LOCALE = 'id-ID';

export function dateID(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (isNaN(d)) return '-';
  return d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
}

export function datetimeID(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (isNaN(d)) return '-';
  return d.toLocaleString(LOCALE, {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

export function timeID(value) {
  if (!value) return '-';
  const d = new Date(value);
  return isNaN(d) ? '-' : d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
}

/** Sisa waktu dalam format HH:MM:SS dari ms */
export function durationText(ms) {
  if (ms <= 0) return '00:00:00';
  const s = Math.floor(ms / 1000);
  const h = String(Math.floor(s / 3600)).padStart(2, '0');
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${h}:${m}:${ss}`;
}

export function fileSize(bytes) {
  if (bytes == null) return '-';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

/** Samarkan NIK: 320201xxxxxx0001 -> 320201********0001 (untuk penguji/pewawancara) */
export function maskNIK(nik) {
  if (!nik) return '-';
  const s = String(nik);
  if (s.length < 8) return s.replace(/.(?=.{2})/g, '*');
  return s.slice(0, 6) + '*'.repeat(Math.max(s.length - 10, 0)) + s.slice(-4);
}

export function num(v, digits = 0) {
  const n = Number(v);
  return isNaN(n) ? '-' : n.toLocaleString(LOCALE, { maximumFractionDigits: digits });
}

export function initials(name = '') {
  return name.split(/\s+/).slice(0, 2).map((w) => (w[0] || '').toUpperCase()).join('') || '?';
}

export function debounce(fn, ms = 300) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function excerpt(text = '', max = 140) {
  const clean = String(text).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return clean.length > max ? clean.slice(0, max) + '…' : clean;
}

export function escapeHtml(s = '') {
  return String(s)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function uuid() {
  return (crypto.randomUUID && crypto.randomUUID()) ||
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
}
