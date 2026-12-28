-- DTEAA WhatsApp chatbot - Native WhatsApp Cloud API Interactive Messages (additive migration).
-- Do NOT modify already-applied migrations (20261227000000, 20261227010000,
-- 20261227020000, 20261227030000).
--
-- Important regex note:
--   This file intentionally contains zero literal backslash characters (even in
--   comments) to prevent escaping corruption.
--
-- Scope:
--   1. Extend public.whatsapp_outbox to support message_type 'interactive' with a
--      validated JSONB interactive_payload column (keeping text_body strictly as
--      clean human-readable body text, never JSON).
--   2. Extend public.whatsapp_messages with a nullable JSONB interactive_payload
--      column for inbound button/list replies and outbound interactive messages.
--   3. Add zero-downtime SECURITY INVOKER, service_role-only RPCs:
--      - claim_whatsapp_inbound_message_v3
--      - enqueue_whatsapp_outbox_and_complete_inbound_v3
--      - claim_whatsapp_outbox_batch_v2
--   4. Update complete_whatsapp_outbox_sent (preserving exact signature) so
--      outbound whatsapp_messages rows record message_type and interactive_payload.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Extend public.whatsapp_outbox for structured interactive payloads
-- ---------------------------------------------------------------------------
ALTER TABLE public.whatsapp_outbox
  ADD COLUMN IF NOT EXISTS interactive_payload JSONB;

ALTER TABLE public.whatsapp_outbox
  DROP CONSTRAINT IF EXISTS whatsapp_outbox_message_type_check;

ALTER TABLE public.whatsapp_outbox
  ADD CONSTRAINT whatsapp_outbox_message_type_check
  CHECK (message_type IN ('text', 'interactive'));

ALTER TABLE public.whatsapp_outbox
  DROP CONSTRAINT IF EXISTS whatsapp_outbox_payload_consistency_check;

