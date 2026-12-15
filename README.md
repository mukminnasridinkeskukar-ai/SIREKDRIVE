# SIREK — Sistem Rekrutmen SDM Kesehatan Kabupaten Kutai Kartanegara

Platform rekrutmen digital **Dinas Kesehatan Kabupaten Kutai Kartanegara**: pendaftaran pelamar, seleksi administrasi, CBT, tes keterampilan, wawancara, tes kesehatan, hingga penetapan hasil akhir — dalam satu sistem terintegrasi, multiuser, dan aman.

## Arsitektur

| Komponen | Teknologi |
| --- | --- |
| Frontend & hosting | HTML5 + CSS3 + Vanilla JS (tanpa framework) di **GitHub Pages** |
| Database & autentikasi | **Supabase** (PostgreSQL + Supabase Auth + Row Level Security) |
| Penyimpanan dokumen | **Google Drive** via **Google Apps Script** (proxy server-side) |
| Dashboard admin | Healthcare Government Premium (Navy/Teal), responsif mobile–desktop |

Aturan arsitektur yang dipatuhi kode:
- Supabase adalah **satu-satunya** database metadata (32 tabel).
- Dokumen **tidak** disimpan di Supabase — hanya metadata-nya; file fisik di Google Drive (privat, tanpa tautan publik).
- Tidak ada `localStorage` sebagai database (hanya sesi login bawaan supabase-js).
- Tidak ada data dummy di dalam kode; seluruh data operasional dibaca/ditulis dari Supabase.

## Struktur Proyek

```
sirek/
├── index.html              Halaman login & registrasi
├── app.html                Shell aplikasi (sidebar + topbar + router)
├── css/                    theme, base, components, layout, pages
├── js/
│   ├── config.js           KONFIGURASI TERPUSAT (satu-satunya file yang diisi)
│   ├── constants.js        Tahapan, status, jenis dokumen, kriteria
│   ├── supabase.js / auth.js / router.js / ui.js / drive.js / validation.js / format.js
│   ├── services/           formations, applications, documents, announcements,
│   │                       schedules, cbt, profiles, stats
│   └── pages/
│       ├── applicant/      11 halaman pelamar
│       ├── team/           12 halaman tim rekrutmen
│       ├── examiner/       penguji (dashboard + lembar penilaian)
│       └── interviewer/    pewawancara (dashboard + lembar penilaian)
├── supabase/migration.sql  Seluruh skema + RLS + fungsi bisnis (RPC)
├── apps-script/Code.gs     Proxy Google Drive (upload/preview/download aman)
└── README.md
```

## Langkah Setup (sekali, ±30 menit)

### 1. Supabase

1. Buat project baru di <https://supabase.com> (pilih region terdekat, mis. Singapore).
2. SQL Editor → **New query** → tempel seluruh isi `supabase/migration.sql` → **Run**.
   Semua tabel, indeks, kebijakan RLS, dan fungsi bisnis dibuat otomatis.
3. **Project yang sudah berjalan** (upgrade autentikasi v2): jalankan juga seluruh isi
   `supabase/migration_auth_upgrade.sql` → **Run**. Migration ini additif & idempotent:
   menambah peran **superadmin**, status akun (aktif/nonaktif/ditangguhkan), audit log
   terperinci (data sebelum/sesudah), serta proteksi akun superadmin terakhir.
4. Authentication → Providers → pastikan **Email** aktif (on by default).
   **Pendaftaran tanpa verifikasi email**: Authentication → Sign In / Providers →
   matikan **Confirm email**. Sistem tetap berfungsi meski opsi ini menyala —
   akun baru dikonfirmasi otomatis melalui jembatan Admin API (Apps Script).
