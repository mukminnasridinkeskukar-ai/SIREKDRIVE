/**
 * SIREK - UI kit: helper DOM, ikon SVG, toast, modal, tabel paginasi,
 * kartu statistik, chart SVG, state (loading/empty/error).
 */

/* ---------- ikon SVG (stroke) ---------- */
const ICONS = {
  dashboard: '<path d="M3 3h8v8H3zM13 3h8v5h-8zM13 12h8v9h-8zM3 15h8v6H3z"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8M16 17H8M10 9H8"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  chart: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
  award: '<circle cx="12" cy="8" r="7"/><path d="M8.21 13.89L7 23l5-3 5 3-1.21-9.12"/>',
  clipboard: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/>',
  chevD: '<path d="M6 9l6 6 6-6"/>',
  chevL: '<path d="M15 18l-6-6 6-6"/>',
  chevR: '<path d="M9 18l6-6-6-6"/>',
  home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  building: '<rect x="4" y="2" width="16" height="20" rx="1"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M12 6h.01M8 10h.01M16 10h.01M12 10h.01M8 14h.01M16 14h.01M12 14h.01"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  refresh: '<path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  doccheck: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 15l2 2 4-4"/>'
};

export function icon(name, cls = '') {
  const path = ICONS[name] || ICONS.help;
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

export const LOGO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`;

/* ---------- DOM helper ---------- */
export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function pageHead(title, subtitle = '', actionsHTML = '') {
  return el(`<div class="page-head">
    <div>
      <h1>${title}</h1>
      ${subtitle ? `<div class="subtitle">${subtitle}</div>` : ''}
    </div>
    ${actionsHTML ? `<div class="flex gap-8 wrap">${actionsHTML}</div>` : ''}
  </div>`);
}

export function statCard({ icon: ic, tone, label, value, hint }) {
  return el(`<div class="stat-card">
    <div class="stat-icon icon-${tone || 'teal'}">${icon(ic || 'activity')}</div>
    <div>
      <div class="stat-value">${value ?? '-'}</div>
      <div class="stat-label">${label}</div>
      ${hint ? `<small>${hint}</small>` : ''}
    </div>
  </div>`);
}

/* ---------- toast ---------- */
export function toast(message, type = 'info', ms = 3600) {
  const root = document.getElementById('toast-root') || document.body;
  const ic = { success: 'check', error: 'x', warn: 'alert', info: 'bell' }[type] || 'bell';
  const t = el(`<div class="toast ${type}">${icon(ic)}<div>${message}</div></div>`);
  root.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

/* ---------- modal ---------- */
export function modal({ title, body, footer, size = '' }) {
  const root = document.getElementById('modal-root') || document.body;
  const m = el(`<div class="modal-overlay">
    <div class="modal ${size}" role="dialog" aria-modal="true">
      <div class="modal-head"><h3>${title}</h3>
        <button class="modal-close" aria-label="Tutup">${icon('x')}</button>
      </div>
      <div class="modal-body"></div>
      ${footer !== undefined ? `<div class="modal-foot"></div>` : ''}
    </div>
  </div>`);
  const bodyEl = m.querySelector('.modal-body');
  if (body instanceof Node) bodyEl.appendChild(body);
  else bodyEl.innerHTML = body;
  if (footer !== undefined) {
    const foot = m.querySelector('.modal-foot');
    if (footer instanceof Node) foot.appendChild(footer);
    else foot.innerHTML = footer;
  }
  m.querySelector('.modal-close').onclick = () => m.remove();
  m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
  root.appendChild(m);
  return { root: m, close: () => m.remove(), body: bodyEl, foot: m.querySelector('.modal-foot') };
}

/** Dialog konfirmasi untuk tindakan penting. */
export function confirmDialog({ title = 'Konfirmasi', message = '', okText = 'Ya, Lanjutkan', danger = false } = {}) {
  return new Promise((resolve) => {
    const m = modal({
      title,
      body: `<p style="color:var(--text-2)">${message}</p>`,
      footer: `<button class="btn btn-ghost" data-no>Batal</button>
               <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-yes>${okText}</button>`
    });
    m.root.querySelector('[data-no]').onclick = () => { m.close(); resolve(false); };
    m.root.querySelector('[data-yes]').onclick = () => { m.close(); resolve(true); };
    m.root.addEventListener('click', (e) => { if (e.target === m.root) resolve(false); });
  });
}

/* ---------- badge ---------- */
import { statusOf } from './constants.js';
export function badge(status) {
  const s = statusOf(status);
  return `<span class="badge badge-${s.tone}"><span class="dot"></span>${s.label}</span>`;
}

/* ---------- states ---------- */
export function loading(text = 'Memuat data…') {
  return el(`<div class="state-box"><div class="spinner"></div><div>${text}</div></div>`);
}
export function emptyState(iconName, title, desc = '') {
  return el(`<div class="state-box">${icon(iconName)}
    <div class="state-title">${title}</div>
    ${desc ? `<div class="state-desc">${desc}</div>` : ''}</div>`);
}
export function errorState(msg, onRetry) {
  const e = el(`<div class="state-box">${icon('alert')}
    <div class="state-title">Gagal memuat</div>
    <div class="state-desc">${msg}</div>
    ${onRetry ? `<button class="btn btn-outline btn-sm">${icon('refresh')} Coba Lagi</button>` : ''}</div>`);
  if (onRetry) e.querySelector('button').onclick = onRetry;
  return e;
}
export function skeletonList(rows = 4) {
  let html = '';
  for (let i = 0; i < rows; i++) html += `<div class="skeleton" style="height:52px;margin-bottom:10px"></div>`;
  return el(`<div>${html}</div>`);
}

/* ---------- form field ---------- */
export function field(label, inputHTML, { help = '', required = false, id = '' } = {}) {
  return `<div class="field" ${id ? `data-field="${id}"` : ''}>
    <label>${label} ${required ? '<span class="req">*</span>' : ''}</label>
    ${inputHTML}
    ${help ? `<div class="help">${help}</div>` : ''}
  </div>`;
}

/* ---------- tabel paginasi + filter (komponen inti) ---------- */
/**
 * dataTable({ columns, fetchPage, perPage, actions, toolbar })
 * columns: [{key, label, render(row), thClass}]
 * fetchPage(page, perPage, filters) -> {rows, total}
 * toolbar: fungsi(container) untuk filter khusus halaman
 */
export function dataTable({ columns, fetchPage, perPage = 10, emptyIcon = 'inbox', emptyTitle = 'Belum ada data', emptyDesc = '', toolbar } = {}) {
  const root = el(`<div>
    <div class="filter-tools"></div>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr>${columns.map((c) => `<th class="${c.thClass || ''}">${c.label}</th>`).join('')}</tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <div class="table-footer">
      <span class="t-info">…</span>
      <div class="pagination">
        <button class="pg-prev">${icon('chevL')}</button>
        <span class="page-info">Halaman 1</span>
        <button class="pg-next">${icon('chevR')}</button>
      </div>
    </div>
  </div>`);

  const tbody = root.querySelector('tbody');
  const filters = {};
  let page = 1, total = 0, totalPages = 1;

  function renderRows(rows) {
    tbody.innerHTML = '';
    if (!rows.length) {
      const tr = el(`<tr><td colspan="${columns.length}"></td></tr>`);
      tr.firstChild.appendChild(emptyState(emptyIcon, emptyTitle, emptyDesc));
      tbody.appendChild(tr);
      return;
    }
    for (const row of rows) {
      const tr = el('<tr></tr>');
      for (const c of columns) {
        const td = el(`<td class="${c.tdClass || ''}"></td>`);
        const content = c.render ? c.render(row) : (row[c.key] ?? '-');
        if (content instanceof Node) td.appendChild(content);
        else td.innerHTML = content ?? '-';
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
  }

  async function load(p = page) {
    page = p;
    tbody.innerHTML = `<tr><td colspan="${columns.length}"></td></tr>`;
    tbody.firstChild.firstChild.appendChild(loading());
    try {
      const { rows, total: t } = await fetchPage(page, perPage, filters);
      total = t || 0;
      totalPages = Math.max(1, Math.ceil(total / perPage));
      renderRows(rows);
      root.querySelector('.t-info').textContent = total ? `Menampilkan ${rows.length} dari ${total} data` : 'Tidak ada data';
      root.querySelector('.page-info').textContent = `Halaman ${page} / ${totalPages}`;
      root.querySelector('.pg-prev').disabled = page <= 1;
      root.querySelector('.pg-next').disabled = page >= totalPages;
    } catch (e) {
      tbody.innerHTML = '';
      const tr = el(`<tr><td colspan="${columns.length}"></td></tr>`);
      tr.firstChild.appendChild(errorState(e.message, () => load(page)));
      tbody.appendChild(tr);
    }
  }

  root.querySelector('.pg-prev').onclick = () => load(page - 1);
  root.querySelector('.pg-next').onclick = () => load(page + 1);

  if (toolbar) {
    const t = root.querySelector('.filter-tools');
    t.style.marginBottom = '12px';
    toolbar(t, (newFilters) => { Object.assign(filters, newFilters); load(1); });
  } else {
    root.querySelector('.filter-tools').remove();
  }

  load(1);
  return { root, reload: () => load(page), setFilter: (f) => { Object.assign(filters, f); load(1); } };
}

/* ---------- chart SVG sederhana ---------- */
export function hbars({ items, color = 'var(--teal-500)', valueSuffix = '' }) {
  const max = Math.max(1, ...items.map((i) => Number(i.value) || 0));
  return el(`<div class="hbar-list">${items.map((i) => `
    <div class="hbar-row">
      <span class="hb-label" title="${i.label}">${i.label}</span>
      <div class="hb-track"><div class="hb-fill" style="width:${Math.round(((Number(i.value) || 0) / max) * 100)}%;${color ? `background:${color}` : ''}"></div></div>
      <span class="hb-val">${i.value}${valueSuffix}</span>
    </div>`).join('')}</div>`);
}

export function donut({ segments, size = 170, centerLabel = '', centerValue = '' }) {
  const total = segments.reduce((s, x) => s + (Number(x.value) || 0), 0) || 1;
  const r = 60, c = 2 * Math.PI * r;
  let offset = 0;
  const arcs = segments.map((s) => {
    const frac = (Number(s.value) || 0) / total;
    const dash = `${(frac * c).toFixed(1)} ${(c - frac * c).toFixed(1)}`;
    const elx = `<circle r="${r}" cx="85" cy="85" fill="none" stroke="${s.color}" stroke-width="26"
      stroke-dasharray="${dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 85 85)"></circle>`;
    offset += frac * c;
    return elx;
  }).join('');
  const wrap = el(`<div class="chart-box text-center">
    <svg viewBox="0 0 170 170" width="${size}" height="${size}" role="img">
      <circle r="60" cx="85" cy="85" fill="none" stroke="var(--gray-bg)" stroke-width="26"></circle>
      ${arcs}
      <text x="85" y="80" text-anchor="middle" style="font-size:26px;font-weight:800;fill:var(--navy-900)">${centerValue}</text>
      <text x="85" y="100" text-anchor="middle" style="font-size:11px;font-weight:600;fill:var(--muted)">${centerLabel}</text>
    </svg>
    <div class="chart-legend" style="justify-content:center">
      ${segments.map((s) => `<span class="lg"><span class="sw" style="background:${s.color}"></span>${s.label} (${s.value})</span>`).join('')}
    </div>
  </div>`);
  return wrap;
}

/* ---------- timeline tahapan ---------- */
import { STAGES } from './constants.js';
export function stageLine(currentStage, statuses = {}) {
  return el(`<div class="stage-line">${STAGES.map((s) => {
    const st = statuses[s.no];
    let cls = '';
    if (st === 'passed' || (s.no < currentStage && !st)) cls = 'is-passed';
    if (st === 'failed') cls = 'is-failed';
    else if (s.no === currentStage && !st) cls = 'is-current';
    return `<div class="stage-step ${cls}">
      <div class="step-dot">${st === 'failed' ? '×' : s.no}</div>
      <div class="step-name">${s.name}</div>
    </div>`;
  }).join('')}</div>`);
}

export function infoList(pairs) {
  return el(`<div class="info-list">${pairs.map(([k, v]) =>
    `<div class="info-row"><span class="k">${k}</span><span class="v">${v ?? '-'}</span></div>`).join('')}</div>`);
}

/* ---------- drawer ---------- */
export function drawer(title) {
  const root = document.getElementById('modal-root') || document.body;
  const overlayEl = el(`<div class="drawer-overlay"></div>`);
  const drawerEl = el(`<div class="drawer">
    <div class="drawer-head"><h3>${title}</h3><button class="modal-close">${icon('x')}</button></div>
    <div class="drawer-body"></div>
  </div>`);
  const close = () => { overlayEl.remove(); drawerEl.remove(); };
  overlayEl.onclick = close;
  drawerEl.querySelector('.modal-close').onclick = close;
  root.appendChild(overlayEl);
  root.appendChild(drawerEl);
  return { el: drawerEl, body: drawerEl.querySelector('.drawer-body'), close };
}

/* ---------- util ---------- */
export function setBtnLoading(btn, on, label) {
  if (on) { btn.dataset.orig = btn.innerHTML; btn.classList.add('loading'); btn.disabled = true; }
  else { btn.classList.remove('loading'); btn.disabled = false; btn.innerHTML = label ?? btn.dataset.orig ?? btn.innerHTML; }
}

export function showFieldErrors(formEl, errors) {
  formEl.querySelectorAll('.field .error-msg').forEach((n) => n.remove());
  formEl.querySelectorAll('.field.has-error').forEach((n) => n.classList.remove('has-error'));
  for (const [name, msg] of Object.entries(errors || {})) {
    const input = formEl.querySelector(`[name="${name}"]`);
    if (!input) continue;
    const f = input.closest('.field') || input.parentElement;
    f.classList.add('has-error');
    const em = el(`<div class="error-msg">${msg}</div>`);
    f.appendChild(em);
  }
}

export function formValues(formEl) {
  const data = {};
  formEl.querySelectorAll('input[name], select[name], textarea[name]').forEach((inp) => {
    if (inp.type === 'checkbox') data[inp.name] = inp.checked;
    else if (inp.type === 'number') data[inp.name] = inp.value === '' ? null : Number(inp.value);
    else data[inp.name] = inp.value.trim();
  });
  return data;
}
