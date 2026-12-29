import {
  bytesToHex,
  calculateBackoffSeconds,
  constantTimeTokenEqual,
  extractSafeDbErrorDiagnostics,
  formatSafeDbErrorCode,
  isAllowedDeliveryStatus,
  isRetryableGraphStatus,
  isValidDeliveryStatusTransition,
  isValidE164,
  mainMenu,
  parseFamilyMemberCount,
  parseLanguageChoice,
  parseMetaTimestamp,
  parsePassOutYear,
  parseTshirtSize,
  phaseOneOptionReply,
  readRequestBodyWithLimit,
  sanitizeTextInput,
  verifyMetaSignature,
} from "./helpers.ts";

async function signBytes(bytes: Uint8Array, secret: string): Promise<string> {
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

Deno.test("language choice accepts English and Tamil", () => {
  if (parseLanguageChoice("1") !== "en") throw new Error("Expected English for 1");
  if (parseLanguageChoice("ENGLISH") !== "en") throw new Error("Expected English alias");
  if (parseLanguageChoice("2") !== "ta") throw new Error("Expected Tamil for 2");
  if (parseLanguageChoice("தமிழ்") !== "ta") throw new Error("Expected Tamil alias");
  if (parseLanguageChoice("hello") !== null) throw new Error("Unexpected language match");
});

Deno.test("E.164 validation rejects malformed numbers", () => {
  if (!isValidE164("+919876543210")) throw new Error("Expected valid Indian number");
  if (isValidE164("9876543210")) throw new Error("Expected missing country code to fail");
  if (isValidE164("+0123456789")) throw new Error("Expected leading zero country code to fail");
});

Deno.test("menus and phase-one responses are localized", () => {
  if (!mainMenu("en").includes("Register for ALUMNI MEET 2027")) throw new Error("Missing English ALUMNI MEET 2027 menu");
  if (!mainMenu("en").includes("View my registration")) throw new Error("Missing English status option");
  if (!mainMenu("en").includes("Change language")) throw new Error("Missing English language option");
  if (!mainMenu("ta").includes("ALUMNI MEET 2027-க்கு பதிவு செய்ய")) throw new Error("Missing Tamil ALUMNI MEET 2027 menu");
  if (!mainMenu("ta").includes("எனது பதிவை பார்க்க")) throw new Error("Missing Tamil status option");
  if (!mainMenu("ta").includes("மொழியை மாற்ற")) throw new Error("Missing Tamil language option");
  if (!phaseOneOptionReply("en", "1").includes("next phase")) throw new Error("Unexpected English response");
  if (!phaseOneOptionReply("ta", "1").includes("அடுத்த கட்டத்தில்")) throw new Error("Unexpected Tamil response");
});

Deno.test("Phase 2 parsers validate T-shirt sizes, family counts, pass-out years, and text", () => {
  if (parseTshirtSize("1") !== "S") throw new Error("Expected S for 1");
  if (parseTshirtSize("6") !== "3XL") throw new Error("Expected 3XL for 6");
  if (parseTshirtSize("xxl") !== "XXL") throw new Error("Expected XXL case-insensitive");
  if (parseTshirtSize("3xl") !== "3XL") throw new Error("Expected 3XL case-insensitive");
  if (parseTshirtSize("7") !== null) throw new Error("Expected null for 7");
  if (parseTshirtSize("XS") !== null) throw new Error("Expected null for unsupported XS");

  if (parseFamilyMemberCount("1") !== 1) throw new Error("Expected 1");
  if (parseFamilyMemberCount("20") !== 20) throw new Error("Expected 20");
  if (parseFamilyMemberCount("0") !== null) throw new Error("Expected null for 0");
  if (parseFamilyMemberCount("21") !== null) throw new Error("Expected null for 21");
  if (parseFamilyMemberCount("-2") !== null) throw new Error("Expected null for negative");
  if (parseFamilyMemberCount("2.5") !== null) throw new Error("Expected null for decimal");
  if (parseFamilyMemberCount("two") !== null) throw new Error("Expected null for non-numeric");

  if (parsePassOutYear("1950") !== "1950") throw new Error("Expected 1950 valid");
  if (parsePassOutYear("2027") !== "2027") throw new Error("Expected 2027 valid");
  if (parsePassOutYear("1949") !== null) throw new Error("Expected 1949 invalid");
  if (parsePassOutYear("2028") !== null) throw new Error("Expected 2028 invalid");
  if (parsePassOutYear("12") !== null) throw new Error("Expected 2-digit invalid");

  if (sanitizeTextInput("  Arun   Kumar  ", 2, 120, true) !== "Arun Kumar") {
    throw new Error("Expected whitespace collapse for English name");
  }
  if (sanitizeTextInput("அருண் குமார்", 2, 120, true) !== "அருண் குமார்") {
    throw new Error("Expected Tamil name to pass validation");
  }
  if (sanitizeTextInput("12345", 2, 120, true) !== null) {
    throw new Error("Expected digits-only name to fail");
  }
  if (sanitizeTextInput("A", 2, 120, true) !== null) {
    throw new Error("Expected 1-char name to fail");
  }
  if (sanitizeTextInput("Tool & Die", 1, 100, false) !== "Tool & Die") {
    throw new Error("Expected department to pass");
  }
});

Deno.test("Meta HMAC signature verification accepts valid signature only", async () => {
  const body = JSON.stringify({ object: "whatsapp_business_account" });
  const secret = "unit-test-app-secret";
  const sig = await signBytes(new TextEncoder().encode(body), secret);
  if (!await verifyMetaSignature(body, sig, secret)) {
    throw new Error("Valid signature was rejected");
  }
  if (await verifyMetaSignature(body, "sha256=" + "0".repeat(64), secret)) {
    throw new Error("Invalid signature was accepted");
  }
});

Deno.test("Meta HMAC signature verification works on raw UTF-8 bytes including Tamil", async () => {
  const bytes = new TextEncoder().encode(JSON.stringify({ text: "வணக்கம்" }));
  const secret = "raw-bytes-secret";
  const sig = await signBytes(bytes, secret);
  if (!await verifyMetaSignature(bytes, sig, secret)) {
    throw new Error("Valid raw-byte Tamil signature was rejected");
  }

  const tampered = new Uint8Array(bytes);
  tampered[tampered.length - 1] ^= 0x01;
  if (await verifyMetaSignature(tampered, sig, secret)) {
    throw new Error("Tampered raw-byte payload was accepted");
  }

  // Non-UTF-8 raw bytes must still verify against the exact signature.
  const nonUtf8 = new Uint8Array([0xff, 0xfe, 0x01, 0x02]);
  const nonUtf8Sig = await signBytes(nonUtf8, secret);
  if (!await verifyMetaSignature(nonUtf8, nonUtf8Sig, secret)) {
    throw new Error("Valid non-UTF-8 raw-byte signature was rejected");
  }
});

Deno.test("constant-time token equality handles matches, mismatches, and lengths", async () => {
  if (!await constantTimeTokenEqual("verify-token-abc", "verify-token-abc")) {
    throw new Error("Matching token rejected");
  }
  if (await constantTimeTokenEqual("verify-token-abd", "verify-token-abc")) {
    throw new Error("Mismatched token accepted");
  }
  if (await constantTimeTokenEqual("short", "much-longer-token")) {
    throw new Error("Different-length token accepted");
  }
  if (await constantTimeTokenEqual(null, "verify-token-abc")) {
    throw new Error("Null token accepted");
  }
});

Deno.test("delivery status allowlist and monotonic transition matrix", () => {
  for (const allowed of ["sent", "delivered", "read", "failed"]) {
    if (!isAllowedDeliveryStatus(allowed)) {
      throw new Error(`Expected ${allowed} to be allowed`);
    }
  }
  for (const invalid of ["deleted", "queued", "", null, 123]) {
    if (isAllowedDeliveryStatus(invalid)) {
      throw new Error(`Expected ${String(invalid)} to be rejected`);
    }
  }

  const cases: Array<[null | "sent" | "delivered" | "read" | "failed", "sent" | "delivered" | "read" | "failed", boolean]> = [
    [null, "sent", true],
    [null, "delivered", true],
    [null, "read", true],
    [null, "failed", true],
    ["sent", "sent", false],
    ["sent", "delivered", true],
    ["sent", "read", true],
    ["sent", "failed", true],
    ["delivered", "sent", false],
    ["delivered", "delivered", false],
    ["delivered", "read", true],
    ["delivered", "failed", false],
    ["read", "sent", false],
    ["read", "delivered", false],
    ["read", "read", false],
    ["read", "failed", false],
    ["failed", "sent", false],
    ["failed", "delivered", false],
    ["failed", "read", false],
    ["failed", "failed", false],
  ];

  for (const [current, next, expected] of cases) {
    const actual = isValidDeliveryStatusTransition(current, next);
    if (actual !== expected) {
      throw new Error(`Transition ${String(current)} -> ${next}: expected ${expected}, got ${actual}`);
    }
  }
});

Deno.test("retryable HTTP classification and exponential backoff bounds", () => {
  if (!isRetryableGraphStatus(408)) throw new Error("408 should be retryable");
  if (!isRetryableGraphStatus(429)) throw new Error("429 should be retryable");
  if (!isRetryableGraphStatus(500)) throw new Error("500 should be retryable");
  if (!isRetryableGraphStatus(503)) throw new Error("503 should be retryable");
  if (isRetryableGraphStatus(400)) throw new Error("400 should not be retryable");
  if (isRetryableGraphStatus(401)) throw new Error("401 should not be retryable");
  if (isRetryableGraphStatus(404)) throw new Error("404 should not be retryable");

  if (calculateBackoffSeconds(1, 30) !== 30) throw new Error("Attempt 1 backoff mismatch");
  if (calculateBackoffSeconds(2, 30) !== 60) throw new Error("Attempt 2 backoff mismatch");
  if (calculateBackoffSeconds(3, 30) !== 120) throw new Error("Attempt 3 backoff mismatch");
  if (calculateBackoffSeconds(12, 30, 3600) !== 3600) throw new Error("Backoff cap failed");
});

Deno.test("parseMetaTimestamp handles valid and invalid Unix seconds", () => {
  const iso = parseMetaTimestamp("1700000000");
  if (iso !== "2023-11-14T22:13:20.000Z") {
    throw new Error(`Unexpected timestamp ISO: ${String(iso)}`);
  }
  if (parseMetaTimestamp("not-a-number") !== null) throw new Error("Expected null for NaN");
  if (parseMetaTimestamp(0) !== null) throw new Error("Expected null for zero");
});

Deno.test("readRequestBodyWithLimit accepts within limit and rejects oversized payloads", async () => {
  const okReq = new Request("https://example.test/webhook", {
    method: "POST",
    body: "hello",
  });
  const okRes = await readRequestBodyWithLimit(okReq, 10);
  if (!okRes.ok || new TextDecoder().decode(okRes.bytes) !== "hello") {
    throw new Error("Expected body within limit to succeed");
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("123456"));
      controller.enqueue(new TextEncoder().encode("789012"));
      controller.close();
    },
  });
  const overReq = new Request("https://example.test/webhook", {
    method: "POST",
    body: stream,
  });
  const overRes = await readRequestBodyWithLimit(overReq, 10);
  if (overRes.ok) throw new Error("Expected streamed oversized payload to fail");

  const headerOverReq = new Request("https://example.test/webhook", {
    method: "POST",
    headers: { "content-length": "99999" },
    body: "tiny",
  });
  const headerOverRes = await readRequestBodyWithLimit(headerOverReq, 10);
  if (headerOverRes.ok) throw new Error("Expected oversized content-length to fail");
});

