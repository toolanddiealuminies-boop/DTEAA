-- ============================================
-- ALUMNI MEET 2027: T-shirt size for attending alumni
-- ============================================
-- One T-shirt per attending alumnus. Safe to re-run.
-- Existing rows keep NULL; members who already said yes are asked for a size
-- the next time they update their response.

BEGIN;

ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS tshirt_size TEXT;

ALTER TABLE public.event_registrations
  DROP CONSTRAINT IF EXISTS event_registrations_tshirt_size_check;
ALTER TABLE public.event_registrations
  ADD CONSTRAINT event_registrations_tshirt_size_check
  CHECK (
    tshirt_size IS NULL
    OR (tshirt_size IN ('S', 'M', 'L', 'XL', 'XXL', '3XL')
        AND attendance_status IN ('attending_without_family', 'attending_with_family'))
  );

-- Same as 20261215000000_alumni_meet_2027.sql, plus the T-shirt size rules.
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
    NEW.tshirt_size := NULL;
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

  IF NEW.attendance_status = 'not_attending' THEN
    NEW.tshirt_size := NULL;
  ELSIF v_restricted AND NEW.tshirt_size IS NULL THEN
    RAISE EXCEPTION 'Choose your T-shirt size.';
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

COMMIT;
