export default {
  id: '05-group',
  title: 'Агрегатные функции, GROUP BY, HAVING',
  short: 'COUNT, SUM, AVG, MIN, MAX, COALESCE, GROUP BY, HAVING',
  kind: 'review',
  theory: `
<pre><code>SELECT u.username,
       COUNT(o.id)                     AS orders_count,   -- считает только не-NULL
       COALESCE(SUM(o.total_price), 0) AS spent           -- NULL → 0
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
WHERE u.city <> 'Москва'          -- фильтр СТРОК до группировки
GROUP BY u.username                -- все неагрегированные столбцы из SELECT
HAVING COUNT(o.id) >= 1            -- фильтр ГРУПП после подсчёта
ORDER BY spent DESC;</code></pre>
<ul>
  <li><code>COUNT(*)</code> считает строки, <code>COUNT(столбец)</code> — только не-NULL значения. После <code>LEFT JOIN</code> это важно!</li>
  <li><code>COUNT(DISTINCT столбец)</code> — число разных значений.</li>
  <li>Агрегатные функции нельзя писать в <code>WHERE</code> — для этого есть <code>HAVING</code>.</li>
</ul>
<p class="note">Дробные числа проверяются с точностью до 2 знаков после запятой, так что <code>ROUND(AVG(...), 2)</code> и просто <code>AVG(...)</code> одинаково засчитываются.</p>`,
  tasks: [
    {
      id: 'total',
      title: 'Выручка магазина',
      text: 'Выведи общую сумму всех заказов (один столбец, одна строка).',
      solution: 'SELECT SUM(total_price) FROM orders;',
    },
    {
      id: 'count-avg',
      title: 'Количество и средний чек',
      text: 'Выведи два числа: количество заказов и средний чек (среднюю сумму заказа).',
      solution: 'SELECT COUNT(*), ROUND(AVG(total_price), 2) FROM orders;',
    },
    {
      id: 'min-max',
      title: 'Самая дорогая и самая дешёвая покупка',
      text: 'Выведи максимальную и минимальную сумму заказа (в таком порядке).',
      solution: 'SELECT MAX(total_price), MIN(total_price) FROM orders;',
    },
    {
      id: 'distinct-games',
      title: 'Разные купленные игры',
      text: 'Сколько <b>разных</b> игр было куплено хотя бы раз? Выведи одно число.',
      solution: 'SELECT COUNT(DISTINCT game_id) FROM orders;',
      requires: [{ re: 'DISTINCT', msg: 'Используй COUNT(DISTINCT ...).' }],
    },
    {
      id: 'per-user',
      title: 'Траты покупателей',
      text: 'Для каждого пользователя, у которого есть заказы, выведи <b>username</b>, количество заказов и сумму всех его заказов. Отсортируй по сумме от большей к меньшей.',
      solution: 'SELECT u.username, COUNT(*), SUM(o.total_price)\nFROM users u\nJOIN orders o ON o.user_id = u.id\nGROUP BY u.username\nORDER BY SUM(o.total_price) DESC;',
      check: { result: true, ordered: true },
      hint: 'JOIN + GROUP BY u.username',
    },
    {
      id: 'all-users-count',
      title: 'Все пользователи и их заказы',
      text: 'Для <b>каждого</b> пользователя (включая тех, у кого нет заказов) выведи <b>username</b> и количество заказов. У кого заказов нет — должно быть 0.',
      solution: 'SELECT u.username, COUNT(o.id)\nFROM users u\nLEFT JOIN orders o ON o.user_id = u.id\nGROUP BY u.username;',
      hint: 'LEFT JOIN и COUNT(o.id), а не COUNT(*) — иначе пользователи без заказов получат 1.',
    },
    {
      id: 'coalesce',
      title: 'Сумма с нулями',
      text: 'Для каждого пользователя выведи <b>username</b> и сумму его заказов. У пользователей без заказов должно быть <b>0</b>, а не пусто.',
      solution: 'SELECT u.username, COALESCE(SUM(o.total_price), 0)\nFROM users u\nLEFT JOIN orders o ON o.user_id = u.id\nGROUP BY u.username;',
      requires: [{ re: 'COALESCE', msg: 'Замени NULL на 0 с помощью COALESCE.' }],
    },
    {
      id: 'having-genres',
      title: 'Популярные жанры',
      text: 'Выведи <b>name</b> жанров, к которым относится больше одной игры, и количество игр в них.',
      solution: 'SELECT ge.name, COUNT(*)\nFROM genres ge\nJOIN game_genres gg ON gg.genre_id = ge.id\nGROUP BY ge.name\nHAVING COUNT(*) > 1;',
      requires: [{ re: '\\bHAVING\\b', msg: 'Условие на количество в группе пишется в HAVING.' }],
    },
    {
      id: 'having-cities',
      title: 'Богатые города',
      text: 'Выведи города, где суммарный баланс пользователей больше 3000, и этот суммарный баланс.',
      solution: 'SELECT city, SUM(balance)\nFROM users\nGROUP BY city\nHAVING SUM(balance) > 3000;',
    },
    {
      id: 'where-having',
      title: 'WHERE и HAVING вместе',
      text: 'Учитывая только заказы дороже 500, найди пользователей, у которых таких заказов не меньше двух. Выведи <b>username</b> и количество таких заказов.',
      solution: 'SELECT u.username, COUNT(*)\nFROM users u\nJOIN orders o ON o.user_id = u.id\nWHERE o.total_price > 500\nGROUP BY u.username\nHAVING COUNT(*) >= 2;',
      requires: [{ re: '\\bWHERE\\b', msg: 'Отбор заказов (> 500) делается в WHERE.' }, { re: '\\bHAVING\\b', msg: 'Отбор групп (>= 2) делается в HAVING.' }],
      hint: 'WHERE o.total_price > 500 … GROUP BY … HAVING COUNT(*) >= 2',
    },
    {
      id: 'quiz-group',
      type: 'quiz',
      title: 'Вопрос: ошибка группировки',
      text: 'Почему запрос <code>SELECT city, username, COUNT(*) FROM users GROUP BY city;</code> выдаёт ошибку?',
      options: [
        'COUNT(*) нельзя использовать с GROUP BY',
        'username не в GROUP BY и не внутри агрегатной функции',
        'Нужно писать HAVING вместо GROUP BY',
        'В таблице users нет столбца city',
      ],
      answer: 1,
      explain: 'В группе «Москва» несколько пользователей — какой username показать, непонятно. Поэтому каждый столбец должен быть либо в GROUP BY, либо в агрегате.',
    },
  ],
};
