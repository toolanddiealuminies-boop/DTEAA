import {
  bytesToHex,
  calculateBackoffSeconds,
  isValidDeliveryStatusTransition,
  parsePassOutYear,
  unsupportedMessageReply,
  type AttendanceStatus,
  type DeliveryStatus,
  type Locale,
  type TshirtSize,
  type WhatsAppRegistrantType,
} from "./helpers.ts";
import {
  INTERACTIVE_IDS,
  buildLanguagePromptMessage,
  buildMainMenuMessage,
  buildTshirtListMessage,
  type WhatsAppInteractivePayload,
} from "./interactive.ts";
import { createWebhookHandler, dispatchOutboxBatch } from "./handler.ts";
import type {
  AlumniPhoneLookupResult,
  CreateWhatsAppRegistrationInput,
  CreateWhatsAppRegistrationResult,
  UnifiedRegistrationLookupResult,
  UnifiedRegistrationRecord,
  UpdateEventRegistrationInput,
  UpdateEventRegistrationResult,
  VerifiedWebRegistrationResult,
  WhatsAppEventStatus,
  WhatsAppRegistrationSummary,
} from "./registration_flow.ts";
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
  currentFlow: string | null;
  flowData: Record<string, unknown>;
  flowUpdatedAt: string | null;
  stateVersion: number;
  alumniVerifyFailedCount: number;
  alumniVerifyLockedUntil: string | null;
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
  interactivePayload: Record<string, unknown> | null;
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
  messageType: "text" | "interactive";
  textBody: string;
  interactivePayload: WhatsAppInteractivePayload | null;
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

type MockAlumniProfile = {
  userId: string;
  alumniId: string;
  fullName: string;
  department: string | null;
  passOutYear: string;
  phoneE164: string;
  status: "verified" | "pending" | "rejected";
};

type StoredWhatsAppReg = WhatsAppRegistrationSummary & {
  eventSlug: string;
  matchedUserId: string | null;
  matchStatus: string;
  preferredLanguage: Locale;
  sourceInboundMessageId: string | null;
  registrationStatus: "confirmed" | "cancelled";
  rowVersion: number;
  updatedAt: string;
};

