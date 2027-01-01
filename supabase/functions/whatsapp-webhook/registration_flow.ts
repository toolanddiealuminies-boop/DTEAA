import {
  ALUMNI_MEET_2027_FLOW,
  ALUMNI_MEET_2027_MANAGE_FLOW,
  ALUMNI_MEET_2027_SLUG,
  DEFAULT_FLOW_TTL_MS,
  DEFAULT_WHATSAPP_DEPARTMENT,
  MAX_FAMILY_MEMBERS,
  MAX_PASS_OUT_YEAR,
  MAX_VERIFY_ATTEMPTS,
  MIN_PASS_OUT_YEAR,
  TSHIRT_SIZES,
  VERIFY_LOCKOUT_MS,
  normalizeCommand,
  parseFamilyMemberCount,
  parseLanguageChoice,
  parsePassOutYear,
  parseTshirtSize,
  sanitizeTextInput,
  unsupportedMessageReply,
  type AttendanceStatus,
  type ConversationChanges,
  type Locale,
  type RegistrationSource,
  type TshirtSize,
  type WhatsAppMatchStatus,
  type WhatsAppRegistrantType,
} from "./helpers.ts";
import {
  INTERACTIVE_IDS,
  TSHIRT_ID_TO_SIZE,
  buildAttendanceMessage,
  buildConfirmProfileMessage,
  buildEditConfirmMessage,
  buildEditFieldListMessage,
  buildExistingRegistrationNavMessage,
  buildLanguagePromptMessage,
  buildMainMenuMessage,
  buildMainMenuNavMessage,
  buildManageRegistrationMenuMessage,
  buildManageVerifyAlumniMessage,
  buildNotRegisteredStatusMessage,
  buildRegistrationDetailsMessage,
  buildSummaryMessage,
  buildTextInputFlowMessage,
  buildTextReply,
  buildTshirtListMessage,
  buildVerifyAlumniMessage,
  getCancelEditLabel,
  type InboundInteractiveReply,
  type InboundTemplateButtonReply,
  type OutboundReply,
} from "./interactive.ts";

export type WhatsAppEventStatus = {
  eventFound: boolean;
  slug: string | null;
  title: string | null;
  eventDate: string | null;
  location: string | null;
  isActive: boolean;
  registrationDeadline: string | null;
  isOpen: boolean;
};

export type WhatsAppRegistrationSummary = {
  id: string;
  registrationCode: string;
  registrantType: WhatsAppRegistrantType;
  matchedAlumniId: string | null;
  fullName: string;
  department: string;
  passOutYear: string;
  phoneE164: string;
  attendanceStatus: AttendanceStatus;
  familyMemberCount: number;
  totalParticipants: number;
  tshirtSize: TshirtSize;
  createdAt: string;
};

export type AlumniPhoneLookupResult = {
  matchCount: number;
  matchedUserId: string | null;
  matchedAlumniId: string | null;
  fullName: string | null;
  departmentCandidate: string | null;
  passOutYear: string | null;
  hasWebRegistration: boolean;
};

export type CreateWhatsAppRegistrationInput = {
  eventSlug: string;
  conversationId: string;
  phoneE164: string;
  registrantType: WhatsAppRegistrantType;
  matchedUserId: string | null;
  matchedAlumniId: string | null;
  matchStatus: WhatsAppMatchStatus;
  fullName: string;
  department: string;
  passOutYear: string;
  attendanceStatus: AttendanceStatus;
  familyMemberCount: number;
  tshirtSize: TshirtSize;
  preferredLanguage: Locale;
  sourceInboundMessageId: string | null;
};

export type CreateWhatsAppRegistrationOutcome =
  | "created"
  | "already_registered_whatsapp"
  | "already_registered_matched_alumni"
  | "already_registered_web"
  | "event_closed";

export type CreateWhatsAppRegistrationResult = {
  outcome: CreateWhatsAppRegistrationOutcome;
  registrationId: string | null;
  registrationCode: string | null;
  fullName: string | null;
  department: string | null;
  passOutYear: string | null;
  attendanceStatus: AttendanceStatus | null;
  familyMemberCount: number | null;
  totalParticipants: number | null;
  tshirtSize: TshirtSize | null;
  createdAt: string | null;
};

export type UnifiedLookupStatus =
  | "found_whatsapp"
  | "web_verification_required"
  | "verification_unavailable"
  | "ambiguous_phone_match"
  | "cancelled_whatsapp"
  | "not_found";

export type UnifiedRegistrationRecord = {
  source: RegistrationSource;
  registrationId: string;
  registrationCode: string | null;
  userId: string | null;
  alumniId: string | null;
  registrantType: WhatsAppRegistrantType | null;
  fullName: string;
  department: string;
  passOutYear: string;
  phoneE164: string;
  attendanceStatus: AttendanceStatus;
  familyMemberCount: number;
  totalParticipants: number;
  tshirtSize: TshirtSize | null;
  registrationStatus: string | null;
  rowVersion: number;
  createdAt: string;
  updatedAt: string;
};

export type UnifiedRegistrationLookupResult = {
  lookupStatus: UnifiedLookupStatus;
  registration: UnifiedRegistrationRecord | null;
  alumniMatchCount: number;
  candidateUserId: string | null;
  candidatePassOutYear: string | null;
};

export type VerifiedWebRegistrationStatus =
  | "found_web"
  | "web_not_attending"
  | "not_found"
  | "unauthorized";

export type VerifiedWebRegistrationResult = {
  foundStatus: VerifiedWebRegistrationStatus;
  registration: UnifiedRegistrationRecord | null;
};

export type UpdateEventRegistrationInput = {
  eventSlug: string;
  conversationId: string;
  phoneE164: string;
  registrationSource: RegistrationSource;
  registrationId: string;
  verifiedUserId: string | null;
  expectedRowVersion: number;
  attendanceStatus: AttendanceStatus;
  familyMemberCount: number;
  tshirtSize: TshirtSize;
};

export type UpdateEventRegistrationOutcome =
  | "updated"
  | "concurrency_conflict"
  | "event_closed"
  | "registration_cancelled"
  | "unauthorized"
  | "not_found";