ALTER TABLE public.whatsapp_outbox
  ADD CONSTRAINT whatsapp_outbox_payload_consistency_check
  CHECK (
    (message_type = 'text' AND interactive_payload IS NULL)
    OR (
      message_type = 'interactive'
      AND interactive_payload IS NOT NULL
      AND jsonb_typeof(interactive_payload) = 'object'
      AND interactive_payload->>'type' IN ('button', 'list')
      AND octet_length(interactive_payload::text) <= 16384
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Extend public.whatsapp_messages for structured interactive payloads
-- ---------------------------------------------------------------------------
ALTER TABLE public.whatsapp_messages
  ADD COLUMN IF NOT EXISTS interactive_payload JSONB;

ALTER TABLE public.whatsapp_messages
  DROP CONSTRAINT IF EXISTS whatsapp_messages_interactive_payload_check;

ALTER TABLE public.whatsapp_messages
  ADD CONSTRAINT whatsapp_messages_interactive_payload_check
  CHECK (
    interactive_payload IS NULL
    OR (
      jsonb_typeof(interactive_payload) = 'object'
      AND octet_length(interactive_payload::text) <= 16384
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Additive SECURITY INVOKER RPCs (service_role execute only)
--    Existing v1/v2 RPCs remain intact for zero-downtime deployment.
-- ---------------------------------------------------------------------------

-- v3 inbound claim: identical to v2 plus optional p_interactive_payload.
CREATE OR REPLACE FUNCTION public.claim_whatsapp_inbound_message_v3(
  p_phone_e164 TEXT,
  p_provider_message_id TEXT,
  p_message_type TEXT,
  p_text_body TEXT,
  p_lease_seconds INTEGER DEFAULT 60,
  p_max_attempts INTEGER DEFAULT 5,
  p_interactive_payload JSONB DEFAULT NULL
)
RETURNS TABLE (
  claimed BOOLEAN,
  claim_outcome TEXT,
  conversation_id UUID,
  preferred_language TEXT,
  current_step TEXT,
  conversation_status TEXT,
  current_flow TEXT,
  flow_data JSONB,
  flow_updated_at TIMESTAMPTZ,
  state_version INTEGER,
  alumni_verify_failed_count INTEGER,
  alumni_verify_locked_until TIMESTAMPTZ,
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
  v_conv_busy BOOLEAN := FALSE;
BEGIN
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

  -- Check for an existing provider_message_id FIRST so webhook retries of
  -- already-processed messages never stall behind 'conversation_busy'.
  SELECT m.*
  INTO v_msg
  FROM public.whatsapp_messages m
  WHERE m.provider_message_id = p_provider_message_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_msg.direction <> 'inbound' THEN
      RETURN QUERY SELECT
        FALSE,
        'conflict_non_inbound'::TEXT,
        v_conv.id,
        v_conv.preferred_language,
        v_conv.current_step,
        v_conv.status,
        v_conv.current_flow,
        v_conv.flow_data,
        v_conv.flow_updated_at,
        v_conv.state_version,
        v_conv.alumni_verify_failed_count,
        v_conv.alumni_verify_locked_until,
        NULL::UUID,
        NULL::UUID,
        0;
      RETURN;
    END IF;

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
        v_conv.current_flow,
        v_conv.flow_data,
        v_conv.flow_updated_at,
        v_conv.state_version,
        v_conv.alumni_verify_failed_count,
        v_conv.alumni_verify_locked_until,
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
        v_conv.current_flow,
        v_conv.flow_data,
        v_conv.flow_updated_at,
        v_conv.state_version,
        v_conv.alumni_verify_failed_count,
        v_conv.alumni_verify_locked_until,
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
        v_conv.current_flow,
        v_conv.flow_data,
        v_conv.flow_updated_at,
        v_conv.state_version,
        v_conv.alumni_verify_failed_count,
        v_conv.alumni_verify_locked_until,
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
        v_conv.current_flow,
        v_conv.flow_data,
        v_conv.flow_updated_at,
        v_conv.state_version,
        v_conv.alumni_verify_failed_count,
        v_conv.alumni_verify_locked_until,
        v_msg.id,
        NULL::UUID,
        v_msg.processing_attempts;
      RETURN;
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.whatsapp_messages om
      WHERE om.conversation_id = v_conv.id
        AND om.direction = 'inbound'
        AND om.provider_message_id <> p_provider_message_id
        AND om.processing_status = 'processing'
        AND om.lease_expires_at IS NOT NULL
        AND om.lease_expires_at > v_now
    ) INTO v_conv_busy;

    IF v_conv_busy THEN
      RETURN QUERY SELECT
        FALSE,
        'conversation_busy'::TEXT,
        v_conv.id,
        v_conv.preferred_language,
        v_conv.current_step,
        v_conv.status,
        v_conv.current_flow,
        v_conv.flow_data,
        v_conv.flow_updated_at,
        v_conv.state_version,
        v_conv.alumni_verify_failed_count,
        v_conv.alumni_verify_locked_until,
        v_msg.id,
        NULL::UUID,
        v_msg.processing_attempts;
      RETURN;
    END IF;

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
      v_conv.current_flow,
      v_conv.flow_data,
      v_conv.flow_updated_at,
      v_conv.state_version,
      v_conv.alumni_verify_failed_count,
      v_conv.alumni_verify_locked_until,
      v_msg.id,
      v_new_token,
      v_msg.processing_attempts;
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.whatsapp_messages om
    WHERE om.conversation_id = v_conv.id
      AND om.direction = 'inbound'
      AND om.provider_message_id <> p_provider_message_id
      AND om.processing_status = 'processing'
      AND om.lease_expires_at IS NOT NULL
      AND om.lease_expires_at > v_now
  ) INTO v_conv_busy;

  IF v_conv_busy THEN
    RETURN QUERY SELECT
      FALSE,
      'conversation_busy'::TEXT,
      v_conv.id,
      v_conv.preferred_language,
      v_conv.current_step,
      v_conv.status,
      v_conv.current_flow,
      v_conv.flow_data,
      v_conv.flow_updated_at,
      v_conv.state_version,
      v_conv.alumni_verify_failed_count,
      v_conv.alumni_verify_locked_until,
      NULL::UUID,
      NULL::UUID,
      0;
    RETURN;
  END IF;

  INSERT INTO public.whatsapp_messages (
    conversation_id,
    provider_message_id,
    direction,
    message_type,
    text_body,
    interactive_payload,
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
    p_interactive_payload,
    'processing',
    v_new_token,
    v_now,
    v_now + make_interval(secs => v_lease_secs),
    1
  )
  ON CONFLICT (provider_message_id) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NULL THEN
    RETURN QUERY SELECT
      FALSE,
      'in_flight'::TEXT,
      v_conv.id,
      v_conv.preferred_language,
      v_conv.current_step,
      v_conv.status,
      v_conv.current_flow,
      v_conv.flow_data,
      v_conv.flow_updated_at,
      v_conv.state_version,
      v_conv.alumni_verify_failed_count,
      v_conv.alumni_verify_locked_until,
      NULL::UUID,
      NULL::UUID,
      0;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    TRUE,
    'claimed'::TEXT,
    v_conv.id,
    v_conv.preferred_language,
    v_conv.current_step,
    v_conv.status,
    v_conv.current_flow,
    v_conv.flow_data,
    v_conv.flow_updated_at,
    v_conv.state_version,
    v_conv.alumni_verify_failed_count,
    v_conv.alumni_verify_locked_until,
    v_inserted_id,
    v_new_token,
    1;
END;
$$;

-- v3 atomic state update + outbox enqueue + inbound completion with interactive support.
CREATE OR REPLACE FUNCTION public.enqueue_whatsapp_outbox_and_complete_inbound_v3(
  p_inbound_message_id UUID,
  p_claim_token UUID,
  p_conversation_id UUID,
  p_recipient_phone_e164 TEXT,
  p_reply_body TEXT,
  p_preferred_language TEXT DEFAULT NULL,
  p_current_step TEXT DEFAULT NULL,
  p_conversation_status TEXT DEFAULT NULL,
  p_current_flow TEXT DEFAULT NULL,
  p_update_flow BOOLEAN DEFAULT FALSE,
  p_flow_data JSONB DEFAULT NULL,
  p_update_flow_data BOOLEAN DEFAULT FALSE,
  p_max_attempts INTEGER DEFAULT 5,
  p_expected_state_version INTEGER DEFAULT NULL,
  p_update_alumni_verify BOOLEAN DEFAULT FALSE,
  p_alumni_verify_failed_count INTEGER DEFAULT NULL,
  p_alumni_verify_locked_until TIMESTAMPTZ DEFAULT NULL,
  p_message_type TEXT DEFAULT 'text',
  p_interactive_payload JSONB DEFAULT NULL
)
RETURNS TABLE (
  enqueued BOOLEAN,
  outbox_id UUID,
  already_existed BOOLEAN,
  state_conflict BOOLEAN
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_max_attempts INTEGER := GREATEST(1, LEAST(20, COALESCE(p_max_attempts, 5)));
  v_message_type TEXT := COALESCE(NULLIF(p_message_type, ''), 'text');
  v_interactive_payload JSONB;
  v_conv public.whatsapp_conversations%ROWTYPE;
  v_msg public.whatsapp_messages%ROWTYPE;
  v_outbox_id UUID;
  v_already_existed BOOLEAN := FALSE;
  v_next_flow TEXT;
  v_next_flow_data JSONB;
  v_next_flow_updated_at TIMESTAMPTZ;
  v_next_verify_failed INTEGER;
  v_next_verify_locked TIMESTAMPTZ;
BEGIN
  IF v_message_type NOT IN ('text', 'interactive') THEN
    RAISE EXCEPTION 'Invalid outbound message_type.' USING ERRCODE = '23514';
  END IF;

  v_interactive_payload := CASE
    WHEN v_message_type = 'interactive' THEN p_interactive_payload
    ELSE NULL
  END;

  SELECT c.*
  INTO v_conv
  FROM public.whatsapp_conversations c
  WHERE c.id = p_conversation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, FALSE, FALSE;
    RETURN;
  END IF;

  SELECT m.*
  INTO v_msg
  FROM public.whatsapp_messages m
  WHERE m.id = p_inbound_message_id
    AND m.conversation_id = p_conversation_id
    AND m.claim_token = p_claim_token
    AND m.processing_status = 'processing'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, FALSE, FALSE;
    RETURN;
  END IF;

  IF p_expected_state_version IS NOT NULL
     AND v_conv.state_version <> p_expected_state_version THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, FALSE, TRUE;
    RETURN;
  END IF;

  IF p_preferred_language IS NOT NULL
     OR p_current_step IS NOT NULL
     OR p_conversation_status IS NOT NULL
     OR COALESCE(p_update_flow, FALSE)
     OR COALESCE(p_update_flow_data, FALSE)
     OR COALESCE(p_update_alumni_verify, FALSE) THEN
    v_next_flow := CASE
      WHEN COALESCE(p_update_flow, FALSE) THEN p_current_flow
      ELSE v_conv.current_flow
    END;

    v_next_flow_data := CASE
      WHEN COALESCE(p_update_flow_data, FALSE) THEN COALESCE(p_flow_data, '{}'::jsonb)
      ELSE v_conv.flow_data
    END;

    IF COALESCE(p_update_flow, FALSE) OR COALESCE(p_update_flow_data, FALSE) THEN
      IF v_next_flow IS NULL AND v_next_flow_data = '{}'::jsonb THEN
        v_next_flow_updated_at := NULL;
      ELSE
        v_next_flow_updated_at := v_now;
      END IF;
    ELSE
      v_next_flow_updated_at := v_conv.flow_updated_at;
    END IF;

    v_next_verify_failed := CASE
      WHEN COALESCE(p_update_alumni_verify, FALSE)
        THEN GREATEST(0, COALESCE(p_alumni_verify_failed_count, 0))
      ELSE v_conv.alumni_verify_failed_count
    END;

    v_next_verify_locked := CASE
      WHEN COALESCE(p_update_alumni_verify, FALSE) THEN p_alumni_verify_locked_until
      ELSE v_conv.alumni_verify_locked_until
    END;

    UPDATE public.whatsapp_conversations
    SET preferred_language = COALESCE(p_preferred_language, preferred_language),
        current_step = COALESCE(p_current_step, current_step),
        status = COALESCE(p_conversation_status, status),
        current_flow = v_next_flow,
        flow_data = v_next_flow_data,
        flow_updated_at = v_next_flow_updated_at,
        alumni_verify_failed_count = v_next_verify_failed,
        alumni_verify_locked_until = v_next_verify_locked,
        state_version = state_version + 1,
        updated_at = v_now
    WHERE id = p_conversation_id;
  END IF;

  INSERT INTO public.whatsapp_outbox (
    conversation_id,
    inbound_message_id,
    recipient_phone_e164,
    message_type,
    text_body,
    interactive_payload,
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
    v_message_type,
    p_reply_body,
    v_interactive_payload,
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
    SELECT ob.id INTO v_outbox_id
    FROM public.whatsapp_outbox ob
    WHERE ob.inbound_message_id = p_inbound_message_id;
  END IF;

  UPDATE public.whatsapp_messages
  SET processing_status = 'processed',
      processed_at = v_now,
      lease_expires_at = NULL,
      last_error = NULL
  WHERE id = p_inbound_message_id;

  RETURN QUERY SELECT TRUE, v_outbox_id, v_already_existed, FALSE;
END;
$$;

-- v2 outbox batch claim: returns message_type and interactive_payload.
CREATE OR REPLACE FUNCTION public.claim_whatsapp_outbox_batch_v2(
  p_limit INTEGER DEFAULT 10,
  p_lease_seconds INTEGER DEFAULT 60,
  p_outbox_id UUID DEFAULT NULL
)
RETURNS TABLE (
  outbox_id UUID,
  conversation_id UUID,
  inbound_message_id UUID,
  recipient_phone_e164 TEXT,
  message_type TEXT,
  text_body TEXT,
  interactive_payload JSONB,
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
    ob.message_type,
    ob.text_body,
    ob.interactive_payload,
    ob.claim_token,
    ob.attempt_count,
    ob.max_attempts;
END;
$$;

-- Preserve exact signature and return type while persisting message_type and interactive_payload.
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
    interactive_payload,
    processing_status,
    processed_at,
    delivery_status,
    delivery_status_updated_at
  )
  VALUES (
    v_ob.conversation_id,
    p_provider_message_id,
    'outbound',
    v_ob.message_type,
    v_ob.text_body,
    v_ob.interactive_payload,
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

-- Restrict execution strictly to service_role.
REVOKE ALL ON FUNCTION public.claim_whatsapp_inbound_message_v3(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_inbound_message_v3(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB) TO service_role;

REVOKE ALL ON FUNCTION public.enqueue_whatsapp_outbox_and_complete_inbound_v3(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, BOOLEAN, INTEGER, INTEGER, BOOLEAN, INTEGER, TIMESTAMPTZ, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_whatsapp_outbox_and_complete_inbound_v3(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, BOOLEAN, INTEGER, INTEGER, BOOLEAN, INTEGER, TIMESTAMPTZ, TEXT, JSONB) TO service_role;

REVOKE ALL ON FUNCTION public.claim_whatsapp_outbox_batch_v2(INTEGER, INTEGER, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_outbox_batch_v2(INTEGER, INTEGER, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.complete_whatsapp_outbox_sent(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_whatsapp_outbox_sent(UUID, UUID, TEXT) TO service_role;

-- ---------------------------------------------------------------------------
-- 4. Migration self-checks (zero backslashes, columns, and CHECK constraints)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_def TEXT;
  v_conname TEXT;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'whatsapp_outbox'
      AND column_name = 'interactive_payload'
  ) THEN
    RAISE EXCEPTION 'Missing interactive_payload column on public.whatsapp_outbox';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'whatsapp_messages'
      AND column_name = 'interactive_payload'
  ) THEN
    RAISE EXCEPTION 'Missing interactive_payload column on public.whatsapp_messages';
  END IF;

  FOREACH v_conname IN ARRAY ARRAY[
    'whatsapp_outbox_message_type_check',
    'whatsapp_outbox_payload_consistency_check',
    'whatsapp_messages_interactive_payload_check'
  ]
  LOOP
    SELECT pg_get_constraintdef(con.oid)
    INTO v_def
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND con.conname = v_conname
      AND con.contype = 'c';

    IF v_def IS NULL THEN
      RAISE EXCEPTION 'Missing constraint %', v_conname;
    END IF;

    IF position(chr(92) IN v_def) > 0 THEN
      RAISE EXCEPTION 'Constraint % must not contain backslashes', v_conname;
    END IF;
  END LOOP;
END;
$$;

COMMIT;
