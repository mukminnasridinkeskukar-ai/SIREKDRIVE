# LAPORAN PENGEMBANGAN SIREK v3
## Penguatan Hak Akses Multiuser, Pembatasan Unit Kerja, Preview Dokumen, dan Redesign UI
**Sistem Rekrutmen SDM Kesehatan — Dinas Kesehatan Kabupaten Kutai Kartanegara**
Tanggal: 16 Desember 2026 · Arsitektur tetap: GitHub Pages (vanilla HTML/CSS/JS) + Supabase + Google Drive & Apps Script

---

## 1. RINGKASAN EKSEKUSI

Pengembangan dilakukan **modular dan additif**: tidak ada data, akun, lamaran, dokumen,
nilai, atau riwayat seleksi yang dihapus/diubah; alur dan tampilan akun **PELAMAR
100% tidak tersentuh** (modul, halaman, CSS, dan mekanisme preview milik pelamar tetap
menggunakan jalur lama yang sama). Seluruh pengetatan keamanan berlaku di **database
(RLS + RPC)** dan **server dokumen (Apps Script)**, bukan hanya di menu frontend.

Deliverable utama:
| Berkas | Fungsi |
| --- | --- |
| `supabase/migration_unit_access.sql` | Migration v3 (wajib dijalankan di SQL Editor Supabase) |
| `apps-script/Code.gs` | Proxy Drive v3: preview berbasis otorisasi unit + pengetatan aksi admin |
| `js/preview.js` | Komponen preview dokumen profesional (loading/retry/unduh/mobile) |
| `css/admin-ui.css` | Redesign UI admin (scoped `body.mode-admin` — pelamar tidak berubah) |
| `js/pages/team/users.js` | Manajemen Pengguna Superadmin + multi-select unit (maks 4) |
| `js/pages/examiner/*.js`, `js/pages/interviewer/*.js` | Dashboard & penilaian + Detail Peserta + preview dokumen |
| `js/pages/team/*.js`, `js/drive.js`, `js/auth.js`, `js/app.js`, `js/router.js` | Pembatasan unit, guard role, chip unit, integrasi preview |
| `scripts/e2e-unit-access.mjs` | Pengujian otomatis 52 kasus RLS/RPC per role (PGlite) |

---

## 2. MODUL YANG DIPERBAIKI

1. **Preview dokumen tim/verifikasi** — sebelumnya preview memakai GET download dengan
   token di URL dan hanya membedakan "pemilik vs tim"; kini memakai dialog preview baru
   (`js/preview.js`) dengan aksi `preview_doc` (POST): token di body, otorisasi unit
   divalidasi server-side, indikator loading, pesan kesalahan informatif, tombol
   Muat Ulang (retry), Buka Tab Baru, dan Unduh.
2. **Verifikasi Administrasi (tim)** — keputusan kelulusan tahap apa pun oleh tim kini
   ditolak server kecuali tahap 2; UI menampilkan keterangan kewenangan; tombol Preview
   memakai dialog baru; detail verifikasi menolak lamaran di luar unit.
3. **Manajemen Pengguna** — dibatalkan untuk Tim Rekrutmen (menu & route kini khusus
   Superadmin); halaman Akun Pelamar kehilangan tombol Ubah Peran/Reset Password yang
   bukan kewenangan tim (server juga menolak).
4. **Halaman Penilaian Penguji & Pewawancara** — ditambah tombol **Detail Peserta**
   (drawer: biodata dengan NIK tersamarkan, pendidikan, STR, jadwal, daftar dokumen
   dengan preview), validasi unit di server, chip unit di header.
5. **Dashboard per role** — dipisah menjadi 4 dashboard berbeda (lihat §4).
6. **Halaman akun pelamar (team)** — aksi dibatasi: aktif/nonaktif hanya untuk akun
   pelamar; akun non-pelamar ditandai "kelola via Superadmin".
7. **Apps Script** — pengetatan: reset password, buat akun, ubah email → **khusus
   Superadmin**; ubah status akun → tim hanya untuk akun pelamar; ditambah properti
   `MAX_PREVIEW_MB` dan pengecekan `user_units` pada `testSetup`.

## 3. MODUL YANG DITAMBAHKAN

1. **Tabel `user_units`** (penugasan unit per akun; unik per user+unit; trigger
   `guard_user_units_max4` menolak unit ke-5 di level database).
