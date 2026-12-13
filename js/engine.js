// Движок тренажёра: запуск SQL в PGlite (PostgreSQL в WebAssembly) и проверка заданий.
// Файл не зависит от браузера — его же использует tools/validate.mjs в Node.

// ---------- Разбор скрипта на отдельные операторы ----------

export function splitSql(text) {
  const out = [];
  let cur = '';
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    const next = text[i + 1];
    // однострочный комментарий
    if (c === '-' && next === '-') {
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      cur += text.slice(i, stop);
      i = stop;
      continue;
    }
    // многострочный комментарий
    if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      cur += text.slice(i, stop);
      i = stop;
      continue;
    }
    // строка в одинарных кавычках ('' внутри — экранирование; E'..' — с обратным слэшем)
    if (c === "'") {
      const isE = /[eE]$/.test(cur) && !/[A-Za-z0-9_][eE]$/.test(cur);
      let j = i + 1;
      while (j < n) {
        if (isE && text[j] === '\\') { j += 2; continue; }
        if (text[j] === "'") {
          if (text[j + 1] === "'") { j += 2; continue; }
          break;
        }
        j++;
      }
      cur += text.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    // идентификатор в двойных кавычках
    if (c === '"') {
      let j = i + 1;
      while (j < n) {
        if (text[j] === '"') {
          if (text[j + 1] === '"') { j += 2; continue; }
          break;
        }
        j++;
      }
      cur += text.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    // строка в долларах: $$ ... $$ или $tag$ ... $tag$
    if (c === '$') {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(text.slice(i));
      if (m && !/[A-Za-z0-9_]$/.test(cur)) {
        const tag = m[0];
        const end = text.indexOf(tag, i + tag.length);
        const stop = end === -1 ? n : end + tag.length;
        cur += text.slice(i, stop);
        i = stop;
        continue;
      }
    }
    if (c === ';') {
      if (stripComments(cur).trim()) out.push(cur.trim());
      cur = '';
      i++;
      continue;
    }
    cur += c;
    i++;
  }
  if (stripComments(cur).trim()) out.push(cur.trim());
  return out;
}

// Убирает комментарии и содержимое строк — для проверок вида «используй LEFT JOIN».
export function stripComments(sql) {
  return sql.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ');
}
export function stripForRules(sql) {
  return stripComments(sql).replace(/'(?:[^']|'')*'/g, "''");
}

// ---------- Сессия: одна база PostgreSQL ----------

const NUMERIC_TYPES = new Set([20, 21, 23, 26, 700, 701, 1700, 790]);

export class Session {
  constructor(PGliteClass, seedSql) {
    this.PGlite = PGliteClass;
    this.seedSql = seedSql;
    this.db = null;
    this.setupSql = '';
  }

  async init() {
    if (!this.db) {
      this.db = await this.PGlite.create();
      await this.reset();
    }
    return this;
  }

  // Полный сброс к эталонному состоянию + доп. настройка урока/задания
  async reset(setupSql = this.setupSql) {
    this.setupSql = setupSql || '';
    try { await this.db.query('ROLLBACK'); } catch (e) { /* нет транзакции */ }
    await this.db.query('DISCARD ALL');
    await this.db.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    await this.db.exec(this.seedSql);
    if (this.setupSql) await this.db.exec(this.setupSql);
  }

  async extraSetup(sql) {
    if (sql) await this.db.exec(sql);
  }

  // Состояние транзакции: idle (autocommit), transaction (открыт BEGIN), aborted (ошибка внутри BEGIN)
  async txStatus() {
    try {
      await this.db.query('SAVEPOINT __trainer_probe');
      await this.db.query('RELEASE SAVEPOINT __trainer_probe');
      return 'transaction';
    } catch (e) {
      if (/aborted/i.test(e.message)) return 'aborted';
      return 'idle';
    }
  }

  // Выполнить скрипт по одному оператору (как pgAdmin): по умолчанию останавливаемся на первой ошибке
  async run(text, { stopOnError = true, params = null } = {}) {
    const statements = splitSql(text);
    const results = [];
    for (const sql of statements) {
      const before = /^\s*(COMMIT|END)\b/i.test(stripComments(sql)) ? await this.txStatus() : null;
      const t0 = now();
      try {
        const r = await this.db.query(sql, params || undefined, { rowMode: 'array' });
        const res = {
          sql, ok: true,
          command: r.command || '',
          fields: r.fields || [],
          rows: r.rows || [],
          affectedRows: r.affectedRows || 0,
          ms: now() - t0,
        };
        if (before === 'aborted' && /ROLLBACK/i.test(res.command)) {
          res.note = 'Транзакция была в состоянии ошибки (ABORTED), поэтому COMMIT сработал как ROLLBACK — все изменения отменены.';
        }
        results.push(res);
      } catch (e) {
        results.push({ sql, ok: false, error: e.message, code: e.code, position: e.position ? Number(e.position) : null, detail: e.detail || null, ms: now() - t0 });
        if (stopOnError) break;
      }
    }
    return { results, statements: statements.length, tx: await this.txStatus() };
  }

