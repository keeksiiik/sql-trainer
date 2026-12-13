const WITH_RULE = { re: '^\\s*WITH\\b', msg: 'Запрос должен начинаться с WITH.' };

export default {
  id: '09-cte',
  title: 'CTE: WITH',
  short: 'Общие табличные выражения, несколько CTE, рекурсия (бонус)',
  kind: 'new',
  theory: `
<p><b>CTE</b> (Common Table Expression) — именованный подзапрос, объявленный <i>до</i> основного запроса. Код читается сверху вниз, как рецепт.</p>
<pre><code>WITH user_totals AS (
    SELECT user_id, SUM(total_price) AS spent
    FROM orders
    GROUP BY user_id
)
SELECT u.username, t.spent
FROM user_totals t
JOIN users u ON u.id = t.user_id
WHERE t.spent > 2500;</code></pre>
<p>Несколько CTE пишутся через запятую, следующий может использовать предыдущий:</p>
<pre><code>WITH a AS (SELECT ...),
     b AS (SELECT ... FROM a)
SELECT * FROM b;</code></pre>
<h4>Рекурсивный CTE (бонус)</h4>
<pre><code>WITH RECURSIVE nums AS (
    SELECT 1 AS n           -- стартовая строка
    UNION ALL
    SELECT n + 1 FROM nums  -- шаг
    WHERE n < 5             -- условие остановки!
)
SELECT n FROM nums;</code></pre>`,
  tasks: [
    {
      id: 'user-totals',
      title: 'Крупные клиенты',
      text: 'С помощью CTE посчитай сумму заказов каждого пользователя и выведи <b>username</b> и эту сумму только для тех, кто потратил больше 2500.',
      solution: 'WITH user_totals AS (\n  SELECT user_id, SUM(total_price) AS spent FROM orders GROUP BY user_id\n)\nSELECT u.username, t.spent\nFROM user_totals t JOIN users u ON u.id = t.user_id\nWHERE t.spent > 2500;',
      requires: [WITH_RULE],
    },
    {
      id: 'share',
      title: 'Доля в выручке',
      text: 'Для каждого покупателя выведи <b>username</b>, сумму его заказов и его долю в общей выручке магазина в процентах, округлённую до <b>1</b> знака. Используй CTE.',
      solution: 'WITH totals AS (\n  SELECT user_id, SUM(total_price) AS spent FROM orders GROUP BY user_id\n)\nSELECT u.username, t.spent, ROUND(t.spent * 100 / (SELECT SUM(spent) FROM totals), 1)\nFROM totals t JOIN users u ON u.id = t.user_id;',
      requires: [WITH_RULE],
      hint: 'Общую выручку можно взять подзапросом (SELECT SUM(spent) FROM totals) или из отдельного CTE.',
    },
    {
      id: 'genre-revenue',
      title: 'Прибыльные жанры',
      text: `Используя <b>два</b> CTE:
<ol><li>посчитай выручку каждого жанра (сумма <code>total_price</code> заказов игр этого жанра);</li>
<li>посчитай среднюю выручку по жанрам;</li></ol>
выведи <b>name</b> жанра и его выручку для жанров, у которых выручка выше средней.`,
      solution: 'WITH genre_rev AS (\n  SELECT ge.name, SUM(o.total_price) AS revenue\n  FROM genres ge\n  JOIN game_genres gg ON gg.genre_id = ge.id\n  JOIN orders o ON o.game_id = gg.game_id\n  GROUP BY ge.name\n),\navg_rev AS (\n  SELECT AVG(revenue) AS a FROM genre_rev\n)\nSELECT name, revenue FROM genre_rev, avg_rev WHERE revenue > a;',
      requires: [WITH_RULE, { re: '\\)\\s*,\\s*[A-Za-z_]+\\s+AS\\s*\\(', msg: 'Нужно два CTE через запятую: WITH a AS (...), b AS (...)' }],
      hint: 'orders → game_genres можно соединить напрямую по game_id.',
    },
    {
      id: 'city-stats',
      title: 'Статистика городов',
      text: 'Через CTE посчитай для каждого города число пользователей и число заказов от жителей этого города. Выведи <b>city</b>, количество пользователей, количество заказов. Города без заказов тоже должны быть (с 0).',
      solution: 'WITH u_cnt AS (\n  SELECT city, COUNT(*) AS users_cnt FROM users GROUP BY city\n),\no_cnt AS (\n  SELECT u.city, COUNT(*) AS orders_cnt FROM orders o JOIN users u ON u.id = o.user_id GROUP BY u.city\n)\nSELECT u_cnt.city, users_cnt, COALESCE(orders_cnt, 0)\nFROM u_cnt LEFT JOIN o_cnt ON o_cnt.city = u_cnt.city;',
      requires: [WITH_RULE],
      hint: 'Два CTE (пользователи по городам и заказы по городам), затем LEFT JOIN по city.',
    },
    {
      id: 'recursive',
      title: '★ Рекурсия: числа от 1 до 10',
      text: 'Бонус. С помощью <code>WITH RECURSIVE</code> выведи числа от 1 до 10 (один столбец, по возрастанию).',
      solution: 'WITH RECURSIVE nums AS (\n  SELECT 1 AS n\n  UNION ALL\n  SELECT n + 1 FROM nums WHERE n < 10\n)\nSELECT n FROM nums;',
      check: { result: true, ordered: true },
      requires: [{ re: 'WITH\\s+RECURSIVE', msg: 'Используй WITH RECURSIVE.' }],
      hint: 'Не забудь условие остановки WHERE n < 10, иначе запрос будет бесконечным!',
    },
    {
      id: 'quiz-cte',
      type: 'quiz',
      title: 'Вопрос: зачем CTE',
      text: 'Чем CTE (<code>WITH</code>) отличается от создания обычной таблицы?',
      options: [
        'CTE сохраняется в базе навсегда',
        'CTE существует только во время выполнения одного запроса',
        'CTE работает только с одной таблицей',
        'CTE нельзя соединять через JOIN',
      ],
      answer: 1,
      explain: 'CTE — это часть запроса. После выполнения он исчезает. Если нужен «сохранённый запрос» — это VIEW (следующая тема).',
    },
  ],
};
