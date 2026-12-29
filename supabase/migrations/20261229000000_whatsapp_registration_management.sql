-- DTEAA WhatsApp Registration Management Enhancement (additive migration).
-- Do NOT modify already-applied migrations.
--
-- Important regex note:
--   This file intentionally contains zero literal backslash characters (even in
--   comments) to prevent escaping corruption. All E.164 patterns use '[+]'
--   instead of an escaped plus sign.
--
-- Scope:
--   1. Add optimistic concurrency column row_version to public.event_registrations
--      and public.event_whatsapp_registrations with BEFORE triggers.
--   2. Add partial index for cancelled WhatsApp registrations by event and phone.
--   3. Add SECURITY INVOKER, service_role-only RPCs:
--      - public.lookup_whatsapp_registration_status(TEXT, TEXT)
--      - public.get_verified_web_registration_for_whatsapp(TEXT, TEXT, UUID)
--      - public.update_event_registration_from_whatsapp(...)
--   4. Run migration self-checks.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Optimistic concurrency control (row_version) on both registration tables
-- ---------------------------------------------------------------------------
ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS row_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.event_registrations
  DROP CONSTRAINT IF EXISTS event_registrations_row_version_check;

ALTER TABLE public.event_registrations
  ADD CONSTRAINT event_registrations_row_version_check
  CHECK (row_version >= 1);

CREATE OR REPLACE FUNCTION public.bump_event_registrations_row_version()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.row_version := 1;
  ELSE
    NEW.row_version := COALESCE(OLD.row_version, 1) + 1;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.bump_event_registrations_row_version() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bump_event_registrations_row_version ON public.event_registrations;
CREATE TRIGGER bump_event_registrations_row_version
  BEFORE INSERT OR UPDATE ON public.event_registrations
  FOR EACH ROW EXECUTE FUNCTION public.bump_event_registrations_row_version();

ALTER TABLE public.event_whatsapp_registrations
  ADD COLUMN IF NOT EXISTS row_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.event_whatsapp_registrations
  DROP CONSTRAINT IF EXISTS event_whatsapp_registrations_row_version_check;

ALTER TABLE public.event_whatsapp_registrations
  ADD CONSTRAINT event_whatsapp_registrations_row_version_check
  CHECK (row_version >= 1);

CREATE OR REPLACE FUNCTION public.touch_event_whatsapp_registrations_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'UPDATE' THEN
    NEW.row_version := COALESCE(OLD.row_version, 1) + 1;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.touch_event_whatsapp_registrations_updated_at() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Partial index for cancelled WhatsApp registration lookup
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS event_whatsapp_registrations_cancelled_phone_idx
  ON public.event_whatsapp_registrations (event_id, phone_e164)
  WHERE registration_status = 'cancelled';

