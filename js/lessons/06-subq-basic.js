export default {
  id: '06-subq-basic',
  title: 'Подзапросы с IN / NOT IN',
  short: 'Вложенный SELECT в WHERE',
  kind: 'review',
  theory: `
<p>Подзапрос — это <code>SELECT</code> внутри другого запроса. Сначала выполняется внутренний, его результат подставляется во внешний.</p>
<pre><code>-- игры, которых нет в заказах
SELECT title FROM games
WHERE id NOT IN (SELECT game_id FROM orders);

-- пользователи, купившие Minecraft
SELECT username FROM users
WHERE id IN (
    SELECT user_id FROM orders
    WHERE game_id = (SELECT id FROM games WHERE title = 'Minecraft')
);</code></pre>
<p class="note">В этих заданиях реши без JOIN — только подзапросами.</p>`,
  tasks: [
    {
      id: 'not-bought',
      title: 'Непроданные игры',
      text: 'Выведи <b>title</b> игр, которых нет ни в одном заказе.',
      solution: 'SELECT title FROM games WHERE id NOT IN (SELECT game_id FROM orders);',
      requires: [{ re: 'NOT\\s+IN\\s*\\(\\s*SELECT', msg: 'Используй NOT IN (SELECT ...).' }],
      forbids: [{ re: '\\bJOIN\\b', msg: 'Реши без JOIN — только подзапросом.' }],
    },
    {
      id: 'minecraft-buyers',
      title: 'Покупатели Minecraft',
      text: 'Выведи <b>username</b> пользователей, которые купили <b>Minecraft</b>. Не используй id игры напрямую — найди его подзапросом по названию.',
      solution: "SELECT username FROM users\nWHERE id IN (\n  SELECT user_id FROM orders\n  WHERE game_id IN (SELECT id FROM games WHERE title = 'Minecraft')\n);",
      requires: [{ re: '\\btitle\\b', msg: 'Найди игру подзапросом по названию (title).' }],
      forbids: [{ re: '\\bJOIN\\b', msg: 'Реши без JOIN — только подзапросами.' }, { re: 'game_id\\s*(=|IN\\s*\\()\\s*1\\b', msg: 'Не подставляй id игры числом — найди его подзапросом.' }],
      hint: 'Два уровня вложенности: users ← orders ← games.',
    },
    {
      id: 'survival-games',
      title: 'Игры жанра «Выживание»',
      text: 'Выведи <b>title</b> игр жанра <b>Выживание</b>.',
      solution: "SELECT title FROM games\nWHERE id IN (\n  SELECT game_id FROM game_genres\n  WHERE genre_id IN (SELECT id FROM genres WHERE name = 'Выживание')\n);",
      forbids: [{ re: '\\bJOIN\\b', msg: 'Реши без JOIN — только подзапросами.' }],
    },
    {
      id: 'no-orders-cities',
      title: 'Без заказов из Самары и Перми',
      text: 'Выведи <b>username</b> и <b>city</b> пользователей из Самары или Перми, у которых нет ни одного заказа.',
      solution: "SELECT username, city FROM users\nWHERE city IN ('Самара', 'Пермь')\n  AND id NOT IN (SELECT user_id FROM orders);",
      forbids: [{ re: '\\bJOIN\\b', msg: 'Реши без JOIN — только подзапросами.' }],
    },
    {
      id: 'expensive-buyers',
      title: 'Покупатели дорогих игр',
      text: 'Выведи <b>username</b> пользователей, которые купили хотя бы одну игру с ценой (<code>games.price</code>) от 2000 и выше.',
      solution: 'SELECT username FROM users\nWHERE id IN (\n  SELECT user_id FROM orders\n  WHERE game_id IN (SELECT id FROM games WHERE price >= 2000)\n);',
      forbids: [{ re: '\\bJOIN\\b', msg: 'Реши без JOIN — только подзапросами.' }],
    },
  ],
};
