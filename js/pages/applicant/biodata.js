/** SIREK - Biodata pelamar dengan autosave ke Supabase. */
import { pageHead, el, toast, field, showFieldErrors, setBtnLoading, loading, errorState } from '../../ui.js';
import { myBiodata, saveBiodata, markProfileComplete } from '../../services/profiles.js';
import { writeLog } from '../../services/stats.js';
import { CONFIG } from '../../config.js';
import { rules, validate } from '../../validation.js';
import { debounce } from '../../format.js';

const SCHEMA = {
  nik: [rules.required, rules.nik],
  place_of_birth: [rules.required],
  date_of_birth: [rules.required, rules.date],
  gender: [rules.required],
  address: [rules.required],
  phone: [rules.required, rules.phone],
  education_level: [rules.required],
  institution: [rules.required],
  major: [rules.required],
  graduation_year: [rules.required, rules.number],
  profession: [rules.required]
};

export async function render(root, ctx) {
  root.appendChild(pageHead('Biodata',
    'Data pribadi, pendidikan, dan profesi. Perubahan tersimpan otomatis ke database.',
    `<span class="autosave-note" id="autosave-note">Menunggu perubahan…</span>`));

  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const bio = await myBiodata();
    box.innerHTML = '';
    const v = (k) => bio?.[k] ?? '';

    const card = el(`<div class="card"><div class="card-body"></div></div>`);
    const body = card.querySelector('.card-body');
    body.innerHTML = `
      <div class="alert alert-info">Data di sini digunakan untuk verifikasi administrasi dan penerbitan dokumen seleksi. Pastikan sesuai dokumen resmi (KTP/Ijazah/STR).</div>
      <form id="bio-form" novalidate>
        <h3 class="mb-12">Identitas Pribadi</h3>
        <div class="form-grid">
          ${field('NIK (16 digit)', `<input name="nik" maxlength="16" inputmode="numeric" value="${v('nik')}" placeholder="3202xxxxxxxxxxxx" />`, { required: true })}
          ${field('Nama sesuai profil akun', `<input value="${ctx.profile?.full_name || ''}" disabled />`, { help: 'Ubah melalui panitia bila tidak sesuai.' })}
          ${field('Tempat Lahir', `<input name="place_of_birth" value="${v('place_of_birth')}" />`, { required: true })}
          ${field('Tanggal Lahir', `<input type="date" name="date_of_birth" value="${v('date_of_birth')}" />`, { required: true })}
          ${field('Jenis Kelamin', `<select name="gender">
              <option value="">- pilih -</option>
              <option value="L" ${v('gender') === 'L' ? 'selected' : ''}>Laki-laki</option>
              <option value="P" ${v('gender') === 'P' ? 'selected' : ''}>Perempuan</option>
            </select>`, { required: true })}
          ${field('Agama', `<input name="religion" value="${v('religion')}" />`)}
          ${field('Alamat Lengkap', `<textarea name="address">${v('address')}</textarea>`, { required: true })}
          ${field('Kota/Kabupaten', `<input name="regency" value="${v('regency')}" />`)}
          ${field('Provinsi', `<input name="province" value="${v('province')}" />`)}
          ${field('Nomor HP', `<input name="phone" value="${v('phone')}" placeholder="08xxxxxxxxxx" />`, { required: true })}
          ${field('Email', `<input type="email" name="email" value="${v('email') || ctx.profile?.email || ''}" />`)}
        </div>

        <h3 class="mt-24 mb-12">Pendidikan</h3>
        <div class="form-grid">
          ${field('Jenjang Pendidikan Terakhir', `<input name="education_level" value="${v('education_level')}" placeholder="contoh: D3 Keperawatan / S1 Kesehatan Masyarakat" />`, { required: true })}
          ${field('Jurusan', `<input name="major" value="${v('major')}" />`, { required: true })}
          ${field('Institusi', `<input name="institution" value="${v('institution')}" />`, { required: true })}
          ${field('Tahun Lulus', `<input type="number" name="graduation_year" value="${v('graduation_year')}" min="1970" max="2100" />`, { required: true })}
        </div>

        <h3 class="mt-24 mb-12">Profesi &amp; Pengalaman</h3>
        <div class="form-grid">
          ${field('Profesi / Jenis Tenaga Kesehatan', `<select name="profession">
              <option value="">- pilih -</option>
              ${['Dokter','Dokter Gigi','Perawat','Bidan','Apoteker','Ahli Gizi','Sanitarian','Ahli Farmasi','Refraksionis','Teknisi Laboratorium','Teknisi Radiologi','Tenaga Teknis Kefarmasian','Lainnya']
                .map((p) => `<option ${v('profession') === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>`, { required: true })}
          ${field('Nomor STR / SIP', `<input name="str_number" value="${v('str_number')}" />`, { help: 'Kosongkan bila tidak ber-str.' })}
          ${field('Masa Berlaku STR/SIP', `<input type="date" name="str_expiry_date" value="${v('str_expiry_date')}" />`)}
          ${field('Sertifikasi Pendukung', `<textarea name="certification">${v('certification')}</textarea>`, { help: 'Contoh: BHD, ANC, ACLS, sertifikat pelatihan lainnya.' })}
          ${field('Pengalaman Kerja', `<textarea name="work_experience" placeholder="Instansi/RS/FKTP - Jabatan - Periode">${v('work_experience')}</textarea>`)}
        </div>

        <div class="flex gap-12 mt-24 wrap">
          <button type="submit" class="btn btn-primary" id="bio-save">Simpan Biodata</button>
          <span class="autosave-note" id="autosave-note2">Perubahan tersimpan otomatis.</span>
        </div>
      </form>`;
    box.appendChild(card);

    const form = card.querySelector('#bio-form');
    const note = root.querySelector('#autosave-note');

    // AUTOSAVE: kirim hanya field yang valid minimal NIK; debounce
    const dirty = {};
    form.addEventListener('input', (e) => {
      if (e.target.name) dirty[e.target.name] = true;
      scheduleAutosave();
    });
    const scheduleAutosave = debounce(async () => {
      const filled = Object.keys(dirty).length;
      if (!filled) return;
      const data = readForm(form);
      // simpan hanya bila NIK valid 16 digit agar tidak membuat data rusak
      if (!/^\d{16}$/.test(data.nik || '')) { setNote('Isi NIK 16 digit untuk mengaktifkan autosave.', 'error'); return; }
      try {
        await doSave(data, false);
        setNote(`Tersimpan otomatis (${new Date().toLocaleTimeString('id-ID')})`, 'saved');
        for (const k of Object.keys(dirty)) delete dirty[k];
      } catch (e) { setNote('Gagal autosave: ' + e.message, 'error'); }
    }, CONFIG.BIODATA_AUTOSAVE_MS);

    function setNote(text, cls = '') {
      note.textContent = text;
      note.className = 'autosave-note ' + cls;
      const n2 = form.querySelector('#autosave-note2');
      if (n2) { n2.textContent = text; n2.className = 'autosave-note ' + cls; }
    }

    form.onsubmit = async (e) => {
      e.preventDefault();
      const data = readForm(form);
      const res = validate(data, SCHEMA);
      showFieldErrors(form, res.errors);
      if (!res.ok) { toast('Periksa kembali isian yang ditandai merah.', 'error'); return; }
      const btn = form.querySelector('#bio-save');
      setBtnLoading(btn, true);
      try {
        await doSave(data, true);
        toast('Biodata tersimpan.', 'success');
      } finally { setBtnLoading(btn, false); }
    };

    function readForm(f) {
      const data = {};
      f.querySelectorAll('input[name], select[name], textarea[name]').forEach((inp) => {
        data[inp.name] = inp.value.trim();
      });
      return data;
    }

    async function doSave(data, complete) {
      await saveBiodata({ ...data, id: ctx.userId });
      if (complete) {
        await markProfileComplete();
        await writeLog('save_biodata', 'applicant_biodata', ctx.userId);
      }
    }
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}