2. **Helper otorisasi unit** (SECURITY DEFINER, dipakai RLS): `auth_units()`,
   `can_access_unit()`, `staff_can_view_application()`, `staff_can_manage_application()`,
   `staff_can_view_applicant()`, `staff_can_manage_applicant()`.
3. **RPC penugasan unit**: `list_master_units()` (daftar unit dari master formasi —
   bukan hardcode), `admin_get_user_units()`, `admin_set_user_units()` (khusus
   Superadmin; validasi 1–4 unit, unit wajib terdaftar di master, teraudit before/after).
4. **RPC `get_assessment_detail()`** — biodata tersamarkan + metadata dokumen untuk
   penguji/pewawancara/superadmin (tanpa membuka data verifikasi).
5. **Komponen preview dokumen** `js/preview.js` + gaya `doc-preview` di `admin-ui.css`.
6. **Chip unit penugasan** di sidebar & topbar + banner peringatan "belum ada unit".
7. **Halaman Manajemen Pengguna baru** dengan kolom **Unit Penugasan** dan dialog
   multi-select unit (penghitung x/4, penolakan >4, penolakan untuk akun pelamar).

## 4. REDESIGN UI (HEALTHCARE GOVERNMENT PREMIUM – FUTURISTIC)

- Gaya baru seluruhnya di **`css/admin-ui.css`** dan hanya aktif ketika `body` memiliki
  kelas **`mode-admin`** (dipasang di `app.js` hanya untuk role non-pelamar) — tampilan
  akun pelamar identik dengan sebelumnya.
- **Palet**: Deep Navy `#0A1B3D`, Midnight Blue `#10264F`, Teal `#14B8A6`, aksen Cyan
  `#22D3EE`, putih, abu lembut.
- **Sidebar** gradasi navy futuristik dengan garis aksen cyan, item aktif ber-cahaya
  cyan, chip unit penugasan, lebar dipadatkan 264→250px.
- **Topbar** kaca (backdrop-blur) dengan judul, chip unit penugasan, notifikasi, profil
  (nama, role, avatar inisial).
- **Kartu statistik** dengan tile ikon gradasi dan lekuk dekoratif; **tabel** header
  lembut + hover rapi + filter bar berwarna; **badge status** konsisten.
- **Komponen baru**: banner unit, unit chips, doc-list, dialog preview dokumen,
  unit-counter multi-select, badge cyan.
- **Responsif**: sidebar off-canvas (sudah ada), modal/preview menyesuaikan layar
  kecil, chip unit topbar disembunyikan di mobile, dukungan cetak.

## 5. PERUBAHAN DATABASE (migration_unit_access.sql — additif & idempotent)

| Objek | Perubahan |
| --- | --- |
| Tabel baru | `user_units (id, user_id→profiles, unit_name, assigned_by, created_at)` + indeks + unique(user_id, unit_name) |
| Trigger baru | `guard_user_units_max4` — menolak unit ke-5 |
| Fungsi baru | 6 helper otorisasi unit + `list_master_units`, `admin_get_user_units`, `admin_set_user_units`, `get_assessment_detail` |
| RPC diubah | `decide_stage` (tahap-2-only utk tim + cek unit), `set_final_result` & `publish_cbt_result` (superadmin-only), `get_verification_detail` (cek unit), `get_team_dashboard_stats` & `get_rekap` (statistik terbatas unit), `get_examiner_assignments`/`get_interviewer_assignments` (superadmin lihat semua; lainnya unit sendiri), `upsert_skill_assessment`/`upsert_interview_assessment` (penguji/pewawancara **atau superadmin** + cek unit), `bulk_create_stage_schedule`/`bulk_assign` (cek unit formasi + unit target + role target), `set_user_role` (superadmin-only), `set_account_status`/`admin_set_user_details` (tim hanya untuk akun pelamar), `get_user_activity` (tim hanya akun pelamar/diri sendiri) |
| GRANT | Revoke dari `anon` untuk semua fungsi baru/terubah; grant ke `authenticated`; `user_units` select→authenticated, all→service_role |

**Tidak ada tabel lama yang diubah strukturnya; tidak ada data yang disentuh.**

## 6. PERUBAHAN KEBIJAKAN RLS (unit-based)

