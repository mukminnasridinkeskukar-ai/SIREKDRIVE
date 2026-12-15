/**
 * ============================================================================
 * SIREK - Google Apps Script: Proxy Drive + Jembatan Supabase Admin API  (v3)
 * ============================================================================
 * Peran:
 *   1) Perantara upload / preview / download dokumen ke Google Drive.
 *      PREVIEW BERBASIS OTORISASI UNIT: penguji/pewawancara/tim hanya dapat
 *      membuka dokumen pelamar pada unit penugasannya (validasi server-side
 *      melalui tabel user_units + applications + formations di Supabase).
 *   2) Jembatan server-side untuk operasi autentikasi administratif
 *      (reset password, buat akun, ubah email, status akun, hapus akun).
 *      Semua request divalidasi token Supabase + peran pengguna di sisi server.
 *      SERVICE ROLE KEY hanya hidup di sini (Script Properties) - tidak pernah
 *      dikirim ke frontend.
 *
 * PENTING DEPLOY (agar 403 tidak terjadi):
 *   Deploy > New deployment / Manage deployments > Web app >
 *   "Who has access" WAJIB "Anyone" (bukan "Only myself").
 *   Setiap kali kode diubah: Manage deployments > Edit > Version: New version.
 *
 * Script Properties (Project Settings > Script Properties):
 *      SUPABASE_URL          = https://xxxx.supabase.co
 *      SUPABASE_ANON_KEY     = (anon public key)
 *      SUPABASE_SERVICE_KEY  = (service role key - RAHASIA, hanya di sini!)
 *      DRIVE_ROOT_FOLDER_ID  = ID folder Google Drive penyimpanan dokumen
 *      ALLOWED_MIME          = application/pdf,image/jpeg,image/png,
 *                              application/msword,
 *                              application/vnd.openxmlformats-officedocument.wordprocessingml.document,
 *                              application/vnd.ms-excel,
 *                              application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
 *      MAX_FILE_MB           = 5
 *      MAX_PREVIEW_MB        = 15   (opsional; batas ukuran file preview)
 *      DEFAULT_RESET_PASSWORD = @sirek2026   (opsional; password sementara hasil reset)
 *
 * CARA DEPLOY / PEMBARUAN:
 * 1. Buka https://script.google.com > proyek SIREK > ganti seluruh kode dengan
 *    file ini.
 * 2. Pastikan seluruh Script Properties di atas terisi (jalankan testSetup).
 * 3. Deploy > Manage deployments > Edit (ikon pensil) > Version: New version >
 *    Deploy -> URL /exec TETAP SAMA.
 * 4. Salin URL /exec ke js/config.js (APPS_SCRIPT_URL) bila URL berubah.
 */

var PROPS = PropertiesService.getScriptProperties();
var ADMIN_BAN = '876000h';     // ban ~100 tahun untuk akun nonaktif
var ADMIN_UNBAN = 'none';      // hapus ban

function json_(obj, code) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function err_(msg, code) {
  return json_({ ok: false, error: String(msg) });
}

/* ======================= KREDENSIAL & HTTP HELPER ========================== */

function cfg_() {
  var SUPA = PROPS.getProperty('SUPABASE_URL');
  var ANON = PROPS.getProperty('SUPABASE_ANON_KEY');
  var SERVICE = PROPS.getProperty('SUPABASE_SERVICE_KEY');
  if (!SUPA || !SERVICE) throw new Error('Apps Script belum dikonfigurasi (Script Properties).');
  return { SUPA: SUPA, ANON: ANON, SERVICE: SERVICE };
}

/** Panggilan REST ke Supabase memakai service key (server-side saja). */
function rest_(method, path, payload) {
  var c = cfg_();
  var opts = {
    method: method,
    headers: {
      apikey: c.SERVICE,
      Authorization: 'Bearer ' + c.SERVICE,
      'Content-Type': 'application/json'
    },
    muteHttpExceptions: true
  };
  if (payload !== undefined && payload !== null) opts.payload = JSON.stringify(payload);
  var resp = UrlFetchApp.fetch(c.SUPA + path, opts);
  var text = resp.getContentText();
  var body = null;
  try { body = text ? JSON.parse(text) : null; } catch (x) { body = text; }
  return { code: resp.getResponseCode(), body: body, text: text };
}

