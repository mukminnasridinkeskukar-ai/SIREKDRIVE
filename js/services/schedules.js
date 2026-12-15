/** SIREK - Service jadwal & data tahapan (skill, wawancara, kesehatan). */
import { supabase, run } from '../supabase.js';

/* ---------- jadwal umum (selection_schedules) ---------- */
export async function listSchedules(page, perPage) {
  const { data, count, error } = await supabase().from('selection_schedules')
    .select('*, formations (code, name), cbt_question_banks (id, name)', { count: 'exact' })
    .order('start_at', { ascending: false })
    .range((page - 1) * perPage, page * perPage - 1);
  if (error) throw new Error(error.message);
  return { rows: data || [], total: count || 0 };
}

export async function listAllSchedules() {
  return run(supabase().from('selection_schedules')
    .select('*, formations (code, name), cbt_question_banks (id, name)')
    .order('start_at', { ascending: false }));
}

export async function createSchedule(payload) {
  return run(supabase().from('selection_schedules').insert(payload).select().single());
}

export async function updateSchedule(id, payload) {
  return run(supabase().from('selection_schedules').update(payload).eq('id', id).select().single());
}

export async function deleteSchedule(id) {
  return run(supabase().from('selection_schedules').delete().eq('id', id));
}

/* ---------- pelamar: data tahapan miliknya ---------- */
export async function myApplicationRecords(applicationId) {
  const [skill, interview, medical] = await Promise.all([
    run(supabase().from('skill_tests').select('*').eq('application_id', applicationId).limit(1)),
    run(supabase().from('interview_schedules').select('*').eq('application_id', applicationId).limit(1)),
    run(supabase().from('medical_examinations').select('*').eq('application_id', applicationId).limit(1))
  ]);
  return {
    skill: skill?.[0] || null,
    interview: interview?.[0] || null,
    medical: medical?.[0] || null
  };
}

export async function myAssessments(applicationId) {
  const [skill, interview] = await Promise.all([
    run(supabase().from('skill_assessments').select('*, profiles!skill_assessments_examiner_id_fkey (full_name)').eq('application_id', applicationId).eq('published', true)),
    run(supabase().from('interview_assessments').select('*, profiles!interview_assessments_interviewer_id_fkey (full_name)').eq('application_id', applicationId).eq('published', true))
  ]);
  return { skill: skill || [], interview: interview || [] };
}
