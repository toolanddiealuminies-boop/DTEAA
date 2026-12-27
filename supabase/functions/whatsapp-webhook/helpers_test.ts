import {
  isValidE164,
  mainMenu,
  parseLanguageChoice,
  phaseOneOptionReply,
  verifyMetaSignature,
} from "./helpers.ts";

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
  if (!mainMenu("en").includes("Register as an alumnus")) throw new Error("Missing English menu");
  if (!mainMenu("ta").includes("முன்னாள் மாணவராகப் பதிவு")) throw new Error("Missing Tamil menu");
  if (!phaseOneOptionReply("en", "1").includes("next phase")) throw new Error("Unexpected English response");
  if (!phaseOneOptionReply("ta", "1").includes("அடுத்த கட்டத்தில்")) throw new Error("Unexpected Tamil response");
});

Deno.test("Meta HMAC signature verification accepts valid signature only", async () => {
  const body = JSON.stringify({ object: "whatsapp_business_account" });
  const secret = "unit-test-app-secret";
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)),
  );
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (!await verifyMetaSignature(body, `sha256=${hex}`, secret)) {
    throw new Error("Valid signature was rejected");
  }
  if (await verifyMetaSignature(body, "sha256=" + "0".repeat(64), secret)) {
    throw new Error("Invalid signature was accepted");
  }
});
