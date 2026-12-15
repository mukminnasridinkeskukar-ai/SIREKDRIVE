/** SIREK - Service statistik dashboard, rekap, log aktivitas, export CSV. */
import { supabase, run } from '../supabase.js';

export async function teamDashboardStats() {
  return run(supabase().rpc('get_team_dashboard_stats'));
}

export async function applicantDashboard() {
  return run(supabase().rpc('get_applicant_dashboard'));
}

export async function listLogs(page, perPage, { role = '', action = '', search = '' } = {}) {
  let s = supabase().from('activity_logs').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  if (role) s = s.eq('role', role);
  if (search) s = s.or(`action.ilike.%${search}%,user_email.ilike.%${search}%`);
  s = s.range((page - 1) * perPage, page * perPage - 1);
  const { data, count, error } = await s;
  if (error) throw new Error(error.message);
  return { rows: data || [], total: count || 0 };
}

export async function writeLog(action, entity = null, entityId = null, detail = null) {
  try {
    await run(supabase().rpc('write_log', {
      p_action: action, p_entity: entity, p_entity_id: entityId, p_detail: detail
    }));
  } catch { /* logging tidak boleh mengganggu alur utama */ }
}

export async function getSettings() {
  return run(supabase().from('system_settings').select('*').order('key'));
}

export async function saveSetting(key, value, description) {
  return run(supabase().from('system_settings')
    .upsert({ key, value: typeof value === 'string' ? { text: value } : value, description, updated_by: (await supabase().auth.getUser()).data.user.id })
    .select().single());
}

/* ---------- export CSV (kompatibel Excel, UTF-8 BOM) ---------- */
export function toCSV(headers, rows) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const lines = [headers.map((h) => esc(h.label)).join(';')];
  for (const r of rows) lines.push(headers.map((h) => esc(h.value ? h.value(r) : r[h.key])).join(';'));
  return '\uFEFF' + lines.join('\r\n');
}

export function downloadCSV(fileName, csv) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
