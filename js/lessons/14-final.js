export default {
  id: '14-final',
  title: 'Итоговая контрольная',
  short: 'Задачи на все темы курса',
  kind: 'exam',
  noHints: true,
  theory: `
<p>Контрольная работа по всему курсу. Подсказок нет. Можно пользоваться песочницей и любыми конструкциями SQL.</p>
<p>Совет: сначала сделай запрос по частям (например, сначала JOIN, потом GROUP BY), проверяй промежуточный результат кнопкой «Выполнить», и только потом нажимай «Проверить».</p>`,
  tasks: [
    {
      id: 'top-revenue',
      title: 'Топ-3 игры по выручке',
      text: 'Выведи <b>title</b> и выручку (сумму заказов) трёх игр с наибольшей выручкой. Сортировка: по выручке от большей к меньшей, при равенстве — по названию по алфавиту.',
      solution: 'SELECT g.title, SUM(o.total_price) AS revenue\nFROM games g JOIN orders o ON o.game_id = g.id\nGROUP BY g.title\nORDER BY revenue DESC, g.title\nLIMIT 3;',
      check: { result: true, ordered: true },
    },
    {
      id: 'city-buyers',
      title: 'Покупатели по городам',
      text: 'Для каждого города выведи <b>city</b> и количество <b>разных</b> пользователей из этого города, сделавших хотя бы один заказ. Города без покупателей не выводи.',
      solution: 'SELECT u.city, COUNT(DISTINCT u.id)\nFROM users u JOIN orders o ON o.user_id = u.id\nGROUP BY u.city;',
    },
    {
      id: 'best-genres',
      title: 'Самые прибыльные жанры',
      text: 'Выведи <b>name</b> жанра (или жанров, если их несколько) с максимальной выручкой и саму выручку.',
      solution: 'WITH rev AS (\n  SELECT ge.name, SUM(o.total_price) AS revenue\n  FROM genres ge\n  JOIN game_genres gg ON gg.genre_id = ge.id\n  JOIN orders o ON o.game_id = gg.game_id\n  GROUP BY ge.name\n)\nSELECT name, revenue FROM rev WHERE revenue = (SELECT MAX(revenue) FROM rev);',
    },
    {
      id: 'many-genres',
      title: 'Разносторонние игроки',
      text: 'Выведи <b>username</b> и количество разных жанров среди купленных ими игр — только для тех, у кого таких жанров не меньше 4.',
      solution: 'SELECT u.username, COUNT(DISTINCT gg.genre_id)\nFROM users u\nJOIN orders o ON o.user_id = u.id\nJOIN game_genres gg ON gg.game_id = o.game_id\nGROUP BY u.username\nHAVING COUNT(DISTINCT gg.genre_id) >= 4;',
    },
    {
      id: 'sofia-buys',
      title: 'Покупка в транзакции',
      text: '<b>Sofia</b> покупает <b>Portal 2</b> по текущей цене. В одной транзакции создай заказ и спиши деньги с её баланса. Ищи id и цену по названиям, не подставляй числа вручную.',
      solution: "BEGIN;\nINSERT INTO orders (user_id, game_id, total_price)\nSELECT u.id, g.id, g.price FROM users u, games g\nWHERE u.username = 'Sofia' AND g.title = 'Portal 2';\nUPDATE users SET balance = balance - (SELECT price FROM games WHERE title = 'Portal 2')\nWHERE username = 'Sofia';\nCOMMIT;",
      check: { state: ['SELECT id, username, balance FROM users ORDER BY id', 'SELECT id, user_id, game_id, total_price FROM orders ORDER BY id'] },
      requires: [{ re: '\\b(BEGIN|START\\s+TRANSACTION)\\b', msg: 'Нужна транзакция: BEGIN; … COMMIT;' }],
      forbids: [{ re: '\\b700\\b', msg: 'Не подставляй цену числом — возьми её из таблицы games.' }],
    },
    {
      id: 'game-sales-view',
      title: 'Представление продаж',
      text: 'Создай представление <b>game_sales</b> со столбцами <b>title</b>, <b>sold_count</b> (сколько раз купили), <b>revenue</b> (сумма продаж, 0 если не продавалась) для <b>всех</b> игр.',
      solution: 'CREATE VIEW game_sales AS\nSELECT g.title, COUNT(o.id) AS sold_count, COALESCE(SUM(o.total_price), 0) AS revenue\nFROM games g LEFT JOIN orders o ON o.game_id = g.id\nGROUP BY g.title;',
      check: {
        asserts: [{ sql: "SELECT EXISTS (SELECT 1 FROM information_schema.views WHERE table_name = 'game_sales')", msg: 'Представление game_sales не найдено.' }],
        state: ['SELECT title, sold_count, revenue FROM game_sales ORDER BY title'],
      },
    },
    {
      id: 'second-purchase',
      title: 'Вторая покупка',
      text: 'Для каждого пользователя, сделавшего хотя бы две покупки, выведи <b>username</b> и <b>title</b> его <b>второй</b> покупки (по порядку id заказов).',
      solution: 'SELECT username, title FROM (\n  SELECT u.username, g.title, ROW_NUMBER() OVER (PARTITION BY o.user_id ORDER BY o.id) AS rn\n  FROM orders o JOIN users u ON u.id = o.user_id JOIN games g ON g.id = o.game_id\n) t\nWHERE rn = 2;',
    },
    {
      id: 'param-city',
      type: 'param',
      title: 'Параметризованный отчёт',
      text: 'Напиши параметризованный запрос: <b>username</b> и сумма заказов пользователей из города <code>$1</code> (только тех, у кого есть заказы).',
      solution: 'SELECT u.username, SUM(o.total_price) FROM users u JOIN orders o ON o.user_id = u.id WHERE u.city = $1 GROUP BY u.username',
      params: [['Москва'], ['Пермь'], ["Москва' OR '1'='1"]],
      requires: [{ re: '\\$1', msg: 'Используй параметр $1.' }],
    },
  ],
};