5. **Upgrade v3 — Unit-Based Access Control (WAJIB untuk fitur unit & preview baru)**:
   jalankan seluruh isi `supabase/migration_unit_access.sql` → **Run**. Migration additif &
   idempotent: membuat tabel `user_units` (penugasan unit, maks 4 unit per akun), helper
   otorisasi unit, RPC penugasan unit (superadmin), pembatasan RLS berbasis unit untuk
   seluruh tabel seleksi, serta pengetatan hak akses per peran (bank soal CBT & hasil
   akhir menjadi khusus Superadmin). Data yang sudah ada TIDAK diubah.
6. **Pemulihan darurat** (bila muncul error `permission denied for table ...` / kode 42501
   saat login atau memuat data): jalankan seluruh isi `supabase/repair_grant.sql` di SQL
   Editor. Script idempotent yang hanya memulihkan hak akses (GRANT) standar Supabase
   tanpa mengubah data — lihat juga baris "Masalah Umum" di bawah.
7. Authentication → URL Configuration:
   - **Site URL**: `https://<username>.github.io/<repo>/`
   - **Redirect URLs**: tambahkan URL di atas dan `https://<domain-khusus>` bila pakai custom domain.
8. Ambil kredensial di **Settings → API**: `Project URL` (SUPABASE_URL) dan `anon public` key (SUPABASE_ANON_KEY).

> **Tips verifikasi**: setelah menambah Script Properties, di editor Apps Script pilih
> fungsi `testSetup` lalu klik **Run** dan buka Execution log — semua baris harus
> berstatus `[ OK ]` (menguji kelengkapan properties, validitas service key ke REST
> dan Auth Admin, serta folder Drive root). Key hanya ditampilkan terpotong (masked).
> Tambahkan/kurangi Script Properties **tidak** memerlukan redeploy; mengganti isi
> `Code.gs` wajib **New version** di Manage deployments.

### 2. Google Apps Script (proxy Drive)

1. Siapkan folder Google Drive untuk penyimpanan dokumen, salin **ID folder**-nya (bagian URL setelah `folders/`).
2. Buka <https://script.google.com> → **New Project** → tempel isi `apps-script/Code.gs`.
3. **Project Settings → Script Properties**, tambahkan:

   | Key | Value |
   | --- | --- |
   | SUPABASE_URL | URL project Supabase |
   | SUPABASE_ANON_KEY | anon public key |
   | SUPABASE_SERVICE_KEY | **service role key** (rahasia, hanya di sini — jangan di frontend) |
   | DRIVE_ROOT_FOLDER_ID | ID folder Drive penyimpanan dokumen |
   | DEFAULT_RESET_PASSWORD | `@sirek2026` (password sementara hasil reset oleh admin) |
   | ALLOWED_MIME | `application/pdf,image/jpeg,image/png,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` |
   | MAX_FILE_MB | `5` |
   | MAX_PREVIEW_MB | `15` (opsional; batas ukuran dokumen untuk preview) |

4. **Deploy → New deployment → Web app** → Execute as: **Me**; Who has access: **Anyone** → Deploy → salin **URL `/exec`**.

   > **Upgrade**: setelah mengganti isi `Code.gs`, gunakan **Deploy → Manage deployments →
   > Edit (pensil) → Version: New version → Deploy** agar URL `/exec` tidak berubah.
   > Jembatan Admin API (reset password, buat akun, ubah email/status akun) baru aktif
   > setelah deployment diperbarui.

### 3. Konfigurasi Frontend

Edit `js/config.js`:

```js
SUPABASE_URL: 'https://xxxx.supabase.co',
SUPABASE_ANON_KEY: 'eyJhbGciOi...',
APPS_SCRIPT_URL: 'https://script.google.com/macros/s/xxxxxxxx/exec',
```

### 4. GitHub Pages

1. Buat repository GitHub (mis. `sirek-kukar`), unggah seluruh isi folder ini.
2. Settings → Pages → Source: **Deploy from a branch** → Branch `main` / folder `/ (root)` → Save.
3. Tunggu build; sistem aktif di `https://<username>.github.io/<repo>/`.

### 5. Custom Domain (opsional)

