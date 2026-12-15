/** SIREK - Petunjuk penggunaan platform untuk pelamar. */
import { pageHead, el } from '../../ui.js';

const GUIDES = [
  { title: '1. Panduan Pendaftaran Akun', body: `
    <ol>
      <li>Buka halaman utama SIREK, pilih tab <b>Daftar Akun</b>.</li>
      <li>Isi nama lengkap (sesuai KTP/Ijazah), email aktif, nomor HP, dan password minimal 8 karakter.</li>
      <li>Setelah mendaftar, verifikasi email bila diminta oleh sistem.</li>
      <li>Masuk (login) menggunakan email dan password Anda.</li>
    </ol>` },
  { title: '2. Panduan Pengisian Biodata', body: `
    <ol>
      <li>Menu <b>Biodata</b> &rarr; isi seluruh data pribadi: NIK (16 digit), tempat &amp; tanggal lahir, jenis kelamin, alamat, kontak.</li>
      <li>Isi data pendidikan: jenjang, jurusan, institusi, tahun lulus.</li>
      <li>Isi data profesi: STR/SIP dan masa berlaku (wajib bagi tenaga kesehatan ber-str), pengalaman kerja, sertifikasi.</li>
      <li>Perubahan tersimpan otomatis (tanda <i>Tersimpan otomatis</i>). Pastikan status berubah hijau sebelum menutup halaman.</li>
      <li>Biodata wajib lengkap sebelum dapat mengajukan lamaran.</li>
    </ol>` },
  { title: '3. Panduan Unggah Dokumen', body: `
    <ol>
      <li>Menu <b>Dokumen</b> menampilkan daftar dokumen wajib sesuai formasi yang Anda pilih.</li>
      <li>Format file: PDF, JPG, PNG, DOC, DOCX, XLS, XLSX. Ukuran maksimal 5 MB per file.</li>
      <li>Tekan <b>Unggah</b>, pilih file, sistem menyimpannya di penyimpanan dokumen resmi (Google Drive) &mdash; bukan di perangkat Anda.</li>
      <li>Pantau status verifikasi: <span style="color:#d97706"><b>Belum Diverifikasi</b></span>, <span style="color:#16a34a"><b>Terverifikasi</b></span>, atau <span style="color:#dc2626"><b>Perlu Perbaikan</b></span> (baca catatan panitia lalu unggah ulang).</li>
      <li>Dokumen bersifat privat; hanya Anda dan tim verifikasi yang dapat membukanya.</li>
    </ol>` },
  { title: '4. Panduan Memilih Formasi', body: `
    <ol>
      <li>Menu <b>Formasi &amp; Lowongan</b> &mdash; periksa unit penempatan, jenis tenaga, kuota, persyaratan, dan masa pendaftaran.</li>
      <li>Pastikan Anda memenuhi persyaratan umum dan khusus formasi.</li>
      <li>Tekan <b>Ajukan Lamaran</b> pada formasi pilihan Anda. Nomor peserta langsung terbit.</li>
      <li>Lamaran hanya dapat diajukan selama formasi berstatus <b>Dibuka</b>.</li>
    </ol>` },
  { title: '5. Panduan Tes CBT', body: `
    <ol>
      <li>Tes CBT hanya tersedia bagi pelamar yang <b>lolos seleksi administrasi</b>.</li>
      <li>Perhatikan jadwal pelaksanaan; tombol <b>Mulai Tes</b> aktif hanya pada rentang jadwal.</li>
      <li>Soal diacak; jawaban tersimpan otomatis berkala ke server. Gunakan tombol nomor soal untuk navigasi dan tandai (flag) soal sulit.</li>
      <li>Timer di sisi kanan adalah waktu resmi; tes terkirim otomatis saat waktu habis setelah Anda menekan kirim.</li>
      <li>Tes <b>tidak dapat dikerjakan ulang</b> setelah dikirim. Nilai tampil setelah dipublikasi panitia.</li>
    </ol>` },
  { title: '6. Panduan Tes Keterampilan (Skill)', body: `
    <ol>
      <li>Menu <b>Tes Keterampilan</b> menampilkan jadwal, jenis keterampilan, lokasi, dan instruksi pelaksanaan.</li>
      <li>Hadir 30 menit sebelum jadwal dengan membawa kartu identitas asli dan perlengkapan yang diminta panitia.</li>
      <li>Status kehadiran dan hasil penilaian penguji tampil setelah dipublikasi.</li>
    </ol>` },
  { title: '7. Panduan Wawancara &amp; Tes Kesehatan', body: `
    <ol>
      <li>Menu <b>Tes Wawancara</b>: periksa jadwal, lokasi/tautan daring, dan pewawancara (bila dipublikasi). Persiapkan jawaban mengenai motivasi, etika profesi, dan pengetahuan bidang.</li>
      <li>Menu <b>Tes Kesehatan</b>: periksa jadwal, lokasi fasyankes, dan instruksi puasa/persiapan bila ada.</li>
      <li>Hasil setiap tahap tampil di menu <b>Hasil Seleksi</b> setelah dipublikasi panitia.</li>
    </ol>` },
  { title: '8. Panduan Hasil Akhir', body: `
    <ol>
      <li>Hasil akhir dinyatakan di menu <b>Hasil Akhir</b> setelah pengumuman resmi.</li>
      <li>Bila <b>LULUS</b>: perhatikan unit penempatan dan instruksi tindak lanjut (pemanggilan penempatan, persyaratan berkas onboarding).</li>
      <li>Simpan atau cetak halaman hasil sebagai bukti resmi melalui tombol Cetak/PDF.</li>
    </ol>` }
];

export async function render(root, ctx) {
  root.appendChild(pageHead('Petunjuk Penggunaan',
    'Panduan resmi menggunakan platform SIREK dari pendaftaran hingga hasil akhir.'));
  const wrap = el('<div style="max-width:820px"></div>');
  root.appendChild(wrap);
  GUIDES.forEach((g, i) => {
    const acc = el(`<div class="acc ${i === 0 ? 'open' : ''}">
      <button class="acc-head"><span>${g.title}</span><span class="chev">${iconChev()}</span></button>
      <div class="acc-body">${g.body}</div>
    </div>`);
    acc.querySelector('.acc-head').onclick = () => acc.classList.toggle('open');
    wrap.appendChild(acc);
  });
}

function iconChev() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px"><path d="M6 9l6 6 6-6"/></svg>`;
}
