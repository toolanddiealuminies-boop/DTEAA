import {
  bytesToHex,
  calculateBackoffSeconds,
  fallbackReply,
  isValidDeliveryStatusTransition,
  languagePrompt,
  mainMenu,
  phaseOneOptionReply,
  unsupportedMessageReply,
  type DeliveryStatus,
  type Locale,
} from "./helpers.ts";
import { createWebhookHandler, dispatchOutboxBatch } from "./handler.ts";
import {
  WhatsAppStoreError,
  createSupabaseWhatsAppStore,
  createWhatsAppGraphSender,
  type ClaimInboundInput,
  type ClaimInboundResult,
  type CompleteOutboxSentResult,
  type EnqueueOutboxInput,
  type EnqueueOutboxResult,
  type OutboxFailureResult,
  type OutboxItem,
  type SendTextResult,
  type WhatsAppGraphSender,
  type WhatsAppStore,
} from "./store.ts";
import type { SupabaseClient } from "@supabase/supabase-js";

const TEST_SECRET = "test-meta-app-secret";
const TEST_VERIFY_TOKEN = "test-verify-token-9f8e7d";
const TEST_PHONE_ID = "123456789012345";
const TEST_WEBHOOK_URL = "https://example.supabase.co/functions/v1/whatsapp-webhook";

async function signRaw(bytes: Uint8Array, secret = TEST_SECRET): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, buffer));
  return `sha256=${bytesToHex(digest)}`;
}

function makeMessagePayload(
  message: Record<string, unknown>,
  options: {
    object?: unknown;
    field?: unknown;
    phoneNumberId?: unknown;
  } = {},
) {
  const metadata = "phoneNumberId" in options
    ? (options.phoneNumberId === undefined ? {} : { phone_number_id: options.phoneNumberId })
    : { phone_number_id: TEST_PHONE_ID };

  return {
    object: "object" in options ? options.object : "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "field" in options ? options.field : "messages",
            value: {
              metadata,
              messages: [message],
            },
          },
        ],
      },
    ],
  };
}

function makeStatusPayload(statuses: Array<Record<string, unknown>>) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: TEST_PHONE_ID },
              statuses,
            },
          },
        ],
      },
    ],
  };
}

async function signedPost(
  payload: unknown,
  options: {
    secret?: string;
    signatureHeader?: string | null;
  } = {},
): Promise<Request> {
  const bytes = typeof payload === "string"
    ? new TextEncoder().encode(payload)
    : payload instanceof Uint8Array
    ? payload
    : new TextEncoder().encode(JSON.stringify(payload));

  const headers = new Headers({ "content-type": "application/json" });
  if (options.signatureHeader === undefined) {
    headers.set("x-hub-signature-256", await signRaw(bytes, options.secret ?? TEST_SECRET));
  } else if (options.signatureHeader !== null) {
    headers.set("x-hub-signature-256", options.signatureHeader);
  }

  return new Request(TEST_WEBHOOK_URL, {
    method: "POST",
    headers,
    body: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  });
}

type ConvRecord = {
  id: string;
  phoneE164: string;
  preferredLanguage: Locale | null;
  currentStep: string;
  status: "active" | "closed" | "handed_off";
  lastInboundAt: number;
  lastOutboundAt: number | null;
};

type MsgRecord = {
  id: string;
  conversationId: string;
  providerMessageId: string;
  direction: "inbound" | "outbound";
  messageType: string;
  textBody: string | null;
  processingStatus: "received" | "processing" | "processed" | "failed";
  claimToken: string | null;
  leaseExpiresAt: number | null;
  processingAttempts: number;
  deliveryStatus: DeliveryStatus | null;
  deliveryStatusUpdatedAt: string | null;
  lastError: string | null;
};

type OutboxRecord = {
  id: string;
  conversationId: string;
  inboundMessageId: string;
  recipientPhoneE164: string;
  textBody: string;
  status: "pending" | "dispatching" | "sent" | "failed";
  attemptCount: number;
  maxAttempts: number;
  nextAttemptAt: number;
  claimToken: string | null;
  leaseExpiresAt: number | null;
  providerMessageId: string | null;
  lastError: string | null;
  sentAt: number | null;
};

type PendingStatusRecord = {
  providerMessageId: string;
  deliveryStatus: DeliveryStatus;
  statusTimestamp: string | null;
};

// Synchronous JS state transitions faithfully mirror Postgres row-level locking
// and UNIQUE constraints in 20261227010000_whatsapp_chatbot_phase1_hardening.sql.
class InMemoryWhatsAppStore implements WhatsAppStore {
  nowMs = Date.parse("2026-12-27T12:00:00.000Z");
  conversations = new Map<string, ConvRecord>();
  messages = new Map<string, MsgRecord>();
  outbox = new Map<string, OutboxRecord>();
  pendingStatuses = new Map<string, PendingStatusRecord>();

  advanceSeconds(seconds: number) {
    this.nowMs += seconds * 1000;
  }

  getConversationByPhone(phone: string): ConvRecord | undefined {
    return this.conversations.get(phone);
  }

  getMessageByProviderId(providerMessageId: string): MsgRecord | undefined {
    return this.messages.get(providerMessageId);
  }

  listOutbox(): OutboxRecord[] {
    return Array.from(this.outbox.values());
  }

  private findMessageById(id: string): MsgRecord | undefined {
    for (const msg of this.messages.values()) {
      if (msg.id === id) return msg;
    }
    return undefined;
  }

  private findOutboxByInboundId(inboundId: string): OutboxRecord | undefined {
    for (const ob of this.outbox.values()) {
      if (ob.inboundMessageId === inboundId) return ob;
    }
    return undefined;
  }

