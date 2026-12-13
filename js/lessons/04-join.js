export default {
  id: '04-join',
  title: 'Объединение таблиц: JOIN',
  short: 'INNER JOIN, LEFT JOIN, поиск отсутствующих связей, цепочки из 3–4 таблиц',
  kind: 'review',
  theory: `
<pre><code>-- INNER JOIN: только совпавшие строки
SELECT o.id, u.username
FROM orders o
JOIN users u ON u.id = o.user_id;

-- LEFT JOIN: все строки левой таблицы, справа NULL, если пары нет
SELECT u.username, o.id
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
WHERE o.id IS NULL;          -- пользователи БЕЗ заказов

-- цепочка: жанр → связь → игра
SELECT g.title, ge.name
FROM games g
JOIN game_genres gg ON gg.game_id = g.id
JOIN genres ge      ON ge.id = gg.genre_id;</code></pre>
<p>Короткие псевдонимы таблиц (<code>o</code>, <code>u</code>, <code>g</code>) экономят время. Если столбец есть в двух таблицах (например, <code>id</code>), обязательно укажи, из какой.</p>`,
  tasks: [
    {
      id: 'orders-users-games',
      title: 'Кто что купил',
      text: 'Для каждого заказа выведи: <b>id заказа</b>, <b>username</b> покупателя и <b>title</b> игры. Отсортируй по id заказа.',
      solution: 'SELECT o.id, u.username, g.title\nFROM orders o\nJOIN users u ON u.id = o.user_id\nJOIN games g ON g.id = o.game_id\nORDER BY o.id;',
      check: { result: true, ordered: true },
      hint: 'Две связи: orders → users и orders → games.',
    },
    {
      id: 'games-genres',
      title: 'Игры и жанры',
      text: 'Выведи пары <b>title</b> игры — <b>name</b> жанра (только игры, у которых жанр есть).',
      solution: 'SELECT g.title, ge.name\nFROM games g\nJOIN game_genres gg ON gg.game_id = g.id\nJOIN genres ge ON ge.id = gg.genre_id;',
      hint: 'games → game_genres → genres',
    },
    {
      id: 'games-genres-left',
      title: 'Все игры, даже без жанра',
      text: 'Выведи <b>title</b> игры и <b>name</b> жанра для <b>всех</b> игр — игры без жанра тоже должны попасть в результат (с пустым жанром).',
      solution: 'SELECT g.title, ge.name\nFROM games g\nLEFT JOIN game_genres gg ON gg.game_id = g.id\nLEFT JOIN genres ge ON ge.id = gg.genre_id;',
      requires: [{ re: '\\bLEFT\\s+(OUTER\\s+)?JOIN\\b', msg: 'Здесь нужен LEFT JOIN — иначе игры без жанра потеряются.' }],
      hint: 'Оба соединения должны быть LEFT JOIN — иначе второй JOIN «съест» строки с NULL.',
    },
    {
      id: 'users-no-orders',
      title: 'Пользователи без заказов',
      text: 'С помощью <b>LEFT JOIN</b> найди пользователей, которые ничего не покупали. Выведи <b>username</b>.',
      solution: 'SELECT u.username\nFROM users u\nLEFT JOIN orders o ON o.user_id = u.id\nWHERE o.id IS NULL;',
      requires: [{ re: '\\bLEFT\\s+(OUTER\\s+)?JOIN\\b', msg: 'Реши это через LEFT JOIN.' }],
      hint: 'LEFT JOIN orders … WHERE o.id IS NULL',
    },
    {
      id: 'games-no-orders',
      title: 'Игры, которые не купили',
      text: 'С помощью <b>LEFT JOIN</b> найди игры, которые никто ни разу не купил. Выведи <b>title</b> и <b>price</b>.',
      solution: 'SELECT g.title, g.price\nFROM games g\nLEFT JOIN orders o ON o.game_id = g.id\nWHERE o.id IS NULL;',
      requires: [{ re: '\\bLEFT\\s+(OUTER\\s+)?JOIN\\b', msg: 'Реши это через LEFT JOIN.' }],
    },
    {
      id: 'rpg-buyers',
      title: 'Покупатели RPG',
      text: 'Выведи <b>username</b> и <b>title</b> для всех покупок игр жанра <b>RPG</b>.',
      solution: "SELECT u.username, g.title\nFROM users u\nJOIN orders o ON o.user_id = u.id\nJOIN games g ON g.id = o.game_id\nJOIN game_genres gg ON gg.game_id = g.id\nJOIN genres ge ON ge.id = gg.genre_id\nWHERE ge.name = 'RPG';",
      hint: 'Цепочка из 5 таблиц: users → orders → games → game_genres → genres.',
    },
    {
      id: 'moscow-orders',
      title: 'Заказы москвичей',
      text: 'Выведи <b>username</b>, <b>title</b> и <b>total_price</b> всех заказов пользователей из Москвы. Сортировка: по сумме от большей к меньшей, при равной сумме — по имени пользователя.',
      solution: "SELECT u.username, g.title, o.total_price\nFROM orders o\nJOIN users u ON u.id = o.user_id\nJOIN games g ON g.id = o.game_id\nWHERE u.city = 'Москва'\nORDER BY o.total_price DESC, u.username;",
      check: { result: true, ordered: true },
      hint: 'ORDER BY o.total_price DESC, u.username',
    },
    {
      id: 'quiz-left',
      type: 'quiz',
      title: 'Вопрос: LEFT JOIN',
      text: 'В users 8 строк, у 3 пользователей нет заказов, у остальных 5 — в сумме 12 заказов. Сколько строк вернёт <code>SELECT * FROM users u LEFT JOIN orders o ON o.user_id = u.id</code>?',
      options: ['8', '12', '15', '20'],
      answer: 2,
      explain: '12 строк для пользователей с заказами + по одной строке с NULL для каждого из 3 пользователей без заказов = 15.',
    },
  ],
};
