import type { SupabaseClient } from "@supabase/supabase-js";
import {
  extractSafeDbErrorDiagnostics,
  formatSafeDbErrorCode,
  isRetryableGraphStatus,
  type AttendanceStatus,
  type ConversationChanges,
  type DeliveryStatus,
  type Locale,
  type RegistrationSource,
  type SafeDbErrorDiagnostics,
  type TshirtSize,
  type WhatsAppRegistrantType,
} from "./helpers.ts";
import {
  isInteractivePayloadObject,
  validateInteractivePayload,
  type WhatsAppInteractivePayload,
} from "./interactive.ts";
import type {
  AlumniPhoneLookupResult,
  CreateWhatsAppRegistrationInput,
  CreateWhatsAppRegistrationOutcome,
  CreateWhatsAppRegistrationResult,
  RegistrationDataGateway,
  UnifiedLookupStatus,
  UnifiedRegistrationLookupResult,
  UpdateEventRegistrationInput,
  UpdateEventRegistrationOutcome,
  UpdateEventRegistrationResult,
  VerifiedWebRegistrationResult,
  VerifiedWebRegistrationStatus,
  WhatsAppEventStatus,
  WhatsAppRegistrationSummary,
} from "./registration_flow.ts";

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
  interactivePayload?: Record<string, unknown> | null;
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
  currentFlow: string | null;
  flowData: Record<string, unknown>;
  flowUpdatedAt: string | null;
  stateVersion: number;
  alumniVerifyFailedCount: number;
  alumniVerifyLockedUntil: string | null;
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
  messageType?: "text" | "interactive";
  interactivePayload?: WhatsAppInteractivePayload | null;
  conversationChanges: ConversationChanges;
  expectedStateVersion?: number;
  maxAttempts: number;
};

export type EnqueueOutboxResult = {
  enqueued: boolean;
  outboxId: string | null;
  alreadyExisted: boolean;
  stateConflict: boolean;
};

