import { createClient } from "npm:@supabase/supabase-js@2.75.1";
import {
  fallbackReply,
  isValidE164,
  mainMenu,
  normalizeCommand,
  parseLanguageChoice,
  phaseOneOptionReply,
  languagePrompt,
  unsupportedMessageReply,
  verifyMetaSignature,
  type Locale,
} from "./helpers.ts";

type WhatsAppTextMessage = {
  from?: string;
  id?: string;
  type?: string;
  text?: { body?: string };
};

type WhatsAppStatus = {
  id?: string;
  status?: "sent" | "delivered" | "read" | "failed";
};

type WhatsAppWebhookBody = {
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: { phone_number_id?: string };
        messages?: WhatsAppTextMessage[];
        statuses?: WhatsAppStatus[];
      };
    }>;
  }>;
};

type Conversation = {
  id: string;
  preferred_language: Locale | null;
  current_step: string;
  status: "active" | "closed" | "handed_off";
};

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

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

async function sendWhatsAppText(
  to: string,
  body: string,
): Promise<string> {
  const graphVersion = requiredEnv("WHATSAPP_GRAPH_API_VERSION");
  const phoneNumberId = requiredEnv("WHATSAPP_PHONE_NUMBER_ID");
  const accessToken = requiredEnv("WHATSAPP_ACCESS_TOKEN");

  if (!/^v\d+\.\d+$/.test(graphVersion)) {
    throw new Error("WHATSAPP_GRAPH_API_VERSION must look like vNN.N");
  }

  const response = await fetch(
    `https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: to.replace(/^\+/, ""),
        type: "text",
        text: { preview_url: false, body },
      }),
    },
  );

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    // Avoid logging access tokens or full provider responses, which can contain PII.
    console.error("WhatsApp send failed", { status: response.status });
    throw new Error("WhatsApp provider rejected the outbound message");
  }

  const messageId = result?.messages?.[0]?.id;
  if (typeof messageId !== "string") {
    throw new Error("WhatsApp provider did not return a message ID");
  }
  return messageId;
}

async function sendAndRecord(
  admin: ReturnType<typeof getAdminClient>,
  conversationId: string,
  to: string,
  body: string,
): Promise<void> {
  const providerMessageId = await sendWhatsAppText(to, body);
  const { error } = await admin.from("whatsapp_messages").insert({
    conversation_id: conversationId,
    provider_message_id: providerMessageId,
    direction: "outbound",
    message_type: "text",
    text_body: body,
    processing_status: "processed",
    delivery_status: "sent",
  });
  if (error) {
    console.error("Could not persist outbound WhatsApp message", {
      code: error.code,
    });
  }
}

async function getOrCreateConversation(
  admin: ReturnType<typeof getAdminClient>,
  phoneE164: string,
): Promise<Conversation> {
  const now = new Date().toISOString();
  const { data, error } = await admin
    .from("whatsapp_conversations")
    .upsert(
      { phone_e164: phoneE164, last_inbound_at: now, updated_at: now },
      { onConflict: "phone_e164" },
    )
    .select("id, preferred_language, current_step, status")
    .single();

  if (error || !data) {
    console.error("Could not load WhatsApp conversation", { code: error?.code });
    throw new Error("Could not load conversation");
  }
  return data as Conversation;
}

async function updateConversation(
  admin: ReturnType<typeof getAdminClient>,
  conversationId: string,
  changes: Record<string, unknown>,
): Promise<void> {
  const { error } = await admin
    .from("whatsapp_conversations")
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq("id", conversationId);

  if (error) {
    console.error("Could not update WhatsApp conversation", { code: error.code });
    throw new Error("Could not update conversation");
  }
}

async function processInboundMessage(
  admin: ReturnType<typeof getAdminClient>,
  message: WhatsAppTextMessage,
): Promise<void> {
  if (!message.id || !message.from) return;

  const phoneE164 = `+${message.from.replace(/^\+/, "")}`;
  if (!isValidE164(phoneE164)) {
    console.warn("Ignoring WhatsApp message with invalid sender format");
    return;
  }

  const conversation = await getOrCreateConversation(admin, phoneE164);

  // Meta may retry webhook deliveries. A completed message must not be answered twice.
  const { data: existing, error: lookupError } = await admin
    .from("whatsapp_messages")
    .select("id, processing_status")
    .eq("provider_message_id", message.id)
    .maybeSingle();

  if (lookupError) throw new Error("Could not check message idempotency");
  if (existing?.processing_status === "processed") return;

  if (!existing) {
    const { error: insertError } = await admin.from("whatsapp_messages").insert({
      conversation_id: conversation.id,
      provider_message_id: message.id,
      direction: "inbound",
      message_type: message.type ?? "unknown",
      text_body: message.type === "text" ? (message.text?.body ?? null) : null,
      processing_status: "received",
    });

    if (insertError && insertError.code !== "23505") {
      console.error("Could not persist inbound WhatsApp message", {
        code: insertError.code,
      });
      throw new Error("Could not persist inbound message");
    }
  } else {
    await admin.from("whatsapp_messages")
      .update({ processing_status: "received" })
      .eq("provider_message_id", message.id);
  }

  let reply: string;
  const isText = message.type === "text" && typeof message.text?.body === "string";
  const incomingText = isText ? message.text!.body!.trim() : "";
  const normalized = normalizeCommand(incomingText);
  let locale = conversation.preferred_language;

  if (!isText) {
    reply = unsupportedMessageReply(locale ?? "en");
  } else if (!locale) {
    const selectedLocale = parseLanguageChoice(incomingText);
    if (!selectedLocale) {
      await updateConversation(admin, conversation.id, { current_step: "choose_language" });
      reply = languagePrompt();
    } else {
      locale = selectedLocale;
      await updateConversation(admin, conversation.id, {
        preferred_language: selectedLocale,
        current_step: "main_menu",
        status: "active",
      });
      reply = mainMenu(selectedLocale);
    }
  } else if (
    ["menu", "start", "0", "hi", "hello", "vanakkam", "வணக்கம்"].includes(normalized)
  ) {
    await updateConversation(admin, conversation.id, {
      current_step: "main_menu",
      status: "active",
    });
    reply = mainMenu(locale);
  } else if (/^[1-5]$/.test(normalized)) {
    await updateConversation(admin, conversation.id, {
      current_step: "main_menu",
      status: "active",
    });
    reply = phaseOneOptionReply(locale, normalized);
  } else {
    reply = fallbackReply(locale);
  }

  await sendAndRecord(admin, conversation.id, phoneE164, reply);
  const { error: markError } = await admin
    .from("whatsapp_messages")
    .update({ processing_status: "processed" })
    .eq("provider_message_id", message.id);

  if (markError) {
    console.error("Could not mark inbound WhatsApp message as processed", {
      code: markError.code,
    });
    throw new Error("Could not complete inbound message");
  }
}

async function updateDeliveryStatus(
  admin: ReturnType<typeof getAdminClient>,
  status: WhatsAppStatus,
): Promise<void> {
  if (!status.id || !status.status) return;
  const { error } = await admin
    .from("whatsapp_messages")
    .update({ delivery_status: status.status })
    .eq("provider_message_id", status.id)
    .eq("direction", "outbound");

  if (error) {
    console.error("Could not update WhatsApp delivery status", {
      code: error.code,
    });
  }
}

function verifyWebhookHandshake(request: Request): Response {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const expectedToken = requiredEnv("WHATSAPP_VERIFY_TOKEN");

  if (mode === "subscribe" && token === expectedToken && challenge) {
    return new Response(challenge, {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  return new Response("Forbidden", { status: 403 });
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === "GET") {
    try {
      return verifyWebhookHandshake(request);
    } catch (error) {
      console.error("WhatsApp webhook verification is not configured", {
        message: error instanceof Error ? error.message : "unknown error",
      });
      return new Response("Webhook verification is not configured", { status: 500 });
    }
  }

  if (request.method !== "POST") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { allow: "GET, POST" },
    });
  }

  const rawBody = await request.text();
  const appSecret = Deno.env.get("META_APP_SECRET") ?? "";
  const signatureValid = await verifyMetaSignature(
    rawBody,
    request.headers.get("x-hub-signature-256"),
    appSecret,
  );

  if (!signatureValid) {
    return new Response("Invalid webhook signature", { status: 401 });
  }

  let payload: WhatsAppWebhookBody;
  try {
    payload = JSON.parse(rawBody) as WhatsAppWebhookBody;
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }

  try {
    const admin = getAdminClient();
    const expectedPhoneNumberId = requiredEnv("WHATSAPP_PHONE_NUMBER_ID");

    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (!value) continue;

        const receivedPhoneNumberId = value.metadata?.phone_number_id;
        if (
          receivedPhoneNumberId &&
          receivedPhoneNumberId !== expectedPhoneNumberId
        ) {
          console.warn("Ignoring webhook event for an unexpected phone number ID");
          continue;
        }

        for (const status of value.statuses ?? []) {
          await updateDeliveryStatus(admin, status);
        }

        for (const message of value.messages ?? []) {
          await processInboundMessage(admin, message);
        }
      }
    }

    return jsonResponse({ received: true });
  } catch (error) {
    console.error("WhatsApp webhook processing failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return jsonResponse({ error: "Webhook processing failed" }, 500);
  }
});
