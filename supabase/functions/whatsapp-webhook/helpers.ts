export type Locale = "en" | "ta";

export type DeliveryStatus = "sent" | "delivered" | "read" | "failed";

export const ALLOWED_DELIVERY_STATUSES: readonly DeliveryStatus[] = [
  "sent",
  "delivered",
  "read",
  "failed",
];

const DELIVERY_STATUS_SET = new Set<string>(ALLOWED_DELIVERY_STATUSES);

export const ALUMNI_MEET_2027_SLUG = "alumni-meet-2027";
export const ALUMNI_MEET_2027_FLOW = "alumni_meet_2027";
export const ALUMNI_MEET_2027_MANAGE_FLOW = "alumni_meet_2027_manage";
export const DEFAULT_WHATSAPP_DEPARTMENT = "Tool and Die";

export type RegistrationSource = "whatsapp" | "website";

export const TSHIRT_SIZES = ["S", "M", "L", "XL", "XXL", "3XL"] as const;
export type TshirtSize = (typeof TSHIRT_SIZES)[number];

export const MAX_FAMILY_MEMBERS = 20;
export const MIN_PASS_OUT_YEAR = 1950;
export const MAX_PASS_OUT_YEAR = 2027;
export const MAX_VERIFY_ATTEMPTS = 2;
export const VERIFY_LOCKOUT_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_FLOW_TTL_MS = 24 * 60 * 60 * 1000;

export type AttendanceStatus =
  | "attending_without_family"
  | "attending_with_family";

export type WhatsAppRegistrantType = "matched_alumni" | "non_alumni";

export type WhatsAppMatchStatus =
  | "none"
  | "phone_and_year_matched"
  | "ambiguous_phone_match"
  | "match_declined"
  | "verification_failed";

export type ConversationChanges = {
  preferred_language?: Locale;
  current_step?: string;
  status?: "active";
  current_flow?: string | null;
  update_flow?: boolean;
  flow_data?: Record<string, unknown>;
  update_flow_data?: boolean;
  update_alumni_verify?: boolean;
  alumni_verify_failed_count?: number;
  alumni_verify_locked_until?: string | null;
};