  async queryRaw(sql, params) {
    return this.db.query(sql, params, { rowMode: 'array' });
  }
}

function now() {
  return (typeof performance !== 'undefined' ? performance.now() : Date.now());
}

// ---------- Нормализация и сравнение результатов ----------

function normValue(v, typeId) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') v = Number(v);
  if (NUMERIC_TYPES.has(typeId) || typeof v === 'number') {
    const num = Number(v);
    if (Number.isFinite(num)) {
      const s = num.toFixed(2);
      return s === '-0.00' ? '0.00' : s;
    }
    return String(v);
  }
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export function normalize(res) {
  const types = res.fields.map((f) => f.dataTypeID);
  return res.rows.map((row) => row.map((v, i) => normValue(v, types[i])));
}

const rowKey = (r) => JSON.stringify(r);

export function formatRow(r) {
  return '(' + r.map((v) => (v === null ? 'NULL' : v)).join(', ') + ')';
}

export function compareResults(expected, actual, { ordered = false, names = false } = {}) {
  const ef = expected.fields.map((f) => f.name.toLowerCase());
  const af = actual.fields.map((f) => f.name.toLowerCase());
  if (ef.length !== af.length) {
    return { ok: false, message: `Ожидалось столбцов: ${ef.length}, а у тебя: ${af.length}. Выведи ровно те столбцы, что указаны в задании.` };
  }
  if (names) {
    for (let i = 0; i < ef.length; i++) {
      if (ef[i] !== af[i]) {
        return { ok: false, message: `Столбец №${i + 1} должен называться «${expected.fields[i].name}», а у тебя «${actual.fields[i].name}». Проверь псевдонимы (AS).` };
      }
    }
  }
  const e = normalize(expected);
  const a = normalize(actual);
  if (e.length !== a.length) {
    return { ok: false, message: `Ожидалось строк: ${e.length}, а у тебя: ${a.length}.` + (a.length > e.length ? ' Похоже, не хватает условия отбора или есть дубликаты.' : ' Похоже, условие слишком строгое или нужен другой тип JOIN.') };
  }
  const ek = e.map(rowKey);
  const ak = a.map(rowKey);
  const es = [...ek].sort();
  const as = [...ak].sort();
  for (let i = 0; i < es.length; i++) {
    if (es[i] !== as[i]) {
      const counts = new Map();
      ek.forEach((k) => counts.set(k, (counts.get(k) || 0) + 1));
      const extra = a.find((r) => {
        const k = rowKey(r);
        if (counts.get(k) > 0) { counts.set(k, counts.get(k) - 1); return false; }
        return true;
      });
      return { ok: false, message: 'Количество строк совпадает, но значения отличаются.' + (extra ? ` Например, такой строки быть не должно: ${formatRow(extra)}` : '') };
    }
  }
  if (ordered) {
    for (let i = 0; i < ek.length; i++) {
      if (ek[i] !== ak[i]) {
        return { ok: false, message: 'Строки верные, но порядок не тот. Проверь ORDER BY (направление и столбцы сортировки).' };
      }
    }
  }
  return { ok: true };
}

// ---------- Проверка заданий ----------

function lastSelect(run) {
  for (let i = run.results.length - 1; i >= 0; i--) {
    const r = run.results[i];
    if (r.ok && r.fields && r.fields.length) return r;
  }
  return null;
}

function firstError(run) {
  return run.results.find((r) => !r.ok);
}

function checkRules(task, sql) {
  const clean = stripForRules(sql);
  for (const rule of task.requires || []) {
    if (!new RegExp(rule.re, 'i').test(clean)) return rule.msg;
  }
  for (const rule of task.forbids || []) {
    if (new RegExp(rule.re, 'i').test(clean)) return rule.msg;
  }
  return null;
}

export function buildInjection(task, input) {
  return task.template.split('{input}').join(input);
}

