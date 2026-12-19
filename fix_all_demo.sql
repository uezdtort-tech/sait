UPDATE public.profiles SET
  loyalty_level = CASE email
    WHEN 'admin@demo.ru' THEN 'PLATINUM'
    WHEN 'confectioner@demo.ru' THEN 'SILVER'
    WHEN 'customer@demo.ru' THEN 'GOLD'
  END,
  is_verified = true
WHERE email IN ('admin@demo.ru', 'confectioner@demo.ru', 'customer@demo.ru');

INSERT INTO public.user_roles (id, user_id, role, is_active, assigned_at)
VALUES
  ('a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d'::uuid, 'a0d25b21-bb14-4781-b63c-ff373f59cec6'::uuid, 'CUSTOMER', true, NOW()),
  ('b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e'::uuid, '6e4a206e-e58e-4fa7-af40-510189ad081d'::uuid, 'CONFECTIONER', true, NOW()),
  ('c3d4e5f6-a7b8-9c0d-1e2f-3a4b5c6d7e8f'::uuid, 'a2df21b9-cd04-4fa4-b435-a114a69e8cf7'::uuid, 'ADMIN', true, NOW()),
  ('d4e5f6a7-b8c9-0d1e-2f3a-4b5c6d7e8f9a'::uuid, 'a2df21b9-cd04-4fa4-b435-a114a69e8cf7'::uuid, 'SUPER_ADMIN', true, NOW())
ON CONFLICT (user_id, role) DO NOTHING;

SELECT 'All demo users fixed' as status;