Deno.test("extractSafeDbErrorDiagnostics exposes constraint metadata without PII", () => {
  const diag = extractSafeDbErrorDiagnostics("enqueue_whatsapp_outbox_and_complete_inbound", {
    code: "23514",
    message:
      'new row for relation "whatsapp_outbox" violates check constraint "whatsapp_outbox_recipient_phone_e164_check"',
    details: "Failing row contains (+919884918527, Hi, secret-token-xyz).",
  });

  if (diag.operation !== "enqueue_whatsapp_outbox_and_complete_inbound") {
    throw new Error(`Unexpected operation: ${diag.operation}`);
  }
  if (diag.code !== "23514") throw new Error(`Unexpected code: ${diag.code}`);
  if (diag.constraint !== "whatsapp_outbox_recipient_phone_e164_check") {
    throw new Error(`Unexpected constraint: ${String(diag.constraint)}`);
  }
  if (diag.relation !== "whatsapp_outbox") {
    throw new Error(`Unexpected relation: ${String(diag.relation)}`);
  }

  const serialized = JSON.stringify(diag);
  if (
    serialized.includes("+919884918527") ||
    serialized.includes("secret-token-xyz") ||
    serialized.includes("Failing row")
  ) {
    throw new Error(`Sensitive data leaked in diagnostics: ${serialized}`);
  }

  const formatted = formatSafeDbErrorCode(diag);
  if (formatted !== "enqueue_whatsapp_outbox_and_complete_inbound:23514:whatsapp_outbox_recipient_phone_e164_check") {
    throw new Error(`Unexpected formatted code: ${formatted}`);
  }

  const colDiag = extractSafeDbErrorDiagnostics("claim_whatsapp_inbound_message", {
    code: "23502",
    message: 'null value in column "phone_e164" of relation "whatsapp_conversations" violates not-null constraint',
  });
  if (colDiag.column !== "phone_e164" || colDiag.relation !== "whatsapp_conversations") {
    throw new Error(`Unexpected column/relation diagnostics: ${JSON.stringify(colDiag)}`);
  }

  const emptyDiag = extractSafeDbErrorDiagnostics("claim_whatsapp_outbox_batch", null);
  if (emptyDiag.code !== "empty_result" || formatSafeDbErrorCode(emptyDiag) !== "claim_whatsapp_outbox_batch:empty_result") {
    throw new Error(`Unexpected empty diagnostics: ${JSON.stringify(emptyDiag)}`);
  }
});

