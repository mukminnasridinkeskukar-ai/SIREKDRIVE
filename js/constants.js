/**
 * SIREK - Konstanta domain (tahapan, status, tipe dokumen, peran).
 * Dipakai lintas halaman agar label & warna konsisten.
 */

export const ROLES = {
  applicant: 'Pelamar',
  team: 'Tim Rekrutmen',
  examiner: 'Penguji',
  interviewer: 'Pewawancara',
  superadmin: 'Superadmin'
};

/** Status akun (manajemen pengguna) */
export const ACCOUNT_STATUS = {
  active: { label: 'Aktif', tone: 'green' },
  inactive: { label: 'Nonaktif', tone: 'gray' },
  suspended: { label: 'Ditangguhkan', tone: 'amber' }
};
export const accountStatusOf = (s) => ACCOUNT_STATUS[s] || { label: s || '-', tone: 'gray' };

/** Password sementara default setelah reset oleh admin (wajib diganti saat login pertama). */
export const DEFAULT_RESET_PASSWORD = '@sirek2026';

/** 7 tahapan seleksi terintegrasi */
export const STAGES = [
  { no: 1, key: 'pendaftaran', name: 'Pendaftaran & Lamaran' },
  { no: 2, key: 'administrasi', name: 'Seleksi Administrasi' },
  { no: 3, key: 'cbt', name: 'Tes CBT' },
  { no: 4, key: 'skill', name: 'Tes Keterampilan' },
  { no: 5, key: 'wawancara', name: 'Tes Wawancara' },
  { no: 6, key: 'kesehatan', name: 'Tes Kesehatan' },
  { no: 7, key: 'hasil', name: 'Penetapan Hasil Akhir' }
];

export const stageName = (no) => (STAGES.find((s) => s.no === Number(no)) || {}).name || 'Tahap ' + no;

/** Peta status -> {label, tone} ; tone: green|red|amber|blue|gray|teal|purple */
export const STATUS = {
  // status lamaran
  submitted: { label: 'Terkirim', tone: 'blue' },
  under_review: { label: 'Dalam Verifikasi', tone: 'amber' },
  in_progress: { label: 'Proses Seleksi', tone: 'teal' },
  rejected: { label: 'Tidak Lolos', tone: 'red' },
  completed: { label: 'Selesai', tone: 'green' },
  // status tahapan
  pending: { label: 'Menunggu', tone: 'gray' },
  scheduled: { label: 'Terjadwal', tone: 'blue' },
  ongoing: { label: 'Berlangsung', tone: 'amber' },
  passed: { label: 'Lulus', tone: 'green' },
  failed: { label: 'Tidak Lulus', tone: 'red' },
  // dokumen
  unverified: { label: 'Belum Diverifikasi', tone: 'amber' },
  approved: { label: 'Terverifikasi', tone: 'green' },
  revision: { label: 'Perlu Perbaikan', tone: 'red' },
  // umum
  active: { label: 'Aktif', tone: 'green' },
  inactive: { label: 'Nonaktif', tone: 'gray' },
  open: { label: 'Dibuka', tone: 'green' },
  closed: { label: 'Ditutup', tone: 'red' },
  draft: { label: 'Draft', tone: 'gray' },
  done: { label: 'Selesai', tone: 'green' },
  graded: { label: 'Dinilai', tone: 'teal' },
  abandoned: { label: 'Dibatalkan', tone: 'gray' },
  urgent: { label: 'Segera', tone: 'red' },
  important: { label: 'Penting', tone: 'amber' },
  normal: { label: 'Biasa', tone: 'blue' },
  published: { label: 'Dipublikasi', tone: 'green' },
  unpublished: { label: 'Belum Dipublikasi', tone: 'gray' },
  present: { label: 'Hadir', tone: 'green' },
  absent: { label: 'Tidak Hadir', tone: 'red' },
  recommended: { label: 'Direkomendasikan', tone: 'green' },
  not_recommended: { label: 'Tidak Direkomendasikan', tone: 'red' }
};

export const statusOf = (s) => STATUS[s] || { label: s || '-', tone: 'gray' };

/** Jenis dokumen persyaratan */
export const DOC_TYPES = {
  ktp: 'KTP',
  kk: 'Kartu Keluarga',
  ijazah: 'Ijazah Terakhir',
  transkrip: 'Transkrip Nilai',
  str: 'STR / SIP Aktif',
  skck: 'SKCK',
  photo: 'Pas Foto 3x4',
  experience: 'Surat Pengalaman Kerja',
  cv: 'Daftar Riwayat Hidup (CV)',
  health_note: 'Surat Keterangan Sehat',
  other: 'Dokumen Lainnya'
};
export const docTypeName = (k) => DOC_TYPES[k] || k || '-';

/** Kriteria penilaian wawancara (indikator) */
export const INTERVIEW_CRITERIA = [
  { key: 'komunikasi', label: 'Kemampuan Komunikasi', max: 20 },
  { key: 'motivasi', label: 'Motivasi & Komitmen', max: 20 },
  { key: 'etika', label: 'Etika Profesi & Integritas', max: 20 },
  { key: 'pengetahuan', label: 'Pengetahuan Bidang & Institusi', max: 20 },
  { key: 'kemampuan', label: 'Kemampuan Analisis & Pemecahan Masalah', max: 20 }
];

/** Jenis tenaga kesehatan (profesi) */
export const PROFESSIONS = [
  'Dokter', 'Dokter Gigi', 'Perawat', 'Bidan', 'Apoteker',
  'Ahli Gizi', 'Sanitarian', 'Ahli Farmasi', 'Refraksionis',
  'Teknisi Laboratorium', 'Teknisi Radiologi', 'Tenaga Teknis Kefarmasian', 'Lainnya'
];

export const SKILL_KINDS = [
  'Keterampilan Klinis', 'Keterampilan Prosedur', 'Praktik Laboratorium',
  'Praktik Komputer & Sistem Informasi', 'Pelayanan Publik', 'Lainnya'
];

/** Palet aksen untuk badge/grafik */
export const TONES = {
  green: '#16A34A', red: '#DC2626', amber: '#D97706', blue: '#2563EB',
  gray: '#64748B', teal: '#0E9F9C', purple: '#7C3AED', navy: '#163562'
};