export function normalizeCommand(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

export function parseLanguageChoice(value: string): Locale | null {
  const normalized = normalizeCommand(value);
  if (["1", "en", "english"].includes(normalized)) return "en";
  if (["2", "ta", "tamil", "தமிழ்"].includes(normalized)) return "ta";
  return null;
}

export function parseTshirtSize(value: string): TshirtSize | null {
  const normalized = normalizeCommand(value).toUpperCase();
  const byNumber: Record<string, TshirtSize> = {
    "1": "S",
    "2": "M",
    "3": "L",
    "4": "XL",
    "5": "XXL",
    "6": "3XL",
  };
  if (byNumber[normalized]) return byNumber[normalized];
  if ((TSHIRT_SIZES as readonly string[]).includes(normalized)) {
    return normalized as TshirtSize;
  }
  return null;
}

export function parseFamilyMemberCount(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const count = Number(trimmed);
  if (!Number.isSafeInteger(count)) return null;
  return count >= 1 && count <= MAX_FAMILY_MEMBERS ? count : null;
}

export function parsePassOutYear(value: string): string | null {
  const trimmed = value.trim();
  if (!/^\d{4}$/.test(trimmed)) return null;
  const year = Number(trimmed);
  if (year < MIN_PASS_OUT_YEAR || year > MAX_PASS_OUT_YEAR) return null;
  return trimmed;
}

export function sanitizeTextInput(
  value: string,
  minLen: number,
  maxLen: number,
  requireLetter: boolean,
): string | null {
  const cleaned = value.trim().replace(/\s+/g, " ");
  if (cleaned.length < minLen || cleaned.length > maxLen) return null;
  const pattern = requireLetter ? /\p{L}/u : /[\p{L}\p{N}]/u;
  if (!pattern.test(cleaned)) return null;
  return cleaned;
}

export function isValidE164(value: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(value);
}

export function languagePrompt(): string {
  return [
    "Vanakkam! Welcome to the DTEAA Alumni Association WhatsApp assistant.",
    "வணக்கம்! DTEAA முன்னாள் மாணவர் சங்க WhatsApp உதவியாளருக்கு வரவேற்கிறோம்.",
    "",
    "Please choose your language / உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்:",
    "1. English",
    "2. தமிழ்",
  ].join("\n");
}

export function mainMenu(locale: Locale): string {
  if (locale === "ta") {
    return [
      "வணக்கம்! DTEAA WhatsApp உதவியாளருக்கு வரவேற்கிறோம்.",
      "",
      "🎉 Grand Trio Festival & ALUMNI MEET 2027",
      "📅 17 ஜனவரி 2027 (ஞாயிறு)",
      "📍 Institute of Tool Engineering, Dindigul",
      "",
      "1. Grand Trio Festival & ALUMNI MEET 2027-க்கு பதிவு செய்ய",
      "2. எனது பதிவை பார்க்க",
      "3. மொழியை மாற்ற (English / தமிழ்)",
      "",
      "எப்போது வேண்டுமானாலும் முதன்மை மெனுவுக்குத் திரும்ப MENU என அனுப்பவும்.",
    ].join("\n");
  }

  return [
    "Vanakkam! Welcome to the DTEAA WhatsApp assistant.",
    "",
    "🎉 Grand Trio Festival & ALUMNI MEET 2027",
    "📅 17 January 2027 (Sunday)",
    "📍 Institute of Tool Engineering, Dindigul",
    "",
    "1. Register for Grand Trio Festival & ALUMNI MEET 2027",
    "2. View my registration",
    "3. Change language (English / தமிழ்)",
    "",
    "Reply MENU at any time to return here.",
  ].join("\n");
}

export function phaseOneOptionReply(locale: Locale, option: string): string {
  if (locale === "ta") {
    const messages: Record<string, string> = {
      "1": "முன்னாள் மாணவர் பதிவு வசதி அடுத்த கட்டத்தில் செயல்படுத்தப்படும். தற்போது MENU என அனுப்பி முதன்மை மெனுவுக்குத் திரும்பலாம்.",
      "2": "Grand Trio Festival & ALUMNI MEET 2027 பதிவு வசதி அடுத்த கட்டத்தில் செயல்படுத்தப்படும். தற்போது MENU என அனுப்பி முதன்மை மெனுவுக்குத் திரும்பலாம்.",
      "3": "விவரங்களைப் புதுப்பிக்கும் வசதி அடுத்த கட்டத்தில் செயல்படுத்தப்படும். தற்போது MENU என அனுப்பி முதன்மை மெனுவுக்குத் திரும்பலாம்.",
      "4": "தன்னார்வலர் உதவி வசதி அடுத்த கட்டத்தில் செயல்படுத்தப்படும். தயவுசெய்து DTEAA இணையதளத்தின் மூலம் சங்கத்தைத் தொடர்புகொள்ளவும்.",
      "5": "பொதுவான கேள்விகளுக்கான உதவி அடுத்த கட்டத்தில் சேர்க்கப்படும். தற்போது MENU என அனுப்பவும்.",
    };
    return messages[option] ?? "தயவுசெய்து 1 முதல் 5 வரை உள்ள விருப்பங்களில் ஒன்றைத் தேர்ந்தெடுக்கவும்.";
  }

  const messages: Record<string, string> = {
    "1": "Alumni registration will be enabled in the next phase. Reply MENU to return to the main menu.",
    "2": "Grand Trio Festival & ALUMNI MEET 2027 registration will be enabled in the next phase. Reply MENU to return to the main menu.",
    "3": "Profile updates will be enabled in the next phase. Reply MENU to return to the main menu.",
    "4": "Volunteer handoff will be enabled in the next phase. For now, please contact the association through the DTEAA website.",
    "5": "The FAQ assistant will be enabled in a later phase. Reply MENU to return to the main menu.",
  };
  return messages[option] ?? "Please choose an option from 1 to 5, or reply MENU.";
}

export function unsupportedMessageReply(locale: Locale): string {
  return locale === "ta"
    ? "தற்போது உரைச் செய்திகள் மற்றும் மெனு / பொத்தான் தேர்வுகளை மட்டுமே கையாள முடியும். தயவுசெய்து உங்கள் செய்தியை எழுத்தாக அனுப்பவும் அல்லது MENU என அனுப்பவும்."
    : "For now, I can process text messages and menu/button selections only. Please type your message or reply MENU.";
}

export function fallbackReply(locale: Locale): string {
  return locale === "ta"
    ? "உங்கள் செய்தியைப் புரிந்துகொள்ள முடியவில்லை. தயவுசெய்து MENU என அனுப்பி ஒரு விருப்பத்தைத் தேர்ந்தெடுக்கவும்."
    : "I couldn't understand that message. Please reply MENU and choose an option.";
}

export function computePhaseOneReply(
  preferredLanguage: Locale | null,
  messageType: string | undefined,
  textBody: string | undefined,
): { reply: string; conversationChanges: ConversationChanges } {
  const isText = messageType === "text" && typeof textBody === "string";
  const incomingText = isText ? textBody.trim() : "";
  const normalized = normalizeCommand(incomingText);

  if (!isText) {
    return {
      reply: unsupportedMessageReply(preferredLanguage ?? "en"),
      conversationChanges: {},
    };
  }

  if (!preferredLanguage) {
    const selectedLocale = parseLanguageChoice(incomingText);
    if (!selectedLocale) {
      return {
        reply: languagePrompt(),
        conversationChanges: { current_step: "choose_language" },
      };
    }

    return {
      reply: mainMenu(selectedLocale),
      conversationChanges: {
        preferred_language: selectedLocale,
        current_step: "main_menu",
        status: "active",
      },
    };
  }

  if (
    ["menu", "start", "0", "hi", "hello", "vanakkam", "வணக்கம்"].includes(normalized)
  ) {
    return {
      reply: mainMenu(preferredLanguage),
      conversationChanges: {
        current_step: "main_menu",
        status: "active",
      },
    };
  }

  if (/^[1-5]$/.test(normalized)) {
    return {
      reply: phaseOneOptionReply(preferredLanguage, normalized),
      conversationChanges: {
        current_step: "main_menu",
        status: "active",
      },
    };
  }

  return {
    reply: fallbackReply(preferredLanguage),
    conversationChanges: {},
  };
}

export function isAllowedDeliveryStatus(value: unknown): value is DeliveryStatus {
  return typeof value === "string" && DELIVERY_STATUS_SET.has(value);
}

export function isValidDeliveryStatusTransition(
  current: DeliveryStatus | null,
  next: DeliveryStatus,
): boolean {
  if (!isAllowedDeliveryStatus(next)) return false;
  if (current === null) return true;
  if (current === "sent") {
    return next === "delivered" || next === "read" || next === "failed";
  }
  if (current === "delivered") {
    return next === "read";
  }
  return false;
}

export function isRetryableGraphStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

export function calculateBackoffSeconds(
  attemptCount: number,
  baseSeconds = 30,
  maxSeconds = 3600,
): number {
  const safeBase = Math.max(1, Math.min(300, Math.floor(baseSeconds)));
  const exponent = Math.min(10, Math.max(0, Math.floor(attemptCount) - 1));
  return Math.min(maxSeconds, safeBase * (2 ** exponent));
}

export function parseMetaTimestamp(raw: string | number | undefined): string | null {
  if (raw === undefined || raw === null) return null;
  const numeric = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  // Meta sends Unix timestamps in seconds.
  const date = new Date(numeric * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoded));
  return bytesToHex(digest);
}