// Synchronous JS state transitions faithfully mirror Postgres row-level locking
// and UNIQUE constraints in 20261227010000, 20261227030000 & 20261229000000 migrations.
class InMemoryWhatsAppStore implements WhatsAppStore {
  nowMs = Date.now();
  conversations = new Map<string, ConvRecord>();
  messages = new Map<string, MsgRecord>();
  outbox = new Map<string, OutboxRecord>();
  pendingStatuses = new Map<string, PendingStatusRecord>();
  eventStatus: WhatsAppEventStatus = {
    eventFound: true,
    slug: "alumni-meet-2027",
    title: "Grand Trio Festival & ALUMNI MEET 2027",
    eventDate: "2027-01-17",
    location: "Institute of Tool Engineering, Dindigul",
    isActive: true,
    registrationDeadline: "2027-01-16T12:30:00.000Z",
    isOpen: true,
  };
  alumniProfiles: MockAlumniProfile[] = [];
  webRegisteredUserIds = new Set<string>();
  webRegistrations = new Map<string, UnifiedRegistrationRecord>();
  whatsappRegistrations: StoredWhatsAppReg[] = [];
  private regCounter = 0;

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
        currentFlow: null,
        flowData: {},
        flowUpdatedAt: null,
        stateVersion: 0,
        alumniVerifyFailedCount: 0,
        alumniVerifyLockedUntil: null,
        status: "active",
        lastInboundAt: this.nowMs,
        lastOutboundAt: null,
      };
      this.conversations.set(input.phoneE164, conv);
    } else {
      conv.lastInboundAt = Math.max(conv.lastInboundAt, this.nowMs);
    }

    const baseState = () => ({
      conversationId: conv!.id,
      preferredLanguage: conv!.preferredLanguage,
      currentStep: conv!.currentStep,
      conversationStatus: conv!.status,
      currentFlow: conv!.currentFlow,
      flowData: { ...conv!.flowData },
      flowUpdatedAt: conv!.flowUpdatedAt,
      stateVersion: conv!.stateVersion,
      alumniVerifyFailedCount: conv!.alumniVerifyFailedCount,
      alumniVerifyLockedUntil: conv!.alumniVerifyLockedUntil,
    });

    const isConversationBusy = (excludeProviderId: string) =>
      Array.from(this.messages.values()).some(
        (m) =>
          m.conversationId === conv!.id &&
          m.direction === "inbound" &&
          m.providerMessageId !== excludeProviderId &&
          m.processingStatus === "processing" &&
          m.leaseExpiresAt !== null &&
          m.leaseExpiresAt > this.nowMs,
      );

    const existing = this.messages.get(input.providerMessageId);
    if (!existing) {
      if (isConversationBusy(input.providerMessageId)) {
        return {
          claimed: false,
          claimOutcome: "conversation_busy",
          ...baseState(),
          inboundMessageId: null,
          claimToken: null,
          processingAttempts: 0,
        };
      }
      const id = crypto.randomUUID();
      const token = crypto.randomUUID();
      this.messages.set(input.providerMessageId, {
        id,
        conversationId: conv.id,
        providerMessageId: input.providerMessageId,
        direction: "inbound",
        messageType: input.messageType,
        textBody: input.textBody,
        interactivePayload: input.interactivePayload ?? null,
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
        ...baseState(),
        inboundMessageId: id,
        claimToken: token,
        processingAttempts: 1,
      };
    }

    if (existing.direction !== "inbound") {
      return {
        claimed: false,
        claimOutcome: "conflict_non_inbound",
        ...baseState(),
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
        ...baseState(),
        inboundMessageId: existing.id,
        claimToken: null,
        processingAttempts: existing.processingAttempts,
      };
    }

    if (existing.processingStatus === "processed") {
      return {
        claimed: false,
        claimOutcome: "duplicate_processed",
        ...baseState(),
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
        ...baseState(),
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
        ...baseState(),
        inboundMessageId: existing.id,
        claimToken: null,
        processingAttempts: existing.processingAttempts,
      };
    }

    if (isConversationBusy(input.providerMessageId)) {
      return {
        claimed: false,
        claimOutcome: "conversation_busy",
        ...baseState(),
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
      ...baseState(),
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
      return { enqueued: false, outboxId: null, alreadyExisted: false, stateConflict: false };
    }

    const conv = Array.from(this.conversations.values()).find(
      (c) => c.id === input.conversationId,
    );
    if (
      conv &&
      input.expectedStateVersion !== undefined &&
      conv.stateVersion !== input.expectedStateVersion
    ) {
      return { enqueued: false, outboxId: null, alreadyExisted: false, stateConflict: true };
    }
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
      const c = input.conversationChanges;
      const shouldUpdate = Boolean(
        c.preferred_language ||
        c.current_step ||
        c.status ||
        c.update_flow ||
        c.update_flow_data ||
        c.update_alumni_verify,
      );
      if (shouldUpdate) {
        if (c.preferred_language) conv.preferredLanguage = c.preferred_language;
        if (c.current_step) conv.currentStep = c.current_step;
        if (c.status) conv.status = c.status;
        if (c.update_flow) conv.currentFlow = c.current_flow ?? null;
        if (c.update_flow_data) conv.flowData = { ...(c.flow_data ?? {}) };
        if (c.update_flow || c.update_flow_data) {
          conv.flowUpdatedAt =
            conv.currentFlow === null && Object.keys(conv.flowData).length === 0
              ? null
              : new Date(this.nowMs).toISOString();
        }
        if (c.update_alumni_verify) {
          conv.alumniVerifyFailedCount = Math.max(0, c.alumni_verify_failed_count ?? 0);
          conv.alumniVerifyLockedUntil = c.alumni_verify_locked_until ?? null;
        }
        conv.stateVersion += 1;
      }
    }

    const existingOb = this.findOutboxByInboundId(input.inboundMessageId);
    let outboxId: string;
    let alreadyExisted = false;
    if (existingOb) {
      outboxId = existingOb.id;
      alreadyExisted = true;
    } else {
      const msgType = input.messageType === "interactive" ? "interactive" : "text";
      const interactivePayload = msgType === "interactive"
        ? (input.interactivePayload ?? null)
        : null;
      if (msgType === "interactive" && !interactivePayload) {
        throw new WhatsAppStoreError("Check constraint violation", {
          operation: "enqueue_whatsapp_outbox_and_complete_inbound_v3",
          code: "23514",
          constraint: "whatsapp_outbox_payload_consistency_check",
          relation: "whatsapp_outbox",
        });
      }
      outboxId = crypto.randomUUID();
      this.outbox.set(outboxId, {
        id: outboxId,
        conversationId: input.conversationId,
        inboundMessageId: input.inboundMessageId,
        recipientPhoneE164: input.recipientPhoneE164,
        messageType: msgType,
        textBody: input.replyBody,
        interactivePayload,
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
    return { enqueued: true, outboxId, alreadyExisted, stateConflict: false };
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
        messageType: ob.messageType,
        textBody: ob.textBody,
        interactivePayload: ob.interactivePayload,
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
        messageType: ob.messageType,
        textBody: ob.textBody,
        interactivePayload: ob.interactivePayload
          ? (ob.interactivePayload as unknown as Record<string, unknown>)
          : null,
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

  async getEventStatus(_eventSlug: string): Promise<WhatsAppEventStatus> {
    return { ...this.eventStatus };
  }

  async getRegistrationByPhone(
    eventSlug: string,
    phoneE164: string,
  ): Promise<WhatsAppRegistrationSummary | null> {
    const found = this.whatsappRegistrations.find(
      (r) =>
        r.eventSlug === eventSlug &&
        r.phoneE164 === phoneE164 &&
        r.registrationStatus === "confirmed",
    );
    return found ? { ...found } : null;
  }

  async lookupAlumniByPhone(
    _eventSlug: string,
    phoneE164: string,
  ): Promise<AlumniPhoneLookupResult> {
    const matches = this.alumniProfiles.filter(
      (p) => p.phoneE164 === phoneE164 && (p.status === "verified" || p.status === "pending"),
    );
    if (matches.length !== 1) {
      return {
        matchCount: matches.length,
        matchedUserId: null,
        matchedAlumniId: null,
        fullName: null,
        departmentCandidate: null,
        passOutYear: null,
        hasWebRegistration: false,
      };
    }
    const p = matches[0];
    return {
      matchCount: 1,
      matchedUserId: p.userId,
      matchedAlumniId: p.alumniId,
      fullName: p.fullName,
      departmentCandidate: p.department,
      passOutYear: p.passOutYear,
      hasWebRegistration: this.webRegisteredUserIds.has(p.userId),
    };
  }

  async createWhatsAppEventRegistration(
    input: CreateWhatsAppRegistrationInput,
  ): Promise<CreateWhatsAppRegistrationResult> {
    if (!this.eventStatus.eventFound || !this.eventStatus.isOpen) {
      return {
        outcome: "event_closed",
        registrationId: null,
        registrationCode: null,
        fullName: null,
        department: null,
        passOutYear: null,
        attendanceStatus: null,
        familyMemberCount: null,
        totalParticipants: null,
        tshirtSize: null,
        createdAt: null,
      };
    }

    const existingPhone = this.whatsappRegistrations.find(
      (r) =>
        r.eventSlug === input.eventSlug &&
        r.phoneE164 === input.phoneE164 &&
        r.registrationStatus === "confirmed",
    );
    if (existingPhone) {
      const isIdempotentRetry =
        input.sourceInboundMessageId !== null &&
        existingPhone.sourceInboundMessageId === input.sourceInboundMessageId;
      return {
        outcome: isIdempotentRetry ? "created" : "already_registered_whatsapp",
        registrationId: existingPhone.id,
        registrationCode: existingPhone.registrationCode,
        fullName: existingPhone.fullName,
        department: existingPhone.department,
        passOutYear: existingPhone.passOutYear,
        attendanceStatus: existingPhone.attendanceStatus,
        familyMemberCount: existingPhone.familyMemberCount,
        totalParticipants: existingPhone.totalParticipants,
        tshirtSize: existingPhone.tshirtSize,
        createdAt: existingPhone.createdAt,
      };
    }

    if (input.registrantType === "matched_alumni" && input.matchedUserId) {
      if (this.webRegisteredUserIds.has(input.matchedUserId)) {
        return {
          outcome: "already_registered_web",
          registrationId: null,
          registrationCode: null,
          fullName: null,
          department: null,
          passOutYear: null,
          attendanceStatus: null,
          familyMemberCount: null,
          totalParticipants: null,
          tshirtSize: null,
          createdAt: null,
        };
      }
      const existingUser = this.whatsappRegistrations.find(
        (r) =>
          r.eventSlug === input.eventSlug &&
          r.matchedUserId === input.matchedUserId &&
          r.registrationStatus === "confirmed",
      );
      if (existingUser) {
        return {
          outcome: "already_registered_matched_alumni",
          registrationId: existingUser.id,
          registrationCode: existingUser.registrationCode,
          fullName: existingUser.fullName,
          department: existingUser.department,
          passOutYear: existingUser.passOutYear,
          attendanceStatus: existingUser.attendanceStatus,
          familyMemberCount: existingUser.familyMemberCount,
          totalParticipants: existingUser.totalParticipants,
          tshirtSize: existingUser.tshirtSize,
          createdAt: existingUser.createdAt,
        };
      }
    }

    this.regCounter += 1;
    const reg: StoredWhatsAppReg = {
      id: `wa-reg-${this.regCounter}`,
      eventSlug: input.eventSlug,
      registrationCode: `AM27-WA-${String(this.regCounter).padStart(6, "0")}`,
      registrantType: input.registrantType as WhatsAppRegistrantType,
      matchedUserId: input.matchedUserId,
      matchedAlumniId: input.matchedAlumniId,
      matchStatus: input.matchStatus,
      fullName: input.fullName,
      department: input.department,
      passOutYear: input.passOutYear,
      phoneE164: input.phoneE164,
      attendanceStatus: input.attendanceStatus as AttendanceStatus,
      familyMemberCount: input.familyMemberCount,
      totalParticipants: 1 + input.familyMemberCount,
      tshirtSize: input.tshirtSize as TshirtSize,
      preferredLanguage: input.preferredLanguage,
      sourceInboundMessageId: input.sourceInboundMessageId,
      registrationStatus: "confirmed",
      rowVersion: 1,
      createdAt: new Date(this.nowMs).toISOString(),
      updatedAt: new Date(this.nowMs).toISOString(),
    };
    this.whatsappRegistrations.push(reg);

    return {
      outcome: "created",
      registrationId: reg.id,
      registrationCode: reg.registrationCode,
      fullName: reg.fullName,
      department: reg.department,
      passOutYear: reg.passOutYear,
      attendanceStatus: reg.attendanceStatus,
      familyMemberCount: reg.familyMemberCount,
      totalParticipants: reg.totalParticipants,
      tshirtSize: reg.tshirtSize,
      createdAt: reg.createdAt,
    };
  }

  async lookupRegistrationStatus(
    eventSlug: string,
    phoneE164: string,
  ): Promise<UnifiedRegistrationLookupResult> {
    const wa = this.whatsappRegistrations.find(
      (r) =>
        r.eventSlug === eventSlug &&
        r.phoneE164 === phoneE164 &&
        r.registrationStatus === "confirmed",
    );
    if (wa) {
      return {
        lookupStatus: "found_whatsapp",
        registration: {
          source: "whatsapp",
          registrationId: wa.id,
          registrationCode: wa.registrationCode,
          userId: wa.matchedUserId,
          alumniId: wa.matchedAlumniId,
          registrantType: wa.registrantType,
          fullName: wa.fullName,
          department: wa.department,
          passOutYear: wa.passOutYear,
          phoneE164: wa.phoneE164,
          attendanceStatus: wa.attendanceStatus,
          familyMemberCount: wa.familyMemberCount,
          totalParticipants: wa.totalParticipants,
          tshirtSize: wa.tshirtSize,
          registrationStatus: wa.registrationStatus,
          rowVersion: wa.rowVersion,
          createdAt: wa.createdAt,
          updatedAt: wa.updatedAt,
        },
        alumniMatchCount: 0,
        candidateUserId: null,
        candidatePassOutYear: null,
      };
    }

    const matches = this.alumniProfiles.filter(
      (p) =>
        p.phoneE164 === phoneE164 &&
        (p.status === "verified" || p.status === "pending"),
    );
    if (matches.length > 1) {
      return {
        lookupStatus: "ambiguous_phone_match",
        registration: null,
        alumniMatchCount: matches.length,
        candidateUserId: null,
        candidatePassOutYear: null,
      };
    }
    if (matches.length === 1) {
      const validYear = parsePassOutYear(matches[0].passOutYear);
      if (!validYear) {
        return {
          lookupStatus: "verification_unavailable",
          registration: null,
          alumniMatchCount: 1,
          candidateUserId: null,
          candidatePassOutYear: null,
        };
      }
      return {
        lookupStatus: "web_verification_required",
        registration: null,
        alumniMatchCount: 1,
        candidateUserId: matches[0].userId,
        candidatePassOutYear: validYear,
      };
    }

    const hasCancelled = this.whatsappRegistrations.some(
      (r) =>
        r.eventSlug === eventSlug &&
        r.phoneE164 === phoneE164 &&
        r.registrationStatus === "cancelled",
    );
    return {
      lookupStatus: hasCancelled ? "cancelled_whatsapp" : "not_found",
      registration: null,
      alumniMatchCount: matches.length,
      candidateUserId: null,
      candidatePassOutYear: null,
    };
  }

  async getVerifiedWebRegistration(
    _eventSlug: string,
    phoneE164: string,
    userId: string,
  ): Promise<VerifiedWebRegistrationResult> {
    const matches = this.alumniProfiles.filter(
      (p) =>
        p.phoneE164 === phoneE164 &&
        (p.status === "verified" || p.status === "pending"),
    );
    if (matches.length !== 1 || matches[0].userId !== userId) {
      return { foundStatus: "unauthorized", registration: null };
    }
    const web = this.webRegistrations.get(userId);
    if (!web) return { foundStatus: "not_found", registration: null };
    if (web.registrationStatus === "not_attending") {
      return { foundStatus: "web_not_attending", registration: null };
    }
    return { foundStatus: "found_web", registration: { ...web } };
  }

  async updateEventRegistration(
    input: UpdateEventRegistrationInput,
  ): Promise<UpdateEventRegistrationResult> {
    if (!this.eventStatus.eventFound || !this.eventStatus.isOpen) {
      return {
        outcome: "event_closed",
        registrationSource: input.registrationSource,
        registrationId: null,
        registrationCode: null,
        alumniId: null,
        fullName: null,
        department: null,
        passOutYear: null,
        attendanceStatus: null,
        familyMemberCount: null,
        totalParticipants: null,
        tshirtSize: null,
        rowVersion: null,
        createdAt: null,
        updatedAt: null,
      };
    }

    if (input.registrationSource === "whatsapp") {
      const wa = this.whatsappRegistrations.find(
        (r) =>
          r.id === input.registrationId && r.eventSlug === input.eventSlug,
      );
      if (!wa) {
        return {
          outcome: "not_found",
          registrationSource: "whatsapp",
          registrationId: null,
          registrationCode: null,
          alumniId: null,
          fullName: null,
          department: null,
          passOutYear: null,
          attendanceStatus: null,
          familyMemberCount: null,
          totalParticipants: null,
          tshirtSize: null,
          rowVersion: null,
          createdAt: null,
          updatedAt: null,
        };
      }
      if (wa.phoneE164 !== input.phoneE164) {
        return {
          outcome: "unauthorized",
          registrationSource: "whatsapp",
          registrationId: null,
          registrationCode: null,
          alumniId: null,
          fullName: null,
          department: null,
          passOutYear: null,
          attendanceStatus: null,
          familyMemberCount: null,
          totalParticipants: null,
          tshirtSize: null,
          rowVersion: null,
          createdAt: null,
          updatedAt: null,
        };
      }
      if (wa.registrationStatus !== "confirmed") {
        return {
          outcome: "registration_cancelled",
          registrationSource: "whatsapp",
          registrationId: wa.id,
          registrationCode: wa.registrationCode,
          alumniId: wa.matchedAlumniId,
          fullName: wa.fullName,
          department: wa.department,
          passOutYear: wa.passOutYear,
          attendanceStatus: wa.attendanceStatus,
          familyMemberCount: wa.familyMemberCount,
          totalParticipants: wa.totalParticipants,
          tshirtSize: wa.tshirtSize,
          rowVersion: wa.rowVersion,
          createdAt: wa.createdAt,
          updatedAt: wa.updatedAt,
        };
      }
      if (wa.rowVersion !== input.expectedRowVersion) {
        return {
          outcome: "concurrency_conflict",
          registrationSource: "whatsapp",
          registrationId: wa.id,
          registrationCode: wa.registrationCode,
          alumniId: wa.matchedAlumniId,
          fullName: wa.fullName,
          department: wa.department,
          passOutYear: wa.passOutYear,
          attendanceStatus: wa.attendanceStatus,
          familyMemberCount: wa.familyMemberCount,
          totalParticipants: wa.totalParticipants,
          tshirtSize: wa.tshirtSize,
          rowVersion: wa.rowVersion,
          createdAt: wa.createdAt,
          updatedAt: wa.updatedAt,
        };
      }
      wa.attendanceStatus = input.attendanceStatus;
      wa.familyMemberCount = input.familyMemberCount;
      wa.totalParticipants = 1 + input.familyMemberCount;
      wa.tshirtSize = input.tshirtSize;
      wa.rowVersion += 1;
      wa.updatedAt = new Date(this.nowMs).toISOString();
      return {
        outcome: "updated",
        registrationSource: "whatsapp",
        registrationId: wa.id,
        registrationCode: wa.registrationCode,
        alumniId: wa.matchedAlumniId,
        fullName: wa.fullName,
        department: wa.department,
        passOutYear: wa.passOutYear,
        attendanceStatus: wa.attendanceStatus,
        familyMemberCount: wa.familyMemberCount,
        totalParticipants: wa.totalParticipants,
        tshirtSize: wa.tshirtSize,
        rowVersion: wa.rowVersion,
        createdAt: wa.createdAt,
        updatedAt: wa.updatedAt,
      };
    }

    const matches = this.alumniProfiles.filter(
      (p) =>
        p.phoneE164 === input.phoneE164 &&
        (p.status === "verified" || p.status === "pending"),
    );
    if (
      !input.verifiedUserId ||
      matches.length !== 1 ||
      matches[0].userId !== input.verifiedUserId
    ) {
      return {
        outcome: "unauthorized",
        registrationSource: "website",
        registrationId: null,
        registrationCode: null,
        alumniId: null,
        fullName: null,
        department: null,
        passOutYear: null,
        attendanceStatus: null,
        familyMemberCount: null,
        totalParticipants: null,
        tshirtSize: null,
        rowVersion: null,
        createdAt: null,
        updatedAt: null,
      };
    }
    const web = this.webRegistrations.get(input.verifiedUserId);
    if (!web || web.registrationId !== input.registrationId) {
      return {
        outcome: web ? "unauthorized" : "not_found",
        registrationSource: "website",
        registrationId: null,
        registrationCode: null,
        alumniId: null,
        fullName: null,
        department: null,
        passOutYear: null,
        attendanceStatus: null,
        familyMemberCount: null,
        totalParticipants: null,
        tshirtSize: null,
        rowVersion: null,
        createdAt: null,
        updatedAt: null,
      };
    }
    if (web.rowVersion !== input.expectedRowVersion) {
      return {
        outcome: "concurrency_conflict",
        registrationSource: "website",
        registrationId: web.registrationId,
        registrationCode: null,
        alumniId: web.alumniId,
        fullName: web.fullName,
        department: web.department,
        passOutYear: web.passOutYear,
        attendanceStatus: web.attendanceStatus,
        familyMemberCount: web.familyMemberCount,
        totalParticipants: web.totalParticipants,
        tshirtSize: web.tshirtSize,
        rowVersion: web.rowVersion,
        createdAt: web.createdAt,
        updatedAt: web.updatedAt,
      };
    }
    const updated: UnifiedRegistrationRecord = {
      ...web,
      attendanceStatus: input.attendanceStatus,
      familyMemberCount: input.familyMemberCount,
      totalParticipants: 1 + input.familyMemberCount,
      tshirtSize: input.tshirtSize,
      rowVersion: web.rowVersion + 1,
      updatedAt: new Date(this.nowMs).toISOString(),
    };
    this.webRegistrations.set(input.verifiedUserId, updated);
    return {
      outcome: "updated",
      registrationSource: "website",
      registrationId: updated.registrationId,
      registrationCode: null,
      alumniId: updated.alumniId,
      fullName: updated.fullName,
      department: updated.department,
      passOutYear: updated.passOutYear,
      attendanceStatus: updated.attendanceStatus,
      familyMemberCount: updated.familyMemberCount,
      totalParticipants: updated.totalParticipants,
      tshirtSize: updated.tshirtSize,
      rowVersion: updated.rowVersion,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
  }
}

class RecordingSender implements WhatsAppGraphSender {
  sent: Array<{
    to: string;
    type: "text" | "interactive";
    body: string;
    interactive?: WhatsAppInteractivePayload;
  }> = [];
  private counter = 0;
  responder?: (
    to: string,
    body: string,
    callIndex: number,
    interactive?: WhatsAppInteractivePayload,
  ) => Promise<SendTextResult>;

  async sendText(to: string, body: string): Promise<SendTextResult> {
    const index = this.sent.length;
    this.sent.push({ to, type: "text", body });
    if (this.responder) return await this.responder(to, body, index);
    this.counter += 1;
    return { ok: true, providerMessageId: `wamid.out.${this.counter}` };
  }

  async sendInteractive(
    to: string,
    interactive: WhatsAppInteractivePayload,
  ): Promise<SendTextResult> {
    const index = this.sent.length;
    const body = interactive.body.text;
    this.sent.push({ to, type: "interactive", body, interactive });
    if (this.responder) return await this.responder(to, body, index, interactive);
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

function assert(condition: boolean, message: string): asserts condition {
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

Deno.test("complete English and Tamil simplified menu flows work end-to-end", async () => {
  const { store, sender, handler } = makeHarness();

  // English user flow.
  const enPhone = "919876500001";
  const enSteps = [
    { id: "en.1", type: "text", text: { body: "Hello" }, expected: buildLanguagePromptMessage().body },
    { id: "en.2", type: "text", text: { body: "1" }, expected: buildMainMenuMessage("en").body },
    { id: "en.3", type: "text", text: { body: "MENU" }, expected: buildMainMenuMessage("en").body },
    { id: "en.4", type: "text", text: { body: "unknown text" }, expectedContains: "Please tap one of the options below" },
    { id: "en.5", type: "image", expected: unsupportedMessageReply("en") },
  ];

  for (const step of enSteps) {
    const res = await handler(await signedPost(makeMessagePayload({ ...step, from: enPhone })));
    assert(res.status === 200, `Expected 200 for ${step.id}`);
    const lastSent = sender.sent[sender.sent.length - 1];
    if ("expected" in step && step.expected) {
      assert(lastSent.body === step.expected, `EN mismatch at ${step.id}`);
    } else if ("expectedContains" in step && step.expectedContains) {
      assert(lastSent.body.includes(step.expectedContains), `EN missing substring at ${step.id}`);
    }
  }
  assert(store.getConversationByPhone(`+${enPhone}`)?.preferredLanguage === "en", "Expected EN preference saved");

  // Tamil user flow.
  const taPhone = "919876500002";
  const taSteps = [
    { id: "ta.1", type: "text", text: { body: "Vanakkam" }, expected: buildLanguagePromptMessage().body },
    { id: "ta.2", type: "text", text: { body: "தமிழ்" }, expected: buildMainMenuMessage("ta").body },
    { id: "ta.3", type: "text", text: { body: "வணக்கம்" }, expected: buildMainMenuMessage("ta").body },
    { id: "ta.4", type: "text", text: { body: "புரியவில்லை" }, expectedContains: "கீழே உள்ள விருப்பங்களில் ஒன்றைத் தேர்ந்தெடுக்கவும்" },
    { id: "ta.5", type: "audio", expected: unsupportedMessageReply("ta") },
  ];

  for (const step of taSteps) {
    const res = await handler(await signedPost(makeMessagePayload({ ...step, from: taPhone })));
    assert(res.status === 200, `Expected 200 for ${step.id}`);
    const lastSent = sender.sent[sender.sent.length - 1];
    if ("expected" in step && step.expected) {
      assert(lastSent.body === step.expected, `TA mismatch at ${step.id}`);
    } else if ("expectedContains" in step && step.expectedContains) {
      assert(lastSent.body.includes(step.expectedContains), `TA missing substring at ${step.id}`);
    }
  }
  assert(store.getConversationByPhone(`+${taPhone}`)?.preferredLanguage === "ta", "Expected TA preference saved");
});

Deno.test("webhook e2e: non-alumni registration, duplicate confirm retry, and matched alumnus flow", async () => {
  const store = new InMemoryWhatsAppStore();
  store.alumniProfiles.push({
    userId: "u-alumnus-1",
    alumniId: "DTEAA-2011-0022",
    fullName: "Prakash Vel",
    department: "Tool and Die",
    passOutYear: "2011",
    phoneE164: "+919876511111",
    status: "verified",
  });
  store.alumniProfiles.push(
    {
      userId: "u-dup-a",
      alumniId: "DTEAA-2010-0001",
      fullName: "Dup A",
      department: "DME",
      passOutYear: "2010",
      phoneE164: "+919876522222",
      status: "verified",
    },
    {
      userId: "u-dup-b",
      alumniId: "DTEAA-2010-0002",
      fullName: "Dup B",
      department: "DTE",
      passOutYear: "2010",
      phoneE164: "+919876522222",
      status: "verified",
    },
  );
  const sender = new RecordingSender();
  const { handler } = makeHarness({ store, sender });

  const sendText = async (from: string, id: string, body: string) => {
    const res = await handler(
      await signedPost(makeMessagePayload({ id, from, type: "text", text: { body } })),
    );
    assert(res.status === 200, `Expected 200 for ${id}`);
    return sender.sent[sender.sent.length - 1].body;
  };

  // 1. Non-alumni English flow with family + duplicate retry of final confirm message.
  const guest = "919876533333";
  await sendText(guest, "g.1", "Hi");
  await sendText(guest, "g.2", "1"); // English
  await sendText(guest, "g.3", "1"); // Register
  await sendText(guest, "g.4", "Senthil Nathan");
  await sendText(guest, "g.6", "2009");
  await sendText(guest, "g.7", "2"); // With family
  await sendText(guest, "g.8", "2"); // 2 family members
  const gSummary = await sendText(guest, "g.9", "L");
  assert(gSummary.includes("Tool and Die"), "Expected default department in summary");
  assert(gSummary.includes("Total Attendees: 3"), "Expected total 3 in summary");
  const gConfirm = await sendText(guest, "g.10", "1");
  assert(gConfirm.includes("AM27-WA-000001"), "Expected confirmation code");
  assert(store.whatsappRegistrations[0].department === "Tool and Die", "Expected default department saved");

  // Exact Meta webhook retry of confirm message must be deduplicated.
  const sentBeforeRetry = sender.sent.length;
  await sendText(guest, "g.10", "1");
  assert(sender.sent.length === sentBeforeRetry, "Retry must not resend confirmation");
  assert(store.whatsappRegistrations.length === 1, "Must persist exactly 1 registration");

  // Second registration attempt from same WhatsApp number is blocked with existing code.
  const gSecondAttempt = await sendText(guest, "g.11", "1");
  assert(gSecondAttempt.includes("already registered") && gSecondAttempt.includes("AM27-WA-000001"), "Must block duplicate WA registration");

  // 2. Matched alumnus Challenge-then-Confirm does NOT modify alumni profile.
  const alum = "919876511111";
  const snapshotBefore = JSON.stringify(store.alumniProfiles[0]);
  await sendText(alum, "a.1", "Hi");
  await sendText(alum, "a.2", "1"); // English
  const aChallenge = await sendText(alum, "a.3", "1");
  assert(!aChallenge.includes("Prakash Vel"), "Must not leak name before challenge");
  const aProfile = await sendText(alum, "a.4", "2011");
  assert(aProfile.includes("Prakash Vel") && aProfile.includes("Tool and Die"), "Expected profile after challenge");
  await sendText(alum, "a.5", "1"); // Confirm profile
  await sendText(alum, "a.6", "1"); // Individual
  await sendText(alum, "a.7", "M"); // T-shirt
  const aConfirm = await sendText(alum, "a.8", "1"); // Submit
  assert(aConfirm.includes("AM27-WA-000002"), "Expected second code for matched alumnus");
  assert(JSON.stringify(store.alumniProfiles[0]) === snapshotBefore, "Alumni profile must remain untouched");

  // 3. Ambiguous phone match leaks zero profile details and proceeds manually.
  const amb = "919876522222";
  await sendText(amb, "m.1", "Hi");
  await sendText(amb, "m.2", "1");
  const mStart = await sendText(amb, "m.3", "1");
  assert(!mStart.includes("Dup A") && !mStart.includes("Dup B"), "Ambiguous match must leak zero PII");
  assert(mStart.includes("full name"), "Ambiguous match must go straight to manual name entry");
});

Deno.test("webhook e2e: cross-channel web duplicate is blocked after verification", async () => {
  const store = new InMemoryWhatsAppStore();
  store.alumniProfiles.push({
    userId: "u-web-1",
    alumniId: "DTEAA-2016-0099",
    fullName: "Anitha Krishnan",
    department: "Tool and Die",
    passOutYear: "2016",
    phoneE164: "+919876544444",
    status: "verified",
  });
  store.webRegisteredUserIds.add("u-web-1");
  const sender = new RecordingSender();
  const { handler } = makeHarness({ store, sender });

  const sendText = async (id: string, body: string) => {
    const res = await handler(
      await signedPost(makeMessagePayload({ id, from: "919876544444", type: "text", text: { body } })),
    );
    assert(res.status === 200, `Expected 200 for ${id}`);
    return sender.sent[sender.sent.length - 1].body;
  };

  await sendText("w.1", "Hi");
  await sendText("w.2", "1");
  const challenge = await sendText("w.3", "1");
  assert(!challenge.includes("website") && !challenge.includes("Anitha"), "No leak before year check");
  const after = await sendText("w.4", "2016");
  assert(after.includes("DTEAA website"), "Must notify of existing web registration");
  assert(store.whatsappRegistrations.length === 0, "Must not create duplicate WA registration");
});

Deno.test("H-1 webhook e2e: MENU reset cannot bypass Challenge-then-Confirm lockout", async () => {
  const store = new InMemoryWhatsAppStore();
  store.alumniProfiles.push({
    userId: "u-brute",
    alumniId: "DTEAA-2014-0088",
    fullName: "Protected Alumnus",
    department: "Tool and Die",
    passOutYear: "2014",
    phoneE164: "+919876555555",
    status: "verified",
  });
  const sender = new RecordingSender();
  const { handler } = makeHarness({ store, sender });

  const sendText = async (id: string, body: string) => {
    const res = await handler(
      await signedPost(makeMessagePayload({ id, from: "919876555555", type: "text", text: { body } })),
    );
    assert(res.status === 200, `Expected 200 for ${id}`);
    return sender.sent[sender.sent.length - 1].body;
  };

  await sendText("b.1", "Hi");
  await sendText("b.2", "1"); // English
  await sendText("b.3", "1"); // Start registration -> verify
  await sendText("b.4", "2000"); // Wrong #1
  await sendText("b.5", "MENU"); // Attempt to reset attempts via MENU
  await sendText("b.6", "1"); // Start again
  const rLock = await sendText("b.7", "2001"); // Wrong #2 -> locks out!
  assert(!rLock.includes("Protected Alumnus"), "Must leak zero PII on lockout");
  assert(store.getConversationByPhone("+919876555555")!.alumniVerifyLockedUntil !== null, "Expected DB lockout");

  await sendText("b.8", "MENU");
  const rDuringLock = await sendText("b.9", "1");
  assert(!rDuringLock.includes("Year of Passing"), "Must skip challenge during lockout");
  assert(rDuringLock.includes("full name"), "Must route straight to manual registration");
});

Deno.test("H-2: conversation_busy retry, optimistic state_version conflict, and confirm+cancel serialization", async () => {
  const store = new InMemoryWhatsAppStore();
  const sender = new RecordingSender();
  const { handler } = makeHarness({
    store,
    sender,
    config: { busyRetryAttempts: 5, busyRetryDelayMs: 5 },
  });

  const sendText = async (id: string, body: string) => {
    const res = await handler(
      await signedPost(makeMessagePayload({ id, from: "919876566666", type: "text", text: { body } })),
    );
    assert(res.status === 200, `Expected 200 for ${id}`);
    return sender.sent[sender.sent.length - 1].body;
  };

  await sendText("c.1", "Hi");
  await sendText("c.2", "1");
  await sendText("c.3", "1"); // am27_collect_name

  // Simulate another message holding an active lease -> busy retry waits until released.
  const conv = store.getConversationByPhone("+919876566666")!;
  const busyClaim = await store.claimInboundMessage({
    phoneE164: "+919876566666",
    providerMessageId: "c.busy.holder",
    messageType: "text",
    textBody: "Arun Kumar",
    leaseSeconds: 60,
    maxAttempts: 5,
  });
  assert(busyClaim.claimed, "Holder claim should succeed");

  const secondPromise = handler(
    await signedPost(makeMessagePayload({ id: "c.4", from: "919876566666", type: "text", text: { body: "2015" } })),
  );

  // Release holder after committing fullName -> c.4 must pick up updated state and save passOutYear!
  setTimeout(async () => {
    await store.enqueueOutboxAndCompleteInbound({
      inboundMessageId: busyClaim.inboundMessageId!,
      claimToken: busyClaim.claimToken!,
      conversationId: busyClaim.conversationId,
      recipientPhoneE164: "+919876566666",
      replyBody: "Please enter year of passing",
      conversationChanges: {
        current_step: "am27_collect_passout_year",
        current_flow: "alumni_meet_2027",
        update_flow: true,
        flow_data: { ...conv.flowData, fullName: "Arun Kumar", department: "Tool and Die" },
        update_flow_data: true,
      },
      expectedStateVersion: busyClaim.stateVersion,
      maxAttempts: 5,
    });
  }, 10);

  const secondRes = await secondPromise;
  assert(secondRes.status === 200, "Second message should succeed after busy retry");
  assert(conv.flowData.fullName === "Arun Kumar", "fullName must not be clobbered");
  assert(conv.flowData.department === "Tool and Die", "department must be defaulted to Tool and Die");
  assert(conv.flowData.passOutYear === "2015", "passOutYear must be saved after holder commits");

  // Direct optimistic state_version conflict check.
  const stale = await store.enqueueOutboxAndCompleteInbound({
    inboundMessageId: "nonexistent",
    claimToken: "tok",
    conversationId: conv.id,
    recipientPhoneE164: "+919876566666",
    replyBody: "stale",
    conversationChanges: { current_step: "main_menu" },
    expectedStateVersion: 0,
    maxAttempts: 5,
  });
  assert(!stale.enqueued, "Stale enqueue must fail");

  const conflictClaim = await store.claimInboundMessage({
    phoneE164: "+919876566666",
    providerMessageId: "c.conflict.1",
    messageType: "text",
    textBody: "2015",
    leaseSeconds: 60,
    maxAttempts: 5,
  });
  const conflictRes = await store.enqueueOutboxAndCompleteInbound({
    inboundMessageId: conflictClaim.inboundMessageId!,
    claimToken: conflictClaim.claimToken!,
    conversationId: conflictClaim.conversationId,
    recipientPhoneE164: "+919876566666",
    replyBody: "conflict",
    conversationChanges: { current_step: "am27_attendance_type" },
    expectedStateVersion: conflictClaim.stateVersion - 1,
    maxAttempts: 5,
  });
  assert(!conflictRes.enqueued && conflictRes.stateConflict, "Expected stateConflict=true for stale state_version");
  await store.markInboundFailed(conflictClaim.inboundMessageId!, conflictClaim.claimToken!, "conversation_state_conflict");

  // M-2: idempotent retry of createWhatsAppEventRegistration with same sourceInboundMessageId returns 'created'.
  const firstReg = await store.createWhatsAppEventRegistration({
    eventSlug: "alumni-meet-2027",
    conversationId: conv.id,
    phoneE164: "+919876566666",
    registrantType: "non_alumni",
    matchedUserId: null,
    matchedAlumniId: null,
    matchStatus: "none",
    fullName: "Arun Kumar",
    department: "Tool and Die",
    passOutYear: "2015",
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    tshirtSize: "L",
    preferredLanguage: "en",
    sourceInboundMessageId: "inb-msg-confirm-99",
  });
  assert(firstReg.outcome === "created", "Expected created on first insert");
  const retryReg = await store.createWhatsAppEventRegistration({
    eventSlug: "alumni-meet-2027",
    conversationId: conv.id,
    phoneE164: "+919876566666",
    registrantType: "non_alumni",
    matchedUserId: null,
    matchedAlumniId: null,
    matchStatus: "none",
    fullName: "Arun Kumar",
    department: "Tool and Die",
    passOutYear: "2015",
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    tshirtSize: "L",
    preferredLanguage: "en",
    sourceInboundMessageId: "inb-msg-confirm-99",
  });
  assert(retryReg.outcome === "created" && retryReg.registrationCode === firstReg.registrationCode, "Expected idempotent created on same sourceInboundMessageId");
});

Deno.test("createSupabaseWhatsAppStore adapter maps new Phase 2 RPCs and masks error PII", async () => {
  const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
  const fakeAdmin = {
    rpc(fnName: string, params: Record<string, unknown>) {
      rpcCalls.push({ fn: fnName, params });
      if (fnName === "get_whatsapp_event_status") {
        return Promise.resolve({
          data: [{
            event_found: true,
            slug: "alumni-meet-2027",
            title: "Grand Trio Festival & ALUMNI MEET 2027",
            event_date: "2027-01-17",
            location: "Institute of Tool Engineering, Dindigul",
            is_active: true,
            registration_deadline: "2027-01-16T12:30:00Z",
            is_open: true,
          }],
          error: null,
        });
      }
      if (fnName === "get_whatsapp_registration_by_phone") {
        return Promise.resolve({ data: [], error: null });
      }
      if (fnName === "lookup_alumni_by_whatsapp_phone") {
        return Promise.resolve({
          data: [{
            match_count: 1,
            matched_user_id: "u-1",
            matched_alumni_id: "DTEAA-2012-0001",
            full_name: "Test Alumnus",
            department_candidate: "DTE",
            pass_out_year: "2012",
            has_web_registration: false,
          }],
          error: null,
        });
      }
      if (fnName === "create_whatsapp_event_registration") {
        return Promise.resolve({
          data: [{
            outcome: "created",
            registration_id: "r-1",
            registration_code: "AM27-WA-ABC123",
            full_name: "Test Alumnus",
            department: "DTE",
            pass_out_year: "2012",
            attendance_status: "attending_without_family",
            family_member_count: 0,
            total_participants: 1,
            tshirt_size: "M",
            created_at: "2026-12-27T12:00:00Z",
          }],
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: { code: "unexpected", message: fnName } });
    },
  } as unknown as SupabaseClient;

  const store = createSupabaseWhatsAppStore(fakeAdmin);
  const ev = await store.getEventStatus("alumni-meet-2027");
  assert(ev.eventFound && ev.isOpen && ev.eventDate === "2027-01-17", "Event status mapping mismatch");
  const existing = await store.getRegistrationByPhone("alumni-meet-2027", "+919876543210");
  assert(existing === null, "Expected null when no row returned");
  const lookup = await store.lookupAlumniByPhone("alumni-meet-2027", "+919876543210");
  assert(lookup.matchCount === 1 && lookup.matchedAlumniId === "DTEAA-2012-0001", "Lookup mapping mismatch");
  const created = await store.createWhatsAppEventRegistration({
    eventSlug: "alumni-meet-2027",
    conversationId: "c-1",
    phoneE164: "+919876543210",
    registrantType: "matched_alumni",
    matchedUserId: "u-1",
    matchedAlumniId: "DTEAA-2012-0001",
    matchStatus: "phone_and_year_matched",
    fullName: "Test Alumnus",
    department: "DTE",
    passOutYear: "2012",
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    tshirtSize: "M",
    preferredLanguage: "en",
    sourceInboundMessageId: "m-1",
  });
  assert(created.outcome === "created" && created.registrationCode === "AM27-WA-ABC123", "Create mapping mismatch");
  assert(rpcCalls.length === 4, "Expected 4 RPC calls");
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
    replyBody: buildLanguagePromptMessage().body,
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
    replyBody: buildLanguagePromptMessage().body,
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
  assert(store.listOutbox()[0].textBody === buildLanguagePromptMessage().body, "Test 1 expected bilingual welcome message");
  assert(store.listOutbox()[0].messageType === "interactive", "Test 1 expected interactive outbox row");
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
  assert(sender.sent[sender.sent.length - 1].body === buildLanguagePromptMessage().body, "Test 4 expected bilingual retry message");

  // Test 2 - English selection ("1") after welcome message.
  const rEn = await handler(
    await signedPost(makeMessagePayload({ id: "wamid.reg.en", from: phone1, type: "text", text: { body: "1" } })),
  );
  assert(rEn.status === 200, `Test 2 expected 200, got ${rEn.status}`);
  const convEn = store.getConversationByPhone(`+${phone1}`)!;
  assert(convEn.preferredLanguage === "en", `Test 2 expected en, got ${String(convEn.preferredLanguage)}`);
  assert(convEn.currentStep === "main_menu", `Test 2 expected main_menu, got ${convEn.currentStep}`);
  assert(convEn.status === "active", "Test 2 expected active status");
  assert(sender.sent[sender.sent.length - 1].body === buildMainMenuMessage("en").body, "Test 2 expected English main menu");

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
  assert(sender.sent[sender.sent.length - 1].body === buildMainMenuMessage("ta").body, "Test 3 expected Tamil main menu");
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
        if (fnName === "claim_whatsapp_inbound_message_v3") {
          return Promise.resolve({
            data: [{
              claimed: true,
              claim_outcome: "claimed",
              conversation_id: "conv-1",
              preferred_language: null,
              current_step: "choose_language",
              conversation_status: "active",
              current_flow: null,
              flow_data: {},
              flow_updated_at: null,
              state_version: 0,
              alumni_verify_failed_count: 0,
              alumni_verify_locked_until: null,
              inbound_message_id: "msg-1",
              claim_token: "tok-1",
              processing_attempts: 1,
            }],
            error: null,
          });
        }
        if (fnName === "enqueue_whatsapp_outbox_and_complete_inbound_v3") {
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
        "enqueue_whatsapp_outbox_and_complete_inbound_v3:23514:whatsapp_outbox_recipient_phone_e164_check",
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

Deno.test("webhook e2e: interactive button_reply and list_reply full EN & TA journeys with duplicate button delivery", async () => {
  const store = new InMemoryWhatsAppStore();
  const sender = new RecordingSender();
  const { handler } = makeHarness({ store, sender });

  const sendRawMessage = async (msg: Record<string, unknown>) => {
    const res = await handler(await signedPost(makeMessagePayload(msg)));
    assert(res.status === 200, `Expected 200 for ${String(msg.id)}`);
    return sender.sent[sender.sent.length - 1];
  };

  // English interactive journey
  const en = "919876540001";
  const enWelcome = await sendRawMessage({ id: "int.en.1", from: en, type: "text", text: { body: "Hi" } });
  assert(enWelcome.type === "interactive" && enWelcome.interactive?.type === "button", "Expected language buttons");

  const enMenu = await sendRawMessage({
    id: "int.en.2",
    from: en,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.LANG_EN, title: "English" } },
  });
  assert(enMenu.type === "interactive" && enMenu.interactive?.type === "button", "Expected EN main menu buttons");

  await sendRawMessage({
    id: "int.en.3",
    from: en,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.EVENT_REGISTER, title: "Register Now" } },
  });
  const enYearPrompt = await sendRawMessage({ id: "int.en.4", from: en, type: "text", text: { body: "Bala Murugan" } });
  assert(enYearPrompt.body.includes("Year of Passing"), "Expected EN passing year prompt directly after name");
  const enAtt = await sendRawMessage({ id: "int.en.6", from: en, type: "text", text: { body: "2015" } });
  assert(enAtt.type === "interactive" && enAtt.interactive?.type === "button", "Expected attendance buttons");

  const enList = await sendRawMessage({
    id: "int.en.7",
    from: en,
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: { id: INTERACTIVE_IDS.ATTEND_INDIVIDUAL, title: "Attend Individually" },
    },
  });
  assert(enList.type === "interactive" && enList.interactive?.type === "list", "Expected T-shirt list");

  const enSummary = await sendRawMessage({
    id: "int.en.8",
    from: en,
    type: "interactive",
    interactive: {
      type: "list_reply",
      list_reply: { id: INTERACTIVE_IDS.TSHIRT_XL, title: "XL", description: "Extra Large size" },
    },
  });
  assert(enSummary.body.includes("T-shirt Size: XL"), "Expected XL in summary");

  const confirmMsg = {
    id: "int.en.9",
    from: en,
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: { id: INTERACTIVE_IDS.CONFIRM_REGISTRATION, title: "Confirm & Submit" },
    },
  };
  const enDone = await sendRawMessage(confirmMsg);
  assert(enDone.body.includes("AM27-WA-000001"), "Expected confirmation code");
  assert(store.whatsappRegistrations.length === 1, "Expected 1 registration");
  assert(store.whatsappRegistrations[0].department === "Tool and Die", "Expected EN default department saved");

  // Duplicate button webhook delivery must NOT send twice or duplicate registration.
  const sentBefore = sender.sent.length;
  const outboxBefore = store.listOutbox().length;
  await sendRawMessage(confirmMsg);
  assert(sender.sent.length === sentBefore, "Duplicate button delivery must not resend");
  assert(store.listOutbox().length === outboxBefore, "Duplicate button delivery must not enqueue twice");
  assert(store.whatsappRegistrations.length === 1, "Duplicate button delivery must keep 1 registration");

  // Inbound interactive message stores clean structured JSON without PII title.
  const storedIn = store.getMessageByProviderId("int.en.9");
  assert(storedIn?.messageType === "interactive", "Expected interactive inbound message type");
  assert(
    JSON.stringify(storedIn?.interactivePayload) ===
      JSON.stringify({ type: "button_reply", id: INTERACTIVE_IDS.CONFIRM_REGISTRATION }),
    "Expected structured inbound interactive payload with type and id only",
  );

  // Tamil interactive journey (with family)
  const ta = "919876540002";
  await sendRawMessage({ id: "int.ta.1", from: ta, type: "text", text: { body: "வணக்கம்" } });
  await sendRawMessage({
    id: "int.ta.2",
    from: ta,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.LANG_TA, title: "தமிழ்" } },
  });
  await sendRawMessage({
    id: "int.ta.3",
    from: ta,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.EVENT_REGISTER, title: "பதிவு செய்க" } },
  });
  const taYearPrompt = await sendRawMessage({ id: "int.ta.4", from: ta, type: "text", text: { body: "கதிரவன்" } });
  assert(taYearPrompt.body.includes("தேர்ச்சி ஆண்டை"), "Expected TA passing year prompt directly after name");
  await sendRawMessage({ id: "int.ta.6", from: ta, type: "text", text: { body: "2010" } });
  await sendRawMessage({
    id: "int.ta.7",
    from: ta,
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: { id: INTERACTIVE_IDS.ATTEND_FAMILY, title: "குடும்பத்துடன்" },
    },
  });
  await sendRawMessage({ id: "int.ta.8", from: ta, type: "text", text: { body: "2" } });
  const taSummary = await sendRawMessage({
    id: "int.ta.9",
    from: ta,
    type: "interactive",
    interactive: {
      type: "list_reply",
      list_reply: { id: INTERACTIVE_IDS.TSHIRT_3XL, title: "3XL", description: "அளவு 3XL" },
    },
  });
  assert(taSummary.body.includes("மொத்த பங்கேற்பாளர்கள்: 3") && taSummary.body.includes("3XL"), "Expected Tamil family summary");
  const taDone = await sendRawMessage({
    id: "int.ta.10",
    from: ta,
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: { id: INTERACTIVE_IDS.CONFIRM_REGISTRATION, title: "உறுதிசெய்து பதிவு" },
    },
  });
  assert(taDone.body.includes("AM27-WA-000002"), "Expected Tamil confirmation code");
  assert(store.whatsappRegistrations[1].department === "Tool and Die", "Expected TA default department saved");
});

