-- Цена «от» у раздела (владелец, 07.12.2026): «от 1 500 сом/м²» на плитке главной и в каталоге раздела.
-- price_from — число в сомах (пусто — цену не показываем), price_unit — за что цена (м², пусто — без единицы).
-- Описание таблиц: docs/database.md

ALTER TABLE sections
  ADD COLUMN price_from integer,
  ADD COLUMN price_unit text NOT NULL DEFAULT 'м²';

UPDATE sections SET price_from = 1500 WHERE slug = 'laminate';
UPDATE sections SET price_from = 1800 WHERE slug = 'vinyl';
UPDATE sections SET price_from = 370 WHERE slug = 'linoleum';
UPDATE sections SET price_from = 350 WHERE slug = 'carpet';
UPDATE sections SET price_from = 1600 WHERE slug = 'carpet-tiles';
UPDATE sections SET price_from = 5500 WHERE slug = 'parquet';
UPDATE sections SET price_from = 750, price_unit = '' WHERE slug = 'adhesives';
