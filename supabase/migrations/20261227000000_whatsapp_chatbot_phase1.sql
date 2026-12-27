-- DTEAA WhatsApp chatbot - Phase 1 conversation storage.
-- The webhook uses the Supabase service role from a server-side Edge Function.
-- No direct browser access is granted to anon or authenticated roles.

BEGIN;

CREATE TABLE IF NOT EXISTS public.whatsapp_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164 TEXT NOT NULL UNIQUE
    CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  preferred_language TEXT
    CHECK (preferred_language IN ('en', 'ta')),
  current_flow TEXT,
  current_step TEXT NOT NULL DEFAULT 'choose_language',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'closed', 'handed_off')),
  last_inbound_at TIMESTAMPTZ,
  last_outbound_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL
    REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
  provider_message_id TEXT NOT NULL UNIQUE,
  direction TEXT NOT NULL
    CHECK (direction IN ('inbound', 'outbound')),
  message_type TEXT NOT NULL DEFAULT 'text',
  text_body TEXT,
  processing_status TEXT NOT NULL DEFAULT 'received'
    CHECK (processing_status IN ('received', 'processed', 'failed')),
  delivery_status TEXT
    CHECK (delivery_status IN ('sent', 'delivered', 'read', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_conversations_status_updated_idx
  ON public.whatsapp_conversations (status, updated_at DESC);

CREATE INDEX IF NOT EXISTS whatsapp_messages_conversation_created_idx
  ON public.whatsapp_messages (conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS whatsapp_messages_inbound_pending_idx
  ON public.whatsapp_messages (created_at)
  WHERE direction = 'inbound' AND processing_status IN ('received', 'failed');

ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.whatsapp_conversations FROM anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_messages FROM anon, authenticated;

GRANT ALL ON TABLE public.whatsapp_conversations TO service_role;
GRANT ALL ON TABLE public.whatsapp_messages TO service_role;

COMMIT;