export type OutboxItem = {
  outboxId: string;
  conversationId: string;
  inboundMessageId: string;
  recipientPhoneE164: string;
  messageType: "text" | "interactive";
  textBody: string;
  interactivePayload: WhatsAppInteractivePayload | null;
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

export interface WhatsAppStore extends RegistrationDataGateway {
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

export type SendMessageResult = SendTextResult;

export interface WhatsAppGraphSender {
  sendText(toPhoneE164: string, body: string): Promise<SendTextResult>;
  sendInteractive(
    toPhoneE164: string,
    interactive: WhatsAppInteractivePayload,
  ): Promise<SendMessageResult>;
}

type ClaimInboundRow = {
  claimed: boolean;
  claim_outcome: string;
  conversation_id: string;
  preferred_language: Locale | null;
  current_step: string;
  conversation_status: "active" | "closed" | "handed_off";
  current_flow: string | null;
  flow_data: unknown;
  flow_updated_at: string | null;
  state_version: number;
  alumni_verify_failed_count: number;
  alumni_verify_locked_until: string | null;
  inbound_message_id: string | null;
  claim_token: string | null;
  processing_attempts: number;
};

type EnqueueOutboxRow = {
  enqueued: boolean;
  outbox_id: string | null;
  already_existed: boolean;
  state_conflict: boolean;
};

type OutboxBatchRow = {
  outbox_id: string;
  conversation_id: string;
  inbound_message_id: string;
  recipient_phone_e164: string;
  message_type?: string | null;
  text_body: string;
  interactive_payload?: unknown;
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

type EventStatusRow = {
  event_found: boolean;
  slug: string | null;
  title: string | null;
  event_date: string | null;
  location: string | null;
  is_active: boolean;
  registration_deadline: string | null;
  is_open: boolean;
};

type RegistrationByPhoneRow = {
  id: string;
  registration_code: string;
  registrant_type: WhatsAppRegistrantType;
  matched_alumni_id: string | null;
  full_name: string;
  department: string;
  pass_out_year: string;
  phone_e164: string;
  attendance_status: AttendanceStatus;
  family_member_count: number;
  total_participants: number;
  tshirt_size: TshirtSize;
  created_at: string;
};

type LookupAlumniRow = {
  match_count: number;
  matched_user_id: string | null;
  matched_alumni_id: string | null;
  full_name: string | null;
  department_candidate: string | null;
  pass_out_year: string | null;
  has_web_registration: boolean;
};

type CreateRegistrationRow = {
  outcome: CreateWhatsAppRegistrationOutcome;
  registration_id: string | null;
  registration_code: string | null;
  full_name: string | null;
  department: string | null;
  pass_out_year: string | null;
  attendance_status: AttendanceStatus | null;
  family_member_count: number | null;
  total_participants: number | null;
  tshirt_size: TshirtSize | null;
  created_at: string | null;
};

type UnifiedLookupRow = {
  lookup_status: UnifiedLookupStatus;
  registration_source: RegistrationSource | null;
  registration_id: string | null;
  registration_code: string | null;
  user_id: string | null;
  alumni_id: string | null;
  registrant_type: WhatsAppRegistrantType | null;
  full_name: string | null;
  department: string | null;
  pass_out_year: string | null;
  phone_e164: string | null;
  attendance_status: AttendanceStatus | null;
  family_member_count: number | null;
  total_participants: number | null;
  tshirt_size: TshirtSize | null;
  registration_status: string | null;
  row_version: number | null;
  created_at: string | null;
  updated_at: string | null;
  alumni_match_count: number;
  candidate_user_id: string | null;
  candidate_pass_out_year: string | null;
};

type VerifiedWebRegistrationRow = {
  found_status: VerifiedWebRegistrationStatus;
  registration_id: string | null;
  user_id: string | null;
  alumni_id: string | null;
  full_name: string | null;
  department: string | null;
  pass_out_year: string | null;
  attendance_status: AttendanceStatus | null;
  family_member_count: number | null;
  total_participants: number | null;
  tshirt_size: TshirtSize | null;
  row_version: number | null;
  created_at: string | null;
  updated_at: string | null;
};

type UpdateRegistrationRow = {
  outcome: UpdateEventRegistrationOutcome;
  registration_source: RegistrationSource;
  registration_id: string | null;
  registration_code: string | null;
  alumni_id: string | null;
  full_name: string | null;
  department: string | null;
  pass_out_year: string | null;
  attendance_status: AttendanceStatus | null;
  family_member_count: number | null;
  total_participants: number | null;
  tshirt_size: TshirtSize | null;
  row_version: number | null;
  created_at: string | null;
  updated_at: string | null;
};

function firstRow<T>(data: unknown): T | null {
  if (Array.isArray(data)) return (data[0] as T | undefined) ?? null;
  return (data as T | null) ?? null;
}

function toFlowDataObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function toInteractivePayload(value: unknown): WhatsAppInteractivePayload | null {
  return isInteractivePayloadObject(value) ? value : null;
}

export function createSupabaseWhatsAppStore(admin: SupabaseClient): WhatsAppStore {
  return {
    async claimInboundMessage(input: ClaimInboundInput): Promise<ClaimInboundResult> {
      const { data, error } = await admin.rpc("claim_whatsapp_inbound_message_v3", {
        p_phone_e164: input.phoneE164,
        p_provider_message_id: input.providerMessageId,
        p_message_type: input.messageType,
        p_text_body: input.textBody,
        p_lease_seconds: input.leaseSeconds,
        p_max_attempts: input.maxAttempts,
        p_interactive_payload: input.interactivePayload ?? null,
      });

      const row = firstRow<ClaimInboundRow>(data);
      if (error || !row) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "claim_whatsapp_inbound_message_v3",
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
        currentFlow: row.current_flow ?? null,
        flowData: toFlowDataObject(row.flow_data),
        flowUpdatedAt: row.flow_updated_at ?? null,
        stateVersion: typeof row.state_version === "number" ? row.state_version : 0,
        alumniVerifyFailedCount: typeof row.alumni_verify_failed_count === "number"
          ? row.alumni_verify_failed_count
          : 0,
        alumniVerifyLockedUntil: row.alumni_verify_locked_until ?? null,
        inboundMessageId: row.inbound_message_id,
        claimToken: row.claim_token,
        processingAttempts: row.processing_attempts,
      };
    },

    async enqueueOutboxAndCompleteInbound(input: EnqueueOutboxInput): Promise<EnqueueOutboxResult> {
      const changes = input.conversationChanges;
      const messageType = input.messageType === "interactive" ? "interactive" : "text";
      const interactivePayload = messageType === "interactive"
        ? (input.interactivePayload ?? null)
        : null;

      const { data, error } = await admin.rpc(
        "enqueue_whatsapp_outbox_and_complete_inbound_v3",
        {
          p_inbound_message_id: input.inboundMessageId,
          p_claim_token: input.claimToken,
          p_conversation_id: input.conversationId,
          p_recipient_phone_e164: input.recipientPhoneE164,
          p_reply_body: input.replyBody,
          p_preferred_language: changes.preferred_language ?? null,
          p_current_step: changes.current_step ?? null,
          p_conversation_status: changes.status ?? null,
          p_current_flow: changes.update_flow ? (changes.current_flow ?? null) : null,
          p_update_flow: Boolean(changes.update_flow),
          p_flow_data: changes.update_flow_data ? (changes.flow_data ?? {}) : null,
          p_update_flow_data: Boolean(changes.update_flow_data),
          p_max_attempts: input.maxAttempts,
          p_expected_state_version: input.expectedStateVersion ?? null,
          p_update_alumni_verify: Boolean(changes.update_alumni_verify),
          p_alumni_verify_failed_count: changes.update_alumni_verify
            ? (changes.alumni_verify_failed_count ?? 0)
            : null,
          p_alumni_verify_locked_until: changes.update_alumni_verify
            ? (changes.alumni_verify_locked_until ?? null)
            : null,
          p_message_type: messageType,
          p_interactive_payload: interactivePayload,
        },
      );

      const row = firstRow<EnqueueOutboxRow>(data);
      if (error || !row) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "enqueue_whatsapp_outbox_and_complete_inbound_v3",
          error,
        );
        console.error("Could not enqueue WhatsApp outbox reply", {
          ...diagnostics,
          hasPreferredLanguage: Boolean(changes.preferred_language),
          currentStep: changes.current_step ?? null,
          conversationStatus: changes.status ?? null,
          updateFlow: Boolean(changes.update_flow),
          updateFlowData: Boolean(changes.update_flow_data),
          updateAlumniVerify: Boolean(changes.update_alumni_verify),
          outboundMessageType: messageType,
        });
        throw new WhatsAppStoreError("Could not enqueue outbound reply", diagnostics);
      }

      return {
        enqueued: row.enqueued,
        outboxId: row.outbox_id,
        alreadyExisted: row.already_existed,
        stateConflict: Boolean(row.state_conflict),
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
      const { data, error } = await admin.rpc("claim_whatsapp_outbox_batch_v2", {
        p_limit: limit,
        p_lease_seconds: leaseSeconds,
        p_outbox_id: outboxId,
      });

      if (error) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "claim_whatsapp_outbox_batch_v2",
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
        messageType: row.message_type === "interactive" ? "interactive" : "text",
        textBody: row.text_body,
        interactivePayload: toInteractivePayload(row.interactive_payload),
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

    async getEventStatus(eventSlug: string): Promise<WhatsAppEventStatus> {
      const { data, error } = await admin.rpc("get_whatsapp_event_status", {
        p_event_slug: eventSlug,
      });

      const row = firstRow<EventStatusRow>(data);
      if (error || !row) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "get_whatsapp_event_status",
          error,
        );
        console.error("Could not fetch WhatsApp event status", diagnostics);
        throw new WhatsAppStoreError("Could not fetch event status", diagnostics);
      }

      return {
        eventFound: row.event_found,
        slug: row.slug,
        title: row.title,
        eventDate: row.event_date,
        location: row.location,
        isActive: row.is_active,
        registrationDeadline: row.registration_deadline,
        isOpen: row.is_open,
      };
    },

    async getRegistrationByPhone(
      eventSlug: string,
      phoneE164: string,
    ): Promise<WhatsAppRegistrationSummary | null> {
      const { data, error } = await admin.rpc("get_whatsapp_registration_by_phone", {
        p_event_slug: eventSlug,
        p_phone_e164: phoneE164,
      });

      if (error) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "get_whatsapp_registration_by_phone",
          error,
        );
        console.error("Could not check existing WhatsApp registration", diagnostics);
        throw new WhatsAppStoreError("Could not check existing registration", diagnostics);
      }

      const row = firstRow<RegistrationByPhoneRow>(data);
      if (!row) return null;

      return {
        id: row.id,
        registrationCode: row.registration_code,
        registrantType: row.registrant_type,
        matchedAlumniId: row.matched_alumni_id,
        fullName: row.full_name,
        department: row.department,
        passOutYear: row.pass_out_year,
        phoneE164: row.phone_e164,
        attendanceStatus: row.attendance_status,
        familyMemberCount: row.family_member_count,
        totalParticipants: row.total_participants,
        tshirtSize: row.tshirt_size,
        createdAt: row.created_at,
      };
    },

    async lookupAlumniByPhone(
      eventSlug: string,
      phoneE164: string,
    ): Promise<AlumniPhoneLookupResult> {
      const { data, error } = await admin.rpc("lookup_alumni_by_whatsapp_phone", {
        p_event_slug: eventSlug,
        p_phone_e164: phoneE164,
      });

      const row = firstRow<LookupAlumniRow>(data);
      if (error || !row) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "lookup_alumni_by_whatsapp_phone",
          error,
        );
        console.error("Could not look up alumni profile by WhatsApp phone", diagnostics);
        throw new WhatsAppStoreError("Could not look up alumni profile", diagnostics);
      }

      return {
        matchCount: row.match_count,
        matchedUserId: row.matched_user_id,
        matchedAlumniId: row.matched_alumni_id,
        fullName: row.full_name,
        departmentCandidate: row.department_candidate,
        passOutYear: row.pass_out_year,
        hasWebRegistration: Boolean(row.has_web_registration),
      };
    },

    async createWhatsAppEventRegistration(
      input: CreateWhatsAppRegistrationInput,
    ): Promise<CreateWhatsAppRegistrationResult> {
      const { data, error } = await admin.rpc("create_whatsapp_event_registration", {
        p_event_slug: input.eventSlug,
        p_conversation_id: input.conversationId,
        p_phone_e164: input.phoneE164,
        p_registrant_type: input.registrantType,
        p_matched_user_id: input.matchedUserId,
        p_matched_alumni_id: input.matchedAlumniId,
        p_match_status: input.matchStatus,
        p_full_name: input.fullName,
        p_department: input.department,
        p_pass_out_year: input.passOutYear,
        p_attendance_status: input.attendanceStatus,
        p_family_member_count: input.familyMemberCount,
        p_tshirt_size: input.tshirtSize,
        p_preferred_language: input.preferredLanguage,
        p_source_inbound_message_id: input.sourceInboundMessageId,
      });

      const row = firstRow<CreateRegistrationRow>(data);
      if (error || !row) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "create_whatsapp_event_registration",
          error,
        );
        console.error("Could not create WhatsApp event registration", diagnostics);
        throw new WhatsAppStoreError("Could not create event registration", diagnostics);
      }

      return {
        outcome: row.outcome,
        registrationId: row.registration_id,
        registrationCode: row.registration_code,
        fullName: row.full_name,
        department: row.department,
        passOutYear: row.pass_out_year,
        attendanceStatus: row.attendance_status,
        familyMemberCount: row.family_member_count,
        totalParticipants: row.total_participants,
        tshirtSize: row.tshirt_size,
        createdAt: row.created_at,
      };
    },

    async lookupRegistrationStatus(
      eventSlug: string,
      phoneE164: string,
    ): Promise<UnifiedRegistrationLookupResult> {
      const { data, error } = await admin.rpc(
        "lookup_whatsapp_registration_status",
        {
          p_event_slug: eventSlug,
          p_phone_e164: phoneE164,
        },
      );

      const row = firstRow<UnifiedLookupRow>(data);
      if (error || !row) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "lookup_whatsapp_registration_status",
          error,
        );
        console.error("Could not look up unified registration status", diagnostics);
        throw new WhatsAppStoreError(
          "Could not look up registration status",
          diagnostics,
        );
      }

      const registration =
        row.lookup_status === "found_whatsapp" &&
        row.registration_id &&
        row.attendance_status &&
        row.full_name &&
        row.department &&
        row.pass_out_year &&
        row.phone_e164 &&
        row.created_at &&
        row.updated_at
          ? {
            source: "whatsapp" as const,
            registrationId: row.registration_id,
            registrationCode: row.registration_code,
            userId: row.user_id,
            alumniId: row.alumni_id,
            registrantType: row.registrant_type,
            fullName: row.full_name,
            department: row.department,
            passOutYear: row.pass_out_year,
            phoneE164: row.phone_e164,
            attendanceStatus: row.attendance_status,
            familyMemberCount: row.family_member_count ?? 0,
            totalParticipants: row.total_participants ?? 1,
            tshirtSize: row.tshirt_size,
            registrationStatus: row.registration_status,
            rowVersion: row.row_version ?? 1,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          }
          : null;

      return {
        lookupStatus: row.lookup_status,
        registration,
        alumniMatchCount: row.alumni_match_count ?? 0,
        candidateUserId: row.candidate_user_id,
        candidatePassOutYear: row.candidate_pass_out_year,
      };
    },

    async getVerifiedWebRegistration(
      eventSlug: string,
      phoneE164: string,
      userId: string,
    ): Promise<VerifiedWebRegistrationResult> {
      const { data, error } = await admin.rpc(
        "get_verified_web_registration_for_whatsapp",
        {
          p_event_slug: eventSlug,
          p_phone_e164: phoneE164,
          p_user_id: userId,
        },
      );

      const row = firstRow<VerifiedWebRegistrationRow>(data);
      if (error || !row) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "get_verified_web_registration_for_whatsapp",
          error,
        );
        console.error(
          "Could not load verified website registration",
          diagnostics,
        );
        throw new WhatsAppStoreError(
          "Could not load verified website registration",
          diagnostics,
        );
      }

      const registration =
        row.found_status === "found_web" &&
        row.registration_id &&
        row.user_id &&
        row.attendance_status &&
        row.full_name &&
        row.department &&
        row.created_at &&
        row.updated_at
          ? {
            source: "website" as const,
            registrationId: row.registration_id,
            registrationCode: null,
            userId: row.user_id,
            alumniId: row.alumni_id,
            registrantType: "matched_alumni" as const,
            fullName: row.full_name,
            department: row.department,
            passOutYear: row.pass_out_year ?? "",
            phoneE164,
            attendanceStatus: row.attendance_status,
            familyMemberCount: row.family_member_count ?? 0,
            totalParticipants: row.total_participants ?? 1,
            tshirtSize: row.tshirt_size,
            registrationStatus: "confirmed",
            rowVersion: row.row_version ?? 1,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          }
          : null;

      return {
        foundStatus: row.found_status,
        registration,
      };
    },

    async updateEventRegistration(
      input: UpdateEventRegistrationInput,
    ): Promise<UpdateEventRegistrationResult> {
      const { data, error } = await admin.rpc(
        "update_event_registration_from_whatsapp",
        {
          p_event_slug: input.eventSlug,
          p_conversation_id: input.conversationId,
          p_phone_e164: input.phoneE164,
          p_registration_source: input.registrationSource,
          p_registration_id: input.registrationId,
          p_verified_user_id: input.verifiedUserId,
          p_expected_row_version: input.expectedRowVersion,
          p_attendance_status: input.attendanceStatus,
          p_family_member_count: input.familyMemberCount,
          p_tshirt_size: input.tshirtSize,
        },
      );

      const row = firstRow<UpdateRegistrationRow>(data);
      if (error || !row) {
        const diagnostics = extractSafeDbErrorDiagnostics(
          "update_event_registration_from_whatsapp",
          error,
        );
        console.error("Could not update event registration", diagnostics);
        throw new WhatsAppStoreError(
          "Could not update event registration",
          diagnostics,
        );
      }

      return {
        outcome: row.outcome,
        registrationSource: row.registration_source,
        registrationId: row.registration_id,
        registrationCode: row.registration_code,
        alumniId: row.alumni_id,
        fullName: row.full_name,
        department: row.department,
        passOutYear: row.pass_out_year,
        attendanceStatus: row.attendance_status,
        familyMemberCount: row.family_member_count,
        totalParticipants: row.total_participants,
        tshirtSize: row.tshirt_size,
        rowVersion: row.row_version,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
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

const WINDOW_CLOSED_ERROR_CODE = 131047;

export function createWhatsAppGraphSender(
  config: GraphSenderConfig,
): WhatsAppGraphSender {
  const timeoutMs = config.timeoutMs ?? 8000;
  const fetchFn = config.fetchImpl ?? fetch;

  async function postGraphMessage(
    payload: Record<string, unknown>,
  ): Promise<SendMessageResult> {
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
          body: JSON.stringify(payload),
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
      error?: { code?: unknown };
    };

    if (!response.ok) {
      const metaErrorCode = typeof result?.error?.code === "number" &&
          Number.isFinite(result.error.code)
        ? result.error.code
        : null;

      if (metaErrorCode === WINDOW_CLOSED_ERROR_CODE) {
        // Log only HTTP status and numeric Meta error code — never PII or message body.
        console.error("WhatsApp send rejected: customer service window closed", {
          status: response.status,
          metaErrorCode,
          retryable: false,
        });
        return {
          ok: false,
          retryable: false,
          errorCode: "graph_window_closed_131047",
        };
      }

      const retryable = isRetryableGraphStatus(response.status);
      // Log only HTTP status and numeric error code to avoid exposing tokens or PII.
      console.error("WhatsApp send failed", {
        status: response.status,
        ...(metaErrorCode !== null ? { metaErrorCode } : {}),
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
  }

  return {
    async sendText(toPhoneE164: string, body: string): Promise<SendTextResult> {
      return await postGraphMessage({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: toPhoneE164.replace(/^\+/, ""),
        type: "text",
        text: { preview_url: false, body },
      });
    },

    async sendInteractive(
      toPhoneE164: string,
      interactive: WhatsAppInteractivePayload,
    ): Promise<SendMessageResult> {
      const validation = validateInteractivePayload(interactive);
      if (!validation.valid) {
        console.error("WhatsApp interactive payload failed local validation", {
          reason: validation.reason,
        });
        return {
          ok: false,
          retryable: false,
          errorCode: "invalid_interactive_payload",
        };
      }

      return await postGraphMessage({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: toPhoneE164.replace(/^\+/, ""),
        type: "interactive",
        interactive,
      });
    },
  };
}
