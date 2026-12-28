import {
  constantTimeTokenEqual,
  isAllowedDeliveryStatus,
  isValidE164,
  parseMetaTimestamp,
  readRequestBodyWithLimit,
  verifyMetaSignature,
} from "./helpers.ts";
import {
  extractInboundInteractiveReply,
  extractInboundTemplateButtonReply,
} from "./interactive.ts";
import { processWhatsAppMessage } from "./registration_flow.ts";
import {
  WhatsAppStoreError,
  type OutboxItem,
  type WhatsAppGraphSender,
  type WhatsAppStore,
} from "./store.ts";

export const DEFAULT_MAX_BODY_BYTES = 262_144; // 256 KiB
export const DEFAULT_LEASE_SECONDS = 60;
export const DEFAULT_MAX_ATTEMPTS = 5;
export const DEFAULT_DRAIN_LIMIT = 5;
export const DEFAULT_BASE_BACKOFF_SECONDS = 30;
export const DEFAULT_BUSY_RETRY_ATTEMPTS = 5;
export const DEFAULT_BUSY_RETRY_DELAY_MS = 150;

export type WhatsAppInboundMessage = {
  from?: string;
  id?: string;
  type?: string;
  text?: { body?: string };
  button?: { payload?: string; text?: string };
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string; description?: string };
  };
};

export type WhatsAppTextMessage = WhatsAppInboundMessage;

export type WhatsAppStatus = {
  id?: string;
  status?: string;
  timestamp?: string | number;
};

type WhatsAppWebhookBody = {
  object?: unknown;
  entry?: Array<{
    changes?: Array<{
      field?: unknown;
      value?: {
        metadata?: { phone_number_id?: unknown };
        messages?: WhatsAppTextMessage[];
        statuses?: WhatsAppStatus[];
      };
    }>;
  }>;
};

export type WebhookConfig = {
  verifyToken?: string;
  metaAppSecret?: string;
  expectedPhoneNumberId?: string;
  maxBodyBytes?: number;
  leaseSeconds?: number;
  maxAttempts?: number;
  drainLimit?: number;
  baseBackoffSeconds?: number;
  busyRetryAttempts?: number;
  busyRetryDelayMs?: number;
};

export type WebhookDependencies = {
  getConfig: () => WebhookConfig;
  getStore: () => WhatsAppStore;
  getSender: () => WhatsAppGraphSender;
};

export type DispatchSummary = {
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
};

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
    },
  });

const textResponse = (
  body: string,
  status: number,
  extraHeaders: Record<string, string> = {},
): Response =>
  new Response(body, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "x-content-type-options": "nosniff",
      ...extraHeaders,
    },
  });

async function dispatchSingleOutboxItem(
  store: WhatsAppStore,
  sender: WhatsAppGraphSender,
  item: OutboxItem,
  baseBackoffSeconds: number,
): Promise<"sent" | "retried" | "failed" | "lost_lease"> {
  const sendResult = item.messageType === "interactive" && item.interactivePayload
    ? await sender.sendInteractive(
      item.recipientPhoneE164,
      item.interactivePayload,
    )
    : await sender.sendText(item.recipientPhoneE164, item.textBody);
  if (sendResult.ok) {
    const completion = await store.completeOutboxSent(
      item.outboxId,
      item.claimToken,
      sendResult.providerMessageId,
    );
    if (!completion.completed) {
      console.warn("WhatsApp outbox completion skipped due to lost lease");
      return "lost_lease";
    }
    return "sent";
  }

  const failure = await store.recordOutboxFailure(
    item.outboxId,
    item.claimToken,
    sendResult.errorCode,
    sendResult.retryable,
    baseBackoffSeconds,
  );
  if (!failure.updated) {
    console.warn("WhatsApp outbox failure update skipped due to lost lease");
    return "lost_lease";
  }
  return failure.nextStatus === "pending" ? "retried" : "failed";
}

