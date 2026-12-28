-- DTEAA WhatsApp chatbot - Phase 2: ALUMNI MEET 2027 registration (additive migration).
-- Do NOT modify already-applied migrations (20261215000000, 20261227000000,
-- 20261227010000, 20261227020000, etc.).
--
-- Important regex note:
--   This file intentionally contains zero literal backslash characters (even in
--   comments) to prevent escaping corruption. All E.164 patterns use '[+]'
--   instead of an escaped plus sign.
--
-- Scope:
--   1. Extend public.whatsapp_conversations with flow_data and flow_updated_at.
--   2. Add immutable public.normalize_indian_mobile_e164(TEXT) helper and a
--      non-unique functional index on public.contact_details (safe with legacy
--      duplicate and unrecognized mobile values; modifies zero existing rows).
--   3. Create public.event_whatsapp_registrations (separate from website
--      public.event_registrations and alumni profile tables).
--   4. Add SECURITY INVOKER, service_role-only RPCs (keeping existing Phase 1
--      RPCs intact for zero-downtime deployment).

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Extend public.whatsapp_conversations for multi-step flow state,
--    optimistic concurrency (state_version), and persistent verify lockout
-- ---------------------------------------------------------------------------
ALTER TABLE public.whatsapp_conversations
  ADD COLUMN IF NOT EXISTS flow_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS flow_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS state_version INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS alumni_verify_failed_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS alumni_verify_locked_until TIMESTAMPTZ;

ALTER TABLE public.whatsapp_conversations
  DROP CONSTRAINT IF EXISTS whatsapp_conversations_flow_data_check;

ALTER TABLE public.whatsapp_conversations
  ADD CONSTRAINT whatsapp_conversations_flow_data_check
  CHECK (jsonb_typeof(flow_data) = 'object' AND octet_length(flow_data::text) <= 8192);

ALTER TABLE public.whatsapp_conversations
  DROP CONSTRAINT IF EXISTS whatsapp_conversations_state_version_check;

ALTER TABLE public.whatsapp_conversations
  ADD CONSTRAINT whatsapp_conversations_state_version_check
  CHECK (state_version >= 0);

ALTER TABLE public.whatsapp_conversations
  DROP CONSTRAINT IF EXISTS whatsapp_conversations_verify_failed_check;

ALTER TABLE public.whatsapp_conversations
  ADD CONSTRAINT whatsapp_conversations_verify_failed_check
  CHECK (alumni_verify_failed_count >= 0);

CREATE INDEX IF NOT EXISTS whatsapp_messages_conv_processing_lease_idx
  ON public.whatsapp_messages (conversation_id, lease_expires_at)
  WHERE direction = 'inbound' AND processing_status = 'processing';

