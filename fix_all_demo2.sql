UPDATE public.profiles SET
  loyalty_level = CASE email
    WHEN 'admin@demo.ru' THEN 'PLATINUM'::loyalty_level
    WHEN 'confectioner@demo.ru' THEN 'SILVER'::loyalty_level
    WHEN 'customer@demo.ru' THEN 'GOLD'::loyalty_level
  END,
  is_verified = true
WHERE email IN ('admin@demo.ru', 'confectioner@demo.ru', 'customer@demo.ru');

SELECT 'All demo users fixed' as status;