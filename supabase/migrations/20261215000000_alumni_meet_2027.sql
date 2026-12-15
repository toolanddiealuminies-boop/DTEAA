-- ============================================
-- ALUMNI MEET 2027: event data and registration
-- ============================================
-- Extends the existing events and event_registrations tables. Safe to re-run.
-- Rows for events without a slug in public.events (e.g. 'alumni-meet-2026')
-- keep their current behaviour and are not modified.
--
-- event_registrations.event_id is TEXT and holds the event slug.
-- event_registrations.total_participants is the total number of attendees.

BEGIN;

-- --------------------------------------------
-- 1. EVENTS
-- --------------------------------------------
CREATE TABLE IF NOT EXISTS public.events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  title TEXT NOT NULL,
  date DATE NOT NULL,
  location TEXT,
  description TEXT,
  is_active BOOLEAN DEFAULT true,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS registration_deadline TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS banner_url TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS events_slug_key ON public.events (slug);

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

-- The homepage announcement is public, so signed-out visitors can read active events.
DROP POLICY IF EXISTS "Public can view active events" ON public.events;
CREATE POLICY "Public can view active events"
  ON public.events FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "Admins can manage events" ON public.events;
CREATE POLICY "Admins can manage events"
  ON public.events FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

GRANT SELECT ON public.events TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO authenticated;

-- --------------------------------------------
-- 2. EVENT REGISTRATIONS
-- --------------------------------------------
ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS attendance_status TEXT,
  ADD COLUMN IF NOT EXISTS family_member_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL;

-- Zero attendees is valid only for rows that use attendance_status.
ALTER TABLE public.event_registrations
  DROP CONSTRAINT IF EXISTS event_registrations_total_participants_check;
ALTER TABLE public.event_registrations
  ADD CONSTRAINT event_registrations_total_participants_check
  CHECK (total_participants > 0 OR (total_participants = 0 AND attendance_status IS NOT NULL));

ALTER TABLE public.event_registrations
  DROP CONSTRAINT IF EXISTS event_registrations_attendance_check;
ALTER TABLE public.event_registrations
  ADD CONSTRAINT event_registrations_attendance_check
  CHECK (
    CASE
      WHEN attendance_status IS NULL THEN family_member_count = 0
      WHEN total_participants IS NULL THEN false
      WHEN attendance_status = 'attending_without_family'
        THEN attending AND family_member_count = 0 AND total_participants = 1
      WHEN attendance_status = 'attending_with_family'
        THEN attending AND family_member_count BETWEEN 1 AND 20
             AND total_participants = 1 + family_member_count
      WHEN attendance_status = 'not_attending'
        THEN NOT attending AND family_member_count = 0 AND total_participants = 0
      ELSE false
    END
  );

-- UNIQUE (user_id, event_id) already exists; the composite index serves admin counts.
CREATE INDEX IF NOT EXISTS idx_event_registrations_event_attendance
  ON public.event_registrations (event_id, attendance_status);

-- --------------------------------------------
-- 3. SERVER-SIDE RULES
-- --------------------------------------------
-- Derives totals, pins identity to the profile and enforces the deadline, so
-- calling the API directly cannot bypass the registration form.
CREATE OR REPLACE FUNCTION public.enforce_event_registration()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  -- No auth.uid() means the SQL editor or service role; RLS already blocks anon.
  v_restricted BOOLEAN := auth.uid() IS NOT NULL AND NOT public.is_admin();
BEGIN
  IF TG_OP = 'UPDATE' AND v_restricted
     AND (NEW.event_id, NEW.user_id) IS DISTINCT FROM (OLD.event_id, OLD.user_id) THEN
    RAISE EXCEPTION 'A registration cannot be moved to another event or member.';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE slug = NEW.event_id;

  IF NOT FOUND THEN
    IF NEW.attendance_status IS NOT NULL THEN
      RAISE EXCEPTION 'This event does not exist.';
    END IF;
    RETURN NEW; -- Event not managed in public.events: leave as is.
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = NEW.user_id;

  IF v_restricted THEN
    IF v_event.is_active IS NOT TRUE THEN
      RAISE EXCEPTION 'Registration for this event is not open.';
    END IF;
    -- Without a deadline, responses close at the end of the event day (IST).
    IF now() > COALESCE(
      v_event.registration_deadline,
      (v_event.date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
    ) THEN
      RAISE EXCEPTION 'The registration deadline has passed. Responses can no longer be changed.';
    END IF;
    IF v_profile.status = 'rejected' THEN
      RAISE EXCEPTION 'Your membership must be approved or under review to register for this event.';
    END IF;
  END IF;

  NEW.family_member_count := COALESCE(NEW.family_member_count, 0);

  IF NEW.attendance_status = 'attending_with_family' THEN
    IF NEW.family_member_count NOT BETWEEN 1 AND 20 THEN
      RAISE EXCEPTION 'Enter between 1 and 20 accompanying family members.';
    END IF;
  ELSIF NEW.attendance_status IN ('attending_without_family', 'not_attending') THEN
    IF NEW.family_member_count <> 0 THEN
      RAISE EXCEPTION 'Family members can only be added when attending with family.';
    END IF;
  ELSE
    RAISE EXCEPTION 'Choose whether you will be attending.';
  END IF;

  NEW.attending := NEW.attendance_status <> 'not_attending';
  NEW.total_participants :=
    CASE WHEN NEW.attending THEN 1 + NEW.family_member_count ELSE 0 END;
  NEW.alumni_id := v_profile.alumni_id;
  NEW.updated_at := now();

  -- There is no payment step. Staying 'pending' also keeps these rows out of the
  -- "generate missing invoices" action, which bills every approved registration.
  NEW.status := 'pending';
  NEW.payment_receipt := NULL;
  NEW.amount_paid := NULL;

  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
  ELSE
    NEW.created_at := OLD.created_at;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_event_registration() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_event_registration ON public.event_registrations;
CREATE TRIGGER enforce_event_registration
  BEFORE INSERT OR UPDATE ON public.event_registrations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_event_registration();

-- Existing policies already limit members to their own rows and let admins read
-- all rows. They are restated so the migration does not depend on prior state.
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own registrations" ON public.event_registrations;
CREATE POLICY "Users can view their own registrations"
  ON public.event_registrations FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own registrations" ON public.event_registrations;
CREATE POLICY "Users can insert their own registrations"
  ON public.event_registrations FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own registrations" ON public.event_registrations;
CREATE POLICY "Users can update their own registrations"
  ON public.event_registrations FOR UPDATE
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can view all registrations" ON public.event_registrations;
CREATE POLICY "Admins can view all registrations"
  ON public.event_registrations FOR SELECT USING (public.is_admin());

-- --------------------------------------------
-- 4. EVENT RECORD
-- --------------------------------------------
-- DO NOTHING keeps later admin edits if this file is run again.
INSERT INTO public.events (slug, title, date, location, description, is_active)
VALUES (
  'alumni-meet-2027',
  'ALUMNI MEET 2027',
  DATE '2027-01-17',
  'Sentha Mahal, Dindigul, Tamil Nadu',
  'Let''s reconnect, relive memories, and celebrate our alumni community! Join us for ALUMNI MEET 2027.',
  true
)
ON CONFLICT (slug) DO NOTHING;

COMMIT;
