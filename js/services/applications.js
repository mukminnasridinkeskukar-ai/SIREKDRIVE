/** SIREK - Service lamaran, keputusan tahapan, hasil akhir, penugasan massal. */
import { supabase, run } from '../supabase.js';

/* ---------- pelamar ---------- */
export async function myApplications() {
  return run(supabase().from('applications')
    .select('*, formations (id, code, name, unit_placement, profession, quota)')
    .order('applied_at', { ascending: false }));
}

export async function applyToFormation(formationId) {
  return run(supabase().rpc('submit_application', { p_formation_id: formationId }));
}

export async function myStageProgress(applicationId) {
  return run(supabase().rpc('get_my_stage_progress', { p_application_id: applicationId }));
}

export async function myFinalResult(applicationId) {
  const rows = await run(supabase().from('final_results').select('*').eq('application_id', applicationId).limit(1));
  return rows?.[0] || null;
}

/* ---------- tim rekrutmen ---------- */
export async function listApplications(page, perPage, filters = {}) {
  let s = supabase().from('applications')
    .select('*, formations (code, name, unit_placement, profession), profiles!applications_applicant_id_fkey (id, full_name, email)',
      { count: 'exact' })
    .order('applied_at', { ascending: false });
  if (filters.formation) s = s.eq('formation_id', filters.formation);
  if (filters.status) s = s.eq('status', filters.status);
  if (filters.stage) s = s.eq('current_stage', Number(filters.stage));
  s = s.range((page - 1) * perPage, page * perPage - 1);
  const { data, count, error } = await s;
  if (error) throw new Error(error.message);
  return { rows: data || [], total: count || 0 };
}

export async function verificationDetail(applicationId) {
  return run(supabase().rpc('get_verification_detail', { p_application_id: applicationId }));
}

export async function decideStage(applicationId, stageNo, passed, { score = null, notes = null, publish = true } = {}) {
  return run(supabase().rpc('decide_stage', {
    p_application_id: applicationId, p_stage_no: stageNo, p_passed: passed,
    p_score: score, p_notes: notes, p_publish: publish
  }));
}

export async function setFinalResult(applicationId, passed, { placement = null, followUp = null, publish = false } = {}) {
  return run(supabase().rpc('set_final_result', {
    p_application_id: applicationId, p_passed: passed,
    p_placement: placement, p_follow_up: followUp, p_publish: publish
  }));
}

export async function publishCbtResult(applicationId, publish) {
  return run(supabase().rpc('publish_cbt_result', { p_application_id: applicationId, p_publish: publish }));
}

export async function getRekap(formationId = null) {
  return run(supabase().rpc('get_rekap', { p_formation_id: formationId }));
}

export async function bulkCreateStageSchedule(stageNo, formationId, title, scheduledAt, location, instructions, skillKind = null) {
  return run(supabase().rpc('bulk_create_stage_schedule', {
    p_stage_no: stageNo, p_formation_id: formationId, p_title: title,
    p_scheduled_at: scheduledAt, p_location: location, p_instructions: instructions,
    p_skill_kind: skillKind
  }));
}

export async function bulkAssign(stageNo, formationId, userId) {
  return run(supabase().rpc('bulk_assign', { p_stage_no: stageNo, p_formation_id: formationId, p_user_id: userId }));
}

/* ---------- penguji & pewawancara ---------- */
export async function getExaminerAssignments() {
  return run(supabase().rpc('get_examiner_assignments'));
}

export async function getInterviewerAssignments() {
  return run(supabase().rpc('get_interviewer_assignments'));
}

/** Detail peserta untuk penguji/pewawancara/superadmin: biodata + metadata dokumen. */
export async function getAssessmentDetail(applicationId) {
  return run(supabase().rpc('get_assessment_detail', { p_application_id: applicationId }));
}

export async function upsertSkillAssessment(assignmentId, score, notes, recommendation) {
  return run(supabase().rpc('upsert_skill_assessment', {
    p_assignment_id: assignmentId, p_score: score,
    p_notes: notes, p_recommendation: recommendation
  }));
}

export async function upsertInterviewAssessment(assignmentId, scores, notes, recommendation) {
  return run(supabase().rpc('upsert_interview_assessment', {
    p_assignment_id: assignmentId, p_scores: scores,
    p_notes: notes, p_recommendation: recommendation
  }));
}

export async function detailBundle(applicationId) {
  return verificationDetail(applicationId);
}