Deno.test("outbox phone CHECK constraint migration has zero backslashes and valid E.164 pattern", async () => {
  const migrationUrl = new URL(
    "../../migrations/20261227020000_fix_whatsapp_outbox_phone_check.sql",
    import.meta.url,
  );
  const sql = await Deno.readTextFile(migrationUrl);
  if (sql.includes("\\")) {
    throw new Error("Migration must contain zero literal backslashes to prevent escaping corruption");
  }
  if (!sql.includes("CHECK (recipient_phone_e164 ~ '^[+][1-9][0-9]{7,14}$')")) {
    throw new Error("Migration must define CHECK (recipient_phone_e164 ~ '^[+][1-9][0-9]{7,14}$')");
  }
  if (!sql.includes("DROP CONSTRAINT IF EXISTS whatsapp_outbox_recipient_phone_e164_check")) {
    throw new Error("Migration must drop the corrupted constraint before re-adding it");
  }
});

Deno.test("Phase 2 migration enforces zero backslashes, SECURITY INVOKER, and strict privileges", async () => {
  const migrationUrl = new URL(
    "../../migrations/20261227030000_whatsapp_alumni_meet_2027.sql",
    import.meta.url,
  );
  const sql = await Deno.readTextFile(migrationUrl);
  if (sql.includes("\\")) {
    throw new Error("Phase 2 migration must contain zero literal backslashes");
  }
  if (!sql.includes("CHECK (phone_e164 ~ '^[+][1-9][0-9]{7,14}$')")) {
    throw new Error("Missing safe E.164 CHECK constraint on event_whatsapp_registrations");
  }
  if (sql.includes("SECURITY DEFINER")) {
    throw new Error("Phase 2 RPCs must use SECURITY INVOKER, not SECURITY DEFINER");
  }
  if (sql.includes("auth.role()")) {
    throw new Error("Do not use deprecated auth.role() in RLS policies");
  }
  for (const fn of [
    "normalize_indian_mobile_e164(TEXT)",
    "claim_whatsapp_inbound_message_v2(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER)",
    "enqueue_whatsapp_outbox_and_complete_inbound_v2(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, BOOLEAN, INTEGER, INTEGER, BOOLEAN, INTEGER, TIMESTAMPTZ)",
    "get_whatsapp_event_status(TEXT)",
    "get_whatsapp_registration_by_phone(TEXT, TEXT)",
    "lookup_alumni_by_whatsapp_phone(TEXT, TEXT)",
    "create_whatsapp_event_registration(TEXT, UUID, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, UUID)",
  ]) {
    if (!sql.includes(`REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC, anon, authenticated;`)) {
      throw new Error(`Missing REVOKE statement for ${fn}`);
    }
    if (!sql.includes(`GRANT EXECUTE ON FUNCTION public.${fn} TO service_role;`)) {
      throw new Error(`Missing GRANT EXECUTE statement for ${fn}`);
    }
  }
  for (const required of [
    "state_version INTEGER NOT NULL DEFAULT 0",
    "alumni_verify_failed_count INTEGER NOT NULL DEFAULT 0",
    "alumni_verify_locked_until TIMESTAMPTZ",
    "'conversation_busy'::TEXT",
    "state_conflict BOOLEAN",
    "pass_out_year::INTEGER BETWEEN 1950 AND 2027",
    "touch_event_whatsapp_registrations_updated_at",
    "v_existing.source_inbound_message_id = p_source_inbound_message_id",
  ]) {
    if (!sql.includes(required)) {
      throw new Error(`Phase 2 migration missing hardening requirement: ${required}`);
    }
  }
  if (sql.includes("registrant_type = 'matched_alumni' AND matched_user_id IS NOT NULL")) {
    throw new Error("Table CHECK constraint must remain compatible with ON DELETE SET NULL on matched_user_id");
  }
  if (!sql.includes("SET search_path = public, pg_temp")) {
    throw new Error("Missing explicit search_path on Phase 2 functions");
  }
  if (!sql.includes("CREATE UNIQUE INDEX IF NOT EXISTS event_whatsapp_registrations_active_phone_uidx")) {
    throw new Error("Missing per-phone partial unique index");
  }
  if (!sql.includes("CREATE UNIQUE INDEX IF NOT EXISTS event_whatsapp_registrations_active_matched_user_uidx")) {
    throw new Error("Missing per-matched-user partial unique index");
  }
});

