import type { SupabaseClient } from "@supabase/supabase-js";
import {
  extractSafeDbErrorDiagnostics,
  formatSafeDbErrorCode,
  isRetryableGraphStatus,
  type ConversationChanges,
  type DeliveryStatus,
  type Locale,
  type SafeDbErrorDiagnostics,
} from "./helpers.ts";

export class WhatsAppStoreError extends Error {
  readonly diagnostics: SafeDbErrorDiagnostics;
  readonly safeErrorCode: string;

  constructor(message: string, diagnostics: SafeDbErrorDiagnostics) {
    super(message);
    this.name = "WhatsAppStoreError";
    this.diagnostics = diagnostics;
    this.safeErrorCode = formatSafeDbErrorCode(diagnostics);
  }
}

export type ClaimInboundInput = {
  phoneE164: string;
  providerMessageId: string;
  messageType: string;
  textBody: string | null;
  leaseSeconds: number;
  maxAttempts: number;
};

export type ClaimInboundResult = {
  claimed: boolean;
  claimOutcome: string;
  conversationId: string;
  preferredLanguage: Locale | null;
  currentStep: string;
  conversationStatus: "active" | "closed" | "handed_off";
  inboundMessageId: string | null;
  claimToken: string | null;
  processingAttempts: number;
};

export type EnqueueOutboxInput = {
  inboundMessageId: string;
  claimToken: string;
  conversationId: string;
  recipientPhoneE164: string;
  replyBody: string;
  conversationChanges: ConversationChanges;
  maxAttempts: number;
};

export type EnqueueOutboxResult = {
  enqueued: boolean;
  outboxId: string | null;
  alreadyExisted: boolean;
};

export type OutboxItem = {
  outboxId: string;
  conversationId: string;
  inboundMessageId: string;
  recipientPhoneE164: string;
  textBody: string;
  claimToken: string;
  attemptCount: number;
  maxAttempts: number;
};

export type OutboxFailureResult = {
  updated: boolean;
  nextStatus: "pending" | "failed" | null;
  nextAttemptAt: string | null;
};

export type CompleteOutboxSentResult = {
  completed: boolean;
  finalDeliveryStatus: DeliveryStatus | null;
};

export interface WhatsAppStore {
  claimInboundMessage(input: ClaimInboundInput): Promise<ClaimInboundResult>;
  enqueueOutboxAndCompleteInbound(input: EnqueueOutboxInput): Promise<EnqueueOutboxResult>;
  markInboundFailed(inboundMessageId: string, claimToken: string, errorCode: string): Promise<boolean>;
  claimOutboxBatch(limit: number, leaseSeconds: number, outboxId?: string | null): Promise<OutboxItem[]>;
  completeOutboxSent(outboxId: string, claimToken: string, providerMessageId: string): Promise<CompleteOutboxSentResult>;
  recordOutboxFailure(
    outboxId: string,
    claimToken: string,
    errorCode: string,
    retryable: boolean,
    baseBackoffSeconds?: number,
  ): Promise<OutboxFailureResult>;
  applyDeliveryStatus(
    providerMessageId: string,
    status: DeliveryStatus,
    statusTimestamp: string | null,
  ): Promise<string>;
}

export type SendTextResult =
  | { ok: true; providerMessageId: string }
  | { ok: false; retryable: boolean; errorCode: string };

export interface WhatsAppGraphSender {
  sendText(toPhoneE164: string, body: string): Promise<SendTextResult>;
}

type ClaimInboundRow = {
  claimed: boolean;
  claim_outcome: string;
  conversation_id: string;
  preferred_language: Locale | null;
  current_step: string;
  conversation_status: "active" | "closed" | "handed_off";
  inbound_message_id: string | null;
  claim_token: string | null;
  processing_attempts: number;
};

type EnqueueOutboxRow = {
  enqueued: boolean;
  outbox_id: string | null;
  already_existed: boolean;
};

type OutboxBatchRow = {
  outbox_id: string;
  conversation_id: string;
  inbound_message_id: string;
  recipient_phone_e164: string;
  text_body: string;
  claim_token: string;
  attempt_count: number;
  max_attempts: number;
};

type CompleteOutboxRow = {
  completed: boolean;
  final_delivery_status: DeliveryStatus | null;
};

type OutboxFailureRow = {
  updated: boolean;
  next_status: "pending" | "failed" | null;
  next_attempt_at: string | null;
};

function firstRow<T>(data: unknown): T | null {
  if (Array.isArray(data)) return (data[0] as T | undefined) ?? null;
  return (data as T | null) ?? null;
}