Deno.test("interactive outbox retries preserve structured payload and track delivery statuses", async () => {
  const store = new InMemoryWhatsAppStore();
  const sender = new RecordingSender();
  sender.responder = async (_to, _body, idx, interactive) => {
    assert(interactive?.type === "button", "Expected interactive button payload preserved across retry");
    if (idx === 0) return { ok: false, retryable: true, errorCode: "graph_http_503" };
    return { ok: true, providerMessageId: "wamid.out.int.retry.1" };
  };
  const { handler } = makeHarness({ store, sender, config: { maxAttempts: 3, baseBackoffSeconds: 30 } });

  const res = await handler(
    await signedPost(makeMessagePayload({
      id: "wamid.in.int.retry.1",
      from: "919876540099",
      type: "text",
      text: { body: "Hi" },
    })),
  );
  assert(res.status === 200, "Expected 200 on transient interactive send failure");
  const ob1 = store.listOutbox()[0];
  assert(ob1.messageType === "interactive" && ob1.interactivePayload !== null, "Expected interactive payload stored in outbox");
  assert(!ob1.textBody.trim().startsWith("{"), "text_body must never contain JSON");

  store.advanceSeconds(30);
  const retry = await dispatchOutboxBatch(store, sender, { baseBackoffSeconds: 30 });
  assert(retry.sent === 1, "Expected retry to succeed");
  const outMsg = store.getMessageByProviderId("wamid.out.int.retry.1");
  assert(outMsg?.messageType === "interactive", "Expected outbound messageType interactive");
  assert(outMsg?.interactivePayload !== null, "Expected outbound interactivePayload persisted");
  assert(outMsg?.deliveryStatus === "sent", "Expected initial sent status");

  // Delivery status progression: sent -> delivered -> read
  await handler(await signedPost(makeStatusPayload([
    { id: "wamid.out.int.retry.1", status: "delivered", timestamp: "1798372800" },
    { id: "wamid.out.int.retry.1", status: "read", timestamp: "1798372805" },
  ])));
  assert(store.getMessageByProviderId("wamid.out.int.retry.1")?.deliveryStatus === "read", "Expected read status");
});

