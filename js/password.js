/**
 * SIREK - Ganti password mandiri.
 * Dipakai oleh: menu profil "Ganti Password" (opsional) dan layar wajib-ganti
 * setelah admin mereset password (must_change_password = true, tidak bisa ditutup).
 */
import { el, modal, field, toast, setBtnLoading, icon } from './ui.js';
import { rules, validate } from './validation.js';
import { changeOwnPassword } from './auth.js';

/** Modal ganti password (bisa ditutup). */
export function openChangePasswordModal(onDone) {
  const m = modal({
    title: 'Ganti Password',
    body: `
      <div class="col gap-8">
        ${field('Password Lama', `<input type="password" id="pw-old" autocomplete="current-password" />`, { required: true })}
        ${field('Password Baru', `<input type="password" id="pw-new" autocomplete="new-password" />`, { required: true, help: 'Minimal 8 karakter. Gunakan kombinasi huruf besar/kecil dan angka.' })}
        ${field('Ulangi Password Baru', `<input type="password" id="pw-new2" autocomplete="new-password" />`, { required: true })}
        <div id="pw-error"></div>
      </div>`,
    footer: `<button class="btn btn-ghost" data-cancel>Batal</button>
             <button class="btn btn-primary" id="pw-save">Simpan Password</button>`
  });

  m.root.querySelector('[data-cancel]').onclick = () => m.close();
  m.root.querySelector('#pw-save').onclick = async (e) => {
    const btn = e.currentTarget;
    const oldPw = m.root.querySelector('#pw-old').value;
    const newPw = m.root.querySelector('#pw-new').value;
    const newPw2 = m.root.querySelector('#pw-new2').value;
    const errBox = m.root.querySelector('#pw-error');
    errBox.innerHTML = '';

    const v = validate({ oldPw, newPw }, { oldPw: [rules.required], newPw: [rules.required, rules.password] });
    if (!v.ok) { errBox.innerHTML = `<div class="alert alert-danger">${Object.values(v.errors)[0]}</div>`; return; }
    if (newPw === oldPw) { errBox.innerHTML = '<div class="alert alert-danger">Password baru harus berbeda dari password lama.</div>'; return; }
    if (newPw !== newPw2) { errBox.innerHTML = '<div class="alert alert-danger">Ulangi password baru tidak sama.</div>'; return; }

    setBtnLoading(btn, true);
    try {
      await changeOwnPassword(oldPw, newPw);
      toast('Password berhasil diganti.', 'success');
      m.close();
      onDone?.();
    } catch (err) {
      errBox.innerHTML = `<div class="alert alert-danger">${err.message}</div>`;
      setBtnLoading(btn, false);
    }
  };
  return m;
}

/** Layar wajib ganti password (setelah reset oleh admin) - tidak bisa ditutup. */
export function renderForcedPasswordChange(container, onDone) {
  container.innerHTML = '';
  const wrap = el(`
    <div class="page">
      <div class="card" style="max-width:560px;margin:40px auto">
        <div class="card-body">
          <div class="alert alert-warn" style="margin-bottom:16px">${icon('alert')}
            <div><b>Wajib ganti password.</b> Password Anda baru saja direset oleh administrator.
            Untuk keamanan akun, Anda wajib mengganti password sebelum menggunakan SIREK.</div>
          </div>
          <h2 style="margin-top:0">Ganti Password Baru</h2>
          <div class="col gap-8" id="forced-pw-fields">
            ${field('Password Sementara', `<input type="password" id="fpw-old" autocomplete="current-password" />`, { required: true, help: 'Password sementara dari administrator (@sirek2026).' })}
            ${field('Password Baru', `<input type="password" id="fpw-new" autocomplete="new-password" />`, { required: true, help: 'Minimal 8 karakter.' })}
            ${field('Ulangi Password Baru', `<input type="password" id="fpw-new2" autocomplete="new-password" />`, { required: true })}
          </div>
          <div id="fpw-error" class="mb-8"></div>
          <button class="btn btn-primary btn-lg btn-block" id="fpw-save">${icon('shield')} Simpan Password Baru</button>
        </div>
      </div>
    </div>`);
  container.appendChild(wrap);

  wrap.querySelector('#fpw-save').onclick = async (e) => {
    const btn = e.currentTarget;
    const oldPw = wrap.querySelector('#fpw-old').value;
    const newPw = wrap.querySelector('#fpw-new').value;
    const newPw2 = wrap.querySelector('#fpw-new2').value;
    const errBox = wrap.querySelector('#fpw-error');
    errBox.innerHTML = '';

    const v = validate({ oldPw, newPw }, { oldPw: [rules.required], newPw: [rules.required, rules.password] });
    if (!v.ok) { errBox.innerHTML = `<div class="alert alert-danger">${Object.values(v.errors)[0]}</div>`; return; }
    if (newPw === oldPw) { errBox.innerHTML = '<div class="alert alert-danger">Password baru harus berbeda dari password sementara.</div>'; return; }
    if (newPw !== newPw2) { errBox.innerHTML = '<div class="alert alert-danger">Ulangi password baru tidak sama.</div>'; return; }

    setBtnLoading(btn, true);
    try {
      await changeOwnPassword(oldPw, newPw);
      toast('Password berhasil diganti. Selamat datang di SIREK!', 'success');
      onDone?.();
    } catch (err) {
      errBox.innerHTML = `<div class="alert alert-danger">${err.message}</div>`;
      setBtnLoading(btn, false);
    }
  };
}
