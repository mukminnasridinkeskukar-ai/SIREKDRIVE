/** SIREK - Pengumuman resmi untuk pelamar (kategori berwarna + lampiran PDF). */
import { pageHead, el, badge, emptyState, loading, errorState, modal } from '../../ui.js';
import { publishedAnnouncements } from '../../services/announcements.js';
import { fetchDriveBlob, downloadBlob } from '../../drive.js';
import { datetimeID, fileSize } from '../../format.js';

export async function render(root, ctx) {
  root.appendChild(pageHead('Pengumuman', 'Seluruh pengumuman resmi panitia rekrutmen. Kategori: Segera, Penting, Biasa.'));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const list = await publishedAnnouncements();
    box.innerHTML = '';
    if (!list.length) return box.appendChild(emptyState('bell', 'Belum ada pengumuman', 'Pengumuman resmi akan tampil di halaman ini.'));

    for (const a of list) {
      const card = el(`<div class="ann-card cat-${a.category}">
        <div class="flex-between wrap">
          <h3>${a.title}</h3>
          <div class="flex gap-8">${badge(a.category)}<span class="small muted">${datetimeID(a.published_at)}</span></div>
        </div>
        <div class="ann-content mt-12">${a.content}</div>
        <div class="attachments mt-12 flex gap-8 wrap"></div>
      </div>`);
      const atts = card.querySelector('.attachments');
      for (const att of a.announcement_attachments || []) {
        const btn = el(`<button class="btn btn-outline btn-sm">
          Lampiran: ${att.file_name} (${fileSize(att.file_size)})</button>`);
        btn.onclick = async () => {
          btn.disabled = true;
          try {
            const blob = await fetchDriveBlob(att.drive_file_id);
            downloadBlob(blob, att.file_name);
          } catch (e) { alert(e.message); }
          btn.disabled = false;
        };
        atts.appendChild(btn);
      }
      box.appendChild(card);
    }
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}
