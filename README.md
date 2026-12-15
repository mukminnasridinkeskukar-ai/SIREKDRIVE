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
3. Authentication → Providers → pastikan **Email** aktif (on by default).
4. Authentication → URL Configuration:
   - **Site URL**: `https://<username>.github.io/<repo>/`
   - **Redirect URLs**: tambahkan URL di atas dan `https://<domain-khusus>` bila pakai custom domain.
5. Ambil kredensial di **Settings → API**: `Project URL` (SUPABASE_URL) dan `anon public` key (SUPABASE_ANON_KEY).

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
   | ALLOWED_MIME | `application/pdf,image/jpeg,image/png,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` |
   | MAX_FILE_MB | `5` |

4. **Deploy → New deployment → Web app** → Execute as: **Me**; Who has access: **Anyone** → Deploy → salin **URL `/exec`**.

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
4. Tambahkan domain ke **Redirect URLs** Supabase (langkah 1.4).

### 6. Akun Awal Tim Rekrutmen

Registrasi pertama membuat akun dengan peran **pelamar**. Angkat akun admin pertama lewat SQL Editor:

```sql
update public.profiles set role = 'team' where email = 'email-admin@dinkes.kukar.go.id';
```

Login ulang → peran **Tim Rekrutmen** aktif. Setelah itu akun penguji/pewawancara dapat diangkat dari menu **Akun Pelamar → Ubah Peran**.

## Alur Kerja Sistem

1. **Pelamar** daftar → isi biodata (autosave) → unggah dokumen (Drive) → pilih formasi → ajukan lamaran (nomor peserta otomatis `KKK-YYMM-XXXXX`).
2. **Tim Rekrutmen** memverifikasi dokumen (preview + catatan perbaikan) → memutuskan kelulusan administrasi → membuat jadwal (umum & massal) → mengelola bank soal CBT.
3. Pelamar yang lulus administrasi mengikuti **CBT bertimer** (soal diacak, autosave jawaban, anti pengerjaan ganda, nilai dihitung server).
4. **Penguji/Pewawancara** hanya melihat peserta yang ditugaskan (NIK disamarkan) dan mengirim nilai via RPC terproteksi.
5. Tim memutuskan setiap tahap (kelulusan bertahap, tidak lolos = berhenti), menetapkan **hasil akhir** + publikasi + notifikasi otomatis.
6. Semua keputusan tercatat di **Log Aktivitas** (audit trail), data diekspor Excel/CSV.

## Keamanan

- Supabase Auth + RBAC (4 peran) + **RLS pada seluruh 32 tabel** (default deny).
- Kunci jawaban CBT **tidak pernah** dikirim ke browser; nilai dihitung fungsi `security definer` di server.
- Peran tidak dapat diubah sendiri (trigger proteksi eskalasi).
- Dokumen Drive divalidasi token + kepemilikan di Apps Script (server-side); service key tidak pernah menyentuh frontend.
- NIK penuh hanya untuk tim verifikasi; penguji/pewawancara menerima versi tersamarkan.
- Validasi MIME/ukuran file dua lapis (frontend + Apps Script).
- Audit log seluruh aksi sensitif (login, keputusan tahapan, perubahan data).

## Backup & Pemulihan

- Database: backup otomatis harian Supabase (Project Settings → Database → Backups).
- Arsip mandiri: menu **Export Data** (rekap, akun, formasi, jadwal, metadata dokumen → CSV).
- Dokumen: folder Google Drive milik akun Apps Script (arsipkan via Google Takeout bila perlu).
- Skema: simpan salinan `supabase/migration.sql`.

## Masalah Umum

| Gejala | Solusi |
| --- | --- |
| "Konfigurasi diperlukan" / mode pratinjau | Isi `js/config.js` lalu muat ulang |
| Upload gagal "Tipe file tidak diizinkan" | Cek `ALLOWED_MIME` & `MAX_FILE_MB` di Script Properties Apps Script |
| Tes CBT "Bank soal kosong" | Tambah soal di menu Bank Soal CBT (min. sesuai jumlah yang diacak) |
| Tombol Mulai Tes tidak aktif | Buat jadwal tahap CBT yang aktif + pilih bank soal |
| Email reset tidak terkirim | Cek SMTP bawaan Supabase (Authentication → Email Templates) & rate limit |