  async claimInboundMessage(input: ClaimInboundInput): Promise<ClaimInboundResult> {
    const e164Re = /^[+][1-9][0-9]{7,14}$/;
    if (!e164Re.test(input.phoneE164)) {
      throw new WhatsAppStoreError("Check constraint violation", {
        operation: "claim_whatsapp_inbound_message",
        code: "23514",
        constraint: "whatsapp_conversations_phone_e164_check",
        relation: "whatsapp_conversations",
      });
    }

    let conv = this.conversations.get(input.phoneE164);
    if (!conv) {
      conv = {
        id: crypto.randomUUID(),
        phoneE164: input.phoneE164,
        preferredLanguage: null,
        currentStep: "choose_language",
        status: "active",
        lastInboundAt: this.nowMs,
        lastOutboundAt: null,
      };
      this.conversations.set(input.phoneE164, conv);
    } else {
      conv.lastInboundAt = Math.max(conv.lastInboundAt, this.nowMs);
    }

    const existing = this.messages.get(input.providerMessageId);
    if (!existing) {
      const id = crypto.randomUUID();
      const token = crypto.randomUUID();
      this.messages.set(input.providerMessageId, {
        id,
        conversationId: conv.id,
        providerMessageId: input.providerMessageId,
        direction: "inbound",
        messageType: input.messageType,
        textBody: input.textBody,
        processingStatus: "processing",
        claimToken: token,
        leaseExpiresAt: this.nowMs + input.leaseSeconds * 1000,
        processingAttempts: 1,
        deliveryStatus: null,
        deliveryStatusUpdatedAt: null,
        lastError: null,
      });
      return {
        claimed: true,
        claimOutcome: "claimed",
        conversationId: conv.id,
        preferredLanguage: conv.preferredLanguage,
        currentStep: conv.currentStep,
        conversationStatus: conv.status,
        inboundMessageId: id,
        claimToken: token,
        processingAttempts: 1,
      };
    }

    if (existing.direction !== "inbound") {
      return {
        claimed: false,
        claimOutcome: "conflict_non_inbound",
        conversationId: conv.id,
        preferredLanguage: conv.preferredLanguage,
        currentStep: conv.currentStep,
        conversationStatus: conv.status,
        inboundMessageId: null,
        claimToken: null,
        processingAttempts: 0,
      };
    }

    if (this.findOutboxByInboundId(existing.id)) {
      existing.processingStatus = "processed";
      existing.leaseExpiresAt = null;
      return {
        claimed: false,
        claimOutcome: "duplicate_already_enqueued",
        conversationId: conv.id,
        preferredLanguage: conv.preferredLanguage,
        currentStep: conv.currentStep,
        conversationStatus: conv.status,
        inboundMessageId: existing.id,
        claimToken: null,
        processingAttempts: existing.processingAttempts,
      };
    }

    if (existing.processingStatus === "processed") {
      return {
        claimed: false,
        claimOutcome: "duplicate_processed",
        conversationId: conv.id,
        preferredLanguage: conv.preferredLanguage,
        currentStep: conv.currentStep,
        conversationStatus: conv.status,
        inboundMessageId: existing.id,
        claimToken: null,
        processingAttempts: existing.processingAttempts,
      };
    }

    if (
      existing.processingStatus === "processing" &&
      existing.leaseExpiresAt !== null &&
      existing.leaseExpiresAt > this.nowMs
    ) {
      return {
        claimed: false,
        claimOutcome: "in_flight",
        conversationId: conv.id,
        preferredLanguage: conv.preferredLanguage,
        currentStep: conv.currentStep,
        conversationStatus: conv.status,
        inboundMessageId: existing.id,
        claimToken: null,
        processingAttempts: existing.processingAttempts,
      };
    }

    if (existing.processingAttempts >= input.maxAttempts) {
      existing.processingStatus = "failed";
      existing.leaseExpiresAt = null;
      existing.lastError = "max_processing_attempts_exceeded";
      return {
        claimed: false,
        claimOutcome: "max_attempts_exceeded",
        conversationId: conv.id,
        preferredLanguage: conv.preferredLanguage,
        currentStep: conv.currentStep,
        conversationStatus: conv.status,
        inboundMessageId: existing.id,
        claimToken: null,
        processingAttempts: existing.processingAttempts,
      };
    }

    const token = crypto.randomUUID();
    existing.processingStatus = "processing";
    existing.claimToken = token;
    existing.leaseExpiresAt = this.nowMs + input.leaseSeconds * 1000;
    existing.processingAttempts += 1;

    return {
      claimed: true,
      claimOutcome: "reclaimed",
      conversationId: conv.id,
      preferredLanguage: conv.preferredLanguage,
      currentStep: conv.currentStep,
      conversationStatus: conv.status,
      inboundMessageId: existing.id,
      claimToken: token,
      processingAttempts: existing.processingAttempts,
    };
  }

  async enqueueOutboxAndCompleteInbound(
    input: EnqueueOutboxInput,
  ): Promise<EnqueueOutboxResult> {
    const msg = this.findMessageById(input.inboundMessageId);
    if (
      !msg ||
      msg.claimToken !== input.claimToken ||
      msg.processingStatus !== "processing"
    ) {
      return { enqueued: false, outboxId: null, alreadyExisted: false };
    }

    const conv = Array.from(this.conversations.values()).find(
      (c) => c.id === input.conversationId,
    );
    const e164Re = /^[+][1-9][0-9]{7,14}$/;
    if (!e164Re.test(input.recipientPhoneE164)) {
      throw new WhatsAppStoreError("Check constraint violation", {
        operation: "enqueue_whatsapp_outbox_and_complete_inbound",
        code: "23514",
        constraint: "whatsapp_outbox_recipient_phone_e164_check",
        relation: "whatsapp_outbox",
      });
    }
    if (input.maxAttempts <= 0 || input.maxAttempts > 20) {
      throw new WhatsAppStoreError("Check constraint violation", {
        operation: "enqueue_whatsapp_outbox_and_complete_inbound",
        code: "23514",
        constraint: "whatsapp_outbox_max_attempts_check",
        relation: "whatsapp_outbox",
      });
    }
    if (
      input.conversationChanges.preferred_language !== undefined &&
      input.conversationChanges.preferred_language !== "en" &&
      input.conversationChanges.preferred_language !== "ta"
    ) {
      throw new WhatsAppStoreError("Check constraint violation", {
        operation: "enqueue_whatsapp_outbox_and_complete_inbound",
        code: "23514",
        constraint: "whatsapp_conversations_preferred_language_check",
        relation: "whatsapp_conversations",
      });
    }
    if (
      input.conversationChanges.status !== undefined &&
      !["active", "closed", "handed_off"].includes(input.conversationChanges.status)
    ) {
      throw new WhatsAppStoreError("Check constraint violation", {
        operation: "enqueue_whatsapp_outbox_and_complete_inbound",
        code: "23514",
        constraint: "whatsapp_conversations_status_check",
        relation: "whatsapp_conversations",
      });
    }
    if (conv) {
      if (input.conversationChanges.preferred_language) {
        conv.preferredLanguage = input.conversationChanges.preferred_language;
      }
      if (input.conversationChanges.current_step) {
        conv.currentStep = input.conversationChanges.current_step;
      }
      if (input.conversationChanges.status) {
        conv.status = input.conversationChanges.status;
      }
    }

    const existingOb = this.findOutboxByInboundId(input.inboundMessageId);
    let outboxId: string;
    let alreadyExisted = false;
    if (existingOb) {
      outboxId = existingOb.id;
      alreadyExisted = true;
    } else {
      outboxId = crypto.randomUUID();
      this.outbox.set(outboxId, {
        id: outboxId,
        conversationId: input.conversationId,
        inboundMessageId: input.inboundMessageId,
        recipientPhoneE164: input.recipientPhoneE164,
        textBody: input.replyBody,
        status: "pending",
        attemptCount: 0,
        maxAttempts: input.maxAttempts,
        nextAttemptAt: this.nowMs,
        claimToken: null,
        leaseExpiresAt: null,
        providerMessageId: null,
        lastError: null,
        sentAt: null,
      });
    }

    msg.processingStatus = "processed";
    msg.leaseExpiresAt = null;
    msg.lastError = null;
    return { enqueued: true, outboxId, alreadyExisted };
  }

