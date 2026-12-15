/**
 * SIREK - Halaman login & registrasi (index.html).
 */
import { CONFIG, isConfigured } from './config.js';
import { login, register, loadProfile, requestPasswordReset } from './auth.js';
import { toast } from './ui.js';
import { rules, validate } from './validation.js';

const $ = (sel) => document.querySelector(sel);

if (!isConfigured()) {
  $('#setup-warning').innerHTML = `
    <div class="setup-box mb-16">
      <b>Mode pratinjau:</b> konfigurasi Supabase belum diisi di <code>js/config.js</code>.
      Isi <code>SUPABASE_URL</code> dan <code>SUPABASE_ANON_KEY</code> agar sistem dapat digunakan.
    </div>`;
  $('#form-login [name="email"]').disabled = true;
  $('#form-login [name="password"]').disabled = true;
  $('#btn-login').disabled = true;
  $('#btn-register').disabled = true;
}

// jika sudah login -> langsung app
if (isConfigured()) {
  (async () => {
    const { supabase } = await import('./supabase.js');
    const { data } = await supabase().auth.getSession();
    if (data.session) {
      const profile = await loadProfile();
      if (profile?.is_active) window.location.replace('./app.html');
    }
  })();
}

/* ---------- tab ---------- */
$('#tab-login').onclick = () => switchTab('login');
$('#tab-register').onclick = () => switchTab('register');
function switchTab(t) {
  $('#tab-login').classList.toggle('active', t === 'login');
  $('#tab-register').classList.toggle('active', t === 'register');
  $('#form-login').classList.toggle('hidden', t !== 'login');
  $('#form-register').classList.toggle('hidden', t !== 'register');
}

function showErr(sel, msg) { $(sel).innerHTML = `<div class="alert alert-danger">${msg}</div>`; }
function clearErr(sel) { $(sel).innerHTML = ''; }
function btnLoading(btn, on) {
  btn.disabled = on;
  if (on) { btn.dataset.orig = btn.textContent; btn.classList.add('loading'); btn.textContent = 'Menyimpan…'; }
  else { btn.classList.remove('loading'); btn.textContent = btn.dataset.orig || btn.textContent; }
}

/* ---------- lupa password ---------- */
$('#forgot-link').onclick = async (e) => {
  e.preventDefault();
  if (!isConfigured()) return toast('Konfigurasi belum diisi.', 'warn');
  const email = $('#form-login [name="email"]').value.trim();
  if (!email) return toast('Isi email terlebih dahulu.', 'warn');
  try {
    await requestPasswordReset(email);
    toast('Link reset password dikirim ke email Anda.', 'success');
  } catch (err) { showErr('#login-error', err.message); }
};

/* ---------- login ---------- */
$('#form-login').onsubmit = async (e) => {
  e.preventDefault();
  if (!isConfigured()) return;
  clearErr('#login-error');
  const email = $('#form-login [name="email"]').value.trim();
  const password = $('#form-login [name="password"]').value;
  const v = validate({ email, password }, {
    email: [rules.required, rules.email],
    password: [rules.required]
  });
  if (!v.ok) { showErr('#login-error', Object.values(v.errors)[0]); return; }
  const btn = $('#btn-login');
  btnLoading(btn, true);
  try {
    await login(email, password);
    window.location.href = './app.html';
  } catch (err) {
    showErr('#login-error', err.message);
    btnLoading(btn, false);
  }
};

/* ---------- register ---------- */
$('#form-register').onsubmit = async (e) => {
  e.preventDefault();
  if (!isConfigured()) return;
  clearErr('#register-error');
  const data = {
    full_name: $('#form-register [name="full_name"]').value.trim(),
    email: $('#form-register [name="email"]').value.trim(),
    phone: $('#form-register [name="phone"]').value.trim(),
    password: $('#form-register [name="password"]').value,
    password2: $('#form-register [name="password2"]').value
  };
  const v = validate(data, {
    full_name: [rules.required],
    email: [rules.required, rules.email],
    phone: [rules.required, rules.phone],
    password: [rules.required, rules.password]
  });
  if (!v.ok) { showErr('#register-error', Object.values(v.errors)[0]); return; }
  if (data.password !== data.password2) { showErr('#register-error', 'Ulangi password tidak sama.'); return; }
  const btn = $('#btn-register');
  btnLoading(btn, true);
  try {
    const out = await register(data.email, data.password, data.full_name, data.phone);
    if (out?.user && !out.session) {
      toast('Akun dibuat. Silakan cek email untuk verifikasi, lalu masuk.', 'success', 6000);
      switchTab('login');
      $('#form-login [name="email"]').value = data.email;
      btnLoading(btn, false);
    } else {
      toast('Akun berhasil dibuat.', 'success');
      await login(data.email, data.password);
      window.location.href = './app.html';
    }
  } catch (err) {
    showErr('#register-error', err.message);
    btnLoading(btn, false);
  }
};
