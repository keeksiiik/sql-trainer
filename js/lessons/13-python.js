const SEARCH = "SELECT o.id, g.title, o.total_price FROM orders o JOIN users u ON u.id = o.user_id JOIN games g ON g.id = o.game_id WHERE u.username = '{input}'";

export default {
  id: '13-python',
  title: 'Python + PostgreSQL и SQL-инъекции',
  short: 'psycopg, параметризованные запросы, commit, SQL-инъекции',
  kind: 'new',
  theory: `
<h4>Подключение из Python (psycopg 3)</h4>
<pre><code class="py">pip install "psycopg[binary]"</code></pre>
<pre><code class="py">import psycopg

with psycopg.connect("dbname=game_shop user=postgres password=... host=localhost") as conn:
    with conn.cursor() as cur:
        cur.execute("SELECT title, price FROM games WHERE price < %s", (1000,))
        for title, price in cur.fetchall():
            print(title, price)

        cur.execute(
            "INSERT INTO users (username, city) VALUES (%s, %s)",
            ("Oleg", "Самара"),
        )
    conn.commit()   # psycopg НЕ в режиме autocommit: без commit изменения пропадут!</code></pre>
<ul>
  <li><code>fetchone()</code> — одна строка (кортеж) или <code>None</code>, <code>fetchall()</code> — список кортежей.</li>
  <li>Параметры передаются <b>отдельно</b> — вторым аргументом, кортежем: <code>(1000,)</code> — запятая обязательна!</li>
  <li><code>with psycopg.connect(...)</code> при выходе без ошибки сам делает commit, при ошибке — rollback.</li>
</ul>
<h4>SQL-инъекция</h4>
<pre><code class="py">name = input("Имя: ")
cur.execute(f"SELECT * FROM users WHERE username = '{name}'")   # ОПАСНО!</code></pre>
<p>Если ввести <code>' OR '1'='1</code>, получится <code>WHERE username = '' OR '1'='1'</code> — условие истинно для всех строк. А ввод <code>'; DELETE FROM orders; --</code> удалит все заказы.</p>
<pre><code class="py">cur.execute("SELECT * FROM users WHERE username = %s", (name,))   # безопасно</code></pre>
<p>При параметризованном запросе значение передаётся в базу <b>отдельно от текста запроса</b> и никогда не становится частью SQL-кода.</p>
<p class="note">В этом тренажёре нет Python, поэтому параметры пишутся так, как их видит сам PostgreSQL: <code>$1</code>, <code>$2</code>… В psycopg на их месте пишут <code>%s</code>.</p>`,
  tasks: [
    {
      id: 'quiz-safe',
      type: 'quiz',
      title: 'Вопрос: безопасный код',
      text: 'Какой вариант защищён от SQL-инъекции?',
      options: [
        'cur.execute(f"SELECT * FROM users WHERE username = \'{name}\'")',
        'cur.execute("SELECT * FROM users WHERE username = \'" + name + "\'")',
        'cur.execute("SELECT * FROM users WHERE username = %s", (name,))',
        'cur.execute("SELECT * FROM users WHERE username = \'{}\'".format(name))',
      ],
      answer: 2,
      explain: 'Только передача параметров вторым аргументом безопасна. f-строки, + и .format() просто склеивают текст.',
    },
    {
      id: 'inject-all',
      type: 'injection',
      title: 'Взлом поиска заказов',
      template: SEARCH,
      text: 'Программа показывает заказы пользователя по имени и подставляет ввод прямо в текст запроса (как f-строка). Подбери такой ввод, чтобы программа показала <b>все 12</b> заказов магазина.',
      solution: "' OR '1'='1",
      check: { minRows: 12 },
      hint: "Закрой кавычку и добавь условие, которое всегда истинно: ' OR '1'='1",
      success: 'Взломано! Вот почему нельзя склеивать SQL из пользовательского ввода.',
    },
    {
      id: 'inject-delete',
      type: 'injection',
      title: 'Разрушительная инъекция',
      template: SEARCH,
      text: 'Тот же поиск. Подбери ввод, после которого из базы пропадут <b>все заказы</b>. (Это учебная база — её можно сбросить.)',
      solution: "'; DELETE FROM orders; --",
      check: { asserts: [{ sql: 'SELECT COUNT(*) = 0 FROM orders', msg: 'Заказы всё ещё на месте.' }] },
      hint: "Закрой кавычку, заверши запрос точкой с запятой, напиши свой запрос, а остаток «закомментируй» через --",
    },
    {
      id: 'inject-balance',
      type: 'injection',
      title: 'Инъекция в UPDATE',
      template: "UPDATE users SET city = '{input}' WHERE username = 'Ivan'",
      text: 'Ivan может поменять свой город в профиле, и программа строит UPDATE склейкой строк. Подбери «город», после которого у Ivan станет баланс <b>100000</b>.',
      solution: "Казань', balance = '100000",
      check: { asserts: [{ sql: "SELECT balance = 100000 FROM users WHERE username = 'Ivan'", msg: 'Баланс Ivan не равен 100000.' }] },
      hint: "После city = '...' в SET можно через запятую изменить ещё один столбец.",
    },
    {
      id: 'param-price',
      type: 'param',
      title: 'Параметризованный запрос: цена',
      text: 'Напиши запрос, который выводит <b>title</b> и <b>price</b> игр дешевле, чем параметр <code>$1</code>, отсортированные по цене. Он будет проверен с разными значениями параметра.',
      solution: 'SELECT title, price FROM games WHERE price < $1 ORDER BY price',
      params: [[1000], [500], [0], [10000]],
      check: { ordered: true },
      requires: [{ re: '\\$1', msg: 'Используй параметр $1 вместо конкретного числа.' }],
    },
    {
      id: 'param-user',
      type: 'param',
      title: 'Безопасный поиск заказов',
      text: 'Перепиши уязвимый поиск безопасно: выведи <b>id</b> заказа, <b>title</b> игры и <b>total_price</b> для пользователя с именем <code>$1</code>. Тесты будут пробовать и обычные имена, и инъекции.',
      solution: SEARCH.replace("'{input}'", '$1'),
      params: [['Alex'], ['Maria'], ["' OR '1'='1"], ["'; DELETE FROM orders; --"]],
      requires: [{ re: '\\$1', msg: 'Используй параметр $1.' }],
      forbids: [{ re: "'\\$1'", msg: "Параметр не нужно брать в кавычки: пиши $1, а не '$1'." }],
      success: 'Отлично! С параметром ввод «\' OR \'1\'=\'1» — это просто странное имя, а не часть SQL.',
    },
    {
      id: 'quiz-commit',
      type: 'quiz',
      title: 'Вопрос: commit',
      text: 'Программа выполнила <code>cur.execute("INSERT INTO users ...", (...))</code> и завершилась, но пользователь в базе не появился (with не использовался). Почему?',
      options: ['Ошибка в SQL', 'Не вызвали conn.commit() — psycopg по умолчанию работает в транзакции', 'Нужно было вызвать cur.fetchall()', 'INSERT нельзя выполнять из Python'],
      answer: 1,
      explain: 'psycopg неявно начинает транзакцию (BEGIN) перед первым запросом. Без commit() при закрытии соединения она откатится.',
    },
    {
      id: 'quiz-tuple',
      type: 'quiz',
      title: 'Вопрос: найди ошибку',
      text: 'Что не так в строке <code>cur.execute("SELECT title FROM games WHERE price &lt; %s", (1000))</code>?',
      options: [
        'Нужно писать $1 вместо %s',
        '(1000) — это просто число, а не кортеж; нужно (1000,)',
        'Нельзя сравнивать price с числом',
        'Всё правильно',
      ],
      answer: 1,
      explain: 'Кортеж из одного элемента пишется с запятой: (1000,). Можно также передать список: [1000].',
    },
    {
      id: 'quiz-fetchone',
      type: 'quiz',
      title: 'Вопрос: fetchone',
      text: 'Что вернёт <code>cur.fetchone()</code> после <code>cur.execute("SELECT COUNT(*) FROM orders")</code>?',
      options: ['12', '(12,)', '[12]', '[(12,)]'],
      answer: 1,
      explain: 'fetchone() возвращает одну строку — кортеж. Само число: cur.fetchone()[0].',
    },
  ],
};
