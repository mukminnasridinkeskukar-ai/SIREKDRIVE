/**
 * SIREK - Tes CBT pelamar: jadwal, mulai/lanjut sesi, runner bertimer,
 * autosave jawaban berkala, navigasi nomor soal, kirim & hasil.
 * Anti pengerjaan ganda dijaga server (start_cbt_session).
 */
import { pageHead, el, badge, emptyState, loading, errorState, confirmDialog, toast, infoList } from '../../ui.js';
import { myApplications } from '../../services/applications.js';
import * as api from '../../services/cbt.js';
import { CONFIG } from '../../config.js';
import { stageName } from '../../constants.js';
import { datetimeID, durationText } from '../../format.js';

let runnerTimers = [];

export async function render(root, ctx) {
  runnerTimers.forEach((t) => clearInterval(t));
  runnerTimers = [];

  root.appendChild(pageHead('Tes CBT',
    'Computer Based Test. Soal diacak; jawaban tersimpan otomatis; tes tidak dapat dikerjakan ulang setelah dikirim.'));
  const box = el('<div></div>');
  root.appendChild(box);
  box.appendChild(loading());

  try {
    const apps = await myApplications();
    const active = apps.filter((a) => a.status !== 'rejected' && a.current_stage >= 3);
    box.innerHTML = '';

    if (!apps.length) return box.appendChild(emptyState('monitor', 'Belum ada lamaran', 'Ajukan lamaran terlebih dahulu.'));
    if (!active.length) {
      return box.appendChild(emptyState('monitor', 'Tes CBT belum tersedia',
        'Tes CBT terbuka bagi pelamar yang telah lolos seleksi administrasi.'));
    }

    for (const app of active) {
      const card = el(`<div class="app-card"></div>`);
      box.appendChild(card);
      await renderAppCard(card, app);
    }
  } catch (e) {
    box.innerHTML = '';
    box.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}

async function renderAppCard(card, app) {
  card.innerHTML = `<div class="flex-between wrap mb-8"><h3>${app.formation_name} <span class="badge badge-teal">${app.participant_no}</span></h3>${badge(app.status)}</div>`;
  let info;
  try {
    info = await api.cbtInfo(app.id);
  } catch (e) {
    card.appendChild(el(`<div class="alert alert-danger">${e.message}</div>`));
    return;
  }

  // jadwal
  if (info.schedule) {
    card.appendChild(infoList([
      ['Jadwal CBT', `${datetimeID(info.schedule.start_at)} s/d ${datetimeID(info.schedule.end_at)}`],
      ['Bank Soal', info.bank?.name || '-'],
      ['Durasi', `${info.bank?.duration_minutes || '-'} menit`],
      ['Jumlah Soal', info.bank?.number_of_questions || '-'],
      ['Nilai Minimal Lulus', info.bank?.passing_score ?? '-']
    ]));
  } else {
    card.appendChild(el(`<div class="alert alert-warn">Jadwal CBT belum ditetapkan panitia.</div>`));
  }

  // hasil (jika sudah)
  if (info.result) {
    if (info.result.is_published) {
      card.appendChild(el(`<div class="alert alert-success"><b>Nilai CBT Anda: ${info.result.score}</b> (benar ${info.result.correct_count} dari ${info.result.total_questions} soal)</div>`));
    } else {
      card.appendChild(el(`<div class="alert alert-info">Jawaban Anda sudah terkirim dan dinilai otomatis. Nilai akan tampil setelah dipublikasi panitia.</div>`));
    }
    return;
  }

  // sesi berjalan atau mulai baru
  const actions = el('<div class="flex gap-12 mt-16 wrap"></div>');
  card.appendChild(actions);
  const canWork = info.eligible && info.schedule && new Date(info.schedule.start_at) <= new Date(info.server_now) && new Date(info.server_now) <= new Date(info.schedule.end_at);
  if (info.session && info.session.status === 'ongoing') {
    const btn = el('<button class="btn btn-primary">Lanjutkan Tes</button>');
    btn.onclick = () => openRunner(app, info.session);
    actions.appendChild(btn);
    if (info.session.expired) {
      actions.appendChild(el('<span class="small red-text">Waktu sudah habis - tekan Lanjutkan lalu Kirim Jawaban.</span>'));
    }
  } else if (canWork) {
    const btn = el('<button class="btn btn-primary">Mulai Tes</button>');
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const sess = await api.startSession(app.id);
        openRunner(app, sess);
      } catch (e) { toast(e.message, 'error', 5000); btn.disabled = false; }
    };
    actions.appendChild(btn);
  } else if (info.schedule) {
    actions.appendChild(el('<span class="small muted">Tombol tes aktif hanya pada rentang jadwal pelaksanaan.</span>'));
  } else {
    actions.appendChild(el('<span class="small muted">Menunggu penugasan bank soal oleh panitia.</span>'));
  }
}