Deno.test("plain-text outbox item continues to dispatch via sendText without regression", async () => {
  const store = new InMemoryWhatsAppStore();
  const sender = new RecordingSender();
  const claim = await store.claimInboundMessage({
    phoneE164: "+919876540088",
    providerMessageId: "wamid.plain.1",
    messageType: "text",
    textBody: "Hi",
    leaseSeconds: 60,
    maxAttempts: 5,
  });
  await store.enqueueOutboxAndCompleteInbound({
    inboundMessageId: claim.inboundMessageId!,
    claimToken: claim.claimToken!,
    conversationId: claim.conversationId,
    recipientPhoneE164: "+919876540088",
    replyBody: "Plain legacy text reply",
    conversationChanges: { current_step: "main_menu" },
    maxAttempts: 3,
  });

  const summary = await dispatchOutboxBatch(store, sender, { limit: 5 });
  assert(summary.sent === 1, "Expected plain text item sent");
  assert(sender.sent.length === 1 && sender.sent[0].type === "text", "Expected sendText used");
  assert(sender.sent[0].body === "Plain legacy text reply", "Plain text body mismatch");
  assert(store.listOutbox()[0].interactivePayload === null, "Plain text outbox must have null interactivePayload");
});

Deno.test("Graph API sender builds valid text, button, and list payloads and handles 131047 without PII", async () => {
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
  let nextStatus = 200;
  let nextResponse: Record<string, unknown> = { messages: [{ id: "wamid.graph.ok" }] };

  const sender = createWhatsAppGraphSender({
    graphApiVersion: "v21.0",
    phoneNumberId: TEST_PHONE_ID,
    accessToken: "secret-test-token",
    fetchImpl: async (url, init) => {
      requests.push({
        url: String(url),
        body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
      });
      return new Response(JSON.stringify(nextResponse), {
        status: nextStatus,
        headers: { "content-type": "application/json" },
      });
    },
  });

  // 1. Plain text
  const textRes = await sender.sendText("+919876543210", "Hello world");
  assert(textRes.ok && textRes.providerMessageId === "wamid.graph.ok", "Expected ok text send");
  assert(
    requests[0].body.type === "text" &&
      requests[0].body.to === "919876543210" &&
      requests[0].body.messaging_product === "whatsapp",
    "Text payload mismatch",
  );

  // 2. Interactive button message
  const menu = buildMainMenuMessage("en");
  assert(menu.type === "interactive", "Expected interactive menu");
  const btnRes = await sender.sendInteractive("+919876543210", menu.interactive);
  assert(btnRes.ok, "Expected ok button send");
  assert(requests[1].body.type === "interactive", "Expected type=interactive");
  assert(
    (requests[1].body.interactive as Record<string, unknown>).type === "button",
    "Expected interactive.type=button",
  );

  // 3. Interactive list message (Tamil)
  const listMsg = buildTshirtListMessage("ta");
  assert(listMsg.type === "interactive", "Expected interactive list");
  const listRes = await sender.sendInteractive("+919876543210", listMsg.interactive);
  assert(listRes.ok, "Expected ok list send");
  assert(
    (requests[2].body.interactive as Record<string, unknown>).type === "list",
    "Expected interactive.type=list",
  );

  // 4. Local validation failure sends zero HTTP requests
  const countBeforeInvalid = requests.length;
  const badPayload: WhatsAppInteractivePayload = {
    type: "button",
    body: { text: "Too many buttons" },
    action: {
      buttons: [1, 2, 3, 4].map((n) => ({
        type: "reply",
        reply: { id: `B_${n}`, title: `Btn ${n}` },
      })),
    },
  };
  const invalidRes = await sender.sendInteractive("+919876543210", badPayload);
  assert(
    !invalidRes.ok && !invalidRes.retryable && invalidRes.errorCode === "invalid_interactive_payload",
    "Expected local validation rejection",
  );
  assert(requests.length === countBeforeInvalid, "Must not call Graph API for invalid interactive payload");

  // 5. Meta 131047 (24h customer service window closed) -> non-retryable, zero PII logged
  const capturedLogs: string[] = [];
  const origError = console.error;
  console.error = (...args: unknown[]) => capturedLogs.push(JSON.stringify(args));
  try {
    nextStatus = 400;
    nextResponse = {
      error: {
        code: 131047,
        message: "Re-engagement message for +919876543210 secret-test-token",
      },
    };
    const winRes = await sender.sendInteractive("+919876543210", menu.interactive);
    assert(
      !winRes.ok && !winRes.retryable && winRes.errorCode === "graph_window_closed_131047",
      `Expected graph_window_closed_131047, got ${JSON.stringify(winRes)}`,
    );
    const joined = capturedLogs.join(" ");
    assert(joined.includes("131047"), "Expected numeric error code logged");
    assert(
      !joined.includes("919876543210") && !joined.includes("secret-test-token") && !joined.includes("Re-engagement"),
      "Error logs must not leak PII, secrets, or provider message text",
    );
  } finally {
    console.error = origError;
  }
});