  async markInboundFailed(
    inboundMessageId: string,
    claimToken: string,
    errorCode: string,
  ): Promise<boolean> {
    const msg = this.findMessageById(inboundMessageId);
    if (
      !msg ||
      msg.claimToken !== claimToken ||
      msg.processingStatus !== "processing"
    ) {
      return false;
    }
    msg.processingStatus = "failed";
    msg.leaseExpiresAt = null;
    msg.lastError = errorCode.slice(0, 200);
    return true;
  }

  async claimOutboxBatch(
    limit: number,
    leaseSeconds: number,
    outboxId: string | null = null,
  ): Promise<OutboxItem[]> {
    // Reap expired dispatching leases that have already exhausted max_attempts.
    for (const ob of this.outbox.values()) {
      if (outboxId && ob.id !== outboxId) continue;
      if (
        ob.status === "dispatching" &&
        ob.leaseExpiresAt !== null &&
        ob.leaseExpiresAt <= this.nowMs &&
        ob.attemptCount >= ob.maxAttempts
      ) {
        ob.status = "failed";
        ob.leaseExpiresAt = null;
        ob.lastError = ob.lastError ?? "dispatch_lease_expired_max_attempts";
      }
    }

    const due = Array.from(this.outbox.values())
      .filter((ob) => {
        if (outboxId && ob.id !== outboxId) return false;
        if (ob.attemptCount >= ob.maxAttempts) return false;
        if (ob.status === "pending" && ob.nextAttemptAt <= this.nowMs) return true;
        if (
          ob.status === "dispatching" &&
          ob.leaseExpiresAt !== null &&
          ob.leaseExpiresAt <= this.nowMs
        ) {
          return true;
        }
        return false;
      })
      .sort((a, b) => a.nextAttemptAt - b.nextAttemptAt)
      .slice(0, limit);

    return due.map((ob) => {
      const token = crypto.randomUUID();
      ob.status = "dispatching";
      ob.claimToken = token;
      ob.leaseExpiresAt = this.nowMs + leaseSeconds * 1000;
      ob.attemptCount += 1;
      return {
        outboxId: ob.id,
        conversationId: ob.conversationId,
        inboundMessageId: ob.inboundMessageId,
        recipientPhoneE164: ob.recipientPhoneE164,
        textBody: ob.textBody,
        claimToken: token,
        attemptCount: ob.attemptCount,
        maxAttempts: ob.maxAttempts,
      };
    });
  }

  async completeOutboxSent(
    outboxId: string,
    claimToken: string,
    providerMessageId: string,
  ): Promise<CompleteOutboxSentResult> {
    const ob = this.outbox.get(outboxId);
    if (!ob || ob.claimToken !== claimToken || ob.status !== "dispatching") {
      return { completed: false, finalDeliveryStatus: null };
    }

    let finalStatus: DeliveryStatus = "sent";
    let statusTs: string | null = new Date(this.nowMs).toISOString();
    const pending = this.pendingStatuses.get(providerMessageId);
    if (pending) {
      if (isValidDeliveryStatusTransition("sent", pending.deliveryStatus)) {
        finalStatus = pending.deliveryStatus;
        statusTs = pending.statusTimestamp ?? statusTs;
      }
      this.pendingStatuses.delete(providerMessageId);
    }

    if (!this.messages.has(providerMessageId)) {
      this.messages.set(providerMessageId, {
        id: crypto.randomUUID(),
        conversationId: ob.conversationId,
        providerMessageId,
        direction: "outbound",
        messageType: "text",
        textBody: ob.textBody,
        processingStatus: "processed",
        claimToken: null,
        leaseExpiresAt: null,
        processingAttempts: 1,
        deliveryStatus: finalStatus,
        deliveryStatusUpdatedAt: statusTs,
        lastError: null,
      });
    }

    ob.status = "sent";
    ob.providerMessageId = providerMessageId;
    ob.sentAt = this.nowMs;
    ob.leaseExpiresAt = null;
    ob.lastError = null;

    const conv = Array.from(this.conversations.values()).find(
      (c) => c.id === ob.conversationId,
    );
    if (conv) {
      conv.lastOutboundAt = Math.max(conv.lastOutboundAt ?? -Infinity, this.nowMs);
    }

    return { completed: true, finalDeliveryStatus: finalStatus };
  }

  async recordOutboxFailure(
    outboxId: string,
    claimToken: string,
    errorCode: string,
    retryable: boolean,
    baseBackoffSeconds = 30,
  ): Promise<OutboxFailureResult> {
    const ob = this.outbox.get(outboxId);
    if (!ob || ob.claimToken !== claimToken || ob.status !== "dispatching") {
      return { updated: false, nextStatus: null, nextAttemptAt: null };
    }

    if (!retryable || ob.attemptCount >= ob.maxAttempts) {
      ob.status = "failed";
      ob.leaseExpiresAt = null;
      ob.lastError = errorCode.slice(0, 200);
      return {
        updated: true,
        nextStatus: "failed",
        nextAttemptAt: new Date(ob.nextAttemptAt).toISOString(),
      };
    }

    const delaySeconds = calculateBackoffSeconds(ob.attemptCount, baseBackoffSeconds);
    ob.status = "pending";
    ob.nextAttemptAt = this.nowMs + delaySeconds * 1000;
    ob.leaseExpiresAt = null;
    ob.lastError = errorCode.slice(0, 200);
    return {
      updated: true,
      nextStatus: "pending",
      nextAttemptAt: new Date(ob.nextAttemptAt).toISOString(),
    };
  }

