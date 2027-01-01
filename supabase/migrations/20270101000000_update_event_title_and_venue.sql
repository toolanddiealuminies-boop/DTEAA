-- Update event title, venue, and description for slug 'alumni-meet-2027'
-- to "Grand Trio Festival & ALUMNI MEET 2027" at "Institute of Tool Engineering, Dindigul".
-- Also refreshes cached eventTitle / eventLocation inside any active WhatsApp flow_data drafts.

BEGIN;

UPDATE public.events
SET
  title = 'Grand Trio Festival & ALUMNI MEET 2027',
  location = 'Institute of Tool Engineering, Dindigul',
  description = CASE
    WHEN description IS NULL THEN NULL
    WHEN position('Grand Trio Festival & ALUMNI MEET 2027' in description) > 0 THEN description
    ELSE replace(description, 'ALUMNI MEET 2027', 'Grand Trio Festival & ALUMNI MEET 2027')
  END,
  updated_at = now()
WHERE slug = 'alumni-meet-2027';

UPDATE public.whatsapp_conversations
SET flow_data =
  CASE
    WHEN flow_data ? 'eventTitle' AND flow_data->>'eventTitle' = 'ALUMNI MEET 2027'
      THEN jsonb_set(
        CASE
          WHEN flow_data ? 'eventLocation' AND flow_data->>'eventLocation' = 'Sentha Mahal, Dindigul, Tamil Nadu'
            THEN jsonb_set(flow_data, '{eventLocation}', to_jsonb('Institute of Tool Engineering, Dindigul'::text))
          ELSE flow_data
        END,
        '{eventTitle}',
        to_jsonb('Grand Trio Festival & ALUMNI MEET 2027'::text)
      )
    WHEN flow_data ? 'eventLocation' AND flow_data->>'eventLocation' = 'Sentha Mahal, Dindigul, Tamil Nadu'
      THEN jsonb_set(flow_data, '{eventLocation}', to_jsonb('Institute of Tool Engineering, Dindigul'::text))
    ELSE flow_data
  END
WHERE current_flow IS NOT NULL
  AND (
    flow_data->>'eventTitle' = 'ALUMNI MEET 2027'
    OR flow_data->>'eventLocation' = 'Sentha Mahal, Dindigul, Tamil Nadu'
  );

COMMIT;
