// Web Worker: здесь живёт PostgreSQL (PGlite), чтобы долгий или бесконечный запрос
// не подвешивал страницу — главный поток может просто перезапустить воркер.
import { PGlite } from '../vendor/pglite/index.js';
import { Session, checkTask } from './engine.js';

let session = null;

const SCHEMA_SQL = `
SELECT c.table_name, c.column_name, c.data_type, t.table_type
FROM information_schema.columns c
JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
WHERE c.table_schema = 'public'
ORDER BY t.table_type, c.table_name, c.ordinal_position`;

async function prepare(args) {
  session.lessonSetup = args.setup || '';
  await session.reset(args.setup || '');
  if (args.taskSetup) await session.extraSetup(args.taskSetup);
}

self.onmessage = async (e) => {
  const { id, cmd, args = {} } = e.data;
  try {
    let result;
    switch (cmd) {
      case 'init':
        session = new Session(PGlite, args.seed);
        session.db = await PGlite.create();
        await prepare(args);
        result = { tx: 'idle' };
        break;
      case 'reset':
        await prepare(args);
        result = { tx: 'idle' };
        break;
      case 'run':
        result = await session.run(args.sql, args.opts || {});
        break;
      case 'check': {
        session.lessonSetup = args.setup || '';
        session.lastRun = null;
        const r = await checkTask(args.task, args.answer, session);
        delete r.run;
        result = { ...r, run: session.lastRun };
        break;
      }
      case 'schema': {
        const r = await session.db.query(SCHEMA_SQL, [], { rowMode: 'array' });
        result = r.rows;
        break;
      }
      default:
        throw new Error('Неизвестная команда ' + cmd);
    }
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err && err.message ? err.message : String(err) });
  }
};