  async applyDeliveryStatus(
    providerMessageId: string,
    status: DeliveryStatus,
    statusTimestamp: string | null,
  ): Promise<string> {
    const msg = this.messages.get(providerMessageId);
    if (msg && msg.direction === "outbound") {
      if (msg.deliveryStatus === status) return "unchanged";
      if (!isValidDeliveryStatusTransition(msg.deliveryStatus, status)) {
        return "ignored_regression";
      }
      msg.deliveryStatus = status;
      msg.deliveryStatusUpdatedAt = statusTimestamp ?? new Date(this.nowMs).toISOString();
      return "updated";
    }

    const existing = this.pendingStatuses.get(providerMessageId);
    if (
      !existing ||
      isValidDeliveryStatusTransition(existing.deliveryStatus, status)
    ) {
      this.pendingStatuses.set(providerMessageId, {
        providerMessageId,
        deliveryStatus: status,
        statusTimestamp: statusTimestamp ?? new Date(this.nowMs).toISOString(),
      });
    }
    return "buffered_pending";
  }
}

class RecordingSender implements WhatsAppGraphSender {
  sent: Array<{ to: string; body: string }> = [];
  private counter = 0;
  responder?: (to: string, body: string, callIndex: number) => Promise<SendTextResult>;

  async sendText(to: string, body: string): Promise<SendTextResult> {
    const index = this.sent.length;
    this.sent.push({ to, body });
    if (this.responder) return await this.responder(to, body, index);
    this.counter += 1;
    return { ok: true, providerMessageId: `wamid.out.${this.counter}` };
  }
}

