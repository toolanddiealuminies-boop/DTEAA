-- DTEAA WhatsApp chatbot - Fix corrupted E.164 CHECK constraint on public.whatsapp_outbox.
-- Do NOT modify already-applied migrations (20261227000000 or 20261227010000).
--
-- Root cause:
--   In production, whatsapp_outbox_recipient_phone_e164_check was applied with a
--   double-escaped backslash pattern (chr(92) repeated twice before '+'), which
--   matches one or more literal backslashes instead of a leading '+' and rejects
--   every valid E.164 phone number with SQLSTATE 23514.
--
-- Fix:
--   Replace the constraint using the character class '[+]' instead of an escaped
--   plus sign. The pattern '^[+][1-9][0-9]{7,14}$' enforces the exact same E.164
--   rule while containing zero backslash characters, preventing escaping
--   corruption. This migration is additive/idempotent and intentionally contains
--   zero backslashes (even in comments).

BEGIN;

ALTER TABLE public.whatsapp_outbox
  DROP CONSTRAINT IF EXISTS whatsapp_outbox_recipient_phone_e164_check;

ALTER TABLE public.whatsapp_outbox
  ADD CONSTRAINT whatsapp_outbox_recipient_phone_e164_check
  CHECK (recipient_phone_e164 ~ '^[+][1-9][0-9]{7,14}$');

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
    AND c.relname = 'whatsapp_outbox'
    AND con.conname = 'whatsapp_outbox_recipient_phone_e164_check'
    AND con.contype = 'c';

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Missing whatsapp_outbox_recipient_phone_e164_check on public.whatsapp_outbox';
  END IF;

  IF position('^[+][1-9][0-9]{7,14}$' IN v_def) = 0 THEN
    RAISE EXCEPTION 'Unexpected constraint definition: %', v_def;
  END IF;

  IF position(chr(92) IN v_def) > 0 THEN
    RAISE EXCEPTION 'Constraint definition must not contain backslashes: %', v_def;
  END IF;

  IF NOT ('+919884918527' ~ '^[+][1-9][0-9]{7,14}$') THEN
    RAISE EXCEPTION 'Valid E.164 number failed constraint check';
  END IF;

  IF (chr(92) || '919884918527') ~ '^[+][1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'Backslash-prefixed number unexpectedly passed constraint check';
  END IF;

  IF '919884918527' ~ '^[+][1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'Number without leading plus unexpectedly passed constraint check';
  END IF;

  IF '+0123456789' ~ '^[+][1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'Leading-zero country code unexpectedly passed constraint check';
  END IF;
END;
$$;

COMMIT;
