/**
 * SIREK - Service dokumen: metadata di Supabase, file fisik di Google Drive
 * melalui Apps Script. Tidak ada file binary/Base64 di database.
 */
import { supabase, run } from '../supabase.js';
import { uploadToDrive, deleteFromDrive } from '../drive.js';

export async function myDocuments() {
  return run(supabase().from('applicant_documents').select('*').order('created_at', { ascending: false }));
}

/** Upload + simpan metadata (transaksi praktis: Drive dulu, lalu metadata). */
export async function uploadDocument(file, docType, notes = '') {
  // applicant_id wajib eksplisit: RLS p_docs_insert menuntut applicant_id = auth.uid()
  const { data: sess } = await supabase().auth.getSession();
  const uid = sess?.session?.user?.id;
  if (!uid) throw new Error('Sesi berakhir. Login ulang.');
  const up = await uploadToDrive(file, docType);
  const rows = await run(supabase().from('applicant_documents').insert({
    applicant_id: uid,
    doc_type: docType,
    file_name: up.originalName || up.fileName,
    mime_type: up.mimeType,
    file_size: up.size,
    drive_file_id: up.fileId,
    notes
  }).select().single());
  return rows;
}

/** Ganti dokumen: unggah baru -> update metadata -> hapus file lama di Drive. */
export async function replaceDocument(docRow, file) {
  const up = await uploadToDrive(file, docRow.doc_type);
  const updated = await run(supabase().from('applicant_documents').update({
    file_name: up.originalName || up.fileName,
    mime_type: up.mimeType,
    file_size: up.size,
    drive_file_id: up.fileId,
    verification_status: 'unverified',
    verification_notes: null,
    verified_by: null,
    verified_at: null,
    notes: 'Diperbarui pelamar'
  }).eq('id', docRow.id).select().single());
  try { await deleteFromDrive(docRow.drive_file_id); } catch { /* file lama sudah tidak ada */ }
  return updated;
}

export async function verifyDocument(docId, status, verificationNotes = '') {
  return run(supabase().from('applicant_documents').update({
    verification_status: status,
    verification_notes: verificationNotes || null,
    verified_by: (await supabase().auth.getUser()).data.user.id,
    verified_at: new Date().toISOString()
  }).eq('id', docId).select().single());
}

export async function pendingDocsCount() {
  const { count, error } = await supabase().from('applicant_documents')
    .select('id', { count: 'exact', head: true }).eq('verification_status', 'unverified');
  if (error) throw new Error(error.message);
  return count || 0;
}

export async function docsByApplicant(applicantId) {
  return run(supabase().from('applicant_documents').select('*').eq('applicant_id', applicantId).order('created_at'));
}