1. Buat file `CNAME` di root repo berisi domain, mis. `rekrutmen.dinkes.kukar.go.id`.
2. Pengaturan DNS registrar:
   - `A` record → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - atau `CNAME` (subdomain) → `<username>.github.io`
3. GitHub → Settings → Pages → Custom domain isi domain → centang **Enforce HTTPS**.
4. Tambahkan domain ke **Redirect URLs** Supabase (langkah 1.5).

### 6. Akun Superadmin Pertama

Registrasi mandiri membuat akun dengan peran **pelamar** (tanpa verifikasi email, langsung aktif).
Angkat superadmin pertama lewat SQL Editor:

```sql
update public.profiles set role = 'superadmin' where email = 'email-admin@dinkes.kukar.go.id';
```

Login ulang → menu **Manajemen Pengguna** aktif. Dari menu itu superadmin dapat:

- **Membuat akun baru** (semua peran, langsung aktif tanpa verifikasi email).
- **Mengedit data pengguna** (nama, HP) dan **mengubah email/username** dengan validasi.
- **Mengubah role** (Pelamar / Tim Rekrutmen / Penguji / Pewawancara / Superadmin) — langsung berlaku pada RLS.
- **Reset password** ke password sementara `@sirek2026`; pengguna wajib mengganti password saat login pertama.
- **Mengubah status akun**: Aktif / Nonaktif (tidak bisa login) / Ditangguhkan (login boleh, aktivitas terkunci).
- **Riwayat Aktivitas** per akun, pencarian, filter role/status/tanggal registrasi, dan penghapusan akun (khusus superadmin).

Proteksi bawaan: **superadmin terakhir tidak dapat diturunkan perannya atau dinonaktifkan**;
akun tidak dapat mengubah peran/statusnya sendiri; seluruh perubahan tercatat di audit log.

## Alur Kerja Sistem

1. **Pelamar** daftar → isi biodata (autosave) → unggah dokumen (Drive) → pilih formasi → ajukan lamaran (nomor peserta otomatis `KKK-YYMM-XXXXX`).
2. **Tim Rekrutmen** memverifikasi dokumen (preview + catatan perbaikan) → memutuskan kelulusan administrasi → membuat jadwal (umum & massal) → mengelola bank soal CBT.
3. Pelamar yang lulus administrasi mengikuti **CBT bertimer** (soal diacak, autosave jawaban, anti pengerjaan ganda, nilai dihitung server).
4. **Penguji/Pewawancara** hanya melihat peserta yang ditugaskan (NIK disamarkan) dan mengirim nilai via RPC terproteksi.
5. Tim memutuskan setiap tahap (kelulusan bertahap, tidak lolos = berhenti), menetapkan **hasil akhir** + publikasi + notifikasi otomatis.
6. Semua keputusan tercatat di **Log Aktivitas** (audit trail), data diekspor Excel/CSV.

## Unit-Based Access Control (v3)

Unit penugasan ditetapkan **Superadmin** melalui menu **Manajemen Pengguna** (kolom
**Unit Penugasan**). Nama unit diambil dari **master unit** = kolom *Unit Penempatan*
pada tabel formasi — tidak ada daftar unit duplikat/hardcode.

- Setiap akun tim/penguji/pewawancara mendapat **1–4 unit**; akun pelamar tidak
  menggunakan unit internal; Superadmin tidak dibatasi unit.
- Perubahan unit/role **langsung berlaku**: RLS membatasi data lamaran/dokumen/nilai,
  dan Apps Script membatasi preview dokumen ke unit yang sama.
- Setiap perubahan penugasan tercatat di **audit log** (activity_logs).
- Akun nonaktif/ditangguhkan kehilangan akses database dan dokumen secara otomatis.

### Matriks Hak Akses

