-- Fix PL/pgSQL 42702 ambiguity between parameter pass_out_year and
-- public.alumni_id_sequences.pass_out_year in ON CONFLICT clause.
-- Preserves exact parameter name pass_out_year for App.tsx RPC callers.

BEGIN;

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
  ON CONFLICT ON CONSTRAINT alumni_id_sequences_pkey DO UPDATE
    SET last_seq = GREATEST(public.alumni_id_sequences.last_seq, v_existing_max) + 1,
        updated_at = now()
  RETURNING public.alumni_id_sequences.last_seq INTO next_seq;

  v_padded := CASE
    WHEN next_seq < 10000 THEN LPAD(next_seq::TEXT, 4, '0')
    ELSE next_seq::TEXT
  END;

  RETURN 'DTEAA-' || v_year || '-' || v_padded;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_next_alumni_id(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_next_alumni_id(text) TO authenticated, service_role;

COMMIT;