async function runScript(session, sql, task, studentMode) {
  const setup = task.setup || '';
  await session.reset(session.lessonSetup || '');
  if (setup) await session.extraSetup(setup);
  const run = await session.run(sql, { stopOnError: !task.allowErrors });
  // Конец «сеанса»: всё незафиксированное пропадает, как при закрытии вкладки pgAdmin
  const txBefore = run.tx;
  try { await session.db.query('ROLLBACK'); } catch (e) { /* ignore */ }
  run.leftOpen = txBefore !== 'idle';
  session.lastRun = run;
  return run;
}

async function capture(session, queries) {
  const out = [];
  for (const q of queries) {
    try {
      const r = await session.queryRaw(q);
      out.push({ ok: true, fields: r.fields, rows: r.rows });
    } catch (e) {
      out.push({ ok: false, error: e.message });
    }
  }
  return out;
}

async function runAsserts(session, asserts) {
  for (const a of asserts || []) {
    if (a.fails) {
      let failed = false;
      try {
        await session.db.query('BEGIN');
        for (const s of splitSql(a.fails)) await session.db.query(s);
      } catch (e) { failed = true; }
      try { await session.db.query('ROLLBACK'); } catch (e) { /* ignore */ }
      if (!failed) return a.msg;
    } else if (a.plan) {
      let text = '';
      try {
        const r = await session.queryRaw('EXPLAIN ' + a.plan);
        text = r.rows.map((x) => x[0]).join('\n');
      } catch (e) { return a.msg; }
      if (!new RegExp(a.contains, 'i').test(text)) return a.msg;
    } else {
      let val = false;
      try {
        await session.db.query('BEGIN');
        const r = await session.queryRaw(a.sql);
        val = r.rows.length > 0 && (r.rows[0][0] === true || r.rows[0][0] === 't');
      } catch (e) { val = false; }
      try { await session.db.query('ROLLBACK'); } catch (e) { /* ignore */ }
      if (!val) return a.msg;
    }
  }
  return null;
}

// Главная функция проверки. answer — SQL ученика (или ввод для задания-инъекции).
export async function checkTask(task, answer, session) {
  const type = task.type || 'sql';
  const check = task.check || { result: true };

  if (type === 'quiz') {
    const correct = [].concat(task.answer).sort().join(',');
    const given = [].concat(answer).sort().join(',');
    return correct === given
      ? { ok: true, message: task.explain || 'Верно!' }
      : { ok: false, message: 'Неверно, подумай ещё.' };
  }

  if (type === 'param') {
    const sql = String(answer || '').trim().replace(/;\s*$/, '');
    if (!sql) return { ok: false, message: 'Сначала напиши запрос.' };
    if (splitSql(sql).length !== 1) return { ok: false, message: 'Параметризованный запрос должен быть одним оператором.' };
    const ruleMsg = checkRules(task, sql);
    if (ruleMsg) return { ok: false, message: ruleMsg };
    await session.reset(session.lessonSetup || '');
    for (const params of task.params) {
      let exp, act;
      try { exp = await session.queryRaw(task.solution, params); } catch (e) { return { ok: false, message: 'Ошибка в эталоне: ' + e.message }; }
      try { act = await session.queryRaw(sql, params); } catch (e) { return { ok: false, message: `Ошибка при параметрах ${JSON.stringify(params)}: ${e.message}` }; }
      const cmp = compareResults(exp, act, check);
      if (!cmp.ok) return { ok: false, message: `При параметрах ${JSON.stringify(params)}: ${cmp.message}` };
    }
    return { ok: true, message: `Запрос верно работает со всеми тестовыми значениями: ${task.params.map((p) => JSON.stringify(p)).join(', ')}` };
  }

  const studentSql = type === 'injection' ? buildInjection(task, String(answer || '')) : String(answer || '');
  if (!splitSql(studentSql).length) return { ok: false, message: 'Сначала напиши запрос.' };

  if (type !== 'injection') {
    const ruleMsg = checkRules(task, studentSql);
    if (ruleMsg) return { ok: false, message: ruleMsg };
  }

  // Эталон
  let expectedLast = null;
  let expectedState = null;
  if (task.solution && type !== 'injection' && (check.result || check.state)) {
    const ref = await runScript(session, task.solution, task);
    const refErr = !task.allowErrors && firstError(ref);
    if (refErr) return { ok: false, message: 'Ошибка в эталонном решении (сообщи учителю): ' + refErr.error };
    expectedLast = lastSelect(ref);
    if (check.state) expectedState = await capture(session, check.state);
  }

  // Ученик
  const run = await runScript(session, studentSql, task);
  const err = !task.allowErrors && firstError(run);
  if (err) {
    return { ok: false, message: `Запрос завершился ошибкой: ${err.error}`, run };
  }

  if (check.result) {
    const actual = lastSelect(run);
    if (!actual) return { ok: false, message: 'Скрипт не вернул ни одной таблицы с результатом — где SELECT?' };
    if (expectedLast) {
      const cmp = compareResults(expectedLast, actual, check);
      if (!cmp.ok) return cmp;
    }
  }

  if (check.minRows !== undefined) {
    const actual = lastSelect(run);
    const cnt = actual ? actual.rows.length : 0;
    if (cnt < check.minRows) return { ok: false, message: `Запрос вернул строк: ${cnt}. Нужно, чтобы вернулось не меньше ${check.minRows}.` };
  }

  if (check.planContains) {
    const actual = lastSelect(run);
    const text = actual ? actual.rows.map((r) => r[0]).join('\n') : '';
    if (!new RegExp(check.planContains, 'i').test(text)) {
      return { ok: false, message: check.planMsg || 'В плане запроса нет того, что требуется в задании.' };
    }
  }

  if (check.state) {
    const actualState = await capture(session, check.state);
    for (let i = 0; i < check.state.length; i++) {
      const e = expectedState[i];
      const a = actualState[i];
      if (!a.ok) return { ok: false, message: `После твоего скрипта не удалось выполнить проверочный запрос: ${a.error}` };
      const cmp = compareResults(e, a, { ordered: true });
      if (!cmp.ok) {
        const hint = run.leftOpen ? ' Транзакция осталась открытой — изменения без COMMIT пропали при закрытии сеанса.' : '';
        return { ok: false, message: `Данные в базе после скрипта не совпадают с ожидаемыми (проверка: ${check.state[i].replace(/\s+/g, ' ')}). ${cmp.message}${hint}` };
      }
    }
  }

  if (check.asserts) {
    const msg = await runAsserts(session, check.asserts);
    if (msg) {
      const hint = run.leftOpen ? ' (Обрати внимание: транзакция осталась открытой — без COMMIT изменения не сохранились.)' : '';
      return { ok: false, message: msg + hint };
    }
  }

  return { ok: true, message: task.success || 'Верно! Задание выполнено.' };
}