| Kemampuan | Superadmin | Tim Rekrutmen | Penguji | Pewawancara |
| --- | --- | --- | --- | --- |
| Lihat pelamar & dokumen unitnya | semua unit | unit penugasan | unit penugasan | unit penugasan |
| Verifikasi administrasi & keputusan tahap 2 | ya | ya (unitnya) | tidak | tidak |
| Keputusan tahap 3–6 | ya | tidak | tidak | tidak |
| Penilaian skill | ya (jalankan tugas penguji) | tidak | ya (unitnya) | tidak |
| Penilaian wawancara | ya (jalankan tugas pewawancara) | tidak | tidak | ya (unitnya) |
| Bank soal CBT & publikasi nilai CBT | ya | tidak | tidak | tidak |
| Penetapan hasil akhir | ya | tidak | tidak | tidak |
| Manajemen pengguna, role, unit, reset password | ya | tidak | tidak | tidak |
| Formasi, pengumuman, jadwal, rekap, export | ya | ya (data pelamar unitnya) | tidak | tidak |
| Log aktivitas | seluruh log | log terkait dirinya & akun pelamar | — | — |

## Preview Dokumen (v3)

- Akun pelamar: preview dokumen miliknya tetap seperti sebelumnya (GET download) —
  **tidak ada perubahan** pada modul pelamar.
- Akun pengelola (superadmin/tim/penguji/pewawancara): tombol **Preview** membuka dialog
  profesional dengan indikator loading, pesan kesalahan, tombol **Muat Ulang (retry)**,
  **Buka Tab Baru**, dan **Unduh**. Mendukung PDF, JPG/JPEG, PNG (format lain ditawarkan
  unduh). Responsif untuk desktop, tablet, dan smartphone.
- Isi dokumen diambil lewat aksi **`preview_doc`** (POST) pada Apps Script: token Supabase
  dikirim di body, peran & unit pengguna divalidasi **server-side** (tabel `user_units`),
  file dikirim sebagai base64 lalu menjadi Blob URL sementara di peramban — file Drive
  **tidak dijadikan publik** dan kredensial tidak pernah menyentuh frontend.
- Bila preview gagal: pastikan migration v3 sudah dijalankan, deployment Apps Script
  versi **baru** (kode v3), dan *Who has access* = **Anyone**.

## Keamanan

- Supabase Auth + RBAC (5 peran: pelamar, tim, penguji, pewawancara, superadmin) + **RLS pada seluruh 32 tabel** (default deny).
- **Registrasi tanpa verifikasi email**: akun langsung aktif; profil dibuat trigger; peran otomatis `applicant` dan tidak dapat diubah sendiri.
- **Reset password oleh admin** dieksekusi server-side melalui jembatan Admin API di Apps Script (service role key tidak pernah menyentuh frontend); password disimpan sebagai hash Supabase Auth, tidak pernah teks biasa; pengguna **wajib ganti password** setelah login pertama pasca-reset.
- **Status akun**: nonaktif = ban di Supabase Auth (login ditolak, sesi dicabut); ditangguhkan = seluruh aktivitas terkunci di layer RLS (`app_role()` mengembalikan null); frontend memvalidasi ulang sesi setiap 60 detik.
- **Proteksi eskalasi**: peran/status tidak dapat diubah sendiri; superadmin terakhir terlindungi dari penurunan peran/penonaktifan; tidak ada akun yang dapat meningkatkan hak aksesnya sendiri.
- **Audit log terperinci**: pelaku, objek tindakan, data sebelum/sesudah, waktu, keterangan; tidak dapat diubah/dihapus melalui API; akses penuh hanya superadmin.
- Kunci jawaban CBT **tidak pernah** dikirim ke browser; nilai dihitung fungsi `security definer` di server.
- Dokumen Drive divalidasi token + kepemilikan di Apps Script (server-side).
- NIK penuh hanya untuk tim verifikasi; penguji/pewawancara menerima versi tersamarkan.
- Validasi MIME/ukuran file dua lapis (frontend + Apps Script).

## Backup & Pemulihan

- Database: backup otomatis harian Supabase (Project Settings → Database → Backups).
- Arsip mandiri: menu **Export Data** (rekap, akun, formasi, jadwal, metadata dokumen → CSV).
- Dokumen: folder Google Drive milik akun Apps Script (arsipkan via Google Takeout bila perlu).
- Skema: simpan salinan `supabase/migration.sql` dan `supabase/migration_auth_upgrade.sql`.

