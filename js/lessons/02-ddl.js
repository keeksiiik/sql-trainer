const colExists = (t, c) => `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = '${t}' AND column_name = '${c}')`;
const tableExists = (t) => `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = '${t}')`;
const fkTo = (t, col, ref) => `SELECT EXISTS (
  SELECT 1 FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = tc.constraint_name
  JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name
  WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_name = '${t}'
    AND kcu.column_name = '${col}' AND ccu.table_name = '${ref}')`;
const pkOn = (t, col) => `SELECT EXISTS (
  SELECT 1 FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = tc.constraint_name
  WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_name = '${t}' AND kcu.column_name = '${col}')`;
const colType = (t, c, re) => `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = '${t}' AND column_name = '${c}' AND data_type ~* '${re}')`;

export default {
  id: '02-ddl',
  title: 'Создание таблиц и ограничения',
  short: 'CREATE TABLE, типы, PRIMARY/FOREIGN KEY, NOT NULL, UNIQUE, DEFAULT, CHECK',
  kind: 'review',
  theory: `
<pre><code>CREATE TABLE reviews (
    id         SERIAL PRIMARY KEY,                     -- автоинкремент + первичный ключ
    user_id    INTEGER NOT NULL REFERENCES users(id),  -- внешний ключ
    rating     INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment    TEXT,
    created_at TIMESTAMP DEFAULT now()                 -- значение по умолчанию
);</code></pre>
<ul>
  <li>Типы: <code>INTEGER</code>/<code>SERIAL</code>, <code>VARCHAR(n)</code>, <code>TEXT</code>, <code>NUMERIC(10,2)</code> — для денег, <code>BOOLEAN</code>, <code>TIMESTAMP</code>.</li>
  <li><code>UNIQUE</code> — значение не повторяется; <code>NOT NULL</code> — обязательно; <code>DEFAULT</code> — если не передали.</li>
  <li>Связь «многие ко многим» — промежуточная таблица с составным ключом: <code>PRIMARY KEY (user_id, game_id)</code>.</li>
</ul>
<p class="note">Проверка запускает твой скрипт на чистой базе, а потом пытается вставлять в таблицу правильные и неправильные данные — так проверяются ограничения.</p>`,
  tasks: [
    {
      id: 'reviews',
      title: 'Таблица отзывов',
      text: `Создай таблицу <b>reviews</b>:
<ul>
<li><b>id</b> — автоинкремент, первичный ключ;</li>
<li><b>user_id</b> — обязательный, ссылается на <code>users(id)</code>;</li>
<li><b>game_id</b> — обязательный, ссылается на <code>games(id)</code>;</li>
<li><b>rating</b> — целое число, обязательно, только от 1 до 5;</li>
<li><b>comment</b> — текст любой длины, необязательный;</li>
<li><b>created_at</b> — дата и время, по умолчанию текущий момент.</li></ul>`,
      solution: `CREATE TABLE reviews (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    game_id INTEGER NOT NULL REFERENCES games(id),
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT,
    created_at TIMESTAMP DEFAULT now()
);`,
      check: {
        asserts: [
          { sql: tableExists('reviews'), msg: 'Таблица reviews не создана.' },
          { sql: pkOn('reviews', 'id'), msg: 'Столбец id должен быть первичным ключом.' },
          { sql: fkTo('reviews', 'user_id', 'users'), msg: 'user_id должен быть внешним ключом на users(id).' },
          { sql: fkTo('reviews', 'game_id', 'games'), msg: 'game_id должен быть внешним ключом на games(id).' },
          { sql: colType('reviews', 'comment', 'text'), msg: 'comment должен иметь тип TEXT.' },
          { sql: colType('reviews', 'created_at', 'timestamp'), msg: 'created_at должен иметь тип TIMESTAMP.' },
          { sql: "INSERT INTO reviews (user_id, game_id, rating) VALUES (1, 1, 5) RETURNING (id IS NOT NULL AND created_at IS NOT NULL)", msg: 'Не получилось вставить корректный отзыв, или id/created_at не заполнились автоматически.' },
          { fails: 'INSERT INTO reviews (user_id, game_id, rating) VALUES (1, 1, 6)', msg: 'Удалось вставить rating = 6 — нужен CHECK от 1 до 5.' },
          { fails: 'INSERT INTO reviews (user_id, game_id, rating) VALUES (1, 1, 0)', msg: 'Удалось вставить rating = 0 — нужен CHECK от 1 до 5.' },
          { fails: 'INSERT INTO reviews (user_id, game_id) VALUES (1, 1)', msg: 'Удалось вставить отзыв без rating — нужен NOT NULL.' },
          { fails: 'INSERT INTO reviews (game_id, rating) VALUES (1, 3)', msg: 'Удалось вставить отзыв без user_id — нужен NOT NULL.' },
          { fails: 'INSERT INTO reviews (user_id, game_id, rating) VALUES (999, 1, 3)', msg: 'Удалось вставить отзыв от несуществующего пользователя — нужен REFERENCES users(id).' },
        ],
      },
      hint: 'CHECK (rating BETWEEN 1 AND 5), created_at TIMESTAMP DEFAULT now()',
    },
    {
      id: 'publishers',
      title: 'Издатели',
      text: `Создай таблицу <b>publishers</b>: <b>id</b> (автоинкремент, PK), <b>name</b> (строка до 100 символов, обязательна и уникальна), <b>country</b> (строка до 50 символов, по умолчанию <code>'Неизвестно'</code>).`,
      solution: `CREATE TABLE publishers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    country VARCHAR(50) DEFAULT 'Неизвестно'
);`,
      check: {
        asserts: [
          { sql: tableExists('publishers'), msg: 'Таблица publishers не создана.' },
          { sql: pkOn('publishers', 'id'), msg: 'id должен быть первичным ключом.' },
          { sql: "SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='publishers' AND column_name='name' AND character_maximum_length = 100)", msg: 'name должен быть VARCHAR(100).' },
          { sql: "INSERT INTO publishers (name) VALUES ('Mojang') RETURNING country = 'Неизвестно'", msg: "Значение country по умолчанию должно быть 'Неизвестно'." },
          { fails: "INSERT INTO publishers (name) VALUES ('Valve'), ('Valve')", msg: 'Удалось вставить двух издателей с одинаковым именем — нужен UNIQUE.' },
          { fails: "INSERT INTO publishers (country) VALUES ('США')", msg: 'Удалось вставить издателя без имени — нужен NOT NULL.' },
        ],
      },
      hint: "country VARCHAR(50) DEFAULT 'Неизвестно'",
    },
    {
      id: 'wishlist',
      title: 'Список желаемого (многие ко многим)',
      text: `Пользователь может добавить много игр в «желаемое», а одна игра может быть в желаемом у многих.
Создай таблицу <b>wishlist</b> со столбцами <b>user_id</b> и <b>game_id</b> (оба — внешние ключи) так, чтобы одну и ту же игру нельзя было добавить одному пользователю дважды.`,
      solution: `CREATE TABLE wishlist (
    user_id INTEGER NOT NULL REFERENCES users(id),
    game_id INTEGER NOT NULL REFERENCES games(id),
    PRIMARY KEY (user_id, game_id)
);`,
      check: {
        asserts: [
          { sql: tableExists('wishlist'), msg: 'Таблица wishlist не создана.' },
          { sql: fkTo('wishlist', 'user_id', 'users'), msg: 'user_id должен ссылаться на users(id).' },
          { sql: fkTo('wishlist', 'game_id', 'games'), msg: 'game_id должен ссылаться на games(id).' },
          { sql: "INSERT INTO wishlist (user_id, game_id) VALUES (1, 2), (1, 3), (2, 2) RETURNING true", msg: 'Не получилось добавить корректные записи (1,2), (1,3), (2,2).' },
          { fails: 'INSERT INTO wishlist (user_id, game_id) VALUES (1, 2), (1, 2)', msg: 'Удалось добавить одну пару (user_id, game_id) дважды — нужен составной PRIMARY KEY или UNIQUE.' },
          { fails: 'INSERT INTO wishlist (user_id, game_id) VALUES (1, 999)', msg: 'Удалось добавить несуществующую игру — нужен REFERENCES games(id).' },
        ],
      },
      hint: 'PRIMARY KEY (user_id, game_id) — составной ключ в конце CREATE TABLE.',
    },
    {
      id: 'platforms',
      title: 'Платформы',
      text: `Создай таблицу <b>platforms</b>: <b>id</b> (автоинкремент, PK), <b>name</b> (обязательно, уникально), <b>is_console</b> (логический тип, по умолчанию «ложь»), <b>release_year</b> (целое число, не меньше 1970).`,
      solution: `CREATE TABLE platforms (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    is_console BOOLEAN DEFAULT false,
    release_year INTEGER CHECK (release_year >= 1970)
);`,
      check: {
        asserts: [
          { sql: tableExists('platforms'), msg: 'Таблица platforms не создана.' },
          { sql: colType('platforms', 'is_console', 'boolean'), msg: 'is_console должен быть BOOLEAN.' },
          { sql: colType('platforms', 'release_year', 'integer'), msg: 'release_year должен быть INTEGER.' },
          { sql: "INSERT INTO platforms (name, release_year) VALUES ('PC', 1981) RETURNING is_console = false", msg: 'По умолчанию is_console должно быть false.' },
          { fails: "INSERT INTO platforms (name, release_year) VALUES ('Old', 1950)", msg: 'Удалось вставить release_year = 1950 — нужен CHECK (release_year >= 1970).' },
          { fails: "INSERT INTO platforms (name) VALUES ('PS5'), ('PS5')", msg: 'Удалось вставить две платформы с одним именем — нужен UNIQUE.' },
          { fails: "INSERT INTO platforms (release_year) VALUES (2000)", msg: 'Удалось вставить платформу без имени — нужен NOT NULL.' },
        ],
      },
      hint: 'is_console BOOLEAN DEFAULT false',
    },
    {
      id: 'quiz-money',
      type: 'quiz',
      title: 'Вопрос: тип для денег',
      text: 'Какой тип лучше всего подходит для хранения цены игры (например, 1499.99)?',
      options: ['REAL', 'INTEGER', 'NUMERIC(10,2)', 'VARCHAR(10)'],
      answer: 2,
      explain: 'NUMERIC хранит число точно. REAL/FLOAT — приближённо (0.1 + 0.2 ≠ 0.3), для денег это опасно.',
    },
    {
      id: 'quiz-fk',
      type: 'quiz',
      title: 'Вопрос: внешний ключ',
      text: 'В orders есть заказ с game_id = 1. Что произойдёт при <code>DELETE FROM games WHERE id = 1;</code>?',
      options: [
        'Игра удалится, а заказ останется с game_id = 1',
        'Игра и все её заказы удалятся',
        'Ошибка: на игру ссылается внешний ключ из orders',
        'game_id в заказе станет NULL',
      ],
      answer: 2,
      explain: 'По умолчанию внешний ключ запрещает удалять запись, на которую есть ссылки (поведение NO ACTION / RESTRICT).',
    },
  ],
};
