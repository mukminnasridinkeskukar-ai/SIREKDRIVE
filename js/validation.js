/** SIREK - Validasi input frontend (dipadukan validasi DB via constraint & RPC). */

export const rules = {
  required: (v) => (v !== undefined && v !== null && String(v).trim() !== '') || 'Wajib diisi',
  nik: (v) => (/^\d{16}$/.test(String(v).trim())) || 'NIK harus 16 digit angka',
  phone: (v) => (/^(\+62|62|0)[0-9]{8,13}$/.test(String(v).replace(/[\s-]/g, ''))) || 'Nomor HP tidak valid (contoh: 0812xxxxxxx)',
  email: (v) => (!v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim())) || 'Format email tidak valid',
  password: (v) => (String(v).length >= 8) || 'Password minimal 8 karakter',
  number: (v) => (!isNaN(Number(v)) && String(v).trim() !== '') || 'Harus berupa angka',
  minScore: (max) => (v) => (Number(v) >= 0 && Number(v) <= max) || `Nilai harus antara 0-${max}`,
  date: (v) => (!v || !isNaN(new Date(v).getTime())) || 'Tanggal tidak valid'
};

/**
 * Validasi kumpulan field.
 * @param {Object} data  nilai field
 * @param {Object} schema { field: [ruleFn, ruleFn, ...] }
 * @returns {Object} { ok, errors: {field: msg} }
 */
export function validate(data, schema) {
  const errors = {};
  for (const [field, fns] of Object.entries(schema)) {
    for (const fn of fns) {
      const res = fn(data[field]);
      if (res !== true) { errors[field] = res; break; }
    }
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

/** Validasi file unggahan: MIME type + ukuran (keamanan dokumen). */
export function validateFile(file, { maxMB = 5, allowedMime = [] } = {}) {
  if (!file) return 'Pilih file terlebih dahulu';
  const maxBytes = maxMB * 1024 * 1024;
  if (file.size > maxBytes) return `Ukuran file maksimal ${maxMB} MB`;
  if (file.size === 0) return 'File kosong / rusak';
  if (allowedMime.length && !allowedMime.includes(file.type)) {
    return 'Tipe file tidak diizinkan (gunakan PDF, JPG, PNG, DOC, DOCX, XLS, atau XLSX)';
  }
  // cek ekstensi sebagai lapisan kedua
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const okExt = ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'xls', 'xlsx'];
  if (!okExt.includes(ext)) return 'Ekstensi file tidak diizinkan';
  return null;
}
