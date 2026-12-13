const viewExists = (v) => `SELECT EXISTS (SELECT 1 FROM information_schema.views WHERE table_name = '${v}')`;
const ORDER_DETAILS = `CREATE VIEW order_details AS
SELECT o.id AS order_id, u.username, g.title, o.total_price
FROM orders o
JOIN users u ON u.id = o.user_id
JOIN games g ON g.id = o.game_id;`;

export default {
  id: '10-view',
  title: 'Представления: VIEW',
  short: 'CREATE VIEW, CREATE OR REPLACE VIEW, DROP VIEW',
  kind: 'new',
  theory: `
<p><b>Представление (VIEW)</b> — сохранённый в базе запрос с именем. Данных оно не хранит: каждый раз, когда к нему обращаются, запрос выполняется заново по актуальным таблицам.</p>
<pre><code>CREATE VIEW order_details AS
SELECT o.id AS order_id, u.username, g.title, o.total_price
FROM orders o
JOIN users u ON u.id = o.user_id
JOIN games g ON g.id = o.game_id;

-- дальше с ним работают как с таблицей
SELECT username, SUM(total_price)
FROM order_details
GROUP BY username;

CREATE OR REPLACE VIEW order_details AS ...;  -- изменить (можно только добавлять столбцы в конец)
DROP VIEW order_details;                       -- удалить</code></pre>
<p>Зачем: спрятать сложные JOIN, дать «готовый отчёт», ограничить доступ к столбцам (например, показывать пользователей без баланса).</p>`,
  tasks: [
    {
      id: 'create-order-details',
      title: 'Детали заказов',
      text: 'Создай представление <b>order_details</b> со столбцами <b>order_id</b>, <b>username</b>, <b>title</b>, <b>total_price</b> — по одной строке на каждый заказ.',
      solution: ORDER_DETAILS,
      check: {
        asserts: [{ sql: viewExists('order_details'), msg: 'Представление order_details не найдено.' }],
        state: ['SELECT order_id, username, title, total_price FROM order_details ORDER BY order_id'],
      },
    },
    {
      id: 'use-view',
      title: 'Отчёт по представлению',
      setup: ORDER_DETAILS,
      text: 'Представление <b>order_details</b> уже создано (если в песочнице его нет — нажми «Сбросить базу»). Используя только его, выведи <b>username</b> и общую сумму заказов каждого пользователя.',
      solution: 'SELECT username, SUM(total_price) FROM order_details GROUP BY username;',
      requires: [{ re: '\\border_details\\b', msg: 'Используй представление order_details.' }],
      forbids: [{ re: '\\bJOIN\\b', msg: 'JOIN уже спрятан внутри представления — здесь он не нужен.' }],
    },
    {
      id: 'user-stats',
      title: 'Статистика пользователей',
      text: 'Создай представление <b>user_stats</b> со столбцами <b>username</b>, <b>city</b>, <b>orders_count</b> (число заказов), <b>total_spent</b> (сумма заказов, 0 если заказов нет). В нём должны быть <b>все</b> пользователи.',
      solution: 'CREATE VIEW user_stats AS\nSELECT u.username, u.city, COUNT(o.id) AS orders_count, COALESCE(SUM(o.total_price), 0) AS total_spent\nFROM users u\nLEFT JOIN orders o ON o.user_id = u.id\nGROUP BY u.username, u.city;',
      check: {
        asserts: [{ sql: viewExists('user_stats'), msg: 'Представление user_stats не найдено.' }],
        state: ['SELECT username, city, orders_count, total_spent FROM user_stats ORDER BY username'],
      },
    },
    {
      id: 'live-view',
      title: 'Представление «живое»',
      setup: ORDER_DETAILS,
      text: 'Представление <b>order_details</b> уже создано. Добавь заказ: <b>Sofia</b> (id 7) купила <b>Portal 2</b> (id 6) за 700. Затем выведи из <b>order_details</b> все заказы Sofia (все столбцы представления).',
      solution: "INSERT INTO orders (user_id, game_id, total_price) VALUES (7, 6, 700);\nSELECT * FROM order_details WHERE username = 'Sofia';",
      requires: [{ re: '\\border_details\\b', msg: 'Выбери данные из представления order_details.' }],
      success: 'Верно! Новый заказ сразу появился в представлении — VIEW не хранит данные, а каждый раз выполняет запрос заново.',
    },
    {
      id: 'public-users',
      title: 'Скрываем баланс',
      text: 'Создай представление <b>public_users</b>, в котором есть только <b>id</b>, <b>username</b> и <b>city</b> пользователей (баланс — секрет!).',
      solution: 'CREATE VIEW public_users AS SELECT id, username, city FROM users;',
      check: {
        asserts: [
          { sql: viewExists('public_users'), msg: 'Представление public_users не найдено.' },
          { sql: "SELECT NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'public_users' AND column_name = 'balance')", msg: 'В представлении не должно быть столбца balance.' },
        ],
        state: ['SELECT id, username, city FROM public_users ORDER BY id'],
      },
    },
    {
      id: 'drop-view',
      title: 'Удалить представление',
      setup: ORDER_DETAILS,
      text: 'Удали представление <b>order_details</b>.',
      solution: 'DROP VIEW order_details;',
      check: {
        asserts: [
          { sql: "SELECT NOT EXISTS (SELECT 1 FROM information_schema.views WHERE table_name = 'order_details')", msg: 'Представление order_details всё ещё существует.' },
          { sql: 'SELECT COUNT(*) = 12 FROM orders', msg: 'Таблица orders не должна пострадать!' },
        ],
      },
    },
    {
      id: 'quiz-view-data',
      type: 'quiz',
      title: 'Вопрос: что хранит VIEW',
      text: 'Что хранится в базе после <code>CREATE VIEW ...</code>?',
      options: ['Копия всех данных из запроса', 'Только текст (определение) запроса', 'Индекс по таблицам запроса', 'Ничего, VIEW исчезает после запроса'],
      answer: 1,
      explain: 'Обычное представление хранит только определение запроса. (Есть ещё MATERIALIZED VIEW — оно хранит результат, но его нужно обновлять вручную.)',
    },
  ],
};
