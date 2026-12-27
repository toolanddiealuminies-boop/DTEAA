export type Locale = "en" | "ta";

export function normalizeCommand(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

export function parseLanguageChoice(value: string): Locale | null {
  const normalized = normalizeCommand(value);
  if (["1", "en", "english"].includes(normalized)) return "en";
  if (["2", "ta", "tamil", "தமிழ்"].includes(normalized)) return "ta";
  return null;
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
      "DTEAA-க்கு வரவேற்கிறோம்!",
      "உங்களுக்கு எவ்வாறு உதவலாம்?",
      "",
      "1. முன்னாள் மாணவராகப் பதிவு செய்ய",
      "2. ALUMNI MEET 2027-க்கு பதிவு செய்ய",
      "3. எனது விவரங்களைப் புதுப்பிக்க",
      "4. தன்னார்வலரிடம் பேச",
      "5. பொதுவான கேள்விகள்",
      "",
      "முதன்மை மெனுவுக்குத் திரும்ப MENU என அனுப்பவும்.",
    ].join("\n");
  }

  return [
    "Welcome to DTEAA!",
    "How can I help you?",
    "",
    "1. Register as an alumnus",
    "2. Register for ALUMNI MEET 2027",
    "3. Update my details",
    "4. Talk to a volunteer",
    "5. General questions",
    "",
    "Reply MENU at any time to see these options again.",
  ].join("\n");
}

export function phaseOneOptionReply(locale: Locale, option: string): string {
  if (locale === "ta") {
    const messages: Record<string, string> = {
      "1": "முன்னாள் மாணவர் பதிவு வசதி அடுத்த கட்டத்தில் செயல்படுத்தப்படும். தற்போது MENU என அனுப்பி முதன்மை மெனுவுக்குத் திரும்பலாம்.",
      "2": "ALUMNI MEET 2027 பதிவு வசதி அடுத்த கட்டத்தில் செயல்படுத்தப்படும். தற்போது MENU என அனுப்பி முதன்மை மெனுவுக்குத் திரும்பலாம்.",
      "3": "விவரங்களைப் புதுப்பிக்கும் வசதி அடுத்த கட்டத்தில் செயல்படுத்தப்படும். தற்போது MENU என அனுப்பி முதன்மை மெனுவுக்குத் திரும்பலாம்.",
      "4": "தன்னார்வலர் உதவி வசதி அடுத்த கட்டத்தில் செயல்படுத்தப்படும். தயவுசெய்து DTEAA இணையதளத்தின் மூலம் சங்கத்தைத் தொடர்புகொள்ளவும்.",
      "5": "பொதுவான கேள்விகளுக்கான உதவி அடுத்த கட்டத்தில் சேர்க்கப்படும். தற்போது MENU என அனுப்பவும்.",
    };
    return messages[option] ?? "தயவுசெய்து 1 முதல் 5 வரை உள்ள விருப்பங்களில் ஒன்றைத் தேர்ந்தெடுக்கவும்.";
  }

  const messages: Record<string, string> = {
    "1": "Alumni registration will be enabled in the next phase. Reply MENU to return to the main menu.",
    "2": "ALUMNI MEET 2027 registration will be enabled in the next phase. Reply MENU to return to the main menu.",
    "3": "Profile updates will be enabled in the next phase. Reply MENU to return to the main menu.",
    "4": "Volunteer handoff will be enabled in the next phase. For now, please contact the association through the DTEAA website.",
    "5": "The FAQ assistant will be enabled in a later phase. Reply MENU to return to the main menu.",
  };
  return messages[option] ?? "Please choose an option from 1 to 5, or reply MENU.";
}

export function unsupportedMessageReply(locale: Locale): string {
  return locale === "ta"
    ? "தற்போது உரைச் செய்திகளை மட்டுமே கையாள முடியும். தயவுசெய்து உங்கள் செய்தியை எழுத்தாக அனுப்பவும் அல்லது MENU என அனுப்பவும்."
    : "For now, I can process text messages only. Please type your message or reply MENU.";
}

export function fallbackReply(locale: Locale): string {
  return locale === "ta"
    ? "உங்கள் செய்தியைப் புரிந்துகொள்ள முடியவில்லை. தயவுசெய்து MENU என அனுப்பி ஒரு விருப்பத்தைத் தேர்ந்தெடுக்கவும்."
    : "I couldn't understand that message. Please reply MENU and choose an option.";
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

export async function verifyMetaSignature(
  rawBody: string,
  headerValue: string | null,
  appSecret: string,
): Promise<boolean> {
  if (!headerValue?.startsWith("sha256=") || !appSecret) return false;

  const suppliedDigest = headerValue.slice("sha256=".length).toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(suppliedDigest)) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)),
  );
  return constantTimeEqual(bytesToHex(digest), suppliedDigest);
}
