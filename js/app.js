import { CONFIG } from './config.js';
import { LESSONS } from './lessons/index.js';
import { PLAN } from './plan.js';
import { ERROR_HINTS, buildInjection } from './engine.js';

// ================= утилиты =================
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');

function toast(text, ms = 2500) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, ms);
}
function loader(on, text) {
  $('#loader').hidden = !on;
  if (text) $('#loader-text').textContent = text;
}

// ================= прогресс ученика =================
const STORE_KEY = 'sqltrainer:v1';
const store = {
  data: (() => {
    try { return { student: '', tasks: {}, drafts: {}, unlocked: [], ...JSON.parse(localStorage.getItem(STORE_KEY) || '{}') }; }
    catch (e) { return { student: '', tasks: {}, drafts: {}, unlocked: [] }; }
  })(),
  save() { localStorage.setItem(STORE_KEY, JSON.stringify(this.data)); },
};

// режим учителя: ?teacher включает, ?student выключает
(() => {
  const q = new URLSearchParams(location.search);
  if (q.has('teacher')) localStorage.setItem('sqltrainer:teacher', '1');
  if (q.has('student')) localStorage.removeItem('sqltrainer:teacher');
})();
const TEACHER = localStorage.getItem('sqltrainer:teacher') === '1';

const taskKey = (lesson, task) => `${lesson.id}/${task.id}`;
const rec = (lesson, task) => store.data.tasks[taskKey(lesson, task)];
function ensureRec(lesson, task) {
  const k = taskKey(lesson, task);
  if (!store.data.tasks[k]) store.data.tasks[k] = { solved: false, points: 0, attempts: 0, hint: false };
  return store.data.tasks[k];
}

function gradeOf(pct) {
  for (const [from, g] of CONFIG.grades) if (pct >= from) return g;
  return 2;
}
function lessonScore(lesson) {
  let pts = 0, solved = 0, attempted = 0;
  for (const t of lesson.tasks) {
    const r = rec(lesson, t);
    if (r && r.attempts) attempted++;
    if (r && r.solved) { solved++; pts += r.points; }
  }
  const max = lesson.tasks.length;
  const pct = max ? (pts / max) * 100 : 0;
  return { pts, max, pct, solved, attempted, grade: attempted ? gradeOf(pct) : null };
}
const fmtPts = (x) => (Math.round(x * 100) / 100).toString().replace('.', ',');

function isOpen(lesson) {
  return TEACHER || !CONFIG.lockLessons || CONFIG.openLessons.includes(lesson.id) || store.data.unlocked.includes(lesson.id);
}

// ================= база данных в Web Worker =================
let SEED = '';

class DbClient {
  constructor(name) {
    this.name = name;
    this.worker = null;
    this.seq = 0;
    this.pending = new Map();
    this.ready = null;
    this.queue = Promise.resolve();
    this.setup = { setup: '', taskSetup: '' };
  }
  start() {
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      clearTimeout(p.timer);
      this.pending.delete(e.data.id);
      e.data.ok ? p.resolve(e.data.result) : p.reject(new Error(e.data.error));
    };
    this.worker.onerror = (e) => console.error(this.name, e);
    this.ready = this.post('init', { seed: SEED, ...this.setup }, 120000);
    return this.ready;
  }
  post(cmd, args, timeout) {
    return new Promise((resolve, reject) => {
      const id = ++this.seq;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.restart();
        const err = new Error('Запрос выполнялся слишком долго и был остановлен. База перезапущена и сброшена к исходному состоянию.');
        err.timeout = true;
        reject(err);
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.worker.postMessage({ id, cmd, args });
    });
  }
  restart() {
    if (this.worker) this.worker.terminate();
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error('База перезапущена')); }
    this.pending.clear();
    this.worker = null;
    this.start().catch(() => {});
  }
  // все операции выполняются строго по очереди
  exec(cmd, args, timeout = CONFIG.runTimeoutMs) {
    const job = this.queue.then(async () => {
      if (!this.worker) this.start();
      await this.ready;
      return this.post(cmd, args, timeout);
    });
    this.queue = job.catch(() => {});
    return job;
  }
  async reset(setup = '', taskSetup = '') {
    this.setup = { setup, taskSetup };
    return this.exec('reset', this.setup, 60000);
  }
}

const sandbox = new DbClient('sandbox');
const checker = new DbClient('checker');
let sandboxSetupKey = null; // какая подготовка сейчас в песочнице

async function prepareSandbox(setup, taskSetup, force = false) {
  const key = (setup || '') + '\u0000' + (taskSetup || '');
  if (!force && key === sandboxSetupKey) return false;
  const big = /generate_series/.test(setup || '');
  if (big) loader(true, 'Готовим базу для урока…');
  try {
    await sandbox.reset(setup, taskSetup);
    sandboxSetupKey = key;
  } finally { loader(false); }
  return true;
}

