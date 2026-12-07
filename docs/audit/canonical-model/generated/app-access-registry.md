# Реестр обращений приложения к БД (generated)

> Источник: src/**, файлов просканировано: **891**. Сгенерировано scripts/db-audit/extract-access.ts — НЕ редактировать руками.
> Затронуто таблиц: **180**, RPC вызывается: **26**.

## Сводка по таблицам (агрегировано)

| Таблица | Ссылок | Файлов | Операции | Server/Browser | Ключевые поверхности |
|---|---|---|---|---|---|
| orders | 113 | 62 | select×77, insert×5, update×21, delete×1, single×31, sql-select×18, sql-update×5 | 105/2 | api/orders(20), api/payment(12), lib/ops(10), api/checkout(8) |
| profiles | 112 | 70 | select×87, insert×1, update×21, delete×2, upsert×2, single×57, sql-select×3 | 88/8 | api/auth(24), api/profile(9), api/admin/users(6), api/cron(6) |
| confectioners | 102 | 71 | select×88, insert×1, update×10, single×56, sql-select×7 | 92/0 | api/confectioner(17), api/admin/confectioners(10), api/channel(8), api/orders(7) |
| products | 48 | 32 | select×40, insert×2, update×2, delete×1, single×17, sql-select×6 | 45/2 | api/products(15), lib/ops(4), lib/server(3), api/orders(3) |
| audit_log | 44 | 29 | select×32, insert×12, update×7, single×15 | 43/0 | api/franchise-exchange(17), api/events(6), api/taster(3), api/nutritionist(3) |
| recipes | 32 | 17 | select×21, insert×2, update×7, delete×2, single×14, sql-select×3 | 32/0 | api/recipes(21), api/moderator(4), lib/ops(3), lib/recipes(2) |
| user_roles | 31 | 25 | select×26, insert×3, delete×1, upsert×1 | 25/5 | api/auth(8), lib/supabase(4), api/confectioner(4), api/admin/users(3) |
| payments | 30 | 11 | select×18, insert×3, update×9, upsert×2, single×14 | 30/0 | api/payment(20), api/recipes(4), api/checkout(3), api/orders(2) |
| inventory_items | 28 | 14 | select×19, insert×2, update×4, delete×3, single×11, sql-select×5 | 28/0 | api/inventory(9), api/supplier(8), lib/ops(4), lib/inventory.ts(3) |
| chat_messages | 21 | 10 | select×18, insert×8, single×7, sql-select×2 | 15/4 | api/chat(10), lib/supabase(4), lib/chat-automation.ts(2), api/operator(2) |
| chat_channels | 20 | 8 | select×14, insert×5, update×4, single×6, sql-select×2 | 14/4 | api/chat(6), lib/chat-rooms.ts(4), lib/supabase(4), lib/chat-automation.ts(2) |
| notifications | 20 | 8 | select×10, insert×4, update×8, delete×2, single×3 | 15/0 | api/notifications(13), lib/notifications.ts(5), api/cron(1), api/quotes(1) |
| recipe_marketplace | 19 | 9 | select×16, insert×1, update×3, delete×1, single×9 | 17/2 | api/recipes(15), components/dashboard(2), lib/recipes(1), api/payment(1) |
| cart_items | 18 | 6 | select×6, insert×3, update×6, delete×5, single×1 | 12/5 | api/cart(10), lib/supabase(5), lib/cleanup.ts(1), api/checkout(1) |
| negotiations | 18 | 7 | select×11, update×12, single×11 | 18/0 | api/negotiations(8), api/checkout(4), lib/personal-moments.ts(2), api/orders(2) |
| order_items | 17 | 13 | select×9, insert×4, sql-select×4 | 16/0 | lib/ops(4), api/checkout(3), lib/personal-moments.ts(2), api/orders(2) |
| fillings | 17 | 8 | select×14, insert×2, update×4, delete×1, single×11 | 13/0 | api/fillings(12), lib/fillings-seed.ts(3), lib/builder-fillings-server.ts(1), api/moderator(1) |
| product_media | 17 | 8 | select×3, sql-select×9, sql-insert×1, sql-update×4 | 17/0 | api/products(12), api/admin/product-media(3), lib/ops(1), api/product-media(1) |
| chat_channel_members | 17 | 6 | select×9, insert×4, update×2, upsert×1, sql-select×1 | 11/6 | api/chat(7), lib/supabase(6), lib/chat-rooms.ts(3), api/ops(1) |
| supplier_profiles | 17 | 11 | select×17, insert×1, update×3, single×12 | 17/0 | api/supplier(9), api/admin/suppliers(4), api/purchase-orders(2), api/b2b(1) |
| deliveries | 15 | 8 | select×14, insert×1, update×3, single×5 | 15/0 | api/courier(11), api/orders(3), lib/courier-assignments.ts(1) |
| support_tickets | 15 | 9 | select×14, insert×3, update×2, single×8 | 11/4 | api/crm(7), lib/supabase(4), api/admin/dashboard(1), api/telegram(1) |
| channel_posts | 15 | 4 | select×9, insert×1, update×6, delete×1, single×7 | 15/0 | api/channel(15) |
| moderation_queue | 14 | 6 | select×12, insert×3, update×2, single×5 | 6/2 | lib/content-moderation.ts(6), api/moderation(5), lib/supabase(2), api/cron(1) |
| maintenance_logs | 14 | 4 | select×5, insert×5, update×7, single×3 | 14/0 | api/cron(8), api/maintenance(6) |
| refunds | 13 | 2 | select×10, insert×2, update×4, single×7 | 13/0 | api/payment(13) |
| site_settings | 12 | 4 | select×7, insert×1, update×1, upsert×3, single×6 | 12/0 | lib/payment-methods.ts(4), api/admin/promo-popup(4), api/cron(2), api/settings(2) |
| product_categories | 11 | 7 | select×8, single×3, sql-select×3 | 9/2 | lib/ops(3), api/products(3), lib/supabase(2), lib/server(1) |
| ops_tasks | 11 | 5 | sql-select×8, sql-insert×1, sql-update×2 | 11/0 | api/ops(7), lib/ops(4) |
| promo_codes | 11 | 3 | select×7, insert×1, update×4, single×6 | 4/3 | lib/promo-codes.ts(4), api/orders(4), lib/supabase(3) |
| recipe_versions | 11 | 7 | select×11, insert×1, single×5 | 11/0 | lib/recipes(4), api/production(3), api/recipes(3), api/payment(1) |
| supplier_products | 11 | 3 | select×9, insert×1, update×5, single×7, sql-select×1 | 11/0 | api/supplier(9), api/b2b(1), api/suppliers(1) |
| venues | 11 | 5 | select×10, insert×1, update×2, single×8 | 11/0 | api/venues(11) |
| recipe_production_cards | 10 | 5 | select×7, insert×1, update×3, delete×1, single×6 | 10/0 | api/production(9), lib/recipes(1) |
| app_incidents | 10 | 2 | sql-select×6, sql-insert×1, sql-update×3 | 7/0 | lib/diagnostics(10) |
| cms_pages | 10 | 3 | select×8, insert×2, update×4, single×6 | 5/5 | lib/supabase(5), api/cms(5) |
| leads | 10 | 4 | select×9, insert×2, update×2, delete×1, single×6 | 6/4 | api/crm(6), lib/supabase(4) |
| product_favorites | 10 | 3 | select×5, insert×2, delete×3, single×2 | 6/4 | api/wishlist(5), lib/supabase(4), api/recommendations(1) |
| ai_assistant_conversations | 10 | 3 | select×7, insert×1, update×3, delete×1, single×6 | 10/0 | api/ai-assistant(10) |
| simplex_contacts | 10 | 5 | select×8, insert×1, update×2, single×8 | 10/0 | api/simplex(10) |
| order_production | 9 | 7 | sql-select×4, sql-insert×3, sql-update×2 | 9/0 | lib/ops(5), api/orders(3), api/ops(1) |
| push_subscriptions | 9 | 4 | select×5, delete×3, upsert×2, single×3 | 7/0 | api/notifications(7), lib/notifications.ts(2) |
| recipe_production_card_versions | 9 | 6 | select×7, insert×1, delete×2, single×6 | 9/0 | api/production(7), lib/recipes(1), api/inventory(1) |
| product_reviews | 9 | 4 | select×9, insert×2, single×4 | 7/2 | api/reviews(5), lib/supabase(2), api/cron(1), api/products(1) |
| loyalty_partners | 9 | 4 | select×9, insert×1, update×1, single×8 | 7/2 | api/loyalty(7), components/dashboard(2) |
| recipe_production_ingredients | 9 | 3 | select×7, insert×3, delete×1 | 9/0 | api/production(9) |
| order_media | 8 | 4 | sql-select×6, sql-insert×1, sql-update×1 | 8/0 | lib/ops(6), api/orders(1), api/order-media(1) |
| chat_escalations | 8 | 5 | select×7, insert×1, update×3, single×5 | 8/0 | api/operator(6), lib/chat-escalations.ts(2) |
| cake_subscriptions | 8 | 2 | select×4, insert×1, update×4, single×2 | 8/0 | api/subscriptions(5), api/cron(3) |
| service_products | 8 | 3 | select×7, insert×1, update×1, delete×1, single×6 | 8/0 | api/services(8) |
| simplex_messages | 8 | 4 | select×4, insert×2, update×2, single×1 | 8/0 | api/simplex(8) |
| venue_bookings | 8 | 3 | select×8, insert×1, update×1, single×3 | 8/0 | api/venues(8) |
| capacity_reservations | 7 | 4 | sql-select×4, sql-insert×1, sql-update×2 | 7/0 | lib/ops(6), api/ops(1) |
| purchase_drafts | 7 | 5 | sql-select×4, sql-insert×2, sql-update×1 | 7/0 | lib/ops(3), api/purchase-drafts(2), api/orders(1), api/ops(1) |
| loyalty_transactions | 7 | 4 | select×6, insert×2, single×3 | 3/0 | lib/loyalty.ts(4), api/loyalty(1), api/cron(1), api/payment(1) |
| email_messages | 7 | 3 | select×4, insert×2, update×3, single×2 | 3/0 | lib/email.ts(4), api/email(3) |
| recipe_purchases | 7 | 6 | select×6, update×1, upsert×1, single×2 | 6/1 | lib/recipes(3), api/recipes(3), components/dashboard(1) |
| recipe_sources | 7 | 5 | select×6, insert×1, update×1 | 7/0 | api/recipes(5), lib/recipes(1), api/moderator(1) |
| cms_banners | 7 | 2 | select×6, insert×2, update×2, delete×1, single×4 | 4/3 | api/cms(4), lib/supabase(3) |
| order_status_history | 7 | 7 | insert×6, sql-select×1 | 7/0 | api/orders(5), api/payment(1), api/courier(1) |
| direct_payments | 7 | 3 | select×6, insert×1, update×3, single×5 | 7/0 | api/orders(5), api/checkout(1), api/confectioner(1) |
| payout_requests | 7 | 2 | select×6, insert×2, update×3, single×4 | 7/0 | api/admin/payouts(4), api/payouts(3) |
| organization_verifications | 6 | 4 | select×6, insert×1, single×3 | 2/0 | lib/dadata.ts(3), lib/cleanup.ts(1), api/organization(1), api/moderator(1) |
| confectioner_capabilities | 6 | 2 | select×5, insert×1, update×1, single×4, sql-select×1 | 6/0 | api/confectioner(5), lib/ops(1) |
| moderation_rules | 6 | 3 | select×5, insert×1, update×1, delete×1, single×3 | 5/0 | api/moderation(5), lib/content-moderation.ts(1) |
| cms_nav_menu | 6 | 2 | select×5, insert×1, update×2, delete×1, single×3 | 4/2 | api/cms(4), lib/supabase(2) |
| scheduled_jobs | 6 | 2 | select×5, insert×1, update×1, delete×1, single×4 | 1/5 | lib/supabase(5), api/admin/automation(1) |
| recipe_production_batches | 6 | 3 | select×6, insert×1, update×1, single×5 | 6/0 | api/production(5), api/inventory(1) |
| builder_partner_offers | 6 | 1 | select×5, insert×1, update×1, delete×1, single×4 | 6/0 | api/builder(6) |
| notification_preferences | 6 | 4 | select×6, insert×1, upsert×1, single×5 | 6/0 | api/cron(3), api/notifications(3) |
| product_slices | 6 | 4 | select×6, insert×1, delete×1, single×2 | 6/0 | api/products(6) |
| recipe_acceptances | 6 | 4 | select×6, insert×1, update×1, single×3 | 6/0 | api/recipes(3), api/confectioner(3) |
| recipe_ingredients | 5 | 5 | select×2, insert×2, sql-select×2 | 5/0 | lib/ops(2), api/recipes(2), lib/recipes(1) |
| order_production_checklist | 5 | 3 | sql-select×3, sql-insert×1, sql-update×1 | 5/0 | lib/ops(4), api/ops(1) |
| purchase_draft_items | 5 | 4 | sql-select×2, sql-insert×2, sql-update×1 | 5/0 | lib/ops(3), api/orders(1), api/ops(1) |
| order_fraud_logs | 5 | 1 | select×4, insert×1 | 0/0 | lib/anti-fraud.ts(5) |
| conversation_memories | 5 | 1 | select×3, insert×1, update×1, single×1 | 5/0 | lib/ai-dialogue(5) |
| knowledge_base | 5 | 3 | select×4, insert×1, update×1, delete×1, single×2 | 5/0 | api/admin/knowledge-base(4), lib/knowledge-base.ts(1) |
| telegram_user_links | 5 | 1 | select×2, update×1, delete×1, upsert×1, single×2 | 5/0 | lib/knowledge-base.ts(5) |
| app_error_events | 5 | 4 | sql-select×3, sql-insert×1, sql-delete×1 | 4/0 | lib/diagnostics(2), api/cron(2), api/admin/diagnostics(1) |
| ticket_messages | 5 | 3 | select×3, insert×4, single×2 | 2/3 | lib/supabase(3), api/crm(2) |
| product_price_history | 5 | 4 | sql-select×5 | 5/0 | api/confectioner(4), api/admin/price-history(1) |
| holiday_reminders | 5 | 2 | select×4, insert×1, update×1, delete×1, single×1 | 5/0 | api/holidays(3), api/cron(2) |
| user_consent_events | 5 | 3 | select×2, insert×3, single×1 | 4/1 | api/account(3), api/auth(2) |
| price_inquiries | 5 | 3 | select×4, insert×1, update×1, single×3 | 5/0 | api/tenders(5) |
| relationship_contexts | 4 | 1 | select×2, insert×1, update×2, single×2 | 4/0 | lib/ai-dialogue(4) |
| telegram_link_codes | 4 | 1 | select×1, insert×1, update×1, delete×1, single×1 | 4/0 | lib/knowledge-base.ts(4) |
| password_reset_tokens | 4 | 1 | select×2, insert×1, update×2, single×1 | 4/0 | lib/auth-reset.ts(4) |
| lead_activities | 4 | 3 | select×2, insert×3, single×1 | 2/2 | lib/supabase(2), api/crm(2) |
| escrow_accounts | 4 | 1 | select×4, insert×1, update×2, single×4 | 4/0 | lib/supabase(4) |
| confectioner_geo | 4 | 2 | select×4, update×1, single×1 | 1/3 | lib/supabase(3), api/map(1) |
| tenders | 4 | 1 | select×3, insert×1, update×1, single×2 | 0/4 | lib/supabase(4) |
| supplier_profile_reviews | 4 | 3 | sql-select×1, sql-insert×3 | 4/0 | api/supplier(3), api/admin/suppliers(1) |
| addresses | 4 | 2 | select×2, insert×1, update×1, delete×1, single×1 | 4/0 | api/profile(4) |
| user_favorite_cities | 4 | 1 | select×3, insert×1, delete×1, single×2 | 4/0 | api/profile(4) |
| builder_config | 4 | 1 | select×3, insert×1, update×1, delete×1, single×2 | 4/0 | api/builder(4) |
| builder_decor_shops | 4 | 1 | select×3, insert×1, update×1, delete×1, single×2 | 4/0 | api/builder(4) |
| channel_stories | 4 | 2 | select×4, insert×2, single×2 | 4/0 | api/channel(2), api/stories(2) |
| oauth_identity_links | 4 | 1 | select×2, insert×1, update×1, single×2 | 0/4 | api/auth(4) |
| ai_assistant_logs | 4 | 3 | select×4, insert×1, update×1, single×3 | 4/0 | api/ai-assistant(4) |
| quote_requests | 4 | 2 | select×4, insert×1, single×2 | 4/0 | api/quotes(4) |
| chat_rooms | 3 | 2 | select×1, update×2, single×1 | 2/0 | api/chat(2), lib/chat-automation.ts(1) |
| inventory_write_offs | 3 | 2 | select×2, single×2, sql-select×1 | 3/0 | api/production(2), lib/ops(1) |
| cities | 3 | 2 | select×3, single×2 | 3/0 | api/profile(2), lib/cities-cache.ts(1) |
| recipe_steps | 3 | 3 | select×1, insert×2 | 3/0 | api/recipes(2), lib/recipes(1) |
| content_reports | 3 | 2 | select×3, insert×1, single×2 | 2/0 | api/moderation(2), lib/content-moderation.ts(1) |
| tender_offers | 3 | 1 | select×2, insert×1, update×1, single×1 | 0/3 | lib/supabase(3) |
| role_permissions | 3 | 1 | select×2, insert×1, delete×1, single×1 | 0/3 | lib/supabase(3) |
| loyalty_cross_actions | 3 | 2 | select×3, insert×1, single×1 | 2/1 | api/loyalty(2), components/dashboard(1) |
| recipe_card_cost_history | 3 | 1 | select×1, insert×1, delete×1, single×1 | 3/0 | api/production(3) |
| negotiation_revisions | 3 | 2 | select×1, insert×2, single×1 | 3/0 | api/negotiations(2), api/checkout(1) |
| user_challenges | 3 | 2 | select×3, update×1, single×1 | 3/0 | api/gamification(3) |
| product_images | 3 | 3 | select×3 | 3/0 | api/products(2), api/wishlist(1) |
| service_bookings | 3 | 1 | select×3, insert×1, single×1 | 3/0 | api/services(3) |
| audit_logs | 3 | 3 | select×2, insert×1 | 3/0 | api/recipes(1), api/confectioner(1), api/tenders(1) |
| confectioner_ateliers | 3 | 1 | select×3, upsert×1, single×3 | 3/0 | api/confectioner(3) |
| operator_escalations | 3 | 1 | insert×3 | 3/0 | api/chat(3) |
| confectioner_quotes | 3 | 1 | select×3, insert×1, update×1, single×3 | 3/0 | api/quotes(3) |
| purchase_orders | 3 | 3 | select×3, single×1 | 3/0 | api/purchase-orders(2), api/supplier(1) |
| courier_profiles | 3 | 2 | select×2, update×1, single×2 | 3/0 | api/courier(3) |
| courier_locations | 3 | 1 | select×1, insert×1, update×1, single×1 | 3/0 | api/courier(3) |
| payment_settings_history | 2 | 1 | select×1, insert×1 | 2/0 | lib/payment-methods.ts(2) |
| domain_events | 2 | 2 | sql-select×1, sql-insert×1 | 2/0 | lib/ops(1), lib/personal-moments.ts(1) |
| promo_code_usages | 2 | 1 | select×1, insert×1 | 0/0 | lib/promo-codes.ts(2) |
| recipe_variants | 2 | 2 | select×1, insert×1 | 2/0 | lib/recipes(1), api/recipes(1) |
| recipe_ingredient_substitutes | 2 | 2 | select×1, insert×1 | 2/0 | lib/recipes(1), api/recipes(1) |
| app_incident_history | 2 | 1 | sql-select×1, sql-insert×1 | 2/0 | lib/diagnostics(2) |
| cms_site_settings | 2 | 1 | select×2, update×1, single×1 | 0/2 | lib/supabase(2) |
| customer_interactions | 2 | 2 | select×2 | 1/1 | lib/supabase(1), api/crm(1) |
| split_payments | 2 | 1 | select×2, insert×1, single×2 | 2/0 | lib/supabase(2) |
| franchise_networks | 2 | 1 | select×2, insert×1, single×1 | 0/2 | lib/supabase(2) |
| royalty_payments | 2 | 1 | select×2, insert×1, single×1 | 0/2 | lib/supabase(2) |
| promotions | 2 | 2 | select×2 | 2/0 | api/promotions(1), api/cron(1) |
| confectioner_lessons | 2 | 1 | select×2, insert×1, single×1 | 2/0 | api/lessons(2) |
| lesson_enrollments | 2 | 1 | select×2, insert×1, single×2 | 2/0 | api/lessons(2) |
| ai_learning_profiles | 2 | 1 | select×1, upsert×1, single×1 | 2/0 | api/ai-dialogue(2) |
| team_tasks | 2 | 1 | select×2, insert×1, single×1 | 2/0 | api/team(2) |
| team_events | 2 | 1 | select×2, insert×1, single×1 | 2/0 | api/team(2) |
| team_invitations | 2 | 1 | select×2, insert×1, single×1 | 2/0 | api/team(2) |
| live_streams | 2 | 1 | select×2, insert×1, single×1 | 2/0 | api/live-streams(2) |
| live_stream_messages | 2 | 1 | select×2, insert×1, single×1 | 2/0 | api/live-streams(2) |
| blacklist | 2 | 1 | select×2, single×2 | 2/0 | api/auth(2) |
| video_feed_items | 2 | 1 | select×2, insert×1, single×1 | 2/0 | api/video-feed(2) |
| cms_media | 2 | 1 | select×2, insert×1, single×1 | 2/0 | api/cms(2) |
| reviews | 2 | 2 | select×2 | 2/0 | api/crm(1), api/moderator(1) |
| confectioner_capacity | 1 | 1 | sql-select×1 | 1/0 | lib/ops(1) |
| recipe_media | 1 | 1 | select×1 | 1/0 | lib/recipes(1) |
| financial_ledger | 1 | 1 | select×1, insert×1, single×1 | 1/0 | lib/financial-ledger.ts(1) |
| ateliers | 1 | 1 | select×1 | 0/1 | lib/supabase(1) |
| tastings | 1 | 1 | select×1 | 0/1 | lib/supabase(1) |
| tasting_bookings | 1 | 1 | select×1, insert×1, single×1 | 0/1 | lib/supabase(1) |
| permissions | 1 | 1 | select×1 | 0/1 | lib/supabase(1) |
| franchise_points | 1 | 1 | select×1, insert×1, single×1 | 0/1 | lib/supabase(1) |
| loyalty_point_exchanges | 1 | 1 | select×1 | 0/1 | components/dashboard(1) |
| payouts | 1 | 1 | select×1 | 1/0 | api/admin/dashboard(1) |
| fraud_alerts | 1 | 1 | select×1 | 1/0 | api/admin/dashboard(1) |
| fraud_log | 1 | 1 | select×1 | 1/0 | api/admin/fraud-monitor(1) |
| inventory_movements | 1 | 1 | select×1 | 1/0 | api/inventory(1) |
| decor_products | 1 | 1 | select×1 | 1/0 | api/decor(1) |
| challenges | 1 | 1 | select×1, single×1 | 1/0 | api/gamification(1) |
| badges | 1 | 1 | select×1 | 1/0 | api/gamification(1) |
| user_badges | 1 | 1 | select×1 | 1/0 | api/gamification(1) |
| abandoned_cart_logs | 1 | 1 | insert×1 | 1/0 | api/cron(1) |
| auth.users | 1 | 1 | sql-select×1 | 1/0 | api/products(1) |
| ai_learning_logs | 1 | 1 | insert×1 | 1/0 | api/ai-dialogue(1) |
| team_members | 1 | 1 | select×1 | 1/0 | api/team(1) |
| live_stream_viewers | 1 | 1 | select×1, insert×1, single×1 | 1/0 | api/live-streams(1) |
| wholesale_prices | 1 | 1 | select×1 | 1/0 | api/b2b(1) |
| referrals | 1 | 1 | insert×1 | 1/0 | api/auth(1) |
| refresh_tokens | 1 | 1 | update×1 | 1/0 | api/auth(1) |
| moderation_reports | 1 | 1 | select×1 | 1/0 | api/moderation(1) |
| negotiation_messages | 1 | 1 | insert×1 | 1/0 | api/negotiations(1) |
| inquiries | 1 | 1 | update×1 | 1/0 | api/negotiations(1) |
| confectioner_pricing | 1 | 1 | select×1, single×1 | 1/0 | api/quotes(1) |
| recurring_orders | 1 | 1 | select×1 | 1/0 | api/supplier(1) |
| supplier_product_movements | 1 | 1 | sql-insert×1 | 1/0 | api/supplier(1) |
| order_tracking | 1 | 1 | insert×1 | 1/0 | api/courier(1) |
| story_replies | 1 | 1 | select×1, insert×1, single×1 | 1/0 | api/stories(1) |
| banners | 1 | 1 | select×1 | 1/0 | api/moderator(1) |
| storage.objects | 1 | 1 | sql-insert×1 | 1/0 | app/storage(1) |

## Сводка по RPC

| Функция | Вызовов | Файлов | Поверхности |
|---|---|---|---|
| add_confectioner_balance | 2 | 2 | api/payouts(1), api/admin/payouts(1) |
| add_bonus_balance | 1 | 1 | lib/loyalty.ts(1) |
| deduct_bonus_balance | 1 | 1 | lib/loyalty.ts(1) |
| increment_promo_used_count | 1 | 1 | lib/promo-codes.ts(1) |
| decrement_promo_used_count | 1 | 1 | lib/promo-codes.ts(1) |
| increment_moderation_rule_hits | 1 | 1 | lib/content-moderation.ts(1) |
| search_products | 1 | 1 | lib/supabase(1) |
| apply_inventory_movement_atomic | 1 | 1 | lib/inventory.ts(1) |
| deduct_confectioner_balance | 1 | 1 | api/payouts(1) |
| revenue_today | 1 | 1 | api/admin/dashboard(1) |
| revenue_month | 1 | 1 | api/admin/dashboard(1) |
| apply_order_write_off_atomic | 1 | 1 | api/inventory(1) |
| apply_inventory_write_off_batch | 1 | 1 | api/inventory(1) |
| increment_lesson_enrolled_count | 1 | 1 | api/lessons(1) |
| release_escrow_order | 1 | 1 | api/cron(1) |
| increment_live_likes | 1 | 1 | api/live-streams(1) |
| increment_live_viewers_full | 1 | 1 | api/live-streams(1) |
| toggle_follow_channel | 1 | 1 | api/channel(1) |
| consume_tfa_backup_code_v2 | 1 | 1 | api/auth(1) |
| apply_yookassa_refund | 1 | 1 | api/payment(1) |
| reserve_refund | 1 | 1 | api/payment(1) |
| update_recipe_with_ingredients | 1 | 1 | api/recipes(1) |
| increment_story_replies | 1 | 1 | api/stories(1) |
| toggle_story_like | 1 | 1 | api/stories(1) |
| increment_story_views | 1 | 1 | api/stories(1) |
| register_unique_story_view | 1 | 1 | api/stories(1) |

## Детально: таблицы (все точки доступа)


### abandoned_cart_logs — 1 ссылок в 1 файлах
- `app/api/cron/abandoned-cart/route.ts:191` — insert [api/cron, server]

### addresses — 4 ссылок в 2 файлах
- `app/api/profile/addresses/route.ts:46` — update [api/profile, server]
- `app/api/profile/addresses/route.ts:56` — insert+select+single [api/profile, server]
- `app/api/profile/addresses/route.ts:95` — delete [api/profile, server]
- `app/api/profile/route.ts:52` — select [api/profile, server]

### ai_assistant_conversations — 10 ссылок в 3 файлах
- `app/api/ai-assistant/chat/route.ts:119` — select+single [api/ai-assistant, server]
- `app/api/ai-assistant/chat/route.ts:139` — update [api/ai-assistant, server]
- `app/api/ai-assistant/chat/route.ts:147` — insert+select+single [api/ai-assistant, server]
- `app/api/ai-assistant/chat/route.ts:225` — update [api/ai-assistant, server]
- `app/api/ai-assistant/conversations/[id]/route.ts:45` — select+single [api/ai-assistant, server]
- `app/api/ai-assistant/conversations/[id]/route.ts:123` — select+single [api/ai-assistant, server]
- `app/api/ai-assistant/conversations/[id]/route.ts:163` — select+single+update [api/ai-assistant, server]
- `app/api/ai-assistant/conversations/[id]/route.ts:208` — select+single [api/ai-assistant, server]
- `app/api/ai-assistant/conversations/[id]/route.ts:229` — delete [api/ai-assistant, server]
- `app/api/ai-assistant/conversations/route.ts:55` — select [api/ai-assistant, server]

### ai_assistant_logs — 4 ссылок в 3 файлах
- `app/api/ai-assistant/chat/route.ts:200` — insert+select+single [api/ai-assistant, server]
- `app/api/ai-assistant/conversations/[id]/route.ts:72` — select [api/ai-assistant, server]
- `app/api/ai-assistant/feedback/route.ts:68` — select+single [api/ai-assistant, server]
- `app/api/ai-assistant/feedback/route.ts:88` — select+single+update [api/ai-assistant, server]

### ai_learning_logs — 1 ссылок в 1 файлах
- `app/api/ai-dialogue/learn/route.ts:249` — insert [api/ai-dialogue, server]

### ai_learning_profiles — 2 ссылок в 1 файлах
- `app/api/ai-dialogue/learn/route.ts:222` — select+single [api/ai-dialogue, server]
- `app/api/ai-dialogue/learn/route.ts:230` — upsert [api/ai-dialogue, server]

### app_error_events — 5 ссылок в 4 файлах
- `app/api/admin/diagnostics/events/route.ts:46` — sql-select [api/admin/diagnostics, server]
- `app/api/cron/diagnostics-cleanup/route.ts:41` — sql-delete [api/cron, server]
- `app/api/cron/diagnostics-cleanup/route.ts:41` — sql-select [api/cron, server]
- `lib/diagnostics/event-store.ts:312` — sql-insert [lib/diagnostics, unknown]
- `lib/diagnostics/metrics.ts:142` — sql-select [lib/diagnostics, server]

### app_incident_history — 2 ссылок в 1 файлах
- `lib/diagnostics/incidents.ts:148` — sql-select [lib/diagnostics, server]
- `lib/diagnostics/incidents.ts:237` — sql-insert [lib/diagnostics, server]

### app_incidents — 10 ссылок в 2 файлах
- `lib/diagnostics/event-store.ts:391` — sql-insert [lib/diagnostics, unknown]
- `lib/diagnostics/event-store.ts:459` — sql-update [lib/diagnostics, unknown]
- `lib/diagnostics/event-store.ts:473` — sql-update [lib/diagnostics, unknown]
- `lib/diagnostics/incidents.ts:123` — sql-select [lib/diagnostics, server]
- `lib/diagnostics/incidents.ts:134` — sql-select [lib/diagnostics, server]
- `lib/diagnostics/incidents.ts:189` — sql-select [lib/diagnostics, server]
- `lib/diagnostics/incidents.ts:216` — sql-update [lib/diagnostics, server]
- `lib/diagnostics/incidents.ts:261` — sql-select [lib/diagnostics, server]
- `lib/diagnostics/incidents.ts:264` — sql-select [lib/diagnostics, server]
- `lib/diagnostics/incidents.ts:267` — sql-select [lib/diagnostics, server]

### ateliers — 1 ссылок в 1 файлах
- `lib/supabase/use-geo.ts:97` — select [lib/supabase, browser]

### audit_log — 44 ссылок в 29 файлах
- `app/api/auth/forgot-password/route.ts:109` — insert [api/auth, server]
- `app/api/auth/reset-password/route.ts:115` — insert [api/auth, server]
- `app/api/certification/applications/[id]/route.ts:22` — select [api/certification, server]
- `app/api/certification/applications/route.ts:22` — select [api/certification, server]
- `app/api/certification/confectioner/[id]/route.ts:22` — select [api/certification, server]
- `app/api/copywriter/tasks/[id]/route.ts:22` — select [api/copywriter, server]
- `app/api/copywriter/tasks/route.ts:22` — select [api/copywriter, server]
- `app/api/events/[id]/applications/route.ts:37` — select [api/events, server]
- `app/api/events/[id]/apply/route.ts:39` — insert+select+single [api/events, server]
- `app/api/events/[id]/route.ts:35` — select+single [api/events, server]
- `app/api/events/[id]/route.ts:82` — select+single+update [api/events, server]
- `app/api/events/route.ts:22` — select [api/events, server]
- `app/api/events/route.ts:60` — insert+select+single [api/events, server]
- `app/api/franchise-exchange/agreements/route.ts:20` — select [api/franchise-exchange, server]
- `app/api/franchise-exchange/agreements/route.ts:56` — insert+select+single [api/franchise-exchange, server]
- `app/api/franchise-exchange/buy/route.ts:31` — select+single [api/franchise-exchange, server]
- `app/api/franchise-exchange/buy/route.ts:50` — insert+select+single [api/franchise-exchange, server]
- `app/api/franchise-exchange/listing/[id]/route.ts:23` — select+single [api/franchise-exchange, server]
- `app/api/franchise-exchange/listing/[id]/route.ts:36` — update [api/franchise-exchange, server]
- `app/api/franchise-exchange/listing/[id]/route.ts:58` — select+single [api/franchise-exchange, server]
- `app/api/franchise-exchange/listing/[id]/route.ts:82` — update [api/franchise-exchange, server]
- `app/api/franchise-exchange/listing/[id]/route.ts:103` — select+single [api/franchise-exchange, server]
- `app/api/franchise-exchange/listing/[id]/route.ts:125` — update [api/franchise-exchange, server]
- `app/api/franchise-exchange/listings/route.ts:25` — select [api/franchise-exchange, server]
- `app/api/franchise-exchange/listings/route.ts:72` — insert+select+single [api/franchise-exchange, server]
- `app/api/franchise-exchange/transfer/route.ts:32` — select+single [api/franchise-exchange, server]
- `app/api/franchise-exchange/transfer/route.ts:51` — update [api/franchise-exchange, server]
- `app/api/franchise-exchange/transfer/route.ts:58` — select+single [api/franchise-exchange, server]
- `app/api/franchise-exchange/transfer/route.ts:68` — update [api/franchise-exchange, server]
- `app/api/franchise-exchange/transfer/route.ts:89` — update [api/franchise-exchange, server]
- `app/api/franchisee/reports/route.ts:25` — select [api/franchisee, server]
- `app/api/inspector/[id]/route.ts:22` — select [api/inspector, server]
- `app/api/inspector/confectioner/[id]/route.ts:22` — select [api/inspector, server]
- `app/api/inspector/schedule/route.ts:22` — select [api/inspector, server]
- `app/api/moderator/action/route.ts:252` — insert [api/moderator, server]
- `app/api/nutritionist/certify/route.ts:24` — insert [api/nutritionist, server]
- `app/api/nutritionist/products/route.ts:22` — select [api/nutritionist, server]
- `app/api/nutritionist/recommendations/route.ts:22` — select [api/nutritionist, server]
- `app/api/taster/sessions/[id]/route.ts:26` — select+single [api/taster, server]
- `app/api/taster/sessions/route.ts:20` — select [api/taster, server]
- `app/api/taster/sessions/route.ts:44` — insert+select+single [api/taster, server]
- `app/api/venues/[id]/book/route.ts:22` — select [api/venues, server]
- `app/api/webhooks/n8n/route.ts:35` — insert [api/webhooks, server]
- `lib/n8n.ts:92` — insert [lib/n8n.ts, unknown]

### audit_logs — 3 ссылок в 3 файлах
- `app/api/confectioner/recipe-stats/route.ts:135` — select [api/confectioner, server]
- `app/api/recipes/[id]/acceptances/route.ts:177` — select [api/recipes, server]
- `app/api/tenders/[id]/bid/route.ts:160` — insert [api/tenders, server]

### auth.users — 1 ссылок в 1 файлах
- `app/api/products/route.ts:567` — sql-select [api/products, server]

### badges — 1 ссылок в 1 файлах
- `app/api/gamification/badges/route.ts:229` — select [api/gamification, server]

### banners — 1 ссылок в 1 файлах
- `app/api/moderator/queue/route.ts:251` — select [api/moderator, server]

### blacklist — 2 ссылок в 1 файлах
- `app/api/auth/register/route.ts:218` — select+single [api/auth, server]
- `app/api/auth/register/route.ts:225` — select+single [api/auth, server]

### builder_config — 4 ссылок в 1 файлах
- `app/api/builder/config/route.ts:46` — select [api/builder, server]
- `app/api/builder/config/route.ts:99` — insert+select+single [api/builder, server]
- `app/api/builder/config/route.ts:146` — select+single+update [api/builder, server]
- `app/api/builder/config/route.ts:174` — delete [api/builder, server]

### builder_decor_shops — 4 ссылок в 1 файлах
- `app/api/builder/decor-shops/route.ts:32` — select [api/builder, server]
- `app/api/builder/decor-shops/route.ts:72` — insert+select+single [api/builder, server]
- `app/api/builder/decor-shops/route.ts:129` — select+single+update [api/builder, server]
- `app/api/builder/decor-shops/route.ts:157` — delete [api/builder, server]

### builder_partner_offers — 6 ссылок в 1 файлах
- `app/api/builder/partners/route.ts:37` — select [api/builder, server]
- `app/api/builder/partners/route.ts:80` — insert+select+single [api/builder, server]
- `app/api/builder/partners/route.ts:121` — select+single [api/builder, server]
- `app/api/builder/partners/route.ts:149` — select+single+update [api/builder, server]
- `app/api/builder/partners/route.ts:177` — select+single [api/builder, server]
- `app/api/builder/partners/route.ts:187` — delete [api/builder, server]

### cake_subscriptions — 8 ссылок в 2 файлах
- `app/api/cron/subscriptions/route.ts:83` — select [api/cron, server]
- `app/api/cron/subscriptions/route.ts:129` — update [api/cron, server]
- `app/api/cron/subscriptions/route.ts:163` — update [api/cron, server]
- `app/api/subscriptions/route.ts:47` — select [api/subscriptions, server]
- `app/api/subscriptions/route.ts:155` — insert+select+single [api/subscriptions, server]
- `app/api/subscriptions/route.ts:215` — select+single [api/subscriptions, server]
- `app/api/subscriptions/route.ts:233` — update [api/subscriptions, server]
- `app/api/subscriptions/route.ts:260` — update [api/subscriptions, server]

### capacity_reservations — 7 ссылок в 4 файлах
- `app/api/ops/confectioner-today/route.ts:300` — sql-select [api/ops, server]
- `lib/ops/capacity.ts:209` — sql-select [lib/ops, server]
- `lib/ops/capacity.ts:318` — sql-insert [lib/ops, server]
- `lib/ops/capacity.ts:368` — sql-update [lib/ops, server]
- `lib/ops/capacity.ts:382` — sql-select [lib/ops, server]
- `lib/ops/lifecycle.ts:518` — sql-update [lib/ops, server]
- `lib/ops/risk-engine.ts:68` — sql-select [lib/ops, server]

### cart_items — 18 ссылок в 6 файлах
- `app/api/cart/[ref]/route.ts:58` — select+update [api/cart, server]
- `app/api/cart/[ref]/route.ts:95` — delete [api/cart, server]
- `app/api/cart/route.ts:200` — select [api/cart, server]
- `app/api/cart/route.ts:275` — update [api/cart, server]
- `app/api/cart/route.ts:295` — update [api/cart, server]
- `app/api/cart/route.ts:304` — insert [api/cart, server]
- `app/api/cart/route.ts:311` — update [api/cart, server]
- `app/api/cart/route.ts:350` — insert [api/cart, server]
- `app/api/cart/route.ts:368` — update [api/cart, server]
- `app/api/cart/route.ts:396` — delete [api/cart, server]
- `app/api/checkout/route.ts:1064` — delete [api/checkout, server]
- `app/api/cron/abandoned-cart/route.ts:54` — select [api/cron, server]
- `lib/cleanup.ts:285` — select [lib/cleanup.ts, unknown]
- `lib/supabase/use-marketplace.ts:365` — select [lib/supabase, browser]
- `lib/supabase/use-marketplace.ts:452` — insert+select+single [lib/supabase, browser]
- `lib/supabase/use-marketplace.ts:482` — delete [lib/supabase, browser]
- `lib/supabase/use-marketplace.ts:505` — update [lib/supabase, browser]
- `lib/supabase/use-marketplace.ts:529` — delete [lib/supabase, browser]

### challenges — 1 ссылок в 1 файлах
- `app/api/gamification/challenges/[id]/claim/route.ts:40` — select+single [api/gamification, server]

### channel_posts — 15 ссылок в 4 файлах
- `app/api/channel/auto-post/route.ts:52` — select [api/channel, server]
- `app/api/channel/auto-post/route.ts:107` — update [api/channel, server]
- `app/api/channel/auto-post/route.ts:120` — update [api/channel, server]
- `app/api/channel/auto-post/route.ts:135` — update [api/channel, server]
- `app/api/channel/posts/[id]/moderate/route.ts:80` — select+single [api/channel, server]
- `app/api/channel/posts/[id]/moderate/route.ts:94` — update [api/channel, server]
- `app/api/channel/posts/[id]/moderate/route.ts:182` — update [api/channel, server]
- `app/api/channel/posts/[id]/route.ts:41` — select+single [api/channel, server]
- `app/api/channel/posts/[id]/route.ts:68` — select+single [api/channel, server]
- `app/api/channel/posts/[id]/route.ts:150` — select+single [api/channel, server]
- `app/api/channel/posts/[id]/route.ts:161` — select+single+update [api/channel, server]
- `app/api/channel/posts/[id]/route.ts:186` — select+single [api/channel, server]
- `app/api/channel/posts/[id]/route.ts:215` — delete [api/channel, server]
- `app/api/channel/posts/route.ts:54` — select [api/channel, server]
- `app/api/channel/posts/route.ts:175` — insert+select+single [api/channel, server]

### channel_stories — 4 ссылок в 2 файлах
- `app/api/channel/stories/route.ts:43` — select [api/channel, server]
- `app/api/channel/stories/route.ts:135` — insert+select+single [api/channel, server]
- `app/api/stories/route.ts:110` — select [api/stories, server]
- `app/api/stories/route.ts:196` — insert+select+single [api/stories, server]

### chat_channel_members — 17 ссылок в 6 файлах
- `app/api/chat/rooms/[id]/messages/route.ts:180` — select [api/chat, server]
- `app/api/chat/rooms/[id]/read/route.ts:40` — update [api/chat, server]
- `app/api/chat/rooms/route.ts:108` — select [api/chat, server]
- `app/api/chat/rooms/route.ts:255` — select [api/chat, server]
- `app/api/chat/rooms/route.ts:341` — select [api/chat, server]
- `app/api/chat/rooms/route.ts:363` — insert [api/chat, server]
- `app/api/chat/rooms/route.ts:429` — insert [api/chat, server]
- `app/api/ops/confectioner-today/route.ts:238` — sql-select [api/ops, server]
- `lib/chat-rooms.ts:92` — select [lib/chat-rooms.ts, server]
- `lib/chat-rooms.ts:338` — select [lib/chat-rooms.ts, server]
- `lib/chat-rooms.ts:346` — upsert [lib/chat-rooms.ts, server]
- `lib/supabase/use-chat.ts:86` — select [lib/supabase, browser]
- `lib/supabase/use-chat.ts:212` — select [lib/supabase, browser]
- `lib/supabase/use-chat.ts:260` — select [lib/supabase, browser]
- `lib/supabase/use-chat.ts:296` — insert [lib/supabase, browser]
- `lib/supabase/use-chat.ts:357` — insert [lib/supabase, browser]
- `lib/supabase/use-chat.ts:423` — update [lib/supabase, browser]

### chat_channels — 20 ссылок в 8 файлах
- `app/api/chat/rooms/[id]/bot-message/route.ts:131` — update [api/chat, server]
- `app/api/chat/rooms/[id]/messages/route.ts:158` — update [api/chat, server]
- `app/api/chat/rooms/route.ts:97` — select [api/chat, server]
- `app/api/chat/rooms/route.ts:280` — select [api/chat, server]
- `app/api/chat/rooms/route.ts:354` — insert+select+single [api/chat, server]
- `app/api/chat/rooms/route.ts:402` — insert+select+single [api/chat, server]
- `app/api/operator/messages/route.ts:227` — select [api/operator, server]
- `app/api/operator/messages/route.ts:258` — update [api/operator, server]
- `lib/chat-automation.ts:195` — select [lib/chat-automation.ts, unknown]
- `lib/chat-automation.ts:225` — update [lib/chat-automation.ts, unknown]
- `lib/chat-rooms.ts:76` — select [lib/chat-rooms.ts, server]
- `lib/chat-rooms.ts:290` — select [lib/chat-rooms.ts, server]
- `lib/chat-rooms.ts:301` — insert+select+single [lib/chat-rooms.ts, server]
- `lib/chat-rooms.ts:314` — select [lib/chat-rooms.ts, server]
- `lib/ops/rules.ts:539` — sql-select [lib/ops, server]
- `lib/ops/rules.ts:576` — sql-select [lib/ops, server]
- `lib/supabase/use-chat.ts:97` — select [lib/supabase, browser]
- `lib/supabase/use-chat.ts:277` — select+single [lib/supabase, browser]
- `lib/supabase/use-chat.ts:287` — insert+select+single [lib/supabase, browser]
- `lib/supabase/use-chat.ts:339` — insert+select+single [lib/supabase, browser]

### chat_escalations — 8 ссылок в 5 файлах
- `app/api/operator/assign/route.ts:25` — select+single+update [api/operator, server]
- `app/api/operator/escalations/route.ts:25` — select [api/operator, server]
- `app/api/operator/messages/route.ts:92` — select+single [api/operator, server]
- `app/api/operator/messages/route.ts:197` — select+single [api/operator, server]
- `app/api/operator/messages/route.ts:212` — update [api/operator, server]
- `app/api/operator/resolve/route.ts:31` — select+single+update [api/operator, server]
- `lib/chat-escalations.ts:100` — select [lib/chat-escalations.ts, server]
- `lib/chat-escalations.ts:115` — insert+select+single [lib/chat-escalations.ts, server]

### chat_messages — 21 ссылок в 10 файлах
- `app/api/chat/auto-reply/route.ts:107` — insert+select+single [api/chat, server]
- `app/api/chat/auto-reply/route.ts:303` — select [api/chat, server]
- `app/api/chat/rooms/[id]/bot-message/route.ts:90` — insert+select+single [api/chat, server]
- `app/api/chat/rooms/[id]/bot-message/route.ts:105` — select [api/chat, server]
- `app/api/chat/rooms/[id]/messages/route.ts:115` — insert+select+single [api/chat, server]
- `app/api/chat/rooms/[id]/messages/route.ts:131` — select [api/chat, server]
- `app/api/chat/rooms/route.ts:118` — select [api/chat, server]
- `app/api/chat/rooms/route.ts:134` — select [api/chat, server]
- `app/api/chat/rooms/route.ts:152` — select [api/chat, server]
- `app/api/chat/rooms/route.ts:159` — select [api/chat, server]
- `app/api/operator/messages/route.ts:150` — select [api/operator, server]
- `app/api/operator/messages/route.ts:245` — insert+select+single [api/operator, server]
- `app/api/ops/confectioner-today/route.ts:238` — sql-select [api/ops, server]
- `lib/chat-automation.ts:203` — insert+select+single [lib/chat-automation.ts, unknown]
- `lib/chat-automation.ts:238` — insert+select+single [lib/chat-automation.ts, unknown]
- `lib/chat-rooms.ts:174` — select [lib/chat-rooms.ts, server]
- `lib/ops/rules.ts:539` — sql-select [lib/ops, server]
- `lib/supabase/use-chat.ts:184` — select [lib/supabase, browser]
- `lib/supabase/use-chat.ts:225` — select [lib/supabase, browser]
- `lib/supabase/use-chat.ts:305` — insert [lib/supabase, browser]
- `lib/supabase/use-chat.ts:393` — insert+select+single [lib/supabase, browser]

### chat_rooms — 3 ссылок в 2 файлах
- `app/api/chat/auto-reply/route.ts:88` — select+single [api/chat, server]
- `app/api/chat/auto-reply/route.ts:126` — update [api/chat, server]
- `lib/chat-automation.ts:262` — update [lib/chat-automation.ts, unknown]

### cities — 3 ссылок в 2 файлах
- `app/api/profile/favorite-cities/route.ts:85` — select+single [api/profile, server]
- `app/api/profile/favorite-cities/route.ts:100` — select+single [api/profile, server]
- `lib/cities-cache.ts:51` — select [lib/cities-cache.ts, server]

### cms_banners — 7 ссылок в 2 файлах
- `app/api/cms/banners/route.ts:42` — select [api/cms, server]
- `app/api/cms/banners/route.ts:75` — insert+select+single [api/cms, server]
- `app/api/cms/banners/route.ts:135` — select+single+update [api/cms, server]
- `app/api/cms/banners/route.ts:162` — delete [api/cms, server]
- `lib/supabase/use-cms.ts:171` — select [lib/supabase, browser]
- `lib/supabase/use-cms.ts:348` — insert+select+single [lib/supabase, browser]
- `lib/supabase/use-cms.ts:369` — select+single+update [lib/supabase, browser]

### cms_media — 2 ссылок в 1 файлах
- `app/api/cms/media/route.ts:27` — select [api/cms, server]
- `app/api/cms/media/route.ts:81` — insert+select+single [api/cms, server]

### cms_nav_menu — 6 ссылок в 2 файлах
- `app/api/cms/nav-menu/route.ts:62` — select [api/cms, server]
- `app/api/cms/nav-menu/route.ts:104` — insert+select+single [api/cms, server]
- `app/api/cms/nav-menu/route.ts:168` — select+single+update [api/cms, server]
- `app/api/cms/nav-menu/route.ts:198` — delete [api/cms, server]
- `lib/supabase/use-cms.ts:196` — select [lib/supabase, browser]
- `lib/supabase/use-cms.ts:391` — select+single+update [lib/supabase, browser]

### cms_pages — 10 ссылок в 3 файлах
- `app/api/cms/pages/[slug]/route.ts:23` — select+single [api/cms, server]
- `app/api/cms/pages/[slug]/route.ts:87` — select+single+update [api/cms, server]
- `app/api/cms/pages/[slug]/route.ts:122` — update [api/cms, server]
- `app/api/cms/pages/route.ts:19` — select [api/cms, server]
- `app/api/cms/pages/route.ts:76` — insert+select+single [api/cms, server]
- `lib/supabase/use-cms.ts:132` — select [lib/supabase, browser]
- `lib/supabase/use-cms.ts:150` — select+single [lib/supabase, browser]
- `lib/supabase/use-cms.ts:280` — insert+select+single [lib/supabase, browser]
- `lib/supabase/use-cms.ts:304` — select+single+update [lib/supabase, browser]
- `lib/supabase/use-cms.ts:329` — update [lib/supabase, browser]

### cms_site_settings — 2 ссылок в 1 файлах
- `lib/supabase/use-cms.ts:215` — select [lib/supabase, browser]
- `lib/supabase/use-cms.ts:413` — select+single+update [lib/supabase, browser]

### confectioner_ateliers — 3 ссылок в 1 файлах
- `app/api/confectioner/atelier/route.ts:77` — select+single [api/confectioner, server]
- `app/api/confectioner/atelier/route.ts:179` — select+single [api/confectioner, server]
- `app/api/confectioner/atelier/route.ts:185` — select+single+upsert [api/confectioner, server]

### confectioner_capabilities — 6 ссылок в 2 файлах
- `app/api/confectioner/capabilities/route.ts:31` — select+single [api/confectioner, server]
- `app/api/confectioner/capabilities/route.ts:47` — select [api/confectioner, server]
- `app/api/confectioner/capabilities/route.ts:162` — select+single [api/confectioner, server]
- `app/api/confectioner/capabilities/route.ts:182` — select+single+update [api/confectioner, server]
- `app/api/confectioner/capabilities/route.ts:196` — insert+select+single [api/confectioner, server]
- `lib/ops/assignment.ts:99` — sql-select [lib/ops, server]

### confectioner_capacity — 1 ссылок в 1 файлах
- `lib/ops/capacity.ts:136` — sql-select [lib/ops, server]

### confectioner_geo — 4 ссылок в 2 файлах
- `app/api/map/confectioners/route.ts:20` — select [api/map, server]
- `lib/supabase/use-geo.ts:59` — select [lib/supabase, browser]
- `lib/supabase/use-geo.ts:82` — select [lib/supabase, browser]
- `lib/supabase/use-geo.ts:126` — select+single+update [lib/supabase, browser]

### confectioner_lessons — 2 ссылок в 1 файлах
- `app/api/lessons/route.ts:61` — select [api/lessons, server]
- `app/api/lessons/route.ts:186` — insert+select+single [api/lessons, server]

### confectioner_pricing — 1 ссылок в 1 файлах
- `app/api/quotes/[id]/respond/route.ts:102` — select+single [api/quotes, server]

### confectioner_quotes — 3 ссылок в 1 файлах
- `app/api/quotes/[id]/respond/route.ts:114` — select+single [api/quotes, server]
- `app/api/quotes/[id]/respond/route.ts:151` — select+single+update [api/quotes, server]
- `app/api/quotes/[id]/respond/route.ts:160` — insert+select+single [api/quotes, server]

### confectioners — 102 ссылок в 71 файлах
- `app/api/admin/confectioners/approve/route.ts:66` — select+single [api/admin/confectioners, server]
- `app/api/admin/confectioners/approve/route.ts:87` — update [api/admin/confectioners, server]
- `app/api/admin/confectioners/pending/route.ts:72` — select [api/admin/confectioners, server]
- `app/api/admin/confectioners/pending/route.ts:135` — select [api/admin/confectioners, server]
- `app/api/admin/confectioners/pending/route.ts:136` — select [api/admin/confectioners, server]
- `app/api/admin/confectioners/pending/route.ts:137` — select [api/admin/confectioners, server]
- `app/api/admin/confectioners/pending/route.ts:138` — select [api/admin/confectioners, server]
- `app/api/admin/confectioners/pending/route.ts:139` — select [api/admin/confectioners, server]
- `app/api/admin/confectioners/reject/route.ts:73` — select+single [api/admin/confectioners, server]
- `app/api/admin/confectioners/reject/route.ts:90` — update [api/admin/confectioners, server]
- `app/api/admin/payouts/route.ts:149` — select+single [api/admin/payouts, server]
- `app/api/admin/payouts/route.ts:352` — select+single [api/admin/payouts, server]
- `app/api/ai-cake-finder/route.ts:192` — select [api/ai-cake-finder, server]
- `app/api/ai/ask/route.ts:213` — select+single [api/ai, server]
- `app/api/b2b/orders/route.ts:109` — select [api/b2b, server]
- `app/api/channel/auto-post/route.ts:72` — select [api/channel, server]
- `app/api/channel/posts/[id]/moderate/route.ts:116` — select+single [api/channel, server]
- `app/api/channel/posts/[id]/moderate/route.ts:147` — select+single [api/channel, server]
- `app/api/channel/posts/[id]/route.ts:81` — select+single [api/channel, server]
- `app/api/channel/posts/[id]/route.ts:198` — select+single [api/channel, server]
- `app/api/channel/posts/route.ts:70` — select+single [api/channel, server]
- `app/api/channel/posts/route.ts:128` — select+single [api/channel, server]
- `app/api/channel/stories/route.ts:120` — select+single [api/channel, server]
- `app/api/checkout/route.ts:590` — select+single [api/checkout, server]
- `app/api/cities/major/route.ts:62` — select [api/cities, server]
- `app/api/confectioner/calendar-feed.ics/route.ts:94` — select+single [api/confectioner, server]
- `app/api/confectioner/capabilities/route.ts:146` — select+single [api/confectioner, server]
- `app/api/confectioner/onboarding/route.ts:128` — select+single [api/confectioner, server]
- `app/api/confectioner/onboarding/route.ts:244` — select+single [api/confectioner, server]
- `app/api/confectioner/onboarding/route.ts:383` — insert+select+single [api/confectioner, server]
- `app/api/confectioner/payment-settings/route.ts:38` — select+single [api/confectioner, server]
- `app/api/confectioner/payment-settings/route.ts:94` — select+single [api/confectioner, server]
- `app/api/confectioner/payment-settings/route.ts:177` — update [api/confectioner, server]
- `app/api/confectioner/portfolio/route.ts:56` — select+single [api/confectioner, server]
- `app/api/confectioner/portfolio/route.ts:139` — update [api/confectioner, server]
- `app/api/confectioner/predictions/route.ts:114` — select+single [api/confectioner, server]
- `app/api/confectioner/recipe-stats/route.ts:94` — select+single [api/confectioner, server]
- `app/api/confectioner/resubmit/route.ts:56` — select+single [api/confectioner, server]
- `app/api/confectioner/resubmit/route.ts:115` — update [api/confectioner, server]
- `app/api/confectioner/scale/route.ts:52` — select+single+update [api/confectioner, server]
- `app/api/confectioner/scale/route.ts:78` — select+single [api/confectioner, server]
- `app/api/confectioner/status/route.ts:34` — select+single [api/confectioner, server]
- `app/api/confectioners/route.ts:41` — select [api/confectioners, server]
- `app/api/courier/available-orders/route.ts:98` — select [api/courier, server]
- `app/api/courier/deliveries/route.ts:113` — select [api/courier, server]
- `app/api/cron/escrow-release/route.ts:102` — select+single [api/cron, server]
- `app/api/cron/escrow-release/route.ts:116` — select+update [api/cron, server]
- `app/api/cron/escrow-release/route.ts:147` — select+single [api/cron, server]
- `app/api/cron/escrow-release/route.ts:153` — select+update [api/cron, server]
- `app/api/cron/escrow-release/route.ts:251` — select+single [api/cron, server]
- `app/api/cron/weekly-digest/route.ts:74` — select [api/cron, server]
- `app/api/franchisee/confectioners/route.ts:20` — select [api/franchisee, server]
- `app/api/franchisee/stats/route.ts:24` — select [api/franchisee, server]
- `app/api/lessons/route.ts:93` — select+single [api/lessons, server]
- `app/api/live-streams/route.ts:95` — select+single [api/live-streams, server]
- `app/api/moderator/queue/route.ts:197` — select [api/moderator, server]
- `app/api/ops/confectioner-today/route.ts:410` — sql-select [api/ops, server]
- `app/api/orders/[id]/accept/route.ts:31` — select+single [api/orders, server]
- `app/api/orders/[id]/assign/route.ts:82` — sql-select [api/orders, server]
- `app/api/orders/[id]/lifecycle/route.ts:109` — sql-select [api/orders, server]
- `app/api/orders/[id]/reassign/route.ts:96` — sql-select [api/orders, server]
- `app/api/orders/route.ts:183` — select [api/orders, server]
- `app/api/orders/route.ts:194` — select [api/orders, server]
- `app/api/orders/route.ts:690` — select+single [api/orders, server]
- `app/api/organization/history/route.ts:82` — select [api/organization, server]
- `app/api/payouts/request/route.ts:167` — select+single [api/payouts, server]
- `app/api/products/[id]/route.ts:107` — select+single [api/products, server]
- `app/api/products/ai-photo/route.ts:91` — select+single [api/products, server]
- `app/api/products/route.ts:270` — select [api/products, server]
- `app/api/products/route.ts:724` — select+single [api/products, server]
- `app/api/quotes/[id]/respond/route.ts:52` — select+single [api/quotes, server]
- `app/api/quotes/route.ts:92` — select [api/quotes, server]
- `app/api/quotes/route.ts:208` — select+single [api/quotes, server]
- `app/api/recipes/[id]/accept/route.ts:54` — select+single [api/recipes, server]
- `app/api/recipes/[id]/acceptances/route.ts:143` — select [api/recipes, server]
- `app/api/simplex/contacts/route.ts:43` — select+single [api/simplex, server]
- `app/api/simplex/contacts/route.ts:116` — select+single [api/simplex, server]
- `app/api/stories/route.ts:183` — select+single [api/stories, server]
- `app/api/subscriptions/route.ts:64` — select [api/subscriptions, server]
- `app/api/telegram/webapp/route.ts:120` — select [api/telegram, server]
- `app/api/telegram/webhook/route.ts:398` — select+single [api/telegram, server]
- `app/api/tenders/[id]/bid/route.ts:124` — select+single [api/tenders, server]
- `app/confectioners/[slug]/page.tsx:69` — select+single [app/confectioners, server]
- `app/sitemap.ts:63` — select [app/sitemap.ts, server]
- `lib/ai-dialogue-access.ts:25` — select+single [lib/ai-dialogue-access.ts, server]
- `lib/chat-rooms.ts:137` — select+single [lib/chat-rooms.ts, server]
- `lib/confectioner-auto-approve.ts:74` — select+single [lib/confectioner-auto-approve.ts, unknown]
- `lib/confectioner-auto-approve.ts:192` — update [lib/confectioner-auto-approve.ts, unknown]
- `lib/confectioner-auto-approve.ts:257` — select [lib/confectioner-auto-approve.ts, unknown]
- `lib/confectioner-gate.ts:64` — select+single [lib/confectioner-gate.ts, unknown]
- `lib/confectioner-tariff.ts:45` — select+single [lib/confectioner-tariff.ts, server]
- `lib/dadata.ts:423` — update [lib/dadata.ts, unknown]
- `lib/dadata.ts:455` — select [lib/dadata.ts, unknown]
- `lib/email-confectioner.ts:179` — select+single [lib/email-confectioner.ts, unknown]
- `lib/meilisearch.ts:314` — select [lib/meilisearch.ts, unknown]
- `lib/ops/acceptance.ts:637` — sql-select [lib/ops, server]
- `lib/ops/assignment.ts:99` — sql-select [lib/ops, server]
- `lib/ops/risk-engine.ts:68` — sql-select [lib/ops, server]
- `lib/organization-gate.ts:80` — select+single [lib/organization-gate.ts, unknown]
- `lib/organization-gate.ts:133` — select+single [lib/organization-gate.ts, unknown]
- `lib/product-slices-access.ts:20` — select+single [lib/product-slices-access.ts, server]
- `lib/server/recommendation-data.ts:94` — select [lib/server, server]

### content_reports — 3 ссылок в 2 файлах
- `app/api/moderation/report/route.ts:72` — select+single [api/moderation, server]
- `app/api/moderation/report/route.ts:99` — insert+select+single [api/moderation, server]
- `lib/content-moderation.ts:542` — select [lib/content-moderation.ts, unknown]

### conversation_memories — 5 ссылок в 1 файлах
- `lib/ai-dialogue/engine.ts:205` — select [lib/ai-dialogue, server]
- `lib/ai-dialogue/engine.ts:214` — select [lib/ai-dialogue, server]
- `lib/ai-dialogue/engine.ts:503` — select+single [lib/ai-dialogue, server]
- `lib/ai-dialogue/engine.ts:515` — update [lib/ai-dialogue, server]
- `lib/ai-dialogue/engine.ts:528` — insert [lib/ai-dialogue, server]

### courier_locations — 3 ссылок в 1 файлах
- `app/api/courier/location/route.ts:81` — select+single [api/courier, server]
- `app/api/courier/location/route.ts:89` — update [api/courier, server]
- `app/api/courier/location/route.ts:93` — insert [api/courier, server]

### courier_profiles — 3 ссылок в 2 файлах
- `app/api/courier/assign/route.ts:194` — select+single [api/courier, server]
- `app/api/courier/assign/route.ts:201` — update [api/courier, server]
- `app/api/courier/dashboard/route.ts:150` — select+single [api/courier, server]

### customer_interactions — 2 ссылок в 2 файлах
- `app/api/crm/customers/[id]/route.ts:117` — select [api/crm, server]
- `lib/supabase/use-crm.ts:274` — select [lib/supabase, browser]

### decor_products — 1 ссылок в 1 файлах
- `app/api/decor/products/route.ts:54` — select [api/decor, server]

### deliveries — 15 ссылок в 8 файлах
- `app/api/courier/assign/route.ts:98` — select+single+update [api/courier, server]
- `app/api/courier/assign/route.ts:116` — select [api/courier, server]
- `app/api/courier/assign/route.ts:126` — insert+select+single [api/courier, server]
- `app/api/courier/assign/route.ts:140` — select [api/courier, server]
- `app/api/courier/available-orders/route.ts:74` — select [api/courier, server]
- `app/api/courier/dashboard/route.ts:108` — select [api/courier, server]
- `app/api/courier/dashboard/route.ts:186` — select [api/courier, server]
- `app/api/courier/deliveries/[id]/route.ts:96` — select+single [api/courier, server]
- `app/api/courier/deliveries/[id]/route.ts:132` — select+single+update [api/courier, server]
- `app/api/courier/earnings/route.ts:66` — select [api/courier, server]
- `app/api/courier/location/route.ts:109` — select [api/courier, server]
- `app/api/orders/[id]/route.ts:135` — select+single [api/orders, server]
- `app/api/orders/[id]/route.ts:184` — select [api/orders, server]
- `app/api/orders/[id]/route.ts:350` — update [api/orders, server]
- `lib/courier-assignments.ts:18` — select [lib/courier-assignments.ts, server]

### direct_payments — 7 ссылок в 3 файлах
- `app/api/checkout/route.ts:994` — insert [api/checkout, server]
- `app/api/confectioner/direct-payments/route.ts:33` — select [api/confectioner, server]
- `app/api/orders/[id]/direct-payment/route.ts:61` — select+single [api/orders, server]
- `app/api/orders/[id]/direct-payment/route.ts:129` — select+single [api/orders, server]
- `app/api/orders/[id]/direct-payment/route.ts:150` — select+single+update [api/orders, server]
- `app/api/orders/[id]/direct-payment/route.ts:213` — select+single+update [api/orders, server]
- `app/api/orders/[id]/direct-payment/route.ts:248` — select+single+update [api/orders, server]

### domain_events — 2 ссылок в 2 файлах
- `lib/ops/events.ts:42` — sql-insert [lib/ops, server]
- `lib/personal-moments.ts:406` — sql-select [lib/personal-moments.ts, server]

### email_messages — 7 ссылок в 3 файлах
- `app/api/email/inbound/route.ts:235` — insert+select+single [api/email, server]
- `app/api/email/list/route.ts:74` — select [api/email, server]
- `app/api/email/list/route.ts:85` — select [api/email, server]
- `lib/email.ts:122` — insert+select+single [lib/email.ts, unknown]
- `lib/email.ts:153` — update [lib/email.ts, unknown]
- `lib/email.ts:182` — update [lib/email.ts, unknown]
- `lib/email.ts:197` — update [lib/email.ts, unknown]

### escrow_accounts — 4 ссылок в 1 файлах
- `lib/supabase/use-escrow.ts:47` — select+single [lib/supabase, server]
- `lib/supabase/use-escrow.ts:96` — insert+select+single [lib/supabase, server]
- `lib/supabase/use-escrow.ts:174` — select+single+update [lib/supabase, server]
- `lib/supabase/use-escrow.ts:200` — select+single+update [lib/supabase, server]

### fillings — 17 ссылок в 8 файлах
- `app/api/fillings/[id]/route.ts:83` — select+single [api/fillings, server]
- `app/api/fillings/[id]/route.ts:121` — select+single [api/fillings, server]
- `app/api/fillings/[id]/route.ts:240` — select+single+update [api/fillings, server]
- `app/api/fillings/[id]/route.ts:272` — select+single [api/fillings, server]
- `app/api/fillings/[id]/route.ts:295` — delete [api/fillings, server]
- `app/api/fillings/[id]/slice/route.ts:20` — select+single [api/fillings, server]
- `app/api/fillings/[id]/slice/route.ts:42` — select+single [api/fillings, server]
- `app/api/fillings/[id]/slice/route.ts:57` — select+single+update [api/fillings, server]
- `app/api/fillings/create/route.ts:55` — select+single [api/fillings, server]
- `app/api/fillings/create/route.ts:70` — insert+select+single [api/fillings, server]
- `app/api/fillings/list/route.ts:30` — select [api/fillings, server]
- `app/api/fillings/moderate/route.ts:63` — select+single+update [api/fillings, server]
- `app/api/moderator/queue/route.ts:141` — select [api/moderator, server]
- `lib/builder-fillings-server.ts:15` — select [lib/builder-fillings-server.ts, unknown]
- `lib/fillings-seed.ts:30` — select+single [lib/fillings-seed.ts, unknown]
- `lib/fillings-seed.ts:59` — update [lib/fillings-seed.ts, unknown]
- `lib/fillings-seed.ts:72` — insert [lib/fillings-seed.ts, unknown]

### financial_ledger — 1 ссылок в 1 файлах
- `lib/financial-ledger.ts:76` — insert+select+single [lib/financial-ledger.ts, server]

### franchise_networks — 2 ссылок в 1 файлах
- `lib/supabase/use-franchise.ts:43` — select [lib/supabase, browser]
- `lib/supabase/use-franchise.ts:74` — insert+select+single [lib/supabase, browser]

### franchise_points — 1 ссылок в 1 файлах
- `lib/supabase/use-franchise.ts:92` — insert+select+single [lib/supabase, browser]

### fraud_alerts — 1 ссылок в 1 файлах
- `app/api/admin/dashboard/route.ts:101` — select [api/admin/dashboard, server]

### fraud_log — 1 ссылок в 1 файлах
- `app/api/admin/fraud-monitor/route.ts:66` — select [api/admin/fraud-monitor, server]

### holiday_reminders — 5 ссылок в 2 файлах
- `app/api/cron/holiday-reminders/route.ts:74` — select [api/cron, server]
- `app/api/cron/holiday-reminders/route.ts:123` — update [api/cron, server]
- `app/api/holidays/route.ts:113` — select [api/holidays, server]
- `app/api/holidays/route.ts:180` — insert+select+single [api/holidays, server]
- `app/api/holidays/route.ts:214` — delete+select [api/holidays, server]

### inquiries — 1 ссылок в 1 файлах
- `app/api/negotiations/[id]/route.ts:250` — update [api/negotiations, server]

### inventory_items — 28 ссылок в 14 файлах
- `app/api/inventory/items/route.ts:47` — select [api/inventory, server]
- `app/api/inventory/items/route.ts:115` — insert+select+single [api/inventory, server]
- `app/api/inventory/items/route.ts:151` — delete [api/inventory, server]
- `app/api/inventory/items/route.ts:190` — select+single [api/inventory, server]
- `app/api/inventory/items/route.ts:222` — select+single+update [api/inventory, server]
- `app/api/inventory/items/route.ts:289` — select+single [api/inventory, server]
- `app/api/inventory/items/route.ts:308` — update [api/inventory, server]
- `app/api/inventory/movements/route.ts:43` — select [api/inventory, server]
- `app/api/inventory/write-off/route.ts:551` — select [api/inventory, server]
- `app/api/ops/confectioner-today/route.ts:178` — sql-select [api/ops, server]
- `app/api/production/batches/[id]/route.ts:240` — select [api/production, server]
- `app/api/production/cards/[id]/approve/route.ts:84` — select [api/production, server]
- `app/api/supplier/dashboard/route.ts:123` — select [api/supplier, server]
- `app/api/supplier/products/route.ts:97` — select [api/supplier, server]
- `app/api/supplier/products/route.ts:183` — insert+select+single [api/supplier, server]
- `app/api/supplier/products/route.ts:218` — delete+update [api/supplier, server]
- `app/api/supplier/products/route.ts:255` — select+single [api/supplier, server]
- `app/api/supplier/products/route.ts:322` — select+single+update [api/supplier, server]
- `app/api/supplier/products/route.ts:382` — select+single [api/supplier, server]
- `app/api/supplier/products/route.ts:392` — delete [api/supplier, server]
- `lib/inventory.ts:107` — select+single [lib/inventory.ts, server]
- `lib/inventory.ts:224` — select+single [lib/inventory.ts, server]
- `lib/inventory.ts:244` — select+single [lib/inventory.ts, server]
- `lib/ops/breakdown.ts:358` — sql-select [lib/ops, server]
- `lib/ops/risk-engine.ts:68` — sql-select [lib/ops, server]
- `lib/ops/rules.ts:430` — sql-select [lib/ops, server]
- `lib/ops/write-off-validation.ts:155` — sql-select [lib/ops, server]
- `lib/recipes/production.ts:371` — select [lib/recipes, server]

### inventory_movements — 1 ссылок в 1 файлах
- `app/api/inventory/movements/route.ts:63` — select [api/inventory, server]

### inventory_write_offs — 3 ссылок в 2 файлах
- `app/api/production/batches/[id]/route.ts:116` — select+single [api/production, server]
- `app/api/production/batches/[id]/route.ts:270` — select+single [api/production, server]
- `lib/ops/write-off-validation.ts:198` — sql-select [lib/ops, server]

### knowledge_base — 5 ссылок в 3 файлах
- `app/api/admin/knowledge-base/[id]/route.ts:84` — select+single+update [api/admin/knowledge-base, server]
- `app/api/admin/knowledge-base/[id]/route.ts:115` — delete [api/admin/knowledge-base, server]
- `app/api/admin/knowledge-base/route.ts:41` — select [api/admin/knowledge-base, server]
- `app/api/admin/knowledge-base/route.ts:103` — insert+select+single [api/admin/knowledge-base, server]
- `lib/knowledge-base.ts:138` — select [lib/knowledge-base.ts, server]

### lead_activities — 4 ссылок в 3 файлах
- `app/api/crm/leads/[id]/route.ts:101` — insert [api/crm, server]
- `app/api/crm/leads/route.ts:105` — insert [api/crm, server]
- `lib/supabase/use-crm.ts:256` — select [lib/supabase, browser]
- `lib/supabase/use-crm.ts:504` — insert+select+single [lib/supabase, browser]

### leads — 10 ссылок в 4 файлах
- `app/api/crm/customers/[id]/route.ts:129` — select [api/crm, server]
- `app/api/crm/leads/[id]/route.ts:30` — select+single [api/crm, server]
- `app/api/crm/leads/[id]/route.ts:89` — select+single+update [api/crm, server]
- `app/api/crm/leads/[id]/route.ts:135` — delete [api/crm, server]
- `app/api/crm/leads/route.ts:32` — select [api/crm, server]
- `app/api/crm/leads/route.ts:83` — insert+select+single [api/crm, server]
- `lib/supabase/use-crm.ts:215` — select [lib/supabase, browser]
- `lib/supabase/use-crm.ts:238` — select+single [lib/supabase, browser]
- `lib/supabase/use-crm.ts:423` — insert+select+single [lib/supabase, browser]
- `lib/supabase/use-crm.ts:464` — select+single+update [lib/supabase, browser]

### lesson_enrollments — 2 ссылок в 1 файлах
- `app/api/lessons/[id]/enroll/route.ts:42` — select+single [api/lessons, server]
- `app/api/lessons/[id]/enroll/route.ts:62` — insert+select+single [api/lessons, server]

### live_stream_messages — 2 ссылок в 1 файлах
- `app/api/live-streams/[id]/chat/route.ts:34` — select [api/live-streams, server]
- `app/api/live-streams/[id]/chat/route.ts:74` — insert+select+single [api/live-streams, server]

### live_stream_viewers — 1 ссылок в 1 файлах
- `app/api/live-streams/[id]/join/route.ts:34` — insert+select+single [api/live-streams, server]

### live_streams — 2 ссылок в 1 файлах
- `app/api/live-streams/route.ts:46` — select [api/live-streams, server]
- `app/api/live-streams/route.ts:112` — insert+select+single [api/live-streams, server]

### loyalty_cross_actions — 3 ссылок в 2 файлах
- `app/api/loyalty/cross-actions/route.ts:54` — select [api/loyalty, server]
- `app/api/loyalty/cross-actions/route.ts:238` — insert+select+single [api/loyalty, server]
- `components/dashboard/loyalty-partner-dashboard.tsx:141` — select [components/dashboard, browser]

### loyalty_partners — 9 ссылок в 4 файлах
- `app/api/loyalty/cross-actions/route.ts:180` — select+single [api/loyalty, server]
- `app/api/loyalty/partners/[id]/route.ts:32` — select+single [api/loyalty, server]
- `app/api/loyalty/partners/[id]/route.ts:114` — select+single [api/loyalty, server]
- `app/api/loyalty/partners/[id]/route.ts:192` — select+single+update [api/loyalty, server]
- `app/api/loyalty/partners/route.ts:58` — select [api/loyalty, server]
- `app/api/loyalty/partners/route.ts:139` — select+single [api/loyalty, server]
- `app/api/loyalty/partners/route.ts:210` — insert+select+single [api/loyalty, server]
- `components/dashboard/loyalty-partner-dashboard.tsx:117` — select+single [components/dashboard, browser]
- `components/dashboard/loyalty-partner-dashboard.tsx:135` — select+single [components/dashboard, browser]

### loyalty_point_exchanges — 1 ссылок в 1 файлах
- `components/dashboard/loyalty-partner-dashboard.tsx:159` — select [components/dashboard, browser]

### loyalty_transactions — 7 ссылок в 4 файлах
- `app/api/cron/expiring-bonuses/route.ts:50` — select [api/cron, server]
- `app/api/loyalty/history/route.ts:16` — select [api/loyalty, server]
- `app/api/payment/webhook/route.ts:572` — select+single [api/payment, server]
- `lib/loyalty.ts:140` — insert+select+single [lib/loyalty.ts, unknown]
- `lib/loyalty.ts:228` — select+single [lib/loyalty.ts, unknown]
- `lib/loyalty.ts:293` — insert [lib/loyalty.ts, unknown]
- `lib/loyalty.ts:434` — select [lib/loyalty.ts, unknown]

### maintenance_logs — 14 ссылок в 4 файлах
- `app/api/cron/backup/route.ts:34` — insert+select+single [api/cron, server]
- `app/api/cron/backup/route.ts:58` — update [api/cron, server]
- `app/api/cron/backup/route.ts:96` — update [api/cron, server]
- `app/api/cron/cleanup/route.ts:47` — insert+select+single [api/cron, server]
- `app/api/cron/cleanup/route.ts:70` — update [api/cron, server]
- `app/api/cron/cleanup/route.ts:109` — update [api/cron, server]
- `app/api/cron/diagnostics-cleanup/route.ts:49` — insert [api/cron, server]
- `app/api/cron/diagnostics-cleanup/route.ts:69` — insert [api/cron, server]
- `app/api/maintenance/history/route.ts:71` — select [api/maintenance, server]
- `app/api/maintenance/history/route.ts:76` — select [api/maintenance, server]
- `app/api/maintenance/history/route.ts:149` — insert+select+single [api/maintenance, server]
- `app/api/maintenance/history/route.ts:170` — update [api/maintenance, server]
- `app/api/maintenance/history/route.ts:189` — update [api/maintenance, server]
- `app/api/maintenance/history/route.ts:207` — update [api/maintenance, server]

### moderation_queue — 14 ссылок в 6 файлах
- `app/api/cron/review-analysis/route.ts:42` — insert [api/cron, server]
- `app/api/moderation/queue/[id]/route.ts:76` — select+single [api/moderation, server]
- `app/api/moderation/queue/[id]/route.ts:93` — select+single+update [api/moderation, server]
- `app/api/moderation/queue/route.ts:57` — select [api/moderation, server]
- `app/api/moderation/report/route.ts:89` — select+single [api/moderation, server]
- `app/api/moderation/report/route.ts:124` — insert [api/moderation, server]
- `lib/content-moderation.ts:405` — insert+select+single [lib/content-moderation.ts, unknown]
- `lib/content-moderation.ts:537` — select [lib/content-moderation.ts, unknown]
- `lib/content-moderation.ts:538` — select [lib/content-moderation.ts, unknown]
- `lib/content-moderation.ts:539` — select [lib/content-moderation.ts, unknown]
- `lib/content-moderation.ts:540` — select [lib/content-moderation.ts, unknown]
- `lib/content-moderation.ts:541` — select [lib/content-moderation.ts, unknown]
- `lib/supabase/use-cms.ts:255` — select [lib/supabase, browser]
- `lib/supabase/use-cms.ts:525` — select+single+update [lib/supabase, browser]

### moderation_reports — 1 ссылок в 1 файлах
- `app/api/moderation/queue/route.ts:100` — select [api/moderation, server]

### moderation_rules — 6 ссылок в 3 файлах
- `app/api/moderation/rules/[id]/route.ts:58` — select+single [api/moderation, server]
- `app/api/moderation/rules/[id]/route.ts:91` — select+single+update [api/moderation, server]
- `app/api/moderation/rules/[id]/route.ts:139` — delete [api/moderation, server]
- `app/api/moderation/rules/route.ts:63` — select [api/moderation, server]
- `app/api/moderation/rules/route.ts:119` — insert+select+single [api/moderation, server]
- `lib/content-moderation.ts:305` — select [lib/content-moderation.ts, unknown]

### negotiation_messages — 1 ссылок в 1 файлах
- `app/api/negotiations/[id]/route.ts:165` — insert [api/negotiations, server]

### negotiation_revisions — 3 ссылок в 2 файлах
- `app/api/checkout/route.ts:542` — select+single [api/checkout, server]
- `app/api/negotiations/[id]/route.ts:129` — insert [api/negotiations, server]
- `app/api/negotiations/[id]/route.ts:224` — insert [api/negotiations, server]

### negotiations — 18 ссылок в 7 файлах
- `app/api/checkout/recover/route.ts:109` — select+single [api/checkout, server]
- `app/api/checkout/route.ts:260` — select+single [api/checkout, server]
- `app/api/checkout/route.ts:872` — update [api/checkout, server]
- `app/api/checkout/route.ts:1133` — select+single [api/checkout, server]
- `app/api/negotiations/[id]/route.ts:38` — select+single [api/negotiations, server]
- `app/api/negotiations/[id]/route.ts:93` — select+single [api/negotiations, server]
- `app/api/negotiations/[id]/route.ts:147` — select+single+update [api/negotiations, server]
- `app/api/negotiations/[id]/route.ts:202` — update [api/negotiations, server]
- `app/api/negotiations/[id]/route.ts:237` — select+single+update [api/negotiations, server]
- `app/api/negotiations/[id]/route.ts:258` — update [api/negotiations, server]
- `app/api/negotiations/[id]/route.ts:273` — select+single+update [api/negotiations, server]
- `app/api/negotiations/[id]/route.ts:292` — select+single+update [api/negotiations, server]
- `app/api/orders/[id]/cancel/route.ts:142` — update [api/orders, server]
- `app/api/orders/[id]/route.ts:281` — update [api/orders, server]
- `app/api/payment/webhook/route.ts:703` — single+update [api/payment, server]
- `app/api/payment/webhook/route.ts:821` — update [api/payment, server]
- `lib/personal-moments.ts:264` — select+single [lib/personal-moments.ts, server]
- `lib/personal-moments.ts:354` — select+update [lib/personal-moments.ts, server]

### notification_preferences — 6 ссылок в 4 файлах
- `app/api/cron/abandoned-cart/route.ts:129` — select+single [api/cron, server]
- `app/api/cron/expiring-bonuses/route.ts:99` — select+single [api/cron, server]
- `app/api/cron/weekly-digest/route.ts:92` — select [api/cron, server]
- `app/api/notifications/preferences/route.ts:59` — select+single [api/notifications, server]
- `app/api/notifications/preferences/route.ts:97` — insert+select+single [api/notifications, server]
- `app/api/notifications/preferences/route.ts:181` — select+single+upsert [api/notifications, server]

### notifications — 20 ссылок в 8 файлах
- `app/api/cron/user-reenagement/route.ts:55` — insert [api/cron, server]
- `app/api/notifications/list/route.ts:41` — select [api/notifications, server]
- `app/api/notifications/mark-read/route.ts:42` — select+update [api/notifications, server]
- `app/api/notifications/mark-read/route.ts:81` — select+update [api/notifications, server]
- `app/api/notifications/route.ts:42` — select [api/notifications, server]
- `app/api/notifications/route.ts:90` — update [api/notifications, server]
- `app/api/notifications/route.ts:100` — update [api/notifications, server]
- `app/api/notifications/route.ts:124` — delete [api/notifications, server]
- `app/api/notifications/route.ts:135` — delete [api/notifications, server]
- `app/api/notifications/send/route.ts:69` — select [api/notifications, server]
- `app/api/notifications/send/route.ts:184` — insert+select+single [api/notifications, server]
- `app/api/notifications/send/route.ts:215` — update [api/notifications, server]
- `app/api/notifications/send/route.ts:246` — update [api/notifications, server]
- `app/api/notifications/unread-count/route.ts:27` — select [api/notifications, server]
- `app/api/quotes/route.ts:153` — insert [api/quotes, server]
- `lib/notifications.ts:557` — select [lib/notifications.ts, unknown]
- `lib/notifications.ts:579` — insert+select+single [lib/notifications.ts, unknown]
- `lib/notifications.ts:627` — select+single [lib/notifications.ts, unknown]
- `lib/notifications.ts:658` — update [lib/notifications.ts, unknown]
- `lib/notifications.ts:666` — update [lib/notifications.ts, unknown]

### oauth_identity_links — 4 ссылок в 1 файлах
- `app/api/auth/oauth/[provider]/callback/route.ts:342` — select+single [api/auth, browser]
- `app/api/auth/oauth/[provider]/callback/route.ts:502` — insert [api/auth, browser]
- `app/api/auth/oauth/[provider]/callback/route.ts:511` — select+single [api/auth, browser]
- `app/api/auth/oauth/[provider]/callback/route.ts:522` — update [api/auth, browser]

### operator_escalations — 3 ссылок в 1 файлах
- `app/api/chat/auto-reply/route.ts:155` — insert [api/chat, server]
- `app/api/chat/auto-reply/route.ts:200` — insert [api/chat, server]
- `app/api/chat/auto-reply/route.ts:336` — insert [api/chat, server]

### ops_tasks — 11 ссылок в 5 файлах
- `app/api/ops/confectioner-today/route.ts:107` — sql-select [api/ops, server]
- `app/api/ops/confectioner-today/route.ts:118` — sql-select [api/ops, server]
- `app/api/ops/summary/route.ts:94` — sql-select [api/ops, server]
- `app/api/ops/tasks/[taskId]/route.ts:59` — sql-update [api/ops, server]
- `app/api/ops/tasks/[taskId]/route.ts:75` — sql-select [api/ops, server]
- `app/api/ops/tasks/route.ts:84` — sql-select [api/ops, server]
- `app/api/ops/tasks/route.ts:98` — sql-select [api/ops, server]
- `lib/ops/rules.ts:163` — sql-select [lib/ops, server]
- `lib/ops/rules.ts:192` — sql-insert [lib/ops, server]
- `lib/ops/rules.ts:235` — sql-update [lib/ops, server]
- `lib/ops/rules.ts:319` — sql-select [lib/ops, server]

### order_fraud_logs — 5 ссылок в 1 файлах
- `lib/anti-fraud.ts:132` — insert [lib/anti-fraud.ts, unknown]
- `lib/anti-fraud.ts:153` — select [lib/anti-fraud.ts, unknown]
- `lib/anti-fraud.ts:189` — select [lib/anti-fraud.ts, unknown]
- `lib/anti-fraud.ts:236` — select [lib/anti-fraud.ts, unknown]
- `lib/anti-fraud.ts:269` — select [lib/anti-fraud.ts, unknown]

### order_items — 17 ссылок в 13 файлах
- `app/api/b2b/orders/route.ts:92` — select [api/b2b, server]
- `app/api/b2b/orders/route.ts:318` — insert [api/b2b, server]
- `app/api/checkout/recover/route.ts:163` — select [api/checkout, server]
- `app/api/checkout/route.ts:850` — insert [api/checkout, server]
- `app/api/checkout/route.ts:1169` — select [api/checkout, server]
- `app/api/courier/available-orders/route.ts:90` — select [api/courier, server]
- `app/api/courier/deliveries/route.ts:104` — select [api/courier, server]
- `app/api/orders/route.ts:147` — select [api/orders, server]
- `app/api/orders/route.ts:590` — insert [api/orders, server]
- `app/api/recommendations/route.ts:70` — select [api/recommendations, server]
- `lib/chat-automation.ts:293` — select [lib/chat-automation.ts, unknown]
- `lib/ops/acceptance.ts:145` — sql-select [lib/ops, server]
- `lib/ops/breakdown.ts:164` — sql-select [lib/ops, server]
- `lib/ops/rules.ts:609` — sql-select [lib/ops, server]
- `lib/ops/write-off-validation.ts:129` — sql-select [lib/ops, server]
- `lib/personal-moments.ts:437` — select [lib/personal-moments.ts, server]
- `lib/personal-moments.ts:448` — insert [lib/personal-moments.ts, server]

### order_media — 8 ссылок в 4 файлах
- `app/api/order-media/[mediaId]/route.ts:58` — sql-select [api/order-media, server]
- `app/api/orders/[id]/media/route.ts:177` — sql-select [api/orders, server]
- `lib/ops/order-media.ts:119` — sql-insert [lib/ops, server]
- `lib/ops/order-media.ts:174` — sql-select [lib/ops, server]
- `lib/ops/order-media.ts:181` — sql-update [lib/ops, server]
- `lib/ops/order-media.ts:197` — sql-select [lib/ops, server]
- `lib/ops/order-media.ts:239` — sql-select [lib/ops, server]
- `lib/ops/risk-engine.ts:68` — sql-select [lib/ops, server]

### order_production — 9 ссылок в 7 файлах
- `app/api/ops/confectioner-today/route.ts:300` — sql-select [api/ops, server]
- `app/api/orders/[id]/assign/route.ts:293` — sql-insert [api/orders, server]
- `app/api/orders/[id]/production/complete/route.ts:69` — sql-update [api/orders, server]
- `app/api/orders/[id]/production/start/route.ts:78` — sql-update [api/orders, server]
- `lib/ops/production.ts:63` — sql-insert [lib/ops, server]
- `lib/ops/production.ts:202` — sql-select [lib/ops, server]
- `lib/ops/risk-engine.ts:68` — sql-select [lib/ops, server]
- `lib/ops/risk-engine.ts:216` — sql-insert [lib/ops, server]
- `lib/ops/rules.ts:779` — sql-select [lib/ops, server]

### order_production_checklist — 5 ссылок в 3 файлах
- `app/api/ops/confectioner-today/route.ts:327` — sql-select [api/ops, server]
- `lib/ops/production.ts:49` — sql-insert [lib/ops, server]
- `lib/ops/production.ts:78` — sql-select [lib/ops, server]
- `lib/ops/production.ts:109` — sql-update [lib/ops, server]
- `lib/ops/risk-engine.ts:68` — sql-select [lib/ops, server]

### order_status_history — 7 ссылок в 7 файлах
- `app/api/courier/assign/route.ts:176` — insert [api/courier, server]
- `app/api/orders/[id]/accept/route.ts:117` — insert [api/orders, server]
- `app/api/orders/[id]/cancel/route.ts:106` — insert [api/orders, server]
- `app/api/orders/[id]/route.ts:263` — insert [api/orders, server]
- `app/api/orders/[id]/timeline/route.ts:105` — sql-select [api/orders, server]
- `app/api/orders/route.ts:628` — insert [api/orders, server]
- `app/api/payment/webhook/route.ts:686` — insert [api/payment, server]

### order_tracking — 1 ссылок в 1 файлах
- `app/api/courier/location/route.ts:129` — insert [api/courier, server]

### orders — 113 ссылок в 62 файлах
- `app/api/admin/dashboard/route.ts:91` — select [api/admin/dashboard, server]
- `app/api/admin/dashboard/route.ts:105` — select [api/admin/dashboard, server]
- `app/api/admin/dashboard/route.ts:118` — select [api/admin/dashboard, server]
- `app/api/admin/payouts/route.ts:341` — update [api/admin/payouts, server]
- `app/api/admin/payouts/route.ts:436` — select+update [api/admin/payouts, server]
- `app/api/admin/payouts/route.ts:453` — select [api/admin/payouts, server]
- `app/api/admin/payouts/route.ts:509` — select+update [api/admin/payouts, server]
- `app/api/admin/users/route.ts:75` — select [api/admin/users, server]
- `app/api/b2b/orders/route.ts:66` — select [api/b2b, server]
- `app/api/b2b/orders/route.ts:281` — insert+select+single [api/b2b, server]
- `app/api/checkout/recover/route.ts:91` — select+single [api/checkout, server]
- `app/api/checkout/recover/route.ts:116` — select+single [api/checkout, server]
- `app/api/checkout/recover/route.ts:132` — sql-select [api/checkout, server]
- `app/api/checkout/route.ts:200` — select+single [api/checkout, server]
- `app/api/checkout/route.ts:765` — insert+select+single [api/checkout, server]
- `app/api/checkout/route.ts:830` — select [api/checkout, server]
- `app/api/checkout/route.ts:861` — delete [api/checkout, server]
- `app/api/checkout/route.ts:1139` — select+single [api/checkout, server]
- `app/api/confectioner/calendar-feed.ics/route.ts:107` — select [api/confectioner, server]
- `app/api/confectioner/calendar-feed/route.ts:63` — select [api/confectioner, server]
- `app/api/confectioner/customer-insights/route.ts:100` — select [api/confectioner, server]
- `app/api/confectioner/direct-payments/route.ts:57` — select [api/confectioner, server]
- `app/api/confectioner/predictions/route.ts:134` — select [api/confectioner, server]
- `app/api/confectioner/recipe-stats/route.ts:185` — select [api/confectioner, server]
- `app/api/courier/assign/route.ts:70` — select+single [api/courier, server]
- `app/api/courier/assign/route.ts:159` — update [api/courier, server]
- `app/api/courier/available-orders/route.ts:50` — select [api/courier, server]
- `app/api/courier/dashboard/route.ts:98` — select [api/courier, server]
- `app/api/courier/dashboard/route.ts:201` — select [api/courier, server]
- `app/api/courier/deliveries/route.ts:65` — select [api/courier, server]
- `app/api/courier/location/route.ts:117` — select+single [api/courier, server]
- `app/api/crm/customers/[id]/route.ts:105` — select [api/crm, server]
- `app/api/cron/abandoned-cart/route.ts:119` — select [api/cron, server]
- `app/api/cron/escrow-release/route.ts:131` — select+update [api/cron, server]
- `app/api/cron/escrow-release/route.ts:198` — select [api/cron, server]
- `app/api/cron/payment-reminders/route.ts:55` — select [api/cron, server]
- `app/api/cron/subscriptions/route.ts:103` — insert+select+single [api/cron, server]
- `app/api/cron/user-reenagement/route.ts:22` — select [api/cron, server]
- `app/api/franchisee/stats/route.ts:28` — select [api/franchisee, server]
- `app/api/franchisee/stats/route.ts:30` — select [api/franchisee, server]
- `app/api/loyalty/history/route.ts:31` — select [api/loyalty, server]
- `app/api/loyalty/redeem/route.ts:26` — select+single [api/loyalty, server]
- `app/api/loyalty/redeem/route.ts:48` — update [api/loyalty, server]
- `app/api/ops/confectioner-today/route.ts:144` — sql-select [api/ops, server]
- `app/api/ops/confectioner-today/route.ts:161` — sql-select [api/ops, server]
- `app/api/ops/confectioner-today/route.ts:224` — sql-select [api/ops, server]
- `app/api/ops/confectioner-today/route.ts:300` — sql-select [api/ops, server]
- `app/api/ops/summary/route.ts:56` — sql-select [api/ops, server]
- `app/api/order-media/[mediaId]/route.ts:58` — sql-select [api/order-media, server]
- `app/api/orders/[id]/accept/route.ts:43` — select+single [api/orders, server]
- `app/api/orders/[id]/accept/route.ts:97` — select+update [api/orders, server]
- `app/api/orders/[id]/assign/route.ts:110` — sql-update [api/orders, server]
- `app/api/orders/[id]/assign/route.ts:260` — sql-update [api/orders, server]
- `app/api/orders/[id]/cancel/route.ts:40` — select+single [api/orders, server]
- `app/api/orders/[id]/cancel/route.ts:77` — select+update [api/orders, server]
- `app/api/orders/[id]/cancel/route.ts:178` — update [api/orders, server]
- `app/api/orders/[id]/complete/route.ts:92` — sql-update [api/orders, server]
- `app/api/orders/[id]/direct-payment/route.ts:47` — select+single [api/orders, server]
- `app/api/orders/[id]/direct-payment/route.ts:113` — select+single [api/orders, server]
- `app/api/orders/[id]/direct-payment/route.ts:161` — update [api/orders, server]
- `app/api/orders/[id]/direct-payment/route.ts:265` — update [api/orders, server]
- `app/api/orders/[id]/reassign/route.ts:126` — sql-update [api/orders, server]
- `app/api/orders/[id]/repeat/route.ts:72` — select+single [api/orders, server]
- `app/api/orders/[id]/route.ts:66` — select+single [api/orders, server]
- `app/api/orders/[id]/route.ts:233` — select+update [api/orders, server]
- `app/api/orders/[id]/route.ts:410` — select+single [api/orders, server]
- `app/api/orders/route.ts:106` — select [api/orders, server]
- `app/api/orders/route.ts:509` — insert+select+single [api/orders, server]
- `app/api/orders/route.ts:616` — update [api/orders, server]
- `app/api/payment/create/route.ts:64` — select+single [api/payment, server]
- `app/api/payment/create/route.ts:234` — update [api/payment, server]
- `app/api/payment/mock-confirm/route.ts:64` — select+single [api/payment, server]
- `app/api/payment/refund/route.ts:62` — select+single [api/payment, server]
- `app/api/payment/refund/route.ts:95` — select [api/payment, server]
- `app/api/payment/refund/route.ts:124` — select [api/payment, server]
- `app/api/payment/refund/route.ts:217` — select+single [api/payment, server]
- `app/api/payment/refund/route.ts:569` — update [api/payment, server]
- `app/api/payment/webhook/route.ts:265` — select+single [api/payment, server]
- `app/api/payment/webhook/route.ts:344` — select+update [api/payment, server]
- `app/api/payment/webhook/route.ts:670` — select+update [api/payment, server]
- `app/api/payment/webhook/route.ts:791` — update [api/payment, server]
- `app/api/payouts/request/route.ts:300` — select [api/payouts, server]
- `app/api/payouts/request/route.ts:410` — select+update [api/payouts, server]
- `app/api/payouts/request/route.ts:458` — update [api/payouts, server]
- `app/api/production/batches/route.ts:96` — select+single [api/production, server]
- `app/api/recipes/marketplace/[id]/purchase/route.ts:130` — insert+select+single [api/recipes, server]
- `app/api/recommendations/route.ts:56` — select [api/recommendations, server]
- `app/api/reviews/route.ts:210` — select+single [api/reviews, server]
- `app/api/telegram/webhook/route.ts:335` — select [api/telegram, server]
- `app/api/telegram/webhook/route.ts:381` — select+single [api/telegram, server]
- `app/api/telegram/webhook/route.ts:478` — select [api/telegram, server]
- `lib/chat-automation.ts:431` — select+single [lib/chat-automation.ts, unknown]
- `lib/chat-automation.ts:482` — select+single [lib/chat-automation.ts, unknown]
- `lib/chat-rooms.ts:265` — select+single [lib/chat-rooms.ts, server]
- `lib/cleanup.ts:307` — select [lib/cleanup.ts, unknown]
- `lib/db.ts:32` — select [lib/db.ts, server]
- `lib/loyalty.ts:390` — select [lib/loyalty.ts, unknown]
- `lib/ops/acceptance.ts:145` — sql-select [lib/ops, server]
- `lib/ops/breakdown.ts:164` — sql-select [lib/ops, server]
- `lib/ops/order-access.ts:35` — sql-select [lib/ops, server]
- `lib/ops/risk-engine.ts:68` — sql-select [lib/ops, server]
- `lib/ops/rules.ts:274` — sql-select [lib/ops, server]
- `lib/ops/rules.ts:345` — sql-select [lib/ops, server]
- `lib/ops/rules.ts:539` — sql-select [lib/ops, server]
- `lib/ops/rules.ts:609` — sql-select [lib/ops, server]
- `lib/ops/rules.ts:779` — sql-select [lib/ops, server]
- `lib/ops/write-off-validation.ts:91` — sql-select [lib/ops, server]
- `lib/personal-moments.ts:174` — sql-update [lib/personal-moments.ts, server]
- `lib/personal-moments.ts:235` — sql-select [lib/personal-moments.ts, server]
- `lib/promo-codes.ts:159` — select [lib/promo-codes.ts, unknown]
- `lib/promo-codes.ts:243` — update [lib/promo-codes.ts, unknown]
- `lib/supabase/use-marketplace.ts:392` — select [lib/supabase, browser]
- `lib/supabase/use-marketplace.ts:414` — select+single [lib/supabase, browser]

### organization_verifications — 6 ссылок в 4 файлах
- `app/api/moderator/queue/route.ts:226` — select [api/moderator, server]
- `app/api/organization/history/route.ts:55` — select [api/organization, server]
- `lib/cleanup.ts:447` — select [lib/cleanup.ts, unknown]
- `lib/dadata.ts:359` — insert+select+single [lib/dadata.ts, unknown]
- `lib/dadata.ts:469` — select+single [lib/dadata.ts, unknown]
- `lib/dadata.ts:508` — select+single [lib/dadata.ts, unknown]

### password_reset_tokens — 4 ссылок в 1 файлах
- `lib/auth-reset.ts:55` — update [lib/auth-reset.ts, server]
- `lib/auth-reset.ts:68` — insert [lib/auth-reset.ts, server]
- `lib/auth-reset.ts:90` — select+single [lib/auth-reset.ts, server]
- `lib/auth-reset.ts:110` — select+update [lib/auth-reset.ts, server]

### payment_settings_history — 2 ссылок в 1 файлах
- `lib/payment-methods.ts:148` — insert [lib/payment-methods.ts, server]
- `lib/payment-methods.ts:161` — select [lib/payment-methods.ts, server]

### payments — 30 ссылок в 11 файлах
- `app/api/checkout/recover/route.ts:167` — select [api/checkout, server]
- `app/api/checkout/route.ts:1013` — insert+select+single [api/checkout, server]
- `app/api/checkout/route.ts:1173` — select [api/checkout, server]
- `app/api/orders/[id]/cancel/route.ts:154` — select+single [api/orders, server]
- `app/api/orders/[id]/cancel/route.ts:173` — update [api/orders, server]
- `app/api/payment/create/route.ts:97` — select [api/payment, server]
- `app/api/payment/create/route.ts:120` — select+single [api/payment, server]
- `app/api/payment/create/route.ts:129` — update [api/payment, server]
- `app/api/payment/create/route.ts:143` — insert [api/payment, server]
- `app/api/payment/create/route.ts:189` — select+single [api/payment, server]
- `app/api/payment/create/route.ts:200` — upsert [api/payment, server]
- `app/api/payment/mock-confirm/route.ts:87` — select+single [api/payment, server]
- `app/api/payment/mock-confirm/route.ts:110` — update [api/payment, server]
- `app/api/payment/refund/route.ts:83` — select+single [api/payment, server]
- `app/api/payment/refund/route.ts:208` — select+single [api/payment, server]
- `app/api/payment/refund/route.ts:427` — update [api/payment, server]
- `app/api/payment/refund/route.ts:448` — update [api/payment, server]
- `app/api/payment/refund/route.ts:479` — update [api/payment, server]
- `app/api/payment/refund/route.ts:565` — update [api/payment, server]
- `app/api/payment/webhook/route.ts:189` — select+single [api/payment, server]
- `app/api/payment/webhook/route.ts:205` — select+single [api/payment, server]
- `app/api/payment/webhook/route.ts:324` — update [api/payment, server]
- `app/api/payment/webhook/route.ts:388` — select+single [api/payment, server]
- `app/api/payment/webhook/route.ts:396` — insert+select+single [api/payment, server]
- `app/api/payment/webhook/route.ts:648` — update [api/payment, server]
- `app/api/recipes/[id]/versions/route.ts:68` — select+single [api/recipes, server]
- `app/api/recipes/marketplace/[id]/purchase/route.ts:109` — select+single [api/recipes, server]
- `app/api/recipes/marketplace/[id]/purchase/route.ts:186` — upsert [api/recipes, server]
- `app/api/recipes/purchases/route.ts:85` — select [api/recipes, server]
- `lib/recipes/access-resolver.ts:125` — select+single [lib/recipes, server]

### payout_requests — 7 ссылок в 2 файлах
- `app/api/admin/payouts/route.ts:98` — select [api/admin/payouts, server]
- `app/api/admin/payouts/route.ts:207` — insert+select+single [api/admin/payouts, server]
- `app/api/admin/payouts/route.ts:237` — select+single+update [api/admin/payouts, server]
- `app/api/admin/payouts/route.ts:565` — select+single [api/admin/payouts, server]
- `app/api/payouts/request/route.ts:363` — insert+select+single [api/payouts, server]
- `app/api/payouts/request/route.ts:394` — update [api/payouts, server]
- `app/api/payouts/request/route.ts:437` — select+update [api/payouts, server]

### payouts — 1 ссылок в 1 файлах
- `app/api/admin/dashboard/route.ts:97` — select [api/admin/dashboard, server]

### permissions — 1 ссылок в 1 файлах
- `lib/supabase/use-rbac.ts:29` — select [lib/supabase, browser]

### price_inquiries — 5 ссылок в 3 файлах
- `app/api/tenders/[id]/bid/route.ts:107` — select+single [api/tenders, server]
- `app/api/tenders/[id]/bid/route.ts:145` — update [api/tenders, server]
- `app/api/tenders/[id]/route.ts:19` — select+single [api/tenders, server]
- `app/api/tenders/route.ts:54` — select [api/tenders, server]
- `app/api/tenders/route.ts:130` — insert+select+single [api/tenders, server]

### product_categories — 11 ссылок в 7 файлах
- `app/api/catalog/categories/route.ts:63` — select [api/catalog, server]
- `app/api/products/route.ts:210` — select [api/products, server]
- `app/api/products/route.ts:597` — select+single [api/products, server]
- `app/api/products/route.ts:748` — select+single [api/products, server]
- `app/api/visual-search/route.ts:185` — select [api/visual-search, server]
- `lib/ops/acceptance.ts:145` — sql-select [lib/ops, server]
- `lib/ops/acceptance.ts:260` — sql-select [lib/ops, server]
- `lib/ops/snapshot.ts:377` — sql-select [lib/ops, server]
- `lib/server/recommendation-data.ts:93` — select [lib/server, server]
- `lib/supabase/use-marketplace.ts:181` — select [lib/supabase, browser]
- `lib/supabase/use-marketplace.ts:211` — select+single [lib/supabase, browser]

### product_favorites — 10 ссылок в 3 файлах
- `app/api/recommendations/route.ts:35` — select [api/recommendations, server]
- `app/api/wishlist/route.ts:41` — select [api/wishlist, server]
- `app/api/wishlist/route.ts:137` — select+single [api/wishlist, server]
- `app/api/wishlist/route.ts:145` — delete [api/wishlist, server]
- `app/api/wishlist/route.ts:156` — insert [api/wishlist, server]
- `app/api/wishlist/route.ts:188` — delete [api/wishlist, server]
- `lib/supabase/use-marketplace.ts:342` — select [lib/supabase, browser]
- `lib/supabase/use-marketplace.ts:552` — select+single [lib/supabase, browser]
- `lib/supabase/use-marketplace.ts:561` — delete [lib/supabase, browser]
- `lib/supabase/use-marketplace.ts:569` — insert [lib/supabase, browser]

### product_images — 3 ссылок в 3 файлах
- `app/api/products/[id]/route.ts:161` — select [api/products, server]
- `app/api/products/route.ts:281` — select [api/products, server]
- `app/api/wishlist/route.ts:69` — select [api/wishlist, server]

### product_media — 17 ссылок в 8 файлах
- `app/api/admin/product-media/route.ts:100` — select [api/admin/product-media, server]
- `app/api/admin/product-media/route.ts:118` — sql-select [api/admin/product-media, server]
- `app/api/admin/product-media/route.ts:121` — sql-select [api/admin/product-media, server]
- `app/api/product-media/[mediaId]/route.ts:55` — sql-select [api/product-media, server]
- `app/api/products/[id]/completeness/route.ts:142` — sql-select [api/products, server]
- `app/api/products/[id]/media/[mediaId]/route.ts:66` — sql-select [api/products, server]
- `app/api/products/[id]/media/[mediaId]/route.ts:127` — sql-update [api/products, server]
- `app/api/products/[id]/media/[mediaId]/route.ts:151` — sql-update [api/products, server]
- `app/api/products/[id]/media/[mediaId]/route.ts:161` — sql-update [api/products, server]
- `app/api/products/[id]/media/[mediaId]/route.ts:187` — sql-update [api/products, server]
- `app/api/products/[id]/media/route.ts:244` — sql-select [api/products, server]
- `app/api/products/[id]/media/route.ts:261` — sql-select [api/products, server]
- `app/api/products/[id]/media/route.ts:271` — sql-select [api/products, server]
- `app/api/products/[id]/media/route.ts:296` — sql-insert [api/products, server]
- `app/api/products/[id]/route.ts:124` — select [api/products, server]
- `app/api/products/route.ts:294` — select [api/products, server]
- `lib/ops/rules.ts:397` — sql-select [lib/ops, server]

### product_price_history — 5 ссылок в 4 файлах
- `app/api/admin/price-history/correct/route.ts:140` — sql-select [api/admin/price-history, server]
- `app/api/confectioner/products/[id]/cost-analysis/route.ts:122` — sql-select [api/confectioner, server]
- `app/api/confectioner/products/[id]/price-history/route.ts:97` — sql-select [api/confectioner, server]
- `app/api/confectioner/products/[id]/price-history/route.ts:105` — sql-select [api/confectioner, server]
- `app/api/confectioner/products/[id]/price/route.ts:266` — sql-select [api/confectioner, server]

### product_reviews — 9 ссылок в 4 файлах
- `app/api/cron/review-analysis/route.ts:19` — select [api/cron, server]
- `app/api/products/[id]/route.ts:185` — select [api/products, server]
- `app/api/reviews/route.ts:49` — select [api/reviews, server]
- `app/api/reviews/route.ts:78` — select [api/reviews, server]
- `app/api/reviews/route.ts:243` — select+single [api/reviews, server]
- `app/api/reviews/route.ts:257` — select+single [api/reviews, server]
- `app/api/reviews/route.ts:273` — insert+select+single [api/reviews, server]
- `lib/supabase/use-marketplace.ts:319` — select [lib/supabase, browser]
- `lib/supabase/use-marketplace.ts:705` — insert+select+single [lib/supabase, browser]

### product_slices — 6 ссылок в 4 файлах
- `app/api/products/[id]/route.ts:174` — select [api/products, server]
- `app/api/products/[id]/slice-3d-config/route.ts:127` — select [api/products, server]
- `app/api/products/[id]/slices/route.ts:85` — select [api/products, server]
- `app/api/products/[id]/slices/route.ts:151` — insert+select+single [api/products, server]
- `app/api/products/[id]/slices/route.ts:193` — delete+select+single [api/products, server]
- `app/api/products/route.ts:316` — select [api/products, server]

### products — 48 ссылок в 32 файлах
- `app/api/ai-cake-finder/route.ts:201` — select [api/ai-cake-finder, server]
- `app/api/ai/ask/route.ts:202` — select+single [api/ai, server]
- `app/api/ai/compare/route.ts:135` — select [api/ai, server]
- `app/api/b2b/orders/route.ts:218` — select+single [api/b2b, server]
- `app/api/cart/route.ts:53` — select [api/cart, server]
- `app/api/cart/route.ts:120` — select [api/cart, server]
- `app/api/catalog/categories/route.ts:66` — select [api/catalog, server]
- `app/api/checkout/route.ts:339` — select [api/checkout, server]
- `app/api/cron/abandoned-cart/route.ts:76` — select [api/cron, server]
- `app/api/cron/weekly-digest/route.ts:61` — select [api/cron, server]
- `app/api/orders/[id]/repeat/route.ts:111` — select [api/orders, server]
- `app/api/orders/route.ts:356` — select+single [api/orders, server]
- `app/api/orders/route.ts:416` — select+single [api/orders, server]
- `app/api/pricing/regional/route.ts:31` — select [api/pricing, server]
- `app/api/product-media/[mediaId]/route.ts:55` — sql-select [api/product-media, server]
- `app/api/products/[id]/completeness/route.ts:105` — sql-select [api/products, server]
- `app/api/products/[id]/route.ts:80` — select+single [api/products, server]
- `app/api/products/[id]/route.ts:303` — select+single [api/products, server]
- `app/api/products/[id]/route.ts:389` — select+single [api/products, server]
- `app/api/products/[id]/route.ts:400` — select+single+update [api/products, server]
- `app/api/products/[id]/slice-3d-config/route.ts:122` — select+single [api/products, server]
- `app/api/products/[id]/slices/route.ts:61` — select+single [api/products, server]
- `app/api/products/ai-photo/route.ts:82` — select+single [api/products, server]
- `app/api/products/ai-photo/route.ts:101` — update [api/products, server]
- `app/api/products/route.ts:374` — select [api/products, server]
- `app/api/products/route.ts:449` — select [api/products, server]
- `app/api/products/route.ts:454` — select [api/products, server]
- `app/api/products/route.ts:638` — insert+select+single [api/products, server]
- `app/api/products/route.ts:763` — insert+select+single [api/products, server]
- `app/api/products/route.ts:898` — delete [api/products, server]
- `app/api/reviews/route.ts:101` — select [api/reviews, server]
- `app/api/telegram/webapp/route.ts:101` — select [api/telegram, server]
- `app/api/telegram/webhook/route.ts:479` — select [api/telegram, server]
- `app/api/visual-search/route.ts:197` — select [api/visual-search, server]
- `app/api/visual-search/route.ts:219` — select [api/visual-search, server]
- `app/api/wishlist/route.ts:128` — select+single [api/wishlist, server]
- `lib/meilisearch.ts:295` — select [lib/meilisearch.ts, unknown]
- `lib/ops/acceptance.ts:145` — sql-select [lib/ops, server]
- `lib/ops/acceptance.ts:260` — sql-select [lib/ops, server]
- `lib/ops/breakdown.ts:164` — sql-select [lib/ops, server]
- `lib/ops/snapshot.ts:377` — sql-select [lib/ops, server]
- `lib/product-media/http.ts:59` — select+single [lib/product-media, server]
- `lib/product-slices-access.ts:35` — select+single [lib/product-slices-access.ts, server]
- `lib/server/recommendation-data.ts:89` — select [lib/server, server]
- `lib/server/recommendation-data.ts:143` — select [lib/server, server]
- `lib/server/recommendation-data.ts:157` — select [lib/server, server]
- `lib/supabase/use-marketplace.ts:199` — select [lib/supabase, browser]
- `lib/supabase/use-marketplace.ts:274` — select+single [lib/supabase, browser]

### profiles — 112 ссылок в 70 файлах
- `app/api/admin/confectioners/pending/route.ts:103` — select [api/admin/confectioners, server]
- `app/api/admin/dashboard/route.ts:86` — select [api/admin/dashboard, server]
- `app/api/admin/dashboard/route.ts:88` — select [api/admin/dashboard, server]
- `app/api/admin/dashboard/route.ts:114` — select [api/admin/dashboard, server]
- `app/api/admin/payment-methods/route.ts:49` — select [api/admin/payment-methods, server]
- `app/api/admin/payouts/route.ts:118` — select [api/admin/payouts, server]
- `app/api/admin/suppliers/route.ts:79` — select [api/admin/suppliers, server]
- `app/api/admin/users/route.ts:99` — select [api/admin/users, server]
- `app/api/admin/users/route.ts:164` — select+single [api/admin/users, server]
- `app/api/admin/users/route.ts:200` — update [api/admin/users, server]
- `app/api/admin/users/route.ts:211` — update [api/admin/users, server]
- `app/api/admin/users/route.ts:242` — select+single [api/admin/users, server]
- `app/api/admin/users/route.ts:255` — update [api/admin/users, server]
- `app/api/auth/2fa/disable/route.ts:55` — select+single [api/auth, server]
- `app/api/auth/2fa/disable/route.ts:92` — update [api/auth, server]
- `app/api/auth/2fa/disable/route.ts:108` — update [api/auth, server]
- `app/api/auth/2fa/login-verify/route.ts:138` — select+single [api/auth, server]
- `app/api/auth/2fa/setup/route.ts:47` — select+single [api/auth, server]
- `app/api/auth/2fa/setup/route.ts:69` — update [api/auth, server]
- `app/api/auth/2fa/verify/route.ts:57` — select+single [api/auth, server]
- `app/api/auth/2fa/verify/route.ts:94` — update [api/auth, server]
- `app/api/auth/forgot-password/route.ts:75` — select+single [api/auth, server]
- `app/api/auth/login/route.ts:118` — select+single [api/auth, server]
- `app/api/auth/login/route.ts:317` — update [api/auth, server]
- `app/api/auth/oauth/[provider]/callback/route.ts:373` — select+single [api/auth, browser]
- `app/api/auth/oauth/[provider]/callback/route.ts:426` — upsert [api/auth, browser]
- `app/api/auth/oauth/[provider]/callback/route.ts:442` — select+single [api/auth, browser]
- `app/api/auth/refresh/route.ts:68` — select+single [api/auth, server]
- `app/api/auth/register/route.ts:191` — select+single [api/auth, server]
- `app/api/auth/register/route.ts:204` — select+single [api/auth, server]
- `app/api/auth/register/route.ts:361` — select+single+upsert [api/auth, server]
- `app/api/auth/register/route.ts:413` — delete [api/auth, server]
- `app/api/auth/register/route.ts:479` — delete [api/auth, server]
- `app/api/auth/reset-password/route.ts:68` — select+single [api/auth, server]
- `app/api/auth/reset-password/route.ts:93` — update [api/auth, server]
- `app/api/auth/session/route.ts:52` — select+single [api/auth, server]
- `app/api/auth/session/route.ts:150` — select+single [api/auth, server]
- `app/api/chat/auto-reply/route.ts:149` — select+single [api/chat, server]
- `app/api/chat/auto-reply/route.ts:194` — select+single [api/chat, server]
- `app/api/chat/auto-reply/route.ts:330` — select+single [api/chat, server]
- `app/api/chat/rooms/route.ts:177` — select [api/chat, server]
- `app/api/confectioner/calendar-feed.ics/route.ts:137` — select+single [api/confectioner, server]
- `app/api/confectioner/customer-insights/route.ts:146` — select+single [api/confectioner, server]
- `app/api/confectioner/resubmit/route.ts:180` — select+single [api/confectioner, server]
- `app/api/courier/available-orders/route.ts:94` — select [api/courier, server]
- `app/api/courier/dashboard/route.ts:174` — select [api/courier, server]
- `app/api/courier/dashboard/route.ts:214` — select [api/courier, server]
- `app/api/courier/deliveries/route.ts:108` — select [api/courier, server]
- `app/api/crm/customers/[id]/route.ts:91` — select+single [api/crm, server]
- `app/api/cron/abandoned-cart/route.ts:109` — select+single [api/cron, server]
- `app/api/cron/expiring-bonuses/route.ts:89` — select+single [api/cron, server]
- `app/api/cron/holiday-reminders/route.ts:151` — select [api/cron, server]
- `app/api/cron/user-reenagement/route.ts:38` — select [api/cron, server]
- `app/api/cron/weekly-digest/route.ts:80` — select [api/cron, server]
- `app/api/cron/weekly-digest/route.ts:124` — select [api/cron, server]
- `app/api/email/inbound/route.ts:265` — select+single [api/email, server]
- `app/api/gamification/challenges/[id]/claim/route.ts:60` — select+single [api/gamification, server]
- `app/api/gamification/challenges/[id]/claim/route.ts:66` — update [api/gamification, server]
- `app/api/loyalty/history/route.ts:25` — select+single [api/loyalty, server]
- `app/api/moderation/queue/[id]/route.ts:117` — select+single [api/moderation, server]
- `app/api/notifications/preferences/route.ts:198` — select+single [api/notifications, server]
- `app/api/notifications/preferences/route.ts:207` — update [api/notifications, server]
- `app/api/operator/messages/route.ts:108` — select+single [api/operator, server]
- `app/api/ops/summary/route.ts:56` — sql-select [api/ops, server]
- `app/api/orders/route.ts:227` — select [api/orders, server]
- `app/api/orders/route.ts:760` — select+single [api/orders, server]
- `app/api/organization/cron-recheck/route.ts:32` — update [api/organization, unknown]
- `app/api/organization/history/route.ts:73` — select [api/organization, server]
- `app/api/payment/webhook/route.ts:503` — select+single [api/payment, server]
- `app/api/payouts/request/route.ts:211` — select+single [api/payouts, server]
- `app/api/products/[id]/route.ts:196` — select [api/products, server]
- `app/api/products/route.ts:579` — sql-select [api/products, server]
- `app/api/profile/avatar/route.ts:88` — update [api/profile, server]
- `app/api/profile/delete/route.ts:43` — update [api/profile, server]
- `app/api/profile/email/route.ts:43` — select+single [api/profile, server]
- `app/api/profile/email/route.ts:64` — select+single [api/profile, server]
- `app/api/profile/email/route.ts:76` — update [api/profile, server]
- `app/api/profile/password/route.ts:46` — select+single [api/profile, server]
- `app/api/profile/password/route.ts:69` — update [api/profile, server]
- `app/api/profile/route.ts:36` — select+single [api/profile, server]
- `app/api/profile/route.ts:107` — select+single+update [api/profile, server]
- `app/api/recipes/[id]/publish/route.ts:69` — select+single [api/recipes, server]
- `app/api/reviews/route.ts:98` — select [api/reviews, server]
- `app/api/services/[id]/route.ts:54` — select+single [api/services, server]
- `app/api/services/route.ts:88` — select [api/services, server]
- `app/api/supplier/orders/route.ts:49` — select [api/supplier, server]
- `app/api/team/members/route.ts:37` — select [api/team, server]
- `app/api/telegram/webhook/route.ts:477` — select [api/telegram, server]
- `components/layout/supabase-auth-sync.tsx:44` — select+single [components/layout, browser]
- `lib/auth.ts:285` — select+single [lib/auth.ts, server]
- `lib/chat-automation.ts:72` — select+single [lib/chat-automation.ts, unknown]
- `lib/chat-automation.ts:95` — select+single [lib/chat-automation.ts, unknown]
- `lib/chat-automation.ts:110` — insert+select+single [lib/chat-automation.ts, unknown]
- `lib/chat-rooms.ts:194` — select [lib/chat-rooms.ts, server]
- `lib/dadata.ts:406` — update [lib/dadata.ts, unknown]
- `lib/dadata.ts:494` — select [lib/dadata.ts, unknown]
- `lib/db.ts:15` — select [lib/db.ts, server]
- `lib/diagnostics/incidents.ts:148` — sql-select [lib/diagnostics, server]
- `lib/email-confectioner.ts:195` — select+single [lib/email-confectioner.ts, unknown]
- `lib/loyalty.ts:175` — select+single [lib/loyalty.ts, unknown]
- `lib/loyalty.ts:246` — select+single [lib/loyalty.ts, unknown]
- `lib/loyalty.ts:338` — select+single [lib/loyalty.ts, unknown]
- `lib/loyalty.ts:379` — select+single [lib/loyalty.ts, unknown]
- `lib/loyalty.ts:407` — update [lib/loyalty.ts, unknown]
- `lib/notifications.ts:492` — select+single [lib/notifications.ts, unknown]
- `lib/organization-gate.ts:192` — select+single [lib/organization-gate.ts, unknown]
- `lib/prisma-safe-select.ts:5` — select [lib/prisma-safe-select.ts, unknown]
- `lib/prisma-safe-select.ts:14` — select [lib/prisma-safe-select.ts, unknown]
- `lib/supabase/use-auth.ts:48` — select+single [lib/supabase, browser]
- `lib/supabase/use-auth.ts:85` — select+single [lib/supabase, browser]
- `lib/supabase/use-auth.ts:348` — select+single+update [lib/supabase, browser]
- `lib/supabase/use-auth.ts:395` — update [lib/supabase, browser]

### promo_code_usages — 2 ссылок в 1 файлах
- `lib/promo-codes.ts:148` — select [lib/promo-codes.ts, unknown]
- `lib/promo-codes.ts:273` — insert [lib/promo-codes.ts, unknown]

### promo_codes — 11 ссылок в 3 файлах
- `app/api/orders/route.ts:639` — select+single [api/orders, server]
- `app/api/orders/route.ts:645` — update [api/orders, server]
- `app/api/orders/route.ts:661` — select+single [api/orders, server]
- `app/api/orders/route.ts:667` — update [api/orders, server]
- `lib/promo-codes.ts:101` — select+single [lib/promo-codes.ts, unknown]
- `lib/promo-codes.ts:261` — update [lib/promo-codes.ts, unknown]
- `lib/promo-codes.ts:293` — select+single [lib/promo-codes.ts, unknown]
- `lib/promo-codes.ts:310` — update [lib/promo-codes.ts, unknown]
- `lib/supabase/use-cms.ts:238` — select [lib/supabase, browser]
- `lib/supabase/use-cms.ts:435` — insert+select+single [lib/supabase, browser]
- `lib/supabase/use-cms.ts:455` — select+single [lib/supabase, browser]

### promotions — 2 ссылок в 2 файлах
- `app/api/cron/weekly-digest/route.ts:67` — select [api/cron, server]
- `app/api/promotions/route.ts:18` — select [api/promotions, server]

### purchase_draft_items — 5 ссылок в 4 файлах
- `app/api/ops/confectioner-today/route.ts:205` — sql-select [api/ops, server]
- `app/api/orders/[id]/purchase-draft/route.ts:153` — sql-insert [api/orders, server]
- `lib/ops/acceptance.ts:316` — sql-select [lib/ops, server]
- `lib/ops/rules.ts:515` — sql-update [lib/ops, server]
- `lib/ops/rules.ts:522` — sql-insert [lib/ops, server]

### purchase_drafts — 7 ссылок в 5 файлах
- `app/api/ops/confectioner-today/route.ts:205` — sql-select [api/ops, server]
- `app/api/orders/[id]/purchase-draft/route.ts:129` — sql-insert [api/orders, server]
- `app/api/purchase-drafts/[id]/route.ts:64` — sql-select [api/purchase-drafts, server]
- `app/api/purchase-drafts/[id]/route.ts:82` — sql-update [api/purchase-drafts, server]
- `lib/ops/acceptance.ts:316` — sql-select [lib/ops, server]
- `lib/ops/rules.ts:487` — sql-select [lib/ops, server]
- `lib/ops/rules.ts:496` — sql-insert [lib/ops, server]

### purchase_orders — 3 ссылок в 3 файлах
- `app/api/purchase-orders/[id]/route.ts:36` — select+single [api/purchase-orders, server]
- `app/api/purchase-orders/route.ts:108` — select [api/purchase-orders, server]
- `app/api/supplier/orders/route.ts:26` — select [api/supplier, server]

### push_subscriptions — 9 ссылок в 4 файлах
- `app/api/notifications/push-subscribe/route.ts:63` — select+single [api/notifications, server]
- `app/api/notifications/push-subscribe/route.ts:77` — select+single+upsert [api/notifications, server]
- `app/api/notifications/push-subscribe/route.ts:131` — delete [api/notifications, server]
- `app/api/notifications/send/route.ts:209` — select [api/notifications, server]
- `app/api/notifications/subscribe/route.ts:71` — select+single [api/notifications, server]
- `app/api/notifications/subscribe/route.ts:85` — upsert [api/notifications, server]
- `app/api/notifications/subscribe/route.ts:127` — delete [api/notifications, server]
- `lib/notifications.ts:694` — select [lib/notifications.ts, unknown]
- `lib/notifications.ts:749` — delete [lib/notifications.ts, unknown]

### quote_requests — 4 ссылок в 2 файлах
- `app/api/quotes/[id]/respond/route.ts:63` — select+single [api/quotes, server]
- `app/api/quotes/route.ts:111` — insert+select+single [api/quotes, server]
- `app/api/quotes/route.ts:190` — select [api/quotes, server]
- `app/api/quotes/route.ts:219` — select [api/quotes, server]

### recipe_acceptances — 6 ссылок в 4 файлах
- `app/api/confectioner/recipe-acceptances/route.ts:39` — select [api/confectioner, server]
- `app/api/confectioner/recipe-acceptances/route.ts:112` — select+single+update [api/confectioner, server]
- `app/api/confectioner/recipe-stats/route.ts:113` — select [api/confectioner, server]
- `app/api/recipes/[id]/accept/route.ts:125` — select+single [api/recipes, server]
- `app/api/recipes/[id]/accept/route.ts:141` — insert+select+single [api/recipes, server]
- `app/api/recipes/[id]/acceptances/route.ts:131` — select [api/recipes, server]

### recipe_card_cost_history — 3 ссылок в 1 файлах
- `app/api/production/cards/[id]/approve/route.ts:252` — select+single [api/production, server]
- `app/api/production/cards/[id]/approve/route.ts:331` — insert [api/production, server]
- `app/api/production/cards/[id]/approve/route.ts:364` — delete [api/production, server]

### recipe_ingredient_substitutes — 2 ссылок в 2 файлах
- `app/api/recipes/route.ts:326` — insert [api/recipes, server]
- `lib/recipes/recipe-content.ts:334` — select [lib/recipes, server]

### recipe_ingredients — 5 ссылок в 5 файлах
- `app/api/recipes/marketplace/route.ts:404` — insert [api/recipes, server]
- `app/api/recipes/route.ts:297` — insert+select [api/recipes, server]
- `lib/ops/breakdown.ts:345` — sql-select [lib/ops, server]
- `lib/ops/snapshot.ts:377` — sql-select [lib/ops, server]
- `lib/recipes/recipe-content.ts:306` — select [lib/recipes, server]

### recipe_marketplace — 19 ссылок в 9 файлах
- `app/api/payment/webhook/route.ts:373` — select+single [api/payment, server]
- `app/api/recipes/[id]/route.ts:164` — select [api/recipes, server]
- `app/api/recipes/marketplace/[id]/purchase/route.ts:60` — select+single [api/recipes, server]
- `app/api/recipes/marketplace/[id]/route.ts:58` — select+single [api/recipes, server]
- `app/api/recipes/marketplace/[id]/route.ts:90` — update [api/recipes, server]
- `app/api/recipes/marketplace/[id]/route.ts:153` — select+single [api/recipes, server]
- `app/api/recipes/marketplace/[id]/route.ts:193` — select+single [api/recipes, server]
- `app/api/recipes/marketplace/[id]/route.ts:234` — select+single+update [api/recipes, server]
- `app/api/recipes/marketplace/[id]/route.ts:280` — select+single [api/recipes, server]
- `app/api/recipes/marketplace/[id]/route.ts:305` — update [api/recipes, server]
- `app/api/recipes/marketplace/[id]/route.ts:325` — delete [api/recipes, server]
- `app/api/recipes/marketplace/route.ts:78` — select [api/recipes, server]
- `app/api/recipes/marketplace/route.ts:265` — select+single [api/recipes, server]
- `app/api/recipes/marketplace/route.ts:350` — insert+select+single [api/recipes, server]
- `app/api/recipes/purchases/route.ts:90` — select [api/recipes, server]
- `app/api/recipes/route.ts:453` — select [api/recipes, server]
- `components/dashboard/recipe-developer-dashboard.tsx:98` — select [components/dashboard, browser]
- `components/dashboard/recipe-developer-dashboard.tsx:118` — select [components/dashboard, browser]
- `lib/recipes/access-resolver.ts:47` — select [lib/recipes, server]

### recipe_media — 1 ссылок в 1 файлах
- `lib/recipes/recipe-content.ts:316` — select [lib/recipes, server]

### recipe_production_batches — 6 ссылок в 3 файлах
- `app/api/inventory/write-off/route.ts:482` — select+single [api/inventory, server]
- `app/api/production/batches/[id]/route.ts:61` — select+single [api/production, server]
- `app/api/production/batches/[id]/route.ts:142` — select+single+update [api/production, server]
- `app/api/production/batches/[id]/route.ts:188` — select+single [api/production, server]
- `app/api/production/batches/route.ts:153` — insert+select+single [api/production, server]
- `app/api/production/batches/route.ts:206` — select [api/production, server]

### recipe_production_card_versions — 9 ссылок в 6 файлах
- `app/api/inventory/write-off/route.ts:511` — select+single [api/inventory, server]
- `app/api/production/batches/[id]/route.ts:208` — select+single [api/production, server]
- `app/api/production/batches/route.ts:124` — select+single [api/production, server]
- `app/api/production/cards/[id]/approve/route.ts:221` — select+single [api/production, server]
- `app/api/production/cards/[id]/approve/route.ts:300` — insert+select+single [api/production, server]
- `app/api/production/cards/[id]/approve/route.ts:344` — delete [api/production, server]
- `app/api/production/cards/[id]/approve/route.ts:365` — delete [api/production, server]
- `app/api/production/cards/route.ts:340` — select [api/production, server]
- `lib/recipes/production.ts:404` — select+single [lib/recipes, server]

### recipe_production_cards — 10 ссылок в 5 файлах
- `app/api/production/batches/route.ts:136` — select+single [api/production, server]
- `app/api/production/cards/[id]/approve/route.ts:243` — update [api/production, server]
- `app/api/production/cards/[id]/approve/route.ts:358` — update [api/production, server]
- `app/api/production/cards/[id]/route.ts:189` — select+single [api/production, server]
- `app/api/production/cards/[id]/route.ts:274` — select+single+update [api/production, server]
- `app/api/production/cards/route.ts:137` — select+single [api/production, server]
- `app/api/production/cards/route.ts:214` — insert+select+single [api/production, server]
- `app/api/production/cards/route.ts:260` — delete [api/production, server]
- `app/api/production/cards/route.ts:308` — select [api/production, server]
- `lib/recipes/production.ts:395` — select+single [lib/recipes, server]

### recipe_production_ingredients — 9 ссылок в 3 файлах
- `app/api/production/cards/[id]/approve/route.ts:157` — select [api/production, server]
- `app/api/production/cards/[id]/route.ts:288` — select [api/production, server]
- `app/api/production/cards/[id]/route.ts:298` — delete [api/production, server]
- `app/api/production/cards/[id]/route.ts:307` — insert+select [api/production, server]
- `app/api/production/cards/[id]/route.ts:326` — insert [api/production, server]
- `app/api/production/cards/[id]/route.ts:348` — select [api/production, server]
- `app/api/production/cards/[id]/route.ts:412` — select [api/production, server]
- `app/api/production/cards/route.ts:254` — insert+select [api/production, server]
- `app/api/production/cards/route.ts:362` — select [api/production, server]

### recipe_purchases — 7 ссылок в 6 файлах
- `app/api/recipes/[id]/versions/route.ts:46` — select [api/recipes, server]
- `app/api/recipes/marketplace/[id]/purchase/route.ts:102` — select+single [api/recipes, server]
- `app/api/recipes/purchases/route.ts:57` — select [api/recipes, server]
- `components/dashboard/recipe-developer-dashboard.tsx:134` — select [components/dashboard, browser]
- `lib/recipes/access-resolver.ts:111` — select [lib/recipes, server]
- `lib/recipes/entitlement.ts:48` — select+single+upsert [lib/recipes, server]
- `lib/recipes/entitlement.ts:85` — update [lib/recipes, server]

### recipe_sources — 7 ссылок в 5 файлах
- `app/api/moderator/action/route.ts:143` — select [api/moderator, server]
- `app/api/recipes/[id]/publish/route.ts:125` — select [api/recipes, server]
- `app/api/recipes/[id]/rights-confirm/route.ts:82` — select [api/recipes, server]
- `app/api/recipes/[id]/rights-confirm/route.ts:104` — select+update [api/recipes, server]
- `app/api/recipes/route.ts:356` — insert [api/recipes, server]
- `app/api/recipes/route.ts:467` — select [api/recipes, server]
- `lib/recipes/recipe-content.ts:323` — select [lib/recipes, server]

### recipe_steps — 3 ссылок в 3 файлах
- `app/api/recipes/marketplace/route.ts:379` — insert [api/recipes, server]
- `app/api/recipes/route.ts:282` — insert [api/recipes, server]
- `lib/recipes/recipe-content.ts:301` — select [lib/recipes, server]

### recipe_variants — 2 ссылок в 2 файлах
- `app/api/recipes/route.ts:342` — insert [api/recipes, server]
- `lib/recipes/recipe-content.ts:311` — select [lib/recipes, server]

### recipe_versions — 11 ссылок в 7 файлах
- `app/api/payment/webhook/route.ts:420` — select [api/payment, server]
- `app/api/production/cards/[id]/approve/route.ts:138` — select+single [api/production, server]
- `app/api/production/cards/[id]/route.ts:162` — select+single [api/production, server]
- `app/api/production/cards/route.ts:108` — select+single [api/production, server]
- `app/api/recipes/[id]/versions/route.ts:110` — select [api/recipes, server]
- `app/api/recipes/[id]/versions/route.ts:139` — select [api/recipes, server]
- `app/api/recipes/[id]/versions/route.ts:155` — select+single [api/recipes, server]
- `lib/recipes/access-resolver.ts:73` — select [lib/recipes, server]
- `lib/recipes/publish-core.ts:58` — select [lib/recipes, server]
- `lib/recipes/publish-core.ts:102` — select [lib/recipes, server]
- `lib/recipes/publish-core.ts:110` — insert+select+single [lib/recipes, server]

### recipes — 32 ссылок в 17 файлах
- `app/api/confectioner/recipe-stats/route.ts:165` — select [api/confectioner, server]
- `app/api/moderator/action/route.ts:62` — select+single [api/moderator, server]
- `app/api/moderator/action/route.ts:113` — select+update [api/moderator, server]
- `app/api/moderator/action/route.ts:178` — update [api/moderator, server]
- `app/api/moderator/queue/route.ts:166` — select [api/moderator, server]
- `app/api/production/cards/route.ts:90` — select+single [api/production, server]
- `app/api/recipes/[id]/publish/route.ts:98` — select+single [api/recipes, server]
- `app/api/recipes/[id]/publish/route.ts:184` — update [api/recipes, server]
- `app/api/recipes/[id]/rights-confirm/route.ts:53` — select+single [api/recipes, server]
- `app/api/recipes/[id]/route.ts:182` — select+single [api/recipes, server]
- `app/api/recipes/[id]/route.ts:248` — select+single [api/recipes, server]
- `app/api/recipes/[id]/route.ts:292` — update [api/recipes, server]
- `app/api/recipes/[id]/route.ts:320` — select [api/recipes, server]
- `app/api/recipes/[id]/route.ts:514` — select+single [api/recipes, server]
- `app/api/recipes/[id]/route.ts:545` — update [api/recipes, server]
- `app/api/recipes/[id]/scale/route.ts:64` — select+single [api/recipes, server]
- `app/api/recipes/[id]/versions/route.ts:95` — select+single [api/recipes, server]
- `app/api/recipes/marketplace/[id]/purchase/route.ts:75` — select+single [api/recipes, server]
- `app/api/recipes/marketplace/[id]/route.ts:103` — select+single [api/recipes, server]
- `app/api/recipes/marketplace/[id]/route.ts:212` — select+single [api/recipes, server]
- `app/api/recipes/marketplace/route.ts:284` — insert+select+single [api/recipes, server]
- `app/api/recipes/marketplace/route.ts:357` — delete [api/recipes, server]
- `app/api/recipes/purchases/route.ts:80` — select [api/recipes, server]
- `app/api/recipes/route.ts:213` — select [api/recipes, server]
- `app/api/recipes/route.ts:230` — insert+select+single [api/recipes, server]
- `app/api/recipes/route.ts:276` — delete [api/recipes, server]
- `app/api/recipes/route.ts:427` — select [api/recipes, server]
- `lib/ops/acceptance.ts:145` — sql-select [lib/ops, server]
- `lib/ops/acceptance.ts:260` — sql-select [lib/ops, server]
- `lib/ops/snapshot.ts:377` — sql-select [lib/ops, server]
- `lib/recipes/publish-core.ts:77` — update [lib/recipes, server]
- `lib/recipes/publish-core.ts:144` — update [lib/recipes, server]

### recurring_orders — 1 ссылок в 1 файлах
- `app/api/supplier/dashboard/route.ts:127` — select [api/supplier, server]

### referrals — 1 ссылок в 1 файлах
- `app/api/auth/register/route.ts:489` — insert [api/auth, server]

### refresh_tokens — 1 ссылок в 1 файлах
- `app/api/auth/reset-password/route.ts:103` — update [api/auth, server]

### refunds — 13 ссылок в 2 файлах
- `app/api/payment/refund/route.ts:74` — select [api/payment, server]
- `app/api/payment/refund/route.ts:108` — select [api/payment, server]
- `app/api/payment/refund/route.ts:191` — select+single [api/payment, server]
- `app/api/payment/refund/route.ts:254` — select+single [api/payment, server]
- `app/api/payment/refund/route.ts:275` — insert+select+single [api/payment, server]
- `app/api/payment/refund/route.ts:293` — select+single [api/payment, server]
- `app/api/payment/refund/route.ts:301` — select+single [api/payment, server]
- `app/api/payment/refund/route.ts:356` — update [api/payment, server]
- `app/api/payment/refund/route.ts:386` — insert+select+single [api/payment, server]
- `app/api/payment/refund/route.ts:409` — select+single [api/payment, server]
- `app/api/payment/refund/route.ts:496` — update [api/payment, server]
- `app/api/payment/refund/route.ts:523` — update [api/payment, server]
- `app/api/payment/webhook/route.ts:872` — select+update [api/payment, server]

### relationship_contexts — 4 ссылок в 1 файлах
- `lib/ai-dialogue/engine.ts:103` — select+single [lib/ai-dialogue, server]
- `lib/ai-dialogue/engine.ts:149` — insert+select+single [lib/ai-dialogue, server]
- `lib/ai-dialogue/engine.ts:183` — update [lib/ai-dialogue, server]
- `lib/ai-dialogue/engine.ts:582` — update [lib/ai-dialogue, server]

### reviews — 2 ссылок в 2 файлах
- `app/api/crm/customers/[id]/route.ts:123` — select [api/crm, server]
- `app/api/moderator/queue/route.ts:116` — select [api/moderator, server]

### role_permissions — 3 ссылок в 1 файлах
- `lib/supabase/use-rbac.ts:44` — select [lib/supabase, browser]
- `lib/supabase/use-rbac.ts:60` — insert+select+single [lib/supabase, browser]
- `lib/supabase/use-rbac.ts:79` — delete [lib/supabase, browser]

### royalty_payments — 2 ссылок в 1 файлах
- `lib/supabase/use-franchise.ts:57` — select [lib/supabase, browser]
- `lib/supabase/use-franchise.ts:112` — insert+select+single [lib/supabase, browser]

### scheduled_jobs — 6 ссылок в 2 файлах
- `app/api/admin/automation/run/route.ts:35` — select+single [api/admin/automation, server]
- `lib/supabase/use-automation.ts:50` — select [lib/supabase, browser]
- `lib/supabase/use-automation.ts:67` — select+single [lib/supabase, browser]
- `lib/supabase/use-automation.ts:87` — insert+select+single [lib/supabase, browser]
- `lib/supabase/use-automation.ts:116` — select+single+update [lib/supabase, browser]
- `lib/supabase/use-automation.ts:141` — delete [lib/supabase, browser]

### service_bookings — 3 ссылок в 1 файлах
- `app/api/services/bookings/route.ts:46` — select [api/services, server]
- `app/api/services/bookings/route.ts:62` — select [api/services, server]
- `app/api/services/bookings/route.ts:122` — insert+select+single [api/services, server]

### service_products — 8 ссылок в 3 файлах
- `app/api/services/[id]/route.ts:36` — select+single [api/services, server]
- `app/api/services/[id]/route.ts:78` — select+single [api/services, server]
- `app/api/services/[id]/route.ts:198` — select+single+update [api/services, server]
- `app/api/services/[id]/route.ts:228` — select+single [api/services, server]
- `app/api/services/[id]/route.ts:244` — delete [api/services, server]
- `app/api/services/bookings/route.ts:108` — select+single [api/services, server]
- `app/api/services/route.ts:130` — select [api/services, server]
- `app/api/services/route.ts:266` — insert+select+single [api/services, server]

### simplex_contacts — 10 ссылок в 5 файлах
- `app/api/simplex/contacts/route.ts:28` — select+single [api/simplex, server]
- `app/api/simplex/contacts/route.ts:137` — select+single [api/simplex, server]
- `app/api/simplex/contacts/route.ts:190` — insert+select+single [api/simplex, server]
- `app/api/simplex/contacts/route.ts:240` — update [api/simplex, server]
- `app/api/simplex/incoming/route.ts:75` — select+single [api/simplex, server]
- `app/api/simplex/incoming/route.ts:140` — select+single [api/simplex, server]
- `app/api/simplex/incoming/route.ts:148` — update [api/simplex, server]
- `app/api/simplex/read/route.ts:25` — select+single [api/simplex, server]
- `app/api/simplex/send/route.ts:43` — select+single [api/simplex, server]
- `app/api/simplex/support-address/route.ts:19` — select+single [api/simplex, server]

### simplex_messages — 8 ссылок в 4 файлах
- `app/api/simplex/contacts/route.ts:63` — select [api/simplex, server]
- `app/api/simplex/contacts/route.ts:71` — select [api/simplex, server]
- `app/api/simplex/contacts/route.ts:78` — select [api/simplex, server]
- `app/api/simplex/incoming/route.ts:92` — select+single [api/simplex, server]
- `app/api/simplex/incoming/route.ts:100` — insert [api/simplex, server]
- `app/api/simplex/read/route.ts:32` — update [api/simplex, server]
- `app/api/simplex/read/route.ts:45` — update [api/simplex, server]
- `app/api/simplex/send/route.ts:79` — insert [api/simplex, server]

### site_settings — 12 ссылок в 4 файлах
- `app/api/admin/promo-popup/route.ts:31` — select+single [api/admin/promo-popup, server]
- `app/api/admin/promo-popup/route.ts:37` — select+single [api/admin/promo-popup, server]
- `app/api/admin/promo-popup/route.ts:111` — upsert [api/admin/promo-popup, server]
- `app/api/admin/promo-popup/route.ts:130` — upsert [api/admin/promo-popup, server]
- `app/api/cron/status/route.ts:38` — select+single [api/cron, server]
- `app/api/cron/status/route.ts:63` — upsert [api/cron, server]
- `app/api/settings/promo-popup/route.ts:16` — select+single [api/settings, server]
- `app/api/settings/promo-popup/route.ts:23` — select+single [api/settings, server]
- `lib/payment-methods.ts:53` — select [lib/payment-methods.ts, server]
- `lib/payment-methods.ts:115` — select+single [lib/payment-methods.ts, server]
- `lib/payment-methods.ts:121` — update [lib/payment-methods.ts, server]
- `lib/payment-methods.ts:130` — insert [lib/payment-methods.ts, server]

### split_payments — 2 ссылок в 1 файлах
- `lib/supabase/use-escrow.ts:64` — select+single [lib/supabase, server]
- `lib/supabase/use-escrow.ts:144` — insert+select+single [lib/supabase, server]

### storage.objects — 1 ссылок в 1 файлах
- `app/storage/v1/[...path]/route.ts:51` — sql-insert [app/storage, server]

### story_replies — 1 ссылок в 1 файлах
- `app/api/stories/[id]/reply/route.ts:49` — insert+select+single [api/stories, server]

### supplier_product_movements — 1 ссылок в 1 файлах
- `app/api/supplier/warehouse/route.ts:129` — sql-insert [api/supplier, server]

### supplier_products — 11 ссылок в 3 файлах
- `app/api/b2b/catalog/route.ts:68` — select [api/b2b, server]
- `app/api/supplier/warehouse/route.ts:50` — select [api/supplier, server]
- `app/api/supplier/warehouse/route.ts:94` — insert+select+single [api/supplier, server]
- `app/api/supplier/warehouse/route.ts:159` — select+single [api/supplier, server]
- `app/api/supplier/warehouse/route.ts:177` — select+single+update [api/supplier, server]
- `app/api/supplier/warehouse/route.ts:190` — select+single+update [api/supplier, server]
- `app/api/supplier/warehouse/route.ts:205` — select+single+update [api/supplier, server]
- `app/api/supplier/warehouse/route.ts:294` — select+single+update [api/supplier, server]
- `app/api/supplier/warehouse/route.ts:322` — select+single [api/supplier, server]
- `app/api/supplier/warehouse/route.ts:334` — update [api/supplier, server]
- `app/api/suppliers/route.ts:66` — sql-select [api/suppliers, server]

### supplier_profile_reviews — 4 ссылок в 3 файлах
- `app/api/admin/suppliers/[id]/action/route.ts:138` — sql-insert [api/admin/suppliers, server]
- `app/api/supplier/profile/route.ts:127` — sql-select [api/supplier, server]
- `app/api/supplier/profile/route.ts:220` — sql-insert [api/supplier, server]
- `app/api/supplier/profile/submit/route.ts:76` — sql-insert [api/supplier, server]

### supplier_profiles — 17 ссылок в 11 файлах
- `app/api/admin/suppliers/[id]/action/route.ts:79` — select+single [api/admin/suppliers, server]
- `app/api/admin/suppliers/[id]/action/route.ts:114` — select+single+update [api/admin/suppliers, server]
- `app/api/admin/suppliers/route.ts:40` — select [api/admin/suppliers, server]
- `app/api/admin/suppliers/route.ts:55` — select [api/admin/suppliers, server]
- `app/api/b2b/catalog/route.ts:42` — select [api/b2b, server]
- `app/api/purchase-orders/[id]/route.ts:55` — select+single [api/purchase-orders, server]
- `app/api/purchase-orders/route.ts:131` — select [api/purchase-orders, server]
- `app/api/supplier/dashboard/route.ts:118` — select+single [api/supplier, server]
- `app/api/supplier/products/route.ts:75` — select+single [api/supplier, server]
- `app/api/supplier/profile/route.ts:113` — select+single [api/supplier, server]
- `app/api/supplier/profile/route.ts:159` — select+single [api/supplier, server]
- `app/api/supplier/profile/route.ts:173` — insert+select+single [api/supplier, server]
- `app/api/supplier/profile/route.ts:206` — select+single+update [api/supplier, server]
- `app/api/supplier/profile/submit/route.ts:28` — select+single [api/supplier, server]
- `app/api/supplier/profile/submit/route.ts:56` — select+single+update [api/supplier, server]
- `app/api/supplier/warehouse/route.ts:32` — select+single [api/supplier, server]
- `app/api/suppliers/route.ts:28` — select [api/suppliers, server]

### support_tickets — 15 ссылок в 9 файлах
- `app/api/admin/dashboard/route.ts:93` — select [api/admin/dashboard, server]
- `app/api/chat/rooms/route.ts:380` — select [api/chat, server]
- `app/api/crm/customers/[id]/route.ts:111` — select [api/crm, server]
- `app/api/crm/tickets/[id]/messages/route.ts:46` — select+single [api/crm, server]
- `app/api/crm/tickets/[id]/route.ts:25` — select+single [api/crm, server]
- `app/api/crm/tickets/[id]/route.ts:93` — select+single [api/crm, server]
- `app/api/crm/tickets/[id]/route.ts:120` — select+single+update [api/crm, server]
- `app/api/crm/tickets/route.ts:22` — select [api/crm, server]
- `app/api/crm/tickets/route.ts:91` — insert+select+single [api/crm, server]
- `app/api/email/inbound/route.ts:272` — insert [api/email, server]
- `app/api/telegram/webhook/route.ts:481` — select [api/telegram, server]
- `lib/supabase/use-crm.ts:119` — select [lib/supabase, browser]
- `lib/supabase/use-crm.ts:149` — select+single [lib/supabase, browser]
- `lib/supabase/use-crm.ts:310` — insert+select+single [lib/supabase, browser]
- `lib/supabase/use-crm.ts:398` — select+single+update [lib/supabase, browser]

### tasting_bookings — 1 ссылок в 1 файлах
- `lib/supabase/use-geo.ts:146` — insert+select+single [lib/supabase, browser]

### tastings — 1 ссылок в 1 файлах
- `lib/supabase/use-geo.ts:112` — select [lib/supabase, browser]

### team_events — 2 ссылок в 1 файлах
- `app/api/team/events/route.ts:29` — select [api/team, server]
- `app/api/team/events/route.ts:57` — insert+select+single [api/team, server]

### team_invitations — 2 ссылок в 1 файлах
- `app/api/team/members/route.ts:26` — select [api/team, server]
- `app/api/team/members/route.ts:72` — insert+select+single [api/team, server]

### team_members — 1 ссылок в 1 файлах
- `app/api/team/members/route.ts:25` — select [api/team, server]

### team_tasks — 2 ссылок в 1 файлах
- `app/api/team/tasks/route.ts:26` — select [api/team, server]
- `app/api/team/tasks/route.ts:62` — insert+select+single [api/team, server]

### telegram_link_codes — 4 ссылок в 1 файлах
- `lib/knowledge-base.ts:309` — delete [lib/knowledge-base.ts, server]
- `lib/knowledge-base.ts:316` — insert [lib/knowledge-base.ts, server]
- `lib/knowledge-base.ts:350` — select+single [lib/knowledge-base.ts, server]
- `lib/knowledge-base.ts:369` — update [lib/knowledge-base.ts, server]

### telegram_user_links — 5 ссылок в 1 файлах
- `lib/knowledge-base.ts:381` — update [lib/knowledge-base.ts, server]
- `lib/knowledge-base.ts:386` — upsert [lib/knowledge-base.ts, server]
- `lib/knowledge-base.ts:408` — select+single [lib/knowledge-base.ts, server]
- `lib/knowledge-base.ts:421` — select+single [lib/knowledge-base.ts, server]
- `lib/knowledge-base.ts:434` — delete [lib/knowledge-base.ts, server]

### tender_offers — 3 ссылок в 1 файлах
- `lib/supabase/use-tenders.ts:76` — select [lib/supabase, browser]
- `lib/supabase/use-tenders.ts:106` — insert+select+single [lib/supabase, browser]
- `lib/supabase/use-tenders.ts:127` — update [lib/supabase, browser]

### tenders — 4 ссылок в 1 файлах
- `lib/supabase/use-tenders.ts:49` — select [lib/supabase, browser]
- `lib/supabase/use-tenders.ts:64` — select+single [lib/supabase, browser]
- `lib/supabase/use-tenders.ts:88` — insert+select+single [lib/supabase, browser]
- `lib/supabase/use-tenders.ts:129` — update [lib/supabase, browser]

### ticket_messages — 5 ссылок в 3 файлах
- `app/api/crm/tickets/[id]/messages/route.ts:60` — insert+select+single [api/crm, server]
- `app/api/crm/tickets/route.ts:112` — insert [api/crm, server]
- `lib/supabase/use-crm.ts:195` — select [lib/supabase, browser]
- `lib/supabase/use-crm.ts:324` — insert [lib/supabase, browser]
- `lib/supabase/use-crm.ts:359` — insert+select+single [lib/supabase, browser]

### user_badges — 1 ссылок в 1 файлах
- `app/api/gamification/badges/route.ts:255` — select [api/gamification, server]

### user_challenges — 3 ссылок в 2 файлах
- `app/api/gamification/challenges/[id]/claim/route.ts:22` — select+single [api/gamification, server]
- `app/api/gamification/challenges/[id]/claim/route.ts:48` — select+update [api/gamification, server]
- `app/api/gamification/challenges/route.ts:51` — select [api/gamification, server]

### user_consent_events — 5 ссылок в 3 файлах
- `app/api/account/consents/route.ts:22` — select [api/account, server]
- `app/api/account/consents/route.ts:62` — select+single [api/account, server]
- `app/api/account/consents/route.ts:82` — insert [api/account, server]
- `app/api/auth/oauth/[provider]/callback/route.ts:473` — insert [api/auth, browser]
- `app/api/auth/register/route.ts:465` — insert [api/auth, server]

### user_favorite_cities — 4 ссылок в 1 файлах
- `app/api/profile/favorite-cities/route.ts:45` — select [api/profile, server]
- `app/api/profile/favorite-cities/route.ts:111` — select+single [api/profile, server]
- `app/api/profile/favorite-cities/route.ts:121` — insert+select+single [api/profile, server]
- `app/api/profile/favorite-cities/route.ts:157` — delete [api/profile, server]

### user_roles — 31 ссылок в 25 файлах
- `app/api/admin/users/route.ts:54` — select [api/admin/users, server]
- `app/api/admin/users/route.ts:174` — select [api/admin/users, server]
- `app/api/admin/users/route.ts:183` — select [api/admin/users, server]
- `app/api/auth/2fa/login-verify/route.ts:63` — select [api/auth, server]
- `app/api/auth/login/route.ts:61` — select [api/auth, server]
- `app/api/auth/oauth/[provider]/callback/route.ts:455` — select [api/auth, browser]
- `app/api/auth/oauth/[provider]/callback/route.ts:463` — insert [api/auth, browser]
- `app/api/auth/refresh/route.ts:97` — select [api/auth, server]
- `app/api/auth/register/route.ts:397` — upsert [api/auth, server]
- `app/api/auth/register/route.ts:478` — delete [api/auth, server]
- `app/api/auth/session/route.ts:151` — select [api/auth, server]
- `app/api/chat/rooms/route.ts:420` — select [api/chat, server]
- `app/api/confectioner/onboarding/route.ts:149` — select [api/confectioner, server]
- `app/api/confectioner/onboarding/route.ts:414` — select [api/confectioner, server]
- `app/api/confectioner/portfolio/route.ts:45` — select [api/confectioner, server]
- `app/api/confectioner/resubmit/route.ts:147` — select [api/confectioner, server]
- `app/api/franchise-exchange/listings/route.ts:98` — select [api/franchise-exchange, server]
- `app/api/production/cards/[id]/route.ts:393` — select [api/production, server]
- `app/api/supplier/profile/submit/route.ts:86` — select [api/supplier, server]
- `app/api/venues/[id]/bookings/[bookingId]/route.ts:54` — select [api/venues, server]
- `app/api/venues/[id]/bookings/route.ts:252` — select [api/venues, server]
- `app/api/venues/bookings/route.ts:46` — select [api/venues, server]
- `components/layout/supabase-auth-sync.tsx:49` — select [components/layout, browser]
- `lib/auth.ts:304` — select [lib/auth.ts, server]
- `lib/chat-automation.ts:130` — insert [lib/chat-automation.ts, unknown]
- `lib/recipes/access-resolver.ts:60` — select [lib/recipes, server]
- `lib/role-guards.ts:42` — select [lib/role-guards.ts, server]
- `lib/supabase/admin.ts:15` — insert [lib/supabase, server]
- `lib/supabase/auth.ts:50` — select [lib/supabase, server]
- `lib/supabase/use-auth.ts:54` — select [lib/supabase, browser]
- `lib/supabase/use-auth.ts:91` — select [lib/supabase, browser]

### venue_bookings — 8 ссылок в 3 файлах
- `app/api/venues/[id]/bookings/[bookingId]/route.ts:34` — select+single [api/venues, server]
- `app/api/venues/[id]/bookings/[bookingId]/route.ts:85` — select+single+update [api/venues, server]
- `app/api/venues/[id]/bookings/route.ts:42` — select [api/venues, server]
- `app/api/venues/[id]/bookings/route.ts:58` — select [api/venues, server]
- `app/api/venues/[id]/bookings/route.ts:184` — select [api/venues, server]
- `app/api/venues/[id]/bookings/route.ts:223` — insert+select+single [api/venues, server]
- `app/api/venues/bookings/route.ts:26` — select [api/venues, server]
- `app/api/venues/bookings/route.ts:62` — select [api/venues, server]

### venues — 11 ссылок в 5 файлах
- `app/api/venues/[id]/bookings/[bookingId]/route.ts:45` — select+single [api/venues, server]
- `app/api/venues/[id]/bookings/route.ts:28` — select+single [api/venues, server]
- `app/api/venues/[id]/bookings/route.ts:103` — select+single [api/venues, server]
- `app/api/venues/[id]/route.ts:35` — select+single [api/venues, server]
- `app/api/venues/[id]/route.ts:96` — select+single [api/venues, server]
- `app/api/venues/[id]/route.ts:161` — select+single+update [api/venues, server]
- `app/api/venues/[id]/route.ts:205` — select+single [api/venues, server]
- `app/api/venues/[id]/route.ts:229` — update [api/venues, server]
- `app/api/venues/bookings/route.ts:55` — select [api/venues, server]
- `app/api/venues/route.ts:55` — select [api/venues, server]
- `app/api/venues/route.ts:181` — insert+select+single [api/venues, server]

### video_feed_items — 2 ссылок в 1 файлах
- `app/api/video-feed/route.ts:116` — select [api/video-feed, server]
- `app/api/video-feed/route.ts:177` — insert+select+single [api/video-feed, server]

### wholesale_prices — 1 ссылок в 1 файлах
- `app/api/b2b/orders/route.ts:227` — select [api/b2b, server]

## Детально: RPC (все точки вызова)


### RPC add_bonus_balance — 1 вызовов в 1 файлах
- `lib/loyalty.ts:113` [lib/loyalty.ts, unknown]

### RPC add_confectioner_balance — 2 вызовов в 2 файлах
- `app/api/admin/payouts/route.ts:365` [api/admin/payouts, server]
- `app/api/payouts/request/route.ts:466` [api/payouts, server]

### RPC apply_inventory_movement_atomic — 1 вызовов в 1 файлах
- `lib/inventory.ts:129` [lib/inventory.ts, server]

### RPC apply_inventory_write_off_batch — 1 вызовов в 1 файлах
- `app/api/inventory/write-off/route.ts:683` [api/inventory, server]

### RPC apply_order_write_off_atomic — 1 вызовов в 1 файлах
- `app/api/inventory/write-off/route.ts:278` [api/inventory, server]

### RPC apply_yookassa_refund — 1 вызовов в 1 файлах
- `app/api/payment/webhook/route.ts:765` [api/payment, server]

### RPC consume_tfa_backup_code_v2 — 1 вызовов в 1 файлах
- `app/api/auth/2fa/login-verify/route.ts:226` [api/auth, server]

### RPC decrement_promo_used_count — 1 вызовов в 1 файлах
- `lib/promo-codes.ts:304` [lib/promo-codes.ts, unknown]

### RPC deduct_bonus_balance — 1 вызовов в 1 файлах
- `lib/loyalty.ts:269` [lib/loyalty.ts, unknown]

### RPC deduct_confectioner_balance — 1 вызовов в 1 файлах
- `app/api/payouts/request/route.ts:385` [api/payouts, server]

### RPC increment_lesson_enrolled_count — 1 вызовов в 1 файлах
- `app/api/lessons/[id]/enroll/route.ts:80` [api/lessons, server]

### RPC increment_live_likes — 1 вызовов в 1 файлах
- `app/api/live-streams/[id]/like/route.ts:33` [api/live-streams, server]

### RPC increment_live_viewers_full — 1 вызовов в 1 файлах
- `app/api/live-streams/[id]/join/route.ts:50` [api/live-streams, server]

### RPC increment_moderation_rule_hits — 1 вызовов в 1 файлах
- `lib/content-moderation.ts:357` [lib/content-moderation.ts, unknown]

### RPC increment_promo_used_count — 1 вызовов в 1 файлах
- `lib/promo-codes.ts:255` [lib/promo-codes.ts, unknown]

### RPC increment_story_replies — 1 вызовов в 1 файлах
- `app/api/stories/[id]/reply/route.ts:70` [api/stories, server]

### RPC increment_story_views — 1 вызовов в 1 файлах
- `app/api/stories/[id]/view/route.ts:34` [api/stories, server]

### RPC register_unique_story_view — 1 вызовов в 1 файлах
- `app/api/stories/[id]/view/route.ts:50` [api/stories, server]

### RPC release_escrow_order — 1 вызовов в 1 файлах
- `app/api/cron/escrow-release/route.ts:267` [api/cron, server]

### RPC reserve_refund — 1 вызовов в 1 файлах
- `app/api/payment/refund/route.ts:365` [api/payment, server]

### RPC revenue_month — 1 вызовов в 1 файлах
- `app/api/admin/dashboard/route.ts:110` [api/admin/dashboard, server]

### RPC revenue_today — 1 вызовов в 1 файлах
- `app/api/admin/dashboard/route.ts:109` [api/admin/dashboard, server]

### RPC search_products — 1 вызовов в 1 файлах
- `lib/supabase/use-marketplace.ts:300` [lib/supabase, browser]

### RPC toggle_follow_channel — 1 вызовов в 1 файлах
- `app/api/channel/follow/route.ts:44` [api/channel, server]

### RPC toggle_story_like — 1 вызовов в 1 файлах
- `app/api/stories/[id]/like/route.ts:33` [api/stories, server]

### RPC update_recipe_with_ingredients — 1 вызовов в 1 файлах
- `app/api/recipes/[id]/route.ts:445` [api/recipes, server]