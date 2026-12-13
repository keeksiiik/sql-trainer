-- Учебная база данных game_shop
-- Этот файл выполняется при каждом сбросе базы и перед каждой проверкой задания.
-- Если ваш «эталонный» набор отличается — замените данные ниже, затем
-- запустите `node tools/validate.mjs`, чтобы убедиться, что эталонные решения всё ещё проходят.

CREATE TABLE users (
    id       SERIAL PRIMARY KEY,
    username VARCHAR(50)   NOT NULL UNIQUE,
    city     VARCHAR(50),
    balance  NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (balance >= 0)
);

CREATE TABLE games (
    id    SERIAL PRIMARY KEY,
    title VARCHAR(100)  NOT NULL UNIQUE,
    price NUMERIC(10,2) NOT NULL CHECK (price >= 0)
);

CREATE TABLE genres (
    id   SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE game_genres (
    game_id  INTEGER NOT NULL REFERENCES games(id),
    genre_id INTEGER NOT NULL REFERENCES genres(id),
    PRIMARY KEY (game_id, genre_id)
);

CREATE TABLE orders (
    id          SERIAL PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    game_id     INTEGER NOT NULL REFERENCES games(id),
    total_price NUMERIC(10,2) NOT NULL CHECK (total_price >= 0)
);

INSERT INTO users (username, city, balance) VALUES
    ('Alex',   'Москва', 5000.00),
    ('Maria',  'Казань', 3200.00),
    ('Dmitry', 'Самара', 1500.00),
    ('Anna',   'Москва',  800.00),
    ('Kirill', 'Пермь',  2500.00),
    ('Ivan',   'Казань',    0.00),
    ('Sofia',  'Самара', 1200.00),
    ('Polina', 'Пермь',  4000.00);

INSERT INTO games (title, price) VALUES
    ('Minecraft',       1500.00),
    ('FIFA 24',         3000.00),
    ('Cyberpunk 2077',  2500.00),
    ('Forza Horizon 5', 2000.00),
    ('Terraria',         449.00),
    ('Portal 2',         700.00),
    ('Stardew Valley',   600.00),
    ('The Witcher 3',   1200.00),
    ('Celeste',          888.00);

INSERT INTO genres (name) VALUES
    ('Песочница'), ('Выживание'), ('Спорт'), ('Платформер'),
    ('Головоломка'), ('RPG'), ('Симулятор'), ('Гонки');

-- 12 связей; у Celeste (id=9) жанров нет
INSERT INTO game_genres (game_id, genre_id) VALUES
    (1, 1), (1, 2),          -- Minecraft: Песочница, Выживание
    (2, 3),                  -- FIFA 24: Спорт
    (3, 6),                  -- Cyberpunk 2077: RPG
    (4, 8),                  -- Forza Horizon 5: Гонки
    (5, 1), (5, 2), (5, 4),  -- Terraria: Песочница, Выживание, Платформер
    (6, 5),                  -- Portal 2: Головоломка
    (7, 7), (7, 6),          -- Stardew Valley: Симулятор, RPG
    (8, 6);                  -- The Witcher 3: RPG

-- 12 заказов на сумму 14886.00; Ivan, Sofia, Polina ничего не покупали;
-- The Witcher 3 никто не купил
INSERT INTO orders (user_id, game_id, total_price) VALUES
    (1, 1, 1500.00),  -- Alex   Minecraft
    (1, 3, 2500.00),  -- Alex   Cyberpunk 2077
    (1, 5,  449.00),  -- Alex   Terraria
    (2, 2, 3000.00),  -- Maria  FIFA 24
    (2, 7,  600.00),  -- Maria  Stardew Valley
    (3, 1, 1500.00),  -- Dmitry Minecraft
    (3, 6,  700.00),  -- Dmitry Portal 2
    (4, 4, 2000.00),  -- Anna   Forza Horizon 5
    (4, 5,  449.00),  -- Anna   Terraria
    (5, 9,  888.00),  -- Kirill Celeste
    (5, 7,  600.00),  -- Kirill Stardew Valley
    (1, 6,  700.00);  -- Alex   Portal 2