-- ---------------------------------------------------------------------------
-- 3. Unified privacy-preserving registration status lookup (service_role only)
-- ---------------------------------------------------------------------------
-- Lookup sequence:
--   1) Confirmed WhatsApp registration by exact E.164 phone.
--   2) Normalized alumni profile match (status IN ('verified', 'pending')).
--      - If >1 match: return 'ambiguous_phone_match' with zero PII.
--      - If 1 match with valid pass_out_year (1950-2027): return
--        'web_verification_required' with ONLY candidate_user_id and
--        candidate_pass_out_year (never leak profile fields or website
--        registration existence prior to challenge).
--      - If 1 match with missing/blank/invalid pass_out_year: return
--        'verification_unavailable' with zero PII (do NOT fall through to
--        'cancelled_whatsapp' or 'not_found').
--   3) Otherwise (v_match_count = 0) check if a cancelled WhatsApp
--      registration exists for this phone.
CREATE OR REPLACE FUNCTION public.lookup_whatsapp_registration_status(
  p_event_slug TEXT,
  p_phone_e164 TEXT
)
RETURNS TABLE (
  lookup_status TEXT,
  registration_source TEXT,
  registration_id UUID,
  registration_code TEXT,
  user_id UUID,
  alumni_id TEXT,
  registrant_type TEXT,
  full_name TEXT,
  department TEXT,
  pass_out_year TEXT,
  phone_e164 TEXT,
  attendance_status TEXT,
  family_member_count INTEGER,
  total_participants INTEGER,
  tshirt_size TEXT,
  registration_status TEXT,
  row_version INTEGER,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  alumni_match_count INTEGER,
  candidate_user_id UUID,
  candidate_pass_out_year TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_wa public.event_whatsapp_registrations%ROWTYPE;
  v_match_count INTEGER := 0;
  v_user_id UUID;
  v_pass_out_year TEXT;
  v_has_cancelled BOOLEAN := FALSE;
BEGIN
  IF p_phone_e164 IS NULL OR p_phone_e164 !~ '^[+][1-9][0-9]{7,14}$' THEN
    RETURN QUERY SELECT
      'not_found'::TEXT,
      NULL::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ,
      0,
      NULL::UUID,
      NULL::TEXT;
    RETURN;
  END IF;

  -- Step 1: Confirmed WhatsApp registration by exact E.164 phone.
  SELECT r.*
  INTO v_wa
  FROM public.event_whatsapp_registrations r
  WHERE r.event_id = p_event_slug
    AND r.phone_e164 = p_phone_e164
    AND r.registration_status = 'confirmed'
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT
      'found_whatsapp'::TEXT,
      'whatsapp'::TEXT,
      v_wa.id,
      v_wa.registration_code,
      v_wa.matched_user_id,
      v_wa.matched_alumni_id,
      v_wa.registrant_type,
      v_wa.full_name,
      v_wa.department,
      v_wa.pass_out_year,
      v_wa.phone_e164,
      v_wa.attendance_status,
      v_wa.family_member_count,
      v_wa.total_participants,
      v_wa.tshirt_size,
      v_wa.registration_status,
      v_wa.row_version,
      v_wa.created_at,
      v_wa.updated_at,
      0,
      NULL::UUID,
      NULL::TEXT;
    RETURN;
  END IF;

  -- Step 2: Check normalized alumni profiles (verified or pending).
  SELECT count(*)::INTEGER
  INTO v_match_count
  FROM public.profiles p
  JOIN public.contact_details cd ON cd.user_id = p.id
  JOIN public.personal_details pd ON pd.user_id = p.id
  WHERE public.normalize_indian_mobile_e164(cd.mobile) = p_phone_e164
    AND p.status IN ('verified', 'pending');

  IF v_match_count > 1 THEN
    RETURN QUERY SELECT
      'ambiguous_phone_match'::TEXT,
      NULL::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ,
      v_match_count,
      NULL::UUID,
      NULL::TEXT;
    RETURN;
  END IF;

  IF v_match_count = 1 THEN
    SELECT
      p.id,
      NULLIF(btrim(pd.pass_out_year), '')
    INTO
      v_user_id,
      v_pass_out_year
    FROM public.profiles p
    JOIN public.contact_details cd ON cd.user_id = p.id
    JOIN public.personal_details pd ON pd.user_id = p.id
    WHERE public.normalize_indian_mobile_e164(cd.mobile) = p_phone_e164
      AND p.status IN ('verified', 'pending')
    LIMIT 1;

    IF v_pass_out_year IS NOT NULL
       AND v_pass_out_year ~ '^[0-9]{4}$'
       AND v_pass_out_year::INTEGER BETWEEN 1950 AND 2027 THEN
      RETURN QUERY SELECT
        'web_verification_required'::TEXT,
        NULL::TEXT,
        NULL::UUID,
        NULL::TEXT,
        NULL::UUID,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::INTEGER,
        NULL::INTEGER,
        NULL::TEXT,
        NULL::TEXT,
        NULL::INTEGER,
        NULL::TIMESTAMPTZ,
        NULL::TIMESTAMPTZ,
        1,
        v_user_id,
        v_pass_out_year;
      RETURN;
    END IF;

    RETURN QUERY SELECT
      'verification_unavailable'::TEXT,
      NULL::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ,
      1,
      NULL::UUID,
      NULL::TEXT;
    RETURN;
  END IF;

  -- Step 3: Check for a cancelled WhatsApp registration.
  SELECT EXISTS (
    SELECT 1
    FROM public.event_whatsapp_registrations r
    WHERE r.event_id = p_event_slug
      AND r.phone_e164 = p_phone_e164
      AND r.registration_status = 'cancelled'
  ) INTO v_has_cancelled;

  IF v_has_cancelled THEN
    RETURN QUERY SELECT
      'cancelled_whatsapp'::TEXT,
      NULL::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ,
      v_match_count,
      NULL::UUID,
      NULL::TEXT;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    'not_found'::TEXT,
    NULL::TEXT,
    NULL::UUID,
    NULL::TEXT,
    NULL::UUID,
    NULL::TEXT,
    NULL::TEXT,
    NULL::TEXT,
    NULL::TEXT,
    NULL::TEXT,
    NULL::TEXT,
    NULL::TEXT,
    NULL::INTEGER,
    NULL::INTEGER,
    NULL::TEXT,
    NULL::TEXT,
    NULL::INTEGER,
    NULL::TIMESTAMPTZ,
    NULL::TIMESTAMPTZ,
    v_match_count,
    NULL::UUID,
    NULL::TEXT;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Fetch verified website registration for WhatsApp (service_role only)
-- ---------------------------------------------------------------------------
-- Re-verifies in SQL that the phone matches exactly one active alumni profile
-- and that the profile ID equals p_user_id before returning any row data.
CREATE OR REPLACE FUNCTION public.get_verified_web_registration_for_whatsapp(
  p_event_slug TEXT,
  p_phone_e164 TEXT,
  p_user_id UUID
)
RETURNS TABLE (
  found_status TEXT,
  registration_id UUID,
  user_id UUID,
  alumni_id TEXT,
  full_name TEXT,
  department TEXT,
  pass_out_year TEXT,
  attendance_status TEXT,
  family_member_count INTEGER,
  total_participants INTEGER,
  tshirt_size TEXT,
  row_version INTEGER,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_match_count INTEGER := 0;
  v_matched_id UUID;
  v_full_name TEXT;
  v_department TEXT;
  v_pass_out_year TEXT;
  v_web public.event_registrations%ROWTYPE;
BEGIN
  IF p_phone_e164 IS NULL
     OR p_phone_e164 !~ '^[+][1-9][0-9]{7,14}$'
     OR p_user_id IS NULL THEN
    RETURN QUERY SELECT
      'unauthorized'::TEXT,
      NULL::UUID,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ;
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
    RETURN QUERY SELECT
      'unauthorized'::TEXT,
      NULL::UUID,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT
    p.id,
    COALESCE(
      NULLIF(btrim(concat_ws(' ', NULLIF(btrim(pd.first_name), ''), NULLIF(btrim(pd.last_name), ''))), ''),
      'Alumni'
    ),
    COALESCE(NULLIF(btrim(pd.specialization), ''), 'Tool and Die'),
    COALESCE(NULLIF(btrim(pd.pass_out_year), ''), '')
  INTO
    v_matched_id,
    v_full_name,
    v_department,
    v_pass_out_year
  FROM public.profiles p
  JOIN public.contact_details cd ON cd.user_id = p.id
  JOIN public.personal_details pd ON pd.user_id = p.id
  WHERE public.normalize_indian_mobile_e164(cd.mobile) = p_phone_e164
    AND p.status IN ('verified', 'pending')
  LIMIT 1;

  IF v_matched_id IS DISTINCT FROM p_user_id THEN
    RETURN QUERY SELECT
      'unauthorized'::TEXT,
      NULL::UUID,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT er.*
  INTO v_web
  FROM public.event_registrations er
  WHERE er.event_id = p_event_slug
    AND er.user_id = p_user_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      'not_found'::TEXT,
      NULL::UUID,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_web.attendance_status IS NULL
     OR v_web.attendance_status NOT IN ('attending_without_family', 'attending_with_family') THEN
    RETURN QUERY SELECT
      'web_not_attending'::TEXT,
      v_web.id,
      v_web.user_id,
      v_web.alumni_id,
      v_full_name,
      v_department,
      v_pass_out_year,
      v_web.attendance_status,
      COALESCE(v_web.family_member_count, 0),
      COALESCE(v_web.total_participants, 0),
      v_web.tshirt_size,
      v_web.row_version,
      v_web.created_at,
      v_web.updated_at;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    'found_web'::TEXT,
    v_web.id,
    v_web.user_id,
    v_web.alumni_id,
    v_full_name,
    v_department,
    v_pass_out_year,
    v_web.attendance_status,
    v_web.family_member_count,
    v_web.total_participants,
    v_web.tshirt_size,
    v_web.row_version,
    v_web.created_at,
    v_web.updated_at;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Source-aware, concurrency-safe registration update (service_role only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_event_registration_from_whatsapp(
  p_event_slug TEXT,
  p_conversation_id UUID,
  p_phone_e164 TEXT,
  p_registration_source TEXT,
  p_registration_id UUID,
  p_verified_user_id UUID,
  p_expected_row_version INTEGER,
  p_attendance_status TEXT,
  p_family_member_count INTEGER,
  p_tshirt_size TEXT
)
RETURNS TABLE (
  outcome TEXT,
  registration_source TEXT,
  registration_id UUID,
  registration_code TEXT,
  alumni_id TEXT,
  full_name TEXT,
  department TEXT,
  pass_out_year TEXT,
  attendance_status TEXT,
  family_member_count INTEGER,
  total_participants INTEGER,
  tshirt_size TEXT,
  row_version INTEGER,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_wa public.event_whatsapp_registrations%ROWTYPE;
  v_web public.event_registrations%ROWTYPE;
  v_family_count INTEGER := COALESCE(p_family_member_count, 0);
  v_total_participants INTEGER;
  v_tshirt_size TEXT := upper(btrim(COALESCE(p_tshirt_size, '')));
  v_match_count INTEGER := 0;
  v_matched_id UUID;
  v_full_name TEXT;
  v_department TEXT;
  v_pass_out_year TEXT;
BEGIN
  -- Authorize conversation + phone ownership and serialize updates.
  PERFORM 1
  FROM public.whatsapp_conversations c
  WHERE c.id = p_conversation_id
    AND c.phone_e164 = p_phone_e164
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      'unauthorized'::TEXT,
      p_registration_source,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ;
    RETURN;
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
      p_registration_source,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Validate editable field values using exact website rules.
  IF p_registration_source IS NULL OR p_registration_source NOT IN ('whatsapp', 'website') THEN
    RAISE EXCEPTION 'Invalid registration source.' USING ERRCODE = 'P0001';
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

  v_total_participants := 1 + v_family_count;

  IF p_registration_source = 'whatsapp' THEN
    SELECT r.*
    INTO v_wa
    FROM public.event_whatsapp_registrations r
    WHERE r.id = p_registration_id
      AND r.event_id = p_event_slug
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN QUERY SELECT
        'not_found'::TEXT,
        'whatsapp'::TEXT,
        NULL::UUID,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::INTEGER,
        NULL::INTEGER,
        NULL::TEXT,
        NULL::INTEGER,
        NULL::TIMESTAMPTZ,
        NULL::TIMESTAMPTZ;
      RETURN;
    END IF;

    IF v_wa.phone_e164 <> p_phone_e164 THEN
      RETURN QUERY SELECT
        'unauthorized'::TEXT,
        'whatsapp'::TEXT,
        NULL::UUID,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        NULL::INTEGER,
        NULL::INTEGER,
        NULL::TEXT,
        NULL::INTEGER,
        NULL::TIMESTAMPTZ,
        NULL::TIMESTAMPTZ;
      RETURN;
    END IF;

    IF v_wa.registration_status <> 'confirmed' THEN
      RETURN QUERY SELECT
        'registration_cancelled'::TEXT,
        'whatsapp'::TEXT,
        v_wa.id,
        v_wa.registration_code,
        v_wa.matched_alumni_id,
        v_wa.full_name,
        v_wa.department,
        v_wa.pass_out_year,
        v_wa.attendance_status,
        v_wa.family_member_count,
        v_wa.total_participants,
        v_wa.tshirt_size,
        v_wa.row_version,
        v_wa.created_at,
        v_wa.updated_at;
      RETURN;
    END IF;

    IF p_expected_row_version IS NULL OR v_wa.row_version <> p_expected_row_version THEN
      RETURN QUERY SELECT
        'concurrency_conflict'::TEXT,
        'whatsapp'::TEXT,
        v_wa.id,
        v_wa.registration_code,
        v_wa.matched_alumni_id,
        v_wa.full_name,
        v_wa.department,
        v_wa.pass_out_year,
        v_wa.attendance_status,
        v_wa.family_member_count,
        v_wa.total_participants,
        v_wa.tshirt_size,
        v_wa.row_version,
        v_wa.created_at,
        v_wa.updated_at;
      RETURN;
    END IF;

    UPDATE public.event_whatsapp_registrations
    SET attendance_status = p_attendance_status,
        family_member_count = v_family_count,
        total_participants = v_total_participants,
        tshirt_size = v_tshirt_size
    WHERE id = v_wa.id
      AND event_id = p_event_slug
      AND phone_e164 = p_phone_e164
      AND registration_status = 'confirmed'
      AND row_version = p_expected_row_version
    RETURNING * INTO v_wa;

    IF NOT FOUND THEN
      SELECT r.*
      INTO v_wa
      FROM public.event_whatsapp_registrations r
      WHERE r.id = p_registration_id
        AND r.event_id = p_event_slug
        AND r.phone_e164 = p_phone_e164;

      RETURN QUERY SELECT
        'concurrency_conflict'::TEXT,
        'whatsapp'::TEXT,
        v_wa.id,
        v_wa.registration_code,
        v_wa.matched_alumni_id,
        v_wa.full_name,
        v_wa.department,
        v_wa.pass_out_year,
        v_wa.attendance_status,
        v_wa.family_member_count,
        v_wa.total_participants,
        v_wa.tshirt_size,
        v_wa.row_version,
        v_wa.created_at,
        v_wa.updated_at;
      RETURN;
    END IF;

    RETURN QUERY SELECT
      'updated'::TEXT,
      'whatsapp'::TEXT,
      v_wa.id,
      v_wa.registration_code,
      v_wa.matched_alumni_id,
      v_wa.full_name,
      v_wa.department,
      v_wa.pass_out_year,
      v_wa.attendance_status,
      v_wa.family_member_count,
      v_wa.total_participants,
      v_wa.tshirt_size,
      v_wa.row_version,
      v_wa.created_at,
      v_wa.updated_at;
    RETURN;
  END IF;

  -- Branch: website registration (public.event_registrations).
  IF p_verified_user_id IS NULL THEN
    RETURN QUERY SELECT
      'unauthorized'::TEXT,
      'website'::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ;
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
    RETURN QUERY SELECT
      'unauthorized'::TEXT,
      'website'::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT
    p.id,
    COALESCE(
      NULLIF(btrim(concat_ws(' ', NULLIF(btrim(pd.first_name), ''), NULLIF(btrim(pd.last_name), ''))), ''),
      'Alumni'
    ),
    COALESCE(NULLIF(btrim(pd.specialization), ''), 'Tool and Die'),
    COALESCE(NULLIF(btrim(pd.pass_out_year), ''), '')
  INTO
    v_matched_id,
    v_full_name,
    v_department,
    v_pass_out_year
  FROM public.profiles p
  JOIN public.contact_details cd ON cd.user_id = p.id
  JOIN public.personal_details pd ON pd.user_id = p.id
  WHERE public.normalize_indian_mobile_e164(cd.mobile) = p_phone_e164
    AND p.status IN ('verified', 'pending')
  LIMIT 1;

  IF v_matched_id IS DISTINCT FROM p_verified_user_id THEN
    RETURN QUERY SELECT
      'unauthorized'::TEXT,
      'website'::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT er.*
  INTO v_web
  FROM public.event_registrations er
  WHERE er.id = p_registration_id
    AND er.event_id = p_event_slug
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      'not_found'::TEXT,
      'website'::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_web.user_id <> p_verified_user_id THEN
    RETURN QUERY SELECT
      'unauthorized'::TEXT,
      'website'::TEXT,
      NULL::UUID,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::INTEGER,
      NULL::TEXT,
      NULL::INTEGER,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_web.attendance_status IS NULL
     OR v_web.attendance_status NOT IN ('attending_without_family', 'attending_with_family') THEN
    RETURN QUERY SELECT
      'registration_cancelled'::TEXT,
      'website'::TEXT,
      v_web.id,
      NULL::TEXT,
      v_web.alumni_id,
      v_full_name,
      v_department,
      v_pass_out_year,
      v_web.attendance_status,
      COALESCE(v_web.family_member_count, 0),
      COALESCE(v_web.total_participants, 0),
      v_web.tshirt_size,
      v_web.row_version,
      v_web.created_at,
      v_web.updated_at;
    RETURN;
  END IF;

  IF p_expected_row_version IS NULL OR v_web.row_version <> p_expected_row_version THEN
    RETURN QUERY SELECT
      'concurrency_conflict'::TEXT,
      'website'::TEXT,
      v_web.id,
      NULL::TEXT,
      v_web.alumni_id,
      v_full_name,
      v_department,
      v_pass_out_year,
      v_web.attendance_status,
      v_web.family_member_count,
      v_web.total_participants,
      v_web.tshirt_size,
      v_web.row_version,
      v_web.created_at,
      v_web.updated_at;
    RETURN;
  END IF;

  UPDATE public.event_registrations
  SET attendance_status = p_attendance_status,
      attending = TRUE,
      family_member_count = v_family_count,
      total_participants = v_total_participants,
      tshirt_size = v_tshirt_size
  WHERE id = v_web.id
    AND event_id = p_event_slug
    AND user_id = p_verified_user_id
    AND attendance_status IN ('attending_without_family', 'attending_with_family')
    AND row_version = p_expected_row_version
  RETURNING * INTO v_web;

  IF NOT FOUND THEN
    SELECT er.*
    INTO v_web
    FROM public.event_registrations er
    WHERE er.id = p_registration_id
      AND er.event_id = p_event_slug
      AND er.user_id = p_verified_user_id;

    RETURN QUERY SELECT
      'concurrency_conflict'::TEXT,
      'website'::TEXT,
      v_web.id,
      NULL::TEXT,
      v_web.alumni_id,
      v_full_name,
      v_department,
      v_pass_out_year,
      v_web.attendance_status,
      v_web.family_member_count,
      v_web.total_participants,
      v_web.tshirt_size,
      v_web.row_version,
      v_web.created_at,
      v_web.updated_at;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    'updated'::TEXT,
    'website'::TEXT,
    v_web.id,
    NULL::TEXT,
    v_web.alumni_id,
    v_full_name,
    v_department,
    v_pass_out_year,
    v_web.attendance_status,
    v_web.family_member_count,
    v_web.total_participants,
    v_web.tshirt_size,
    v_web.row_version,
    v_web.created_at,
    v_web.updated_at;
END;
$$;

-- Restrict execution strictly to service_role.
REVOKE ALL ON FUNCTION public.lookup_whatsapp_registration_status(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_whatsapp_registration_status(TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.get_verified_web_registration_for_whatsapp(TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_verified_web_registration_for_whatsapp(TEXT, TEXT, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.update_event_registration_from_whatsapp(TEXT, UUID, TEXT, TEXT, UUID, UUID, INTEGER, TEXT, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_event_registration_from_whatsapp(TEXT, UUID, TEXT, TEXT, UUID, UUID, INTEGER, TEXT, INTEGER, TEXT) TO service_role;

-- ---------------------------------------------------------------------------
-- 6. Migration self-checks
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_fn TEXT;
  v_sig TEXT;
  v_prosecdef BOOLEAN;
  v_trigger_count INTEGER;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'event_registrations'
      AND column_name = 'row_version'
  ) THEN
    RAISE EXCEPTION 'Missing row_version column on public.event_registrations';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'event_whatsapp_registrations'
      AND column_name = 'row_version'
  ) THEN
    RAISE EXCEPTION 'Missing row_version column on public.event_whatsapp_registrations';
  END IF;

  SELECT count(*)::INTEGER
  INTO v_trigger_count
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'event_registrations'
    AND t.tgname = 'bump_event_registrations_row_version'
    AND NOT t.tgisinternal;

  IF v_trigger_count <> 1 THEN
    RAISE EXCEPTION 'Expected exactly 1 bump_event_registrations_row_version trigger, found %', v_trigger_count;
  END IF;

  SELECT count(*)::INTEGER
  INTO v_trigger_count
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'event_whatsapp_registrations'
    AND t.tgname = 'touch_event_whatsapp_registrations_updated_at'
    AND NOT t.tgisinternal;

  IF v_trigger_count <> 1 THEN
    RAISE EXCEPTION 'Expected exactly 1 touch_event_whatsapp_registrations_updated_at trigger, found %', v_trigger_count;
  END IF;

  FOREACH v_fn IN ARRAY ARRAY[
    'bump_event_registrations_row_version',
    'touch_event_whatsapp_registrations_updated_at',
    'lookup_whatsapp_registration_status',
    'get_verified_web_registration_for_whatsapp',
    'update_event_registration_from_whatsapp'
  ] LOOP
    SELECT p.prosecdef
    INTO v_prosecdef
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = v_fn
    LIMIT 1;

    IF v_prosecdef IS NULL THEN
      RAISE EXCEPTION 'Missing required function public.%', v_fn;
    END IF;

    IF v_prosecdef IS TRUE THEN
      RAISE EXCEPTION 'Function public.% must be SECURITY INVOKER', v_fn;
    END IF;
  END LOOP;

  FOREACH v_sig IN ARRAY ARRAY[
    'public.lookup_whatsapp_registration_status(text, text)',
    'public.get_verified_web_registration_for_whatsapp(text, text, uuid)',
    'public.update_event_registration_from_whatsapp(text, uuid, text, text, uuid, uuid, integer, text, integer, text)'
  ] LOOP
    IF NOT has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'service_role must have EXECUTE on %', v_sig;
    END IF;
    IF has_function_privilege('anon', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'anon must NOT have EXECUTE on %', v_sig;
    END IF;
    IF has_function_privilege('authenticated', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated must NOT have EXECUTE on %', v_sig;
    END IF;
  END LOOP;
END;
$$;

COMMIT;