// ---------- Подсказки к частым ошибкам PostgreSQL ----------

export const ERROR_HINTS = {
  '42601': 'Синтаксическая ошибка: проверь запятые, кавычки, порядок ключевых слов (SELECT … FROM … WHERE … GROUP BY … HAVING … ORDER BY … LIMIT).',
  '42P01': 'Такой таблицы нет. Проверь название (панель «Схема базы» справа).',
  '42703': 'Такого столбца нет. Проверь название столбца и псевдоним таблицы. Строки пишутся в одинарных кавычках: \'Москва\'.',
  '42702': 'Неоднозначное имя столбца: он есть в нескольких таблицах. Уточни: users.id, o.id и т.п.',
  '42803': 'Ошибка группировки: каждый столбец в SELECT должен быть либо в GROUP BY, либо внутри агрегатной функции.',
  '42883': 'Нет такой функции или оператора для этих типов. Возможно, нужно привести тип (::numeric) или поправить кавычки.',
  '23502': 'Нарушено NOT NULL: обязательный столбец остался пустым.',
  '23503': 'Нарушен внешний ключ: ссылка на несуществующую запись или на запись ссылаются другие строки.',
  '23505': 'Нарушена уникальность (UNIQUE / PRIMARY KEY): такое значение уже есть.',
  '23514': 'Нарушено ограничение CHECK.',
  '25P02': 'Транзакция в состоянии ошибки (ABORTED): все команды игнорируются до ROLLBACK (или ROLLBACK TO точки сохранения).',
  '42P07': 'Такой объект (таблица, индекс, представление) уже существует. Нажми «Сбросить базу» или используй другое имя.',
  '42710': 'Такой объект уже существует.',
  '22012': 'Деление на ноль.',
  '22P02': 'Неверный формат значения для этого типа (например, текст вместо числа).',
  '3B001': 'Нет такой точки сохранения (SAVEPOINT) — проверь имя и что транзакция открыта.',
  '42P10': 'В ORDER BY / DISTINCT указано что-то, чего нет в SELECT.',
  '0A000': 'Эта возможность не поддерживается в таком виде.',
  '42P18': 'Не удалось определить тип параметра — добавь приведение, например $1::text.',
  '08P01': 'Количество параметров не совпадает с $1, $2… в запросе.',
};