/** Panggilan ke Supabase Auth Admin API. */
function adminApi_(method, path, payload) {
  var c = cfg_();
  var opts = {
    method: method,
    headers: {
      apikey: c.ANON || c.SERVICE,
      Authorization: 'Bearer ' + c.SERVICE,
      'Content-Type': 'application/json'
    },
    muteHttpExceptions: true
  };
  if (payload !== undefined && payload !== null) opts.payload = JSON.stringify(payload);
  var resp = UrlFetchApp.fetch(c.SUPA + '/auth/v1' + path, opts);
  var text = resp.getContentText();
  var body = null;
  try { body = text ? JSON.parse(text) : null; } catch (x) { body = text; }
  return { code: resp.getResponseCode(), body: body, text: text };
}

function apiError_(r, fallback) {
  var m = fallback || 'Panggilan ke server gagal.';
  if (r.body) {
    if (r.body.msg) m = r.body.msg;
    else if (r.body.message) m = r.body.message;
    else if (r.body.error_description) m = r.body.error_description;
    else if (r.body.error && r.body.error.message) m = r.body.error.message;
    else if (r.body.message) m = r.body.message;
    else if (typeof r.body === 'string') m = r.body;
  }
  return m;
}

/* =========================== VERIFIKASI TOKEN ============================== */