export function createSupabaseWhatsAppStore(admin: SupabaseClient): WhatsAppStore {
  return {
    async claimInboundMessage(input: ClaimInboundInput): Promise<ClaimInboundResult> {
      const { data, error } = await admin.rpc("claim_whatsapp_inbound_message", {
        p_phone_e164: input.phoneE164,
        p_provider_message_id: input.providerMessageId,
        p_message_type: input.messageType,
        p_text_body: input.textBody,
        p_lease_seconds: input.leaseSeconds,
        p_max_attempts: input.maxAttempts,
      });

      const row = firstRow<ClaimInboundRow>(data);
      if (error || !row) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "claim_whatsapp_inbound_message",
          error,
        );
        console.error("Could not claim inbound WhatsApp message", diagnostics);
        throw new WhatsAppStoreError("Could not claim inbound message", diagnostics);
      }

      return {
        claimed: row.claimed,
        claimOutcome: row.claim_outcome,
        conversationId: row.conversation_id,
        preferredLanguage: row.preferred_language,
        currentStep: row.current_step,
        conversationStatus: row.conversation_status,
        inboundMessageId: row.inbound_message_id,
        claimToken: row.claim_token,
        processingAttempts: row.processing_attempts,
      };
    },

    async enqueueOutboxAndCompleteInbound(input: EnqueueOutboxInput): Promise<EnqueueOutboxResult> {
      const { data, error } = await admin.rpc(
        "enqueue_whatsapp_outbox_and_complete_inbound",
        {
          p_inbound_message_id: input.inboundMessageId,
          p_claim_token: input.claimToken,
          p_conversation_id: input.conversationId,
          p_recipient_phone_e164: input.recipientPhoneE164,
          p_reply_body: input.replyBody,
          p_preferred_language: input.conversationChanges.preferred_language ?? null,
          p_current_step: input.conversationChanges.current_step ?? null,
          p_conversation_status: input.conversationChanges.status ?? null,
          p_max_attempts: input.maxAttempts,
        },
      );

      const row = firstRow<EnqueueOutboxRow>(data);
      if (error || !row) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "enqueue_whatsapp_outbox_and_complete_inbound",
          error,
        );
        console.error("Could not enqueue WhatsApp outbox reply", {
          ...diagnostics,
          hasPreferredLanguage: Boolean(input.conversationChanges.preferred_language),
          currentStep: input.conversationChanges.current_step ?? null,
          conversationStatus: input.conversationChanges.status ?? null,
        });
        throw new WhatsAppStoreError("Could not enqueue outbound reply", diagnostics);
      }

      return {
        enqueued: row.enqueued,
        outboxId: row.outbox_id,
        alreadyExisted: row.already_existed,
      };
    },

    async markInboundFailed(
      inboundMessageId: string,
      claimToken: string,
      errorCode: string,
    ): Promise<boolean> {
      const { data, error } = await admin.rpc("mark_whatsapp_inbound_failed", {
        p_inbound_message_id: inboundMessageId,
        p_claim_token: claimToken,
        p_error_code: errorCode,
      });

      if (error) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "mark_whatsapp_inbound_failed",
          error,
        );
        console.error("Could not mark inbound WhatsApp message failed", diagnostics);
        return false;
      }
      return Boolean(data);
    },

    async claimOutboxBatch(
      limit: number,
      leaseSeconds: number,
      outboxId: string | null = null,
    ): Promise<OutboxItem[]> {
      const { data, error } = await admin.rpc("claim_whatsapp_outbox_batch", {
        p_limit: limit,
        p_lease_seconds: leaseSeconds,
        p_outbox_id: outboxId,
      });

      if (error) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "claim_whatsapp_outbox_batch",
          error,
        );
        console.error("Could not claim WhatsApp outbox batch", diagnostics);
        throw new WhatsAppStoreError("Could not claim outbox batch", diagnostics);
      }

      const rows = (Array.isArray(data) ? data : []) as OutboxBatchRow[];
      return rows.map((row) => ({
        outboxId: row.outbox_id,
        conversationId: row.conversation_id,
        inboundMessageId: row.inbound_message_id,
        recipientPhoneE164: row.recipient_phone_e164,
        textBody: row.text_body,
        claimToken: row.claim_token,
        attemptCount: row.attempt_count,
        maxAttempts: row.max_attempts,
      }));
    },

    async completeOutboxSent(
      outboxId: string,
      claimToken: string,
      providerMessageId: string,
    ): Promise<CompleteOutboxSentResult> {
      const { data, error } = await admin.rpc("complete_whatsapp_outbox_sent", {
        p_outbox_id: outboxId,
        p_claim_token: claimToken,
        p_provider_message_id: providerMessageId,
      });

      const row = firstRow<CompleteOutboxRow>(data);
      if (error || !row) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "complete_whatsapp_outbox_sent",
          error,
        );
        console.error("Could not complete sent WhatsApp outbox row", diagnostics);
        throw new WhatsAppStoreError("Could not complete sent outbox row", diagnostics);
      }

      return {
        completed: row.completed,
        finalDeliveryStatus: row.final_delivery_status,
      };
    },

    async recordOutboxFailure(
      outboxId: string,
      claimToken: string,
      errorCode: string,
      retryable: boolean,
      baseBackoffSeconds = 30,
    ): Promise<OutboxFailureResult> {
      const { data, error } = await admin.rpc("record_whatsapp_outbox_failure", {
        p_outbox_id: outboxId,
        p_claim_token: claimToken,
        p_error_code: errorCode,
        p_retryable: retryable,
        p_base_backoff_seconds: baseBackoffSeconds,
      });

      const row = firstRow<OutboxFailureRow>(data);
      if (error || !row) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "record_whatsapp_outbox_failure",
          error,
        );
        console.error("Could not record WhatsApp outbox failure", diagnostics);
        throw new WhatsAppStoreError("Could not record outbox failure", diagnostics);
      }

      return {
        updated: row.updated,
        nextStatus: row.next_status,
        nextAttemptAt: row.next_attempt_at,
      };
    },

    async applyDeliveryStatus(
      providerMessageId: string,
      status: DeliveryStatus,
      statusTimestamp: string | null,
    ): Promise<string> {
      const { data, error } = await admin.rpc("apply_whatsapp_delivery_status", {
        p_provider_message_id: providerMessageId,
        p_delivery_status: status,
        p_status_timestamp: statusTimestamp,
      });

      if (error) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "apply_whatsapp_delivery_status",
          error,
        );
        console.error("Could not apply WhatsApp delivery status", diagnostics);
        throw new WhatsAppStoreError("Could not apply delivery status", diagnostics);
      }

      return typeof data === "string" ? data : "unknown";
    },
  };
}