Deno.test("createSupabaseWhatsAppStore adapter maps interactive v3/v2 RPCs cleanly", async () => {
  const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
  const menu = buildMainMenuMessage("en");
  assert(menu.type === "interactive", "Expected interactive");

  const fakeAdmin = {
    rpc(fnName: string, params: Record<string, unknown>) {
      rpcCalls.push({ fn: fnName, params });
      if (fnName === "claim_whatsapp_inbound_message_v3") {
        return Promise.resolve({
          data: [{
            claimed: true,
            claim_outcome: "claimed",
            conversation_id: "c-1",
            preferred_language: "en",
            current_step: "main_menu",
            conversation_status: "active",
            current_flow: null,
            flow_data: {},
            flow_updated_at: null,
            state_version: 2,
            alumni_verify_failed_count: 0,
            alumni_verify_locked_until: null,
            inbound_message_id: "m-1",
            claim_token: "t-1",
            processing_attempts: 1,
          }],
          error: null,
        });
      }
      if (fnName === "enqueue_whatsapp_outbox_and_complete_inbound_v3") {
        return Promise.resolve({
          data: [{
            enqueued: true,
            outbox_id: "ob-1",
            already_existed: false,
            state_conflict: false,
          }],
          error: null,
        });
      }
      if (fnName === "claim_whatsapp_outbox_batch_v2") {
        return Promise.resolve({
          data: [{
            outbox_id: "ob-1",
            conversation_id: "c-1",
            inbound_message_id: "m-1",
            recipient_phone_e164: "+919876543210",
            message_type: "interactive",
            text_body: menu.body,
            interactive_payload: menu.interactive,
            claim_token: "ot-1",
            attempt_count: 1,
            max_attempts: 5,
          }],
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: { code: "unexpected", message: fnName } });
    },
  } as unknown as SupabaseClient;

  const store = createSupabaseWhatsAppStore(fakeAdmin);
  await store.claimInboundMessage({
    phoneE164: "+919876543210",
    providerMessageId: "wamid.1",
    messageType: "interactive",
    textBody: null,
    interactivePayload: { type: "button_reply", id: "EVENT_REGISTER" },
    leaseSeconds: 60,
    maxAttempts: 5,
  });
  await store.enqueueOutboxAndCompleteInbound({
    inboundMessageId: "m-1",
    claimToken: "t-1",
    conversationId: "c-1",
    recipientPhoneE164: "+919876543210",
    replyBody: menu.body,
    messageType: "interactive",
    interactivePayload: menu.interactive,
    conversationChanges: { current_step: "main_menu" },
    expectedStateVersion: 2,
    maxAttempts: 5,
  });
  const batch = await store.claimOutboxBatch(5, 60);
  assert(
    rpcCalls.map((c) => c.fn).join(",") ===
      "claim_whatsapp_inbound_message_v3,enqueue_whatsapp_outbox_and_complete_inbound_v3,claim_whatsapp_outbox_batch_v2",
    "Expected v3/v2 RPC calls",
  );
  assert(rpcCalls[1].params.p_message_type === "interactive", "Expected p_message_type=interactive");
  assert(batch.length === 1 && batch[0].messageType === "interactive" && batch[0].interactivePayload?.type === "button", "Expected mapped interactive outbox item");
});

Deno.test("webhook e2e: Option A REGISTER deep-link for new user, HI reset, mid-flow restart, and duplicate block", async () => {
  const store = new InMemoryWhatsAppStore();
  const sender = new RecordingSender();
  const { handler } = makeHarness({ store, sender });

  const sendRawMessage = async (msg: Record<string, unknown>) => {
    const res = await handler(await signedPost(makeMessagePayload(msg)));
    assert(res.status === 200, `Expected 200 for ${String(msg.id)}`);
    return sender.sent[sender.sent.length - 1];
  };

  // 1. New user sends signed text REGISTER -> language prompt + pendingAction -> LANG_EN -> direct registration
  const newUser = "919876590001";
  const newUserE164 = `+${newUser}`;
  const langPrompt = await sendRawMessage({
    id: "reg.new.1",
    from: newUser,
    type: "text",
    text: { body: "REGISTER" },
  });
  assert(langPrompt.type === "interactive" && langPrompt.interactive?.type === "button", "Expected language buttons");
  const convAfterReg = store.getConversationByPhone(newUserE164);
  assert(convAfterReg?.currentStep === "choose_language", "Expected choose_language step");
  assert(convAfterReg?.flowData.pendingAction === "start_am27_registration", "Expected pendingAction persisted");
  assert(convAfterReg?.flowUpdatedAt !== null, "Expected flowUpdatedAt set for pendingAction TTL");

  const directNamePrompt = await sendRawMessage({
    id: "reg.new.2",
    from: newUser,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.LANG_EN, title: "English" } },
  });
  assert(directNamePrompt.body.includes("full name"), "Expected direct name prompt skipping main menu");
  assert(!directNamePrompt.body.includes("View My Registration"), "Must not show main menu first");
  const convStarted = store.getConversationByPhone(newUserE164);
  assert(convStarted?.preferredLanguage === "en", "Expected EN saved");
  assert(convStarted?.currentFlow === "alumni_meet_2027", "Expected active registration flow");
  assert(!("pendingAction" in (convStarted?.flowData ?? {})), "Expected pendingAction cleared");

  // Returning user paused at am27_collect_name sends REGISTER -> restarts cleanly without storing "REGISTER" as fullName
  const restartPrompt = await sendRawMessage({
    id: "reg.new.3",
    from: newUser,
    type: "text",
    text: { body: "REGISTER" },
  });
  assert(restartPrompt.body.includes("full name"), "Expected restarted name prompt");
  const convRestarted = store.getConversationByPhone(newUserE164);
  assert(convRestarted?.currentStep === "am27_collect_name", "Expected am27_collect_name after restart");
  assert(convRestarted?.flowData.fullName !== "REGISTER", "Must not save REGISTER as fullName");

  // Complete registration and verify subsequent REGISTER hits duplicate protection
  await sendRawMessage({ id: "reg.new.4", from: newUser, type: "text", text: { body: "Deepak Kumar" } });
  await sendRawMessage({ id: "reg.new.5", from: newUser, type: "text", text: { body: "2016" } });
  await sendRawMessage({
    id: "reg.new.6",
    from: newUser,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.ATTEND_INDIVIDUAL, title: "Attend Individually" } },
  });
  await sendRawMessage({
    id: "reg.new.7",
    from: newUser,
    type: "interactive",
    interactive: { type: "list_reply", list_reply: { id: INTERACTIVE_IDS.TSHIRT_M, title: "M", description: "Medium size" } },
  });
  const done = await sendRawMessage({
    id: "reg.new.8",
    from: newUser,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.CONFIRM_REGISTRATION, title: "Confirm & Submit" } },
  });
  assert(done.body.includes("AM27-WA-000001"), "Expected confirmation code");
  assert(store.whatsappRegistrations[0].department === "Tool and Die", "Expected default department saved");

  const dupReply = await sendRawMessage({
    id: "reg.new.9",
    from: newUser,
    type: "text",
    text: { body: "REGISTER" },
  });
  assert(dupReply.body.includes("already registered") && dupReply.body.includes("AM27-WA-000001"), "Expected duplicate block on REGISTER");

  // 2. New user sends REGISTER -> HI -> LANG_TA -> receives Tamil main menu (pendingAction cleared)
  const resetUser = "919876590002";
  await sendRawMessage({ id: "reg.rst.1", from: resetUser, type: "text", text: { body: "REGISTER" } });
  await sendRawMessage({ id: "reg.rst.2", from: resetUser, type: "text", text: { body: "HI" } });
  const convCleared = store.getConversationByPhone(`+${resetUser}`);
  assert(Object.keys(convCleared?.flowData ?? {}).length === 0, "HI must clear pendingAction");
  const taMenu = await sendRawMessage({
    id: "reg.rst.3",
    from: resetUser,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.LANG_TA, title: "தமிழ்" } },
  });
  assert(taMenu.body === buildMainMenuMessage("ta").body, "Expected Tamil main menu after HI cleared pendingAction");
  assert(store.getConversationByPhone(`+${resetUser}`)?.currentFlow === null, "Must not start registration after HI reset");
});