// ================= редактор =================
function makeEditor(host, value, { onRun, onCheck, onChange } = {}) {
  if (!window.CodeMirror) {
    const ta = document.createElement('textarea');
    ta.className = 'plain-editor';
    ta.value = value;
    host.appendChild(ta);
    ta.addEventListener('input', () => onChange && onChange(ta.value));
    ta.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); e.shiftKey ? onCheck && onCheck() : onRun && onRun(); }
    });
    return { getValue: () => ta.value, setValue: (v) => { ta.value = v; }, getSelection: () => ta.value.slice(ta.selectionStart, ta.selectionEnd), insert: (t) => { ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end'); ta.focus(); }, focus: () => ta.focus() };
  }
  const cm = window.CodeMirror(host, {
    value,
    mode: 'text/x-pgsql',
    lineNumbers: true,
    matchBrackets: true,
    indentUnit: 4,
    tabSize: 4,
    lineWrapping: true,
    extraKeys: {
      'Ctrl-Enter': () => onRun && onRun(),
      'Cmd-Enter': () => onRun && onRun(),
      'Shift-Ctrl-Enter': () => onCheck && onCheck(),
      'Shift-Cmd-Enter': () => onCheck && onCheck(),
      Tab: (c) => c.replaceSelection('    '),
    },
  });
  cm.on('change', () => onChange && onChange(cm.getValue()));
  setTimeout(() => cm.refresh(), 0);
  return {
    getValue: () => cm.getValue(),
    setValue: (v) => cm.setValue(v),
    getSelection: () => cm.getSelection(),
    insert: (t) => { cm.replaceSelection(t); cm.focus(); },
    focus: () => cm.focus(),
  };
}

// ================= вывод результатов =================
const TX_LABEL = {
  idle: ['tx-idle', 'Autocommit', 'Каждая команда фиксируется сразу'],
  transaction: ['tx-open', 'Открыта транзакция', 'Изменения не сохранены, пока не выполнишь COMMIT (или ROLLBACK для отмены)'],
  aborted: ['tx-aborted', 'Транзакция прервана (ABORTED)', 'После ошибки все команды игнорируются. Выполни ROLLBACK или ROLLBACK TO точки сохранения'],
};
function txBadge(tx) {
  const [cls, label, title] = TX_LABEL[tx] || TX_LABEL.idle;
  return `<span class="tx ${cls}" title="${esc(title)}">● ${label}</span>`;
}

function fmtCell(v) {
  if (v === null || v === undefined) return '<span class="null">NULL</span>';
  if (v instanceof Date) return esc(v.toISOString().replace('T', ' ').replace(/\.000Z$|Z$/, ''));
  if (typeof v === 'object') return esc(JSON.stringify(v));
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return esc(v);
}
const NUM_TYPES = new Set([20, 21, 23, 26, 700, 701, 1700]);

function lineOf(sql, pos) {
  if (!pos) return null;
  return sql.slice(0, pos - 1).split('\n').length;
}

