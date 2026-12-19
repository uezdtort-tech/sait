INSERT INTO auth.users (id, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, email_confirmed_at)
VALUES
  (
    'dev-u2-confectioner'::uuid,
    'confectioner@demo.ru',
    '$2b$10$aurrPmPfi1.ffKBgv.iTvu1gQ5XvWHiOClXkSR7E1fs/rtAegFrzi',
    '{"provider":"email","providers":["email"]}',
    '{"name":"Мария Уездная"}',
    NOW(),
    NOW(),
    NOW()
  ),
  (
    'dev-u5-admin'::uuid,
    'admin@demo.ru',
    '$2b$10$aurrPmPfi1.ffKBgv.iTvu1gQ5XvWHiOClXkSR7E1fs/rtAegFrzi',
    '{"provider":"email","providers":["email"]}',
    '{"name":"Ольга Админова"}',
    NOW(),
    NOW(),
    NOW()
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (id, email, name, phone, city, loyalty_level, bonus_balance, account_type, is_verified, created_at, updated_at)
VALUES
  (
    'dev-u2-confectioner'::uuid,
    'confectioner@demo.ru',
    'Мария Уездная',
    '+7 (900) 000-00-02',
    'Суздаль',
    'SILVER',
    300,
    'individual',
    true,
    NOW(),
    NOW()
  ),
  (
    'dev-u5-admin'::uuid,
    'admin@demo.ru',
    'Ольга Админова',
    '+7 (900) 000-00-05',
    'Москва',
    'PLATINUM',
    0,
    'individual',
    true,
    NOW(),
    NOW()
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_roles (id, user_id, role, is_active, assigned_at)
VALUES
  ('dev-r2'::uuid, 'dev-u2-confectioner'::uuid, 'CONFECTIONER', true, NOW()),
  ('dev-r5'::uuid, 'dev-u5-admin'::uuid, 'ADMIN', true, NOW()),
  ('dev-r6'::uuid, 'dev-u5-admin'::uuid, 'SUPER_ADMIN', true, NOW())
ON CONFLICT (user_id, role) DO NOTHING;

SELECT 'All demo users inserted' as status;