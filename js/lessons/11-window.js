const OVER_RULE = { re: '\\bOVER\\s*\\(', msg: 'Используй оконную функцию: ... OVER (...)' };

export default {
  id: '11-window',
  title: 'Оконные функции',
  short: 'OVER, PARTITION BY, ROW_NUMBER, RANK, нарастающий итог, LAG',
  kind: 'new',
  theory: `
<p>Агрегат с <code>GROUP BY</code> «схлопывает» строки в одну. <b>Оконная функция</b> считает то же самое, но <b>оставляет все строки</b> и добавляет результат рядом.</p>
<pre><code>SELECT id, user_id, total_price,
       SUM(total_price) OVER ()                       AS all_total,   -- по всей таблице
       SUM(total_price) OVER (PARTITION BY user_id)   AS user_total,  -- по «окну» пользователя
       ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY id) AS n      -- номер внутри окна
FROM orders;</code></pre>
<ul>
  <li><code>PARTITION BY</code> — на какие группы (окна) делить строки (как GROUP BY, но без схлопывания).</li>
  <li><code>ORDER BY</code> внутри <code>OVER</code> — порядок в окне. С ним <code>SUM</code> становится <b>нарастающим итогом</b>.</li>
  <li><code>ROW_NUMBER()</code> — 1, 2, 3…; <code>RANK()</code> — при равенстве одинаковый ранг и «дырка» (1, 1, 3); <code>DENSE_RANK()</code> — без дырки (1, 1, 2).</li>
  <li><code>LAG(x)</code> / <code>LEAD(x)</code> — значение из предыдущей / следующей строки.</li>
  <li>Оконные функции нельзя писать в <code>WHERE</code>. Чтобы отфильтровать по ним, оберни запрос в подзапрос или CTE.</li>
</ul>`,
  tasks: [
    {
      id: 'total-over',
      title: 'Общая сумма в каждой строке',
      text: 'Выведи для каждого заказа <b>id</b>, <b>total_price</b> и общую сумму всех заказов (одинаковую во всех строках).',
      solution: 'SELECT id, total_price, SUM(total_price) OVER () FROM orders;',
      requires: [OVER_RULE],
    },
    {
      id: 'partition',
      title: 'Сумма по пользователю',
      text: 'Выведи для каждого заказа <b>id</b>, <b>user_id</b>, <b>total_price</b> и сумму всех заказов <b>этого пользователя</b>.',
      solution: 'SELECT id, user_id, total_price, SUM(total_price) OVER (PARTITION BY user_id) FROM orders;',
      requires: [OVER_RULE, { re: 'PARTITION\\s+BY', msg: 'Нужен PARTITION BY.' }],
    },
    {
      id: 'row-number',
      title: 'Номер покупки',
      text: 'Пронумеруй заказы каждого пользователя в порядке возрастания <b>id</b> заказа: выведи <b>id</b>, <b>user_id</b> и номер (1 — первая покупка этого пользователя, 2 — вторая и т.д.).',
      solution: 'SELECT id, user_id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY id) FROM orders;',
      requires: [{ re: 'ROW_NUMBER\\s*\\(\\s*\\)\\s*OVER', msg: 'Используй ROW_NUMBER() OVER (...).' }],
    },
    {
      id: 'rank',
      title: 'Рейтинг по цене',
      text: 'Выведи <b>title</b>, <b>price</b> и место игры в рейтинге по цене (самая дорогая — 1-е место) с помощью <b>RANK()</b>. Отсортируй по месту, при равенстве — по названию.',
      solution: 'SELECT title, price, RANK() OVER (ORDER BY price DESC) AS place FROM games ORDER BY place, title;',
      check: { result: true, ordered: true },
      requires: [{ re: '\\bRANK\\s*\\(\\s*\\)\\s*OVER', msg: 'Используй RANK() OVER (...).' }],
    },
    {
      id: 'running-total',
      title: 'Нарастающий итог',
      text: 'Выведи <b>id</b> заказа, <b>total_price</b> и нарастающий итог выручки (сумма всех заказов с id не больше текущего). Отсортируй по id.',
      solution: 'SELECT id, total_price, SUM(total_price) OVER (ORDER BY id) FROM orders ORDER BY id;',
      check: { result: true, ordered: true },
      requires: [OVER_RULE],
    },
    {
      id: 'top1',
      title: 'Самая дорогая покупка каждого',
      text: 'Для каждого покупателя выведи <b>username</b>, <b>title</b> и <b>total_price</b> его самого дорогого заказа. Используй <b>ROW_NUMBER()</b> в подзапросе или CTE.',
      solution: 'WITH ranked AS (\n  SELECT u.username, g.title, o.total_price,\n         ROW_NUMBER() OVER (PARTITION BY o.user_id ORDER BY o.total_price DESC) AS rn\n  FROM orders o\n  JOIN users u ON u.id = o.user_id\n  JOIN games g ON g.id = o.game_id\n)\nSELECT username, title, total_price FROM ranked WHERE rn = 1;',
      requires: [{ re: 'ROW_NUMBER\\s*\\(\\s*\\)\\s*OVER', msg: 'Используй ROW_NUMBER() OVER (PARTITION BY ... ORDER BY ...).' }],
      hint: 'Внутри: ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY total_price DESC) AS rn. Снаружи: WHERE rn = 1.',
    },
    {
      id: 'lag',
      title: '★ Разница с предыдущим заказом',
      text: 'Бонус. Выведи <b>id</b>, <b>total_price</b> и разницу между суммой этого заказа и суммой предыдущего (по id). Для первого заказа — пусто (NULL). Отсортируй по id.',
      solution: 'SELECT id, total_price, total_price - LAG(total_price) OVER (ORDER BY id) FROM orders ORDER BY id;',
      check: { result: true, ordered: true },
      requires: [{ re: '\\bLAG\\s*\\(', msg: 'Используй LAG(...).' }],
    },
    {
      id: 'quiz-rank',
      type: 'quiz',
      title: 'Вопрос: RANK и DENSE_RANK',
      text: 'Цены: 3000, 2500, 2500, 2000. Какие места даст <code>RANK() OVER (ORDER BY price DESC)</code>?',
      options: ['1, 2, 3, 4', '1, 2, 2, 3', '1, 2, 2, 4', '1, 1, 2, 3'],
      answer: 2,
      explain: 'RANK оставляет «дырку» после одинаковых значений: 1, 2, 2, 4. DENSE_RANK дал бы 1, 2, 2, 3.',
    },
  ],
};
