-- Donations for events in public.events, stored in the existing sponsorship
-- tables so that admin approval, invoices and exports keep working.
BEGIN;

-- NULL means the 2026 meet, as before.
ALTER TABLE public.guest_sponsorships ADD COLUMN IF NOT EXISTS event_id TEXT;

-- Only administrators may approve. Submissions made directly through the API
-- must belong to the caller and start as pending.
DROP POLICY IF EXISTS "Users can update their own sponsorships" ON public.event_sponsorships;

DROP POLICY IF EXISTS "Users can insert their own sponsorships" ON public.event_sponsorships;
CREATE POLICY "Users can insert their own sponsorships"
  ON public.event_sponsorships FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND status = 'pending');

DROP POLICY IF EXISTS "Anyone can insert guest sponsorships" ON public.guest_sponsorships;
CREATE POLICY "Anyone can insert guest sponsorships"
  ON public.guest_sponsorships FOR INSERT
  WITH CHECK (status = 'pending');

-- Receipts show bank details, so this bucket is private. Admins open them
-- through short-lived signed links.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('donation-receipts', 'donation-receipts', false, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Members can upload donation receipts" ON storage.objects;
CREATE POLICY "Members can upload donation receipts"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'donation-receipts'
              AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Guests can upload donation receipts" ON storage.objects;
CREATE POLICY "Guests can upload donation receipts"
  ON storage.objects FOR INSERT TO anon
  WITH CHECK (bucket_id = 'donation-receipts'
              AND (storage.foldername(name))[1] = 'guest');

DROP POLICY IF EXISTS "Admins can view donation receipts" ON storage.objects;
CREATE POLICY "Admins can view donation receipts"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'donation-receipts' AND public.is_admin());

-- Members are identified by their login; everyone else gives contact details.
CREATE OR REPLACE FUNCTION public.submit_donation(
  p_event_id TEXT,
  p_amount INTEGER,
  p_receipt_path TEXT,
  p_full_name TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_is_member BOOLEAN;
  v_id UUID;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.events
    WHERE slug = p_event_id AND is_active
      AND now() <= (date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
  ) THEN
    RAISE EXCEPTION 'Donations for this event are closed.';
  END IF;

  IF p_amount IS NULL OR p_amount NOT BETWEEN 1 AND 1000000 THEN
    RAISE EXCEPTION 'Enter an amount from ₹1 to ₹10,00,000.';
  END IF;

  IF p_receipt_path IS NULL
     OR split_part(p_receipt_path, '/', 1) <> COALESCE(v_user_id::text, 'guest')
     OR NOT EXISTS (
       SELECT 1 FROM storage.objects
       WHERE bucket_id = 'donation-receipts' AND name = p_receipt_path
     ) THEN
    RAISE EXCEPTION 'Upload your payment receipt and try again.';
  END IF;

  -- Serialises retries of one upload, so it is never recorded twice.
  PERFORM pg_advisory_xact_lock(hashtext(p_receipt_path));
  SELECT id INTO v_id FROM public.event_sponsorships WHERE payment_receipt = p_receipt_path
  UNION ALL
  SELECT id FROM public.guest_sponsorships WHERE payment_receipt = p_receipt_path
  LIMIT 1;
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  v_is_member := v_user_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.personal_details WHERE user_id = v_user_id);

  IF v_is_member THEN
    INSERT INTO public.event_sponsorships (user_id, alumni_id, event_id, amount, payment_receipt, status)
    VALUES (
      v_user_id,
      (SELECT alumni_id FROM public.profiles WHERE id = v_user_id),
      p_event_id, p_amount, p_receipt_path, 'pending'
    )
    RETURNING id INTO v_id;
  ELSE
    IF length(trim(COALESCE(p_full_name, ''))) NOT BETWEEN 2 AND 100 THEN
      RAISE EXCEPTION 'Enter your name.';
    END IF;
    IF length(COALESCE(p_email, '')) > 254
       OR COALESCE(p_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
      RAISE EXCEPTION 'Enter a valid email address.';
    END IF;
    IF COALESCE(p_phone, '') !~ '^\+?[0-9 -]{7,20}$' THEN
      RAISE EXCEPTION 'Enter a valid phone number.';
    END IF;
    INSERT INTO public.guest_sponsorships (full_name, email, phone, event_id, amount, payment_receipt, status)
    VALUES (trim(p_full_name), p_email, p_phone, p_event_id, p_amount, p_receipt_path, 'pending')
    RETURNING id INTO v_id;
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_donation(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_donation(TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

COMMIT;
