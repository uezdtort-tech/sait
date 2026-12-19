INSERT INTO auth.users (id, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, email_confirmed_at)
VALUES
  (
    'b2c3d4e5-6f78-90ab-cdef-1234567890ab'::uuid,
    'confectioner@demo.ru',
    '$2b$10$aurrPmPfi1.ffKBgv.iTvu1gQ5XvWHiOClXkSR7E1fs/rtAegFrzi',
    '{"provider":"email","providers":["email"]}',
    '{"name":"Мария Уездная"}',
    NOW(),
    NOW(),
    NOW()
  ),
  (
    'c3d4e5f6-7a8b-90cd-ef12-3456789012ab'::uuid,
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
    'b2c3d4e5-6f78-90ab-cdef-1234567890ab'::uuid,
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
    'c3d4e5f6-7a8b-90cd-ef12-3456789012ab'::uuid,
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
  ('d4e5f6a7-8b9c-0d1e-2f3a-4567890123bc'::uuid, 'b2c3d4e5-6f78-90ab-cdef-1234567890ab'::uuid, 'CONFECTIONER', true, NOW()),
  ('e5f6a7b8-9c0d-1e2f-3a4b-5678901234cd'::uuid, 'c3d4e5f6-7a8b-90cd-ef12-3456789012ab'::uuid, 'ADMIN', true, NOW()),
  ('f6a7b8c9-0d1e-2f3a-4b5c-6789012345de'::uuid, 'c3d4e5f6-7a8b-90cd-ef12-3456789012ab'::uuid, 'SUPER_ADMIN', true, NOW())
ON CONFLICT (user_id, role) DO NOTHING;

SELECT 'All demo users inserted' as status;