Deno.test("webhook e2e: marketing template Quick Reply (type=button) starts EN/TA registration, persists metadata, and preserves safeguards", async () => {
  const store = new InMemoryWhatsAppStore();
  const sender = new RecordingSender();
  const { handler } = makeHarness({ store, sender });

  const sendRawMessage = async (msg: Record<string, unknown>) => {
    const res = await handler(await signedPost(makeMessagePayload(msg)));
    assert(res.status === 200, `Expected 200 for ${String(msg.id)}`);
    return sender.sent[sender.sent.length - 1];
  };

  // 1. New user taps Meta marketing template Quick Reply ("Register Now")
  const enUser = "919876591001";
  const enUserE164 = `+${enUser}`;
  const langPrompt = await sendRawMessage({
    id: "tpl.en.1",
    from: enUser,
    context: { from: "919363061498", id: "wamid.template.001" },
    timestamp: "1735368000",
    type: "button",
    button: { payload: "Register Now", text: "Register Now" },
  });
  assert(
    langPrompt.type === "interactive" &&
      langPrompt.interactive?.type === "button",
    "Expected bilingual language buttons",
  );
  const storedIn = store.getMessageByProviderId("tpl.en.1");
  assert(
    storedIn?.messageType === "button",
    "Expected messageType=button stored",
  );
  assert(
    JSON.stringify(storedIn?.interactivePayload) ===
      JSON.stringify({ type: "template_button", payload: "Register Now" }),
    "Expected structured template_button payload persisted",
  );
  const convEn = store.getConversationByPhone(enUserE164);
  assert(
    convEn?.currentStep === "choose_language" &&
      convEn?.flowData.pendingAction === "start_am27_registration",
    "Expected pendingAction persisted",
  );

  // Tap LANG_EN -> starts registration immediately (no main menu)
  const namePrompt = await sendRawMessage({
    id: "tpl.en.2",
    from: enUser,
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: { id: INTERACTIVE_IDS.LANG_EN, title: "English" },
    },
  });
  assert(
    namePrompt.body.includes("full name") &&
      !namePrompt.body.includes("View My Registration"),
    "Expected immediate name prompt without main menu",
  );

  // Unrecognized Quick Reply mid-flow returns unsupported reply and preserves draft
  await sendRawMessage({
    id: "tpl.en.3",
    from: enUser,
    type: "text",
    text: { body: "Prakash Raj" },
  });
  const unsupported = await sendRawMessage({
    id: "tpl.en.4",
    from: enUser,
    context: { from: "919363061498", id: "wamid.template.002" },
    type: "button",
    button: { payload: "Stop Promotions", text: "Stop Promotions" },
  });
  assert(
    unsupported.body === unsupportedMessageReply("en"),
    "Unrecognized Quick Reply must return unsupported reply",
  );
  const convPreserved = store.getConversationByPhone(enUserE164);
  assert(
    convPreserved?.currentStep === "am27_collect_passout_year" &&
      convPreserved?.flowData.fullName === "Prakash Raj",
    "Unrecognized Quick Reply must preserve active draft",
  );

  // Complete registration and confirm subsequent Quick Reply hits duplicate block
  await sendRawMessage({
    id: "tpl.en.5",
    from: enUser,
    type: "text",
    text: { body: "2012" },
  });
  await sendRawMessage({
    id: "tpl.en.6",
    from: enUser,
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: {
        id: INTERACTIVE_IDS.ATTEND_INDIVIDUAL,
        title: "Attend Individually",
      },
    },
  });
  await sendRawMessage({
    id: "tpl.en.7",
    from: enUser,
    type: "interactive",
    interactive: {
      type: "list_reply",
      list_reply: {
        id: INTERACTIVE_IDS.TSHIRT_L,
        title: "L",
        description: "Large size",
      },
    },
  });
  const done = await sendRawMessage({
    id: "tpl.en.8",
    from: enUser,
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: {
        id: INTERACTIVE_IDS.CONFIRM_REGISTRATION,
        title: "Confirm & Submit",
      },
    },
  });
  assert(done.body.includes("AM27-WA-000001"), "Expected confirmation code");

  const dupReply = await sendRawMessage({
    id: "tpl.en.9",
    from: enUser,
    type: "button",
    button: { payload: "Register Now", text: "Register Now" },
  });
  assert(
    dupReply.body.includes("already registered") &&
      dupReply.body.includes("AM27-WA-000001"),
    "Duplicate protection must block repeat Quick Reply registration",
  );

  // 2. Returning Tamil user mid-flow taps Tamil Quick Reply -> clean restart in Tamil
  const taUser = "919876591002";
  await sendRawMessage({
    id: "tpl.ta.1",
    from: taUser,
    type: "text",
    text: { body: "வணக்கம்" },
  });
  await sendRawMessage({
    id: "tpl.ta.2",
    from: taUser,
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: { id: INTERACTIVE_IDS.LANG_TA, title: "தமிழ்" },
    },
  });
  await sendRawMessage({
    id: "tpl.ta.3",
    from: taUser,
    type: "interactive",
    interactive: {
      type: "button_reply",
      button_reply: { id: INTERACTIVE_IDS.EVENT_REGISTER, title: "பதிவு செய்க" },
    },
  });
  await sendRawMessage({
    id: "tpl.ta.4",
    from: taUser,
    type: "text",
    text: { body: "செந்தில்" },
  });
  const taRestart = await sendRawMessage({
    id: "tpl.ta.5",
    from: taUser,
    context: { from: "919363061498", id: "wamid.template.003" },
    type: "button",
    button: { payload: "பதிவு செய்க", text: "பதிவு செய்க" },
  });
  assert(
    taRestart.body.includes("முழு பெயரை"),
    "Expected restarted Tamil name prompt",
  );
  const convTa = store.getConversationByPhone(`+${taUser}`);
  assert(
    convTa?.currentStep === "am27_collect_name" &&
      !("fullName" in (convTa?.flowData ?? {})),
    "Tamil Quick Reply must clear old draft and restart cleanly",
  );
});

