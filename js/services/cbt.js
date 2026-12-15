/** SIREK - Service CBT: sesi, soal (tanpa kunci jawaban), autosave, submit. */
import { supabase, run } from '../supabase.js';

export async function cbtInfo(applicationId) {
  return run(supabase().rpc('get_cbt_info', { p_application_id: applicationId }));
}

export async function startSession(applicationId) {
  return run(supabase().rpc('start_cbt_session', { p_application_id: applicationId }));
}

export async function getQuestions(sessionId) {
  return run(supabase().rpc('get_cbt_questions', { p_session_id: sessionId }));
}

export async function saveAnswer(sessionId, questionId, optionId, flagged = false) {
  return run(supabase().rpc('save_cbt_answer', {
    p_session_id: sessionId, p_question_id: questionId,
    p_option_id: optionId, p_flagged: flagged
  }));
}

export async function flagQuestion(sessionId, questionId, flagged) {
  return run(supabase().rpc('flag_cbt_question', { p_session_id: sessionId, p_question_id: questionId, p_flagged: flagged }));
}

export async function submitSession(sessionId) {
  return run(supabase().rpc('submit_cbt_session', { p_session_id: sessionId }));
}

export async function savedAnswers(sessionId) {
  return run(supabase().from('cbt_answers').select('question_id, option_id, is_flagged').eq('session_id', sessionId));
}

/* ---------- tim: bank soal ---------- */
export async function listBanks(page, perPage) {
  const { data, count, error } = await supabase().from('cbt_question_banks')
    .select('*, formations (code, name), cbt_questions (id)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * perPage, page * perPage - 1);
  if (error) throw new Error(error.message);
  return { rows: (data || []).map((b) => ({ ...b, question_count: b.cbt_questions?.length || 0 })), total: count || 0 };
}

export async function createBank(payload) {
  return run(supabase().from('cbt_question_banks').insert(payload).select().single());
}

export async function updateBank(id, payload) {
  return run(supabase().from('cbt_question_banks').update(payload).eq('id', id).select().single());
}

export async function deleteBank(id) {
  return run(supabase().from('cbt_question_banks').delete().eq('id', id));
}

export async function listQuestions(bankId) {
  return run(supabase().from('cbt_questions').select('*, cbt_options (*)').eq('bank_id', bankId).order('created_at'));
}

export async function createQuestion(bankId, questionText, points, options) {
  const q = await run(supabase().from('cbt_questions').insert({ bank_id: bankId, question_text: questionText, points }).select().single());
  await run(supabase().from('cbt_options').insert(options.map((o, i) => ({
    question_id: q.id, option_text: o.text, is_correct: !!o.is_correct, sort_order: i
  }))));
  return q;
}

export async function updateQuestion(questionId, questionText, points, options) {
  await run(supabase().from('cbt_questions').update({ question_text: questionText, points }).eq('id', questionId));
  await run(supabase().from('cbt_options').delete().eq('question_id', questionId));
  await run(supabase().from('cbt_options').insert(options.map((o, i) => ({
    question_id: questionId, option_text: o.text, is_correct: !!o.is_correct, sort_order: i
  }))));
}

export async function deleteQuestion(questionId) {
  return run(supabase().from('cbt_questions').delete().eq('id', questionId));
}

export async function bankOptions() {
  return run(supabase().from('cbt_question_banks').select('id, name').eq('is_active', true).order('name'));
}
