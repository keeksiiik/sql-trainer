const USERS = 'SELECT id, username, balance FROM users ORDER BY id';
const ORDERS = 'SELECT id, user_id, game_id, total_price FROM orders ORDER BY id';
const GAMES = 'SELECT id, title, price FROM games ORDER BY id';
const BEGIN_RULE = { re: '\\b(BEGIN|START\\s+TRANSACTION)\\b', msg: 'Оберни действия в транзакцию: BEGIN; … COMMIT;' };

export default {
  id: '07-tx',
  title: 'Транзакции',
  short: 'BEGIN, COMMIT, ROLLBACK, SAVEPOINT, состояние ABORTED',
  kind: 'review',
  theory: `
<pre><code>BEGIN;
UPDATE users SET balance = balance - 500 WHERE username = 'Alex';
UPDATE users SET balance = balance + 500 WHERE username = 'Maria';
COMMIT;      -- или ROLLBACK; — отменить всё с момента BEGIN</code></pre>
<ul>
  <li>Без <code>BEGIN</code> каждый запрос сразу фиксируется (режим <b>autocommit</b>).</li>
  <li><code>SAVEPOINT имя;</code> — точка сохранения, <code>ROLLBACK TO имя;</code> — откат только до неё, транзакция продолжается.</li>
  <li>После ошибки внутри транзакции она переходит в состояние <b>ABORTED</b>: все команды игнорируются, а <code>COMMIT</code> срабатывает как <code>ROLLBACK</code>. Выход — <code>ROLLBACK</code> или <code>ROLLBACK TO точка</code>.</li>
</ul>
<p class="note">Под редактором есть индикатор состояния транзакции. Проверка работает как закрытие вкладки pgAdmin: всё, что не зафиксировано через COMMIT, пропадает.</p>
<p class="note">По умолчанию скрипт останавливается на первой ошибке (как pgAdmin). В заданиях, где ошибка — часть сценария, выполнение продолжается после ошибки (как в psql).</p>`,
  tasks: [
    {
      id: 'transfer',
      title: 'Перевод денег',
      text: 'В одной транзакции переведи <b>500</b> с баланса <b>Alex</b> на баланс <b>Maria</b>.',
      solution: "BEGIN;\nUPDATE users SET balance = balance - 500 WHERE username = 'Alex';\nUPDATE users SET balance = balance + 500 WHERE username = 'Maria';\nCOMMIT;",
      check: { state: [USERS] },
      requires: [BEGIN_RULE],
    },
    {
      id: 'purchase',
      title: 'Покупка игры',
      text: '<b>Polina</b> покупает <b>The Witcher 3</b> по текущей цене игры. В одной транзакции: добавь заказ и спиши деньги с её баланса. Используй подзапросы, чтобы найти id и цену по именам.',
      solution: "BEGIN;\nINSERT INTO orders (user_id, game_id, total_price)\nVALUES (\n  (SELECT id FROM users WHERE username = 'Polina'),\n  (SELECT id FROM games WHERE title = 'The Witcher 3'),\n  (SELECT price FROM games WHERE title = 'The Witcher 3')\n);\nUPDATE users SET balance = balance - (SELECT price FROM games WHERE title = 'The Witcher 3')\nWHERE username = 'Polina';\nCOMMIT;",
      check: { state: [USERS, ORDERS] },
      requires: [BEGIN_RULE],
      hint: 'VALUES ((SELECT id FROM users WHERE ...), (SELECT id FROM games WHERE ...), (SELECT price FROM games WHERE ...))',
    },
    {
      id: 'rollback',
      title: 'Передумал',
      text: 'Начни транзакцию, удали <b>все</b> заказы, посчитай, сколько их осталось (<code>SELECT COUNT(*)</code>), и <b>отмени</b> удаление.',
      solution: 'BEGIN;\nDELETE FROM orders;\nSELECT COUNT(*) FROM orders;\nROLLBACK;',
      check: { state: [ORDERS] },
      requires: [BEGIN_RULE, { re: '\\bDELETE\\b', msg: 'Внутри транзакции должен быть DELETE.' }, { re: '\\bROLLBACK\\b', msg: 'Отмени изменения через ROLLBACK.' }],
    },
    {
      id: 'savepoint',
      title: 'Точка сохранения',
      text: `В одной транзакции:
<ol><li>подними цены всех игр на 10%;</li>
<li>создай точку сохранения;</li>
<li>обнули балансы всех пользователей;</li>
<li>передумай насчёт балансов — откати только их (цены оставь);</li>
<li>зафиксируй транзакцию.</li></ol>`,
      solution: 'BEGIN;\nUPDATE games SET price = price * 1.1;\nSAVEPOINT prices_done;\nUPDATE users SET balance = 0;\nROLLBACK TO prices_done;\nCOMMIT;',
      check: { state: [GAMES, USERS] },
      requires: [BEGIN_RULE, { re: '\\bSAVEPOINT\\b', msg: 'Нужен SAVEPOINT.' }, { re: 'ROLLBACK\\s+TO', msg: 'Откати к точке сохранения: ROLLBACK TO имя;' }],
    },
    {
      id: 'savepoint-error',
      title: 'Ошибка внутри транзакции',
      allowErrors: true,
      text: `У <b>Ivan</b> баланс 0. Сценарий в одной транзакции:
<ol><li>создай точку сохранения;</li>
<li>попробуй списать с Ivan 449 — получишь ошибку CHECK (так и задумано);</li>
<li>откатись к точке сохранения, чтобы «вылечить» транзакцию;</li>
<li>пополни баланс Ivan на 1000;</li>
<li>зафиксируй.</li></ol>
В этом задании скрипт <b>продолжает выполняться после ошибки</b>.`,
      solution: "BEGIN;\nSAVEPOINT before_buy;\nUPDATE users SET balance = balance - 449 WHERE username = 'Ivan';\nROLLBACK TO before_buy;\nUPDATE users SET balance = balance + 1000 WHERE username = 'Ivan';\nCOMMIT;",
      check: { state: [USERS] },
      requires: [BEGIN_RULE, { re: 'ROLLBACK\\s+TO', msg: 'Нужен ROLLBACK TO точки сохранения.' }],
      hint: 'Если не откатиться к SAVEPOINT, транзакция останется ABORTED и COMMIT превратится в ROLLBACK.',
    },
    {
      id: 'quiz-aborted',
      type: 'quiz',
      title: 'Вопрос: COMMIT после ошибки',
      text: 'Внутри <code>BEGIN</code> выполнили два UPDATE, третий упал с ошибкой. Затем выполнили <code>COMMIT</code>. Что сохранится?',
      options: ['Первые два UPDATE', 'Ничего — COMMIT сработает как ROLLBACK', 'Все три UPDATE', 'Будет ошибка, транзакция останется открытой'],
      answer: 1,
      explain: 'После ошибки транзакция в состоянии ABORTED. COMMIT в этом состоянии выполняет ROLLBACK.',
    },
    {
      id: 'quiz-isolation',
      type: 'quiz',
      title: 'Вопрос: другая вкладка',
      text: 'В первой вкладке pgAdmin: <code>BEGIN; UPDATE games SET price = 0;</code> (без COMMIT). Во второй вкладке выполняют <code>SELECT price FROM games;</code>. Что увидят?',
      options: ['Нули', 'Старые цены', 'Ошибку блокировки', 'Пустой результат'],
      answer: 1,
      explain: 'Незафиксированные изменения видны только внутри своей транзакции. Остальные сессии видят старые данные до COMMIT.',
    },
    {
      id: 'quiz-autocommit',
      type: 'quiz',
      title: 'Вопрос: autocommit',
      text: 'Выполнили <code>DELETE FROM orders WHERE id = 1;</code> без BEGIN, а затем <code>ROLLBACK;</code>. Что будет?',
      options: [
        'Заказ вернётся',
        'Заказ удалён навсегда, ROLLBACK ничего не отменит (предупреждение: нет активной транзакции)',
        'Удалятся все заказы',
        'DELETE не выполнится без BEGIN',
      ],
      answer: 1,
      explain: 'В режиме autocommit каждая команда фиксируется сразу. ROLLBACK без BEGIN отменять нечего.',
    },
  ],
};