export async function constantTimeTokenEqual(
  supplied: string | null,
  expected: string,
): Promise<boolean> {
  if (!supplied || !expected) return false;
  const [suppliedHash, expectedHash] = await Promise.all([
    sha256Hex(supplied),
    sha256Hex(expected),
  ]);
  return constantTimeEqual(suppliedHash, expectedHash);
}

export async function verifyMetaSignature(
  rawBody: Uint8Array | string,
  headerValue: string | null,
  appSecret: string,
): Promise<boolean> {
  if (!headerValue?.startsWith("sha256=") || !appSecret) return false;

  const suppliedDigest = headerValue.slice("sha256=".length).toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(suppliedDigest)) return false;

  const rawBytes = typeof rawBody === "string"
    ? new TextEncoder().encode(rawBody)
    : rawBody;
  const bodyBuffer = rawBytes.buffer.slice(
    rawBytes.byteOffset,
    rawBytes.byteOffset + rawBytes.byteLength,
  ) as ArrayBuffer;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, bodyBuffer),
  );
  return constantTimeEqual(bytesToHex(digest), suppliedDigest);
}

export async function readRequestBodyWithLimit(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; reason: "too_large" }> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return { ok: false, reason: "too_large" };
    }
  }

  if (!request.body) {
    return { ok: true, bytes: new Uint8Array(0) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes: combined };
}

export type SafeDbErrorDiagnostics = {
  operation: string;
  code: string;
  constraint?: string;
  relation?: string;
  column?: string;
};

export type PostgrestLikeError = {
  code?: unknown;
  message?: unknown;
  details?: unknown;
  constraint?: unknown;
} | null | undefined;

const SAFE_IDENT_RE = /^[a-zA-Z0-9_]+$/;
const MESSAGE_CONSTRAINT_RE = /constraint "([a-zA-Z0-9_]+)"/;
const MESSAGE_RELATION_RE = /relation "([a-zA-Z0-9_]+)"/;
const MESSAGE_COLUMN_RE = /column "([a-zA-Z0-9_]+)"/;

export function extractSafeDbErrorDiagnostics(
  operation: string,
  error: PostgrestLikeError,
): SafeDbErrorDiagnostics {
  const safeOp = SAFE_IDENT_RE.test(operation) ? operation : "unknown_operation";
  if (!error) {
    return { operation: safeOp, code: "empty_result" };
  }

  const rawCode = typeof error.code === "string" ? error.code : "";
  const code = SAFE_IDENT_RE.test(rawCode) ? rawCode : "unknown";
  const diag: SafeDbErrorDiagnostics = { operation: safeOp, code };

  const message = typeof error.message === "string" ? error.message : "";
  const rawConstraint = typeof error.constraint === "string" ? error.constraint : "";
  if (SAFE_IDENT_RE.test(rawConstraint)) {
    diag.constraint = rawConstraint;
  } else {
    const match = MESSAGE_CONSTRAINT_RE.exec(message);
    if (match) diag.constraint = match[1];
  }

  const relMatch = MESSAGE_RELATION_RE.exec(message);
  if (relMatch) diag.relation = relMatch[1];

  const colMatch = MESSAGE_COLUMN_RE.exec(message);
  if (colMatch) diag.column = colMatch[1];

  return diag;
}

export function formatSafeDbErrorCode(diag: SafeDbErrorDiagnostics): string {
  const parts = [diag.operation, diag.code];
  if (diag.constraint) parts.push(diag.constraint);
  return parts.join(":").slice(0, 120);
}