Deno.test("createSupabaseWhatsAppStore maps registration management RPCs safely", async () => {
  const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
  const fakeAdmin = {
    rpc(fnName: string, params: Record<string, unknown>) {
      rpcCalls.push({ fn: fnName, params });
      if (fnName === "lookup_whatsapp_registration_status") {
        return Promise.resolve({
          data: [{
            lookup_status: "found_whatsapp",
            registration_source: "whatsapp",
            registration_id: "wa-1",
            registration_code: "AM27-WA-MAP01",
            user_id: null,
            alumni_id: null,
            registrant_type: "non_alumni",
            full_name: "Adapter User",
            department: "Tool and Die",
            pass_out_year: "2016",
            phone_e164: "+919876591000",
            attendance_status: "attending_with_family",
            family_member_count: 2,
            total_participants: 3,
            tshirt_size: "L",
            registration_status: "confirmed",
            row_version: 2,
            created_at: "2026-12-27T10:00:00Z",
            updated_at: "2026-12-28T10:00:00Z",
            alumni_match_count: 0,
            candidate_user_id: null,
            candidate_pass_out_year: null,
          }],
          error: null,
        });
      }
      if (fnName === "get_verified_web_registration_for_whatsapp") {
        return Promise.resolve({
          data: [{
            found_status: "found_web",
            registration_id: "web-1",
            user_id: "u-1",
            alumni_id: "DTEAA-2016-001",
            full_name: "Web Adapter User",
            department: "Tool and Die",
            pass_out_year: "2016",
            attendance_status: "attending_without_family",
            family_member_count: 0,
            total_participants: 1,
            tshirt_size: "M",
            row_version: 4,
            created_at: "2026-12-16T08:00:00Z",
            updated_at: "2026-12-16T09:00:00Z",
          }],
          error: null,
        });
      }
      if (fnName === "update_event_registration_from_whatsapp") {
        return Promise.resolve({
          data: [{
            outcome: "updated",
            registration_source: "website",
            registration_id: "web-1",
            registration_code: null,
            alumni_id: "DTEAA-2016-001",
            full_name: "Web Adapter User",
            department: "Tool and Die",
            pass_out_year: "2016",
            attendance_status: "attending_with_family",
            family_member_count: 2,
            total_participants: 3,
            tshirt_size: "XL",
            row_version: 5,
            created_at: "2026-12-16T08:00:00Z",
            updated_at: "2026-12-29T02:00:00Z",
          }],
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: { code: "unexpected", message: fnName } });
    },
  } as unknown as SupabaseClient;

  const store = createSupabaseWhatsAppStore(fakeAdmin);
  const lookup = await store.lookupRegistrationStatus("alumni-meet-2027", "+919876591000");
  assert(
    lookup.lookupStatus === "found_whatsapp" &&
      lookup.registration?.registrationCode === "AM27-WA-MAP01" &&
      lookup.registration?.rowVersion === 2,
    "Unified lookup mapping mismatch",
  );
  const web = await store.getVerifiedWebRegistration("alumni-meet-2027", "+919876591000", "u-1");
  assert(
    web.foundStatus === "found_web" &&
      web.registration?.source === "website" &&
      web.registration?.rowVersion === 4,
    "Verified web lookup mapping mismatch",
  );
  const updated = await store.updateEventRegistration({
    eventSlug: "alumni-meet-2027",
    conversationId: "c-1",
    phoneE164: "+919876591000",
    registrationSource: "website",
    registrationId: "web-1",
    verifiedUserId: "u-1",
    expectedRowVersion: 4,
    attendanceStatus: "attending_with_family",
    familyMemberCount: 2,
    tshirtSize: "XL",
  });
  assert(
    updated.outcome === "updated" &&
      updated.rowVersion === 5 &&
      updated.totalParticipants === 3 &&
      rpcCalls.length === 3,
    "Update RPC mapping mismatch",
  );

  // Verify exact RPC parameter names match SQL migration signatures
  assert(
    JSON.stringify(Object.keys(rpcCalls[0].params).sort()) ===
      JSON.stringify(["p_event_slug", "p_phone_e164"]),
    "lookup_whatsapp_registration_status args mismatch",
  );
  assert(
    JSON.stringify(Object.keys(rpcCalls[1].params).sort()) ===
      JSON.stringify(["p_event_slug", "p_phone_e164", "p_user_id"]),
    "get_verified_web_registration_for_whatsapp args mismatch",
  );
  assert(
    JSON.stringify(Object.keys(rpcCalls[2].params).sort()) ===
      JSON.stringify([
        "p_attendance_status",
        "p_conversation_id",
        "p_event_slug",
        "p_expected_row_version",
        "p_family_member_count",
        "p_phone_e164",
        "p_registration_id",
        "p_registration_source",
        "p_tshirt_size",
        "p_verified_user_id",
      ]),
    "update_event_registration_from_whatsapp args mismatch",
  );

  // Verify verification_unavailable maps cleanly
  const unavailStore = createSupabaseWhatsAppStore({
    rpc() {
      return Promise.resolve({
        data: [{
          lookup_status: "verification_unavailable",
          registration_source: null,
          registration_id: null,
          registration_code: null,
          user_id: null,
          alumni_id: null,
          registrant_type: null,
          full_name: null,
          department: null,
          pass_out_year: null,
          phone_e164: null,
          attendance_status: null,
          family_member_count: null,
          total_participants: null,
          tshirt_size: null,
          registration_status: null,
          row_version: null,
          created_at: null,
          updated_at: null,
          alumni_match_count: 1,
          candidate_user_id: null,
          candidate_pass_out_year: null,
        }],
        error: null,
      });
    },
  } as unknown as SupabaseClient);
  const unavail = await unavailStore.lookupRegistrationStatus("alumni-meet-2027", "+919876591001");
  assert(
    unavail.lookupStatus === "verification_unavailable" &&
      unavail.registration === null &&
      unavail.alumniMatchCount === 1 &&
      unavail.candidateUserId === null,
    "verification_unavailable mapping mismatch",
  );
});

Deno.test("webhook e2e: website registration lookup, edit, concurrent conflict, and zero duplicates", async () => {
  const store = new InMemoryWhatsAppStore();
  const phone = "919876599001";
  store.alumniProfiles.push({
    userId: "u-e2e-web",
    alumniId: "DTEAA-2015-0101",
    fullName: "Meena Devi",
    department: "Tool and Die",
    passOutYear: "2015",
    phoneE164: `+${phone}`,
    status: "verified",
  });
  store.webRegisteredUserIds.add("u-e2e-web");
  store.webRegistrations.set("u-e2e-web", {
    source: "website",
    registrationId: "web-e2e-1",
    registrationCode: null,
    userId: "u-e2e-web",
    alumniId: "DTEAA-2015-0101",
    registrantType: "matched_alumni",
    fullName: "Meena Devi",
    department: "Tool and Die",
    passOutYear: "2015",
    phoneE164: `+${phone}`,
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "S",
    registrationStatus: "confirmed",
    rowVersion: 1,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
  });

  const sender = new RecordingSender();
  const { handler } = makeHarness({ store, sender });

  const sendMsg = async (msg: Record<string, unknown>) => {
    const res = await handler(await signedPost(makeMessagePayload(msg)));
    assert(res.status === 200, `Expected 200 for ${String(msg.id)}`);
    return sender.sent[sender.sent.length - 1];
  };

  await sendMsg({ id: "e2e.1", from: phone, type: "text", text: { body: "Hi" } });
  await sendMsg({
    id: "e2e.2",
    from: phone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.LANG_EN, title: "English" } },
  });
  const challenge = await sendMsg({
    id: "e2e.3",
    from: phone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.EVENT_STATUS, title: "View My Registration" } },
  });
  assert(!challenge.body.includes("Meena"), "No PII before year verification");

  const menu = await sendMsg({ id: "e2e.4", from: phone, type: "text", text: { body: "2015" } });
  assert(menu.body.includes("Website") && menu.body.includes("Meena Devi"), "Expected Website registration menu");

  await sendMsg({
    id: "e2e.5",
    from: phone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.EDIT_REGISTRATION, title: "Edit Registration" } },
  });
  await sendMsg({
    id: "e2e.6",
    from: phone,
    type: "interactive",
    interactive: { type: "list_reply", list_reply: { id: INTERACTIVE_IDS.EDIT_FIELD_ATTENDANCE, title: "Attendance Status" } },
  });
  await sendMsg({
    id: "e2e.7",
    from: phone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.ATTEND_FAMILY, title: "Attend With Family" } },
  });
  const summary = await sendMsg({ id: "e2e.8", from: phone, type: "text", text: { body: "2" } });
  assert(summary.body.includes("Total Attendees: 3"), "Expected summary with 3 total attendees");

  const saved = await sendMsg({
    id: "e2e.9",
    from: phone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.CONFIRM_EDIT, title: "Confirm & Save" } },
  });
  assert(
    saved.body.includes("updated") &&
      store.webRegistrations.get("u-e2e-web")?.familyMemberCount === 2 &&
      store.webRegistrations.get("u-e2e-web")?.rowVersion === 2 &&
      store.whatsappRegistrations.length === 0,
    "Website edit must update web table only without creating WhatsApp duplicate",
  );

  // Start second edit and simulate concurrent website change -> must conflict safely
  await sendMsg({
    id: "e2e.10",
    from: phone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.EVENT_STATUS, title: "View My Registration" } },
  });
  await sendMsg({ id: "e2e.11", from: phone, type: "text", text: { body: "2015" } });
  await sendMsg({
    id: "e2e.12",
    from: phone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.EDIT_REGISTRATION, title: "Edit Registration" } },
  });
  await sendMsg({
    id: "e2e.13",
    from: phone,
    type: "interactive",
    interactive: { type: "list_reply", list_reply: { id: INTERACTIVE_IDS.EDIT_FIELD_TSHIRT, title: "T-Shirt Size" } },
  });
  await sendMsg({
    id: "e2e.14",
    from: phone,
    type: "interactive",
    interactive: { type: "list_reply", list_reply: { id: INTERACTIVE_IDS.TSHIRT_3XL, title: "3XL" } },
  });

  const cur = store.webRegistrations.get("u-e2e-web")!;
  store.webRegistrations.set("u-e2e-web", { ...cur, tshirtSize: "XL", rowVersion: 3 });

  const conflict = await sendMsg({
    id: "e2e.15",
    from: phone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.CONFIRM_EDIT, title: "Confirm & Save" } },
  });
  assert(
    conflict.body.includes("updated elsewhere") &&
      store.webRegistrations.get("u-e2e-web")?.tshirtSize === "XL",
    "Expected safe conflict handling preserving concurrent website edit",
  );
});