/* ---------------- runner ---------------- */
async function openRunner(app, session) {
  const view = document.getElementById('view');
  runnerTimers.forEach((t) => clearInterval(t));
  runnerTimers = [];

  view.innerHTML = '';
  const wrap = el('<div class="page"></div>');
  view.appendChild(wrap);

  wrap.appendChild(el(`<div class="flex-between wrap mb-12">
    <div><h1>Tes CBT - ${app.formation_name}</h1><div class="subtitle muted small">Nomor peserta ${app.participant_no}</div></div>
    <div class="cbt-timer" id="cbt-timer">--:--:--</div>
  </div>`));

  const layout = el('<div class="cbt-layout"><div id="cbt-main"></div><div id="cbt-side"></div></div>');
  wrap.appendChild(layout);
  const main = layout.querySelector('#cbt-main');
  const side = layout.querySelector('#cbt-side');

  const card = el('<div class="card question-card"></div>');
  main.appendChild(card);
  card.appendChild(loading('Menyiapkan soal…'));

  try {
    const questions = await api.getQuestions(session.id);
    const saved = await api.savedAnswers(session.id);
    const answers = {}; // qid -> {option_id, flagged}
    saved.forEach((a) => { answers[a.question_id] = { option_id: a.option_id, flagged: a.is_flagged }; });

    card.innerHTML = `
      <div class="flex-between mb-12">
        <div class="q-number">Soal <b id="q-cur">1</b> dari ${questions.length}</div>
        <div class="flex gap-8">
          <button class="btn btn-outline btn-sm" id="q-flag">Tandai Soal</button>
        </div>
      </div>
      <div class="q-text" id="q-text"></div>
      <div class="q-options" id="q-opts"></div>
      <div class="flex-between mt-24 wrap">
        <button class="btn btn-outline" id="q-prev">${'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>'} Sebelumnya</button>
        <div class="flex gap-8">
          <button class="btn btn-outline" id="q-next">Berikutnya <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg></button>
          <button class="btn btn-teal" id="q-submit">Kirim Jawaban</button>
        </div>
      </div>`;

    // navigasi grid
    side.innerHTML = `
      <div class="card"><div class="card-head"><h3>Navigasi Soal</h3></div><div class="card-body">
        <div class="q-nav-grid" id="q-nav"></div>
        <div class="small muted mt-12">Terjawab: <b id="answered-count">0</b>/${questions.length}</div>
        <div class="mt-8 small muted"><span class="badge badge-teal">Terjawab</span> <span class="badge badge-gray">Kosong</span> titik oranye = ditandai</div>
      </div></div>`;
    const nav = side.querySelector('#q-nav');

    let idx = 0;
    const pendingSaves = new Set();

    function renderNav() {
      nav.innerHTML = questions.map((q, i) => {
        const a = answers[q.id];
        const cls = ['q-nav-btn'];
        if (a?.option_id) cls.push('answered');
        if (a?.flagged) cls.push('flagged');
        if (i === idx) cls.push('current');
        return `<button class="${cls.join(' ')}" data-i="${i}">${i + 1}</button>`;
      }).join('');
      nav.querySelectorAll('button').forEach((b) => { b.onclick = () => { idx = Number(b.dataset.i); renderQuestion(); }; });
      side.querySelector('#answered-count').textContent = Object.values(answers).filter((a) => a.option_id).length;
    }

    function renderQuestion() {
      const q = questions[idx];
      card.querySelector('#q-cur').textContent = idx + 1;
      card.querySelector('#q-text').textContent = `${idx + 1}. ${q.question_text}`;
      const opts = card.querySelector('#q-opts');
      opts.innerHTML = '';
      const keys = ['A', 'B', 'C', 'D', 'E'];
      q.options.forEach((o, i) => {
        const opt = el(`<div class="q-opt ${answers[q.id]?.option_id === o.id ? 'selected' : ''}">
          <span class="opt-key">${keys[i]}</span><span>${o.option_text}</span></div>`);
        opt.onclick = () => {
          answers[q.id] = { ...(answers[q.id] || {}), option_id: o.id };
          renderQuestion();
          renderNav();
          // simpan segera + jadwal autosave berkala
          saveAnswerNow(q.id);
        };
        opts.appendChild(opt);
      });
      const flagBtn = card.querySelector('#q-flag');
      flagBtn.textContent = answers[q.id]?.flagged ? 'Batal Tandai' : 'Tandai Soal';
    }

    async function saveAnswerNow(qid) {
      const q = questions.find((x) => x.id === qid);
      const a = answers[qid];
      if (!a?.option_id) return;
      try {
        await api.saveAnswer(session.id, qid, a.option_id, !!a.flagged);
        pendingSaves.delete(qid);
      } catch (e) {
        pendingSaves.add(qid);
        if (/Waktu tes sudah habis/.test(e.message)) { autoSubmit(); }
      }
    }

    // autosave berkala untuk jawaban yang gagal / flag
    const autosaveTimer = setInterval(() => {
      pendingSaves.forEach((qid) => saveAnswerNow(qid));
    }, CONFIG.CBT_AUTOSAVE_SECONDS * 1000);
    runnerTimers.push(autosaveTimer);

    card.querySelector('#q-prev').onclick = () => { if (idx > 0) { idx--; renderQuestion(); renderNav(); } };
    card.querySelector('#q-next').onclick = () => { if (idx < questions.length - 1) { idx++; renderQuestion(); renderNav(); } };
    card.querySelector('#q-flag').onclick = async () => {
      const q = questions[idx];
      const cur = !answers[q.id]?.flagged;
      answers[q.id] = { ...(answers[q.id] || {}), flagged: cur };
      try { await api.flagQuestion(session.id, q.id, cur); } catch { pendingSaves.add(q.id); }
      renderQuestion(); renderNav();
    };
    card.querySelector('#q-submit').onclick = submitConfirm;

    // timer (dihitung dari expires_at server)
    const timerEl = wrap.querySelector('#cbt-timer');
    const serverNow = new Date(info_serverNowFallback(session)).getTime();
    const clientNow = Date.now();
    const offset = serverNow - clientNow;
    const expires = new Date(session.expires_at).getTime();

    function tick() {
      const remain = expires - (Date.now() + offset);
      if (remain <= 0) {
        timerEl.textContent = 'WAKTU HABIS';
        timerEl.classList.add('warn');
        autoSubmit();
        return;
      }
      timerEl.textContent = durationText(remain);
      if (remain < 5 * 60 * 1000) timerEl.classList.add('warn');
    }
    tick();
    const t = setInterval(tick, 1000);
    runnerTimers.push(t);

    async function submitConfirm() {
      const unanswered = questions.length - Object.values(answers).filter((a) => a.option_id).length;
      const ok = await confirmDialog({
        title: 'Kirim Jawaban CBT?',
        message: unanswered
          ? `Masih ada <b>${unanswered} soal belum terjawab</b>. Setelah dikirim, tes <b>tidak dapat dikerjakan ulang</b>.`
          : 'Semua soal telah terjawab. Setelah dikirim, tes <b>tidak dapat dikerjakan ulang</b>.',
        okText: 'Ya, Kirim Jawaban',
        danger: unanswered > 0
      });
      if (ok) doSubmit();
    }

    async function autoSubmit() {
      runnerTimers.forEach((t) => clearInterval(t));
      runnerTimers = [];
      try {
        const res = await api.submitSession(session.id);
        showDone(res);
      } catch (e) {
        if (/sudah pernah dikirim/.test(e.message)) { toast('Jawaban Anda sudah terkirim.', 'info'); render(root, ctx); }
        else toast(e.message, 'error', 6000);
      }
    }

    async function doSubmit() {
      runnerTimers.forEach((t) => clearInterval(t));
      runnerTimers = [];
      try {
        const res = await api.submitSession(session.id);
        showDone(res);
      } catch (e) { toast(e.message, 'error', 6000); }
    }

    function showDone(res) {
      view.innerHTML = '';
      const w = el('<div class="page"></div>');
      w.appendChild(el(`<div class="card"><div class="card-body text-center" style="padding:40px 20px">
        <h1>Jawaban Terkirim</h1>
        <p class="muted mt-8">Jawaban CBT Anda berhasil dikirim dan dinilai otomatis di server.</p>
        ${res?.score != null ? `<div class="stat-value" style="font-size:34px;color:var(--teal-600)">${res.score}</div>
        <div class="muted small">Benar ${res.correct_count} dari ${res.total_questions} soal &bull; Nilai resmi tampil setelah dipublikasi panitia.</div>` : ''}
        <div class="mt-16"><a class="btn btn-primary" href="#/cbt">Kembali ke Halaman CBT</a></div>
      </div></div>`));
      view.appendChild(w);
    }

    renderNav();
    renderQuestion();
  } catch (e) {
    card.innerHTML = '';
    card.appendChild(errorState(e.message, () => render(root, ctx)));
  }
}

function info_serverNowFallback(session) {
  return session.started_at || new Date().toISOString();
}