function makeHarness(overrides: {
  store?: InMemoryWhatsAppStore;
  sender?: RecordingSender;
  config?: Record<string, unknown>;
} = {}) {
  const store = overrides.store ?? new InMemoryWhatsAppStore();
  const sender = overrides.sender ?? new RecordingSender();
  const handler = createWebhookHandler({
    getConfig: () => ({
      verifyToken: TEST_VERIFY_TOKEN,
      metaAppSecret: TEST_SECRET,
      expectedPhoneNumberId: TEST_PHONE_ID,
      ...overrides.config,
    }),
    getStore: () => store,
    getSender: () => sender,
  });
  return { store, sender, handler };
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

Deno.test("GET verification validates token with constant-time check and missing secret handling", async () => {
  const { handler } = makeHarness();

  const okRes = await handler(
    new Request(`${TEST_WEBHOOK_URL}?hub.mode=subscribe&hub.verify_token=${TEST_VERIFY_TOKEN}&hub.challenge=abc123`),
  );
  assert(okRes.status === 200, `Expected 200, got ${okRes.status}`);
  assert(await okRes.text() === "abc123", "Expected echoed challenge");
  assert(okRes.headers.get("x-content-type-options") === "nosniff", "Missing nosniff header");

  const badRes = await handler(
    new Request(`${TEST_WEBHOOK_URL}?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc123`),
  );
  assert(badRes.status === 403, `Expected 403, got ${badRes.status}`);

  const missingTokenHarness = makeHarness({ config: { verifyToken: undefined } });
  const missingRes = await missingTokenHarness.handler(
    new Request(`${TEST_WEBHOOK_URL}?hub.mode=subscribe&hub.verify_token=any&hub.challenge=abc123`),
  );
  assert(missingRes.status === 500, `Expected 500 when verify token missing, got ${missingRes.status}`);
});

Deno.test("duplicate inbound messages produce exactly one outbox row and one outbound send", async () => {
  const { store, sender, handler } = makeHarness();
  const payload = makeMessagePayload({
    id: "wamid.in.dup.1",
    from: "919876543210",
    type: "text",
    text: { body: "Hi" },
  });

  const res1 = await handler(await signedPost(payload));
  const res2 = await handler(await signedPost(payload));
  const res3 = await handler(await signedPost(payload));

  assert(res1.status === 200 && res2.status === 200 && res3.status === 200, "Expected 200 responses");
  assert(store.listOutbox().length === 1, `Expected 1 outbox row, got ${store.listOutbox().length}`);
  assert(sender.sent.length === 1, `Expected 1 outbound send, got ${sender.sent.length}`);
  assert(store.getConversationByPhone("+919876543210")?.lastOutboundAt !== null, "last_outbound_at not updated");
});

Deno.test("concurrent inbound deliveries do not process the same message twice", async () => {
  const { store, sender, handler } = makeHarness();
  const payload = makeMessagePayload({
    id: "wamid.in.conc.1",
    from: "919876543210",
    type: "text",
    text: { body: "Hello" },
  });

  const requests = await Promise.all(
    Array.from({ length: 5 }, () => signedPost(payload)),
  );
  const responses = await Promise.all(requests.map((req) => handler(req)));

  for (const res of responses) {
    assert(res.status === 200, `Expected 200 for concurrent delivery, got ${res.status}`);
  }
  assert(store.listOutbox().length === 1, `Expected 1 outbox row under concurrency, got ${store.listOutbox().length}`);
  assert(sender.sent.length === 1, `Expected 1 outbound send under concurrency, got ${sender.sent.length}`);

  // Also confirm expired in-flight lease can be recovered when no outbox row exists.
  const stuckClaim = await store.claimInboundMessage({
    phoneE164: "+919876543211",
    providerMessageId: "wamid.in.stale.1",
    messageType: "text",
    textBody: "Hi",
    leaseSeconds: 60,
    maxAttempts: 5,
  });
  assert(stuckClaim.claimed && stuckClaim.processingAttempts === 1, "Initial claim failed");

  const activeContest = await store.claimInboundMessage({
    phoneE164: "+919876543211",
    providerMessageId: "wamid.in.stale.1",
    messageType: "text",
    textBody: "Hi",
    leaseSeconds: 60,
    maxAttempts: 5,
  });
  assert(!activeContest.claimed && activeContest.claimOutcome === "in_flight", "Active lease should block reclaim");

  store.advanceSeconds(61);
  const reclaimed = await store.claimInboundMessage({
    phoneE164: "+919876543211",
    providerMessageId: "wamid.in.stale.1",
    messageType: "text",
    textBody: "Hi",
    leaseSeconds: 60,
    maxAttempts: 5,
  });
  assert(reclaimed.claimed && reclaimed.claimOutcome === "reclaimed" && reclaimed.processingAttempts === 2, "Expired lease should reclaim");
});

Deno.test("outbox retries with exponential backoff and updates last_outbound_at on eventual success", async () => {
  const store = new InMemoryWhatsAppStore();
  const sender = new RecordingSender();
  sender.responder = async (_to, _body, idx) => {
    if (idx < 2) return { ok: false, retryable: true, errorCode: "graph_http_503" };
    return { ok: true, providerMessageId: "wamid.out.retry.ok" };
  };
  const { handler } = makeHarness({ store, sender, config: { maxAttempts: 3, baseBackoffSeconds: 30 } });

  const res = await handler(
    await signedPost(
      makeMessagePayload({
        id: "wamid.in.retry.1",
        from: "919876543210",
        type: "text",
        text: { body: "Hi" },
      }),
    ),
  );
  // Inbound is durably persisted; outbound failure must NOT trigger a 500 to Meta.
  assert(res.status === 200, `Expected 200 even when Meta send fails transiently, got ${res.status}`);

  const ob1 = store.listOutbox()[0];
  assert(ob1.status === "pending", `Expected pending after attempt 1, got ${ob1.status}`);
  assert(ob1.attemptCount === 1, `Expected attemptCount=1, got ${ob1.attemptCount}`);
  assert(ob1.nextAttemptAt === store.nowMs + 30_000, "Expected 30s backoff after attempt 1");
  assert(store.getConversationByPhone("+919876543210")?.lastOutboundAt === null, "last_outbound_at should stay null before send succeeds");

  // Not yet due: should not dispatch early.
  const early = await dispatchOutboxBatch(store, sender, { baseBackoffSeconds: 30 });
  assert(early.claimed === 0, "Should not claim before backoff expires");

  // Advance 30s -> attempt 2 fails -> 60s backoff.
  store.advanceSeconds(30);
  const retry2 = await dispatchOutboxBatch(store, sender, { baseBackoffSeconds: 30 });
  assert(retry2.retried === 1, "Expected retry2 to reschedule");
  const ob2 = store.listOutbox()[0];
  assert(ob2.attemptCount === 2 && ob2.nextAttemptAt === store.nowMs + 60_000, "Expected 60s backoff after attempt 2");

  // Advance 60s -> attempt 3 succeeds -> last_outbound_at set.
  store.advanceSeconds(60);
  const retry3 = await dispatchOutboxBatch(store, sender, { baseBackoffSeconds: 30 });
  assert(retry3.sent === 1, "Expected retry3 to succeed");
  const ob3 = store.listOutbox()[0];
  assert(ob3.status === "sent" && ob3.providerMessageId === "wamid.out.retry.ok", "Outbox row not marked sent");
  assert(store.getConversationByPhone("+919876543210")?.lastOutboundAt === store.nowMs, "last_outbound_at not updated on retry success");
});

Deno.test("failed outbound sends stop immediately on non-retryable 400 and handle Graph timeouts", async () => {
  const store = new InMemoryWhatsAppStore();
  const sender = new RecordingSender();
  sender.responder = async () => ({ ok: false, retryable: false, errorCode: "graph_http_400" });
  const { handler } = makeHarness({ store, sender, config: { maxAttempts: 5 } });

  const res = await handler(
    await signedPost(
      makeMessagePayload({
        id: "wamid.in.fail.400",
        from: "919876543210",
        type: "text",
        text: { body: "Hi" },
      }),
    ),
  );
  assert(res.status === 200, "Expected 200 after durable non-retryable failure");
  const ob = store.listOutbox()[0];
  assert(ob.status === "failed" && ob.attemptCount === 1 && ob.lastError === "graph_http_400", "Expected immediate terminal failure for 400");

  // Test Graph sender timeout classification via injected fetchImpl.
  const timeoutSender = createWhatsAppGraphSender({
    graphApiVersion: "v21.0",
    phoneNumberId: TEST_PHONE_ID,
    accessToken: "dummy-token-not-real",
    timeoutMs: 100,
    fetchImpl: () => {
      const err = new Error("timed out");
      err.name = "TimeoutError";
      return Promise.reject(err);
    },
  });
  const timeoutRes = await timeoutSender.sendText("+919876543210", "hello");
  assert(!timeoutRes.ok && timeoutRes.retryable && timeoutRes.errorCode === "graph_timeout", "Expected retryable graph_timeout");
});

Deno.test("webhook rejects invalid signatures, missing META_APP_SECRET, oversized bodies, and invalid payloads", async () => {
  const { store, sender, handler } = makeHarness({ config: { maxBodyBytes: 512 } });
  const validPayload = makeMessagePayload({
    id: "wamid.in.sec.1",
    from: "919876543210",
    type: "text",
    text: { body: "வணக்கம்" },
  });

  // Missing signature -> 401.
  const noSig = await handler(await signedPost(validPayload, { signatureHeader: null }));
  assert(noSig.status === 401, `Expected 401 for missing signature, got ${noSig.status}`);

  // Wrong signature -> 401.
  const badSig = await handler(await signedPost(validPayload, { signatureHeader: "sha256=" + "0".repeat(64) }));
  assert(badSig.status === 401, `Expected 401 for bad signature, got ${badSig.status}`);

  // Missing META_APP_SECRET -> 500 without leaking secrets.
  const noSecretHarness = makeHarness({ config: { metaAppSecret: undefined } });
  const noSecretRes = await noSecretHarness.handler(await signedPost(validPayload));
  assert(noSecretRes.status === 500, `Expected 500 when META_APP_SECRET missing, got ${noSecretRes.status}`);

  // Oversized body -> 413.
  const hugePayload = makeMessagePayload({
    id: "wamid.in.huge.1",
    from: "919876543210",
    type: "text",
    text: { body: "x".repeat(800) },
  });
  const tooLarge = await handler(await signedPost(hugePayload));
  assert(tooLarge.status === 413, `Expected 413 for oversized payload, got ${tooLarge.status}`);

  // Invalid JSON -> 400.
  const invalidJson = await handler(await signedPost("{not-json"));
  assert(invalidJson.status === 400, `Expected 400 for invalid JSON, got ${invalidJson.status}`);

  // Wrong payload.object -> 400.
  const badObject = await handler(await signedPost(makeMessagePayload({ id: "1" }, { object: "page" })));
  assert(badObject.status === 400, `Expected 400 for wrong object, got ${badObject.status}`);

  // Non-messages field, missing phone_number_id, mismatched phone_number_id, invalid E.164 -> ignored (200, 0 sends).
  const badField = await handler(await signedPost(makeMessagePayload({ id: "wamid.1", from: "919876543210", type: "text", text: { body: "hi" } }, { field: "account_alerts" })));
  const missingPhone = await handler(await signedPost(makeMessagePayload({ id: "wamid.2", from: "919876543210", type: "text", text: { body: "hi" } }, { phoneNumberId: undefined })));
  const wrongPhone = await handler(await signedPost(makeMessagePayload({ id: "wamid.3", from: "919876543210", type: "text", text: { body: "hi" } }, { phoneNumberId: "999999999999999" })));
  const badSender = await handler(await signedPost(makeMessagePayload({ id: "wamid.4", from: "0123", type: "text", text: { body: "hi" } })));

  assert(
    badField.status === 200 && missingPhone.status === 200 && wrongPhone.status === 200 && badSender.status === 200,
    "Ignored events should still return 200",
  );
  assert(store.listOutbox().length === 0 && sender.sent.length === 0, "Invalid/unexpected events must not enqueue or send");
});

Deno.test("out-of-order and early delivery statuses are validated, buffered, and never regress", async () => {
  const store = new InMemoryWhatsAppStore();
  const sender = new RecordingSender();
  const { handler } = makeHarness({ store, sender });

  // 1. Early status arrives BEFORE outbound row exists.
  const earlyRes = await handler(
    await signedPost(makeStatusPayload([
      { id: "wamid.out.early.1", status: "delivered", timestamp: "1798372800" },
      { id: "wamid.out.early.1", status: "deleted", timestamp: "1798372801" },
      { id: "wamid.out.early.1", status: "sent", timestamp: "1798372799" },
    ])),
  );
  assert(earlyRes.status === 200, "Early status webhook should return 200");

  // Send outbound message matching early status ID; completion reconciles to 'delivered'.
  sender.responder = async () => ({ ok: true, providerMessageId: "wamid.out.early.1" });
  await handler(
    await signedPost(makeMessagePayload({
      id: "wamid.in.early.1",
      from: "919876543210",
      type: "text",
      text: { body: "Hi" },
    })),
  );
  assert(
    store.getMessageByProviderId("wamid.out.early.1")?.deliveryStatus === "delivered",
    "Expected buffered 'delivered' status to reconcile on outbound persist",
  );

  // 2. Regression delivered -> sent and delivered -> failed must be ignored.
  await handler(
    await signedPost(makeStatusPayload([
      { id: "wamid.out.early.1", status: "sent", timestamp: "1798372802" },
      { id: "wamid.out.early.1", status: "failed", timestamp: "1798372803" },
    ])),
  );
  assert(
    store.getMessageByProviderId("wamid.out.early.1")?.deliveryStatus === "delivered",
    "delivered must not regress to sent or failed",
  );

  // 3. Valid advance delivered -> read, then block read -> delivered.
  await handler(
    await signedPost(makeStatusPayload([
      { id: "wamid.out.early.1", status: "read", timestamp: "1798372804" },
      { id: "wamid.out.early.1", status: "delivered", timestamp: "1798372805" },
    ])),
  );
  assert(
    store.getMessageByProviderId("wamid.out.early.1")?.deliveryStatus === "read",
    "read must not regress to delivered",
  );

  // 4. Valid sent -> failed transition (no early status).
  sender.responder = async () => ({ ok: true, providerMessageId: "wamid.out.sentfail.1" });
  await handler(
    await signedPost(makeMessagePayload({
      id: "wamid.in.sentfail.1",
      from: "919876543212",
      type: "text",
      text: { body: "Hi" },
    })),
  );
  await handler(
    await signedPost(makeStatusPayload([
      { id: "wamid.out.sentfail.1", status: "failed", timestamp: "1798372810" },
    ])),
  );
  assert(
    store.getMessageByProviderId("wamid.out.sentfail.1")?.deliveryStatus === "failed",
    "sent -> failed transition should be allowed",
  );
});

Deno.test("complete English and Tamil Phase 1 conversation flows are preserved", async () => {
  const { store, sender, handler } = makeHarness();

  // English user flow.
  const enPhone = "919876500001";
  const enSteps = [
    { id: "en.1", type: "text", text: { body: "Hello" }, expected: languagePrompt() },
    { id: "en.2", type: "text", text: { body: "1" }, expected: mainMenu("en") },
    { id: "en.3", type: "text", text: { body: "2" }, expected: phaseOneOptionReply("en", "2") },
    { id: "en.4", type: "text", text: { body: "MENU" }, expected: mainMenu("en") },
    { id: "en.5", type: "text", text: { body: "unknown text" }, expected: fallbackReply("en") },
    { id: "en.6", type: "image", expected: unsupportedMessageReply("en") },
  ];

  for (const step of enSteps) {
    const res = await handler(await signedPost(makeMessagePayload({ ...step, from: enPhone })));
    assert(res.status === 200, `Expected 200 for ${step.id}`);
    const lastSent = sender.sent[sender.sent.length - 1];
    assert(lastSent.body === step.expected, `EN mismatch at ${step.id}`);
  }
  assert(store.getConversationByPhone(`+${enPhone}`)?.preferredLanguage === "en", "Expected EN preference saved");

  // Tamil user flow.
  const taPhone = "919876500002";
  const taSteps = [
    { id: "ta.1", type: "text", text: { body: "Vanakkam" }, expected: languagePrompt() },
    { id: "ta.2", type: "text", text: { body: "தமிழ்" }, expected: mainMenu("ta") },
    { id: "ta.3", type: "text", text: { body: "1" }, expected: phaseOneOptionReply("ta", "1") },
    { id: "ta.4", type: "text", text: { body: "வணக்கம்" }, expected: mainMenu("ta") },
    { id: "ta.5", type: "text", text: { body: "புரியவில்லை" }, expected: fallbackReply("ta") },
    { id: "ta.6", type: "audio", expected: unsupportedMessageReply("ta") },
  ];

  for (const step of taSteps) {
    const res = await handler(await signedPost(makeMessagePayload({ ...step, from: taPhone })));
    assert(res.status === 200, `Expected 200 for ${step.id}`);
    const lastSent = sender.sent[sender.sent.length - 1];
    assert(lastSent.body === step.expected, `TA mismatch at ${step.id}`);
  }
  assert(store.getConversationByPhone(`+${taPhone}`)?.preferredLanguage === "ta", "Expected TA preference saved");
});

Deno.test("expired final-attempt outbox lease is reaped to failed instead of stuck dispatching", async () => {
  const store = new InMemoryWhatsAppStore();
  const claim = await store.claimInboundMessage({
    phoneE164: "+15550000099",
    providerMessageId: "wamid.in.reap.1",
    messageType: "text",
    textBody: "Hi",
    leaseSeconds: 60,
    maxAttempts: 5,
  });
  assert(claim.claimed && claim.inboundMessageId !== null && claim.claimToken !== null, "Initial claim failed");

  const enq = await store.enqueueOutboxAndCompleteInbound({
    inboundMessageId: claim.inboundMessageId!,
    claimToken: claim.claimToken!,
    conversationId: claim.conversationId,
    recipientPhoneE164: "+15550000099",
    replyBody: languagePrompt(),
    conversationChanges: { current_step: "choose_language" },
    maxAttempts: 1,
  });
  assert(enq.enqueued && enq.outboxId !== null, "Enqueue failed");

  const leased = await store.claimOutboxBatch(1, 60, enq.outboxId);
  assert(leased.length === 1 && leased[0].attemptCount === 1, "Expected 1 leased row on final attempt");

  // Simulate worker crash until lease expires.
  store.advanceSeconds(61);
  const afterExpire = await store.claimOutboxBatch(10, 60, null);
  assert(afterExpire.length === 0, "Exhausted row must not be re-claimed");

  const ob = store.listOutbox()[0];
  assert(
    ob.status === "failed" && ob.lastError === "dispatch_lease_expired_max_attempts",
    `Expected reaped failed status, got ${ob.status} / ${String(ob.lastError)}`,
  );
});

Deno.test("stale worker losing outbox lease does not miscount sent or overwrite active state", async () => {
  const store = new InMemoryWhatsAppStore();
  const claim = await store.claimInboundMessage({
    phoneE164: "+15550000100",
    providerMessageId: "wamid.in.lease.1",
    messageType: "text",
    textBody: "Hi",
    leaseSeconds: 60,
    maxAttempts: 5,
  });
  const enq = await store.enqueueOutboxAndCompleteInbound({
    inboundMessageId: claim.inboundMessageId!,
    claimToken: claim.claimToken!,
    conversationId: claim.conversationId,
    recipientPhoneE164: "+15550000100",
    replyBody: languagePrompt(),
    conversationChanges: { current_step: "choose_language" },
    maxAttempts: 3,
  });
  assert(enq.enqueued && enq.outboxId !== null, "Enqueue failed");

  const staleSender = new RecordingSender();
  staleSender.responder = async () => {
    // Simulate lease expiry and reclaim by another worker while first send is in flight.
    store.advanceSeconds(61);
    const worker2 = await store.claimOutboxBatch(1, 60, enq.outboxId);
    assert(worker2.length === 1, "Worker 2 should reclaim expired lease");
    const w2Done = await store.completeOutboxSent(
      worker2[0].outboxId,
      worker2[0].claimToken,
      "wamid.out.worker2",
    );
    assert(w2Done.completed, "Worker 2 completion should succeed");
    return { ok: true, providerMessageId: "wamid.out.worker1.stale" };
  };

  const summary = await dispatchOutboxBatch(store, staleSender, {
    outboxIds: [enq.outboxId!],
    leaseSeconds: 60,
  });

  assert(summary.claimed === 1, "Expected 1 claimed item");
  assert(summary.sent === 0, `Stale lost-lease completion must not count as sent, got ${summary.sent}`);
  assert(
    store.listOutbox()[0].providerMessageId === "wamid.out.worker2",
    "Worker 2 provider_message_id must not be overwritten by stale worker",
  );
  assert(
    store.getMessageByProviderId("wamid.out.worker1.stale") === undefined,
    "Stale worker must not insert a duplicate outbound message row",
  );
});

Deno.test("regression: first-time 'Hi', EN/TA selection, invalid language, and duplicate delivery", async () => {
  const store = new InMemoryWhatsAppStore();
  const sender = new RecordingSender();
  const { handler } = makeHarness({ store, sender });

  // Test 1 - First-time user sends "Hi" (+919884918527).
  const phone1 = "919884918527";
  const r1 = await handler(
    await signedPost(makeMessagePayload({ id: "wamid.reg.1", from: phone1, type: "text", text: { body: "Hi" } })),
  );
  assert(r1.status === 200, `Test 1 expected 200, got ${r1.status}`);
  const conv1 = store.getConversationByPhone(`+${phone1}`);
  assert(conv1 !== undefined, "Test 1 expected conversation to be created");
  assert(conv1!.preferredLanguage === null, "Test 1 expected preferred_language to remain NULL");
  assert(conv1!.currentStep === "choose_language", `Test 1 expected choose_language, got ${conv1!.currentStep}`);
  assert(conv1!.status === "active", `Test 1 expected active status, got ${conv1!.status}`);
  assert(store.listOutbox().length === 1, "Test 1 expected 1 outbox row");
  assert(store.listOutbox()[0].textBody === languagePrompt(), "Test 1 expected bilingual welcome message");
  assert(
    store.getMessageByProviderId("wamid.reg.1")?.processingStatus === "processed",
    "Test 1 expected inbound message to be processed",
  );

  // Test 4 - Invalid language selection keeps conversation valid and enqueues bilingual prompt.
  const rInvalid = await handler(
    await signedPost(makeMessagePayload({ id: "wamid.reg.invalid", from: phone1, type: "text", text: { body: "French" } })),
  );
  assert(rInvalid.status === 200, `Test 4 expected 200, got ${rInvalid.status}`);
  const convAfterInvalid = store.getConversationByPhone(`+${phone1}`)!;
  assert(convAfterInvalid.preferredLanguage === null, "Test 4 expected preferred_language still NULL");
  assert(convAfterInvalid.currentStep === "choose_language", "Test 4 expected choose_language");
  assert(convAfterInvalid.status === "active", "Test 4 expected active status");
  assert(sender.sent[sender.sent.length - 1].body === languagePrompt(), "Test 4 expected bilingual retry message");

  // Test 2 - English selection ("1") after welcome message.
  const rEn = await handler(
    await signedPost(makeMessagePayload({ id: "wamid.reg.en", from: phone1, type: "text", text: { body: "1" } })),
  );
  assert(rEn.status === 200, `Test 2 expected 200, got ${rEn.status}`);
  const convEn = store.getConversationByPhone(`+${phone1}`)!;
  assert(convEn.preferredLanguage === "en", `Test 2 expected en, got ${String(convEn.preferredLanguage)}`);
  assert(convEn.currentStep === "main_menu", `Test 2 expected main_menu, got ${convEn.currentStep}`);
  assert(convEn.status === "active", "Test 2 expected active status");
  assert(sender.sent[sender.sent.length - 1].body === mainMenu("en"), "Test 2 expected English main menu");

  // Test 5 - Duplicate webhook delivery does not create a duplicate outbound reply.
  const sentBeforeDup = sender.sent.length;
  const outboxBeforeDup = store.listOutbox().length;
  const rDup = await handler(
    await signedPost(makeMessagePayload({ id: "wamid.reg.1", from: phone1, type: "text", text: { body: "Hi" } })),
  );
  assert(rDup.status === 200, `Test 5 expected 200, got ${rDup.status}`);
  assert(sender.sent.length === sentBeforeDup, "Test 5 must not send duplicate outbound reply");
  assert(store.listOutbox().length === outboxBeforeDup, "Test 5 must not enqueue duplicate outbox row");

  // Test 3 - Tamil selection ("2") after welcome message for a second new user.
  const phone2 = "919884918528";
  const r2Start = await handler(
    await signedPost(makeMessagePayload({ id: "wamid.reg.ta.0", from: phone2, type: "text", text: { body: "Hi" } })),
  );
  assert(r2Start.status === 200, `Test 3 welcome expected 200, got ${r2Start.status}`);
  const rTa = await handler(
    await signedPost(makeMessagePayload({ id: "wamid.reg.ta.1", from: phone2, type: "text", text: { body: "2" } })),
  );
  assert(rTa.status === 200, `Test 3 expected 200, got ${rTa.status}`);
  const convTa = store.getConversationByPhone(`+${phone2}`)!;
  assert(convTa.preferredLanguage === "ta", `Test 3 expected ta, got ${String(convTa.preferredLanguage)}`);
  assert(convTa.currentStep === "main_menu", `Test 3 expected main_menu, got ${convTa.currentStep}`);
  assert(convTa.status === "active", "Test 3 expected active status");
  assert(sender.sent[sender.sent.length - 1].body === mainMenu("ta"), "Test 3 expected Tamil main menu");
});

Deno.test("regression: SQLSTATE 23514 logs safe constraint metadata without PII and keeps message failed", async () => {
  const capturedLogs: Array<{ msg: string; meta: unknown }> = [];
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    capturedLogs.push({ msg: String(args[0] ?? ""), meta: args[1] });
  };

  try {
    let markedFailedErrorCode = "";
    const fakeAdmin = {
      rpc(fnName: string, params: Record<string, unknown>) {
        if (fnName === "claim_whatsapp_inbound_message") {
          return Promise.resolve({
            data: [{
              claimed: true,
              claim_outcome: "claimed",
              conversation_id: "conv-1",
              preferred_language: null,
              current_step: "choose_language",
              conversation_status: "active",
              inbound_message_id: "msg-1",
              claim_token: "tok-1",
              processing_attempts: 1,
            }],
            error: null,
          });
        }
        if (fnName === "enqueue_whatsapp_outbox_and_complete_inbound") {
          return Promise.resolve({
            data: null,
            error: {
              code: "23514",
              message:
                'new row for relation "whatsapp_outbox" violates check constraint "whatsapp_outbox_recipient_phone_e164_check"',
              details: "Failing row contains (+919884918527, Hi, sensitive-body).",
            },
          });
        }
        if (fnName === "mark_whatsapp_inbound_failed") {
          markedFailedErrorCode = String(params.p_error_code ?? "");
          return Promise.resolve({ data: true, error: null });
        }
        return Promise.resolve({ data: null, error: { code: "unexpected", message: fnName } });
      },
    } as unknown as SupabaseClient;

    const supabaseStore = createSupabaseWhatsAppStore(fakeAdmin);
    const handler = createWebhookHandler({
      getConfig: () => ({
        verifyToken: TEST_VERIFY_TOKEN,
        metaAppSecret: TEST_SECRET,
        expectedPhoneNumberId: TEST_PHONE_ID,
      }),
      getStore: () => supabaseStore,
      getSender: () => new RecordingSender(),
    });

    const res = await handler(
      await signedPost(makeMessagePayload({
        id: "wamid.23514.1",
        from: "919884918527",
        type: "text",
        text: { body: "Hi" },
      })),
    );
    assert(res.status === 500, `Expected 500 on 23514, got ${res.status}`);
    assert(
      markedFailedErrorCode ===
        "enqueue_whatsapp_outbox_and_complete_inbound:23514:whatsapp_outbox_recipient_phone_e164_check",
      `Unexpected marked failure code: ${markedFailedErrorCode}`,
    );

    const enqueueLog = capturedLogs.find((l) => l.msg.includes("Could not enqueue WhatsApp outbox reply"));
    assert(enqueueLog !== undefined, "Expected enqueue failure log entry");
    const serialized = JSON.stringify(capturedLogs);
    assert(!serialized.includes("+919884918527"), "Log must not expose full phone number");
    assert(!serialized.includes("sensitive-body"), "Log must not expose message details");
    const meta = enqueueLog!.meta as Record<string, unknown>;
    assert(meta.code === "23514", "Log must include SQLSTATE code");
    assert(
      meta.constraint === "whatsapp_outbox_recipient_phone_e164_check",
      "Log must include constraint name",
    );
    assert(meta.relation === "whatsapp_outbox", "Log must include relation name");
  } finally {
    console.error = origError;
  }
});
