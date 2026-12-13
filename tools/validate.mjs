// Проверка всех заданий: эталонное решение должно проходить проверку,
// а «пустышка» (SELECT 1) — не проходить. Запуск: node tools/validate.mjs
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { Session, checkTask } from '../js/engine.js';
import { LESSONS } from '../js/lessons/index.js';

const seed = readFileSync(new URL('../db/seed.sql', import.meta.url), 'utf8');
const session = new Session(PGlite, seed);
await session.init();

// контроль эталонного набора
const tot = await session.queryRaw('SELECT (SELECT COUNT(*) FROM users), (SELECT COUNT(*) FROM games), (SELECT COUNT(*) FROM genres), (SELECT COUNT(*) FROM game_genres), (SELECT COUNT(*) FROM orders), (SELECT SUM(total_price) FROM orders)');
console.log('users, games, genres, game_genres, orders, sum =', tot.rows[0].join(', '));

let fail = 0, total = 0;
const ids = new Set();
for (const lesson of LESSONS) {
  session.lessonSetup = lesson.setup || '';
  for (const task of lesson.tasks) {
    total++;
    const key = lesson.id + '/' + task.id;
    if (ids.has(key)) { console.log('DUPLICATE ID', key); fail++; }
    ids.add(key);
    const t0 = Date.now();
    if (task.type === 'quiz') {
      const ans = [].concat(task.answer);
      if (ans.some((a) => a < 0 || a >= task.options.length)) { console.log('BAD QUIZ', key); fail++; }
      const r = await checkTask(task, task.answer, session);
      if (!r.ok) { console.log('QUIZ FAIL', key); fail++; }
      continue;
    }
    const good = await checkTask(task, task.solution, session);
    const badAnswer = task.type === 'injection' ? 'Alex' : 'SELECT 1';
    const bad = await checkTask(task, badAnswer, session);
    const ms = Date.now() - t0;
    if (!good.ok) { fail++; console.log(`✗ ${key}: эталон не прошёл: ${good.message}`); }
    else if (bad.ok) { fail++; console.log(`✗ ${key}: «${badAnswer}» прошёл проверку — проверка слишком слабая`); }
    else console.log(`✓ ${key} (${ms} ms)`);
  }
}
console.log(`\nЗаданий: ${total}, ошибок: ${fail}`);
process.exit(fail ? 1 : 0);
