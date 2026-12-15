/**
 * ============================================================================
 * SIREK - Proxy Google Drive (Google Apps Script)
 * ============================================================================
 * Peran: perantara upload / preview / download dokumen ke Google Drive.
 * Semua request divalidasi token Supabase + peran pengguna di sisi server.
 * File fisik TIDAK pernah disimpan di Supabase (hanya metadata).
 *
 * CARA DEPLOY:
 * 1. Buka https://script.google.com > New Project > tempel file ini.
 * 2. Set Script Properties (Project Settings > Script Properties):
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
 * 3. Deploy > New deployment > Web app > Execute as: Me > Access: Anyone.
 * 4. Salin URL /exec ke js/config.js (APPS_SCRIPT_URL) pada frontend.
 */

var PROPS = PropertiesService.getScriptProperties();

function json_(obj, code) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function err_(msg, code) {
  return json_({ ok: false, error: String(msg) });
}

/** Validasi access token Supabase + ambil profil peran pengguna. */
function verifyToken_(token) {
  if (!token) return { error: 'Token tidak ada. Login ulang.' };
  var SUPA = PROPS.getProperty('SUPABASE_URL');
  var ANON = PROPS.getProperty('SUPABASE_ANON_KEY');
  var SERVICE = PROPS.getProperty('SUPABASE_SERVICE_KEY');
  if (!SUPA || !SERVICE) return { error: 'Apps Script belum dikonfigurasi (Script Properties).' };

  // 1) verifikasi token ke Supabase Auth (server-side)
  var resp = UrlFetchApp.fetch(SUPA + '/auth/v1/user', {
    headers: { Authorization: 'Bearer ' + token, apikey: ANON || SERVICE },
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) return { error: 'Sesi tidak valid / kedaluwarsa. Login ulang.' };
  var user = JSON.parse(resp.getContentText());

  // 2) ambil profil & peran dari tabel profiles (pakai service key, server-side)
  var resp2 = UrlFetchApp.fetch(
    SUPA + '/rest/v1/profiles?id=eq.' + user.id + '&select=id,email,role,is_active',
    { headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE }, muteHttpExceptions: true }
  );
  if (resp2.getResponseCode() !== 200) return { error: 'Gagal memverifikasi profil pengguna.' };
  var profiles = JSON.parse(resp2.getContentText());
  if (!profiles.length) return { error: 'Profil pengguna tidak ditemukan.' };
  var profile = profiles[0];
  if (!profile.is_active) return { error: 'Akun dinonaktifkan panitia.' };
  return { userId: user.id, email: profile.email, role: profile.role };
}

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

/** POST: upload / hapus file. Field form: action, token, doc_type, file_name, mime_type, data(base64). */
function doPost(e) {
  try {
    var action = e.parameter.action;
    var auth = verifyToken_(e.parameter.token);
    if (auth.error) return err_(auth.error);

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
      // hanya pemilik dokumen (pelamar) atau tim yang boleh menghapus
      var SUPA = PROPS.getProperty('SUPABASE_URL');
      var SERVICE = PROPS.getProperty('SUPABASE_SERVICE_KEY');
      var fileId = e.parameter.file_id;
      var q = encodeURIComponent('drive_file_id=eq.' + fileId + '&select=applicant_id');
      var resp = UrlFetchApp.fetch(SUPA + '/rest/v1/applicant_documents?or=(drive_file_id.eq.' + fileId + ')&select=applicant_id', {
        headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE },
        muteHttpExceptions: true
      });
      var rows = JSON.parse(resp.getContentText());
      var row = rows.length ? rows[0] : null;
      var allowed = auth.role === 'team' || (row && row.applicant_id === auth.userId);
      if (!allowed) return err_('Tidak berwenang menghapus dokumen ini.');
      try { DriveApp.getFileById(fileId).setTrashed(true); } catch (x) { /* sudah terhapus */ }
      return json_({ ok: true });
    }

    return err_('Action tidak dikenal.');
  } catch (ex) {
    return err_('Terjadi kesalahan server dokumen: ' + ex.message);
  }
}

/** GET: download / preview file (hanya yang berwenang). Query: ?action=download&token=..&file_id=.. */
function doGet(e) {
  try {
    var auth = verifyToken_(e.parameter.token);
    if (auth.error) return err_(auth.error);
    if (e.parameter.action !== 'download') return err_('Action tidak dikenal.');

    var fileId = e.parameter.file_id;
    if (!fileId) return err_('file_id wajib ada.');

    // validasi kepemilikan dokumen lewat metadata Supabase (server-side)
    var SUPA = PROPS.getProperty('SUPABASE_URL');
    var SERVICE = PROPS.getProperty('SUPABASE_SERVICE_KEY');
    var resp = UrlFetchApp.fetch(
      SUPA + '/rest/v1/applicant_documents?drive_file_id=eq.' + fileId + '&select=applicant_id,verification_status',
      { headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE }, muteHttpExceptions: true }
    );
    var rows = JSON.parse(resp.getContentText());
    var row = rows.length ? rows[0] : null;

    var allowed = auth.role === 'team' || (row && row.applicant_id === auth.userId);
    if (!allowed) return err_('Anda tidak berwenang mengakses dokumen ini.');

    var file = DriveApp.getFileById(fileId);
    var out = ContentService.createBlobOutput(file.getBlob())
      .setMimeType(file.getBlob().getContentType());
    return out;
  } catch (ex) {
    return err_('Gagal mengambil dokumen: ' + ex.message);
  }
}
