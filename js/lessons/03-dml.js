const USERS = 'SELECT id, username, city, balance FROM users ORDER BY id';
const GAMES = 'SELECT id, title, price FROM games ORDER BY id';
const ORDERS = 'SELECT id, user_id, game_id, total_price FROM orders ORDER BY id';

export default {
  id: '03-dml',
  title: 'Изменение данных: INSERT, UPDATE, DELETE',
  short: 'INSERT INTO, UPDATE … SET, DELETE FROM, риск без WHERE',
  kind: 'review',
  theory: `
<pre><code>INSERT INTO users (username, city, balance) VALUES ('Oleg', 'Самара', 700);
INSERT INTO games (title, price) VALUES ('Hades', 1100), ('Hollow Knight', 650);  -- сразу несколько

UPDATE games SET price = price * 0.9 WHERE title = 'FIFA 24';
DELETE FROM orders WHERE id = 12;</code></pre>
<ul>
  <li><b>Без WHERE</b> <code>UPDATE</code> и <code>DELETE</code> затронут <b>все</b> строки таблицы.</li>
  <li>Хорошая привычка: сначала <code>SELECT … WHERE …</code> с тем же условием, убедиться, что выбираются нужные строки, — потом менять.</li>
  <li><code>id</code> с типом <code>SERIAL</code> не указываем — база выдаст его сама.</li>
  <li>Нельзя удалить запись, на которую ссылается внешний ключ: сначала удаляем зависимые строки.</li>
</ul>
<p class="note">Проверка запускает твой скрипт на чистой базе и сравнивает содержимое таблиц с эталоном. В песочнице изменения накапливаются — если что-то сломал, нажми «Сбросить базу».</p>`,
  tasks: [
    {
      id: 'insert-user',
      title: 'Новый пользователь',
      text: 'Добавь пользователя <b>Oleg</b> из города <b>Самара</b> с балансом <b>700</b>.',
      solution: "INSERT INTO users (username, city, balance) VALUES ('Oleg', 'Самара', 700);",
      check: { state: [USERS] },
      hint: "INSERT INTO users (username, city, balance) VALUES (...);",
    },
    {
      id: 'insert-games',
      title: 'Две игры одним запросом',
      text: 'Одним запросом <code>INSERT</code> добавь две игры: <b>Hades</b> за 1100 и <b>Hollow Knight</b> за 650 (именно в таком порядке).',
      solution: "INSERT INTO games (title, price) VALUES ('Hades', 1100), ('Hollow Knight', 650);",
      check: { state: [GAMES] },
      hint: 'VALUES (...), (...);',
    },
    {
      id: 'insert-null',
      title: 'Пользователь без города',
      text: 'Добавь пользователя <b>Nikita</b> с балансом 0 и <b>без города</b>. Затем выведи <b>username</b> всех пользователей, у которых город не указан.',
      solution: "INSERT INTO users (username, balance) VALUES ('Nikita', 0);\nSELECT username FROM users WHERE city IS NULL;",
      check: { result: true, state: [USERS] },
      requires: [{ re: 'IS\\s+NULL', msg: 'Для поиска пустых значений используй IS NULL.' }],
      hint: 'Просто не указывай city в INSERT — там будет NULL. Потом WHERE city IS NULL.',
    },
    {
      id: 'update-price',
      title: 'Скидка на FIFA',
      text: 'Снизь цену игры <b>FIFA 24</b> на 10%.',
      solution: "UPDATE games SET price = price * 0.9 WHERE title = 'FIFA 24';",
      check: { state: [GAMES] },
      hint: 'SET price = price * 0.9 и обязательно WHERE.',
    },
    {
      id: 'update-perm',
      title: 'Бонус для Перми',
      text: 'Всем пользователям из <b>Перми</b> увеличь баланс на 500.',
      solution: "UPDATE users SET balance = balance + 500 WHERE city = 'Пермь';",
      check: { state: [USERS] },
      hint: 'SET balance = balance + 500',
    },
    {
      id: 'delete-order',
      title: 'Удалить заказ',
      text: 'Удали заказ с <b>id = 12</b>.',
      solution: 'DELETE FROM orders WHERE id = 12;',
      check: { state: [ORDERS] },
    },
    {
      id: 'delete-zero',
      title: 'Пустые аккаунты',
      text: 'Удали всех пользователей с нулевым балансом.',
      solution: 'DELETE FROM users WHERE balance = 0;',
      check: { state: [USERS] },
    },
    {
      id: 'delete-celeste',
      title: 'Удалить игру с заказами',
      text: 'Удали игру <b>Celeste</b> из каталога. Учти, что её уже кто-то купил (внешний ключ не даст удалить игру просто так) — значит, сначала нужно удалить её заказы. Используй название игры, а не id.',
      solution: "DELETE FROM orders WHERE game_id IN (SELECT id FROM games WHERE title = 'Celeste');\nDELETE FROM games WHERE title = 'Celeste';",
      check: { state: [GAMES, ORDERS] },
      hint: "Два запроса: сначала DELETE FROM orders WHERE game_id = (SELECT id FROM games WHERE title = 'Celeste'), потом из games.",
    },
    {
      id: 'quiz-no-where',
      type: 'quiz',
      title: 'Вопрос: забыли WHERE',
      text: "Что сделает запрос <code>UPDATE users SET balance = 0;</code>?",
      options: [
        'Ошибка: нет WHERE',
        'Обнулит баланс первому пользователю',
        'Обнулит баланс всем пользователям',
        'Ничего не изменит',
      ],
      answer: 2,
      explain: 'Без WHERE изменение применяется ко всем строкам. PostgreSQL не переспрашивает!',
    },
  ],
};