Deno.test("Interactive messages migration enforces zero backslashes, SECURITY INVOKER, and strict constraints", async () => {
  const migrationUrl = new URL(
    "../../migrations/20261228000000_whatsapp_interactive_messages.sql",
    import.meta.url,
  );
  const sql = await Deno.readTextFile(migrationUrl);
  if (sql.includes("\\")) {
    throw new Error("Interactive migration must contain zero literal backslashes");
  }
  if (sql.includes("SECURITY DEFINER")) {
    throw new Error("Interactive RPCs must use SECURITY INVOKER, not SECURITY DEFINER");
  }
  if (!sql.includes("SET search_path = public, pg_temp")) {
    throw new Error("Missing explicit search_path on interactive functions");
  }
  for (const required of [
    "whatsapp_outbox_message_type_check",
    "CHECK (message_type IN ('text', 'interactive'))",
    "whatsapp_outbox_payload_consistency_check",
    "whatsapp_messages_interactive_payload_check",
    "ADD COLUMN IF NOT EXISTS interactive_payload JSONB",
    "interactive_payload->>'type' IN ('button', 'list')",
  ]) {
    if (!sql.includes(required)) {
      throw new Error(`Interactive migration missing requirement: ${required}`);
    }
  }
  for (const fn of [
    "claim_whatsapp_inbound_message_v3(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB)",
    "enqueue_whatsapp_outbox_and_complete_inbound_v3(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, BOOLEAN, INTEGER, INTEGER, BOOLEAN, INTEGER, TIMESTAMPTZ, TEXT, JSONB)",
    "claim_whatsapp_outbox_batch_v2(INTEGER, INTEGER, UUID)",
    "complete_whatsapp_outbox_sent(UUID, UUID, TEXT)",
  ]) {
    if (!sql.includes(`REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC, anon, authenticated;`)) {
      throw new Error(`Missing REVOKE statement for ${fn}`);
    }
    if (!sql.includes(`GRANT EXECUTE ON FUNCTION public.${fn} TO service_role;`)) {
      throw new Error(`Missing GRANT EXECUTE statement for ${fn}`);
    }
  }
});