## Pengujian Autentikasi (Checklist Wajib)

Lakukan pengujian nyata (bukan hanya tampilan) setelah menjalankan migration + redeploy Apps Script:

| # | Skenario | Hasil diharapkan |
| --- | --- | --- |
| 1 | Registrasi pelamar (email + password saja) | Akun langsung aktif, tanpa verifikasi email |
| 2 | Login langsung setelah registrasi | Masuk, diarahkan otomatis ke dashboard |
| 3 | Superadmin reset password akun mana pun | Password menjadi `@sirek2026`, tercatat di audit log |
| 4 | Login dengan password default hasil reset | Masuk, dihadang layar **Wajib Ganti Password** |
| 5 | Ganti password setelah login pertama | Password baru tersimpan; penanda wajib-ganti hilang |
| 6 | Ubah role setiap jenis akun | Menu & hak akses berubah; tercatat di audit log |
| 7 | Aktifkan / nonaktifkan / tangguhkan akun | Status berubah langsung; audit log terisi |
| 8 | Login akun nonaktif | Login ditolak ("Akun dinonaktifkan") |
| 9 | Akses superadmin ke seluruh menu | Seluruh modul tim, pelamar, penguji, pewawancara terbuka |
| 10 | Pembatasan akses setiap role | Pelamar/penguji/pewawancara hanya menu & data miliknya |
| 11 | RLS data pengguna | Akun biasa hanya melihat profil sendiri; menulis role/status sendiri ditolak |
| 12 | Audit log | Entri berisi pelaku, objek, before/after, waktu; tidak dapat diubah/dihapus |

Tes otomatis tingkat Auth/RLS tersedia di `scripts/test_auth.mjs` (Node 18+):
`node scripts/test_auth.mjs` — mendaftarkan akun uji, login, cek RLS, ganti password,
penolakan eskalasi peran. Akun uji berlabel `sirek-qa-…@example.com` dan dapat dihapus
dari menu **Manajemen Pengguna**.

## Masalah Umum

| Gejala | Solusi |
| --- | --- |
| "Konfigurasi diperlukan" / mode pratinjau | Isi `js/config.js` lalu muat ulang |
| Login gagal "permission denied for table profiles" (42501) | Jalankan `supabase/repair_grant.sql` di SQL Editor Supabase; tidak perlu deploy ulang frontend |
| Upload dokumen: "Apps Script belum dikonfigurasi (Script Properties)" | Isi 7 Script Properties di proyek Apps Script yang URL /exec-nya sama dengan `APPS_SCRIPT_URL`; verifikasi dengan `testSetup` |
| Preview dokumen gagal / 403 / jawaban bukan JSON | Pastikan *Who has access* deployment = **Anyone**, kode `Code.gs` v3 sudah **New version**, dan migration v3 (tabel `user_units`) sudah dijalankan |
| Tombol Unit: "unit tidak ada di master" | Nama unit diambil dari kolom *Unit Penempatan* formasi; lengkapi dulu di menu Kelola Formasi |
| "ctx is not defined" saat menyimpan formasi/jadwal/pengumuman/bank soal | Gunakan file `js/pages/team/` dari paket ini (sudah diperbaiki); hard refresh Ctrl+F5 |
| Upload gagal "Tipe file tidak diizinkan" | Cek `ALLOWED_MIME` (tulis SATU baris) & `MAX_FILE_MB` di Script Properties Apps Script |
| Tes CBT "Bank soal kosong" | Tambah soal di menu Bank Soal CBT (min. sesuai jumlah yang diacak) |
| Tombol Mulai Tes tidak aktif | Buat jadwal tahap CBT yang aktif + pilih bank soal |
| Email reset tidak terkirim | Cek SMTP bawaan Supabase (Authentication → Email Templates) & rate limit |