/** Validasi access token Supabase + ambil profil & peran pengguna. */
function verifyToken_(token) {
  if (!token) return { error: 'Token tidak ada. Login ulang.' };
  var c = cfg_();

  // 1) verifikasi token ke Supabase Auth (server-side)
  var resp = UrlFetchApp.fetch(c.SUPA + '/auth/v1/user', {
    headers: { Authorization: 'Bearer ' + token, apikey: c.ANON || c.SERVICE },
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) return { error: 'Sesi tidak valid / kedaluwarsa. Login ulang.' };
  var user = JSON.parse(resp.getContentText());

  // 2) ambil profil & peran dari tabel profiles (pakai service key, server-side)
  var r2 = rest_('GET', '/rest/v1/profiles?id=eq.' + user.id + '&select=id,email,role,is_active,account_status');
  if (r2.code !== 200) return { error: 'Gagal memverifikasi profil pengguna.' };
  var profiles = r2.body || [];
  if (!profiles.length) return { error: 'Profil pengguna tidak ditemukan.' };
  var profile = profiles[0];
  if (profile.account_status && profile.account_status !== 'active') {
    return { error: 'Akun Anda ' + (profile.account_status === 'suspended' ? 'ditangguhkan' : 'dinonaktifkan') + ' panitia.' };
  }
  if (!profile.is_active) return { error: 'Akun dinonaktifkan panitia.' };
  return { userId: user.id, email: profile.email, role: profile.role };
}

/** Wajib tim rekrutmen / superadmin. */
function requireAdmin_(auth) {
  if (auth.role !== 'team' && auth.role !== 'superadmin') {
    throw new Error('Hanya Tim Rekrutmen / Superadmin yang berwenang melakukan aksi ini.');
  }
}

/** Wajib superadmin. */
function requireSuperadmin_(auth) {
  if (auth.role !== 'superadmin') {
    throw new Error('Hanya Superadmin yang berwenang melakukan aksi ini.');
  }
}

/* ============================== AUDIT LOG ================================== */

/** Tulis audit log (activity_logs) sebagai server - before/after + keterangan. */
function audit_(actor, action, targetUserId, entity, entityId, detail) {
  try {
    rest_('POST', '/rest/v1/activity_logs', {
      user_id: actor ? actor.userId : null,
      user_email: actor ? actor.email : null,
      role: actor ? actor.role : null,
      action: action,
      entity: entity || null,
      entity_id: entityId || null,
      target_user_id: targetUserId || null,
      detail: detail || null
    });
  } catch (x) { /* audit tidak boleh menggagalkan aksi utama */ }
}

function profileRow_(userId) {
  var r = rest_('GET', '/rest/v1/profiles?id=eq.' + userId + '&select=id,email,full_name,role,is_active,account_status');
  if (r.code !== 200 || !(r.body || []).length) return null;
  return r.body[0];
}

/** Proteksi superadmin terakhir (server-side). */
function guardLastSuperadmin_(target, newRole, newStatus) {
  if (!target) return;
  var demoted = target.role === 'superadmin' &&
    ((newRole !== undefined && newRole !== 'superadmin') ||
     (newStatus !== undefined && newStatus !== 'active'));
  if (!demoted) return;
  var r = rest_('GET', '/rest/v1/profiles?role=eq.superadmin&account_status=eq.active&select=id');
  var n = (r.body || []).filter(function (p) { return p.id !== target.id; }).length;
  if (n < 1) throw new Error('Proteksi: hanya tersisa satu Superadmin aktif. Angkat Superadmin lain terlebih dahulu.');
}

/* ==================== OTORISASI DOKUMEN BERBASIS UNIT ====================== */

/** Unit penugasan satu pengguna dari tabel user_units (server-side). */
function userUnits_(userId) {
  var r = rest_('GET', '/rest/v1/user_units?user_id=eq.' + userId + '&select=unit_name');
  if (r.code !== 200) return [];
  return (r.body || []).map(function (u) { return u.unit_name; });
}

/**
 * Apakah staff (userId) berhak mengakses dokumen milik applicantId?
 * Aturan: applicant memiliki >= 1 lamaran pada formasi dengan unit_placement
 * yang termasuk unit penugasan staff (tabel applications -> formations).
 */
function staffCanViewApplicant_(userId, applicantId, units) {
  if (!units || !units.length) return false;
  var r = rest_('GET', '/rest/v1/applications?applicant_id=eq.' + applicantId +
    '&select=formation_id,formations(unit_placement)');
  if (r.code !== 200) return false;
  var apps = r.body || [];
  for (var i = 0; i < apps.length; i++) {
    var up = apps[i].formations && apps[i].formations.unit_placement;
    if (up && units.indexOf(up) !== -1) return true;
  }
  return false;
}

/**
 * Otorisasi akses dokumen (dipakai preview & download).
 * - pemilik dokumen (pelamar)          : diizinkan
 * - superadmin                          : diizinkan (semua unit)
 * - team/examiner/interviewer           : hanya bila ada lamaran pelamar pada
 *                                         unit penugasannya (user_units)
 */
function canAccessDocument_(auth, docRow) {
  if (!docRow) return { allowed: false, error: 'Dokumen tidak ditemukan di metadata (kemungkinan sudah diganti/dihapus).' };
  if (docRow.applicant_id === auth.userId) return { allowed: true };
  if (auth.role === 'superadmin') return { allowed: true };
  if (auth.role === 'team' || auth.role === 'examiner' || auth.role === 'interviewer') {
    var units = userUnits_(auth.userId);
    if (staffCanViewApplicant_(auth.userId, docRow.applicant_id, units)) return { allowed: true };
    return { allowed: false, error: 'Dokumen ini milik pelamar di luar unit penugasan Anda.' };
  }
  return { allowed: false, error: 'Anda tidak berwenang mengakses dokumen ini.' };
}

/** Ambil baris metadata dokumen berdasarkan drive_file_id. */
function docRow_(fileId) {
  var r = rest_('GET', '/rest/v1/applicant_documents?drive_file_id=eq.' + encodeURIComponent(fileId) +
    '&select=id,applicant_id,file_name,mime_type');
  var rows = r.body || [];
  return rows.length ? rows[0] : null;
}

/* ============================== DRIVE (lama) =============================== */

/** Ambil folder pelamar (buat bila belum ada). */
function applicantFolder_(userId) {
  var rootId = PROPS.getProperty('DRIVE_ROOT_FOLDER_ID');
  var root = DriveApp.getFolderById(rootId);
  var it = root.getFoldersByName(userId);
  var folder = it.hasNext() ? it.next() : root.createFolder(userId);
  return folder;
}

/** Whitelist MIME + ukuran file. */
function validateFileProps_(mimeType, sizeBytes) {
  var allowed = (PROPS.getProperty('ALLOWED_MIME') || 'application/pdf,image/jpeg,image/png').split(',');
  if (allowed.indexOf(mimeType) === -1) return 'Tipe file tidak diizinkan: ' + mimeType;
  var maxMB = Number(PROPS.getProperty('MAX_FILE_MB') || 5);
  if (sizeBytes > maxMB * 1024 * 1024) return 'Ukuran file melebihi ' + maxMB + ' MB';
  return null;
}

/* ============================== POST ROUTER ================================ */

/** POST: upload / delete / preview dokumen + aksi admin autentikasi. */
function doPost(e) {
  try {
    var action = e.parameter.action;
    var auth = verifyToken_(e.parameter.token);
    if (auth.error) return err_(auth.error);

    /* ---------- aksi admin autentikasi (server-side, teraudit) ---------- */
    if (action === 'admin_reset_password')   return adminResetPassword_(e, auth);
    if (action === 'admin_create_account')   return adminCreateAccount_(e, auth);
    if (action === 'admin_update_email')     return adminUpdateEmail_(e, auth);
    if (action === 'admin_set_status')       return adminSetStatus_(e, auth);
    if (action === 'admin_delete_user')      return adminDeleteUser_(e, auth);
    if (action === 'admin_confirm_email')    return adminConfirmEmail_(e, auth);

    /* ---------- aksi dokumen Google Drive ------------------------------- */
    if (action === 'upload') {
      var mimeType = e.parameter.mime_type;
      var fileName = e.parameter.file_name || 'dokumen';
      var docType = e.parameter.doc_type || 'other';
      var sizeB64 = e.parameter.size ? Number(e.parameter.size) : 0;

      var vErr = validateFileProps_(mimeType, sizeB64);
      if (vErr) return err_(vErr);

      var data = e.parameter.data; // base64
      if (!data) return err_('Data file kosong.');
      var bytes = Utilities.base64Decode(data);
      if (bytes.length > 0 && sizeB64 && Math.abs(bytes.length - sizeB64) > sizeB64 * 0.05) {
        return err_('Ukuran file tidak konsisten.');
      }

      var blob = Utilities.newBlob(bytes, mimeType, fileName);
      var folder = applicantFolder_(auth.userId);
      var safeName = docType + '_' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd_HHmmss') + '_' + fileName;
      var file = folder.createFile(blob.setName(safeName));

      return json_({
        ok: true,
        fileId: file.getId(),
        fileName: safeName,
        originalName: fileName,
        mimeType: mimeType,
        size: bytes.length
      });
    }

    if (action === 'delete') {
      // hanya pemilik dokumen (pelamar) atau team/superadmin yang boleh menghapus
      var fileId = e.parameter.file_id;
      var r = rest_('GET', '/rest/v1/applicant_documents?drive_file_id=eq.' + encodeURIComponent(fileId) + '&select=applicant_id');
      var rows = r.body || [];
      var row = rows.length ? rows[0] : null;
      var allowed = auth.role === 'team' || auth.role === 'superadmin' || (row && row.applicant_id === auth.userId);
      if (!allowed) return err_('Tidak berwenang menghapus dokumen ini.');
      try { DriveApp.getFileById(fileId).setTrashed(true); } catch (x) { /* sudah terhapus */ }
      return json_({ ok: true });
    }

    /* ---------- PREVIEW dokumen (aman, berbasis otorisasi unit) ---------- */
    if (action === 'preview_doc') {
      var fid = e.parameter.file_id;
      if (!fid) return err_('file_id wajib ada.');
      var drow = docRow_(fid);
      var chk = canAccessDocument_(auth, drow);
      if (!chk.allowed) {
        audit_(auth, 'preview_denied', null, 'applicant_documents', null, { file_id: fid, reason: chk.error });
        return err_(chk.error);
      }
      var maxMB = Number(PROPS.getProperty('MAX_PREVIEW_MB') || 15);
      var gfile;
      try { gfile = DriveApp.getFileById(fid); }
      catch (x) {
        return err_('Dokumen tidak dapat diakses di Google Drive (ID salah / akun layanan tidak berwenang).');
      }
      var gblob = gfile.getBlob();
      if (gblob.getBytes().length > maxMB * 1024 * 1024) {
        return err_('Ukuran dokumen melebihi batas preview (' + maxMB + ' MB). Gunakan tombol Unduh.');
      }
      audit_(auth, 'preview_document', drow ? drow.applicant_id : null, 'applicant_documents',
        drow ? drow.id : null, { file_id: fid, mime: gblob.getContentType() });
      return json_({
        ok: true,
        mime: gblob.getContentType() || (drow && drow.mime_type) || 'application/octet-stream',
        name: (drow && drow.file_name) || gfile.getName() || 'dokumen',
        size: gblob.getBytes().length,
        data: Utilities.base64Encode(gblob.getBytes())
      });
    }

    return err_('Action tidak dikenal.');
  } catch (ex) {
    return err_(ex.message || ('Terjadi kesalahan server dokumen: ' + ex));
  }
}

/* ========================== AKSI ADMIN: KODE =============================== */

/** Reset password akun ke password sementara default (wajib diganti user). */
function adminResetPassword_(e, auth) {
  requireSuperadmin_(auth);
  var userId = e.parameter.user_id;
  if (!userId) throw new Error('user_id wajib ada.');
  var target = profileRow_(userId);
  if (!target) throw new Error('Pengguna tidak ditemukan.');

  var defaultPass = PROPS.getProperty('DEFAULT_RESET_PASSWORD') || '@sirek2026';

  // gabungkan metadata lama + penanda wajib ganti password
  var u = adminApi_('GET', '/admin/users/' + userId);
  if (u.code !== 200) throw new Error(apiError_(u, 'Gagal membaca akun.'));
  var meta = (u.body && u.body.user_metadata) ? u.body.user_metadata : {};
  meta.must_change_password = true;

  var r = adminApi_('PUT', '/admin/users/' + userId, {
    password: defaultPass,
    email_confirm: true,
    // akun nonaktif tetap dilarang login (tidak ikut teraktifkan oleh reset)
    ban_duration: target.account_status === 'inactive' ? ADMIN_BAN : ADMIN_UNBAN,
    user_metadata: meta
  });
  if (r.code !== 200) throw new Error(apiError_(r, 'Gagal mereset password.'));

  audit_(auth, 'admin_reset_password', userId, 'profiles', userId, {
    before: { account_status: target.account_status, role: target.role },
    after: { password_reset: true, must_change_password: true },
    note: 'Password akun ' + target.email + ' direset ke password sementara default oleh ' + auth.email
  });
  return json_({ ok: true, default_password: defaultPass, email: target.email });
}

/** Buat akun baru langsung aktif (tanpa verifikasi email) - khusus Superadmin. */
function adminCreateAccount_(e, auth) {
  requireSuperadmin_(auth);
  var email = String(e.parameter.email || '').trim().toLowerCase();
  var password = e.parameter.password;
  var fullName = String(e.parameter.full_name || '').trim();
  var role = String(e.parameter.role || 'applicant');

  if (!email) throw new Error('Email wajib diisi.');
  if (!password || password.length < 8) throw new Error('Password minimal 8 karakter.');
  var validRoles = ['applicant', 'team', 'examiner', 'interviewer', 'superadmin'];
  if (validRoles.indexOf(role) === -1) throw new Error('Peran tidak valid.');

  var r = adminApi_('POST', '/admin/users', {
    email: email,
    password: password,
    email_confirm: true,
    user_metadata: { full_name: fullName || email.split('@')[0] }
  });
  if (r.code !== 200 && r.code !== 201) throw new Error(apiError_(r, 'Gagal membuat akun.'));
  var userId = r.body && r.body.id;

  // trigger DB membuat profiles; pastikan barisnya, lalu tetapkan peran & nama
  var t0 = new Date().getTime();
  var prof = null;
  while (new Date().getTime() - t0 < 5000) {
    prof = profileRow_(userId);
    if (prof) break;
    Utilities.sleep(400);
  }
  if (!prof) throw new Error('Akun dibuat, namun profil belum sinkron. Muat ulang daftar.');

  if (role !== 'applicant') {
    var pr = rest_('PATCH', '/rest/v1/profiles?id=eq.' + userId, { role: role });
    if (pr.code !== 200) throw new Error(apiError_(pr, 'Akun dibuat, gagal menetapkan peran.'));
    rest_('POST', '/rest/v1/user_roles', { user_id: userId, role: role, is_active: true, assigned_by: auth.userId });
  }
  if (fullName) {
    rest_('PATCH', '/rest/v1/profiles?id=eq.' + userId, { full_name: fullName });
  }

  audit_(auth, 'admin_create_account', userId, 'profiles', userId, {
    after: { email: email, role: role, full_name: fullName },
    note: 'Akun baru ' + email + ' dibuat oleh ' + auth.email + ' dengan peran ' + role
  });
  return json_({ ok: true, user_id: userId });
}

/** Ubah email/username akun (khusus Superadmin; validasi unik oleh Supabase Auth). */
function adminUpdateEmail_(e, auth) {
  requireSuperadmin_(auth);
  var userId = e.parameter.user_id;
  var newEmail = String(e.parameter.email || '').trim().toLowerCase();
  if (!userId || !newEmail) throw new Error('user_id dan email wajib ada.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) throw new Error('Format email tidak valid.');
  var target = profileRow_(userId);
  if (!target) throw new Error('Pengguna tidak ditemukan.');

  var r = adminApi_('PUT', '/admin/users/' + userId, { email: newEmail, email_confirm: true });
  if (r.code !== 200) throw new Error(apiError_(r, 'Gagal mengubah email.'));
  var pr = rest_('PATCH', '/rest/v1/profiles?id=eq.' + userId, { email: newEmail });
  if (pr.code !== 200) throw new Error(apiError_(r, 'Email Auth berubah, gagal memperbarui profil.'));

  audit_(auth, 'admin_change_email', userId, 'profiles', userId, {
    before: { email: target.email },
    after: { email: newEmail },
    note: 'Email akun diubah dari ' + target.email + ' menjadi ' + newEmail + ' oleh ' + auth.email
  });
  return json_({ ok: true });
}

/** Status akun: tim hanya untuk akun pelamar; non-pelamar wajib Superadmin. */
function adminSetStatus_(e, auth) {
  requireAdmin_(auth);
  var userId = e.parameter.user_id;
  var status = e.parameter.status;
  if (!userId) throw new Error('user_id wajib ada.');
  if (['active', 'inactive', 'suspended'].indexOf(status) === -1) {
    throw new Error('Status tidak valid (active/inactive/suspended).');
  }
  var target = profileRow_(userId);
  if (!target) throw new Error('Pengguna tidak ditemukan.');
  if (auth.role !== 'superadmin' && target.role !== 'applicant') {
    throw new Error('Hanya Superadmin yang dapat mengubah status akun non-pelamar.');
  }
  guardLastSuperadmin_(target, target.role, status);

  // inactive -> ban di Supabase Auth (login ditolak langsung);
  // active -> unban; suspended -> tidak diblokir auth, aktivitas diblokir RLS.
  if (status === 'inactive') {
    var b = adminApi_('PUT', '/admin/users/' + userId, { ban_duration: ADMIN_BAN });
    if (b.code !== 200) throw new Error(apiError_(b, 'Gagal menonaktifkan akun di Auth.'));
  } else if (status === 'active') {
    var ub = adminApi_('PUT', '/admin/users/' + userId, { ban_duration: ADMIN_UNBAN });
    if (ub.code !== 200) throw new Error(apiError_(ub, 'Gagal mengaktifkan akun di Auth.'));
  }

  audit_(auth, 'auth_sync_status', userId, 'auth', userId, {
    before: { account_status: target.account_status },
    after: { account_status: status, auth_ban: (status === 'inactive') },
    note: 'Sinkronisasi Supabase Auth (ban/unban) untuk status ' + status + ' akun ' + target.email + ' oleh ' + auth.email
  });
  return json_({ ok: true });
}

/** Hapus akun permanen (khusus superadmin; sesuai kebijakan pengelolaan data). */
function adminDeleteUser_(e, auth) {
  requireSuperadmin_(auth);
  var userId = e.parameter.user_id;
  if (!userId) throw new Error('user_id wajib ada.');
  if (userId === auth.userId) throw new Error('Tidak dapat menghapus akun sendiri.');
  var target = profileRow_(userId);
  if (!target) throw new Error('Pengguna tidak ditemukan.');
  guardLastSuperadmin_(target, 'applicant', undefined);

  // audit sebelum dihapus (FK target_user_id akan null setelah delete)
  audit_(auth, 'admin_delete_account', userId, 'profiles', userId, {
    before: { email: target.email, role: target.role, full_name: target.full_name },
    note: 'Akun ' + target.email + ' dihapus permanen oleh ' + auth.email
  });

  var r = adminApi_('DELETE', '/admin/users/' + userId, { should_soft_delete: false });
  if (r.code !== 200 && r.code !== 204) throw new Error(apiError_(r, 'Gagal menghapus akun.'));
  return json_({ ok: true });
}

/** Konfirmasi email akun BARU milik sendiri (pendaftaran tanpa verifikasi email). */
function adminConfirmEmail_(e, auth) {
  var userId = e.parameter.user_id;
  if (!userId) throw new Error('user_id wajib ada.');
  if (userId !== auth.userId) {
    throw new Error('Aksi ini hanya untuk mengonfirmasi akun pendaftaran sendiri.');
  }
  var r = adminApi_('PUT', '/admin/users/' + userId, { email_confirm: true });
  if (r.code !== 200) throw new Error(apiError_(r, 'Gagal mengonfirmasi akun.'));
  audit_(auth, 'register_confirm_email', userId, 'auth', null, {
    note: 'Email akun baru dikonfirmasi otomatis saat pendaftaran'
  });
  return json_({ ok: true });
}

/* ============================== GET ROUTER ================================= */

/** GET: download / preview file (hanya yang berwenang, otorisasi unit). */
function doGet(e) {
  try {
    var auth = verifyToken_(e.parameter.token);
    if (auth.error) return err_(auth.error);
    if (e.parameter.action !== 'download') return err_('Action tidak dikenal.');

    var fileId = e.parameter.file_id;
    if (!fileId) return err_('file_id wajib ada.');

    // validasi kepemilikan + unit lewat metadata Supabase (server-side)
    var drow = docRow_(fileId);
    var chk = canAccessDocument_(auth, drow);
    if (!chk.allowed) return err_(chk.error);

    var file;
    try { file = DriveApp.getFileById(fileId); }
    catch (x) {
      return err_('Dokumen tidak dapat diakses di Google Drive (ID salah / akun layanan tidak berwenang).');
    }
    var out = ContentService.createBlobOutput(file.getBlob())
      .setMimeType(file.getBlob().getContentType());
    return out;
  } catch (ex) {
    return err_('Gagal mengambil dokumen: ' + ex.message);
  }
}


/* ======================= DIAGNOSTIK KONFIGURASI ============================ */

/**
 * DIAGNOSTIK: jalankan manual dari editor Apps Script (pilih fungsi testSetup
 * lalu klik Run), lihat hasilnya di Execution log (Ctrl+Enter / ikon Log).
 * Tidak dipakai aplikasi web; hanya membantu memastikan Script Properties,
 * service key, dan folder Drive sudah benar. Key hanya ditampilkan terpotong.
 */
function testSetup() {
  var out = [];
  function chk(label, ok, extra) {
    out.push((ok ? '[ OK   ] ' : '[GAGAL ] ') + label + (extra ? ' - ' + extra : ''));
  }
  var p = PropertiesService.getScriptProperties();
  var names = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_KEY',
               'DRIVE_ROOT_FOLDER_ID', 'ALLOWED_MIME', 'MAX_FILE_MB',
               'MAX_PREVIEW_MB', 'DEFAULT_RESET_PASSWORD'];
  var vals = {};
  for (var i = 0; i < names.length; i++) {
    var v = p.getProperty(names[i]);
    vals[names[i]] = v;
    var masked = v ? String(v).substring(0, 12) + '\u2026 (' + String(v).length + ' karakter)' : '(opsional / KOSONG)';
    chk('Property ' + names[i], !!v, masked);
  }
  // peringatan format umum
  for (var j = 0; j < names.length; j++) {
    var v2 = vals[names[j]];
    if (v2 && String(v2) !== String(v2).trim()) {
      out.push('[PERINGATAN] Property ' + names[j] + ' ada spasi di awal/akhir - hapus.');
    }
  }
  var mime = vals.ALLOWED_MIME;
  if (mime && /[\r\n]/.test(mime)) out.push('[PERINGATAN] ALLOWED_MIME mengandung baris baru - tulis SATU baris.');
  if (mime && /,\s/.test(mime)) out.push('[PERINGATAN] ALLOWED_MIME ada spasi setelah koma - hapus spasi.');

  // koneksi Supabase (service key)
  try {
    var r2 = rest_('GET', '/rest/v1/profiles?select=id&limit=1');
    chk('Service key valid (REST /profiles)', r2.code === 200, 'HTTP ' + r2.code + ' ' + String(r2.text).substring(0, 120));
    var r3 = adminApi_('GET', '/admin/users?per_page=1');
    chk('Service key valid (Auth Admin)', r3.code === 200, 'HTTP ' + r3.code + ' ' + String(r3.text).substring(0, 120));
    var r4 = rest_('GET', '/rest/v1/user_units?select=id&limit=1');
    chk('Tabel user_units tersedia (migration v3 dijalankan)', r4.code === 200, 'HTTP ' + r4.code);
  } catch (e) {
    chk('Koneksi Supabase', false, e.message);
  }
  // folder Drive root
  try {
    var f = DriveApp.getFolderById(vals.DRIVE_ROOT_FOLDER_ID);
    chk('Folder Drive root', true, f.getName());
  } catch (e) {
    chk('Folder Drive root', false, 'ID salah / tidak berwenang');
  }
  var report = '===== DIAGNOSTIK SIREK v3 =====\n' + out.join('\n');
  Logger.log(report);
  return report;
}