Deno.test("Registration management migration enforces zero backslashes, SECURITY INVOKER, concurrency, and strict privileges", async () => {
  const migrationUrl = new URL(
    "../../migrations/20261229000000_whatsapp_registration_management.sql",
    import.meta.url,
  );
  const sql = await Deno.readTextFile(migrationUrl);
  if (sql.includes("\\")) {
    throw new Error("Registration management migration must contain zero literal backslashes");
  }
  if (sql.includes("SECURITY DEFINER")) {
    throw new Error("Registration management RPCs must use SECURITY INVOKER, not SECURITY DEFINER");
  }
  if (sql.includes("auth.role()")) {
    throw new Error("Do not use deprecated auth.role()");
  }
  if (!sql.includes("SET search_path = public, pg_temp")) {
    throw new Error("Missing explicit search_path on registration management functions");
  }
  for (const required of [
    "row_version INTEGER NOT NULL DEFAULT 1",
    "event_registrations_row_version_check",
    "event_whatsapp_registrations_row_version_check",
    "bump_event_registrations_row_version",
    "touch_event_whatsapp_registrations_updated_at",
    "event_whatsapp_registrations_cancelled_phone_idx",
    "FOR UPDATE",
    "'concurrency_conflict'::TEXT",
    "'registration_cancelled'::TEXT",
    "'event_closed'::TEXT",
    "'unauthorized'::TEXT",
    "'ambiguous_phone_match'::TEXT",
    "'web_verification_required'::TEXT",
  ]) {
    if (!sql.includes(required)) {
      throw new Error(`Registration management migration missing requirement: ${required}`);
    }
  }
  for (const fn of [
    "lookup_whatsapp_registration_status(TEXT, TEXT)",
    "get_verified_web_registration_for_whatsapp(TEXT, TEXT, UUID)",
    "update_event_registration_from_whatsapp(TEXT, UUID, TEXT, TEXT, UUID, UUID, INTEGER, TEXT, INTEGER, TEXT)",
  ]) {
    if (!sql.includes(`REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC, anon, authenticated;`)) {
      throw new Error(`Missing REVOKE statement for ${fn}`);
    }
    if (!sql.includes(`GRANT EXECUTE ON FUNCTION public.${fn} TO service_role;`)) {
      throw new Error(`Missing GRANT EXECUTE statement for ${fn}`);
    }
  }
});
