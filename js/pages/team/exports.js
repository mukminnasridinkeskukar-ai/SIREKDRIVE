/** SIREK - Export data ke Excel (CSV) & laporan PDF untuk tim rekrutmen. */
import { pageHead, el, toast, emptyState, field, statCard } from '../../ui.js';
import { getRekap } from '../../services/applications.js';
import { listFormations } from '../../services/formations.js';
import { listAccounts } from '../../services/profiles.js';
import { listAllSchedules } from '../../services/schedules.js';
import { toCSV, downloadCSV, writeLog } from '../../services/stats.js';
import { stageName } from '../../constants.js';
import { datetimeID, num } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Export Data & Backup',
    'Unduh data operasional untuk arsip (Excel) atau cetak laporan PDF. Backup otomatis database dijalankan Supabase (Dashboard > Database > Backups).'));
  const box = el('<div></div>');
  const grid = el('<div class="grid grid-3 mt-16"></div>');
  box.appendChild(grid);
  root.appendChild(box);

  const items = [
    { icon: 'chart', tone: 'teal', label: 'Rekapitulasi Nilai', desc: 'Seluruh tahapan per pelamar', kind: 'rekap' },
    { icon: 'users', tone: 'navy', label: 'Akun Pengguna', desc: 'Seluruh akun & peran', kind: 'akun' },
    { icon: 'building', tone: 'purple', label: 'Formasi & Lowongan', desc: 'Formasi, kuota, persyaratan', kind: 'formasi' },
    { icon: 'calendar', tone: 'blue', label: 'Jadwal Seleksi', desc: 'Jadwal seluruh tahapan', kind: 'jadwal' },
    { icon: 'file', tone: 'amber', label: 'Metadata Dokumen', desc: 'Dokumen & status verifikasi', kind: 'dokumen' }
  ];

  for (const it of items) {
    const card = el(`<div class="stat-card" style="align-items:flex-start;flex-direction:column">
      <div class="flex gap-12" style="width:100%">
        <div class="stat-icon icon-${it.tone}">${''}</div>
        <div><div class="strong">${it.label}</div><div class="small muted">${it.desc}</div></div>
      </div>
      <button class="btn btn-outline btn-sm mt-12" data-kind="${it.kind}">Unduh CSV</button>
    </div>`);
    card.querySelector('button').onclick = () => exportKind(it.kind);
    grid.appendChild(card);
  }

  const printCard = el(`<div class="card mt-16"><div class="card-body">
    <h3>Laporan PDF</h3>
    <p class="small muted">Gunakan menu Rekapitulasi Nilai lalu tombol <b>Cetak PDF</b> untuk membuat laporan resmi berkop melalui dialog cetak browser (Simpan sebagai PDF).</p>
    <button class="btn btn-primary btn-sm" id="go-rekap">Buka Rekapitulasi Nilai</button>
  </div></div>`);
  printCard.querySelector('#go-rekap').onclick = () => { window.location.hash = '#/rekap'; };
  box.appendChild(printCard);

  async function exportKind(kind) {
    try {
      if (kind === 'rekap') {
        const rows = (await getRekap(null)) || [];
        if (!rows.length) return toast('Belum ada data.', 'warn');
        const csv = toCSV([
          { label: 'No Peserta', key: 'participant_no' }, { label: 'Nama', key: 'applicant_name' },
          { label: 'Formasi', key: 'formation_name' }, { label: 'Profesi', key: 'profession' },
          { label: 'Admin', value: (r) => r.admin_score ?? '' }, { label: 'CBT', value: (r) => r.cbt_score ?? '' },
          { label: 'Skill', value: (r) => r.skill_score ?? '' }, { label: 'Wawancara', value: (r) => r.interview_score ?? '' },
          { label: 'Status Kesehatan', value: (r) => r.medical_status ?? '' }, { label: 'Hasil Akhir', value: (r) => r.final_status ?? '' }
        ], rows);
        downloadCSV('sirek-rekap-nilai.csv', csv);
      } else if (kind === 'akun') {
        const { rows } = await listAccounts(1, 5000);
        const csv = toCSV([
          { label: 'Nama', key: 'full_name' }, { label: 'Email', key: 'email' },
          { label: 'Peran', key: 'role' }, { label: 'Aktif', value: (r) => (r.is_active ? 'Ya' : 'Tidak') },
          { label: 'Terdaftar', value: (r) => datetimeID(r.created_at) }
        ], rows);
        downloadCSV('sirek-akun.csv', csv);
      } else if (kind === 'formasi') {
        const rows = await listFormations({ includeAll: true });
        const csv = toCSV([
          { label: 'Kode', key: 'code' }, { label: 'Nama', key: 'name' }, { label: 'Unit', key: 'unit_placement' },
          { label: 'Profesi', key: 'profession' }, { label: 'Kuota', key: 'quota' },
          { label: 'Dokumen Wajib', value: (r) => (r.required_documents || []).join('; ') },
          { label: 'Status', key: 'status' },
          { label: 'Buka', value: (r) => datetimeID(r.registration_open) },
          { label: 'Tutup', value: (r) => datetimeID(r.registration_close) }
        ], rows || []);
        downloadCSV('sirek-formasi.csv', csv);
      } else if (kind === 'jadwal') {
        const rows = await listAllSchedules();
        const csv = toCSV([
          { label: 'Tahapan', value: (r) => stageName(r.stage_no) }, { label: 'Kegiatan', key: 'title' },
          { label: 'Formasi', value: (r) => r.formations?.code || 'Semua' },
          { label: 'Mulai', value: (r) => datetimeID(r.start_at) }, { label: 'Selesai', value: (r) => datetimeID(r.end_at) },
          { label: 'Lokasi', value: (r) => r.location || '' }, { label: 'Aktif', value: (r) => (r.is_active ? 'Ya' : 'Tidak') }
        ], rows || []);
        downloadCSV('sirek-jadwal.csv', csv);
      } else if (kind === 'dokumen') {
        const { run, supabase } = await import('../../supabase.js');
        const rows = await run(supabase().from('applicant_documents')
          .select('doc_type, file_name, mime_type, file_size, verification_status, verification_notes, created_at')
          .order('created_at', { ascending: false }).limit(10000));
        const { docTypeName } = await import('../../constants.js');
        const csv = toCSV([
          { label: 'Jenis', value: (r) => docTypeName(r.doc_type) }, { label: 'Nama File', key: 'file_name' },
          { label: 'Tipe', key: 'mime_type' }, { label: 'Ukuran (byte)', key: 'file_size' },
          { label: 'Status Verifikasi', key: 'verification_status' }, { label: 'Catatan', value: (r) => r.verification_notes || '' },
          { label: 'Diunggah', value: (r) => datetimeID(r.created_at) }
        ], rows || []);
        downloadCSV('sirek-metadata-dokumen.csv', csv);
      }
      await writeLog('export_csv', null, null, { kind });
      toast('CSV diunduh. Buka dengan Excel/LibreOffice.', 'success');
    } catch (e) {
      toast(e.message, 'error', 5000);
    }
  }
}
