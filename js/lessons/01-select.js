export default {
  id: '01-select',
  title: 'SELECT: выборка, фильтрация, сортировка',
  short: 'SELECT, WHERE, ORDER BY, LIMIT, LIKE, IN, BETWEEN, IS NULL',
  kind: 'review',
  theory: `
<p>Порядок частей запроса всегда одинаковый:</p>
<pre><code>SELECT столбцы            -- что вывести
FROM таблица              -- откуда
WHERE условие             -- какие строки оставить
ORDER BY столбец DESC     -- как отсортировать
LIMIT 3;                  -- сколько строк вывести</code></pre>
<ul>
  <li><code>AS</code> — псевдоним: <code>price * 0.9 AS "Цена со скидкой"</code> (двойные кавычки — для имён с пробелами и русскими буквами).</li>
  <li>Строки — только в <b>одинарных</b> кавычках: <code>WHERE city = 'Москва'</code>.</li>
  <li><code>AND</code> выполняется раньше <code>OR</code> — ставь скобки: <code>WHERE (a OR b) AND c</code>.</li>
  <li><code>BETWEEN 500 AND 1500</code> — включая границы; <code>IN ('Москва', 'Казань')</code>, <code>NOT IN (...)</code>.</li>
  <li><code>LIKE 'C%'</code> — с учётом регистра, <code>ILIKE 'c%'</code> — без. <code>%</code> — любые символы, <code>_</code> — ровно один.</li>
  <li><code>IS NULL</code> / <code>IS NOT NULL</code> — сравнение <code>= NULL</code> не работает!</li>
</ul>`,
  tasks: [
    {
      id: 'names-cities',
      title: 'Пользователи и города',
      text: 'Выведи <b>username</b> и <b>city</b> всех пользователей.',
      solution: 'SELECT username, city FROM users;',
      hint: 'SELECT столбец1, столбец2 FROM таблица;',
    },
    {
      id: 'expensive',
      title: 'Дорогие игры',
      text: 'Выведи <b>title</b> и <b>price</b> игр дороже 1000, от самой дорогой к самой дешёвой.',
      solution: 'SELECT title, price FROM games WHERE price > 1000 ORDER BY price DESC;',
      check: { result: true, ordered: true },
      hint: 'WHERE price > 1000, затем ORDER BY price DESC.',
    },
    {
      id: 'cheapest3',
      title: 'Три самые дешёвые',
      text: 'Выведи <b>title</b> и <b>price</b> трёх самых дешёвых игр (сначала самая дешёвая).',
      solution: 'SELECT title, price FROM games ORDER BY price LIMIT 3;',
      check: { result: true, ordered: true },
      requires: [{ re: '\\bLIMIT\\b', msg: 'Используй LIMIT.' }],
      hint: 'ORDER BY price (по возрастанию) + LIMIT 3.',
    },
    {
      id: 'and-or',
      title: 'Скобки в условиях',
      text: 'Выведи <b>username</b>, <b>city</b>, <b>balance</b> пользователей из Москвы <b>или</b> Казани, у которых баланс больше 1000.',
      solution: "SELECT username, city, balance FROM users WHERE (city = 'Москва' OR city = 'Казань') AND balance > 1000;",
      hint: 'AND выполняется раньше OR. Без скобок условие «balance > 1000» применится только к Казани.',
    },
    {
      id: 'between',
      title: 'Диапазон цен',
      text: 'Выведи <b>title</b> и <b>price</b> игр с ценой от 500 до 1500 включительно.',
      solution: 'SELECT title, price FROM games WHERE price BETWEEN 500 AND 1500;',
      hint: 'BETWEEN 500 AND 1500 включает обе границы.',
    },
    {
      id: 'ilike',
      title: 'Поиск по шаблону',
      text: 'Выведи <b>title</b> игр, название которых начинается на букву «c» — неважно, большую или маленькую.',
      solution: "SELECT title FROM games WHERE title ILIKE 'c%';",
      requires: [{ re: '\\bI?LIKE\\b', msg: 'Используй LIKE или ILIKE.' }],
      hint: "ILIKE не учитывает регистр: title ILIKE 'c%'.",
    },
    {
      id: 'not-in',
      title: 'Исключаем города',
      text: 'Выведи <b>username</b> и <b>city</b> пользователей, которые живут <b>не</b> в Москве и <b>не</b> в Перми. Отсортируй по имени по алфавиту.',
      solution: "SELECT username, city FROM users WHERE city NOT IN ('Москва', 'Пермь') ORDER BY username;",
      check: { result: true, ordered: true },
      hint: "city NOT IN ('Москва', 'Пермь')",
    },
    {
      id: 'aliases',
      title: 'Псевдонимы',
      text: 'Выведи два столбца: название игры с заголовком <b>Игра</b> и цену со скидкой 10% с заголовком <b>Цена со скидкой</b>.',
      solution: 'SELECT title AS "Игра", price * 0.9 AS "Цена со скидкой" FROM games;',
      check: { result: true, names: true },
      hint: 'Имена с пробелами и русскими буквами — в двойных кавычках: AS "Цена со скидкой".',
    },
    {
      id: 'quiz-null',
      type: 'quiz',
      title: 'Вопрос: NULL',
      text: 'Как правильно выбрать пользователей, у которых не указан город?',
      options: [
        "WHERE city = NULL",
        "WHERE city IS NULL",
        "WHERE city = ''",
        "WHERE city == NULL",
      ],
      answer: 1,
      explain: 'NULL — это «неизвестно», с ним нельзя сравнивать через =. Только IS NULL / IS NOT NULL.',
    },
  ],
};
