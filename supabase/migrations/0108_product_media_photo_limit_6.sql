-- 0108_product_media_photo_limit_6.sql
--
-- ТЗ карточки товара (изделия): до 6 изображений.
--   - главное фото = первый загруженный файл (обложка);
--   - остальные располагаются ниже уменьшенными миниатюрами и по клику
--     подменяют главное (поведение ProductMediaGallery, без БД-изменений).
--
-- Миграция 0052 ставила лимит 10 фото / 3 видео на товар — лимит ФОТО
-- приводим к 6 по ТЗ (видео остаются 3). Обложка и уникальный индекс
-- uq_product_media_cover (0052) не меняются: POST /api/products/[id]/media
-- по-прежнему помечает первое живое фото товара как is_cover=true.
--
-- Функция пересоздаётся CREATE OR REPLACE — существующий триггер
-- trg_product_media_limit (0052) продолжает работать без пересоздания.
-- У товаров с исторически >6 фото существующие строки не трогаем:
-- триггер проверяет только новые INSERT.

CREATE OR REPLACE FUNCTION public.fn_product_media_limit()
RETURNS trigger AS $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.product_media
  WHERE product_id = NEW.product_id
    AND media_type = NEW.media_type
    AND status <> 'rejected';

  IF NEW.media_type = 'photo' AND v_count >= 6 THEN
    RAISE EXCEPTION 'PHOTO_LIMIT_REACHED'
      USING ERRCODE = 'P0001',
            DETAIL = format('product %s: %s live photo(s) (rejected не считаются)', NEW.product_id, v_count);
  END IF;

  IF NEW.media_type = 'video' AND v_count >= 3 THEN
    RAISE EXCEPTION 'VIDEO_LIMIT_REACHED'
      USING ERRCODE = 'P0001',
            DETAIL = format('product %s: %s live video(s) (rejected не считаются)', NEW.product_id, v_count);
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Аналогичное ограничение приложений (пречек 409 PHOTO_LIMIT_REACHED в
-- POST /api/products/[id]/media) синхронно поднят до 6 — см. MAX_PHOTOS.

COMMENT ON TABLE public.product_media IS
  'Медиа карточки товара: фото и видео с модерацией (pending|approved|rejected). Лимиты: до 6 фото и до 3 видео на товар (0108)';

COMMENT ON COLUMN public.products.composition IS
  'Состав: ингредиенты, аллергены (allergens), сахарозаменители (sugarSubstitutes, опционально), КБЖУ, хранение (структурированный jsonb)';
