-- Phase 1: Priority 1 Security Hardening
-- 1. Concurrency-safe public.alumni_id_sequences + public.get_next_alumni_id(text)
-- 2. Pin search_path & schema-qualify public.is_admin() and public.is_verified()
--    (anon EXECUTE preserved until Phase 2 scopes dependent RLS policies)
-- 3. Harden public.submit_sponsorship(text, integer, text)
-- 4. Remove redundant direct anon INSERT policy & anon grants on public.guest_sponsorships
-- 5. Add missing foreign-key indexes on public.event_whatsapp_registrations

BEGIN;

-- 1a. Internal atomic sequence table for per-year Alumni ID allocation
CREATE TABLE IF NOT EXISTS public.alumni_id_sequences (
  pass_out_year text PRIMARY KEY CHECK (pass_out_year ~ '^(19|20)[0-9]{2}$'),
  last_seq integer NOT NULL CHECK (last_seq >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.alumni_id_sequences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.alumni_id_sequences FROM PUBLIC, anon, authenticated;

-- Seed from any existing profiles rows without lowering higher counters
INSERT INTO public.alumni_id_sequences (pass_out_year, last_seq, updated_at)
SELECT
  m[1] AS pass_out_year,
  MAX(m[2]::integer) AS last_seq,
  now()
FROM (
  SELECT regexp_match(alumni_id, '^DTEAA-((?:19|20)[0-9]{2})-([0-9]+)$') AS m
  FROM public.profiles
) parsed
WHERE m IS NOT NULL
GROUP BY m[1]
ON CONFLICT (pass_out_year) DO UPDATE
  SET last_seq = GREATEST(public.alumni_id_sequences.last_seq, EXCLUDED.last_seq),
      updated_at = now();

-- 1b. Concurrency-safe, authenticated public.get_next_alumni_id(pass_out_year text)
CREATE OR REPLACE FUNCTION public.get_next_alumni_id(pass_out_year text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_user_id UUID;
  v_existing_id TEXT;
  v_year TEXT;
  v_existing_max INTEGER;
  next_seq INTEGER;
  v_padded TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  v_year := btrim(COALESCE(pass_out_year, ''));
  IF v_year !~ '^(19|20)[0-9]{2}$' THEN
    RAISE EXCEPTION 'Invalid graduation year format' USING ERRCODE = '22023';
  END IF;

  -- Preserve existing alumni_id for users who already have a profile row
  SELECT p.alumni_id
  INTO v_existing_id
  FROM public.profiles p
  WHERE p.id = v_user_id;

  IF v_existing_id IS NOT NULL THEN
    RETURN v_existing_id;
  END IF;

  -- Serialize allocation per graduation year and reconcile against existing profiles
  PERFORM pg_advisory_xact_lock(hashtext('dteaa_alumni_id_seq:' || v_year));

  SELECT COALESCE(
    MAX(
      CAST(
        SUBSTRING(p.alumni_id FROM '^DTEAA-' || v_year || '-([0-9]+)$') AS INTEGER
      )
    ),
    0
  )
  INTO v_existing_max
  FROM public.profiles p
  WHERE p.alumni_id LIKE 'DTEAA-' || v_year || '-%';

  INSERT INTO public.alumni_id_sequences (pass_out_year, last_seq, updated_at)
  VALUES (v_year, v_existing_max + 1, now())
  ON CONFLICT (pass_out_year) DO UPDATE
    SET last_seq = GREATEST(public.alumni_id_sequences.last_seq, v_existing_max) + 1,
        updated_at = now()
  RETURNING last_seq INTO next_seq;

  v_padded := CASE
    WHEN next_seq < 10000 THEN LPAD(next_seq::TEXT, 4, '0')
    ELSE next_seq::TEXT
  END;

  RETURN 'DTEAA-' || v_year || '-' || v_padded;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_next_alumni_id(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_next_alumni_id(text) TO authenticated, service_role;

-- 2. Pin search_path & schema-qualify public.is_admin() and public.is_verified()
-- NOTE: anon EXECUTE intentionally preserved until Phase 2 scopes RLS policies.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_verified()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND status = 'verified'
  );
$function$;

-- 3. Harden public.submit_sponsorship(p_event_id, p_amount, p_receipt_url)
CREATE OR REPLACE FUNCTION public.submit_sponsorship(
  p_event_id text,
  p_amount integer,
  p_receipt_url text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_user_id UUID;
  v_alumni_id TEXT;
  v_event_id TEXT;
  v_receipt_url TEXT;
  v_result JSONB;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  v_event_id := btrim(COALESCE(p_event_id, ''));
  IF v_event_id = '' OR length(v_event_id) > 120 OR v_event_id !~ '^[A-Za-z0-9][A-Za-z0-9_-]*$' THEN
    RAISE EXCEPTION 'Invalid event identifier' USING ERRCODE = '22023';
  END IF;

  IF p_amount IS NULL OR p_amount < 1 OR p_amount > 1000000 THEN
    RAISE EXCEPTION 'Enter an amount between 1 and 1000000' USING ERRCODE = '22023';
  END IF;

  v_receipt_url := btrim(COALESCE(p_receipt_url, ''));
  IF v_receipt_url = '' OR length(v_receipt_url) > 2048 OR v_receipt_url !~* '^https?://' THEN
    RAISE EXCEPTION 'Invalid payment receipt URL' USING ERRCODE = '22023';
  END IF;

  SELECT alumni_id INTO v_alumni_id
  FROM public.profiles
  WHERE id = v_user_id;

  INSERT INTO public.event_sponsorships (
    user_id,
    alumni_id,
    event_id,
    amount,
    payment_receipt,
    status
  )
  VALUES (
    v_user_id,
    v_alumni_id,
    v_event_id,
    p_amount,
    v_receipt_url,
    'pending'
  )
  RETURNING to_jsonb(public.event_sponsorships.*) INTO v_result;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_sponsorship(text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_sponsorship(text, integer, text) TO authenticated, service_role;

-- 4. Remove direct anonymous INSERT on public.guest_sponsorships (submit_donation preserved)
DROP POLICY IF EXISTS "Anyone can insert guest sponsorships" ON public.guest_sponsorships;
REVOKE ALL ON TABLE public.guest_sponsorships FROM anon;

-- 5. Add missing foreign-key indexes on public.event_whatsapp_registrations
CREATE INDEX IF NOT EXISTS event_whatsapp_registrations_matched_user_id_idx
  ON public.event_whatsapp_registrations (matched_user_id);

CREATE INDEX IF NOT EXISTS event_whatsapp_registrations_source_inbound_message_id_idx
  ON public.event_whatsapp_registrations (source_inbound_message_id);

COMMIT;