function renderRun(run, { title } = {}) {
  if (!run) return '';
  const parts = [];
  if (title) parts.push(`<div class="run-title">${esc(title)}</div>`);
  if (!run.results.length) parts.push('<div class="res-info">Пустой запрос — нечего выполнять.</div>');
  run.results.forEach((r, i) => {
    const head = run.results.length > 1 ? `<span class="stmt-n">#${i + 1}</span> ` : '';
    const snippet = `<code class="stmt-sql">${esc(r.sql.replace(/\s+/g, ' ').slice(0, 90))}${r.sql.length > 90 ? '…' : ''}</code>`;
    if (!r.ok) {
      const hint = ERROR_HINTS[r.code];
      const line = lineOf(r.sql, r.position);
      parts.push(`<div class="res res-error">
        <div class="res-head">${head}❌ Ошибка ${r.code ? `<span class="code">${esc(r.code)}</span>` : ''} ${snippet}</div>
        <div class="err-msg">${esc(r.error)}${line ? ` <span class="muted">(строка ${line} этого оператора)</span>` : ''}</div>
        ${r.detail ? `<div class="err-detail">${esc(r.detail)}</div>` : ''}
        ${hint ? `<div class="err-hint">💡 ${esc(hint)}</div>` : ''}
      </div>`);
      return;
    }
    const note = r.note ? `<div class="res-note">⚠️ ${esc(r.note)}</div>` : '';
    if (r.fields && r.fields.length) {
      const isPlan = r.fields.length === 1 && r.fields[0].name === 'QUERY PLAN';
      if (isPlan) {
        parts.push(`<div class="res"><div class="res-head">${head}${snippet} <span class="muted">план запроса</span></div><pre class="plan">${esc(r.rows.map((x) => x[0]).join('\n'))}</pre></div>`);
        return;
      }
      const LIMIT = 500;
      const rows = r.rows.slice(0, LIMIT);
      const num = r.fields.map((f) => NUM_TYPES.has(f.dataTypeID));
      parts.push(`<div class="res">
        <div class="res-head">${head}${snippet} <span class="muted">${r.rows.length} ${plural(r.rows.length, 'строка', 'строки', 'строк')} · ${Math.round(r.ms)} мс</span></div>
        <div class="table-wrap"><table class="grid"><thead><tr><th class="rn"></th>${r.fields.map((f) => `<th>${esc(f.name)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((row, ri) => `<tr><td class="rn">${ri + 1}</td>${row.map((v, ci) => `<td class="${num[ci] ? 'num' : ''}">${fmtCell(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        ${r.rows.length > LIMIT ? `<div class="muted">Показаны первые ${LIMIT} строк.</div>` : ''}${note}
      </div>`);
    } else {
      const cmd = r.command || 'OK';
      const affected = /INSERT|UPDATE|DELETE|MERGE/.test(cmd) ? ` · затронуто строк: <b>${r.affectedRows}</b>` : '';
      parts.push(`<div class="res res-cmd"><div class="res-head">${head}✅ <b>${esc(cmd)}</b>${affected} ${snippet}</div>${note}</div>`);
    }
  });
  if (run.statements > run.results.length) {
    parts.push(`<div class="res-info">Выполнение остановлено на ошибке: не выполнено операторов — ${run.statements - run.results.length}.</div>`);
  }
  return parts.join('');
}

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

// ================= панель схемы =================
async function renderSchemaPanel(host, editor) {
  if (!host) return;
  try {
    const rows = await sandbox.exec('schema', {});
    const tables = new Map();
    for (const [t, c, type, kind] of rows) {
      if (!tables.has(t)) tables.set(t, { kind, cols: [] });
      tables.get(t).cols.push([c, type]);
    }
    host.innerHTML = `<div class="schema-title">Схема базы <span class="muted">(клик — вставить имя)</span></div>` +
      [...tables].map(([t, info]) => `
      <details class="schema-table" ${['users', 'games', 'genres', 'game_genres', 'orders'].includes(t) || info.kind === 'VIEW' ? 'open' : ''}>
        <summary><span class="ins" data-ins="${esc(t)}">${esc(t)}</span>${info.kind === 'VIEW' ? ' <span class="tag">VIEW</span>' : ''}</summary>
        <ul>${info.cols.map(([c, type]) => `<li><span class="ins" data-ins="${esc(c)}">${esc(c)}</span> <span class="type">${esc(shortType(type))}</span></li>`).join('')}</ul>
      </details>`).join('');
    host.querySelectorAll('[data-ins]').forEach((el) => el.addEventListener('click', (e) => {
      e.preventDefault();
      if (editor) editor.insert(el.dataset.ins);
    }));
  } catch (e) {
    host.innerHTML = `<div class="muted">Схема недоступна: ${esc(e.message)}</div>`;
  }
}
function shortType(t) {
  return t.replace('character varying', 'varchar').replace('timestamp without time zone', 'timestamp').replace('timestamp with time zone', 'timestamptz');
}

// ================= маршрутизация =================
function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === (parts[0] || 'home') || (parts[0] === 'lesson' && a.dataset.nav === 'home')));
  window.scrollTo(0, 0);
  if (parts[0] === 'lesson') return renderLesson(parts[1], parts[2]);
  if (parts[0] === 'sandbox') return renderSandbox();
  if (parts[0] === 'report') return renderReport();
  if (parts[0] === 'schema') return renderSchemaPage();
  return renderHome();
}

function updateHeader() {
  $('#brand-title').textContent = CONFIG.courseTitle;
  $('#student-name').textContent = store.data.student ? '👤 ' + store.data.student : '';
  $('#teacher-badge').hidden = !TEACHER;
}

// ================= главная =================
function kindBadge(lesson) {
  if (lesson.kind === 'review') return '<span class="kind kind-review">повторение</span>';
  if (lesson.kind === 'exam') return '<span class="kind kind-exam">контрольная</span>';
  return '<span class="kind kind-new">новая тема</span>';
}
function gradeBadge(g) {
  return g ? `<span class="grade grade-${g}">${g}</span>` : '';
}

function renderHome() {
  const d = store.data;
  app.innerHTML = `
  <section class="home">
    <div class="hero">
      <div>
        <h1>${esc(CONFIG.courseTitle)}</h1>
        <p>Настоящий PostgreSQL прямо в браузере. Пиши запросы к учебной базе <b>game_shop</b>, запускай их и сразу получай проверку и оценку.</p>
        <p class="muted">Ничего устанавливать не нужно. Прогресс сохраняется в этом браузере.</p>
      </div>
      <form class="name-form" id="name-form">
        <label>Как тебя зовут?</label>
        <div class="row"><input id="name-input" value="${esc(d.student)}" placeholder="Имя и фамилия" maxlength="60"><button class="btn">Сохранить</button></div>
      </form>
    </div>
    ${TEACHER ? teacherPanel() : ''}
    <h2>Уроки</h2>
    <div class="cards">
      ${LESSONS.map((l, i) => lessonCard(l, i)).join('')}
    </div>
    <h2>План занятий</h2>
    <div class="plan">
      ${PLAN.map((p) => `<div class="plan-row ${p.done ? 'done' : ''}">
        <div class="plan-n">${esc(p.n)}</div>
        <div><b>${esc(p.title)}</b><div class="muted">${p.desc}</div></div>
      </div>`).join('')}
    </div>
  </section>`;

  $('#name-form').addEventListener('submit', (e) => {
    e.preventDefault();
    d.student = $('#name-input').value.trim();
    store.save();
    updateHeader();
    toast('Сохранено');
  });
  app.querySelectorAll('.unlock-form').forEach((f) => f.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = f.dataset.id;
    const code = f.querySelector('input').value.trim().toLowerCase();
    if (code && code === String(CONFIG.unlockCodes[id] || '').toLowerCase()) {
      if (!d.unlocked.includes(id)) d.unlocked.push(id);
      store.save();
      toast('Урок открыт!');
      renderHome();
    } else {
      toast('Неверный код');
    }
  }));
  app.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => {
    navigator.clipboard.writeText(b.dataset.copy).then(() => toast('Ссылка скопирована'));
  }));
}

function lessonCard(l, i) {
  const s = lessonScore(l);
  const open = isOpen(l);
  const pct = Math.round((s.solved / s.max) * 100);
  return `<div class="card ${open ? '' : 'locked'}">
    <div class="card-top"><span class="num">${i + 1}</span>${kindBadge(l)}${gradeBadge(s.grade)}</div>
    <h3>${open ? `<a href="#/lesson/${l.id}">${esc(l.title)}</a>` : esc(l.title)}</h3>
    <div class="muted small">${esc(l.short)}</div>
    ${open ? `<div class="progress"><div style="width:${pct}%"></div></div>
      <div class="small muted">Решено ${s.solved} из ${s.max}${s.attempted ? ` · баллы ${fmtPts(s.pts)}/${s.max}` : ''}</div>`
    : `<form class="unlock-form" data-id="${l.id}"><span>🔒</span><input placeholder="код от учителя"><button class="btn small">Открыть</button></form>`}
    ${TEACHER ? `<div class="small teacher-line">код: <code>${esc(CONFIG.unlockCodes[l.id] || '— открыт всегда')}</code></div>` : ''}
  </div>`;
}

function teacherPanel() {
  const base = location.href.split('#')[0].split('?')[0];
  return `<div class="teacher-panel">
    <b>Режим учителя.</b> Все уроки открыты, видны эталонные решения и коды. Выключить: <code>?student</code> в адресе.
    <div class="small">Ссылка на урок для ученика: ${LESSONS.map((l, i) => `<button class="link" data-copy="${esc(base + '#/lesson/' + l.id)}">${i + 1}</button>`).join(' ')}</div>
  </div>`;
}

// ================= урок =================
async function renderLesson(lessonId, part) {
  const lesson = LESSONS.find((l) => l.id === lessonId);
  if (!lesson) { location.hash = '#/'; return; }
  if (!isOpen(lesson)) {
    app.innerHTML = `<section class="narrow"><h1>🔒 ${esc(lesson.title)}</h1><p>Этот урок ещё закрыт. Введи код от учителя на <a href="#/">главной</a>.</p></section>`;
    return;
  }
  const idx = part === undefined || part === 'theory' ? -1 : Math.max(0, Math.min(lesson.tasks.length - 1, Number(part) - 1));
  const lessonNum = LESSONS.indexOf(lesson) + 1;
  const s = lessonScore(lesson);

  app.innerHTML = `
  <div class="lesson-layout">
    <aside class="sidebar">
      <a class="back" href="#/">← Все уроки</a>
      <div class="lesson-head"><span class="muted">Урок ${lessonNum}</span><h2>${esc(lesson.title)}</h2></div>
      <div class="score">Баллы: <b>${fmtPts(s.pts)}</b> / ${s.max} ${gradeBadge(s.grade)}</div>
      <nav class="task-list">
        <a href="#/lesson/${lesson.id}/theory" class="${idx === -1 ? 'active' : ''}">📖 Теория</a>
        ${lesson.tasks.map((t, i) => {
          const r = rec(lesson, t);
          const icon = r && r.solved ? (r.points < 1 ? '◐' : '✔') : (r && r.attempts ? '✘' : '○');
          const cls = r && r.solved ? 'solved' : (r && r.attempts ? 'tried' : '');
          return `<a href="#/lesson/${lesson.id}/${i + 1}" class="${cls} ${idx === i ? 'active' : ''}"><span class="ic">${icon}</span> ${i + 1}. ${esc(t.title)}${t.type === 'quiz' ? ' <span class="tag">тест</span>' : ''}</a>`;
        }).join('')}
      </nav>
      <button class="btn ghost small" id="lesson-report">📋 Отчёт по уроку</button>
    </aside>
    <section class="content" id="content"></section>
    <aside class="schema-panel" id="schema"></aside>
  </div>`;

  $('#lesson-report').addEventListener('click', () => copyReport([lesson]));

  const content = $('#content');
  const task = idx >= 0 ? lesson.tasks[idx] : null;

  // подготовка песочницы (урок может добавлять таблицы, задание — объекты)
  try {
    const changed = await prepareSandbox(lesson.setup, task && task.setup);
    if (changed && task && task.setup) toast('База подготовлена для этого задания');
  } catch (e) { toast('Ошибка базы: ' + e.message, 5000); }

  if (!task) {
    content.innerHTML = `<article class="theory"><h1>${esc(lesson.title)}</h1>${lesson.theory}
      <div class="nav-btns"><span></span><a class="btn" href="#/lesson/${lesson.id}/1">К заданиям →</a></div></article>`;
    renderSchemaPanel($('#schema'));
    return;
  }
  renderTask(lesson, idx, content);
}

function renderTask(lesson, idx, content) {
  const task = lesson.tasks[idx];
  const key = taskKey(lesson, task);
  const type = task.type || 'sql';
  const r = rec(lesson, task);
  const prev = idx > 0 ? `<a class="btn ghost" href="#/lesson/${lesson.id}/${idx}">← Назад</a>` : '<span></span>';
  const next = idx < lesson.tasks.length - 1 ? `<a class="btn ghost" href="#/lesson/${lesson.id}/${idx + 2}">Дальше →</a>` : `<a class="btn ghost" href="#/">К урокам</a>`;
  const status = r && r.solved ? `<span class="status ok">✔ решено${r.points < 1 ? ` (${fmtPts(r.points)} балла)` : ''}</span>` : (r && r.attempts ? `<span class="status bad">попыток: ${r.attempts}</span>` : '');
  const hintAllowed = task.hint && !lesson.noHints;

  let body = '';
  if (type === 'quiz') {
    const multi = Array.isArray(task.answer);
    body = `<form class="quiz" id="quiz">
      ${multi ? '<div class="muted small">Можно выбрать несколько вариантов</div>' : ''}
      ${task.options.map((o, i) => `<label class="opt"><input type="${multi ? 'checkbox' : 'radio'}" name="q" value="${i}"> <span>${o.includes('<') ? o : esc(o)}</span></label>`).join('')}
    </form>`;
  } else if (type === 'injection') {
    body = `
      <div class="inj-template"><div class="muted small">Программа выполняет такой запрос, подставляя ввод вместо <code>{input}</code>:</div>
      <pre>${esc(task.template).replace('{input}', '<mark>{input}</mark>')}</pre></div>
      <label class="small">Ввод пользователя:</label>
      <input class="inj-input" id="inj" autocomplete="off" spellcheck="false" value="${esc(store.data.drafts[key] ?? '')}">
      <div class="muted small">Итоговый запрос:</div>
      <pre class="inj-preview" id="inj-preview"></pre>`;
  } else {
    body = `<div class="editor" id="editor"></div>`;
    if (type === 'param') {
      const n = Math.max(1, ...task.params.map((p) => p.length));
      body += `<div class="params"><span class="muted small">Значения параметров для кнопки «Выполнить»:</span>
        ${Array.from({ length: n }, (_, i) => `<label>$${i + 1} = <input class="param" data-i="${i}" value="${esc(task.params[0][i])}"></label>`).join('')}</div>`;
    }
  }

  const isSqlLike = type !== 'quiz';
  content.innerHTML = `
  <article class="task">
    <div class="task-head"><span class="muted">Задание ${idx + 1} из ${lesson.tasks.length}</span> ${status}</div>
    <h1>${esc(task.title)}</h1>
    <div class="task-text">${task.text}</div>
    ${body}
    <div class="toolbar">
      ${isSqlLike ? `<button class="btn" id="run" title="Ctrl+Enter">▶ Выполнить</button>` : ''}
      <button class="btn primary" id="check" title="Ctrl+Shift+Enter">✓ Проверить</button>
      ${hintAllowed ? `<button class="btn ghost" id="hint">💡 Подсказка</button>` : ''}
      ${isSqlLike ? `<button class="btn ghost" id="reset" title="Вернуть базу в исходное состояние">↺ Сбросить базу</button>` : ''}
      ${type === 'sql' ? `<label class="small cont"><input type="checkbox" id="cont" ${task.allowErrors ? 'checked' : ''}> продолжать после ошибки</label>` : ''}
      <span id="tx" class="tx-slot"></span>
    </div>
    ${isSqlLike && type !== 'injection' ? '<div class="muted small tip">Ctrl+Enter — выполнить (если выделить часть текста, выполнится только она), Ctrl+Shift+Enter — проверить.</div>' : ''}
    <div id="hint-box"></div>
    ${TEACHER && (task.solution !== undefined || task.answer !== undefined) ? teacherSolution(task) : ''}
    <div id="feedback"></div>
    <div id="results" class="results"></div>
    <div class="nav-btns">${prev}${next}</div>
  </article>`;

  let editor = null;
  const getAnswer = () => {
    if (type === 'quiz') {
      const vals = [...content.querySelectorAll('input[name=q]:checked')].map((i) => Number(i.value));
      return Array.isArray(task.answer) ? vals : (vals.length ? vals[0] : null);
    }
    if (type === 'injection') return $('#inj').value;
    return editor.getValue();
  };

  if (type === 'sql' || type === 'param') {
    let saveT;
    editor = makeEditor($('#editor'), store.data.drafts[key] ?? task.starter ?? '', {
      onRun: () => run(),
      onCheck: () => check(),
      onChange: (v) => { clearTimeout(saveT); saveT = setTimeout(() => { store.data.drafts[key] = v; store.save(); }, 300); },
    });
    editor.focus();
  }
  if (type === 'injection') {
    const upd = () => {
      $('#inj-preview').textContent = buildInjection(task, $('#inj').value);
      store.data.drafts[key] = $('#inj').value; store.save();
    };
    $('#inj').addEventListener('input', upd);
    $('#inj').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); (e.ctrlKey || e.metaKey) && e.shiftKey ? check() : run(); } });
    upd();
  }

  renderSchemaPanel($('#schema'), editor);

  const setBusy = (b) => content.querySelectorAll('.toolbar .btn').forEach((x) => { x.disabled = b; });

  async function run() {
    if (type === 'quiz') return;
    let sql;
    const opts = { stopOnError: !($('#cont') && $('#cont').checked) && !task.allowErrors };
    if (type === 'injection') sql = buildInjection(task, $('#inj').value);
    else sql = (editor.getSelection() || editor.getValue());
    if (type === 'param') opts.params = [...content.querySelectorAll('.param')].map((i) => i.value);
    setBusy(true);
    $('#results').innerHTML = '<div class="muted">Выполняется…</div>';
    try {
      const res = await sandbox.exec('run', { sql, opts });
      $('#results').innerHTML = renderRun(res);
      $('#tx').innerHTML = txBadge(res.tx);
      renderSchemaPanel($('#schema'), editor);
    } catch (e) {
      $('#results').innerHTML = `<div class="res res-error">${esc(e.message)}</div>`;
      if (e.timeout) sandboxSetupKey = null;
    } finally { setBusy(false); }
  }

  async function check() {
    const answer = getAnswer();
    if (type === 'quiz' && (answer === null || (Array.isArray(answer) && !answer.length))) { toast('Выбери вариант ответа'); return; }
    setBusy(true);
    $('#feedback').innerHTML = '<div class="feedback wait">Проверяем на чистой копии базы…</div>';
    let result;
    try {
      result = await checker.exec('check', { task: plainTask(task), answer, setup: lesson.setup || '' }, CONFIG.checkTimeoutMs);
    } catch (e) {
      result = { ok: false, message: e.message };
    } finally { setBusy(false); }

    const rr = ensureRec(lesson, task);
    rr.attempts++;
    if (result.ok) {
      let pts = 1;
      if (rr.hint) pts = Math.min(pts, CONFIG.hintPenalty);
      if (type === 'quiz' && rr.wrong) pts = Math.min(pts, CONFIG.quizRetryPoints);
      if (!rr.solved || pts > rr.points) rr.points = pts;
      if (!rr.solved) rr.solvedAt = new Date().toISOString();
      rr.solved = true;
    } else {
      rr.wrong = (rr.wrong || 0) + 1;
    }
    store.save();

    const nextLink = idx < lesson.tasks.length - 1 ? ` <a href="#/lesson/${lesson.id}/${idx + 2}">Следующее задание →</a>` : '';
    $('#feedback').innerHTML = result.ok
      ? `<div class="feedback ok">✅ ${esc(result.message)}${nextLink}</div>`
      : `<div class="feedback bad">❌ ${esc(result.message)}</div>`;
    if (result.run && type !== 'quiz') {
      $('#results').innerHTML = renderRun(result.run, { title: 'Как твой скрипт выполнился при проверке (на чистой базе):' });
    }
    if (type === 'quiz' && result.ok && task.explain) {
      $('#feedback').innerHTML = `<div class="feedback ok">✅ Верно! ${esc(task.explain)}${nextLink}</div>`;
    }
    refreshSidebar(lesson, idx);
  }

  $('#check').addEventListener('click', check);
  if ($('#run')) $('#run').addEventListener('click', run);
  if ($('#reset')) $('#reset').addEventListener('click', async () => {
    setBusy(true);
    try {
      await prepareSandbox(lesson.setup, task.setup, true);
      $('#results').innerHTML = '<div class="res-info">База сброшена к исходному состоянию.</div>';
      $('#tx').innerHTML = txBadge('idle');
      renderSchemaPanel($('#schema'), editor);
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  });
  if ($('#hint')) $('#hint').addEventListener('click', () => {
    const rr = ensureRec(lesson, task);
    if (!rr.solved && !rr.hint) {
      if (!confirm(`Если открыть подсказку, за это задание можно будет получить не больше ${fmtPts(CONFIG.hintPenalty)} балла. Открыть?`)) return;
      rr.hint = true;
      store.save();
    }
    $('#hint-box').innerHTML = `<div class="hint">💡 ${esc(task.hint)}</div>`;
  });
  if (r && r.hint && task.hint) $('#hint-box').innerHTML = `<div class="hint">💡 ${esc(task.hint)}</div>`;

  const solBtn = $('#show-solution');
  if (solBtn) {
    solBtn.addEventListener('click', () => { $('#solution').hidden = !$('#solution').hidden; });
    const ins = $('#insert-solution');
    if (ins) ins.addEventListener('click', () => {
      if (editor) editor.setValue(task.solution);
      if (type === 'injection') { $('#inj').value = task.solution; $('#inj').dispatchEvent(new Event('input')); }
    });
  }
}

function teacherSolution(task) {
  let sol;
  if (task.type === 'quiz') sol = [].concat(task.answer).map((i) => `${i + 1}) ${task.options[i]}`).join('\n');
  else sol = task.solution;
  return `<div class="teacher-sol"><button class="btn ghost small" id="show-solution">👁 Эталон (учитель)</button>
    <div id="solution" hidden><pre>${esc(sol)}</pre>${task.type !== 'quiz' ? '<button class="btn small" id="insert-solution">Вставить в редактор</button>' : ''}</div></div>`;
}

function plainTask(task) {
  return JSON.parse(JSON.stringify(task));
}

function refreshSidebar(lesson, idx) {
  // перерисуем только левую колонку и статус
  const s = lessonScore(lesson);
  const score = document.querySelector('.sidebar .score');
  if (score) score.innerHTML = `Баллы: <b>${fmtPts(s.pts)}</b> / ${s.max} ${gradeBadge(s.grade)}`;
  const links = document.querySelectorAll('.task-list a');
  lesson.tasks.forEach((t, i) => {
    const a = links[i + 1];
    if (!a) return;
    const r = rec(lesson, t);
    const icon = r && r.solved ? (r.points < 1 ? '◐' : '✔') : (r && r.attempts ? '✘' : '○');
    a.classList.toggle('solved', !!(r && r.solved));
    a.classList.toggle('tried', !!(r && r.attempts && !r.solved));
    a.querySelector('.ic').textContent = icon;
  });
  const r = rec(lesson, lesson.tasks[idx]);
  const head = document.querySelector('.task-head');
  if (head && r) {
    head.innerHTML = `<span class="muted">Задание ${idx + 1} из ${lesson.tasks.length}</span> ` + (r.solved ? `<span class="status ok">✔ решено${r.points < 1 ? ` (${fmtPts(r.points)} балла)` : ''}</span>` : `<span class="status bad">попыток: ${r.attempts}</span>`);
  }
}

// ================= песочница =================
const SANDBOX_DEFAULT = `-- Песочница: любые запросы к базе game_shop.
-- Ctrl+Enter — выполнить (или только выделенный фрагмент).

SELECT u.username, g.title, o.total_price
FROM orders o
JOIN users u ON u.id = o.user_id
JOIN games g ON g.id = o.game_id
ORDER BY o.id;
`;

async function renderSandbox() {
  const withEvents = sessionStorage.getItem('sqltrainer:sandbox-events') === '1';
  app.innerHTML = `
  <div class="lesson-layout sandbox">
    <section class="content wide">
      <h1>Песочница</h1>
      <p class="muted">Свободная работа с базой. Здесь ничего не оценивается. Сломал базу — нажми «Сбросить базу».</p>
      <div class="editor" id="editor"></div>
      <div class="toolbar">
        <button class="btn primary" id="run">▶ Выполнить</button>
        <button class="btn ghost" id="reset">↺ Сбросить базу</button>
        <label class="small cont"><input type="checkbox" id="cont"> продолжать после ошибки</label>
        <label class="small cont"><input type="checkbox" id="events" ${withEvents ? 'checked' : ''}> + таблица events (200 000 строк, для индексов)</label>
        <span id="tx" class="tx-slot"></span>
      </div>
      <div id="results" class="results"></div>
    </section>
    <aside class="schema-panel" id="schema"></aside>
  </div>`;
  const evSetup = LESSONS.find((l) => l.id === '12-index').setup;
  await prepareSandbox(withEvents ? evSetup : '', '');
  const editor = makeEditor($('#editor'), store.data.drafts['sandbox'] ?? SANDBOX_DEFAULT, {
    onRun: () => run(),
    onChange: (v) => { store.data.drafts['sandbox'] = v; store.save(); },
  });
  renderSchemaPanel($('#schema'), editor);
  async function run() {
    $('#run').disabled = true;
    try {
      const res = await sandbox.exec('run', { sql: editor.getSelection() || editor.getValue(), opts: { stopOnError: !$('#cont').checked } });
      $('#results').innerHTML = renderRun(res);
      $('#tx').innerHTML = txBadge(res.tx);
      renderSchemaPanel($('#schema'), editor);
    } catch (e) {
      $('#results').innerHTML = `<div class="res res-error">${esc(e.message)}</div>`;
      if (e.timeout) sandboxSetupKey = null;
    } finally { $('#run').disabled = false; }
  }
  $('#run').addEventListener('click', run);
  $('#reset').addEventListener('click', async () => {
    await prepareSandbox($('#events').checked ? evSetup : '', '', true);
    $('#results').innerHTML = '<div class="res-info">База сброшена.</div>';
    $('#tx').innerHTML = txBadge('idle');
    renderSchemaPanel($('#schema'), editor);
  });
  $('#events').addEventListener('change', async () => {
    sessionStorage.setItem('sqltrainer:sandbox-events', $('#events').checked ? '1' : '0');
    await prepareSandbox($('#events').checked ? evSetup : '', '', true);
    $('#results').innerHTML = '<div class="res-info">База пересоздана.</div>';
    renderSchemaPanel($('#schema'), editor);
  });
}

// ================= схема БД =================
const TABLE_DOCS = [
  { name: 'users', desc: 'Пользователи магазина', cols: [['id', 'SERIAL', 'PK'], ['username', 'VARCHAR(50)', 'NOT NULL, UNIQUE'], ['city', 'VARCHAR(50)', ''], ['balance', 'NUMERIC(10,2)', 'CHECK (balance >= 0)']] },
  { name: 'games', desc: 'Каталог игр', cols: [['id', 'SERIAL', 'PK'], ['title', 'VARCHAR(100)', 'NOT NULL, UNIQUE'], ['price', 'NUMERIC(10,2)', 'CHECK (price >= 0)']] },
  { name: 'genres', desc: 'Справочник жанров', cols: [['id', 'SERIAL', 'PK'], ['name', 'VARCHAR(50)', 'NOT NULL, UNIQUE']] },
  { name: 'game_genres', desc: 'Связь игр и жанров (многие ко многим)', cols: [['game_id', 'INTEGER', 'PK, FK → games.id'], ['genre_id', 'INTEGER', 'PK, FK → genres.id']] },
  { name: 'orders', desc: 'Заказы', cols: [['id', 'SERIAL', 'PK'], ['user_id', 'INTEGER', 'FK → users.id'], ['game_id', 'INTEGER', 'FK → games.id'], ['total_price', 'NUMERIC(10,2)', 'CHECK (total_price >= 0)']] },
];

async function renderSchemaPage() {
  app.innerHTML = `<section class="narrow wide2">
    <h1>Схема базы game_shop</h1>
    <div class="er">
      <div class="er-row">
        ${['users', 'orders', 'games', 'game_genres', 'genres'].map((n, i) => {
          const t = TABLE_DOCS.find((x) => x.name === n);
          return `${i ? `<div class="er-link">${['', '1 → N', 'N ← 1', '1 → N', 'N ← 1'][i]}</div>` : ''}
          <div class="er-table"><div class="er-name">${n}</div>${t.cols.map(([c, ty, k]) => `<div class="er-col"><span class="${/PK/.test(k) ? 'pk' : ''} ${/FK/.test(k) ? 'fk' : ''}">${c}</span><span class="type">${ty}</span></div>`).join('')}</div>`;
        }).join('')}
      </div>
    </div>
    ${TABLE_DOCS.map((t) => `<div class="doc-table">
      <h3>${t.name} <span class="muted small">— ${t.desc}</span> <button class="btn small ghost" data-show="${t.name}">Показать данные</button></h3>
      <table class="grid"><thead><tr><th>Столбец</th><th>Тип</th><th>Ограничения</th></tr></thead>
      <tbody>${t.cols.map((c) => `<tr><td><b>${c[0]}</b></td><td>${c[1]}</td><td>${esc(c[2])}</td></tr>`).join('')}</tbody></table>
      <div class="results" id="data-${t.name}"></div></div>`).join('')}
    <p class="muted">Данные показываются из песочницы (с твоими изменениями, если они были).</p>
  </section>`;
  app.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', async () => {
    const n = b.dataset.show;
    try {
      const res = await sandbox.exec('run', { sql: `SELECT * FROM ${n} ORDER BY 1, 2` });
      $('#data-' + n).innerHTML = renderRun(res);
    } catch (e) { $('#data-' + n).innerHTML = esc(e.message); }
  }));
}

// ================= отчёт =================
function reportText(lessons) {
  const d = store.data;
  const lines = [`Ученик: ${d.student || '(имя не указано)'}`, `Дата: ${new Date().toLocaleString('ru-RU')}`, ''];
  for (const l of lessons) {
    const s = lessonScore(l);
    const n = LESSONS.indexOf(l) + 1;
    lines.push(`Урок ${n}. ${l.title} — ${fmtPts(s.pts)}/${s.max} (${Math.round(s.pct)}%)${s.grade ? `, оценка ${s.grade}` : ', не начат'}`);
    l.tasks.forEach((t, i) => {
      const r = rec(l, t);
      const mark = r && r.solved ? '✔' : (r && r.attempts ? '✘' : '·');
      const extra = r && r.solved && r.points < 1 ? ` (${fmtPts(r.points)} б.${r.hint ? ', с подсказкой' : ''})` : '';
      const tries = r && r.attempts ? `, попыток: ${r.attempts}` : '';
      lines.push(`  ${mark} ${i + 1}. ${t.title}${extra}${tries}`);
    });
    lines.push('');
  }
  return lines.join('\n');
}
function copyReport(lessons) {
  const text = reportText(lessons);
  navigator.clipboard.writeText(text).then(() => toast('Отчёт скопирован — отправь его учителю'), () => {
    prompt('Скопируй отчёт:', text);
  });
}

function renderReport() {
  const d = store.data;
  const started = LESSONS.filter((l) => lessonScore(l).attempted);
  app.innerHTML = `<section class="narrow">
    <h1>Мои оценки</h1>
    <p>Ученик: <b>${esc(d.student || '— укажи имя на главной')}</b></p>
    <table class="grid report"><thead><tr><th>#</th><th>Урок</th><th>Решено</th><th>Баллы</th><th>%</th><th>Оценка</th></tr></thead><tbody>
    ${LESSONS.map((l, i) => {
      const s = lessonScore(l);
      return `<tr><td>${i + 1}</td><td>${isOpen(l) ? `<a href="#/lesson/${l.id}">${esc(l.title)}</a>` : `🔒 ${esc(l.title)}`}</td><td>${s.solved}/${s.max}</td><td>${fmtPts(s.pts)}</td><td>${s.attempted ? Math.round(s.pct) : ''}</td><td>${gradeBadge(s.grade)}</td></tr>`;
    }).join('')}
    </tbody></table>
    <p class="muted small">Оценка: ${CONFIG.grades.map(([p, g]) => `«${g}» — от ${p}%`).join(', ')}. Задание с подсказкой — ${fmtPts(CONFIG.hintPenalty)} балла, тест не с первой попытки — ${fmtPts(CONFIG.quizRetryPoints)}.</p>
    <div class="toolbar">
      <button class="btn primary" id="copy-all" ${started.length ? '' : 'disabled'}>📋 Скопировать отчёт для учителя</button>
      <button class="btn ghost" id="export">⬇ Сохранить прогресс в файл</button>
      <label class="btn ghost">⬆ Загрузить из файла<input type="file" id="import" accept=".json" hidden></label>
      <button class="btn ghost danger" id="wipe">Сбросить весь прогресс</button>
    </div>
    <pre class="report-preview">${esc(reportText(started.length ? started : []))}</pre>
  </section>`;
  $('#copy-all').addEventListener('click', () => copyReport(started));
  $('#export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(store.data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sql-progress-${(d.student || 'student').replace(/\s+/g, '_')}.json`;
    a.click();
  });
  $('#import').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data.tasks) throw new Error('не тот файл');
      if (!confirm('Заменить текущий прогресс данными из файла?')) return;
      store.data = { student: '', tasks: {}, drafts: {}, unlocked: [], ...data };
      store.save();
      updateHeader();
      renderReport();
      toast('Прогресс загружен');
    } catch (err) { toast('Не удалось прочитать файл: ' + err.message); }
  });
  $('#wipe').addEventListener('click', () => {
    if (!confirm('Точно удалить все решения и оценки в этом браузере? Это нельзя отменить.')) return;
    store.data = { student: d.student, tasks: {}, drafts: {}, unlocked: [] };
    store.save();
    renderReport();
  });
}

// ================= запуск =================
async function main() {
  updateHeader();
  loader(true, 'Загружаем учебную базу…');
  try {
    SEED = await (await fetch('db/seed.sql', { cache: 'no-cache' })).text();
    loader(true, 'Запускаем PostgreSQL в браузере… (первый раз может занять до минуты)');
    sandbox.start();
    await sandbox.ready;
    sandboxSetupKey = '\u0000';
    checker.start(); // вторая копия для проверки — в фоне
  } catch (e) {
    loader(false);
    app.innerHTML = `<section class="narrow"><h1>Не удалось запустить базу</h1><p>${esc(e.message)}</p>
      <p>Открой сайт через веб-сервер (GitHub Pages или <code>python3 -m http.server</code>), а не как файл. Нужен современный браузер (Chrome, Edge, Firefox, Safari).</p></section>`;
    return;
  }
  loader(false);
  window.addEventListener('hashchange', route);
  route();
}
main();
