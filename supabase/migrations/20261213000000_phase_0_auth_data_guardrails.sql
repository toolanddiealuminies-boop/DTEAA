-- Phase 0: authentication data guardrails
-- This migration is intentionally fail-closed. Review/fix legacy mobile values
-- before applying it to production. It never guesses at unrecognized numbers.

DO $$
DECLARE
  invalid_mobile_count integer;
  duplicate_mobile_groups integer;
  blank_email_count integer;
  duplicate_email_groups integer;
BEGIN
  SELECT count(*)
    INTO invalid_mobile_count
  FROM public.contact_details
  WHERE mobile IS NOT NULL
    AND btrim(mobile) <> ''
    AND (
      CASE
        WHEN btrim(mobile) ~ '^\\+[1-9][0-9]{7,14}$' THEN btrim(mobile)
        WHEN regexp_replace(btrim(mobile), '[^0-9]', '', 'g') ~ '^[6-9][0-9]{9}$'
          THEN '+91' || regexp_replace(btrim(mobile), '[^0-9]', '', 'g')
        WHEN regexp_replace(btrim(mobile), '[^0-9]', '', 'g') ~ '^0[6-9][0-9]{9}$'
          THEN '+91' || substr(regexp_replace(btrim(mobile), '[^0-9]', '', 'g'), 2)
        WHEN regexp_replace(btrim(mobile), '[^0-9]', '', 'g') ~ '^91[6-9][0-9]{9}$'
          THEN '+' || regexp_replace(btrim(mobile), '[^0-9]', '', 'g')
        ELSE NULL
      END
    ) IS NULL;

  IF invalid_mobile_count > 0 THEN
    RAISE EXCEPTION
      'Phase 0 stopped: % contact mobile value(s) need manual review before normalization.',
      invalid_mobile_count;
  END IF;

  SELECT count(*)
    INTO duplicate_mobile_groups
  FROM (
    SELECT normalized_mobile
    FROM (
      SELECT CASE
        WHEN btrim(mobile) ~ '^\\+[1-9][0-9]{7,14}$' THEN btrim(mobile)
        WHEN regexp_replace(btrim(mobile), '[^0-9]', '', 'g') ~ '^[6-9][0-9]{9}$'
          THEN '+91' || regexp_replace(btrim(mobile), '[^0-9]', '', 'g')
        WHEN regexp_replace(btrim(mobile), '[^0-9]', '', 'g') ~ '^0[6-9][0-9]{9}$'
          THEN '+91' || substr(regexp_replace(btrim(mobile), '[^0-9]', '', 'g'), 2)
        WHEN regexp_replace(btrim(mobile), '[^0-9]', '', 'g') ~ '^91[6-9][0-9]{9}$'
          THEN '+' || regexp_replace(btrim(mobile), '[^0-9]', '', 'g')
        ELSE NULL
      END AS normalized_mobile
      FROM public.contact_details
      WHERE mobile IS NOT NULL AND btrim(mobile) <> ''
    ) candidates
    GROUP BY normalized_mobile
    HAVING count(*) > 1
  ) duplicates;

  IF duplicate_mobile_groups > 0 THEN
    RAISE EXCEPTION
      'Phase 0 stopped: % duplicate normalized mobile group(s) need resolution.',
      duplicate_mobile_groups;
  END IF;

  SELECT count(*)
    INTO blank_email_count
  FROM public.personal_details
  WHERE email IS NULL OR btrim(email) = '';

  IF blank_email_count > 0 THEN
    RAISE EXCEPTION
      'Phase 0 stopped: % personal email value(s) are blank.',
      blank_email_count;
  END IF;

  SELECT count(*)
    INTO duplicate_email_groups
  FROM (
    SELECT lower(btrim(email))
    FROM public.personal_details
    GROUP BY lower(btrim(email))
    HAVING count(*) > 1
  ) duplicates;

  IF duplicate_email_groups > 0 THEN
    RAISE EXCEPTION
      'Phase 0 stopped: % case-insensitive duplicate email group(s) need resolution.',
      duplicate_email_groups;
  END IF;
END;
$$;

-- Normalize only formats explicitly recognized above.
UPDATE public.contact_details
SET mobile = CASE
  WHEN btrim(mobile) ~ '^\\+[1-9][0-9]{7,14}$'
    THEN btrim(mobile)
  WHEN regexp_replace(btrim(mobile), '[^0-9]', '', 'g') ~ '^[6-9][0-9]{9}$'
    THEN '+91' || regexp_replace(btrim(mobile), '[^0-9]', '', 'g')
  WHEN regexp_replace(btrim(mobile), '[^0-9]', '', 'g') ~ '^0[6-9][0-9]{9}$'
    THEN '+91' || substr(regexp_replace(btrim(mobile), '[^0-9]', '', 'g'), 2)
  WHEN regexp_replace(btrim(mobile), '[^0-9]', '', 'g') ~ '^91[6-9][0-9]{9}$'
    THEN '+' || regexp_replace(btrim(mobile), '[^0-9]', '', 'g')
  ELSE NULL
END
WHERE mobile IS NOT NULL AND btrim(mobile) <> '';

-- Blank optional contact numbers are represented as NULL, not empty strings.
UPDATE public.contact_details
SET mobile = NULL
WHERE mobile IS NOT NULL AND btrim(mobile) = '';

ALTER TABLE public.contact_details
  ADD CONSTRAINT contact_details_mobile_e164_check
  CHECK (mobile IS NULL OR mobile ~ '^\\+[1-9][0-9]{7,14}$');

CREATE UNIQUE INDEX contact_details_mobile_e164_unique_idx
  ON public.contact_details (mobile)
  WHERE mobile IS NOT NULL;

-- personal_details.email remains NOT NULL. Phone-only registration must collect
-- a valid email address; a case-insensitive unique index prevents duplicates.
CREATE UNIQUE INDEX personal_details_email_lower_unique_idx
  ON public.personal_details (lower(btrim(email)));