Policies yang dibuat ulang (drop + create, perilaku pelamar DIPERTAHANKAN):
- `applications` select/update — pelamar miliknya (wajib akun aktif); staff sesuai unit.
- `applicant_documents` select/insert/update — pelamar miliknya; **penguji & pewawancara
  kini dapat membaca** metadata dokumen unitnya (untuk preview); pengelolaan (update/
  verifikasi) tetap tim/superadmin sesuai unit.
- `applicant_biodata` select/insert/update — tim sesuai unit (penguji/pewawancara tetap
  hanya via RPC dengan NIK samar).
- `selection_stages`, `administrative_verifications`, `cbt_results`, `skill_tests`,
  `skill_assessments`, `interview_schedules`, `interview_assessments`,
  `medical_examinations`, `final_results`, `cbt_sessions`, `cbt_answers` — staff sesuai
  unit; klausul milik pelamar kini menuntut `app_role()='applicant'` sehingga **akun
  nonaktif/ditangguhkan terkunci di level database**.
- `cbt_question_banks/questions/options` — **khusus Superadmin** (tim kehilangan akses
  bank soal sesuai larangan matriks).
- `user_roles` write — khusus Superadmin.
- `activity_logs` — Superadmin melihat seluruh log; peran lain hanya log yang
  melibatkan dirinya (actor/target).
- Tabel baru `user_units` — select untuk pemilik + admin; tanpa policy tulis
  (penugasan hanya lewat RPC teraudit; INSERT langsung ditolak RLS).

## 7. PERUBAHAN HAK AKSES (pembatasan efektif)

| Akun | Sebelum | Sesudah |
| --- | --- | --- |
| Superadmin | Menu tim + menu pelamar | **Penuh** + dapat menjalankan tugas penguji/pewawancara (RPC dibuka) + satu-satunya pengelola unit/role/bank soal/hasil akhir/reset password |
| Tim Rekrutmen | Seluruh lamaran & akun | Hanya **unit penugasannya**; keputusan **hanya tahap 2**; tanpa bank soal CBT, hasil akhir, publikasi CBT, ubah role, reset password, kelola akun non-pelamar, log global |
| Penguji | Penilaian via penugasan | Penilaian via penugasan **+ wajib unit sesuai** + akses baca dokumen unitnya + Detail Peserta |
| Pewawancara | Penilaian via penugasan | Penilaian via penugasan **+ wajib unit sesuai** + akses baca dokumen unitnya + Detail Peserta |
| Pelamar | Penuh atas miliknya | **Tidak berubah** (modul, alur, tampilan, preview tetap sama) |

Semua pembatasan di atas dijalankan di **database** (RLS + guard RPC) dan **Apps
Script**; frontend tidak pernah dipercaya.

## 8. PREVIEW DOKUMEN — MENGATASI KENDALA LAMA

| Kendala | Solusi |
| --- | --- |
| Preview gagal / 403 | Aksi baru `preview_doc` (POST) + instruksi deployment *Who has access: Anyone* + pesan diagnostik jelas |
| Loading lama | Indikator loading eksplisit; file ≤ `MAX_PREVIEW_MB` (default 15) |
| Dokumen tidak ditemukan meski metadata ada | Server memberi pesan "Dokumen tidak ditemukan di metadata (kemungkinan sudah diganti/dihapus)" |
| URL Drive kedaluwarsa | Tidak lagi memakai URL Drive publik — konten dikirim terotorisasi sebagai base64→Blob |
| Permission denied untuk akun lain | Otorisasi unit server-side (user_units ↔ applications ↔ formations) |
| Preview PDF kosong / gambar tak tampil | Render PDF via iframe Blob, gambar via `<img>` Blob, latar papan-catur |
| Gagal di mobile | Modal responsif, tombol memenuhi lebar layar, iframe tinggi adaptif |

## 9. HASIL PENGUJIAN

### 9.1 Pengujian otomatis database/RLS (PGlite, `scripts/e2e-unit-access.mjs`)
Simulasi `auth.uid()` per akun + `SET ROLE authenticated` sehingga RLS benar-benar
diuji. **Hasil: 52 PASS / 0 FAIL**, mencakup:

- **Tim Rekrutmen**: melihat pelamar/dokumen unitnya; TIDAK melihat unit lain; dapat
  verifikasi administrasi & keputusan tahap 2; ditolak pada tahap 3–6, hasil akhir,
  publikasi CBT, bank soal, ubah role, status akun non-pelamar, dokumen unit lain.
