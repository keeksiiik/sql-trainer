const hasIndex = (table, cols) => `SELECT EXISTS (SELECT 1 FROM pg_indexes WHERE tablename = '${table}' AND replace(indexdef, ' ', '') ILIKE '%(${cols.replace(/ /g, '')})%')`;

export default {
  id: '12-index',
  title: 'Индексы и EXPLAIN ANALYZE',
  short: 'CREATE INDEX, составные индексы, план запроса, когда индекс не помогает',
  kind: 'new',
  // Большая таблица, на которой видна разница. Создаётся при каждом сбросе базы в этом уроке.
  setup: `CREATE TABLE events (
    id         SERIAL PRIMARY KEY,
    user_id    INTEGER NOT NULL,
    action     VARCHAR(20) NOT NULL,
    created_at TIMESTAMP NOT NULL
);
INSERT INTO events (user_id, action, created_at)
SELECT (g * 7919) % 5000 + 1,
       (ARRAY['view', 'click', 'buy'])[g % 3 + 1],
       TIMESTAMP '2026-01-01' + g * INTERVAL '1 second'
FROM generate_series(1, 200000) AS g;
ANALYZE events;`,
  theory: `
<p>В этом уроке в базе есть дополнительная таблица <b>events</b> — <b>200 000</b> строк (действия пользователей: <code>user_id</code>, <code>action</code>, <code>created_at</code>). На маленьких таблицах индексы не нужны, а здесь разница заметна.</p>
<p><b>Индекс</b> — как алфавитный указатель в конце книги: вместо того чтобы листать все страницы (<i>Seq Scan</i>), база сразу находит нужные строки (<i>Index Scan</i>).</p>
<pre><code>EXPLAIN SELECT * FROM events WHERE user_id = 42;          -- план (без выполнения)
EXPLAIN ANALYZE SELECT * FROM events WHERE user_id = 42;  -- план + реальное время

CREATE INDEX idx_events_user_id ON events (user_id);
CREATE INDEX idx_events_user_action ON events (user_id, action);  -- составной
DROP INDEX idx_events_user_id;</code></pre>
<ul>
  <li><b>Seq Scan</b> — полный перебор таблицы. <b>Index Scan</b> / <b>Bitmap Index Scan</b> — поиск по индексу.</li>
  <li><code>PRIMARY KEY</code> и <code>UNIQUE</code> создают индекс автоматически.</li>
  <li>Индексы ускоряют поиск, но <b>замедляют</b> INSERT/UPDATE/DELETE и занимают место.</li>
  <li>Индекс не поможет: если выбирается большая часть таблицы, если таблица крошечная, при <code>LIKE '%текст'</code> (шаблон начинается с %).</li>
  <li>Составной индекс <code>(a, b)</code> работает для условий по <code>a</code> и по <code>a AND b</code>, но не только по <code>b</code>.</li>
</ul>
<p class="note">Сравни «Execution Time» в EXPLAIN ANALYZE до и после создания индекса!</p>`,
  tasks: [
    {
      id: 'explain-seq',
      title: 'План без индекса',
      text: 'Выполни <b>EXPLAIN ANALYZE</b> для запроса <code>SELECT * FROM events WHERE user_id = 42</code>. Посмотри на тип сканирования и время выполнения.',
      solution: 'EXPLAIN ANALYZE SELECT * FROM events WHERE user_id = 42;',
      check: { planContains: 'Seq Scan', planMsg: 'В плане должен быть Seq Scan. Если ты уже создал индекс в этом скрипте — сначала посмотри план без него.' },
      requires: [{ re: 'EXPLAIN\\s+(\\(\\s*)?ANALYZE', msg: 'Используй EXPLAIN ANALYZE.' }],
      success: 'Верно: Seq Scan — база перебрала все 200 000 строк, чтобы найти ~40 нужных.',
    },
    {
      id: 'create-index',
      title: 'Индекс по user_id',
      text: 'Создай индекс, который ускорит запрос <code>SELECT * FROM events WHERE user_id = 42</code>. Затем выполни для него EXPLAIN ANALYZE ещё раз и сравни время.',
      solution: 'CREATE INDEX idx_events_user_id ON events (user_id);\nEXPLAIN ANALYZE SELECT * FROM events WHERE user_id = 42;',
      check: {
        asserts: [
          { sql: hasIndex('events', 'user_id'), msg: 'Не найден индекс по events(user_id).' },
          { plan: 'SELECT * FROM events WHERE user_id = 42', contains: 'Index', msg: 'План запроса не использует индекс.' },
        ],
      },
      requires: [{ re: 'CREATE\\s+INDEX', msg: 'Нужен CREATE INDEX.' }],
    },
    {
      id: 'index-date',
      title: 'Индекс по дате',
      text: 'Ускорь запрос <code>SELECT * FROM events WHERE created_at BETWEEN \'2026-01-02 00:00\' AND \'2026-01-02 01:00\'</code>: создай подходящий индекс.',
      solution: 'CREATE INDEX idx_events_created_at ON events (created_at);',
      check: {
        asserts: [
          { sql: hasIndex('events', 'created_at'), msg: 'Не найден индекс по events(created_at).' },
          { plan: "SELECT * FROM events WHERE created_at BETWEEN '2026-01-02 00:00' AND '2026-01-02 01:00'", contains: 'Index', msg: 'План запроса не использует индекс.' },
        ],
      },
    },
    {
      id: 'composite',
      title: 'Составной индекс',
      text: 'Часто выполняется запрос <code>SELECT * FROM events WHERE user_id = 42 AND action = \'buy\'</code>. Создай <b>один составной</b> индекс по обоим столбцам (сначала user_id, потом action).',
      solution: 'CREATE INDEX idx_events_user_action ON events (user_id, action);',
      check: {
        asserts: [
          { sql: hasIndex('events', 'user_id, action'), msg: 'Не найден составной индекс events(user_id, action).' },
          { plan: "SELECT * FROM events WHERE user_id = 42 AND action = 'buy'", contains: 'Index', msg: 'План запроса не использует индекс.' },
        ],
      },
    },
    {
      id: 'drop-index',
      title: 'Лишний индекс',
      setup: 'CREATE INDEX idx_events_action ON events (action);',
      text: 'Кто-то создал индекс <b>idx_events_action</b> по столбцу action (всего 3 разных значения — толку мало, а вставка замедляется). Удали его.',
      solution: 'DROP INDEX idx_events_action;',
      check: {
        asserts: [{ sql: "SELECT NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_events_action')", msg: 'Индекс idx_events_action всё ещё существует.' }],
      },
    },
    {
      id: 'quiz-explain',
      type: 'quiz',
      title: 'Вопрос: EXPLAIN и EXPLAIN ANALYZE',
      text: 'Чем <code>EXPLAIN ANALYZE</code> отличается от <code>EXPLAIN</code>?',
      options: [
        'Ничем',
        'EXPLAIN ANALYZE реально выполняет запрос и показывает фактическое время',
        'EXPLAIN ANALYZE создаёт индексы автоматически',
        'EXPLAIN ANALYZE работает только для SELECT с JOIN',
      ],
      answer: 1,
      explain: 'Осторожно: EXPLAIN ANALYZE для DELETE/UPDATE действительно удалит/изменит данные! Оборачивай в BEGIN … ROLLBACK.',
    },
    {
      id: 'quiz-unique',
      type: 'quiz',
      title: 'Вопрос: UNIQUE и индекс',
      text: 'У столбца <code>games.title</code> есть ограничение UNIQUE. Нужно ли создавать индекс, чтобы ускорить <code>WHERE title = \'Minecraft\'</code>?',
      options: ['Да, обязательно', 'Нет: UNIQUE (как и PRIMARY KEY) уже создаёт индекс', 'Нет: по текстовым столбцам индексы не создаются', 'Да, но только составной'],
      answer: 1,
    },
    {
      id: 'quiz-useless',
      type: 'quiz',
      multi: true,
      title: 'Вопрос: когда индекс не поможет',
      text: 'Есть индекс по <code>games(title)</code>. В каких случаях он <b>не</b> ускорит поиск? (несколько ответов)',
      options: [
        "WHERE title = 'Minecraft' на таблице из миллиона игр",
        "WHERE title LIKE '%craft'",
        'Таблица games состоит из 9 строк',
        "WHERE title LIKE 'Mine%' (при подходящем индексе)",
      ],
      answer: [1, 2],
      explain: "Шаблон, начинающийся с %, нельзя искать по «алфавиту», а для 9 строк перебор и так мгновенный.",
    },
  ],
};
