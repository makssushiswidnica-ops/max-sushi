-- ==============================================================================
-- 🔒 ПОВНЕ ЗАКРИТТЯ RLS (ЕТАП 3 — RODO / GDPR LOCKDOWN) ДЛЯ MAKS-SUSHI.PL
-- ==============================================================================
-- ВАЖЛИВО: Виконуйте цей скрипт у Supabase -> SQL Editor ЛИШЕ ПІСЛЯ ТОГО,
-- як:
--   1) SUPABASE_SERVICE_ROLE_KEY додано в Vercel -> Environment Variables
--   2) Новий код із серверними API (/api/customer/*, /api/orders/create)
--      успішно задеплоєно на Vercel!
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. ЗАКРИВАЄМО ПУБЛІЧНИЙ SELECT НА public.orders
-- Звичайні відвідувачі можуть читати ЛИШЕ 1 службовий рядок id = '__settings__'
-- (налаштування стоп-крану, доставки та акцій).
-- Адміністратор (makssushiswidnica@gmail.com) зберігає ПОВНИЙ доступ + Realtime!
-- Нові замовлення та історія клієнта працюють через серверні API (service_role).
-- ------------------------------------------------------------------------------
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all for orders" ON public.orders;
DROP POLICY IF EXISTS "Allow public read orders" ON public.orders;
DROP POLICY IF EXISTS "Allow public insert orders" ON public.orders;
DROP POLICY IF EXISTS "Allow public read settings only" ON public.orders;
DROP POLICY IF EXISTS "Admin full access orders" ON public.orders;

CREATE POLICY "Allow public read settings only"
  ON public.orders
  FOR SELECT
  USING (id = '__settings__');

CREATE POLICY "Admin full access orders"
  ON public.orders
  FOR ALL
  TO authenticated
  USING (lower(auth.jwt() ->> 'email') = 'makssushiswidnica@gmail.com')
  WITH CHECK (lower(auth.jwt() ->> 'email') = 'makssushiswidnica@gmail.com');


-- ------------------------------------------------------------------------------
-- 2. ЗАКРИВАЄМО ПУБЛІЧНИЙ ДОСТУП ДО public.customers (персональні дані + паролі)
-- Прямий доступ із браузера повністю заборонено.
-- Вхід, реєстрація, оновлення профілю — виключно через серверний /api/customer/*.
-- Адмін зберігає повний доступ для статистики та бекапів.
-- ------------------------------------------------------------------------------
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read customers" ON public.customers;
DROP POLICY IF EXISTS "Allow public insert customers" ON public.customers;
DROP POLICY IF EXISTS "Allow public update customers" ON public.customers;
DROP POLICY IF EXISTS "Allow public delete customers" ON public.customers;
DROP POLICY IF EXISTS "Admin delete customers" ON public.customers;
DROP POLICY IF EXISTS "Admin full access customers" ON public.customers;

CREATE POLICY "Admin full access customers"
  ON public.customers
  FOR ALL
  TO authenticated
  USING (lower(auth.jwt() ->> 'email') = 'makssushiswidnica@gmail.com')
  WITH CHECK (lower(auth.jwt() ->> 'email') = 'makssushiswidnica@gmail.com');


-- ------------------------------------------------------------------------------
-- 3. ЗАКРИВАЄМО ПУБЛІЧНИЙ ДОСТУП ДО public.guests (телефони й адреси гостей)
-- Прямий доступ із браузера повністю заборонено.
-- Перевірка знижок (-10% на 1-ше замовлення) працює через /api/customer/eligibility.
-- Адмін зберігає повний доступ для статистики та бекапів.
-- ------------------------------------------------------------------------------
ALTER TABLE public.guests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read guests" ON public.guests;
DROP POLICY IF EXISTS "Allow public insert guests" ON public.guests;
DROP POLICY IF EXISTS "Allow public update guests" ON public.guests;
DROP POLICY IF EXISTS "Admin delete guests" ON public.guests;
DROP POLICY IF EXISTS "Admin full access guests" ON public.guests;

CREATE POLICY "Admin full access guests"
  ON public.guests
  FOR ALL
  TO authenticated
  USING (lower(auth.jwt() ->> 'email') = 'makssushiswidnica@gmail.com')
  WITH CHECK (lower(auth.jwt() ->> 'email') = 'makssushiswidnica@gmail.com');


-- ------------------------------------------------------------------------------
-- 4. ЗАХИСТ STORAGE-БАКЕТІВ 'products' ТА 'menu-images'
-- Перегляд фото меню — публічний для всіх.
-- Завантаження / оновлення / видалення — ТІЛЬКИ для адміністратора.
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public read products images" ON storage.objects;
DROP POLICY IF EXISTS "Admin upload products images" ON storage.objects;
DROP POLICY IF EXISTS "Admin update products images" ON storage.objects;
DROP POLICY IF EXISTS "Admin delete products images" ON storage.objects;

CREATE POLICY "Public read products images"
  ON storage.objects
  FOR SELECT
  USING (bucket_id IN ('products', 'menu-images'));

CREATE POLICY "Admin upload products images"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('products', 'menu-images')
    AND lower(auth.jwt() ->> 'email') = 'makssushiswidnica@gmail.com'
  );

CREATE POLICY "Admin update products images"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('products', 'menu-images')
    AND lower(auth.jwt() ->> 'email') = 'makssushiswidnica@gmail.com'
  );

CREATE POLICY "Admin delete products images"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('products', 'menu-images')
    AND lower(auth.jwt() ->> 'email') = 'makssushiswidnica@gmail.com'
  );