-- ---------------------------------------------------------------------------
-- 2. Deterministic Indian mobile normalization helper & non-unique index
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalize_indian_mobile_e164(p_raw TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_raw IS NULL OR btrim(p_raw) = '' THEN NULL
    WHEN btrim(p_raw) ~ '^[+][1-9][0-9]{7,14}$' THEN btrim(p_raw)
    WHEN regexp_replace(btrim(p_raw), '[^0-9]', '', 'g') ~ '^[6-9][0-9]{9}$'
      THEN '+91' || regexp_replace(btrim(p_raw), '[^0-9]', '', 'g')
    WHEN regexp_replace(btrim(p_raw), '[^0-9]', '', 'g') ~ '^0[6-9][0-9]{9}$'
      THEN '+91' || substr(regexp_replace(btrim(p_raw), '[^0-9]', '', 'g'), 2)
    WHEN regexp_replace(btrim(p_raw), '[^0-9]', '', 'g') ~ '^91[6-9][0-9]{9}$'
      THEN '+' || regexp_replace(btrim(p_raw), '[^0-9]', '', 'g')
    ELSE NULL
  END;
$$;

REVOKE ALL ON FUNCTION public.normalize_indian_mobile_e164(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.normalize_indian_mobile_e164(TEXT) TO service_role;

-- Non-unique so legacy duplicate groups and unrecognized numbers do not fail.
CREATE INDEX IF NOT EXISTS contact_details_normalized_mobile_e164_idx
  ON public.contact_details (public.normalize_indian_mobile_e164(mobile))
  WHERE mobile IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Dedicated WhatsApp event registrations table
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_whatsapp_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id TEXT NOT NULL REFERENCES public.events(slug),
  conversation_id UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE RESTRICT,
  phone_e164 TEXT NOT NULL
    CONSTRAINT event_whatsapp_registrations_phone_e164_check
    CHECK (phone_e164 ~ '^[+][1-9][0-9]{7,14}$'),
  registrant_type TEXT NOT NULL
    CHECK (registrant_type IN ('matched_alumni', 'non_alumni')),
  matched_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  matched_alumni_id TEXT,
  match_status TEXT NOT NULL DEFAULT 'none'
    CHECK (match_status IN (
      'none',
      'phone_and_year_matched',
      'ambiguous_phone_match',
      'match_declined',
      'verification_failed'
    )),
  full_name TEXT NOT NULL
    CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 120),
  department TEXT NOT NULL
    CHECK (char_length(btrim(department)) BETWEEN 1 AND 100),
  pass_out_year TEXT NOT NULL
    CHECK (pass_out_year ~ '^[0-9]{4}$' AND pass_out_year::INTEGER BETWEEN 1950 AND 2027),
  attendance_status TEXT NOT NULL
    CHECK (attendance_status IN ('attending_without_family', 'attending_with_family')),
  family_member_count INTEGER NOT NULL DEFAULT 0
    CHECK (family_member_count BETWEEN 0 AND 20),
  total_participants INTEGER NOT NULL
    CHECK (total_participants BETWEEN 1 AND 21),
  tshirt_size TEXT NOT NULL
    CHECK (tshirt_size IN ('S', 'M', 'L', 'XL', 'XXL', '3XL')),
  registration_status TEXT NOT NULL DEFAULT 'confirmed'
    CHECK (registration_status IN ('confirmed', 'cancelled')),
  registration_code TEXT NOT NULL UNIQUE
    CHECK (char_length(btrim(registration_code)) BETWEEN 6 AND 40),
  preferred_language TEXT NOT NULL DEFAULT 'en'
    CHECK (preferred_language IN ('en', 'ta')),
  source_inbound_message_id UUID REFERENCES public.whatsapp_messages(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT event_whatsapp_registrations_attendance_check CHECK (
    (attendance_status = 'attending_without_family' AND family_member_count = 0 AND total_participants = 1)
    OR (
      attendance_status = 'attending_with_family'
      AND family_member_count BETWEEN 1 AND 20
      AND total_participants = 1 + family_member_count
    )
  ),
  CONSTRAINT event_whatsapp_registrations_match_consistency_check CHECK (
    (registrant_type = 'matched_alumni' AND match_status = 'phone_and_year_matched')
    OR (
      registrant_type = 'non_alumni'
      AND matched_user_id IS NULL
      AND matched_alumni_id IS NULL
      AND match_status IN ('none', 'ambiguous_phone_match', 'match_declined', 'verification_failed')
    )
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS event_whatsapp_registrations_active_phone_uidx
  ON public.event_whatsapp_registrations (event_id, phone_e164)
  WHERE registration_status = 'confirmed';

CREATE UNIQUE INDEX IF NOT EXISTS event_whatsapp_registrations_active_matched_user_uidx
  ON public.event_whatsapp_registrations (event_id, matched_user_id)
  WHERE registration_status = 'confirmed' AND matched_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS event_whatsapp_registrations_event_status_created_idx
  ON public.event_whatsapp_registrations (event_id, registration_status, created_at DESC);

CREATE INDEX IF NOT EXISTS event_whatsapp_registrations_conversation_idx
  ON public.event_whatsapp_registrations (conversation_id);

ALTER TABLE public.event_whatsapp_registrations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.event_whatsapp_registrations FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.event_whatsapp_registrations TO service_role;
GRANT SELECT ON TABLE public.event_whatsapp_registrations TO authenticated;

DROP POLICY IF EXISTS "Admins can view WhatsApp event registrations" ON public.event_whatsapp_registrations;
CREATE POLICY "Admins can view WhatsApp event registrations"
  ON public.event_whatsapp_registrations FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.touch_event_whatsapp_registrations_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.touch_event_whatsapp_registrations_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS touch_event_whatsapp_registrations_updated_at ON public.event_whatsapp_registrations;
CREATE TRIGGER touch_event_whatsapp_registrations_updated_at
  BEFORE UPDATE ON public.event_whatsapp_registrations
  FOR EACH ROW EXECUTE FUNCTION public.touch_event_whatsapp_registrations_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Additive SECURITY INVOKER RPCs (service_role execute only)
-- ---------------------------------------------------------------------------

-- v2 inbound claim: same atomic lease semantics as Phase 1, plus flow state,
-- optimistic state_version, persistent alumni verification lockout fields, and
-- per-conversation in-flight serialization ('conversation_busy').
CREATE OR REPLACE FUNCTION public.claim_whatsapp_inbound_message_v2(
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
  -- Atomically get or create the conversation and bump last_inbound_at.
  -- This also acquires a row-level lock on v_conv, serializing claims for
  -- the same phone number (consistent lock order with enqueue v2).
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

    -- Do not reclaim while another message in this conversation holds a lease.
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

  -- New inbound message: serialize per conversation while another message is active.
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

-- v2 atomic state update + outbox enqueue + inbound completion.
-- Locks whatsapp_conversations first (consistent lock order with claim v2)
-- before locking whatsapp_messages. Checks optimistic p_expected_state_version
-- and keeps alumni_verify_* untouched unless p_update_alumni_verify is TRUE.
CREATE OR REPLACE FUNCTION public.enqueue_whatsapp_outbox_and_complete_inbound_v2(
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
  p_alumni_verify_locked_until TIMESTAMPTZ DEFAULT NULL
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

-- Reads event open/closed status using the same IST deadline formula as
-- public.enforce_event_registration().
CREATE OR REPLACE FUNCTION public.get_whatsapp_event_status(
  p_event_slug TEXT
)
RETURNS TABLE (
  event_found BOOLEAN,
  slug TEXT,
  title TEXT,
  event_date DATE,
  location TEXT,
  is_active BOOLEAN,
  registration_deadline TIMESTAMPTZ,
  is_open BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_is_open BOOLEAN := FALSE;
BEGIN
  SELECT e.*
  INTO v_event
  FROM public.events e
  WHERE e.slug = p_event_slug;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      FALSE,
      NULL::TEXT,
      NULL::TEXT,
      NULL::DATE,
      NULL::TEXT,
      FALSE,
      NULL::TIMESTAMPTZ,
      FALSE;
    RETURN;
  END IF;

  v_is_open := (v_event.is_active IS TRUE)
    AND (
      now() <= COALESCE(
        v_event.registration_deadline,
        (v_event.date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
      )
    );

  RETURN QUERY SELECT
    TRUE,
    v_event.slug,
    v_event.title,
    v_event.date,
    v_event.location,
    COALESCE(v_event.is_active, FALSE),
    v_event.registration_deadline,
    v_is_open;
END;
$$;

-- Returns the active confirmed WhatsApp registration for a phone and event.
CREATE OR REPLACE FUNCTION public.get_whatsapp_registration_by_phone(
  p_event_slug TEXT,
  p_phone_e164 TEXT
)
RETURNS TABLE (
  id UUID,
  registration_code TEXT,
  registrant_type TEXT,
  matched_alumni_id TEXT,
  full_name TEXT,
  department TEXT,
  pass_out_year TEXT,
  phone_e164 TEXT,
  attendance_status TEXT,
  family_member_count INTEGER,
  total_participants INTEGER,
  tshirt_size TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT
    r.id,
    r.registration_code,
    r.registrant_type,
    r.matched_alumni_id,
    r.full_name,
    r.department,
    r.pass_out_year,
    r.phone_e164,
    r.attendance_status,
    r.family_member_count,
    r.total_participants,
    r.tshirt_size,
    r.created_at
  FROM public.event_whatsapp_registrations r
  WHERE r.event_id = p_event_slug
    AND r.phone_e164 = p_phone_e164
    AND r.registration_status = 'confirmed'
  LIMIT 1;
$$;

-- Privacy-preserving lookup by normalized phone number.
-- Returns profile fields ONLY when there is an unambiguous single match.
-- Caller MUST still verify pass_out_year (Challenge-then-Confirm) before
-- revealing any profile fields or web-registration existence to the user.
CREATE OR REPLACE FUNCTION public.lookup_alumni_by_whatsapp_phone(
  p_event_slug TEXT,
  p_phone_e164 TEXT
)
RETURNS TABLE (
  match_count INTEGER,
  matched_user_id UUID,
  matched_alumni_id TEXT,
  full_name TEXT,
  department_candidate TEXT,
  pass_out_year TEXT,
  has_web_registration BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_match_count INTEGER := 0;
  v_user_id UUID;
  v_alumni_id TEXT;
  v_full_name TEXT;
  v_dept TEXT;
  v_pass_out_year TEXT;
  v_has_web BOOLEAN := FALSE;
BEGIN
  IF p_phone_e164 IS NULL OR p_phone_e164 !~ '^[+][1-9][0-9]{7,14}$' THEN
    RETURN QUERY SELECT 0, NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::TEXT, NULL::TEXT, FALSE;
    RETURN;
  END IF;

  SELECT count(*)::INTEGER
  INTO v_match_count
  FROM public.profiles p
  JOIN public.contact_details cd ON cd.user_id = p.id
  JOIN public.personal_details pd ON pd.user_id = p.id
  WHERE public.normalize_indian_mobile_e164(cd.mobile) = p_phone_e164
    AND p.status IN ('verified', 'pending');

  IF v_match_count <> 1 THEN
    RETURN QUERY SELECT v_match_count, NULL::UUID, NULL::TEXT, NULL::TEXT, NULL::TEXT, NULL::TEXT, FALSE;
    RETURN;
  END IF;

  SELECT
    p.id,
    p.alumni_id,
    NULLIF(btrim(concat_ws(' ', NULLIF(btrim(pd.first_name), ''), NULLIF(btrim(pd.last_name), ''))), ''),
    NULLIF(btrim(pd.specialization), ''),
    NULLIF(btrim(pd.pass_out_year), ''),
    EXISTS (
      SELECT 1
      FROM public.event_registrations er
      WHERE er.event_id = p_event_slug
        AND er.user_id = p.id
        AND er.attendance_status IN ('attending_without_family', 'attending_with_family')
    )
  INTO
    v_user_id,
    v_alumni_id,
    v_full_name,
    v_dept,
    v_pass_out_year,
    v_has_web
  FROM public.profiles p
  JOIN public.contact_details cd ON cd.user_id = p.id
  JOIN public.personal_details pd ON pd.user_id = p.id
  WHERE public.normalize_indian_mobile_e164(cd.mobile) = p_phone_e164
    AND p.status IN ('verified', 'pending')
  LIMIT 1;

  RETURN QUERY SELECT
    1,
    v_user_id,
    v_alumni_id,
    v_full_name,
    v_dept,
    v_pass_out_year,
    COALESCE(v_has_web, FALSE);
END;
$$;

-- Atomic, duplicate-safe creation of a WhatsApp event registration.
-- Never creates or modifies alumni profiles, personal details, or website
-- event_registrations rows.
CREATE OR REPLACE FUNCTION public.create_whatsapp_event_registration(
  p_event_slug TEXT,
  p_conversation_id UUID,
  p_phone_e164 TEXT,
  p_registrant_type TEXT,
  p_matched_user_id UUID,
  p_matched_alumni_id TEXT,
  p_match_status TEXT,
  p_full_name TEXT,
  p_department TEXT,
  p_pass_out_year TEXT,
  p_attendance_status TEXT,
  p_family_member_count INTEGER,
  p_tshirt_size TEXT,
  p_preferred_language TEXT,
  p_source_inbound_message_id UUID DEFAULT NULL
)
RETURNS TABLE (
  outcome TEXT,
  registration_id UUID,
  registration_code TEXT,
  full_name TEXT,
  department TEXT,
  pass_out_year TEXT,
  attendance_status TEXT,
  family_member_count INTEGER,
  total_participants INTEGER,
  tshirt_size TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_existing public.event_whatsapp_registrations%ROWTYPE;
  v_inserted public.event_whatsapp_registrations%ROWTYPE;
  v_full_name TEXT := btrim(COALESCE(p_full_name, ''));
  v_department TEXT := btrim(COALESCE(p_department, ''));
  v_pass_out_year TEXT := btrim(COALESCE(p_pass_out_year, ''));
  v_family_count INTEGER := COALESCE(p_family_member_count, 0);
  v_total_participants INTEGER;
  v_tshirt_size TEXT := upper(btrim(COALESCE(p_tshirt_size, '')));
  v_lang TEXT := COALESCE(p_preferred_language, 'en');
  v_registrant_type TEXT := COALESCE(p_registrant_type, 'non_alumni');
  v_match_status TEXT := COALESCE(p_match_status, 'none');
  v_matched_user_id UUID := NULL;
  v_matched_alumni_id TEXT := NULL;
  v_code TEXT;
  v_attempt INTEGER := 0;
  v_constraint TEXT;
BEGIN
  -- Serialize attempts per conversation.
  PERFORM 1
  FROM public.whatsapp_conversations c
  WHERE c.id = p_conversation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation not found.' USING ERRCODE = 'P0001';
  END IF;

  -- Re-check event active status and IST deadline atomically.
  SELECT e.*
  INTO v_event
  FROM public.events e
  WHERE e.slug = p_event_slug;

  IF NOT FOUND
     OR v_event.is_active IS NOT TRUE
     OR now() > COALESCE(
       v_event.registration_deadline,
       (v_event.date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
     ) THEN
    RETURN QUERY SELECT
      'event_closed'::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Check existing active WhatsApp registration for this phone.
  SELECT r.*
  INTO v_existing
  FROM public.event_whatsapp_registrations r
  WHERE r.event_id = p_event_slug
    AND r.phone_e164 = p_phone_e164
    AND r.registration_status = 'confirmed'
  LIMIT 1;

  IF FOUND THEN
    IF p_source_inbound_message_id IS NOT NULL
       AND v_existing.source_inbound_message_id = p_source_inbound_message_id THEN
      RETURN QUERY SELECT
        'created'::TEXT,
        v_existing.id,
        v_existing.registration_code,
        v_existing.full_name,
        v_existing.department,
        v_existing.pass_out_year,
        v_existing.attendance_status,
        v_existing.family_member_count,
        v_existing.total_participants,
        v_existing.tshirt_size,
        v_existing.created_at;
      RETURN;
    END IF;

    RETURN QUERY SELECT
      'already_registered_whatsapp'::TEXT,
      v_existing.id,
      v_existing.registration_code,
      v_existing.full_name,
      v_existing.department,
      v_existing.pass_out_year,
      v_existing.attendance_status,
      v_existing.family_member_count,
      v_existing.total_participants,
      v_existing.tshirt_size,
      v_existing.created_at;
    RETURN;
  END IF;

  -- Validate registrant type and cross-channel duplicate rules for matched alumni.
  IF v_registrant_type = 'matched_alumni' THEN
    IF p_matched_user_id IS NULL OR v_match_status <> 'phone_and_year_matched' THEN
      RAISE EXCEPTION 'Matched alumni registration requires verified match details.' USING ERRCODE = 'P0001';
    END IF;

    SELECT p.*
    INTO v_profile
    FROM public.profiles p
    WHERE p.id = p_matched_user_id
      AND p.status IN ('verified', 'pending');

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Matched alumni profile not found.' USING ERRCODE = 'P0001';
    END IF;

    v_matched_user_id := v_profile.id;
    v_matched_alumni_id := v_profile.alumni_id;

    -- Cross-channel duplicate check against website event_registrations.
    IF EXISTS (
      SELECT 1
      FROM public.event_registrations er
      WHERE er.event_id = p_event_slug
        AND er.user_id = v_matched_user_id
        AND er.attendance_status IN ('attending_without_family', 'attending_with_family')
    ) THEN
      RETURN QUERY SELECT
        'already_registered_web'::TEXT,
        NULL::UUID,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::INTEGER,
        NULL::INTEGER,
        NULL::TEXT,
        NULL::TIMESTAMPTZ;
      RETURN;
    END IF;

    -- Check existing WhatsApp registration linked to the same matched profile.
    SELECT r.*
    INTO v_existing
    FROM public.event_whatsapp_registrations r
    WHERE r.event_id = p_event_slug
      AND r.matched_user_id = v_matched_user_id
      AND r.registration_status = 'confirmed'
    LIMIT 1;

    IF FOUND THEN
      RETURN QUERY SELECT
        'already_registered_matched_alumni'::TEXT,
        v_existing.id,
        v_existing.registration_code,
        v_existing.full_name,
        v_existing.department,
        v_existing.pass_out_year,
        v_existing.attendance_status,
        v_existing.family_member_count,
        v_existing.total_participants,
        v_existing.tshirt_size,
        v_existing.created_at;
      RETURN;
    END IF;
  ELSIF v_registrant_type = 'non_alumni' THEN
    IF v_match_status NOT IN ('none', 'ambiguous_phone_match', 'match_declined', 'verification_failed') THEN
      v_match_status := 'none';
    END IF;
    v_matched_user_id := NULL;
    v_matched_alumni_id := NULL;
  ELSE
    RAISE EXCEPTION 'Invalid registrant type.' USING ERRCODE = 'P0001';
  END IF;

  -- Validate required fields.
  IF p_phone_e164 IS NULL OR p_phone_e164 !~ '^[+][1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'Invalid WhatsApp phone number.' USING ERRCODE = 'P0001';
  END IF;

  IF char_length(v_full_name) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'Full name must be between 2 and 120 characters.' USING ERRCODE = 'P0001';
  END IF;

  IF char_length(v_department) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Department must be between 1 and 100 characters.' USING ERRCODE = 'P0001';
  END IF;

  IF v_pass_out_year !~ '^[0-9]{4}$'
     OR v_pass_out_year::INTEGER NOT BETWEEN 1950 AND 2027 THEN
    RAISE EXCEPTION 'Invalid year of passing.' USING ERRCODE = 'P0001';
  END IF;

  IF p_attendance_status = 'attending_without_family' THEN
    IF v_family_count <> 0 THEN
      RAISE EXCEPTION 'Family member count must be 0 when attending individually.' USING ERRCODE = 'P0001';
    END IF;
  ELSIF p_attendance_status = 'attending_with_family' THEN
    IF v_family_count NOT BETWEEN 1 AND 20 THEN
      RAISE EXCEPTION 'Family member count must be between 1 and 20.' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    RAISE EXCEPTION 'Invalid attendance status.' USING ERRCODE = 'P0001';
  END IF;

  IF v_tshirt_size NOT IN ('S', 'M', 'L', 'XL', 'XXL', '3XL') THEN
    RAISE EXCEPTION 'Invalid T-shirt size.' USING ERRCODE = 'P0001';
  END IF;

  IF v_lang NOT IN ('en', 'ta') THEN
    v_lang := 'en';
  END IF;

  v_total_participants := 1 + v_family_count;

  -- Insert with collision-safe registration code generation and race handling.
  LOOP
    v_attempt := v_attempt + 1;
    v_code := 'AM27-WA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    BEGIN
      INSERT INTO public.event_whatsapp_registrations (
        event_id,
        conversation_id,
        phone_e164,
        registrant_type,
        matched_user_id,
        matched_alumni_id,
        match_status,
        full_name,
        department,
        pass_out_year,
        attendance_status,
        family_member_count,
        total_participants,
        tshirt_size,
        registration_status,
        registration_code,
        preferred_language,
        source_inbound_message_id
      )
      VALUES (
        p_event_slug,
        p_conversation_id,
        p_phone_e164,
        v_registrant_type,
        v_matched_user_id,
        v_matched_alumni_id,
        v_match_status,
        v_full_name,
        v_department,
        v_pass_out_year,
        p_attendance_status,
        v_family_count,
        v_total_participants,
        v_tshirt_size,
        'confirmed',
        v_code,
        v_lang,
        p_source_inbound_message_id
      )
      RETURNING * INTO v_inserted;

      RETURN QUERY SELECT
        'created'::TEXT,
        v_inserted.id,
        v_inserted.registration_code,
        v_inserted.full_name,
        v_inserted.department,
        v_inserted.pass_out_year,
        v_inserted.attendance_status,
        v_inserted.family_member_count,
        v_inserted.total_participants,
        v_inserted.tshirt_size,
        v_inserted.created_at;
      RETURN;
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;

      IF v_constraint = 'event_whatsapp_registrations_active_phone_uidx' THEN
        SELECT r.*
        INTO v_existing
        FROM public.event_whatsapp_registrations r
        WHERE r.event_id = p_event_slug
          AND r.phone_e164 = p_phone_e164
          AND r.registration_status = 'confirmed'
        LIMIT 1;

        IF p_source_inbound_message_id IS NOT NULL
           AND v_existing.source_inbound_message_id = p_source_inbound_message_id THEN
          RETURN QUERY SELECT
            'created'::TEXT,
            v_existing.id,
            v_existing.registration_code,
            v_existing.full_name,
            v_existing.department,
            v_existing.pass_out_year,
            v_existing.attendance_status,
            v_existing.family_member_count,
            v_existing.total_participants,
            v_existing.tshirt_size,
            v_existing.created_at;
          RETURN;
        END IF;

        RETURN QUERY SELECT
          'already_registered_whatsapp'::TEXT,
          v_existing.id,
          v_existing.registration_code,
          v_existing.full_name,
          v_existing.department,
          v_existing.pass_out_year,
          v_existing.attendance_status,
          v_existing.family_member_count,
          v_existing.total_participants,
          v_existing.tshirt_size,
          v_existing.created_at;
        RETURN;
      ELSIF v_constraint = 'event_whatsapp_registrations_active_matched_user_uidx' THEN
        SELECT r.*
        INTO v_existing
        FROM public.event_whatsapp_registrations r
        WHERE r.event_id = p_event_slug
          AND r.matched_user_id = v_matched_user_id
          AND r.registration_status = 'confirmed'
        LIMIT 1;

        RETURN QUERY SELECT
          'already_registered_matched_alumni'::TEXT,
          v_existing.id,
          v_existing.registration_code,
          v_existing.full_name,
          v_existing.department,
          v_existing.pass_out_year,
          v_existing.attendance_status,
          v_existing.family_member_count,
          v_existing.total_participants,
          v_existing.tshirt_size,
          v_existing.created_at;
        RETURN;
      ELSIF v_attempt < 5 THEN
        CONTINUE;
      ELSE
        RAISE;
      END IF;
    END;
  END LOOP;
END;
$$;

-- Restrict execution of all new RPCs strictly to service_role.
REVOKE ALL ON FUNCTION public.claim_whatsapp_inbound_message_v2(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_inbound_message_v2(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.enqueue_whatsapp_outbox_and_complete_inbound_v2(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, BOOLEAN, INTEGER, INTEGER, BOOLEAN, INTEGER, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_whatsapp_outbox_and_complete_inbound_v2(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, BOOLEAN, INTEGER, INTEGER, BOOLEAN, INTEGER, TIMESTAMPTZ) TO service_role;

REVOKE ALL ON FUNCTION public.get_whatsapp_event_status(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_whatsapp_event_status(TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.get_whatsapp_registration_by_phone(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_whatsapp_registration_by_phone(TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.lookup_alumni_by_whatsapp_phone(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_alumni_by_whatsapp_phone(TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.create_whatsapp_event_registration(TEXT, UUID, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_whatsapp_event_registration(TEXT, UUID, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, UUID) TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Migration self-checks (zero backslashes, valid E.164 pattern & normalizer)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_def TEXT;
BEGIN
  SELECT pg_get_constraintdef(con.oid)
  INTO v_def
  FROM pg_constraint con
  JOIN pg_class c ON c.oid = con.conrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'event_whatsapp_registrations'
    AND con.conname = 'event_whatsapp_registrations_phone_e164_check'
    AND con.contype = 'c';

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Missing event_whatsapp_registrations_phone_e164_check';
  END IF;

  IF position('^[+][1-9][0-9]{7,14}$' IN v_def) = 0 THEN
    RAISE EXCEPTION 'Unexpected constraint definition: %', v_def;
  END IF;

  IF position(chr(92) IN v_def) > 0 THEN
    RAISE EXCEPTION 'Constraint definition must not contain backslashes: %', v_def;
  END IF;

  IF public.normalize_indian_mobile_e164('9876543210') <> '+919876543210' THEN
    RAISE EXCEPTION 'Normalizer failed for 10-digit Indian mobile';
  END IF;

  IF public.normalize_indian_mobile_e164('09876543210') <> '+919876543210' THEN
    RAISE EXCEPTION 'Normalizer failed for leading-zero Indian mobile';
  END IF;

  IF public.normalize_indian_mobile_e164('+919876543210') <> '+919876543210' THEN
    RAISE EXCEPTION 'Normalizer failed for E.164 mobile';
  END IF;

  IF public.normalize_indian_mobile_e164('12345') IS NOT NULL THEN
    RAISE EXCEPTION 'Normalizer must return NULL for unrecognized numbers';
  END IF;
END;
$$;

COMMIT;
