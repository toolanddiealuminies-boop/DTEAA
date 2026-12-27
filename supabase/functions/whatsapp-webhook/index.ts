import { createClient } from "@supabase/supabase-js";
import { createWebhookHandler } from "./handler.ts";
import {
  createSupabaseWhatsAppStore,
  createWhatsAppGraphSender,
} from "./store.ts";

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function getAdminClient() {
  return createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

const handleRequest = createWebhookHandler({
  getConfig: () => ({
    verifyToken: Deno.env.get("WHATSAPP_VERIFY_TOKEN"),
    metaAppSecret: Deno.env.get("META_APP_SECRET"),
    expectedPhoneNumberId: Deno.env.get("WHATSAPP_PHONE_NUMBER_ID"),
  }),
  getStore: () => createSupabaseWhatsAppStore(getAdminClient()),
  getSender: () =>
    createWhatsAppGraphSender({
      graphApiVersion: Deno.env.get("WHATSAPP_GRAPH_API_VERSION"),
      phoneNumberId: Deno.env.get("WHATSAPP_PHONE_NUMBER_ID"),
      accessToken: Deno.env.get("WHATSAPP_ACCESS_TOKEN"),
    }),
});

Deno.serve(handleRequest);
