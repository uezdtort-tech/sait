-- 0094_confirm_direct_payment_atomic.sql
-- Атомарно фиксирует заявление кондитера о получении прямого платежа.
BEGIN;

CREATE OR REPLACE FUNCTION public.confirm_direct_payment(
  p_confirmation_id UUID,
  p_confectioner_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_confirmation public.direct_payment_confirmations%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  SELECT * INTO v_confirmation
    FROM public.direct_payment_confirmations
   WHERE id = p_confirmation_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  IF v_confirmation.confectioner_id <> p_confectioner_id THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'forbidden');
  END IF;
  IF v_confirmation.status <> 'awaiting_confectioner' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_processed');
  END IF;

  UPDATE public.payments
     SET status = 'succeeded',
         metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
           'confirmation_status', 'confirmed_by_confectioner',
           'confirmation_source', 'confectioner_statement',
           'confirmed_at', v_now,
           'bank_transaction_verified', false
         ),
         updated_at = v_now
   WHERE id = v_confirmation.payment_id
     AND status = 'pending';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'payment_not_pending');
  END IF;

  UPDATE public.orders
     SET payment_status = 'succeeded'
   WHERE id = v_confirmation.order_id
     AND payment_status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DIRECT_PAYMENT_ORDER_STATE_CONFLICT';
  END IF;

  UPDATE public.direct_payment_confirmations
     SET status = 'confirmed_by_confectioner', confirmed_at = v_now
   WHERE id = p_confirmation_id;

  RETURN jsonb_build_object(
    'ok', true,
    'confirmation', 'confirmed_by_confectioner',
    'payment_status', 'succeeded',
    'bank_transaction_verified', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_direct_payment(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_direct_payment(UUID, UUID) TO service_role;

COMMENT ON FUNCTION public.confirm_direct_payment(UUID, UUID) IS
  'Атомарно подтверждает прямой расчёт кондитером. Не является банковской сверкой и не направляет платёж в escrow.';

COMMIT;
