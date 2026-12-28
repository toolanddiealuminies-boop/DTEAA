-- DTEAA WhatsApp chatbot - Phase 1 hardening (additive migration).
-- Do NOT modify 20261227000000_whatsapp_chatbot_phase1.sql (already applied).
-- Safe and non-destructive: preserves existing tables, rows, and unrelated DTEAA schemas.
-- Adds:
--   1. Explicit PUBLIC revoke defense-in-depth on existing WhatsApp tables.
--   2. Processing lease/attempt/error columns & indexes on public.whatsapp_messages.
--   3. public.whatsapp_outbox (durable outbound queue, UNIQUE per inbound message).
--   4. public.whatsapp_pending_delivery_statuses (buffer for early status webhooks).
--   5. Transaction-safe SECURITY INVOKER RPCs (service_role execute only) for atomic
--      inbound claim, transactional outbox enqueue, outbox dispatch leasing,
--      bounded exponential-backoff retries, last_outbound_at updates, and monotonic
--      delivery status transitions.

BEGIN;

-- 1. Defense-in-depth: revoke any inherited PUBLIC privileges on existing bot tables.
REVOKE ALL ON TABLE public.whatsapp_conversations FROM PUBLIC;
REVOKE ALL ON TABLE public.whatsapp_messages FROM PUBLIC;

-- 2. Additive columns & constraints on public.whatsapp_messages.
ALTER TABLE public.whatsapp_messages
  ADD COLUMN IF NOT EXISTS claim_token UUID,
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS processing_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS delivery_status_updated_at TIMESTAMPTZ;

ALTER TABLE public.whatsapp_messages
  DROP CONSTRAINT IF EXISTS whatsapp_messages_processing_status_check;
ALTER TABLE public.whatsapp_messages
  ADD CONSTRAINT whatsapp_messages_processing_status_check
  CHECK (processing_status IN ('received', 'processing', 'processed', 'failed'));

ALTER TABLE public.whatsapp_messages
  DROP CONSTRAINT IF EXISTS whatsapp_messages_processing_attempts_check;
ALTER TABLE public.whatsapp_messages
  ADD CONSTRAINT whatsapp_messages_processing_attempts_check
  CHECK (processing_attempts >= 0);

CREATE INDEX IF NOT EXISTS whatsapp_messages_inbound_lease_idx
  ON public.whatsapp_messages (lease_expires_at)
  WHERE direction = 'inbound' AND processing_status = 'processing';