export async function dispatchOutboxBatch(
  store: WhatsAppStore,
  sender: WhatsAppGraphSender,
  options: {
    outboxIds?: string[];
    limit?: number;
    leaseSeconds?: number;
    baseBackoffSeconds?: number;
  } = {},
): Promise<DispatchSummary> {
  const summary: DispatchSummary = {
    claimed: 0,
    sent: 0,
    retried: 0,
    failed: 0,
  };
  const limit = options.limit ?? DEFAULT_DRAIN_LIMIT;
  const leaseSeconds = options.leaseSeconds ?? DEFAULT_LEASE_SECONDS;
  const baseBackoffSeconds = options.baseBackoffSeconds ?? DEFAULT_BASE_BACKOFF_SECONDS;
  const dispatchedIds = new Set<string>();

  for (const outboxId of options.outboxIds ?? []) {
    const claimed = await store.claimOutboxBatch(1, leaseSeconds, outboxId);
    for (const item of claimed) {
      dispatchedIds.add(item.outboxId);
      summary.claimed += 1;
      const outcome = await dispatchSingleOutboxItem(
        store,
        sender,
        item,
        baseBackoffSeconds,
      );
      if (outcome !== "lost_lease") summary[outcome] += 1;
    }
  }

  const remaining = Math.max(0, limit - dispatchedIds.size);
  if (remaining > 0) {
    const dueItems = await store.claimOutboxBatch(remaining, leaseSeconds, null);
    for (const item of dueItems) {
      if (dispatchedIds.has(item.outboxId)) continue;
      summary.claimed += 1;
      const outcome = await dispatchSingleOutboxItem(
        store,
        sender,
        item,
        baseBackoffSeconds,
      );
      if (outcome !== "lost_lease") summary[outcome] += 1;
    }
  }

  return summary;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function handleGetVerification(
  request: Request,
  config: WebhookConfig,
): Promise<Response> {
  const expectedToken = config.verifyToken;
  if (!expectedToken) {
    console.error("WhatsApp webhook verification is not configured", {
      missing: "WHATSAPP_VERIFY_TOKEN",
    });
    return textResponse("Webhook verification is not configured", 500);
  }

  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  const tokenMatches = await constantTimeTokenEqual(token, expectedToken);
  if (mode === "subscribe" && tokenMatches && challenge) {
    return textResponse(challenge, 200);
  }

  return textResponse("Forbidden", 403);
}

export function createWebhookHandler(deps: WebhookDependencies) {
  return async (request: Request): Promise<Response> => {
    const config = deps.getConfig();

    if (request.method === "GET") {
      return await handleGetVerification(request, config);
    }

    if (request.method !== "POST") {
      return textResponse("Method not allowed", 405, { allow: "GET, POST" });
    }

    const maxBodyBytes = config.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
    const bodyResult = await readRequestBodyWithLimit(request, maxBodyBytes);
    if (!bodyResult.ok) {
      console.warn("Rejecting oversized WhatsApp webhook payload", {
        maxBodyBytes,
      });
      return jsonResponse({ error: "Payload too large" }, 413);
    }

    const appSecret = config.metaAppSecret;
    if (!appSecret) {
      console.error("WhatsApp webhook signature secret is not configured", {
        missing: "META_APP_SECRET",
      });
      return jsonResponse(
        { error: "Webhook signature verification is not configured" },
        500,
      );
    }

    const signatureValid = await verifyMetaSignature(
      bodyResult.bytes,
      request.headers.get("x-hub-signature-256"),
      appSecret,
    );
    if (!signatureValid) {
      return textResponse("Invalid webhook signature", 401);
    }

    let payload: WhatsAppWebhookBody;
    try {
      const decoded = new TextDecoder("utf-8", { fatal: true }).decode(
        bodyResult.bytes,
      );
      const parsed: unknown = JSON.parse(decoded);
      if (
        !isRecord(parsed) ||
        parsed.object !== "whatsapp_business_account" ||
        !Array.isArray(parsed.entry)
      ) {
        return jsonResponse({ error: "Invalid webhook payload" }, 400);
      }
      payload = parsed as WhatsAppWebhookBody;
    } catch {
      return jsonResponse({ error: "Invalid JSON" }, 400);
    }

    const expectedPhoneNumberId = config.expectedPhoneNumberId;
    if (!expectedPhoneNumberId) {
      console.error("WhatsApp phone number ID is not configured", {
        missing: "WHATSAPP_PHONE_NUMBER_ID",
      });
      return jsonResponse({ error: "Webhook is not configured" }, 500);
    }

    const leaseSeconds = config.leaseSeconds ?? DEFAULT_LEASE_SECONDS;
    const maxAttempts = config.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    const drainLimit = config.drainLimit ?? DEFAULT_DRAIN_LIMIT;
    const baseBackoffSeconds = config.baseBackoffSeconds ?? DEFAULT_BASE_BACKOFF_SECONDS;
    const busyRetryAttempts = Math.max(0, config.busyRetryAttempts ?? DEFAULT_BUSY_RETRY_ATTEMPTS);
    const busyRetryDelayMs = Math.max(1, config.busyRetryDelayMs ?? DEFAULT_BUSY_RETRY_DELAY_MS);
    const newlyEnqueuedOutboxIds: string[] = [];

    try {
      const store = deps.getStore();

      for (const entry of payload.entry ?? []) {
        if (!isRecord(entry) || !Array.isArray(entry.changes)) continue;

        for (const change of entry.changes) {
          if (!isRecord(change) || change.field !== "messages") {
            console.warn("Ignoring webhook event for unsupported change field");
            continue;
          }

          const value = change.value;
          if (!isRecord(value)) continue;

          const receivedPhoneNumberId = isRecord(value.metadata)
            ? value.metadata.phone_number_id
            : undefined;

          if (
            typeof receivedPhoneNumberId !== "string" ||
            receivedPhoneNumberId !== expectedPhoneNumberId
          ) {
            console.warn("Ignoring webhook event with missing or unexpected phone number ID");
            continue;
          }

          for (const status of Array.isArray(value.statuses) ? value.statuses : []) {
            if (!status?.id || typeof status.id !== "string") continue;
            if (!isAllowedDeliveryStatus(status.status)) {
              console.warn("Ignoring unsupported WhatsApp delivery status");
              continue;
            }
            const statusTimestamp = parseMetaTimestamp(status.timestamp);
            await store.applyDeliveryStatus(status.id, status.status, statusTimestamp);
          }

          for (const message of Array.isArray(value.messages) ? value.messages : []) {
            if (!message?.id || typeof message.id !== "string") continue;
            if (!message?.from || typeof message.from !== "string") continue;

            const phoneE164 = `+${message.from.replace(/^\+/, "")}`;
            if (!isValidE164(phoneE164)) {
              console.warn("Ignoring WhatsApp message with invalid sender format");
              continue;
            }

            const messageType = typeof message.type === "string"
              ? message.type
              : "unknown";
            const textBody = messageType === "text" && typeof message.text?.body === "string"
              ? message.text.body
              : null;
            const interactiveReply = messageType === "interactive"
              ? extractInboundInteractiveReply(message.interactive)
              : null;
            const templateButtonReply = messageType === "button"
              ? extractInboundTemplateButtonReply(message.button)
              : null;
            const inboundInteractivePayload = interactiveReply
              ? { type: interactiveReply.type, id: interactiveReply.id }
              : templateButtonReply
              ? {
                type: "template_button",
                payload: templateButtonReply.payload ??
                  templateButtonReply.text,
              }
              : null;

            let claim = await store.claimInboundMessage({
              phoneE164,
              providerMessageId: message.id,
              messageType,
              textBody,
              interactivePayload: inboundInteractivePayload,
              leaseSeconds,
              maxAttempts,
            });

            // Briefly wait and retry if another message from the same conversation
            // currently holds an active processing lease.
            for (
              let busyAttempt = 0;
              !claim.claimed &&
              claim.claimOutcome === "conversation_busy" &&
              busyAttempt < busyRetryAttempts;
              busyAttempt += 1
            ) {
              await new Promise((resolve) => setTimeout(resolve, busyRetryDelayMs));
              claim = await store.claimInboundMessage({
                phoneE164,
                providerMessageId: message.id,
                messageType,
                textBody,
                interactivePayload: inboundInteractivePayload,
                leaseSeconds,
                maxAttempts,
              });
            }

            if (!claim.claimed && claim.claimOutcome === "conversation_busy") {
              throw new Error("conversation_busy");
            }

            if (!claim.claimed || !claim.inboundMessageId || !claim.claimToken) {
              continue;
            }

            try {
              const { outbound, conversationChanges } =
                await processWhatsAppMessage({
                  claim,
                  phoneE164,
                  messageType,
                  textBody: textBody ?? undefined,
                  interactiveReply,
                  templateButtonReply,
                  store,
                });

              const enqueueResult = await store.enqueueOutboxAndCompleteInbound({
                inboundMessageId: claim.inboundMessageId,
                claimToken: claim.claimToken,
                conversationId: claim.conversationId,
                recipientPhoneE164: phoneE164,
                replyBody: outbound.body,
                messageType: outbound.type,
                interactivePayload: outbound.type === "interactive"
                  ? outbound.interactive
                  : null,
                conversationChanges,
                expectedStateVersion: claim.stateVersion,
                maxAttempts,
              });

              if (enqueueResult.stateConflict) {
                throw new Error("conversation_state_conflict");
              }

              if (enqueueResult.enqueued && enqueueResult.outboxId && !enqueueResult.alreadyExisted) {
                newlyEnqueuedOutboxIds.push(enqueueResult.outboxId);
              }
            } catch (error) {
              await store.markInboundFailed(
                claim.inboundMessageId,
                claim.claimToken,
                error instanceof WhatsAppStoreError
                  ? error.safeErrorCode
                  : error instanceof Error
                  ? error.name
                  : "processing_error",
              );
              throw error;
            }
          }
        }
      }

      // Best-effort immediate dispatch after durable commit.
      // Any outbound failure stays durably queued with backoff and MUST NOT
      // cause Meta to retry an already-processed inbound webhook delivery.
      try {
        await dispatchOutboxBatch(store, deps.getSender(), {
          outboxIds: newlyEnqueuedOutboxIds,
          limit: Math.max(drainLimit, newlyEnqueuedOutboxIds.length),
          leaseSeconds,
          baseBackoffSeconds,
        });
      } catch (dispatchError) {
        console.error("WhatsApp outbox dispatch pass failed", {
          errorName: dispatchError instanceof Error ? dispatchError.name : "unknown_error",
        });
      }

      return jsonResponse({ received: true });
    } catch (error) {
      console.error("WhatsApp webhook processing failed", {
        errorName: error instanceof Error ? error.name : "unknown_error",
        ...(error instanceof WhatsAppStoreError ? error.diagnostics : {}),
      });
      return jsonResponse({ error: "Webhook processing failed" }, 500);
    }
  };
}