- **Penguji**: menilai peserta unitnya; ditolak memutuskan tahapan, verifikasi dokumen
  (0 baris terubah), penilaian wawancara, detail peserta unit lain.
- **Pewawancara**: menilai wawancara unitnya; ditolak penilaian skill, keputusan tahapan.
- **Superadmin**: melihat/memutuskan seluruh unit; menjalankan penilaian penguji/
  pewawancara; mengelola unit (tolak >4 unit, tolak unit fiktif, tolak aksi oleh tim);
  bank soal penuh; log seluruh.
- **Proteksi**: superadmin terakhir tidak dapat dinonaktifkan/diturunkan; akun nonaktif
  kehilangan seluruh akses data; perubahan unit tercatat di audit log (before/after).
- **Pelamar tetap normal**: mendaftar formasi terbuka, melihat dokumennya sendiri,
  tidak melihat dokumen orang lain.

### 9.2 Pengujian sintaks & integrasi
- Seluruh 60+ berkas JS lolos `node --check` (modul ES).
- SQL lolos parser `pglast` (155 statement) dan eksekusi PGlite **2×** (idempotent).
- Probe live (16 Des 2026): Supabase Auth sehat (GoTrue v2.199.0), REST anon valid,
  **Apps Script v2 sudah terkonfigurasi** (menolak token dummy dengan JSON sesi tidak
  valid — bukan lagi "belum dikonfigurasi"), deployment dapat dijangkau (HTTP 200).

### 9.3 Checklist pengujian manual per role (siap dijalankan setelah deployment)
Tersedia di README §"Pengujian Autentikasi (Checklist Wajib)" + matriks hak akses;
prosedur: jalankan migration v3 → deploy Code.gs v3 (New version) → buat akun uji
per role → Superadmin mengatur unit uji (contoh: Tim A = RSUD A; Penguji = RSUD A;
Pewawancara = RSUD C) → uji lihat/verifikasi/nilai/preview per matriks §7.

## 10. MASALAH/POIN YANG MASIH PERLU PERHATIAN

1. **Migration v3 belum dijalankan di Supabase live** — `user_units` masih 404 saat
   probe. Jalankan `supabase/migration_unit_access.sql` di SQL Editor. Sampai itu
   dilakukan, chip unit menampilkan "belum ada unit" dan semua data staff berperilaku
   "unit kosong" (tim tidak melihat data pelamar apa pun sampai unit ditetapkan).
2. **Deploy ulang Apps Script** — kode v3 (preview_doc + pengetatan admin) harus
   di-deploy sebagai **New version** agar preview akun pengelola berfungsi.
3. **Akun tanpa unit** — tim/penguji/pewawancara tanpa unit melihat data kosong. Ini
   by-design; tetapkan unit lewat Manajemen Pengguna.
4. **Service key** — disarankan tetap melakukan rotasi service_role key yang pernah
   terekspos di pesan sebelumnya (Dashboard → Settings → API); cukup perbarui Script
   Properties, frontend tidak terpengaruh.
5. **Log tim** — tim kini hanya melihat log yang melibatkan dirinya (bukan seluruh
   log sistem). Jika diperlukan rekap log lintas unit untuk tim, bisa ditambahkan
   polisi filter unit pada halaman log di iterasi berikutnya.
6. **Formasi** tetap dapat dibuat tim untuk unit mana pun (fitur lama dipertahankan);
   akses data pelamar tetap terkunci unit.

## 11. LANGKAH ADOPSI (RINGKAS)

1. SQL Editor Supabase → jalankan `supabase/migration_unit_access.sql` (aman diulang).
2. Apps Script → ganti seluruh kode dengan `apps-script/Code.gs` → Manage deployments
   → **New version** → pastikan *Who has access: Anyone* → (opsional) properti
   `MAX_PREVIEW_MB = 15` → jalankan `testSetup` (semua `[ OK ]`, termasuk cek tabel
   `user_units`).
3. Upload seluruh isi paket ke repo GitHub Pages (hard refresh Ctrl+F5 di peramban).
4. Login Superadmin → **Manajemen Pengguna** → tetapkan Unit Penugasan tiap akun
   (1–4 unit) → perubahan langsung berlaku.
