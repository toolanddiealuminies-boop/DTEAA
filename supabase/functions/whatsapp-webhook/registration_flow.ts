import {
  ALUMNI_MEET_2027_FLOW,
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
  type TshirtSize,
  type WhatsAppMatchStatus,
  type WhatsAppRegistrantType,
} from "./helpers.ts";
import {
  INTERACTIVE_IDS,
  TSHIRT_ID_TO_SIZE,
  buildAttendanceMessage,
  buildConfirmProfileMessage,
  buildLanguagePromptMessage,
  buildMainMenuMessage,
  buildMainMenuNavMessage,
  buildNotRegisteredStatusMessage,
  buildSummaryMessage,
  buildTextInputFlowMessage,
  buildTextReply,
  buildTshirtListMessage,
  buildVerifyAlumniMessage,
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

const DEFAULT_EVENT_TITLE = "ALUMNI MEET 2027";
const DEFAULT_EVENT_DATE_EN = "17 January 2027 (Sunday)";
const DEFAULT_EVENT_DATE_TA = "17 ஜனவரி 2027 (ஞாயிறு)";
const DEFAULT_EVENT_LOCATION = "Sentha Mahal, Dindigul, Tamil Nadu";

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
    ? "இந்த WhatsApp எண்ணில் / சுயவிவரத்தில் ஏற்கனவே ALUMNI MEET 2027-க்கு பதிவு செய்யப்பட்டுள்ளது."
    : "You are already registered for ALUMNI MEET 2027.";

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
        ? "மாற்றங்கள் தேவைப்பட்டால் DTEAA நிர்வாகியைத் தொடர்புகொள்ளவும்."
        : "Please contact DTEAA organizers if you need changes.",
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
      "இந்த முன்னாள் மாணவர் சுயவிவரம் ஏற்கனவே வேறொரு WhatsApp எண் மூலம் ALUMNI MEET 2027-க்கு பதிவு செய்யப்பட்டுள்ளது.",
      "மாற்றங்கள் அல்லது உதவி தேவைப்பட்டால் DTEAA நிர்வாகியைத் தொடர்புகொள்ளவும்.",
    ].join("\n");
  }
  return [
    "This alumni profile is already registered for ALUMNI MEET 2027 via WhatsApp.",
    "For privacy, registration details linked to another phone number are not shown here. Please contact DTEAA organizers if you need help.",
  ].join("\n");
}

function webAlreadyRegisteredMessage(locale: Locale): string {
  if (locale === "ta") {
    return [
      "நீங்கள் ஏற்கனவே DTEAA இணையதளம் மூலம் ALUMNI MEET 2027-க்கு பதிவு செய்துள்ளீர்கள்.",
      "உங்கள் பதிவைப் பார்க்க அல்லது மாற்ற DTEAA இணையதளத்தில் உள்நுழையவும்.",
    ].join("\n");
  }
  return [
    "You are already registered for ALUMNI MEET 2027 through the DTEAA website.",
    "Please sign in to the DTEAA website to view or update your registration.",
  ].join("\n");
}

function eventClosedMessage(locale: Locale, deadline: string | null): string {
  const formattedDeadline = formatDeadlineForLocale(deadline, locale);
  if (locale === "ta") {
    return formattedDeadline
      ? `மன்னிக்கவும், ALUMNI MEET 2027 பதிவு ${formattedDeadline} அன்று முடிவடைந்தது.`
      : "மன்னிக்கவும், ALUMNI MEET 2027 பதிவு தற்போது திறந்திருக்கவில்லை.";
  }
  return formattedDeadline
    ? `Sorry, ALUMNI MEET 2027 registration closed on ${formattedDeadline}.`
    : "Sorry, registration for ALUMNI MEET 2027 is not open right now.";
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
      "உங்கள் ALUMNI MEET 2027 பதிவு சுருக்கம்:",
      "",
      ...lines,
    ].join("\n");
  }
  return [
    "Please review your ALUMNI MEET 2027 registration summary:",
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
      buildMainMenuNavMessage(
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
      ? "ALUMNI MEET 2027 பதிவுக்கு வரவேற்கிறோம்! உங்கள் விவரங்களைத் தனியாக உள்ளிட்டு நிகழ்வுக்குப் பதிவு செய்யலாம்."
      : "Welcome to ALUMNI MEET 2027 registration! Please enter your details manually to register.";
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
    ? "ALUMNI MEET 2027 பதிவுக்கு வரவேற்கிறோம்! முன்னாள் மாணவர் உறுப்பினர் பதிவு கட்டாயமில்லை."
    : "Welcome to ALUMNI MEET 2027 registration! Alumni membership is not required to register.";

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
    claim.currentFlow === ALUMNI_MEET_2027_FLOW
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

  // Check active ALUMNI MEET 2027 flow.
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
            : "No problem! Let's register you manually for ALUMNI MEET 2027.";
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
              buildMainMenuNavMessage(locale, webAlreadyRegisteredMessage(locale)),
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
                "🎉 உங்கள் ALUMNI MEET 2027 பதிவு உறுதிசெய்யப்பட்டது!",
                "",
                ...summaryLines,
                "",
                `📅 ${eventDate}`,
                `📍 ${eventLocation}`,
                "",
                "உங்களை நிகழ்வில் சந்திப்போம்!",
              ].join("\n")
              : [
                "🎉 Your ALUMNI MEET 2027 registration is confirmed!",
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
              buildMainMenuNavMessage(locale, webAlreadyRegisteredMessage(locale)),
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
    const existing = await store.getRegistrationByPhone(
      ALUMNI_MEET_2027_SLUG,
      phoneE164,
    );
    if (!existing) {
      const msg = locale === "ta"
        ? "இந்த WhatsApp எண்ணில் ALUMNI MEET 2027 பதிவு எதுவும் இல்லை."
        : "No ALUMNI MEET 2027 WhatsApp registration was found for this number.";
      return toOutput(
        buildNotRegisteredStatusMessage(locale, msg),
        clearFlowChanges("main_menu"),
      );
    }
    return toOutput(
      buildMainMenuNavMessage(
        locale,
        existingRegistrationMessage(locale, existing, phoneE164, DEFAULT_EVENT_TITLE),
      ),
      clearFlowChanges("main_menu"),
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
