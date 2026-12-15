/** SIREK - Pengaturan sistem (system_settings) + info backup. */
import { pageHead, el, toast, loading, errorState, modal, field, setBtnLoading } from '../../ui.js';
import { getSettings, saveSetting } from '../../services/stats.js';
import { writeLog } from '../../services/stats.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Pengaturan Sistem',
    'Konfigurasi aplikasi tersimpan di tabel system_settings (Supabase).'));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const settings = await getSettings();
    box.innerHTML = '';
    const card = el(`<div class="card"><div class="card-head"><h2>Konfigurasi</h2></div><div class="card-body"></div></div>`);
    const body = card.querySelector('.card-body');

    settings.forEach((s) => {
      const valueStr = formatValue(s.value);
      const row = el(`<div class="info-row">
        <span class="k">${s.key}<div class="small muted" style="font-weight:500">${s.description || ''}</div></span>
        <span class="v flex-between">
          <span class="small" style="word-break:break-all">${valueStr}</span>
          <button class="btn btn-outline btn-sm">Ubah</button>
        </span>
      </div>`);
      row.querySelector('button').onclick = () => editDialog(s, refresh);
      body.appendChild(row);
    });
    box.appendChild(card);

    box.appendChild(el(`<div class="card mt-16"><div class="card-body">
      <h3>Backup & Pemulihan</h3>
      <ul class="small" style="color:var(--text-2);padding-left:20px;line-height:1.9">
        <li><b>Database (Supabase):</b> backup otomatis harian oleh Supabase (Project Settings &gt; Database &gt; Backups). Pemulihan dilakukan dari dashboard Supabase.</li>
        <li><b>Data operasional:</b> export berkala melalui menu <b>Export Data</b> (Excel/CSV) sebagai arsip mandiri.</li>
        <li><b>Dokumen (Google Drive):</b> file tersimpan di folder Drive milik akun Apps Script; gunakan Google Drive Tools/Takeout untuk arsip tingkat kedua.</li>
        <li><b>SQL skema:</b> simpan salinan <code>supabase/migration.sql</code> untuk pemulihan struktur di project baru.</li>
      </ul>
    </div></div>`));

    async function refresh() {
      render(root, ctx);
    }
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}

function formatValue(v) {
  if (v === null || v === undefined) return '-';
  if (typeof v === 'object') {
    if (Object.keys(v).length === 1 && 'text' in v) return String(v.text);
    return JSON.stringify(v);
  }
  return String(v);
}

function editDialog(setting, onSaved) {
  const m = modal({
    title: `Ubah: ${setting.key}`,
    body: `${field('Nilai', `<textarea id="set-val" style="min-height:120px">${formatValue(setting.value)}</textarea>`, { help: 'Nilai dapat berupa teks biasa atau JSON.' })}
      ${field('Deskripsi', `<input id="set-desc" value="${setting.description || ''}" />`)}`,
    footer: `<button class="btn btn-primary" id="set-save">Simpan</button>`
  });
  m.root.querySelector('#set-save').onclick = async (e) => {
    const btn = e.currentTarget;
    setBtnLoading(btn, true);
    try {
      let val = m.root.querySelector('#set-val').value.trim();
      let parsed = val;
      try { parsed = JSON.parse(val); } catch { parsed = { text: val }; }
      await saveSetting(setting.key, parsed, m.root.querySelector('#set-desc').value);
      await writeLog('update_setting', 'system_settings', null, { key: setting.key });
      toast('Pengaturan tersimpan.', 'success');
      m.close();
      onSaved();
    } catch (err) {
      toast(err.message, 'error', 5000);
      setBtnLoading(btn, false);
    }
  };
}