-- 3. Durable outbound outbox (at most one row per inbound message).
CREATE TABLE IF NOT EXISTS public.whatsapp_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL
    REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
  inbound_message_id UUID NOT NULL UNIQUE
    REFERENCES public.whatsapp_messages(id) ON DELETE CASCADE,
  recipient_phone_e164 TEXT NOT NULL
    CHECK (recipient_phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text')),
  text_body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'dispatching', 'sent', 'failed')),
  attempt_count INTEGER NOT NULL DEFAULT 0
    CHECK (attempt_count >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5
    CHECK (max_attempts > 0 AND max_attempts <= 20),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  claim_token UUID,
  lease_expires_at TIMESTAMPTZ,
  provider_message_id TEXT UNIQUE,
  last_error TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_outbox_ready_idx
  ON public.whatsapp_outbox (next_attempt_at, created_at)
  WHERE status IN ('pending', 'dispatching');

CREATE INDEX IF NOT EXISTS whatsapp_outbox_conversation_idx
  ON public.whatsapp_outbox (conversation_id, created_at DESC);

ALTER TABLE public.whatsapp_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.whatsapp_outbox FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.whatsapp_outbox TO service_role;

-- 4. Buffer for delivery-status webhooks arriving before outbound message persistence.
CREATE TABLE IF NOT EXISTS public.whatsapp_pending_delivery_statuses (
  provider_message_id TEXT PRIMARY KEY,
  delivery_status TEXT NOT NULL
    CHECK (delivery_status IN ('sent', 'delivered', 'read', 'failed')),
  status_timestamp TIMESTAMPTZ,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.whatsapp_pending_delivery_statuses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.whatsapp_pending_delivery_statuses FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.whatsapp_pending_delivery_statuses TO service_role;

CREATE INDEX IF NOT EXISTS whatsapp_pending_delivery_statuses_received_idx
  ON public.whatsapp_pending_delivery_statuses (received_at);

-- 5. Transaction-safe SECURITY INVOKER functions (service_role execute only).

-- Monotonic delivery status transition guard:
--   NULL      -> sent | delivered | read | failed
--   sent      -> delivered | read | failed
--   delivered -> read
--   read      -> (terminal)
--   failed    -> (terminal)
CREATE OR REPLACE FUNCTION public.is_valid_whatsapp_delivery_transition(
  p_current TEXT,
  p_next TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_next NOT IN ('sent', 'delivered', 'read', 'failed') THEN FALSE
    WHEN p_current IS NULL THEN TRUE
    WHEN p_current = 'sent' THEN p_next IN ('delivered', 'read', 'failed')
    WHEN p_current = 'delivered' THEN p_next = 'read'
    ELSE FALSE
  END;
$$;

-- Atomic inbound message claim using provider_message_id as idempotency key.
-- Guarantees concurrent webhook deliveries cannot both claim the same message.
CREATE OR REPLACE FUNCTION public.claim_whatsapp_inbound_message(
  p_phone_e164 TEXT,
  p_provider_message_id TEXT,
  p_message_type TEXT,
  p_text_body TEXT,
  p_lease_seconds INTEGER DEFAULT 60,
  p_max_attempts INTEGER DEFAULT 5
)
RETURNS TABLE (
  claimed BOOLEAN,
  claim_outcome TEXT,
  conversation_id UUID,
  preferred_language TEXT,
  current_step TEXT,
  conversation_status TEXT,
  inbound_message_id UUID,
  claim_token UUID,
  processing_attempts INTEGER
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_lease_secs INTEGER := GREATEST(5, LEAST(600, COALESCE(p_lease_seconds, 60)));
  v_max_attempts INTEGER := GREATEST(1, LEAST(20, COALESCE(p_max_attempts, 5)));
  v_conv public.whatsapp_conversations%ROWTYPE;
  v_msg public.whatsapp_messages%ROWTYPE;
  v_new_token UUID := gen_random_uuid();
  v_inserted_id UUID;
  v_has_outbox BOOLEAN;
BEGIN
  -- Atomically get or create the conversation and bump last_inbound_at.
  INSERT INTO public.whatsapp_conversations (
    phone_e164,
    last_inbound_at,
    updated_at
  )
  VALUES (
    p_phone_e164,
    v_now,
    v_now
  )
  ON CONFLICT (phone_e164) DO UPDATE
    SET last_inbound_at = GREATEST(COALESCE(whatsapp_conversations.last_inbound_at, v_now), v_now),
        updated_at = v_now
  RETURNING * INTO v_conv;

  -- Try to atomically insert and claim the inbound message.
  INSERT INTO public.whatsapp_messages (
    conversation_id,
    provider_message_id,
    direction,
    message_type,
    text_body,
    processing_status,
    claim_token,
    claimed_at,
    lease_expires_at,
    processing_attempts
  )
  VALUES (
    v_conv.id,
    p_provider_message_id,
    'inbound',
    COALESCE(NULLIF(p_message_type, ''), 'unknown'),
    p_text_body,
    'processing',
    v_new_token,
    v_now,
    v_now + make_interval(secs => v_lease_secs),
    1
  )
  ON CONFLICT (provider_message_id) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NOT NULL THEN
    RETURN QUERY SELECT
      TRUE,
      'claimed'::TEXT,
      v_conv.id,
      v_conv.preferred_language,
      v_conv.current_step,
      v_conv.status,
      v_inserted_id,
      v_new_token,
      1;
    RETURN;
  END IF;

  -- Conflict: serialize concurrent contenders on the existing row.
  SELECT *
  INTO v_msg
  FROM public.whatsapp_messages
  WHERE provider_message_id = p_provider_message_id
  FOR UPDATE;

  IF NOT FOUND OR v_msg.direction <> 'inbound' THEN
    RETURN QUERY SELECT
      FALSE,
      'conflict_non_inbound'::TEXT,
      v_conv.id,
      v_conv.preferred_language,
      v_conv.current_step,
      v_conv.status,
      NULL::UUID,
      NULL::UUID,
      0;
    RETURN;
  END IF;

  -- If an outbox row already exists for this inbound message, never generate another reply.
  SELECT EXISTS (
    SELECT 1 FROM public.whatsapp_outbox ob WHERE ob.inbound_message_id = v_msg.id
  ) INTO v_has_outbox;

  IF v_has_outbox THEN
    IF v_msg.processing_status <> 'processed' THEN
      UPDATE public.whatsapp_messages
      SET processing_status = 'processed',
          processed_at = COALESCE(processed_at, v_now),
          lease_expires_at = NULL,
          last_error = NULL
      WHERE id = v_msg.id;
    END IF;

    RETURN QUERY SELECT
      FALSE,
      'duplicate_already_enqueued'::TEXT,
      v_conv.id,
      v_conv.preferred_language,
      v_conv.current_step,
      v_conv.status,
      v_msg.id,
      NULL::UUID,
      v_msg.processing_attempts;
    RETURN;
  END IF;

  IF v_msg.processing_status = 'processed' THEN
    RETURN QUERY SELECT
      FALSE,
      'duplicate_processed'::TEXT,
      v_conv.id,
      v_conv.preferred_language,
      v_conv.current_step,
      v_conv.status,
      v_msg.id,
      NULL::UUID,
      v_msg.processing_attempts;
    RETURN;
  END IF;

  IF v_msg.processing_status = 'processing'
     AND v_msg.lease_expires_at IS NOT NULL
     AND v_msg.lease_expires_at > v_now THEN
    RETURN QUERY SELECT
      FALSE,
      'in_flight'::TEXT,
      v_conv.id,
      v_conv.preferred_language,
      v_conv.current_step,
      v_conv.status,
      v_msg.id,
      NULL::UUID,
      v_msg.processing_attempts;
    RETURN;
  END IF;

  IF v_msg.processing_attempts >= v_max_attempts THEN
    UPDATE public.whatsapp_messages
    SET processing_status = 'failed',
        lease_expires_at = NULL,
        last_error = COALESCE(last_error, 'max_processing_attempts_exceeded')
    WHERE id = v_msg.id;

    RETURN QUERY SELECT
      FALSE,
      'max_attempts_exceeded'::TEXT,
      v_conv.id,
      v_conv.preferred_language,
      v_conv.current_step,
      v_conv.status,
      v_msg.id,
      NULL::UUID,
      v_msg.processing_attempts;
    RETURN;
  END IF;

  -- Recover stale/expired lease or retryable 'received'/'failed' inbound row.
  UPDATE public.whatsapp_messages
  SET processing_status = 'processing',
      claim_token = v_new_token,
      claimed_at = v_now,
      lease_expires_at = v_now + make_interval(secs => v_lease_secs),
      processing_attempts = v_msg.processing_attempts + 1
  WHERE id = v_msg.id
  RETURNING * INTO v_msg;

  RETURN QUERY SELECT
    TRUE,
    'reclaimed'::TEXT,
    v_conv.id,
    v_conv.preferred_language,
    v_conv.current_step,
    v_conv.status,
    v_msg.id,
    v_new_token,
    v_msg.processing_attempts;
END;
$$;

-- Atomically updates conversation state, enqueues exactly one outbox row,
-- and marks the claimed inbound message as processed in a single transaction.
CREATE OR REPLACE FUNCTION public.enqueue_whatsapp_outbox_and_complete_inbound(
  p_inbound_message_id UUID,
  p_claim_token UUID,
  p_conversation_id UUID,
  p_recipient_phone_e164 TEXT,
  p_reply_body TEXT,
  p_preferred_language TEXT DEFAULT NULL,
  p_current_step TEXT DEFAULT NULL,
  p_conversation_status TEXT DEFAULT NULL,
  p_max_attempts INTEGER DEFAULT 5
)
RETURNS TABLE (
  enqueued BOOLEAN,
  outbox_id UUID,
  already_existed BOOLEAN
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_max_attempts INTEGER := GREATEST(1, LEAST(20, COALESCE(p_max_attempts, 5)));
  v_msg public.whatsapp_messages%ROWTYPE;
  v_outbox_id UUID;
  v_already_existed BOOLEAN := FALSE;
BEGIN
  SELECT *
  INTO v_msg
  FROM public.whatsapp_messages
  WHERE id = p_inbound_message_id
    AND conversation_id = p_conversation_id
    AND claim_token = p_claim_token
    AND processing_status = 'processing'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, FALSE;
    RETURN;
  END IF;

  IF p_preferred_language IS NOT NULL
     OR p_current_step IS NOT NULL
     OR p_conversation_status IS NOT NULL THEN
    UPDATE public.whatsapp_conversations
    SET preferred_language = COALESCE(p_preferred_language, preferred_language),
        current_step = COALESCE(p_current_step, current_step),
        status = COALESCE(p_conversation_status, status),
        updated_at = v_now
    WHERE id = p_conversation_id;
  END IF;

  INSERT INTO public.whatsapp_outbox (
    conversation_id,
    inbound_message_id,
    recipient_phone_e164,
    message_type,
    text_body,
    status,
    max_attempts,
    next_attempt_at,
    created_at,
    updated_at
  )
  VALUES (
    p_conversation_id,
    p_inbound_message_id,
    p_recipient_phone_e164,
    'text',
    p_reply_body,
    'pending',
    v_max_attempts,
    v_now,
    v_now,
    v_now
  )
  ON CONFLICT (inbound_message_id) DO NOTHING
  RETURNING id INTO v_outbox_id;

  IF v_outbox_id IS NULL THEN
    v_already_existed := TRUE;
    SELECT id INTO v_outbox_id
    FROM public.whatsapp_outbox
    WHERE inbound_message_id = p_inbound_message_id;
  END IF;

  UPDATE public.whatsapp_messages
  SET processing_status = 'processed',
      processed_at = v_now,
      lease_expires_at = NULL,
      last_error = NULL
  WHERE id = p_inbound_message_id;

  RETURN QUERY SELECT TRUE, v_outbox_id, v_already_existed;
END;
$$;

-- Marks a still-owned claimed inbound message as failed (without storing PII).
CREATE OR REPLACE FUNCTION public.mark_whatsapp_inbound_failed(
  p_inbound_message_id UUID,
  p_claim_token UUID,
  p_error_code TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rows INTEGER;
BEGIN
  UPDATE public.whatsapp_messages
  SET processing_status = 'failed',
      lease_expires_at = NULL,
      last_error = left(COALESCE(p_error_code, 'processing_failed'), 200)
  WHERE id = p_inbound_message_id
    AND claim_token = p_claim_token
    AND processing_status = 'processing';

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows > 0;
END;
$$;

-- Atomically leases a batch of due outbox rows using SKIP LOCKED.
CREATE OR REPLACE FUNCTION public.claim_whatsapp_outbox_batch(
  p_limit INTEGER DEFAULT 10,
  p_lease_seconds INTEGER DEFAULT 60,
  p_outbox_id UUID DEFAULT NULL
)
RETURNS TABLE (
  outbox_id UUID,
  conversation_id UUID,
  inbound_message_id UUID,
  recipient_phone_e164 TEXT,
  text_body TEXT,
  claim_token UUID,
  attempt_count INTEGER,
  max_attempts INTEGER
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_limit INTEGER := GREATEST(1, LEAST(50, COALESCE(p_limit, 10)));
  v_lease_secs INTEGER := GREATEST(10, LEAST(600, COALESCE(p_lease_seconds, 60)));
BEGIN
  -- Reap expired dispatching leases that have already exhausted max_attempts
  -- so crashed final attempts never remain stuck in 'dispatching'.
  WITH exhausted AS (
    SELECT ob.id
    FROM public.whatsapp_outbox ob
    WHERE (p_outbox_id IS NULL OR ob.id = p_outbox_id)
      AND ob.status = 'dispatching'
      AND ob.lease_expires_at IS NOT NULL
      AND ob.lease_expires_at <= v_now
      AND ob.attempt_count >= ob.max_attempts
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.whatsapp_outbox ob
  SET status = 'failed',
      lease_expires_at = NULL,
      last_error = COALESCE(ob.last_error, 'dispatch_lease_expired_max_attempts'),
      updated_at = v_now
  FROM exhausted
  WHERE ob.id = exhausted.id;

  RETURN QUERY
  WITH due AS (
    SELECT ob.id
    FROM public.whatsapp_outbox ob
    WHERE (p_outbox_id IS NULL OR ob.id = p_outbox_id)
      AND ob.attempt_count < ob.max_attempts
      AND (
        (ob.status = 'pending' AND ob.next_attempt_at <= v_now)
        OR (ob.status = 'dispatching' AND ob.lease_expires_at IS NOT NULL AND ob.lease_expires_at <= v_now)
      )
    ORDER BY ob.next_attempt_at ASC, ob.created_at ASC
    LIMIT v_limit
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.whatsapp_outbox ob
  SET status = 'dispatching',
      claim_token = gen_random_uuid(),
      lease_expires_at = v_now + make_interval(secs => v_lease_secs),
      attempt_count = ob.attempt_count + 1,
      updated_at = v_now
  FROM due
  WHERE ob.id = due.id
  RETURNING
    ob.id,
    ob.conversation_id,
    ob.inbound_message_id,
    ob.recipient_phone_e164,
    ob.text_body,
    ob.claim_token,
    ob.attempt_count,
    ob.max_attempts;
END;
$$;

-- Completes a dispatched outbox item, persists the outbound message record,
-- reconciles any early buffered delivery status, and updates last_outbound_at.
CREATE OR REPLACE FUNCTION public.complete_whatsapp_outbox_sent(
  p_outbox_id UUID,
  p_claim_token UUID,
  p_provider_message_id TEXT
)
RETURNS TABLE (
  completed BOOLEAN,
  final_delivery_status TEXT
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_ob public.whatsapp_outbox%ROWTYPE;
  v_pending public.whatsapp_pending_delivery_statuses%ROWTYPE;
  v_final_status TEXT := 'sent';
  v_status_ts TIMESTAMPTZ := v_now;
BEGIN
  IF p_provider_message_id IS NULL OR length(trim(p_provider_message_id)) = 0 THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT;
    RETURN;
  END IF;

  SELECT *
  INTO v_ob
  FROM public.whatsapp_outbox
  WHERE id = p_outbox_id
    AND claim_token = p_claim_token
    AND status = 'dispatching'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT;
    RETURN;
  END IF;

  -- Reconcile any delivery status that arrived before the outbound row existed.
  SELECT *
  INTO v_pending
  FROM public.whatsapp_pending_delivery_statuses
  WHERE provider_message_id = p_provider_message_id
  FOR UPDATE;

  IF FOUND THEN
    IF public.is_valid_whatsapp_delivery_transition('sent', v_pending.delivery_status) THEN
      v_final_status := v_pending.delivery_status;
      v_status_ts := COALESCE(v_pending.status_timestamp, v_pending.updated_at, v_now);
    END IF;
    DELETE FROM public.whatsapp_pending_delivery_statuses
    WHERE provider_message_id = p_provider_message_id;
  END IF;

  INSERT INTO public.whatsapp_messages (
    conversation_id,
    provider_message_id,
    direction,
    message_type,
    text_body,
    processing_status,
    processed_at,
    delivery_status,
    delivery_status_updated_at
  )
  VALUES (
    v_ob.conversation_id,
    p_provider_message_id,
    'outbound',
    'text',
    v_ob.text_body,
    'processed',
    v_now,
    v_final_status,
    v_status_ts
  )
  ON CONFLICT (provider_message_id) DO NOTHING;

  UPDATE public.whatsapp_outbox
  SET status = 'sent',
      provider_message_id = p_provider_message_id,
      sent_at = v_now,
      lease_expires_at = NULL,
      last_error = NULL,
      updated_at = v_now
  WHERE id = v_ob.id;

  UPDATE public.whatsapp_conversations
  SET last_outbound_at = GREATEST(COALESCE(last_outbound_at, '-infinity'::timestamptz), v_now),
      updated_at = v_now
  WHERE id = v_ob.conversation_id;

  RETURN QUERY SELECT TRUE, v_final_status;
END;
$$;

-- Records a failed outbox dispatch attempt with bounded exponential backoff.
CREATE OR REPLACE FUNCTION public.record_whatsapp_outbox_failure(
  p_outbox_id UUID,
  p_claim_token UUID,
  p_error_code TEXT,
  p_retryable BOOLEAN DEFAULT TRUE,
  p_base_backoff_seconds INTEGER DEFAULT 30
)
RETURNS TABLE (
  updated BOOLEAN,
  next_status TEXT,
  next_attempt_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_ob public.whatsapp_outbox%ROWTYPE;
  v_base INTEGER := GREATEST(1, LEAST(300, COALESCE(p_base_backoff_seconds, 30)));
  v_delay INTEGER;
  v_next_status TEXT;
  v_next_at TIMESTAMPTZ;
BEGIN
  SELECT *
  INTO v_ob
  FROM public.whatsapp_outbox
  WHERE id = p_outbox_id
    AND claim_token = p_claim_token
    AND status = 'dispatching'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF NOT COALESCE(p_retryable, FALSE) OR v_ob.attempt_count >= v_ob.max_attempts THEN
    v_next_status := 'failed';
    v_next_at := v_ob.next_attempt_at;
    UPDATE public.whatsapp_outbox
    SET status = 'failed',
        lease_expires_at = NULL,
        last_error = left(COALESCE(p_error_code, 'send_failed'), 200),
        updated_at = v_now
    WHERE id = v_ob.id;
  ELSE
    v_delay := LEAST(3600, (v_base * power(2, LEAST(10, GREATEST(0, v_ob.attempt_count - 1))))::INTEGER);
    v_next_status := 'pending';
    v_next_at := v_now + make_interval(secs => v_delay);
    UPDATE public.whatsapp_outbox
    SET status = 'pending',
        next_attempt_at = v_next_at,
        lease_expires_at = NULL,
        last_error = left(COALESCE(p_error_code, 'send_failed'), 200),
        updated_at = v_now
    WHERE id = v_ob.id;
  END IF;

  RETURN QUERY SELECT TRUE, v_next_status, v_next_at;
END;
$$;

-- Validates, applies monotonically, or buffers an early delivery status event.
CREATE OR REPLACE FUNCTION public.apply_whatsapp_delivery_status(
  p_provider_message_id TEXT,
  p_delivery_status TEXT,
  p_status_timestamp TIMESTAMPTZ DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_msg public.whatsapp_messages%ROWTYPE;
BEGIN
  IF p_provider_message_id IS NULL OR length(trim(p_provider_message_id)) = 0 THEN
    RETURN 'ignored_invalid_id';
  END IF;

  IF p_delivery_status NOT IN ('sent', 'delivered', 'read', 'failed') THEN
    RETURN 'ignored_invalid_status';
  END IF;

  SELECT *
  INTO v_msg
  FROM public.whatsapp_messages
  WHERE provider_message_id = p_provider_message_id
    AND direction = 'outbound'
  FOR UPDATE;

  IF FOUND THEN
    IF v_msg.delivery_status = p_delivery_status THEN
      RETURN 'unchanged';
    END IF;

    IF NOT public.is_valid_whatsapp_delivery_transition(v_msg.delivery_status, p_delivery_status) THEN
      RETURN 'ignored_regression';
    END IF;

    UPDATE public.whatsapp_messages
    SET delivery_status = p_delivery_status,
        delivery_status_updated_at = COALESCE(p_status_timestamp, v_now)
    WHERE id = v_msg.id;

    RETURN 'updated';
  END IF;

  -- Outbound message row not persisted yet: buffer monotonically for reconciliation.
  INSERT INTO public.whatsapp_pending_delivery_statuses (
    provider_message_id,
    delivery_status,
    status_timestamp,
    received_at,
    updated_at
  )
  VALUES (
    p_provider_message_id,
    p_delivery_status,
    COALESCE(p_status_timestamp, v_now),
    v_now,
    v_now
  )
  ON CONFLICT (provider_message_id) DO UPDATE
    SET delivery_status = EXCLUDED.delivery_status,
        status_timestamp = EXCLUDED.status_timestamp,
        updated_at = v_now
    WHERE public.is_valid_whatsapp_delivery_transition(
      whatsapp_pending_delivery_statuses.delivery_status,
      EXCLUDED.delivery_status
    );

  RETURN 'buffered_pending';
END;
$$;

-- Restrict function execution strictly to service_role.
REVOKE ALL ON FUNCTION public.is_valid_whatsapp_delivery_transition(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_valid_whatsapp_delivery_transition(TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.claim_whatsapp_inbound_message(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_inbound_message(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.enqueue_whatsapp_outbox_and_complete_inbound(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_whatsapp_outbox_and_complete_inbound(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.mark_whatsapp_inbound_failed(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_whatsapp_inbound_failed(UUID, UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.claim_whatsapp_outbox_batch(INTEGER, INTEGER, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_outbox_batch(INTEGER, INTEGER, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.complete_whatsapp_outbox_sent(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_whatsapp_outbox_sent(UUID, UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.record_whatsapp_outbox_failure(UUID, UUID, TEXT, BOOLEAN, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_whatsapp_outbox_failure(UUID, UUID, TEXT, BOOLEAN, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.apply_whatsapp_delivery_status(TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_whatsapp_delivery_status(TEXT, TEXT, TIMESTAMPTZ) TO service_role;

COMMIT;
