/** SIREK - Service pengumuman & lampiran. */
import { supabase, run } from '../supabase.js';
import { uploadToDrive, deleteFromDrive } from '../drive.js';

export async function publishedAnnouncements() {
  return run(supabase().from('announcements').select('*, announcement_attachments (*)')
    .eq('is_published', true).order('published_at', { ascending: false }));
}

export async function latestAnnouncements(limit = 4) {
  return run(supabase().from('announcements').select('*')
    .eq('is_published', true).order('published_at', { ascending: false }).limit(limit));
}

export async function listAnnouncements(page, perPage) {
  const { data, count, error } = await supabase().from('announcements')
    .select('*, announcement_attachments (*)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * perPage, page * perPage - 1);
  if (error) throw new Error(error.message);
  return { rows: data || [], total: count || 0 };
}

export async function createAnnouncement(payload) {
  return run(supabase().from('announcements').insert(payload).select().single());
}

export async function updateAnnouncement(id, payload) {
  return run(supabase().from('announcements').update(payload).eq('id', id).select().single());
}

export async function deleteAnnouncement(id) {
  return run(supabase().from('announcements').delete().eq('id', id));
}

export async function addAttachment(announcementId, file) {
  const up = await uploadToDrive(file, 'announcement');
  return run(supabase().from('announcement_attachments').insert({
    announcement_id: announcementId,
    file_name: up.originalName || up.fileName,
    drive_file_id: up.fileId,
    mime_type: up.mimeType,
    file_size: up.size
  }).select().single());
}

export async function removeAttachment(attRow) {
  await run(supabase().from('announcement_attachments').delete().eq('id', attRow.id));
  try { await deleteFromDrive(attRow.drive_file_id); } catch { /* diamkan */ }
}

/** Kirim notifikasi ke seluruh pelamar aktif saat pengumuman dipublikasi. */
export async function notifyApplicants(title, body) {
  const users = await run(supabase().from('profiles').select('id').eq('role', 'applicant').eq('is_active', true));
  if (!users?.length) return 0;
  return run(supabase().rpc('notify_users', {
    p_user_ids: users.map((u) => u.id), p_title: title, p_body: body,
    p_type: 'info', p_link: '#/pengumuman'
  }));
}