export type GraphSenderConfig = {
  graphApiVersion: string | undefined;
  phoneNumberId: string | undefined;
  accessToken: string | undefined;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export function createWhatsAppGraphSender(
  config: GraphSenderConfig,
): WhatsAppGraphSender {
  const timeoutMs = config.timeoutMs ?? 8000;
  const fetchFn = config.fetchImpl ?? fetch;

  return {
    async sendText(toPhoneE164: string, body: string): Promise<SendTextResult> {
      const missing: string[] = [];
      if (!config.graphApiVersion) missing.push("WHATSAPP_GRAPH_API_VERSION");
      if (!config.phoneNumberId) missing.push("WHATSAPP_PHONE_NUMBER_ID");
      if (!config.accessToken) missing.push("WHATSAPP_ACCESS_TOKEN");

      if (missing.length > 0) {
        console.error("WhatsApp outbound send is not configured", { missing });
        return {
          ok: false,
          retryable: true,
          errorCode: "missing_outbound_config",
        };
      }

      if (!/^v\d+\.\d+$/.test(config.graphApiVersion!)) {
        console.error("WhatsApp Graph API version format is invalid", {
          variable: "WHATSAPP_GRAPH_API_VERSION",
        });
        return {
          ok: false,
          retryable: false,
          errorCode: "invalid_graph_api_version",
        };
      }

      let response: Response;
      try {
        response = await fetchFn(
          `https://graph.facebook.com/${config.graphApiVersion}/${config.phoneNumberId}/messages`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${config.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              recipient_type: "individual",
              to: toPhoneE164.replace(/^\+/, ""),
              type: "text",
              text: { preview_url: false, body },
            }),
            signal: AbortSignal.timeout(timeoutMs),
          },
        );
      } catch (error) {
        const isTimeout = error instanceof Error &&
          (error.name === "TimeoutError" || error.name === "AbortError");
        const errorCode = isTimeout ? "graph_timeout" : "graph_network_error";
        console.error("WhatsApp Graph API request failed", { errorCode });
        return {
          ok: false,
          retryable: true,
          errorCode,
        };
      }

      const result = await response.json().catch(() => ({})) as {
        messages?: Array<{ id?: unknown }>;
      };

      if (!response.ok) {
        const retryable = isRetryableGraphStatus(response.status);
        // Log only HTTP status to avoid exposing tokens or PII in provider responses.
        console.error("WhatsApp send failed", {
          status: response.status,
          retryable,
        });
        return {
          ok: false,
          retryable,
          errorCode: `graph_http_${response.status}`,
        };
      }

      const messageId = result?.messages?.[0]?.id;
      if (typeof messageId !== "string" || messageId.length === 0) {
        console.error("WhatsApp provider response missing message ID");
        return {
          ok: false,
          retryable: false,
          errorCode: "graph_missing_message_id",
        };
      }

      return { ok: true, providerMessageId: messageId };
    },
  };
}
