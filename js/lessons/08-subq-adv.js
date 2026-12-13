export default {
  id: '08-subq-adv',
  title: 'Подзапросы: скалярные, EXISTS, коррелированные',
  short: 'Подзапрос в SELECT и FROM, EXISTS / NOT EXISTS, коррелированные подзапросы',
  kind: 'new',
  theory: `
<h4>1. Скалярный подзапрос — возвращает одно значение</h4>
<pre><code>SELECT title, price
FROM games
WHERE price > (SELECT AVG(price) FROM games);   -- дороже средней</code></pre>
<p>Его можно писать и в <code>SELECT</code>: <code>SELECT title, price - (SELECT AVG(price) FROM games) AS diff FROM games;</code></p>

<h4>2. Подзапрос в FROM — «временная таблица»</h4>
<pre><code>SELECT AVG(spent)
FROM (
    SELECT user_id, SUM(total_price) AS spent
    FROM orders
    GROUP BY user_id
) AS t;                -- имя подзапроса: до PostgreSQL 16 обязательно, сейчас — желательно</code></pre>

<h4>3. EXISTS — «есть ли хотя бы одна строка?»</h4>
<pre><code>SELECT username
FROM users u
WHERE EXISTS (
    SELECT 1 FROM orders o
    WHERE o.user_id = u.id AND o.total_price > 2000
);</code></pre>

<h4>4. Коррелированный подзапрос</h4>
<p>Подзапрос ссылается на строку внешнего запроса (<code>u.id</code> выше) и выполняется <b>для каждой</b> его строки.</p>
<pre><code>SELECT u.username,
       (SELECT MAX(o.total_price) FROM orders o WHERE o.user_id = u.id) AS max_order
FROM users u;</code></pre>
<p class="note"><b>Ловушка NOT IN:</b> если подзапрос вернёт хотя бы один NULL, <code>NOT IN</code> вернёт пустой результат. <code>NOT EXISTS</code> такой проблемы не имеет.</p>`,
  tasks: [
    {
      id: 'above-avg',
      title: 'Дороже средней',
      text: 'Выведи <b>title</b> и <b>price</b> игр, цена которых выше средней цены всех игр.',
      solution: 'SELECT title, price FROM games WHERE price > (SELECT AVG(price) FROM games);',
      requires: [{ re: '\\(\\s*SELECT\\s+AVG', msg: 'Посчитай среднюю цену подзапросом (SELECT AVG(price) FROM games).' }],
    },
    {
      id: 'diff-avg',
      title: 'Отклонение от средней',
      text: 'Для каждой игры выведи <b>title</b>, <b>price</b> и разницу между её ценой и средней ценой всех игр, округлённую до 2 знаков.',
      solution: 'SELECT title, price, ROUND(price - (SELECT AVG(price) FROM games), 2) FROM games;',
      hint: 'Скалярный подзапрос прямо в SELECT.',
    },
    {
      id: 'exists',
      title: 'Крупные покупатели',
      text: 'С помощью <b>EXISTS</b> выведи <b>username</b> пользователей, у которых есть хотя бы один заказ дороже 2000.',
      solution: 'SELECT username FROM users u\nWHERE EXISTS (SELECT 1 FROM orders o WHERE o.user_id = u.id AND o.total_price > 2000);',
      requires: [{ re: '\\bEXISTS\\b', msg: 'Используй EXISTS.' }],
    },
    {
      id: 'not-exists',
      title: 'NOT EXISTS',
      text: 'С помощью <b>NOT EXISTS</b> выведи <b>username</b> пользователей без заказов.',
      solution: 'SELECT username FROM users u\nWHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.user_id = u.id);',
      requires: [{ re: 'NOT\\s+EXISTS', msg: 'Используй NOT EXISTS.' }],
    },
    {
      id: 'correlated-max',
      title: 'Самый дорогой заказ каждого',
      text: 'Для <b>каждого</b> пользователя выведи <b>username</b> и сумму его самого дорогого заказа (у кого заказов нет — пусто/NULL). Используй коррелированный подзапрос в SELECT, без JOIN и GROUP BY.',
      solution: 'SELECT u.username,\n       (SELECT MAX(o.total_price) FROM orders o WHERE o.user_id = u.id)\nFROM users u;',
      forbids: [{ re: '\\bJOIN\\b', msg: 'Реши без JOIN — подзапросом в SELECT.' }, { re: 'GROUP\\s+BY', msg: 'Реши без GROUP BY — подзапросом в SELECT.' }],
    },
    {
      id: 'from-subquery',
      title: 'Средние траты покупателя',
      text: 'Посчитай, сколько в среднем потратил один покупатель (среди тех, у кого есть заказы). Сначала посчитай сумму по каждому покупателю в подзапросе в FROM, потом возьми среднее. Выведи одно число.',
      solution: 'SELECT AVG(spent)\nFROM (SELECT user_id, SUM(total_price) AS spent FROM orders GROUP BY user_id) AS t;',
      requires: [{ re: 'FROM\\s*\\(\\s*SELECT', msg: 'Используй подзапрос в FROM: FROM (SELECT ...) AS t' }],
    },
    {
      id: 'above-own-avg',
      title: 'Выше своего среднего',
      text: 'Выведи <b>id</b>, <b>user_id</b> и <b>total_price</b> заказов, сумма которых больше средней суммы заказов <b>этого же</b> пользователя.',
      solution: 'SELECT o.id, o.user_id, o.total_price\nFROM orders o\nWHERE o.total_price > (SELECT AVG(o2.total_price) FROM orders o2 WHERE o2.user_id = o.user_id);',
      hint: 'Одна таблица orders дважды под разными псевдонимами: o (внешний) и o2 (внутри подзапроса).',
    },
    {
      id: 'quiz-not-in-null',
      type: 'quiz',
      title: 'Вопрос: ловушка NOT IN',
      text: 'Подзапрос <code>(SELECT city FROM users)</code> вернул <code>(\'Москва\', NULL)</code>. Что вернёт <code>SELECT 1 WHERE \'Казань\' NOT IN (SELECT city FROM users)</code>?',
      options: ['1', 'Пустой результат', 'Ошибку', 'NULL'],
      answer: 1,
      explain: "'Казань' <> NULL даёт NULL (неизвестно), поэтому всё условие NOT IN — не TRUE. Используй NOT EXISTS или отфильтруй NULL.",
    },
  ],
};