export type UpdateEventRegistrationResult = {
  outcome: UpdateEventRegistrationOutcome;
  registrationSource: RegistrationSource;
  registrationId: string | null;
  registrationCode: string | null;
  alumniId: string | null;
  fullName: string | null;
  department: string | null;
  passOutYear: string | null;
  attendanceStatus: AttendanceStatus | null;
  familyMemberCount: number | null;
  totalParticipants: number | null;
  tshirtSize: TshirtSize | null;
  rowVersion: number | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export interface RegistrationDataGateway {
  getEventStatus(eventSlug: string): Promise<WhatsAppEventStatus>;
  getRegistrationByPhone(
    eventSlug: string,
    phoneE164: string,
  ): Promise<WhatsAppRegistrationSummary | null>;
  lookupAlumniByPhone(
    eventSlug: string,
    phoneE164: string,
  ): Promise<AlumniPhoneLookupResult>;
  createWhatsAppEventRegistration(
    input: CreateWhatsAppRegistrationInput,
  ): Promise<CreateWhatsAppRegistrationResult>;
  lookupRegistrationStatus(
    eventSlug: string,
    phoneE164: string,
  ): Promise<UnifiedRegistrationLookupResult>;
  getVerifiedWebRegistration(
    eventSlug: string,
    phoneE164: string,
    userId: string,
  ): Promise<VerifiedWebRegistrationResult>;
  updateEventRegistration(
    input: UpdateEventRegistrationInput,
  ): Promise<UpdateEventRegistrationResult>;
}

export type FlowClaimContext = {
  conversationId: string;
  inboundMessageId: string | null;
  preferredLanguage: Locale | null;
  currentStep: string;
  currentFlow: string | null;
  flowData: Record<string, unknown>;
  flowUpdatedAt: string | null;
  stateVersion?: number;
  alumniVerifyFailedCount?: number;
  alumniVerifyLockedUntil?: string | null;
};

export type ProcessMessageInput = {
  claim: FlowClaimContext;
  phoneE164: string;
  messageType: string | undefined;
  textBody: string | undefined;
  interactiveReply?: InboundInteractiveReply | null;
  templateButtonReply?: InboundTemplateButtonReply | null;
  store: RegistrationDataGateway;
  nowMs?: number;
  flowTtlMs?: number;
};

export type ProcessMessageOutput = {
  reply: string;
  outbound: OutboundReply;
  conversationChanges: ConversationChanges;
};

type FlowDraft = {
  eventTitle?: string;
  eventDate?: string;
  eventLocation?: string;
  registrantType?: WhatsAppRegistrantType;
  matchStatus?: WhatsAppMatchStatus;
  matchedUserId?: string;
  matchedAlumniId?: string;
  candidateUserId?: string;
  candidateAlumniId?: string;
  candidateName?: string;
  candidateDepartment?: string;
  candidatePassOutYear?: string;
  candidateHasWebRegistration?: boolean;
  verifyAttempts?: number;
  fullName?: string;
  department?: string;
  passOutYear?: string;
  attendanceStatus?: AttendanceStatus;
  familyMemberCount?: number;
  tshirtSize?: TshirtSize;
};

const GLOBAL_MENU_COMMANDS = new Set([
  "menu",
  "start",
  "0",
  "hi",
  "hello",
  "vanakkam",
  "வணக்கம்",
]);

const GLOBAL_REGISTER_COMMANDS = new Set(["register", "பதிவு"]);
const TEMPLATE_REGISTER_PAYLOADS = new Set([
  "register",
  "register now",
  "event_register",
  "பதிவு",
  "பதிவு செய்க",
]);
const PENDING_ACTION_START_AM27 = "start_am27_registration";

const CANCEL_COMMANDS = new Set(["cancel", "ரத்து"]);
const SKIP_COMMANDS = new Set(["skip", "தவிர்"]);
const CONFIRM_COMMANDS = new Set(["1", "yes", "confirm", "y", "ஆம்", "உறுதி"]);
const DECLINE_COMMANDS = new Set(["2", "no", "not me", "n", "இல்லை"]);
const RESTART_COMMANDS = new Set(["2", "restart", "edit", "மாற்று", "மீண்டும்"]);
const CANCEL_MENU_COMMANDS = new Set(["3", "cancel", "ரத்து"]);

const DEFAULT_EVENT_TITLE = "Grand Trio Festival & ALUMNI MEET 2027";
const DEFAULT_EVENT_DATE_EN = "17 January 2027 (Sunday)";
const DEFAULT_EVENT_DATE_TA = "17 ஜனவரி 2027 (ஞாயிறு)";
const DEFAULT_EVENT_LOCATION = "Institute of Tool Engineering, Dindigul";

function toOutput(
  outbound: OutboundReply,
  conversationChanges: ConversationChanges,
): ProcessMessageOutput {
  return {
    reply: outbound.body,
    outbound,
    conversationChanges,
  };
}

function staleSelectionNotice(locale: Locale): string {
  return locale === "ta"
    ? "அந்த தேர்வு தற்போது செல்லாது அல்லது காலாவதியானது. தயவுசெய்து கீழே உள்ள விருப்பங்களைப் பயன்படுத்தவும்."
    : "That button selection is invalid or no longer active. Please use the options below.";
}

function bilingualStaleSelectionNotice(): string {
  return [
    "That button selection is invalid or no longer active. Please choose a language below.",
    "அந்த தேர்வு செல்லாது அல்லது காலாவதியானது. தயவுசெய்து கீழே உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்.",
  ].join("\n");
}

function readString(obj: Record<string, unknown>, key: string): string | undefined {
  const val = obj[key];
  return typeof val === "string" && val.length > 0 ? val : undefined;
}

function readBoolean(obj: Record<string, unknown>, key: string): boolean | undefined {
  const val = obj[key];
  return typeof val === "boolean" ? val : undefined;
}

function readNumber(obj: Record<string, unknown>, key: string): number | undefined {
  const val = obj[key];
  return typeof val === "number" && Number.isFinite(val) ? val : undefined;
}

function readDraft(raw: Record<string, unknown> | null | undefined): FlowDraft {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const draft: FlowDraft = {};

  const eventTitle = readString(src, "eventTitle");
  if (eventTitle) draft.eventTitle = eventTitle;
  const eventDate = readString(src, "eventDate");
  if (eventDate) draft.eventDate = eventDate;
  const eventLocation = readString(src, "eventLocation");
  if (eventLocation) draft.eventLocation = eventLocation;

  const regType = readString(src, "registrantType");
  if (regType === "matched_alumni" || regType === "non_alumni") {
    draft.registrantType = regType;
  }

  const matchStatus = readString(src, "matchStatus");
  if (
    matchStatus === "none" ||
    matchStatus === "phone_and_year_matched" ||
    matchStatus === "ambiguous_phone_match" ||
    matchStatus === "match_declined" ||
    matchStatus === "verification_failed"
  ) {
    draft.matchStatus = matchStatus;
  }

  const matchedUserId = readString(src, "matchedUserId");
  if (matchedUserId) draft.matchedUserId = matchedUserId;
  const matchedAlumniId = readString(src, "matchedAlumniId");
  if (matchedAlumniId) draft.matchedAlumniId = matchedAlumniId;

  const candidateUserId = readString(src, "candidateUserId");
  if (candidateUserId) draft.candidateUserId = candidateUserId;
  const candidateAlumniId = readString(src, "candidateAlumniId");
  if (candidateAlumniId) draft.candidateAlumniId = candidateAlumniId;
  const candidateName = readString(src, "candidateName");
  if (candidateName) draft.candidateName = candidateName;
  const candidateDepartment = readString(src, "candidateDepartment");
  if (candidateDepartment) draft.candidateDepartment = candidateDepartment;
  const candidatePassOutYear = readString(src, "candidatePassOutYear");
  if (candidatePassOutYear) draft.candidatePassOutYear = candidatePassOutYear;
  const candidateHasWeb = readBoolean(src, "candidateHasWebRegistration");
  if (candidateHasWeb !== undefined) draft.candidateHasWebRegistration = candidateHasWeb;
  const verifyAttempts = readNumber(src, "verifyAttempts");
  if (verifyAttempts !== undefined) draft.verifyAttempts = Math.max(0, Math.floor(verifyAttempts));

  const fullName = readString(src, "fullName");
  if (fullName) draft.fullName = fullName;
  const department = readString(src, "department");
  if (department) draft.department = department;
  const passOutYear = readString(src, "passOutYear");
  if (passOutYear) draft.passOutYear = passOutYear;

  const att = readString(src, "attendanceStatus");
  if (att === "attending_without_family" || att === "attending_with_family") {
    draft.attendanceStatus = att;
  }
  const familyCount = readNumber(src, "familyMemberCount");
  if (familyCount !== undefined) draft.familyMemberCount = Math.floor(familyCount);

  const tshirt = readString(src, "tshirtSize");
  if (tshirt && (TSHIRT_SIZES as readonly string[]).includes(tshirt)) {
    draft.tshirtSize = tshirt as TshirtSize;
  }

  return draft;
}

function stripCandidateFields(draft: FlowDraft): FlowDraft {
  const next: FlowDraft = { ...draft };
  delete next.candidateUserId;
  delete next.candidateAlumniId;
  delete next.candidateName;
  delete next.candidateDepartment;
  delete next.candidatePassOutYear;
  delete next.candidateHasWebRegistration;
  delete next.verifyAttempts;
  return next;
}

type ManageFlowDraft = {
  eventTitle?: string;
  eventDate?: string;
  eventLocation?: string;
  eventIsOpen?: boolean;
  // Challenge-then-confirm candidate fields (wiped immediately after verification/failure).
  candidateUserId?: string;
  candidatePassOutYear?: string;
  verifyAttempts?: number;
  // Loaded registration context (never allows editing immutable identity fields).
  registrationSource?: RegistrationSource;
  registrationId?: string;
  registrationCode?: string;
  verifiedUserId?: string;
  alumniId?: string;
  fullName?: string;
  department?: string;
  passOutYear?: string;
  currentAttendanceStatus?: AttendanceStatus;
  currentFamilyMemberCount?: number;
  currentTotalParticipants?: number;
  currentTshirtSize?: TshirtSize;
  rowVersion?: number;
  createdAt?: string;
  updatedAt?: string;
  // Proposed edits (only written after explicit CONFIRM_EDIT).
  proposedAttendanceStatus?: AttendanceStatus;
  proposedFamilyMemberCount?: number;
  proposedTshirtSize?: TshirtSize;
};

function readManageDraft(
  raw: Record<string, unknown> | null | undefined,
): ManageFlowDraft {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const draft: ManageFlowDraft = {};

  const eventTitle = readString(src, "eventTitle");
  if (eventTitle) draft.eventTitle = eventTitle;
  const eventDate = readString(src, "eventDate");
  if (eventDate) draft.eventDate = eventDate;
  const eventLocation = readString(src, "eventLocation");
  if (eventLocation) draft.eventLocation = eventLocation;
  const eventIsOpen = readBoolean(src, "eventIsOpen");
  if (eventIsOpen !== undefined) draft.eventIsOpen = eventIsOpen;

  const candidateUserId = readString(src, "candidateUserId");
  if (candidateUserId) draft.candidateUserId = candidateUserId;
  const candidatePassOutYear = readString(src, "candidatePassOutYear");
  if (candidatePassOutYear) draft.candidatePassOutYear = candidatePassOutYear;
  const verifyAttempts = readNumber(src, "verifyAttempts");
  if (verifyAttempts !== undefined) {
    draft.verifyAttempts = Math.max(0, Math.floor(verifyAttempts));
  }

  const source = readString(src, "registrationSource");
  if (source === "whatsapp" || source === "website") {
    draft.registrationSource = source;
  }
  const registrationId = readString(src, "registrationId");
  if (registrationId) draft.registrationId = registrationId;
  const registrationCode = readString(src, "registrationCode");
  if (registrationCode) draft.registrationCode = registrationCode;
  const verifiedUserId = readString(src, "verifiedUserId");
  if (verifiedUserId) draft.verifiedUserId = verifiedUserId;
  const alumniId = readString(src, "alumniId");
  if (alumniId) draft.alumniId = alumniId;
  const fullName = readString(src, "fullName");
  if (fullName) draft.fullName = fullName;
  const department = readString(src, "department");
  if (department) draft.department = department;
  const passOutYear = readString(src, "passOutYear");
  if (passOutYear) draft.passOutYear = passOutYear;

  const curAtt = readString(src, "currentAttendanceStatus");
  if (
    curAtt === "attending_without_family" || curAtt === "attending_with_family"
  ) {
    draft.currentAttendanceStatus = curAtt;
  }
  const curFam = readNumber(src, "currentFamilyMemberCount");
  if (curFam !== undefined) {
    draft.currentFamilyMemberCount = Math.max(0, Math.floor(curFam));
  }
  const curTotal = readNumber(src, "currentTotalParticipants");
  if (curTotal !== undefined) {
    draft.currentTotalParticipants = Math.max(0, Math.floor(curTotal));
  }
  const curTshirt = readString(src, "currentTshirtSize");
  if (curTshirt && (TSHIRT_SIZES as readonly string[]).includes(curTshirt)) {
    draft.currentTshirtSize = curTshirt as TshirtSize;
  }

  const rowVersion = readNumber(src, "rowVersion");
  if (rowVersion !== undefined) {
    draft.rowVersion = Math.max(1, Math.floor(rowVersion));
  }
  const createdAt = readString(src, "createdAt");
  if (createdAt) draft.createdAt = createdAt;
  const updatedAt = readString(src, "updatedAt");
  if (updatedAt) draft.updatedAt = updatedAt;

  const propAtt = readString(src, "proposedAttendanceStatus");
  if (
    propAtt === "attending_without_family" ||
    propAtt === "attending_with_family"
  ) {
    draft.proposedAttendanceStatus = propAtt;
  }
  const propFam = readNumber(src, "proposedFamilyMemberCount");
  if (propFam !== undefined) {
    draft.proposedFamilyMemberCount = Math.max(0, Math.floor(propFam));
  }
  const propTshirt = readString(src, "proposedTshirtSize");
  if (propTshirt && (TSHIRT_SIZES as readonly string[]).includes(propTshirt)) {
    draft.proposedTshirtSize = propTshirt as TshirtSize;
  }

  return draft;
}

function setManageFlowChanges(
  step: string,
  draft: ManageFlowDraft,
): ConversationChanges {
  return {
    current_step: step,
    status: "active",
    current_flow: ALUMNI_MEET_2027_MANAGE_FLOW,
    update_flow: true,
    flow_data: draft as Record<string, unknown>,
    update_flow_data: true,
  };
}

function stripManageProposed(draft: ManageFlowDraft): ManageFlowDraft {
  const next: ManageFlowDraft = { ...draft };
  delete next.proposedAttendanceStatus;
  delete next.proposedFamilyMemberCount;
  delete next.proposedTshirtSize;
  return next;
}

function manageDraftFromRecord(
  record: UnifiedRegistrationRecord,
  eventMeta: Pick<ManageFlowDraft, "eventTitle" | "eventDate" | "eventLocation" | "eventIsOpen">,
): ManageFlowDraft {
  return {
    ...eventMeta,
    registrationSource: record.source,
    registrationId: record.registrationId,
    ...(record.registrationCode
      ? { registrationCode: record.registrationCode }
      : {}),
    ...(record.userId ? { verifiedUserId: record.userId } : {}),
    ...(record.alumniId ? { alumniId: record.alumniId } : {}),
    fullName: record.fullName,
    department: record.department,
    passOutYear: record.passOutYear,
    currentAttendanceStatus: record.attendanceStatus,
    currentFamilyMemberCount: record.familyMemberCount,
    currentTotalParticipants: record.totalParticipants,
    ...(record.tshirtSize ? { currentTshirtSize: record.tshirtSize } : {}),
    rowVersion: record.rowVersion,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function sourceLabel(locale: Locale, source: RegistrationSource): string {
  if (locale === "ta") {
    return source === "website" ? "இணையதளம் (Website)" : "WhatsApp";
  }
  return source === "website" ? "Website" : "WhatsApp";
}

function attendanceLabel(locale: Locale, status: AttendanceStatus): string {
  if (locale === "ta") {
    return status === "attending_with_family" ? "குடும்பத்துடன்" : "தனியாக";
  }
  return status === "attending_with_family" ? "With family" : "Individual";
}

function tshirtLabel(locale: Locale, size: TshirtSize | null | undefined): string {
  if (size) return size;
  return locale === "ta" ? "தேர்ந்தெடுக்கப்படவில்லை" : "Not chosen yet";
}

function editCancelOptions(locale: Locale) {
  return {
    cancelId: INTERACTIVE_IDS.CANCEL_EDIT,
    cancelLabel: getCancelEditLabel(locale),
  };
}

function formatRegistrationDetailsBody(
  locale: Locale,
  draft: ManageFlowDraft,
  phoneE164: string,
  notice?: string,
): string {
  const eventTitle = draft.eventTitle || DEFAULT_EVENT_TITLE;
  const source = draft.registrationSource || "whatsapp";
  const isFamily = draft.currentAttendanceStatus === "attending_with_family";
  const familyCount = isFamily ? (draft.currentFamilyMemberCount ?? 0) : 0;
  const total = draft.currentTotalParticipants ?? (1 + familyCount);

  const lines: string[] = [];
  if (notice) {
    lines.push(notice, "");
  }

  if (locale === "ta") {
    lines.push(
      `நிகழ்வு: ${eventTitle}`,
      `பதிவு ஆதாரம்: ${sourceLabel(locale, source)}`,
    );
    if (draft.registrationCode) {
      lines.push(`பதிவு எண்: ${draft.registrationCode}`);
    }
    if (draft.alumniId) {
      lines.push(`முன்னாள் மாணவர் எண்: ${draft.alumniId}`);
    }
    lines.push(
      `பெயர்: ${draft.fullName || "-"}`,
      `துறை: ${draft.department || DEFAULT_WHATSAPP_DEPARTMENT}`,
      `தேர்ச்சி ஆண்டு: ${draft.passOutYear || "-"}`,
      `WhatsApp எண்: ${phoneE164}`,
      `பங்கேற்பு: ${attendanceLabel(locale, draft.currentAttendanceStatus || "attending_without_family")}`,
    );
    if (isFamily) {
      lines.push(`உடன் வரும் குடும்ப உறுப்பினர்கள்: ${familyCount}`);
    }
    lines.push(
      `மொத்த பங்கேற்பாளர்கள்: ${total}`,
      `டி-ஷர்ட் அளவு: ${tshirtLabel(locale, draft.currentTshirtSize)}`,
    );
    if (!draft.eventIsOpen) {
      lines.push(
        "",
        "பதிவு முடிவடைந்துவிட்டதால் மாற்றங்கள் செய்ய முடியாது.",
      );
    }
    return lines.join("\n");
  }

  lines.push(
    `Event: ${eventTitle}`,
    `Registration Source: ${sourceLabel(locale, source)}`,
  );
  if (draft.registrationCode) {
    lines.push(`Registration Code: ${draft.registrationCode}`);
  }
  if (draft.alumniId) {
    lines.push(`Alumni ID: ${draft.alumniId}`);
  }
  lines.push(
    `Name: ${draft.fullName || "-"}`,
    `Department: ${draft.department || DEFAULT_WHATSAPP_DEPARTMENT}`,
    `Year of Passing: ${draft.passOutYear || "-"}`,
    `WhatsApp Number: ${phoneE164}`,
    `Attendance: ${attendanceLabel(locale, draft.currentAttendanceStatus || "attending_without_family")}`,
  );
  if (isFamily) {
    lines.push(`Accompanying Family Members: ${familyCount}`);
  }
  lines.push(
    `Total Attendees: ${total}`,
    `T-shirt Size: ${tshirtLabel(locale, draft.currentTshirtSize)}`,
  );
  if (!draft.eventIsOpen) {
    lines.push(
      "",
      "Registration is closed, so this registration can no longer be edited.",
    );
  }
  return lines.join("\n");
}

function formatManageMenuBody(
  locale: Locale,
  draft: ManageFlowDraft,
  prefix?: string,
): string {
  const source = draft.registrationSource || "whatsapp";
  const eventTitle = draft.eventTitle || DEFAULT_EVENT_TITLE;
  const refLine = draft.registrationCode
    ? (locale === "ta"
      ? `பதிவு எண்: ${draft.registrationCode}`
      : `Registration Code: ${draft.registrationCode}`)
    : draft.alumniId
    ? (locale === "ta"
      ? `முன்னாள் மாணவர் எண்: ${draft.alumniId}`
      : `Alumni ID: ${draft.alumniId}`)
    : null;

  const lines: string[] = [];
  if (prefix) lines.push(prefix, "");

  if (locale === "ta") {
    lines.push(
      `${eventTitle} — உங்கள் பதிவு கிடைத்தது.`,
      `பதிவு ஆதாரம்: ${sourceLabel(locale, source)}`,
    );
    if (refLine) lines.push(refLine);
    if (draft.fullName) lines.push(`பெயர்: ${draft.fullName}`);
    lines.push(
      "",
      draft.eventIsOpen !== false
        ? "கீழே உள்ள விருப்பங்களில் ஒன்றைத் தேர்ந்தெடுக்கவும்:\n• விவரங்கள் — முழு பதிவு விவரங்களைக் காண\n• பதிவை மாற்று — பங்கேற்பு / குடும்பம் / டி-ஷர்ட் மாற்ற"
        : "பதிவு முடிவடைந்துவிட்டதால் மாற்றங்கள் செய்ய முடியாது. முழு விவரங்களைப் பார்க்க விவரங்கள் என்பதைத் தட்டவும்.",
    );
    return lines.join("\n");
  }

  lines.push(
    `Your ${eventTitle} registration was found.`,
    `Registration Source: ${sourceLabel(locale, source)}`,
  );
  if (refLine) lines.push(refLine);
  if (draft.fullName) lines.push(`Name: ${draft.fullName}`);
  lines.push(
    "",
    draft.eventIsOpen !== false
      ? "Please choose an option below:\n• View Details — See your full registration\n• Edit Registration — Update attendance, family count, or T-shirt size"
      : "Registration is closed, so edits are no longer allowed. Tap View Details to review your registration.",
  );
  return lines.join("\n");
}

function formatEditFieldPrompt(locale: Locale, draft: ManageFlowDraft): string {
  const curAtt = draft.currentAttendanceStatus || "attending_without_family";
  const curFam = curAtt === "attending_with_family"
    ? (draft.currentFamilyMemberCount ?? 0)
    : 0;
  const curTshirt = tshirtLabel(locale, draft.currentTshirtSize);

  if (locale === "ta") {
    return [
      "எந்த விவரத்தை மாற்ற விரும்புகிறீர்கள்?",
      "",
      `தற்போதைய பங்கேற்பு: ${attendanceLabel(locale, curAtt)}`,
      `உடன் வரும் குடும்ப உறுப்பினர்கள்: ${curFam}`,
      `டி-ஷர்ட் அளவு: ${curTshirt}`,
    ].join("\n");
  }

  return [
    "Which detail would you like to update?",
    "",
    `Current Attendance: ${attendanceLabel(locale, curAtt)}`,
    `Accompanying Family Members: ${curFam}`,
    `T-shirt Size: ${curTshirt}`,
  ].join("\n");
}

function formatEditConfirmBody(
  locale: Locale,
  draft: ManageFlowDraft,
  proposedAtt: AttendanceStatus,
  proposedFam: number,
  proposedTshirt: TshirtSize,
): string {
  const curAtt = draft.currentAttendanceStatus || "attending_without_family";
  const curFam = curAtt === "attending_with_family"
    ? (draft.currentFamilyMemberCount ?? 0)
    : 0;
  const curTotal = draft.currentTotalParticipants ?? (1 + curFam);
  const newTotal = 1 + proposedFam;
  const source = draft.registrationSource || "whatsapp";
  const refLine = draft.registrationCode
    ? (locale === "ta"
      ? `பதிவு எண்: ${draft.registrationCode}`
      : `Registration Code: ${draft.registrationCode}`)
    : draft.alumniId
    ? (locale === "ta"
      ? `முன்னாள் மாணவர் எண்: ${draft.alumniId}`
      : `Alumni ID: ${draft.alumniId}`)
    : null;

  const lines: string[] = [];
  if (locale === "ta") {
    lines.push(
      "சேமிப்பதற்கு முன் மாற்றங்களைச் சரிபார்க்கவும்:",
      `பதிவு ஆதாரம்: ${sourceLabel(locale, source)}`,
    );
    if (refLine) lines.push(refLine);
    lines.push(
      "",
      "தற்போதைய விவரங்கள்:",
      `• பங்கேற்பு: ${attendanceLabel(locale, curAtt)}`,
      `• குடும்ப உறுப்பினர்கள்: ${curFam}`,
      `• மொத்த பங்கேற்பாளர்கள்: ${curTotal}`,
      `• டி-ஷர்ட் அளவு: ${tshirtLabel(locale, draft.currentTshirtSize)}`,
      "",
      "புதிய விவரங்கள்:",
      `• பங்கேற்பு: ${attendanceLabel(locale, proposedAtt)}`,
      `• குடும்ப உறுப்பினர்கள்: ${proposedFam}`,
      `• மொத்த பங்கேற்பாளர்கள்: ${newTotal}`,
      `• டி-ஷர்ட் அளவு: ${proposedTshirt}`,
    );
    return lines.join("\n");
  }

  lines.push(
    "Please review your changes before saving:",
    `Registration Source: ${sourceLabel(locale, source)}`,
  );
  if (refLine) lines.push(refLine);
  lines.push(
    "",
    "Current Values:",
    `• Attendance: ${attendanceLabel(locale, curAtt)}`,
    `• Family Members: ${curFam}`,
    `• Total Attendees: ${curTotal}`,
    `• T-shirt Size: ${tshirtLabel(locale, draft.currentTshirtSize)}`,
    "",
    "Proposed New Values:",
    `• Attendance: ${attendanceLabel(locale, proposedAtt)}`,
    `• Family Members: ${proposedFam}`,
    `• Total Attendees: ${newTotal}`,
    `• T-shirt Size: ${proposedTshirt}`,
  );
  return lines.join("\n");
}

function manageVerifyAlumniPrompt(locale: Locale): string {
  if (locale === "ta") {
    return [
      "உங்கள் Grand Trio Festival & ALUMNI MEET 2027 பதிவைப் பார்க்க, முன்னாள் மாணவர் சுயவிவரத்தைச் சரிபார்க்கவும்.",
      "",
      "தயவுசெய்து உங்கள் தேர்ச்சி ஆண்டை (YYYY) உள்ளிடவும் (உதா: 2012).",
    ].join("\n");
  }
  return [
    "To protect privacy, please verify your alumni profile before viewing or editing your Grand Trio Festival & ALUMNI MEET 2027 registration.",
    "",
    "Please enter your Year of Passing (YYYY) (e.g., 2012).",
  ].join("\n");
}

function cancelledWhatsappMessage(locale: Locale): string {
  if (locale === "ta") {
    return [
      "இந்த WhatsApp எண்ணுக்கான முந்தைய Grand Trio Festival & ALUMNI MEET 2027 பதிவு ரத்து செய்யப்பட்டுள்ளது.",
      "நீங்கள் மீண்டும் பதிவு செய்ய விரும்பினால் கீழே உள்ள பதிவு செய்க பொத்தானைத் தட்டவும்.",
    ].join("\n");
  }
  return [
    "Your previous Grand Trio Festival & ALUMNI MEET 2027 WhatsApp registration was cancelled.",
    "No active registration is currently found for this number. Tap Register Now below if you would like to register again.",
  ].join("\n");
}

function ambiguousPhoneStatusMessage(locale: Locale): string {
  if (locale === "ta") {
    return [
      "தனியுரிமை பாதுகாப்பிற்காக, இந்த எண்ணுடன் ஒன்றுக்கும் மேற்பட்ட முன்னாள் மாணவர் சுயவிவரங்கள் இணைக்கப்பட்டுள்ளதால் பதிவைக் காட்ட இயலவில்லை.",
      "தயவுசெய்து DTEAA இணையதளத்தில் உள்நுழையவும் அல்லது சங்க நிர்வாகியைத் தொடர்புகொள்ளவும்.",
    ].join("\n");
  }
  return [
    "For privacy, we cannot display registration details automatically because multiple alumni profiles share this phone number.",
    "Please sign in to the DTEAA website to view or update your registration, or contact DTEAA organizers for assistance.",
  ].join("\n");
}

function webNotAttendingMessage(locale: Locale): string {
  if (locale === "ta") {
    return [
      "DTEAA இணையதளத்தில் நீங்கள் தற்போது 'கலந்துகொள்ளவில்லை' என்று பதிலளித்துள்ளீர்கள்.",
      "உங்கள் பதிலை மாற்ற விரும்பினால் DTEAA இணையதளத்தில் உள்நுழையவும்.",
    ].join("\n");
  }
  return [
    "Your current response on the DTEAA website is 'Not attending'.",
    "Please sign in to the DTEAA website if you would like to change your response to attending.",
  ].join("\n");
}

function verifyFailedStatusMessage(locale: Locale): string {
  if (locale === "ta") {
    return [
      "சுயவிவர சரிபார்ப்பு பொருந்தவில்லை. தனியுரிமைக்காக பதிவு விவரங்கள் காட்டப்படவில்லை.",
      "உங்கள் இணையதளப் பதிவைப் பார்க்க DTEAA இணையதளத்தில் உள்நுழையவும்.",
    ].join("\n");
  }
  return [
    "Verification did not match our record. For privacy, no registration details were displayed.",
    "Please sign in to the DTEAA website to view or update your registration.",
  ].join("\n");
}

function askEditFamilyCountPrompt(
  locale: Locale,
  switchingFromIndividual: boolean,
): string {
  if (locale === "ta") {
    return [
      switchingFromIndividual
        ? "குடும்பத்துடன் கலந்துகொள்ள உங்கள் பதிவை மாற்ற, உங்களுடன் வரும் குடும்ப உறுப்பினர்களின் எண்ணிக்கையை (1–20) உள்ளிடவும் (உங்களைச் சேர்க்காமல்):"
        : `உங்களுடன் வரும் குடும்ப உறுப்பினர்களின் புதிய எண்ணிக்கையை உள்ளிடவும் (1–${MAX_FAMILY_MEMBERS}, உங்களைச் சேர்க்காமல்):`,
      "(தனியாகக் கலந்துகொள்ள மாற்ற, பங்கேற்பு நிலை → தனியாக என்பதைத் தேர்ந்தெடுக்கவும்.)",
    ].join("\n");
  }
  return [
    switchingFromIndividual
      ? `Enter the number of accompanying family members (1–${MAX_FAMILY_MEMBERS}, excluding yourself). Saving this will update your attendance to With family.`
      : `Enter the updated number of accompanying family members (1–${MAX_FAMILY_MEMBERS}, excluding yourself):`,
    "(To switch to attending individually with 0 family members, choose Attendance Status → Attend Individually.)",
  ].join("\n");
}

function concurrencyConflictNotice(locale: Locale): string {
  return locale === "ta"
    ? "உங்கள் பதிவு வேறொரு இடத்தில் (உதா: இணையதளம்) சமீபத்தில் புதுப்பிக்கப்பட்டுள்ளது. உங்கள் மாற்றம் சேமிக்கப்படவில்லை. கீழே உள்ள சமீபத்திய விவரங்களைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்."
    : "Your registration was updated elsewhere (for example, on the website) while you were editing. Your changes were not saved to avoid overwriting newer data. Please review the latest details below and try again.";
}

function editCancelledNotice(locale: Locale): string {
  return locale === "ta"
    ? "திருத்தம் ரத்து செய்யப்பட்டது. உங்கள் பதிவில் எந்த மாற்றமும் செய்யப்படவில்லை."
    : "Editing cancelled. Your registration was not changed.";
}

function noLongerEditableNotice(locale: Locale): string {
  return locale === "ta"
    ? "இந்தப் பதிவை தற்போது மாற்ற இயலாது (பதிவு ரத்து செய்யப்பட்டது அல்லது காணப்படவில்லை)."
    : "This registration can no longer be edited because it was cancelled or not found.";
}

function unauthorizedEditNotice(locale: Locale): string {
  return locale === "ta"
    ? "இந்தப் பதிவை அணுக அல்லது மாற்ற இந்த WhatsApp எண்ணுக்கு அனுமதி இல்லை."
    : "This WhatsApp number is not authorized to access or edit that registration.";
}

function verificationUnavailableStatusMessage(locale: Locale): string {
  if (locale === "ta") {
    return [
      "உங்கள் முன்னாள் மாணவர் சுயவிவரத்தில் தேர்ச்சி ஆண்டு முழுமையாக இல்லாததால் WhatsApp வழியாகச் சரிபார்க்க முடியவில்லை.",
      "உங்கள் Grand Trio Festival & ALUMNI MEET 2027 பதிவைப் பார்க்க அல்லது மாற்ற DTEAA இணையதளத்தில் உள்நுழையவும் அல்லது சங்க நிர்வாகியைத் தொடர்புகொள்ளவும்.",
    ].join("\n");
  }
  return [
    "We could not verify your alumni profile via WhatsApp because your Year of Passing is missing or incomplete.",
    "Please sign in to the DTEAA website to view or update your Grand Trio Festival & ALUMNI MEET 2027 registration, or contact DTEAA organizers for assistance.",
  ].join("\n");
}

async function refreshManagedRegistration(
  draft: ManageFlowDraft,
  phoneE164: string,
  eventMeta: Pick<ManageFlowDraft, "eventTitle" | "eventDate" | "eventLocation" | "eventIsOpen">,
  store: RegistrationDataGateway,
): Promise<
  | { ok: true; draft: ManageFlowDraft }
  | { ok: false; reason: "cancelled" | "not_found" | "unauthorized" }
> {
  if (draft.registrationSource === "website") {
    if (!draft.verifiedUserId) {
      return { ok: false, reason: "unauthorized" };
    }
    const webRes = await store.getVerifiedWebRegistration(
      ALUMNI_MEET_2027_SLUG,
      phoneE164,
      draft.verifiedUserId,
    );
    if (webRes.foundStatus === "found_web" && webRes.registration) {
      return {
        ok: true,
        draft: manageDraftFromRecord(webRes.registration, eventMeta),
      };
    }
    if (webRes.foundStatus === "web_not_attending") {
      return { ok: false, reason: "cancelled" };
    }
    if (webRes.foundStatus === "unauthorized") {
      return { ok: false, reason: "unauthorized" };
    }
    return { ok: false, reason: "not_found" };
  }

  const lookup = await store.lookupRegistrationStatus(
    ALUMNI_MEET_2027_SLUG,
    phoneE164,
  );
  if (lookup.lookupStatus === "found_whatsapp" && lookup.registration) {
    if (
      draft.registrationId &&
      lookup.registration.registrationId !== draft.registrationId
    ) {
      return { ok: false, reason: "cancelled" };
    }
    return {
      ok: true,
      draft: manageDraftFromRecord(lookup.registration, eventMeta),
    };
  }
  if (lookup.lookupStatus === "cancelled_whatsapp") {
    return { ok: false, reason: "cancelled" };
  }
  return { ok: false, reason: "not_found" };
}

function proceedToTshirtOrConfirm(
  locale: Locale,
  draft: ManageFlowDraft,
  proposedAtt: AttendanceStatus,
  proposedFam: number,
  notice?: string,
): ProcessMessageOutput {
  const effectiveTshirt = draft.proposedTshirtSize ?? draft.currentTshirtSize;
  if (!effectiveTshirt) {
    const promptPrefix = notice
      ? `${notice}\n\n${
        locale === "ta"
          ? "தொடர, உங்கள் டி-ஷர்ட் அளவைத் தேர்ந்தெடுக்கவும் (கட்டாயம்)."
          : "Please select your T-shirt size to continue (required)."
      }`
      : (locale === "ta"
        ? "தொடர, உங்கள் டி-ஷர்ட் அளவைத் தேர்ந்தெடுக்கவும் (கட்டாயம்)."
        : "Please select your T-shirt size to continue (required).");
    return toOutput(
      buildTshirtListMessage(locale, promptPrefix, editCancelOptions(locale)),
      setManageFlowChanges("am27_edit_tshirt", draft),
    );
  }

  return toOutput(
    buildEditConfirmMessage(
      locale,
      formatEditConfirmBody(locale, draft, proposedAtt, proposedFam, effectiveTshirt),
    ),
    setManageFlowChanges("am27_edit_confirm", draft),
  );
}

async function startRegistrationManagement(
  locale: Locale,
  phoneE164: string,
  claim: FlowClaimContext,
  nowMs: number,
  store: RegistrationDataGateway,
): Promise<ProcessMessageOutput> {
  const eventStatus = await store.getEventStatus(ALUMNI_MEET_2027_SLUG);
  const eventMeta = {
    ...eventMetaFromStatus(eventStatus),
    eventIsOpen: eventStatus.eventFound && eventStatus.isOpen,
  };

  const lookup = await store.lookupRegistrationStatus(
    ALUMNI_MEET_2027_SLUG,
    phoneE164,
  );

  if (lookup.lookupStatus === "found_whatsapp" && lookup.registration) {
    const draft = manageDraftFromRecord(lookup.registration, eventMeta);
    return toOutput(
      buildManageRegistrationMenuMessage(
        locale,
        formatManageMenuBody(locale, draft),
        { allowEdit: eventMeta.eventIsOpen },
      ),
      setManageFlowChanges("am27_manage_menu", draft),
    );
  }

  if (lookup.lookupStatus === "ambiguous_phone_match") {
    return toOutput(
      buildMainMenuNavMessage(locale, ambiguousPhoneStatusMessage(locale)),
      clearFlowChanges("main_menu"),
    );
  }

  if (lookup.lookupStatus === "verification_unavailable") {
    return toOutput(
      buildMainMenuNavMessage(
        locale,
        verificationUnavailableStatusMessage(locale),
      ),
      clearFlowChanges("main_menu"),
    );
  }

  if (
    lookup.lookupStatus === "web_verification_required" &&
    lookup.candidateUserId &&
    lookup.candidatePassOutYear
  ) {
    const lockedUntilMs = claim.alumniVerifyLockedUntil
      ? Date.parse(claim.alumniVerifyLockedUntil)
      : Number.NaN;
    if (Number.isFinite(lockedUntilMs) && lockedUntilMs > nowMs) {
      return toOutput(
        buildMainMenuNavMessage(locale, verifyFailedStatusMessage(locale)),
        clearFlowChanges("main_menu"),
      );
    }

    const draft: ManageFlowDraft = {
      ...eventMeta,
      candidateUserId: lookup.candidateUserId,
      candidatePassOutYear: lookup.candidatePassOutYear,
      verifyAttempts: 0,
    };
    return toOutput(
      buildManageVerifyAlumniMessage(locale, manageVerifyAlumniPrompt(locale)),
      setManageFlowChanges("am27_manage_verify_alumni", draft),
    );
  }

  if (lookup.lookupStatus === "cancelled_whatsapp") {
    return toOutput(
      buildNotRegisteredStatusMessage(locale, cancelledWhatsappMessage(locale)),
      clearFlowChanges("main_menu"),
    );
  }

  const msg = locale === "ta"
    ? "இந்த WhatsApp எண்ணில் Grand Trio Festival & ALUMNI MEET 2027 பதிவு எதுவும் இல்லை."
    : "No Grand Trio Festival & ALUMNI MEET 2027 registration was found for this number.";
  return toOutput(
    buildNotRegisteredStatusMessage(locale, msg),
    clearFlowChanges("main_menu"),
  );
}

function clearFlowChanges(step = "main_menu"): ConversationChanges {
  return {
    current_step: step,
    status: "active",
    current_flow: null,
    update_flow: true,
    flow_data: {},
    update_flow_data: true,
  };
}

function setFlowChanges(step: string, draft: FlowDraft): ConversationChanges {
  return {
    current_step: step,
    status: "active",
    current_flow: ALUMNI_MEET_2027_FLOW,
    update_flow: true,
    flow_data: draft as Record<string, unknown>,
    update_flow_data: true,
  };
}

function hasActivePendingRegistration(
  claim: FlowClaimContext,
  nowMs: number,
  flowTtlMs: number,
): boolean {
  if (claim.flowData?.pendingAction !== PENDING_ACTION_START_AM27) {
    return false;
  }
  if (!claim.flowUpdatedAt) {
    return false;
  }
  const updatedMs = Date.parse(claim.flowUpdatedAt);
  if (!Number.isFinite(updatedMs)) {
    return false;
  }
  return nowMs - updatedMs <= flowTtlMs;
}

function pendingRegistrationLanguageChanges(): ConversationChanges {
  return {
    current_step: "choose_language",
    status: "active",
    current_flow: null,
    update_flow: true,
    flow_data: { pendingAction: PENDING_ACTION_START_AM27 },
    update_flow_data: true,
  };
}

async function completeInitialLanguageSelection(
  selectedLocale: Locale,
  claim: FlowClaimContext,
  phoneE164: string,
  nowMs: number,
  flowTtlMs: number,
  store: RegistrationDataGateway,
): Promise<ProcessMessageOutput> {
  if (hasActivePendingRegistration(claim, nowMs, flowTtlMs)) {
    const regOut = await startAlumniMeetRegistration(
      selectedLocale,
      phoneE164,
      claim,
      nowMs,
      store,
    );
    return toOutput(regOut.outbound, {
      ...regOut.conversationChanges,
      preferred_language: selectedLocale,
    });
  }

  return toOutput(buildMainMenuMessage(selectedLocale), {
    ...clearFlowChanges("main_menu"),
    preferred_language: selectedLocale,
  });
}

function eventMetaFromStatus(
  status: WhatsAppEventStatus,
): Pick<FlowDraft, "eventTitle" | "eventDate" | "eventLocation"> {
  return {
    eventTitle: status.title || DEFAULT_EVENT_TITLE,
    eventDate: status.eventDate || "2027-01-17",
    eventLocation: status.location || DEFAULT_EVENT_LOCATION,
  };
}

function formatEventDateForLocale(isoDate: string | undefined, locale: Locale): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return locale === "ta" ? DEFAULT_EVENT_DATE_TA : DEFAULT_EVENT_DATE_EN;
  }
  const value = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(value.getTime())) {
    return locale === "ta" ? DEFAULT_EVENT_DATE_TA : DEFAULT_EVENT_DATE_EN;
  }
  const langTag = locale === "ta" ? "ta-IN" : "en-GB";
  const day = value.toLocaleDateString(langTag, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const weekday = value.toLocaleDateString(langTag, {
    weekday: "long",
    timeZone: "UTC",
  });
  return `${day} (${weekday})`;
}

function formatDeadlineForLocale(timestamp: string | null, locale: Locale): string | null {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  const langTag = locale === "ta" ? "ta-IN" : "en-GB";
  return `${date.toLocaleString(langTag, {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  })} IST`;
}

function formatSummaryLines(
  locale: Locale,
  details: {
    eventTitle: string;
    registrationCode?: string | null;
    fullName: string;
    department: string;
    passOutYear: string;
    phoneE164: string;
    attendanceStatus: AttendanceStatus;
    familyMemberCount: number;
    totalParticipants: number;
    tshirtSize: TshirtSize;
  },
): string[] {
  const isFamily = details.attendanceStatus === "attending_with_family";
  if (locale === "ta") {
    const lines: string[] = [
      `நிகழ்வு: ${details.eventTitle}`,
    ];
    if (details.registrationCode) {
      lines.push(`பதிவு எண்: ${details.registrationCode}`);
    }
    lines.push(
      `பெயர்: ${details.fullName}`,
      `துறை: ${details.department}`,
      `தேர்ச்சி ஆண்டு: ${details.passOutYear}`,
      `WhatsApp எண்: ${details.phoneE164}`,
      `பங்கேற்பு: ${isFamily ? "குடும்பத்துடன்" : "தனியாக"}`,
    );
    if (isFamily) {
      lines.push(`உடன் வரும் குடும்ப உறுப்பினர்கள்: ${details.familyMemberCount}`);
    }
    lines.push(
      `மொத்த பங்கேற்பாளர்கள்: ${details.totalParticipants}`,
      `டி-ஷர்ட் அளவு: ${details.tshirtSize}`,
    );
    return lines;
  }

  const lines: string[] = [
    `Event: ${details.eventTitle}`,
  ];
  if (details.registrationCode) {
    lines.push(`Registration Code: ${details.registrationCode}`);
  }
  lines.push(
    `Name: ${details.fullName}`,
    `Department: ${details.department}`,
    `Year of Passing: ${details.passOutYear}`,
    `WhatsApp Number: ${details.phoneE164}`,
    `Attendance: ${isFamily ? "With family" : "Individual"}`,
  );
  if (isFamily) {
    lines.push(`Accompanying Family Members: ${details.familyMemberCount}`);
  }
  lines.push(
    `Total Attendees: ${details.totalParticipants}`,
    `T-shirt Size: ${details.tshirtSize}`,
  );
  return lines;
}

function existingRegistrationMessage(
  locale: Locale,
  reg: {
    registrationCode: string | null;
    fullName: string | null;
    department: string | null;
    passOutYear: string | null;
    attendanceStatus: AttendanceStatus | null;
    familyMemberCount: number | null;
    totalParticipants: number | null;
    tshirtSize: TshirtSize | null;
  },
  phoneE164: string,
  eventTitle: string,
): string {
  const header = locale === "ta"
    ? "இந்த WhatsApp எண்ணில் / சுயவிவரத்தில் ஏற்கனவே Grand Trio Festival & ALUMNI MEET 2027-க்கு பதிவு செய்யப்பட்டுள்ளது."
    : "You are already registered for Grand Trio Festival & ALUMNI MEET 2027.";

  if (
    reg.fullName &&
    reg.department &&
    reg.passOutYear &&
    reg.attendanceStatus &&
    reg.familyMemberCount !== null &&
    reg.totalParticipants !== null &&
    reg.tshirtSize
  ) {
    return [
      header,
      "",
      ...formatSummaryLines(locale, {
        eventTitle,
        registrationCode: reg.registrationCode,
        fullName: reg.fullName,
        department: reg.department,
        passOutYear: reg.passOutYear,
        phoneE164,
        attendanceStatus: reg.attendanceStatus,
        familyMemberCount: reg.familyMemberCount,
        totalParticipants: reg.totalParticipants,
        tshirtSize: reg.tshirtSize,
      }),
      "",
      locale === "ta"
        ? "உங்கள் பதிவைப் பார்க்க அல்லது மாற்ற முதன்மை மெனுவில் 'எனது பதிவு' என்பதைத் தேர்ந்தெடுக்கவும்."
        : "Tap View My Registration below to view or update your registration.",
    ].join("\n");
  }

  return [
    header,
    reg.registrationCode
      ? (locale === "ta"
        ? `பதிவு எண்: ${reg.registrationCode}`
        : `Registration Code: ${reg.registrationCode}`)
      : "",
  ].filter(Boolean).join("\n");
}

function matchedAlumniAlreadyRegisteredMessage(locale: Locale): string {
  if (locale === "ta") {
    return [
      "இந்த முன்னாள் மாணவர் சுயவிவரம் ஏற்கனவே வேறொரு WhatsApp எண் மூலம் Grand Trio Festival & ALUMNI MEET 2027-க்கு பதிவு செய்யப்பட்டுள்ளது.",
      "மாற்றங்கள் அல்லது உதவி தேவைப்பட்டால் DTEAA நிர்வாகியைத் தொடர்புகொள்ளவும்.",
    ].join("\n");
  }
  return [
    "This alumni profile is already registered for Grand Trio Festival & ALUMNI MEET 2027 via WhatsApp.",
    "For privacy, registration details linked to another phone number are not shown here. Please contact DTEAA organizers if you need help.",
  ].join("\n");
}

function webAlreadyRegisteredMessage(locale: Locale): string {
  if (locale === "ta") {
    return [
      "நீங்கள் ஏற்கனவே DTEAA இணையதளம் மூலம் Grand Trio Festival & ALUMNI MEET 2027-க்கு பதிவு செய்துள்ளீர்கள்.",
      "உங்கள் பதிவைப் பார்க்க அல்லது மாற்ற கீழே உள்ள 'எனது பதிவு' பொத்தானைத் தட்டவும் அல்லது DTEAA இணையதளத்தில் உள்நுழையவும்.",
    ].join("\n");
  }
  return [
    "You are already registered for Grand Trio Festival & ALUMNI MEET 2027 through the DTEAA website.",
    "Tap View My Registration below to view or update your registration, or sign in to the DTEAA website.",
  ].join("\n");
}

function eventClosedMessage(locale: Locale, deadline: string | null): string {
  const formattedDeadline = formatDeadlineForLocale(deadline, locale);
  if (locale === "ta") {
    return formattedDeadline
      ? `மன்னிக்கவும், Grand Trio Festival & ALUMNI MEET 2027 பதிவு ${formattedDeadline} அன்று முடிவடைந்தது.`
      : "மன்னிக்கவும், Grand Trio Festival & ALUMNI MEET 2027 பதிவு தற்போது திறந்திருக்கவில்லை.";
  }
  return formattedDeadline
    ? `Sorry, Grand Trio Festival & ALUMNI MEET 2027 registration closed on ${formattedDeadline}.`
    : "Sorry, registration for Grand Trio Festival & ALUMNI MEET 2027 is not open right now.";
}

function verifyAlumniPrompt(locale: Locale): string {
  if (locale === "ta") {
    return [
      "தனிப்பட்ட தகவல்களைப் பாதுகாக்க, இந்த எண்ணுடன் இணைக்கப்பட்ட முன்னாள் மாணவர் சுயவிவரத்தைச் சரிபார்க்க விரும்புகிறோம்.",
      "",
      "தயவுசெய்து உங்கள் தேர்ச்சி ஆண்டை (YYYY) உள்ளிடவும் (உதா: 2012).",
      "அல்லது கீழே உள்ள பொத்தானைத் தட்டி விவரங்களைத் தனியாக உள்ளிடலாம்.",
    ].join("\n");
  }
  return [
    "To protect privacy, we found a possible alumni record linked to this WhatsApp number.",
    "",
    "Please enter your Year of Passing (YYYY) to verify (e.g., 2012).",
    "Or tap Skip Verification below to register manually without linking a profile.",
  ].join("\n");
}

function askNamePrompt(locale: Locale, intro?: string): string {
  const prompt = locale === "ta"
    ? "உங்கள் முழு பெயரை உள்ளிடவும்:"
    : "Please enter your full name:";
  return intro ? `${intro}\n\n${prompt}` : prompt;
}

function askPassOutYearPrompt(locale: Locale): string {
  return locale === "ta"
    ? `உங்கள் தேர்ச்சி ஆண்டை (YYYY) உள்ளிடவும் (${MIN_PASS_OUT_YEAR}–${MAX_PASS_OUT_YEAR}):`
    : `Please enter your Year of Passing (YYYY) (${MIN_PASS_OUT_YEAR}–${MAX_PASS_OUT_YEAR}):`;
}

function askFamilyCountPrompt(locale: Locale): string {
  return locale === "ta"
    ? `உங்களுடன் வரும் குடும்ப உறுப்பினர்களின் எண்ணிக்கையை உள்ளிடவும் (1–${MAX_FAMILY_MEMBERS}, உங்களைச் சேர்க்காமல்):`
    : `Please enter the number of accompanying family members (1–${MAX_FAMILY_MEMBERS}, excluding yourself):`;
}

function confirmProfilePrompt(
  locale: Locale,
  draft: FlowDraft,
  phoneE164: string,
): string {
  const dept = draft.candidateDepartment || DEFAULT_WHATSAPP_DEPARTMENT;

  if (locale === "ta") {
    return [
      "சரிபார்ப்பு முடிந்தது. உங்கள் பதிவில் உள்ள விவரங்கள்:",
      "",
      `பெயர்: ${draft.candidateName || "-"}`,
      `துறை: ${dept}`,
      `தேர்ச்சி ஆண்டு: ${draft.candidatePassOutYear || "-"}`,
      `WhatsApp எண்: ${phoneE164}`,
      "",
      "குறிப்பு: உங்கள் முன்னாள் மாணவர் சுயவிவரம் மாற்றப்படாது.",
    ].join("\n");
  }
  return [
    "Verification matched! Please confirm these details for event registration:",
    "",
    `Name: ${draft.candidateName || "-"}`,
    `Department: ${dept}`,
    `Year of Passing: ${draft.candidatePassOutYear || "-"}`,
    `WhatsApp Number: ${phoneE164}`,
    "",
    "Note: Your alumni profile will not be modified automatically.",
  ].join("\n");
}

function summaryPrompt(
  locale: Locale,
  draft: FlowDraft,
  phoneE164: string,
): string {
  const familyCount = draft.attendanceStatus === "attending_with_family"
    ? (draft.familyMemberCount ?? 0)
    : 0;
  const total = 1 + familyCount;
  const lines = formatSummaryLines(locale, {
    eventTitle: draft.eventTitle || DEFAULT_EVENT_TITLE,
    fullName: draft.fullName || "-",
    department: draft.department || DEFAULT_WHATSAPP_DEPARTMENT,
    passOutYear: draft.passOutYear || "-",
    phoneE164,
    attendanceStatus: draft.attendanceStatus || "attending_without_family",
    familyMemberCount: familyCount,
    totalParticipants: total,
    tshirtSize: draft.tshirtSize || "M",
  });

  if (locale === "ta") {
    return [
      "உங்கள் Grand Trio Festival & ALUMNI MEET 2027 பதிவு சுருக்கம்:",
      "",
      ...lines,
    ].join("\n");
  }
  return [
    "Please review your Grand Trio Festival & ALUMNI MEET 2027 registration summary:",
    "",
    ...lines,
  ].join("\n");
}

async function startAlumniMeetRegistration(
  locale: Locale,
  phoneE164: string,
  claim: FlowClaimContext,
  nowMs: number,
  store: RegistrationDataGateway,
): Promise<ProcessMessageOutput> {
  const eventStatus = await store.getEventStatus(ALUMNI_MEET_2027_SLUG);
  if (!eventStatus.eventFound || !eventStatus.isOpen) {
    return toOutput(
      buildMainMenuNavMessage(
        locale,
        eventClosedMessage(locale, eventStatus.registrationDeadline),
      ),
      clearFlowChanges("main_menu"),
    );
  }

  const eventMeta = eventMetaFromStatus(eventStatus);
  const existing = await store.getRegistrationByPhone(
    ALUMNI_MEET_2027_SLUG,
    phoneE164,
  );
  if (existing) {
    return toOutput(
      buildExistingRegistrationNavMessage(
        locale,
        existingRegistrationMessage(
          locale,
          existing,
          phoneE164,
          eventMeta.eventTitle || DEFAULT_EVENT_TITLE,
        ),
      ),
      clearFlowChanges("main_menu"),
    );
  }

  const lockedUntilMs = claim.alumniVerifyLockedUntil
    ? Date.parse(claim.alumniVerifyLockedUntil)
    : Number.NaN;
  const isVerifyLocked = Number.isFinite(lockedUntilMs) && lockedUntilMs > nowMs;

  if (isVerifyLocked) {
    const draft: FlowDraft = {
      ...eventMeta,
      registrantType: "non_alumni",
      matchStatus: "verification_failed",
      department: DEFAULT_WHATSAPP_DEPARTMENT,
    };
    const intro = locale === "ta"
      ? "Grand Trio Festival & ALUMNI MEET 2027 பதிவுக்கு வரவேற்கிறோம்! உங்கள் விவரங்களைத் தனியாக உள்ளிட்டு நிகழ்வுக்குப் பதிவு செய்யலாம்."
      : "Welcome to Grand Trio Festival & ALUMNI MEET 2027 registration! Please enter your details manually to register.";
    return toOutput(
      buildTextInputFlowMessage(locale, askNamePrompt(locale, intro)),
      setFlowChanges("am27_collect_name", draft),
    );
  }

  const lookup = await store.lookupAlumniByPhone(
    ALUMNI_MEET_2027_SLUG,
    phoneE164,
  );

  if (
    lookup.matchCount === 1 &&
    lookup.matchedUserId &&
    lookup.matchedAlumniId &&
    lookup.fullName &&
    lookup.passOutYear
  ) {
    const draft: FlowDraft = {
      ...eventMeta,
      candidateUserId: lookup.matchedUserId,
      candidateAlumniId: lookup.matchedAlumniId,
      candidateName: lookup.fullName,
      ...(lookup.departmentCandidate
        ? { candidateDepartment: lookup.departmentCandidate }
        : {}),
      candidatePassOutYear: lookup.passOutYear,
      candidateHasWebRegistration: lookup.hasWebRegistration,
      verifyAttempts: 0,
    };

    return toOutput(
      buildVerifyAlumniMessage(locale, verifyAlumniPrompt(locale)),
      setFlowChanges("am27_verify_alumni", draft),
    );
  }

  const matchStatus: WhatsAppMatchStatus = lookup.matchCount > 1
    ? "ambiguous_phone_match"
    : "none";

  const draft: FlowDraft = {
    ...eventMeta,
    registrantType: "non_alumni",
    matchStatus,
    department: DEFAULT_WHATSAPP_DEPARTMENT,
  };

  const intro = locale === "ta"
    ? "Grand Trio Festival & ALUMNI MEET 2027 பதிவுக்கு வரவேற்கிறோம்! முன்னாள் மாணவர் உறுப்பினர் பதிவு கட்டாயமில்லை."
    : "Welcome to Grand Trio Festival & ALUMNI MEET 2027 registration! Alumni membership is not required to register.";

  return toOutput(
    buildTextInputFlowMessage(locale, askNamePrompt(locale, intro)),
    setFlowChanges("am27_collect_name", draft),
  );
}

export async function processWhatsAppMessage(
  input: ProcessMessageInput,
): Promise<ProcessMessageOutput> {
  const { claim, phoneE164, messageType, textBody, store } = input;
  const interactiveReply = input.interactiveReply ?? null;
  const templateButtonReply = input.templateButtonReply ?? null;
  const nowMs = input.nowMs ?? Date.now();
  const flowTtlMs = input.flowTtlMs ?? DEFAULT_FLOW_TTL_MS;
  const isText = messageType === "text" && typeof textBody === "string";
  const isInteractive = messageType === "interactive";
  const incomingText = isText ? textBody.trim() : "";
  const normalized = isText ? normalizeCommand(incomingText) : "";
  const rawTemplateCommand = templateButtonReply?.payload ??
    templateButtonReply?.text ?? "";
  const isTemplateRegisterButton = messageType === "button" &&
    templateButtonReply !== null &&
    TEMPLATE_REGISTER_PAYLOADS.has(normalizeCommand(rawTemplateCommand));
  const isRegisterCommand =
    (isText && GLOBAL_REGISTER_COMMANDS.has(normalized)) ||
    isTemplateRegisterButton;
  const locale = claim.preferredLanguage;

  // Strict ID-and-type matching helpers. Never inspect interactiveReply.title.
  const isButtonId = (id: string): boolean =>
    isInteractive &&
    interactiveReply !== null &&
    interactiveReply.type === "button_reply" &&
    interactiveReply.id === id;

  const isNavId = (id: string): boolean =>
    isInteractive &&
    interactiveReply !== null &&
    (interactiveReply.type === "button_reply" ||
      interactiveReply.type === "list_reply") &&
    interactiveReply.id === id;

  if (!isText && !isInteractive && !isTemplateRegisterButton) {
    return toOutput(
      buildTextReply(unsupportedMessageReply(locale ?? "en")),
      {},
    );
  }

  // First-time language selection.
  if (!locale) {
    if (isInteractive) {
      if (isButtonId(INTERACTIVE_IDS.LANG_EN)) {
        return await completeInitialLanguageSelection(
          "en",
          claim,
          phoneE164,
          nowMs,
          flowTtlMs,
          store,
        );
      }
      if (isButtonId(INTERACTIVE_IDS.LANG_TA)) {
        return await completeInitialLanguageSelection(
          "ta",
          claim,
          phoneE164,
          nowMs,
          flowTtlMs,
          store,
        );
      }
      const isResetNav = isNavId(INTERACTIVE_IDS.MAIN_MENU) ||
        isNavId(INTERACTIVE_IDS.CANCEL_REGISTRATION);
      const changes = isResetNav || !hasActivePendingRegistration(claim, nowMs, flowTtlMs)
        ? clearFlowChanges("choose_language")
        : { current_step: "choose_language", status: "active" as const };
      return toOutput(
        buildLanguagePromptMessage({ prefix: bilingualStaleSelectionNotice() }),
        changes,
      );
    }

    if (isRegisterCommand) {
      return toOutput(
        buildLanguagePromptMessage(),
        pendingRegistrationLanguageChanges(),
      );
    }

    if (GLOBAL_MENU_COMMANDS.has(normalized) || CANCEL_COMMANDS.has(normalized)) {
      return toOutput(
        buildLanguagePromptMessage(),
        clearFlowChanges("choose_language"),
      );
    }

    const selectedLocale = parseLanguageChoice(incomingText);
    if (!selectedLocale) {
      const changes = hasActivePendingRegistration(claim, nowMs, flowTtlMs)
        ? { current_step: "choose_language", status: "active" as const }
        : clearFlowChanges("choose_language");
      return toOutput(
        buildLanguagePromptMessage(),
        changes,
      );
    }

    return await completeInitialLanguageSelection(
      selectedLocale,
      claim,
      phoneE164,
      nowMs,
      flowTtlMs,
      store,
    );
  }

  // Explicit language change step.
  if (claim.currentStep === "change_language") {
    if (isInteractive) {
      if (
        isNavId(INTERACTIVE_IDS.MAIN_MENU) ||
        isNavId(INTERACTIVE_IDS.CANCEL_REGISTRATION)
      ) {
        return toOutput(
          buildMainMenuMessage(locale),
          clearFlowChanges("main_menu"),
        );
      }
      if (isButtonId(INTERACTIVE_IDS.LANG_EN)) {
        return toOutput(buildMainMenuMessage("en"), {
          ...clearFlowChanges("main_menu"),
          preferred_language: "en",
        });
      }
      if (isButtonId(INTERACTIVE_IDS.LANG_TA)) {
        return toOutput(buildMainMenuMessage("ta"), {
          ...clearFlowChanges("main_menu"),
          preferred_language: "ta",
        });
      }
      return toOutput(
        buildLanguagePromptMessage({
          allowMainMenu: true,
          locale,
          prefix: staleSelectionNotice(locale),
        }),
        { current_step: "change_language", status: "active" },
      );
    }

    if (GLOBAL_MENU_COMMANDS.has(normalized) || CANCEL_COMMANDS.has(normalized)) {
      return toOutput(
        buildMainMenuMessage(locale),
        clearFlowChanges("main_menu"),
      );
    }
    if (isRegisterCommand) {
      return await startAlumniMeetRegistration(
        locale,
        phoneE164,
        claim,
        nowMs,
        store,
      );
    }
    const selectedLocale = parseLanguageChoice(incomingText);
    if (!selectedLocale) {
      return toOutput(
        buildLanguagePromptMessage({ allowMainMenu: true, locale }),
        { current_step: "change_language", status: "active" },
      );
    }
    return toOutput(buildMainMenuMessage(selectedLocale), {
      ...clearFlowChanges("main_menu"),
      preferred_language: selectedLocale,
    });
  }

  // Global Main Menu button or text reset clears any active registration draft.
  // Keep "0" as a menu shortcut only outside an active flow so numeric prompts
  // (e.g., family count "0") return a helpful validation message instead.
  const isTextMenuReset = isText && (
    (claim.currentFlow === ALUMNI_MEET_2027_FLOW ||
      claim.currentFlow === ALUMNI_MEET_2027_MANAGE_FLOW)
      ? (normalized !== "0" && GLOBAL_MENU_COMMANDS.has(normalized))
      : GLOBAL_MENU_COMMANDS.has(normalized)
  );
  if (isNavId(INTERACTIVE_IDS.MAIN_MENU) || isTextMenuReset) {
    return toOutput(
      buildMainMenuMessage(locale),
      clearFlowChanges("main_menu"),
    );
  }

  // Global exact REGISTER text command or allowlisted template Quick Reply
  // starts/restarts registration cleanly across returning-user states
  // (main_menu, active flow, or expired draft). Numeric "1" and interactive
  // EVENT_REGISTER remain scoped to main_menu.
  if (isRegisterCommand) {
    return await startAlumniMeetRegistration(
      locale,
      phoneE164,
      claim,
      nowMs,
      store,
    );
  }

  // Check active Grand Trio Festival & ALUMNI MEET 2027 flow.
  if (claim.currentFlow === ALUMNI_MEET_2027_FLOW) {
    if (
      isNavId(INTERACTIVE_IDS.CANCEL_REGISTRATION) ||
      (isText && CANCEL_COMMANDS.has(normalized))
    ) {
      const msg = locale === "ta"
        ? "உங்கள் பதிவு செயல்முறை ரத்து செய்யப்பட்டது."
        : "Your registration has been cancelled.";
      return toOutput(
        buildMainMenuMessage(locale, msg),
        clearFlowChanges("main_menu"),
      );
    }

    if (claim.flowUpdatedAt) {
      const updatedMs = Date.parse(claim.flowUpdatedAt);
      if (Number.isFinite(updatedMs) && nowMs - updatedMs > flowTtlMs) {
        const msg = locale === "ta"
          ? "உங்கள் முந்தைய அமர்வு காலாவதியானது. தயவுசெய்து மீண்டும் தொடங்கவும்."
          : "Your previous session expired. Please start again.";
        return toOutput(
          buildMainMenuMessage(locale, msg),
          clearFlowChanges("main_menu"),
        );
      }
    }

    const draft = readDraft(claim.flowData);

    switch (claim.currentStep) {
      case "am27_verify_alumni": {
        if (
          isButtonId(INTERACTIVE_IDS.VERIFY_SKIP) ||
          (isText && SKIP_COMMANDS.has(normalized))
        ) {
          const next = stripCandidateFields(draft);
          next.registrantType = "non_alumni";
          next.matchStatus = "match_declined";
          next.department = DEFAULT_WHATSAPP_DEPARTMENT;
          const intro = locale === "ta"
            ? "சரி, உங்கள் விவரங்களைத் தனியாக உள்ளிட்டு நிகழ்வுக்குப் பதிவு செய்யலாம்."
            : "No problem! Let's register you manually for Grand Trio Festival & ALUMNI MEET 2027.";
          return toOutput(
            buildTextInputFlowMessage(locale, askNamePrompt(locale, intro)),
            setFlowChanges("am27_collect_name", next),
          );
        }

        if (isInteractive) {
          return toOutput(
            buildVerifyAlumniMessage(
              locale,
              `${staleSelectionNotice(locale)}\n\n${verifyAlumniPrompt(locale)}`,
            ),
            {},
          );
        }

        const enteredYear = parsePassOutYear(incomingText);
        if (!enteredYear) {
          const msg = locale === "ta"
            ? `தயவுசெய்து 4 இலக்க தேர்ச்சி ஆண்டை (${MIN_PASS_OUT_YEAR}–${MAX_PASS_OUT_YEAR}) உள்ளிடவும் அல்லது கீழே உள்ள பொத்தானைத் தட்டவும்.`
            : `Please enter a valid 4-digit Year of Passing (${MIN_PASS_OUT_YEAR}–${MAX_PASS_OUT_YEAR}), or tap Skip Verification.`;
          return toOutput(buildVerifyAlumniMessage(locale, msg), {});
        }

        if (!draft.candidatePassOutYear) {
          const next = stripCandidateFields(draft);
          next.registrantType = "non_alumni";
          next.matchStatus = "verification_failed";
          next.department = DEFAULT_WHATSAPP_DEPARTMENT;
          const intro = locale === "ta"
            ? "சுயவிவரத்தைச் சரிபார்க்க முடியவில்லை. உங்கள் விவரங்களைத் தனியாக உள்ளிட்டு பதிவு செய்யலாம்."
            : "We could not verify a profile. Let's continue with manual event registration.";
          return toOutput(
            buildTextInputFlowMessage(locale, askNamePrompt(locale, intro)),
            setFlowChanges("am27_collect_name", next),
          );
        }

        if (enteredYear === draft.candidatePassOutYear) {
          const resetVerify: Partial<ConversationChanges> = {
            update_alumni_verify: true,
            alumni_verify_failed_count: 0,
            alumni_verify_locked_until: null,
          };
          if (draft.candidateHasWebRegistration) {
            return toOutput(
              buildExistingRegistrationNavMessage(
                locale,
                webAlreadyRegisteredMessage(locale),
              ),
              {
                ...clearFlowChanges("main_menu"),
                ...resetVerify,
              },
            );
          }
          return toOutput(
            buildConfirmProfileMessage(
              locale,
              confirmProfilePrompt(locale, draft, phoneE164),
            ),
            {
              ...setFlowChanges("am27_confirm_profile", draft),
              ...resetVerify,
            },
          );
        }

        const lockedUntilMs = claim.alumniVerifyLockedUntil
          ? Date.parse(claim.alumniVerifyLockedUntil)
          : Number.NaN;
        const lockoutExpired = Number.isFinite(lockedUntilMs) && lockedUntilMs <= nowMs;
        const baseFailures = lockoutExpired
          ? 0
          : Math.max(draft.verifyAttempts ?? 0, claim.alumniVerifyFailedCount ?? 0);
        const attempts = baseFailures + 1;

        if (attempts >= MAX_VERIFY_ATTEMPTS) {
          const lockUntilIso = new Date(nowMs + VERIFY_LOCKOUT_MS).toISOString();
          const next = stripCandidateFields(draft);
          next.registrantType = "non_alumni";
          next.matchStatus = "verification_failed";
          next.department = DEFAULT_WHATSAPP_DEPARTMENT;
          const intro = locale === "ta"
            ? "சரிபார்ப்பு பொருந்தவில்லை. தனியுரிமைக்காக சுயவிவர விவரங்கள் காட்டப்படவில்லை. உங்கள் விவரங்களைத் தனியாக உள்ளிட்டு நிகழ்வுக்குப் பதிவு செய்யலாம்."
            : "That year did not match. For privacy, no profile details were shared. Let's continue with manual event registration.";
          return toOutput(
            buildTextInputFlowMessage(locale, askNamePrompt(locale, intro)),
            {
              ...setFlowChanges("am27_collect_name", next),
              update_alumni_verify: true,
              alumni_verify_failed_count: attempts,
              alumni_verify_locked_until: lockUntilIso,
            },
          );
        }

        const next: FlowDraft = { ...draft, verifyAttempts: attempts };
        const retryMsg = locale === "ta"
          ? "அந்த தேர்ச்சி ஆண்டு பொருந்தவில்லை. தயவுசெய்து மீண்டும் முயற்சிக்கவும் (YYYY) அல்லது விவரங்களைத் தனியாக உள்ளிட தவிர்த்து தொடரவும்."
          : "That year did not match our record. Please try again (YYYY), or tap Skip Verification to register manually.";
        return toOutput(
          buildVerifyAlumniMessage(locale, retryMsg),
          {
            ...setFlowChanges("am27_verify_alumni", next),
            update_alumni_verify: true,
            alumni_verify_failed_count: attempts,
            alumni_verify_locked_until: null,
          },
        );
      }

      case "am27_confirm_profile": {
        if (
          isButtonId(INTERACTIVE_IDS.PROFILE_CONFIRM) ||
          (isText && CONFIRM_COMMANDS.has(normalized))
        ) {
          if (!draft.candidateUserId || !draft.candidateName || !draft.candidatePassOutYear) {
            const next = stripCandidateFields(draft);
            next.registrantType = "non_alumni";
            next.matchStatus = "verification_failed";
            next.department = DEFAULT_WHATSAPP_DEPARTMENT;
            return toOutput(
              buildTextInputFlowMessage(locale, askNamePrompt(locale)),
              setFlowChanges("am27_collect_name", next),
            );
          }

          const next = stripCandidateFields(draft);
          next.registrantType = "matched_alumni";
          next.matchStatus = "phone_and_year_matched";
          next.matchedUserId = draft.candidateUserId;
          if (draft.candidateAlumniId) next.matchedAlumniId = draft.candidateAlumniId;
          next.fullName = draft.candidateName;
          next.department = draft.candidateDepartment || DEFAULT_WHATSAPP_DEPARTMENT;
          next.passOutYear = draft.candidatePassOutYear;

          return toOutput(
            buildAttendanceMessage(locale),
            setFlowChanges("am27_attendance_type", next),
          );
        }

        if (
          isButtonId(INTERACTIVE_IDS.PROFILE_DECLINE) ||
          (isText && DECLINE_COMMANDS.has(normalized))
        ) {
          const next = stripCandidateFields(draft);
          next.registrantType = "non_alumni";
          next.matchStatus = "match_declined";
          next.department = DEFAULT_WHATSAPP_DEPARTMENT;
          const intro = locale === "ta"
            ? "சரி, அந்த சுயவிவரம் பயன்படுத்தப்படாது. உங்கள் விவரங்களை உள்ளிடவும்."
            : "Understood — that profile will not be linked. Please enter your details manually.";
          return toOutput(
            buildTextInputFlowMessage(locale, askNamePrompt(locale, intro)),
            setFlowChanges("am27_collect_name", next),
          );
        }

        const prefix = isInteractive
          ? staleSelectionNotice(locale)
          : (locale === "ta"
            ? "தயவுசெய்து கீழே உள்ள பொத்தான்களில் ஒன்றைத் தேர்ந்தெடுக்கவும்."
            : "Please tap one of the buttons below to confirm or enter details manually.");
        return toOutput(
          buildConfirmProfileMessage(
            locale,
            `${prefix}\n\n${confirmProfilePrompt(locale, draft, phoneE164)}`,
          ),
          {},
        );
      }

      case "am27_collect_name": {
        if (isInteractive) {
          return toOutput(
            buildTextInputFlowMessage(
              locale,
              `${staleSelectionNotice(locale)}\n\n${askNamePrompt(locale)}`,
            ),
            {},
          );
        }
        const name = sanitizeTextInput(incomingText, 2, 120, true);
        if (!name) {
          const msg = locale === "ta"
            ? "தயவுசெய்து சரியான முழு பெயரை (2–120 எழுத்துகள்) உள்ளிடவும்."
            : "Please enter a valid full name (2–120 characters).";
          return toOutput(buildTextInputFlowMessage(locale, msg), {});
        }
        const next: FlowDraft = {
          ...draft,
          fullName: name,
          department: DEFAULT_WHATSAPP_DEPARTMENT,
        };
        return toOutput(
          buildTextInputFlowMessage(locale, askPassOutYearPrompt(locale)),
          setFlowChanges("am27_collect_passout_year", next),
        );
      }

      case "am27_collect_department": {
        // Legacy recovery: advance older conversations paused at the removed
        // department step without prompting for or validating department text.
        const next: FlowDraft = {
          ...draft,
          department: draft.department || DEFAULT_WHATSAPP_DEPARTMENT,
        };
        if (!next.fullName) {
          return toOutput(
            buildTextInputFlowMessage(
              locale,
              isInteractive
                ? `${staleSelectionNotice(locale)}\n\n${askNamePrompt(locale)}`
                : askNamePrompt(locale),
            ),
            setFlowChanges("am27_collect_name", next),
          );
        }
        if (next.registrantType === "matched_alumni" && next.passOutYear) {
          return toOutput(
            buildAttendanceMessage(
              locale,
              isInteractive ? staleSelectionNotice(locale) : undefined,
            ),
            setFlowChanges("am27_attendance_type", next),
          );
        }
        return toOutput(
          buildTextInputFlowMessage(
            locale,
            isInteractive
              ? `${staleSelectionNotice(locale)}\n\n${askPassOutYearPrompt(locale)}`
              : askPassOutYearPrompt(locale),
          ),
          setFlowChanges("am27_collect_passout_year", next),
        );
      }

      case "am27_collect_passout_year": {
        if (isInteractive) {
          return toOutput(
            buildTextInputFlowMessage(
              locale,
              `${staleSelectionNotice(locale)}\n\n${askPassOutYearPrompt(locale)}`,
            ),
            {},
          );
        }
        const year = parsePassOutYear(incomingText);
        if (!year) {
          const msg = locale === "ta"
            ? `தயவுசெய்து சரியான 4 இலக்க தேர்ச்சி ஆண்டை (${MIN_PASS_OUT_YEAR}–${MAX_PASS_OUT_YEAR}) உள்ளிடவும்.`
            : `Please enter a valid 4-digit Year of Passing (${MIN_PASS_OUT_YEAR}–${MAX_PASS_OUT_YEAR}).`;
          return toOutput(buildTextInputFlowMessage(locale, msg), {});
        }
        const next: FlowDraft = { ...draft, passOutYear: year };
        return toOutput(
          buildAttendanceMessage(locale),
          setFlowChanges("am27_attendance_type", next),
        );
      }

      case "am27_attendance_type": {
        if (
          isButtonId(INTERACTIVE_IDS.ATTEND_INDIVIDUAL) ||
          (isText && ["1", "individual", "individually", "alone", "தனியாக"].includes(normalized))
        ) {
          const next: FlowDraft = {
            ...draft,
            attendanceStatus: "attending_without_family",
            familyMemberCount: 0,
          };
          return toOutput(
            buildTshirtListMessage(locale),
            setFlowChanges("am27_tshirt_size", next),
          );
        }
        if (
          isButtonId(INTERACTIVE_IDS.ATTEND_FAMILY) ||
          (isText && ["2", "family", "with family", "குடும்பத்துடன்"].includes(normalized))
        ) {
          const next: FlowDraft = {
            ...draft,
            attendanceStatus: "attending_with_family",
          };
          return toOutput(
            buildTextInputFlowMessage(locale, askFamilyCountPrompt(locale)),
            setFlowChanges("am27_family_count", next),
          );
        }
        const prefix = isInteractive
          ? staleSelectionNotice(locale)
          : (locale === "ta"
            ? "தயவுசெய்து கீழே உள்ள விருப்பங்களில் ஒன்றைத் தேர்ந்தெடுக்கவும்."
            : "Please choose Attend Individually or Attend With Family below.");
        return toOutput(buildAttendanceMessage(locale, prefix), {});
      }

      case "am27_family_count": {
        if (isInteractive) {
          return toOutput(
            buildTextInputFlowMessage(
              locale,
              `${staleSelectionNotice(locale)}\n\n${askFamilyCountPrompt(locale)}`,
            ),
            {},
          );
        }
        const count = parseFamilyMemberCount(incomingText);
        if (count === null) {
          const msg = locale === "ta"
            ? `தயவுசெய்து 1 முதல் ${MAX_FAMILY_MEMBERS} வரை ஒரு முழு எண்ணை உள்ளிடவும் (உங்களைச் சேர்க்காமல்).`
            : `Please enter a whole number from 1 to ${MAX_FAMILY_MEMBERS} (excluding yourself).`;
          return toOutput(buildTextInputFlowMessage(locale, msg), {});
        }
        const next: FlowDraft = {
          ...draft,
          attendanceStatus: "attending_with_family",
          familyMemberCount: count,
        };
        return toOutput(
          buildTshirtListMessage(locale),
          setFlowChanges("am27_tshirt_size", next),
        );
      }

      case "am27_tshirt_size": {
        const size: TshirtSize | null = isInteractive
          ? (
            interactiveReply?.type === "list_reply"
              ? (TSHIRT_ID_TO_SIZE[interactiveReply.id] ?? null)
              : null
          )
          : parseTshirtSize(incomingText);
        if (!size) {
          const prefix = isInteractive
            ? staleSelectionNotice(locale)
            : (locale === "ta"
              ? "தயவுசெய்து சரியான டி-ஷர்ட் அளவைப் பட்டியலில் இருந்து தேர்ந்தெடுக்கவும் (S, M, L, XL, XXL, 3XL)."
              : "Please select a valid T-shirt size from the list (S, M, L, XL, XXL, or 3XL).");
          return toOutput(buildTshirtListMessage(locale, prefix), {});
        }
        const next: FlowDraft = { ...draft, tshirtSize: size };
        return toOutput(
          buildSummaryMessage(locale, summaryPrompt(locale, next, phoneE164)),
          setFlowChanges("am27_confirm_summary", next),
        );
      }

      case "am27_confirm_summary": {
        if (
          isButtonId(INTERACTIVE_IDS.CONFIRM_REGISTRATION) ||
          (isText && CONFIRM_COMMANDS.has(normalized))
        ) {
          if (
            !draft.fullName ||
            !draft.passOutYear ||
            !draft.attendanceStatus ||
            !draft.tshirtSize
          ) {
            return await startAlumniMeetRegistration(locale, phoneE164, claim, nowMs, store);
          }

          const department = draft.department || DEFAULT_WHATSAPP_DEPARTMENT;
          const familyMemberCount = draft.attendanceStatus === "attending_with_family"
            ? (draft.familyMemberCount ?? 0)
            : 0;
          const registrantType: WhatsAppRegistrantType = draft.registrantType ?? "non_alumni";
          const matchStatus: WhatsAppMatchStatus = draft.matchStatus ?? "none";

          const result = await store.createWhatsAppEventRegistration({
            eventSlug: ALUMNI_MEET_2027_SLUG,
            conversationId: claim.conversationId,
            phoneE164,
            registrantType,
            matchedUserId: registrantType === "matched_alumni"
              ? (draft.matchedUserId ?? null)
              : null,
            matchedAlumniId: registrantType === "matched_alumni"
              ? (draft.matchedAlumniId ?? null)
              : null,
            matchStatus,
            fullName: draft.fullName,
            department,
            passOutYear: draft.passOutYear,
            attendanceStatus: draft.attendanceStatus,
            familyMemberCount,
            tshirtSize: draft.tshirtSize,
            preferredLanguage: locale,
            sourceInboundMessageId: claim.inboundMessageId,
          });

          const eventTitle = draft.eventTitle || DEFAULT_EVENT_TITLE;
          if (result.outcome === "created") {
            const eventDate = formatEventDateForLocale(draft.eventDate, locale);
            const eventLocation = draft.eventLocation || DEFAULT_EVENT_LOCATION;
            const summaryLines = formatSummaryLines(locale, {
              eventTitle,
              registrationCode: result.registrationCode,
              fullName: result.fullName || draft.fullName,
              department: result.department || department,
              passOutYear: result.passOutYear || draft.passOutYear,
              phoneE164,
              attendanceStatus: result.attendanceStatus || draft.attendanceStatus,
              familyMemberCount: result.familyMemberCount ?? familyMemberCount,
              totalParticipants: result.totalParticipants ?? (1 + familyMemberCount),
              tshirtSize: result.tshirtSize || draft.tshirtSize,
            });
            const body = locale === "ta"
              ? [
                "🎉 உங்கள் Grand Trio Festival & ALUMNI MEET 2027 பதிவு உறுதிசெய்யப்பட்டது!",
                "",
                ...summaryLines,
                "",
                `📅 ${eventDate}`,
                `📍 ${eventLocation}`,
                "",
                "உங்களை நிகழ்வில் சந்திப்போம்!",
              ].join("\n")
              : [
                "🎉 Your Grand Trio Festival & ALUMNI MEET 2027 registration is confirmed!",
                "",
                ...summaryLines,
                "",
                `📅 ${eventDate}`,
                `📍 ${eventLocation}`,
                "",
                "We look forward to seeing you there!",
              ].join("\n");

            return toOutput(
              buildMainMenuNavMessage(locale, body),
              clearFlowChanges("main_menu"),
            );
          }

          if (result.outcome === "event_closed") {
            return toOutput(
              buildMainMenuNavMessage(locale, eventClosedMessage(locale, null)),
              clearFlowChanges("main_menu"),
            );
          }

          if (result.outcome === "already_registered_web") {
            return toOutput(
              buildExistingRegistrationNavMessage(
                locale,
                webAlreadyRegisteredMessage(locale),
              ),
              clearFlowChanges("main_menu"),
            );
          }

          if (result.outcome === "already_registered_matched_alumni") {
            return toOutput(
              buildMainMenuNavMessage(locale, matchedAlumniAlreadyRegisteredMessage(locale)),
              clearFlowChanges("main_menu"),
            );
          }

          return toOutput(
            buildMainMenuNavMessage(
              locale,
              existingRegistrationMessage(locale, result, phoneE164, eventTitle),
            ),
            clearFlowChanges("main_menu"),
          );
        }

        if (
          isButtonId(INTERACTIVE_IDS.RESTART_REGISTRATION) ||
          (isText && RESTART_COMMANDS.has(normalized))
        ) {
          return await startAlumniMeetRegistration(locale, phoneE164, claim, nowMs, store);
        }

        if (isText && CANCEL_MENU_COMMANDS.has(normalized)) {
          const msg = locale === "ta"
            ? "உங்கள் பதிவு ரத்து செய்யப்பட்டது. எந்த விவரமும் சேமிக்கப்படவில்லை."
            : "Your registration was cancelled. No details were saved.";
          return toOutput(
            buildMainMenuMessage(locale, msg),
            clearFlowChanges("main_menu"),
          );
        }

        const prefix = isInteractive
          ? staleSelectionNotice(locale)
          : (locale === "ta"
            ? "தயவுசெய்து உறுதிசெய்து பதிவு, மீண்டும் தொடங்கு, அல்லது பதிவை ரத்து செய் என்பதைத் தேர்ந்தெடுக்கவும்."
            : "Please tap Confirm & Submit, Restart Registration, or Cancel Registration.");
        return toOutput(
          buildSummaryMessage(
            locale,
            `${prefix}\n\n${summaryPrompt(locale, draft, phoneE164)}`,
          ),
          {},
        );
      }

      default:
        return toOutput(
          buildMainMenuMessage(locale),
          clearFlowChanges("main_menu"),
        );
    }
  }

  // Check active Grand Trio Festival & ALUMNI MEET 2027 management / edit flow.
  if (claim.currentFlow === ALUMNI_MEET_2027_MANAGE_FLOW) {
    if (claim.flowUpdatedAt) {
      const updatedMs = Date.parse(claim.flowUpdatedAt);
      if (Number.isFinite(updatedMs) && nowMs - updatedMs > flowTtlMs) {
        const msg = locale === "ta"
          ? "உங்கள் முந்தைய அமர்வு காலாவதியானது. தயவுசெய்து மீண்டும் தொடங்கவும்."
          : "Your previous session expired. Please start again.";
        return toOutput(
          buildMainMenuMessage(locale, msg),
          clearFlowChanges("main_menu"),
        );
      }
    }

    const isCancelAction =
      isNavId(INTERACTIVE_IDS.CANCEL_EDIT) ||
      isNavId(INTERACTIVE_IDS.CANCEL_REGISTRATION) ||
      (isText && CANCEL_COMMANDS.has(normalized));

    if (isCancelAction) {
      const isEditingStep = claim.currentStep.startsWith("am27_edit_");
      const msg = isEditingStep
        ? editCancelledNotice(locale)
        : (locale === "ta"
          ? "முதன்மை மெனுவுக்குத் திரும்பியுள்ளீர்கள்."
          : "Returned to the main menu.");
      return toOutput(
        buildMainMenuMessage(locale, msg),
        clearFlowChanges("main_menu"),
      );
    }

    const draft = readManageDraft(claim.flowData);

    switch (claim.currentStep) {
      case "am27_manage_verify_alumni": {
        if (isInteractive) {
          return toOutput(
            buildManageVerifyAlumniMessage(
              locale,
              `${staleSelectionNotice(locale)}\n\n${manageVerifyAlumniPrompt(locale)}`,
            ),
            {},
          );
        }

        const enteredYear = parsePassOutYear(incomingText);
        if (!enteredYear) {
          const msg = locale === "ta"
            ? `தயவுசெய்து சரியான 4 இலக்க தேர்ச்சி ஆண்டை (${MIN_PASS_OUT_YEAR}–${MAX_PASS_OUT_YEAR}) உள்ளிடவும்.`
            : `Please enter a valid 4-digit Year of Passing (${MIN_PASS_OUT_YEAR}–${MAX_PASS_OUT_YEAR}).`;
          return toOutput(buildManageVerifyAlumniMessage(locale, msg), {});
        }

        if (!draft.candidateUserId || !draft.candidatePassOutYear) {
          return toOutput(
            buildMainMenuNavMessage(locale, verifyFailedStatusMessage(locale)),
            clearFlowChanges("main_menu"),
          );
        }

        if (enteredYear === draft.candidatePassOutYear) {
          const resetVerify: Partial<ConversationChanges> = {
            update_alumni_verify: true,
            alumni_verify_failed_count: 0,
            alumni_verify_locked_until: null,
          };
          const eventStatus = await store.getEventStatus(ALUMNI_MEET_2027_SLUG);
          const eventMeta = {
            ...eventMetaFromStatus(eventStatus),
            eventIsOpen: eventStatus.eventFound && eventStatus.isOpen,
          };
          const webRes = await store.getVerifiedWebRegistration(
            ALUMNI_MEET_2027_SLUG,
            phoneE164,
            draft.candidateUserId,
          );

          if (webRes.foundStatus === "found_web" && webRes.registration) {
            const loadedDraft = manageDraftFromRecord(
              webRes.registration,
              eventMeta,
            );
            return toOutput(
              buildManageRegistrationMenuMessage(
                locale,
                formatManageMenuBody(locale, loadedDraft),
                { allowEdit: eventMeta.eventIsOpen },
              ),
              {
                ...setManageFlowChanges("am27_manage_menu", loadedDraft),
                ...resetVerify,
              },
            );
          }

          if (webRes.foundStatus === "web_not_attending") {
            return toOutput(
              buildMainMenuNavMessage(locale, webNotAttendingMessage(locale)),
              {
                ...clearFlowChanges("main_menu"),
                ...resetVerify,
              },
            );
          }

          if (webRes.foundStatus === "unauthorized") {
            return toOutput(
              buildMainMenuNavMessage(locale, unauthorizedEditNotice(locale)),
              {
                ...clearFlowChanges("main_menu"),
                ...resetVerify,
              },
            );
          }

          const notFoundMsg = locale === "ta"
            ? "இந்த WhatsApp எண்ணில் Grand Trio Festival & ALUMNI MEET 2027 பதிவு எதுவும் இல்லை."
            : "No Grand Trio Festival & ALUMNI MEET 2027 registration was found for this number.";
          return toOutput(
            buildNotRegisteredStatusMessage(locale, notFoundMsg),
            {
              ...clearFlowChanges("main_menu"),
              ...resetVerify,
            },
          );
        }

        const lockedUntilMs = claim.alumniVerifyLockedUntil
          ? Date.parse(claim.alumniVerifyLockedUntil)
          : Number.NaN;
        const lockoutExpired = Number.isFinite(lockedUntilMs) && lockedUntilMs <= nowMs;
        const baseFailures = lockoutExpired
          ? 0
          : Math.max(draft.verifyAttempts ?? 0, claim.alumniVerifyFailedCount ?? 0);
        const attempts = baseFailures + 1;

        if (attempts >= MAX_VERIFY_ATTEMPTS) {
          const lockUntilIso = new Date(nowMs + VERIFY_LOCKOUT_MS).toISOString();
          return toOutput(
            buildMainMenuNavMessage(locale, verifyFailedStatusMessage(locale)),
            {
              ...clearFlowChanges("main_menu"),
              update_alumni_verify: true,
              alumni_verify_failed_count: attempts,
              alumni_verify_locked_until: lockUntilIso,
            },
          );
        }

        const next: ManageFlowDraft = { ...draft, verifyAttempts: attempts };
        const retryMsg = locale === "ta"
          ? "அந்த தேர்ச்சி ஆண்டு பொருந்தவில்லை. தயவுசெய்து மீண்டும் முயற்சிக்கவும் (YYYY)."
          : "That year did not match our record. Please try again (YYYY).";
        return toOutput(
          buildManageVerifyAlumniMessage(locale, retryMsg),
          {
            ...setManageFlowChanges("am27_manage_verify_alumni", next),
            update_alumni_verify: true,
            alumni_verify_failed_count: attempts,
            alumni_verify_locked_until: null,
          },
        );
      }

      case "am27_manage_menu": {
        const wantsDetails =
          isButtonId(INTERACTIVE_IDS.VIEW_REG_DETAILS) ||
          (isText && ["1", "view", "details", "view details", "விவரங்கள்"].includes(normalized));
        const wantsEdit =
          isButtonId(INTERACTIVE_IDS.EDIT_REGISTRATION) ||
          (isText && ["2", "edit", "update", "edit registration", "மாற்று", "திருத்து"].includes(normalized));
        const wantsMenu = isText && (normalized === "3" || normalized === "4");

        if (wantsMenu) {
          return toOutput(
            buildMainMenuMessage(locale),
            clearFlowChanges("main_menu"),
          );
        }

        if (wantsDetails) {
          const eventStatus = await store.getEventStatus(ALUMNI_MEET_2027_SLUG);
          const eventMeta = {
            ...eventMetaFromStatus(eventStatus),
            eventIsOpen: eventStatus.eventFound && eventStatus.isOpen,
          };
          const refreshed = await refreshManagedRegistration(
            draft,
            phoneE164,
            eventMeta,
            store,
          );
          if (!refreshed.ok) {
            const msg = refreshed.reason === "cancelled"
              ? noLongerEditableNotice(locale)
              : refreshed.reason === "unauthorized"
              ? unauthorizedEditNotice(locale)
              : (locale === "ta"
                ? "உங்கள் பதிவு காணப்படவில்லை."
                : "Your registration could not be found.");
            return toOutput(
              buildMainMenuNavMessage(locale, msg),
              clearFlowChanges("main_menu"),
            );
          }

          return toOutput(
            buildRegistrationDetailsMessage(
              locale,
              formatRegistrationDetailsBody(locale, refreshed.draft, phoneE164),
              { allowEdit: eventMeta.eventIsOpen },
            ),
            setManageFlowChanges("am27_manage_menu", refreshed.draft),
          );
        }

        if (wantsEdit) {
          const eventStatus = await store.getEventStatus(ALUMNI_MEET_2027_SLUG);
          const eventMeta = {
            ...eventMetaFromStatus(eventStatus),
            eventIsOpen: eventStatus.eventFound && eventStatus.isOpen,
          };
          if (!eventMeta.eventIsOpen) {
            const closedMsg = eventClosedMessage(
              locale,
              eventStatus.registrationDeadline,
            );
            const updatedDraft: ManageFlowDraft = {
              ...stripManageProposed(draft),
              ...eventMeta,
            };
            return toOutput(
              buildRegistrationDetailsMessage(
                locale,
                formatRegistrationDetailsBody(
                  locale,
                  updatedDraft,
                  phoneE164,
                  closedMsg,
                ),
                { allowEdit: false },
              ),
              setManageFlowChanges("am27_manage_menu", updatedDraft),
            );
          }

          const refreshed = await refreshManagedRegistration(
            draft,
            phoneE164,
            eventMeta,
            store,
          );
          if (!refreshed.ok) {
            const msg = refreshed.reason === "cancelled"
              ? noLongerEditableNotice(locale)
              : refreshed.reason === "unauthorized"
              ? unauthorizedEditNotice(locale)
              : (locale === "ta"
                ? "உங்கள் பதிவு காணப்படவில்லை."
                : "Your registration could not be found.");
            return toOutput(
              buildMainMenuNavMessage(locale, msg),
              clearFlowChanges("main_menu"),
            );
          }

          const cleanDraft = stripManageProposed(refreshed.draft);
          return toOutput(
            buildEditFieldListMessage(
              locale,
              formatEditFieldPrompt(locale, cleanDraft),
            ),
            setManageFlowChanges("am27_edit_select_field", cleanDraft),
          );
        }

        const prefix = isInteractive
          ? staleSelectionNotice(locale)
          : (locale === "ta"
            ? "தயவுசெய்து கீழே உள்ள விருப்பங்களில் ஒன்றைத் தேர்ந்தெடுக்கவும்."
            : "Please tap one of the options below.");
        return toOutput(
          buildManageRegistrationMenuMessage(
            locale,
            formatManageMenuBody(locale, draft, prefix),
            { allowEdit: draft.eventIsOpen !== false },
          ),
          {},
        );
      }

      case "am27_edit_select_field": {
        const isListAttendance = isInteractive &&
          interactiveReply?.type === "list_reply" &&
          interactiveReply.id === INTERACTIVE_IDS.EDIT_FIELD_ATTENDANCE;
        const isListFamily = isInteractive &&
          interactiveReply?.type === "list_reply" &&
          interactiveReply.id === INTERACTIVE_IDS.EDIT_FIELD_FAMILY;
        const isListTshirt = isInteractive &&
          interactiveReply?.type === "list_reply" &&
          interactiveReply.id === INTERACTIVE_IDS.EDIT_FIELD_TSHIRT;

        if (
          isListAttendance ||
          (isText && ["1", "attendance", "attendance status", "பங்கேற்பு"].includes(normalized))
        ) {
          return toOutput(
            buildAttendanceMessage(
              locale,
              undefined,
              editCancelOptions(locale),
            ),
            setManageFlowChanges("am27_edit_attendance", draft),
          );
        }

        if (
          isListFamily ||
          (isText && ["2", "family", "family members", "குடும்பம்"].includes(normalized))
        ) {
          const switchingFromIndividual =
            draft.currentAttendanceStatus !== "attending_with_family";
          return toOutput(
            buildTextInputFlowMessage(
              locale,
              askEditFamilyCountPrompt(locale, switchingFromIndividual),
              editCancelOptions(locale),
            ),
            setManageFlowChanges("am27_edit_family_count", draft),
          );
        }

        if (
          isListTshirt ||
          (isText && ["3", "tshirt", "t-shirt", "tshirt size", "size", "டி-ஷர்ட்"].includes(normalized))
        ) {
          return toOutput(
            buildTshirtListMessage(
              locale,
              undefined,
              editCancelOptions(locale),
            ),
            setManageFlowChanges("am27_edit_tshirt", draft),
          );
        }

        const prefix = isInteractive
          ? staleSelectionNotice(locale)
          : (locale === "ta"
            ? "தயவுசெய்து மாற்ற வேண்டிய விவரத்தைப் பட்டியலில் இருந்து தேர்ந்தெடுக்கவும்."
            : "Please select a field to update from the list below.");
        return toOutput(
          buildEditFieldListMessage(
            locale,
            `${prefix}\n\n${formatEditFieldPrompt(locale, draft)}`,
          ),
          {},
        );
      }

      case "am27_edit_attendance": {
        if (
          isButtonId(INTERACTIVE_IDS.ATTEND_INDIVIDUAL) ||
          (isText && ["1", "individual", "individually", "alone", "தனியாக"].includes(normalized))
        ) {
          const next: ManageFlowDraft = {
            ...draft,
            proposedAttendanceStatus: "attending_without_family",
            proposedFamilyMemberCount: 0,
          };
          return proceedToTshirtOrConfirm(
            locale,
            next,
            "attending_without_family",
            0,
          );
        }

        if (
          isButtonId(INTERACTIVE_IDS.ATTEND_FAMILY) ||
          (isText && ["2", "family", "with family", "குடும்பத்துடன்"].includes(normalized))
        ) {
          const next: ManageFlowDraft = {
            ...draft,
            proposedAttendanceStatus: "attending_with_family",
          };
          return toOutput(
            buildTextInputFlowMessage(
              locale,
              askEditFamilyCountPrompt(locale, false),
              editCancelOptions(locale),
            ),
            setManageFlowChanges("am27_edit_family_count", next),
          );
        }

        const prefix = isInteractive
          ? staleSelectionNotice(locale)
          : (locale === "ta"
            ? "தயவுசெய்து கீழே உள்ள விருப்பங்களில் ஒன்றைத் தேர்ந்தெடுக்கவும்."
            : "Please choose Attend Individually or Attend With Family below.");
        return toOutput(
          buildAttendanceMessage(locale, prefix, editCancelOptions(locale)),
          {},
        );
      }

      case "am27_edit_family_count": {
        if (isInteractive) {
          return toOutput(
            buildTextInputFlowMessage(
              locale,
              `${staleSelectionNotice(locale)}\n\n${askEditFamilyCountPrompt(locale, false)}`,
              editCancelOptions(locale),
            ),
            {},
          );
        }
        const count = parseFamilyMemberCount(incomingText);
        if (count === null) {
          const msg = locale === "ta"
            ? `தயவுசெய்து 1 முதல் ${MAX_FAMILY_MEMBERS} வரை ஒரு முழு எண்ணை உள்ளிடவும் (உங்களைச் சேர்க்காமல்). தனியாகக் கலந்துகொள்ள மாற்ற, திருத்தம் ரத்து செய்து பங்கேற்பு நிலை → தனியாக என்பதைத் தேர்ந்தெடுக்கவும்.`
            : `Please enter a whole number from 1 to ${MAX_FAMILY_MEMBERS} (excluding yourself). To attend individually with 0 family members, tap Cancel Editing or restart editing and choose Attendance Status → Attend Individually.`;
          return toOutput(
            buildTextInputFlowMessage(locale, msg, editCancelOptions(locale)),
            {},
          );
        }
        const next: ManageFlowDraft = {
          ...draft,
          proposedAttendanceStatus: "attending_with_family",
          proposedFamilyMemberCount: count,
        };
        return proceedToTshirtOrConfirm(
          locale,
          next,
          "attending_with_family",
          count,
        );
      }

      case "am27_edit_tshirt": {
        const size: TshirtSize | null = isInteractive
          ? (
            interactiveReply?.type === "list_reply"
              ? (TSHIRT_ID_TO_SIZE[interactiveReply.id] ?? null)
              : null
          )
          : parseTshirtSize(incomingText);
        if (!size) {
          const prefix = isInteractive
            ? staleSelectionNotice(locale)
            : (locale === "ta"
              ? "தயவுசெய்து சரியான டி-ஷர்ட் அளவைப் பட்டியலில் இருந்து தேர்ந்தெடுக்கவும் (S, M, L, XL, XXL, 3XL)."
              : "Please select a valid T-shirt size from the list (S, M, L, XL, XXL, or 3XL).");
          return toOutput(
            buildTshirtListMessage(locale, prefix, editCancelOptions(locale)),
            {},
          );
        }

        const effectiveAtt: AttendanceStatus =
          draft.proposedAttendanceStatus ??
          draft.currentAttendanceStatus ??
          "attending_without_family";
        const effectiveFam = effectiveAtt === "attending_with_family"
          ? (draft.proposedFamilyMemberCount ?? draft.currentFamilyMemberCount ?? 0)
          : 0;

        if (effectiveAtt === "attending_with_family" && effectiveFam < 1) {
          const next: ManageFlowDraft = {
            ...draft,
            proposedAttendanceStatus: "attending_with_family",
            proposedTshirtSize: size,
          };
          return toOutput(
            buildTextInputFlowMessage(
              locale,
              askEditFamilyCountPrompt(locale, false),
              editCancelOptions(locale),
            ),
            setManageFlowChanges("am27_edit_family_count", next),
          );
        }

        const next: ManageFlowDraft = {
          ...draft,
          proposedAttendanceStatus: effectiveAtt,
          proposedFamilyMemberCount: effectiveFam,
          proposedTshirtSize: size,
        };
        return toOutput(
          buildEditConfirmMessage(
            locale,
            formatEditConfirmBody(locale, next, effectiveAtt, effectiveFam, size),
          ),
          setManageFlowChanges("am27_edit_confirm", next),
        );
      }

      case "am27_edit_confirm": {
        if (
          isButtonId(INTERACTIVE_IDS.RESTART_EDIT) ||
          (isText && ["2", "restart", "மீண்டும்"].includes(normalized))
        ) {
          const cleanDraft = stripManageProposed(draft);
          return toOutput(
            buildEditFieldListMessage(
              locale,
              formatEditFieldPrompt(locale, cleanDraft),
            ),
            setManageFlowChanges("am27_edit_select_field", cleanDraft),
          );
        }

        if (isText && CANCEL_MENU_COMMANDS.has(normalized)) {
          return toOutput(
            buildMainMenuMessage(locale, editCancelledNotice(locale)),
            clearFlowChanges("main_menu"),
          );
        }

        if (
          isButtonId(INTERACTIVE_IDS.CONFIRM_EDIT) ||
          (isText && ["1", "yes", "confirm", "save", "y", "ஆம்", "உறுதி"].includes(normalized))
        ) {
          const proposedAtt: AttendanceStatus =
            draft.proposedAttendanceStatus ??
            draft.currentAttendanceStatus ??
            "attending_without_family";
          const proposedFam = proposedAtt === "attending_with_family"
            ? (draft.proposedFamilyMemberCount ?? draft.currentFamilyMemberCount ?? 0)
            : 0;
          const proposedTshirt = draft.proposedTshirtSize ?? draft.currentTshirtSize;

          if (
            !draft.registrationSource ||
            !draft.registrationId ||
            !draft.rowVersion ||
            !proposedTshirt ||
            (proposedAtt === "attending_with_family" &&
              (proposedFam < 1 || proposedFam > MAX_FAMILY_MEMBERS)) ||
            (proposedAtt === "attending_without_family" && proposedFam !== 0)
          ) {
            return await startRegistrationManagement(
              locale,
              phoneE164,
              claim,
              nowMs,
              store,
            );
          }

          const result = await store.updateEventRegistration({
            eventSlug: ALUMNI_MEET_2027_SLUG,
            conversationId: claim.conversationId,
            phoneE164,
            registrationSource: draft.registrationSource,
            registrationId: draft.registrationId,
            verifiedUserId: draft.registrationSource === "website"
              ? (draft.verifiedUserId ?? null)
              : null,
            expectedRowVersion: draft.rowVersion,
            attendanceStatus: proposedAtt,
            familyMemberCount: proposedFam,
            tshirtSize: proposedTshirt,
          });

          if (result.outcome === "updated") {
            const eventMeta = {
              eventTitle: draft.eventTitle || DEFAULT_EVENT_TITLE,
              eventDate: draft.eventDate,
              eventLocation: draft.eventLocation,
              eventIsOpen: draft.eventIsOpen,
            };
            const updatedDraft: ManageFlowDraft = {
              ...eventMeta,
              registrationSource: result.registrationSource,
              registrationId: result.registrationId ?? draft.registrationId,
              ...(result.registrationCode ?? draft.registrationCode
                ? { registrationCode: result.registrationCode ?? draft.registrationCode }
                : {}),
              ...(draft.verifiedUserId ? { verifiedUserId: draft.verifiedUserId } : {}),
              ...(result.alumniId ?? draft.alumniId
                ? { alumniId: result.alumniId ?? draft.alumniId }
                : {}),
              fullName: result.fullName ?? draft.fullName,
              department: result.department ?? draft.department,
              passOutYear: result.passOutYear ?? draft.passOutYear,
              currentAttendanceStatus: result.attendanceStatus ?? proposedAtt,
              currentFamilyMemberCount: result.familyMemberCount ?? proposedFam,
              currentTotalParticipants: result.totalParticipants ?? (1 + proposedFam),
              currentTshirtSize: result.tshirtSize ?? proposedTshirt,
              rowVersion: result.rowVersion ?? draft.rowVersion + 1,
              createdAt: result.createdAt ?? draft.createdAt,
              updatedAt: result.updatedAt ?? draft.updatedAt,
            };

            const header = locale === "ta"
              ? "✅ உங்கள் Grand Trio Festival & ALUMNI MEET 2027 பதிவு மாற்றங்கள் சேமிக்கப்பட்டன!"
              : "✅ Your Grand Trio Festival & ALUMNI MEET 2027 registration has been updated!";
            return toOutput(
              buildMainMenuNavMessage(
                locale,
                formatRegistrationDetailsBody(locale, updatedDraft, phoneE164, header),
              ),
              clearFlowChanges("main_menu"),
            );
          }

          if (result.outcome === "concurrency_conflict") {
            const refreshedDraft: ManageFlowDraft = {
              eventTitle: draft.eventTitle || DEFAULT_EVENT_TITLE,
              eventDate: draft.eventDate,
              eventLocation: draft.eventLocation,
              eventIsOpen: draft.eventIsOpen,
              registrationSource: result.registrationSource,
              registrationId: result.registrationId ?? draft.registrationId,
              ...(result.registrationCode ?? draft.registrationCode
                ? { registrationCode: result.registrationCode ?? draft.registrationCode }
                : {}),
              ...(draft.verifiedUserId ? { verifiedUserId: draft.verifiedUserId } : {}),
              ...(result.alumniId ?? draft.alumniId
                ? { alumniId: result.alumniId ?? draft.alumniId }
                : {}),
              fullName: result.fullName ?? draft.fullName,
              department: result.department ?? draft.department,
              passOutYear: result.passOutYear ?? draft.passOutYear,
              ...(result.attendanceStatus
                ? { currentAttendanceStatus: result.attendanceStatus }
                : draft.currentAttendanceStatus
                ? { currentAttendanceStatus: draft.currentAttendanceStatus }
                : {}),
              currentFamilyMemberCount: result.familyMemberCount ??
                draft.currentFamilyMemberCount ?? 0,
              currentTotalParticipants: result.totalParticipants ??
                draft.currentTotalParticipants ?? 1,
              ...(result.tshirtSize
                ? { currentTshirtSize: result.tshirtSize }
                : draft.currentTshirtSize
                ? { currentTshirtSize: draft.currentTshirtSize }
                : {}),
              rowVersion: result.rowVersion ?? draft.rowVersion,
              createdAt: result.createdAt ?? draft.createdAt,
              updatedAt: result.updatedAt ?? draft.updatedAt,
            };

            return toOutput(
              buildRegistrationDetailsMessage(
                locale,
                formatRegistrationDetailsBody(
                  locale,
                  refreshedDraft,
                  phoneE164,
                  concurrencyConflictNotice(locale),
                ),
                { allowEdit: true },
              ),
              setManageFlowChanges("am27_manage_menu", refreshedDraft),
            );
          }

          if (result.outcome === "event_closed") {
            return toOutput(
              buildMainMenuNavMessage(locale, eventClosedMessage(locale, null)),
              clearFlowChanges("main_menu"),
            );
          }

          if (result.outcome === "registration_cancelled") {
            return toOutput(
              buildMainMenuNavMessage(locale, noLongerEditableNotice(locale)),
              clearFlowChanges("main_menu"),
            );
          }

          if (result.outcome === "unauthorized") {
            return toOutput(
              buildMainMenuNavMessage(locale, unauthorizedEditNotice(locale)),
              clearFlowChanges("main_menu"),
            );
          }

          return toOutput(
            buildMainMenuNavMessage(locale, noLongerEditableNotice(locale)),
            clearFlowChanges("main_menu"),
          );
        }

        const proposedAtt: AttendanceStatus =
          draft.proposedAttendanceStatus ??
          draft.currentAttendanceStatus ??
          "attending_without_family";
        const proposedFam = proposedAtt === "attending_with_family"
          ? (draft.proposedFamilyMemberCount ?? draft.currentFamilyMemberCount ?? 0)
          : 0;
        const proposedTshirt = draft.proposedTshirtSize ?? draft.currentTshirtSize ?? "M";
        const prefix = isInteractive
          ? staleSelectionNotice(locale)
          : (locale === "ta"
            ? "தயவுசெய்து உறுதிசெய்து சேமி, மீண்டும் திருத்து, அல்லது திருத்தம் ரத்து என்பதைத் தேர்ந்தெடுக்கவும்."
            : "Please tap Confirm & Save, Restart Editing, or Cancel Editing.");
        return toOutput(
          buildEditConfirmMessage(
            locale,
            `${prefix}\n\n${formatEditConfirmBody(locale, draft, proposedAtt, proposedFam, proposedTshirt)}`,
          ),
          {},
        );
      }

      default:
        return toOutput(
          buildMainMenuMessage(locale),
          clearFlowChanges("main_menu"),
        );
    }
  }

  // Main menu handling.
  if (
    isButtonId(INTERACTIVE_IDS.EVENT_REGISTER) ||
    (isText && ["1", "register", "பதிவு"].includes(normalized))
  ) {
    return await startAlumniMeetRegistration(locale, phoneE164, claim, nowMs, store);
  }

  if (
    isButtonId(INTERACTIVE_IDS.EVENT_STATUS) ||
    (isText && ["2", "status", "my registration", "எனது பதிவு", "நிலை"].includes(normalized))
  ) {
    return await startRegistrationManagement(
      locale,
      phoneE164,
      claim,
      nowMs,
      store,
    );
  }

  if (
    isButtonId(INTERACTIVE_IDS.CHANGE_LANGUAGE) ||
    (isText && ["3", "lang", "language", "மொழி"].includes(normalized))
  ) {
    return toOutput(
      buildLanguagePromptMessage({ allowMainMenu: true, locale }),
      clearFlowChanges("change_language"),
    );
  }

  const prefix = isInteractive
    ? staleSelectionNotice(locale)
    : (locale === "ta"
      ? "தயவுசெய்து கீழே உள்ள விருப்பங்களில் ஒன்றைத் தேர்ந்தெடுக்கவும், அல்லது முதன்மை மெனுவுக்கு MENU என அனுப்பவும்."
      : "Please tap one of the options below, or reply MENU to see the menu again.");
  return toOutput(
    buildMainMenuMessage(locale, prefix),
    clearFlowChanges("main_menu"),
  );
}