Deno.test("webhook e2e: blank pass_out_year and cancelled WA + existing website registration", async () => {
  const store = new InMemoryWhatsAppStore();
  const sender = new RecordingSender();
  const { handler } = makeHarness({ store, sender });

  const sendMsg = async (msg: Record<string, unknown>) => {
    const res = await handler(await signedPost(makeMessagePayload(msg)));
    assert(res.status === 200, `Expected 200 for ${String(msg.id)}`);
    return sender.sent[sender.sent.length - 1];
  };

  // 1. Blank pass_out_year profile with active website registration
  const missingPhone = "919876599010";
  store.alumniProfiles.push({
    userId: "u-blank-yr",
    alumniId: "DTEAA-0000-0010",
    fullName: "Hidden Blank Year",
    department: "Tool and Die",
    passOutYear: "   ",
    phoneE164: `+${missingPhone}`,
    status: "verified",
  });
  store.webRegisteredUserIds.add("u-blank-yr");
  store.webRegistrations.set("u-blank-yr", {
    source: "website",
    registrationId: "web-blank-1",
    registrationCode: null,
    userId: "u-blank-yr",
    alumniId: "DTEAA-0000-0010",
    registrantType: "matched_alumni",
    fullName: "Hidden Blank Year",
    department: "Tool and Die",
    passOutYear: "",
    phoneE164: `+${missingPhone}`,
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "M",
    registrationStatus: "confirmed",
    rowVersion: 1,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
  });

  await sendMsg({ id: "by.1", from: missingPhone, type: "text", text: { body: "Hi" } });
  await sendMsg({
    id: "by.2",
    from: missingPhone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.LANG_EN, title: "English" } },
  });
  const byReply = await sendMsg({
    id: "by.3",
    from: missingPhone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.EVENT_STATUS, title: "View My Registration" } },
  });
  assert(
    byReply.body.includes("Year of Passing is missing or incomplete") &&
      !byReply.body.includes("No Grand Trio Festival & ALUMNI MEET 2027 registration was found") &&
      !byReply.body.includes("Hidden Blank Year"),
    "Blank pass_out_year must return verification_unavailable without PII leak",
  );

  // 2. Cancelled WA registration + existing active website registration
  const canPhone = "919876599020";
  store.alumniProfiles.push({
    userId: "u-can-e2e",
    alumniId: "DTEAA-2016-0202",
    fullName: "Arul Moorthy",
    department: "Tool and Die",
    passOutYear: "2016",
    phoneE164: `+${canPhone}`,
    status: "verified",
  });
  store.whatsappRegistrations.push({
    id: "wa-cancelled-1",
    eventSlug: "alumni-meet-2027",
    registrationCode: "AM27-WA-CAN01",
    registrantType: "matched_alumni",
    matchedUserId: "u-can-e2e",
    matchedAlumniId: "DTEAA-2016-0202",
    matchStatus: "phone_and_year_matched",
    fullName: "Arul Moorthy",
    department: "Tool and Die",
    passOutYear: "2016",
    phoneE164: `+${canPhone}`,
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "S",
    preferredLanguage: "en",
    sourceInboundMessageId: null,
    registrationStatus: "cancelled",
    rowVersion: 2,
    createdAt: "2026-12-20T08:00:00.000Z",
    updatedAt: "2026-12-21T08:00:00.000Z",
  });
  store.webRegistrations.set("u-can-e2e", {
    source: "website",
    registrationId: "web-can-e2e",
    registrationCode: null,
    userId: "u-can-e2e",
    alumniId: "DTEAA-2016-0202",
    registrantType: "matched_alumni",
    fullName: "Arul Moorthy",
    department: "Tool and Die",
    passOutYear: "2016",
    phoneE164: `+${canPhone}`,
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "M",
    registrationStatus: "confirmed",
    rowVersion: 1,
    createdAt: "2026-12-22T08:00:00.000Z",
    updatedAt: "2026-12-22T08:00:00.000Z",
  });

  await sendMsg({ id: "cw.1", from: canPhone, type: "text", text: { body: "Hi" } });
  await sendMsg({
    id: "cw.2",
    from: canPhone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.LANG_EN, title: "English" } },
  });
  const cwChal = await sendMsg({
    id: "cw.3",
    from: canPhone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.EVENT_STATUS, title: "View My Registration" } },
  });
  assert(
    !cwChal.body.includes("AM27-WA-CAN01") && !cwChal.body.includes("Arul Moorthy"),
    "Must not reveal cancelled WA or web profile before verify",
  );
  const cwMenu = await sendMsg({ id: "cw.4", from: canPhone, type: "text", text: { body: "2016" } });
  assert(
    cwMenu.body.includes("Website") && cwMenu.body.includes("DTEAA-2016-0202"),
    "Must load active website registration instead of cancelled WA row",
  );
  await sendMsg({
    id: "cw.5",
    from: canPhone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.EDIT_REGISTRATION, title: "Edit Registration" } },
  });
  await sendMsg({
    id: "cw.6",
    from: canPhone,
    type: "interactive",
    interactive: { type: "list_reply", list_reply: { id: INTERACTIVE_IDS.EDIT_FIELD_TSHIRT, title: "T-Shirt Size" } },
  });
  await sendMsg({
    id: "cw.7",
    from: canPhone,
    type: "interactive",
    interactive: { type: "list_reply", list_reply: { id: INTERACTIVE_IDS.TSHIRT_XXL, title: "XXL" } },
  });
  const cwSaved = await sendMsg({
    id: "cw.8",
    from: canPhone,
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: INTERACTIVE_IDS.CONFIRM_EDIT, title: "Confirm & Save" } },
  });
  assert(
    cwSaved.body.includes("Website") &&
      store.webRegistrations.get("u-can-e2e")?.tshirtSize === "XXL" &&
      store.whatsappRegistrations[0].registrationStatus === "cancelled" &&
      store.whatsappRegistrations[0].tshirtSize === "S",
    "Must update website registration only while leaving cancelled WA row untouched",
  );
});
