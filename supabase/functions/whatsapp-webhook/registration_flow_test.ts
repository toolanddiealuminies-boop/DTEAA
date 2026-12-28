import {
  ALUMNI_MEET_2027_FLOW,
  unsupportedMessageReply,
  type Locale,
} from "./helpers.ts";
import {
  INTERACTIVE_IDS,
  buildMainMenuMessage,
  type InboundInteractiveReply,
  type OutboundReply,
} from "./interactive.ts";
import {
  processWhatsAppMessage,
  type AlumniPhoneLookupResult,
  type CreateWhatsAppRegistrationInput,
  type CreateWhatsAppRegistrationResult,
  type FlowClaimContext,
  type RegistrationDataGateway,
  type WhatsAppEventStatus,
  type WhatsAppRegistrationSummary,
} from "./registration_flow.ts";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function expectInteractive(
  reply: OutboundReply | undefined,
  message: string,
): Extract<OutboundReply, { type: "interactive" }> {
  if (!reply || reply.type !== "interactive") {
    throw new Error(message);
  }
  return reply;
}

class MockGateway implements RegistrationDataGateway {
  eventStatus: WhatsAppEventStatus = {
    eventFound: true,
    slug: "alumni-meet-2027",
    title: "ALUMNI MEET 2027",
    eventDate: "2027-01-17",
    location: "Sentha Mahal, Dindigul, Tamil Nadu",
    isActive: true,
    registrationDeadline: "2027-01-16T12:30:00.000Z",
    isOpen: true,
  };
  existingByPhone = new Map<string, WhatsAppRegistrationSummary>();
  alumniLookup: AlumniPhoneLookupResult = {
    matchCount: 0,
    matchedUserId: null,
    matchedAlumniId: null,
    fullName: null,
    departmentCandidate: null,
    passOutYear: null,
    hasWebRegistration: false,
  };
  createdInputs: CreateWhatsAppRegistrationInput[] = [];
  createResultOverride?: CreateWhatsAppRegistrationResult;

  async getEventStatus(_eventSlug: string): Promise<WhatsAppEventStatus> {
    return this.eventStatus;
  }

  async getRegistrationByPhone(
    _eventSlug: string,
    phoneE164: string,
  ): Promise<WhatsAppRegistrationSummary | null> {
    return this.existingByPhone.get(phoneE164) ?? null;
  }

  async lookupAlumniByPhone(
    _eventSlug: string,
    _phoneE164: string,
  ): Promise<AlumniPhoneLookupResult> {
    return this.alumniLookup;
  }

  async createWhatsAppEventRegistration(
    input: CreateWhatsAppRegistrationInput,
  ): Promise<CreateWhatsAppRegistrationResult> {
    this.createdInputs.push(input);
    if (this.createResultOverride) return this.createResultOverride;
    const existing = this.existingByPhone.get(input.phoneE164);
    if (existing) {
      return {
        outcome: "already_registered_whatsapp",
        registrationId: existing.id,
        registrationCode: existing.registrationCode,
        fullName: existing.fullName,
        department: existing.department,
        passOutYear: existing.passOutYear,
        attendanceStatus: existing.attendanceStatus,
        familyMemberCount: existing.familyMemberCount,
        totalParticipants: existing.totalParticipants,
        tshirtSize: existing.tshirtSize,
        createdAt: existing.createdAt,
      };
    }
    const code = "AM27-WA-TEST01";
    const summary: WhatsAppRegistrationSummary = {
      id: "reg-1",
      registrationCode: code,
      registrantType: input.registrantType,
      matchedAlumniId: input.matchedAlumniId,
      fullName: input.fullName,
      department: input.department,
      passOutYear: input.passOutYear,
      phoneE164: input.phoneE164,
      attendanceStatus: input.attendanceStatus,
      familyMemberCount: input.familyMemberCount,
      totalParticipants: 1 + input.familyMemberCount,
      tshirtSize: input.tshirtSize,
      createdAt: "2026-12-27T12:00:00.000Z",
    };
    this.existingByPhone.set(input.phoneE164, summary);
    return {
      outcome: "created",
      registrationId: summary.id,
      registrationCode: code,
      fullName: summary.fullName,
      department: summary.department,
      passOutYear: summary.passOutYear,
      attendanceStatus: summary.attendanceStatus,
      familyMemberCount: summary.familyMemberCount,
      totalParticipants: summary.totalParticipants,
      tshirtSize: summary.tshirtSize,
      createdAt: summary.createdAt,
    };
  }
}

class ConversationDriver {
  claim: FlowClaimContext;
  phoneE164: string;
  store: MockGateway;
  nowMs: number;

  constructor(
    locale: Locale | null,
    store: MockGateway,
    phoneE164 = "+919876543210",
    nowMs = Date.parse("2026-12-27T12:00:00.000Z"),
  ) {
    this.phoneE164 = phoneE164;
    this.store = store;
    this.nowMs = nowMs;
    this.claim = {
      conversationId: "conv-1",
      inboundMessageId: "msg-1",
      preferredLanguage: locale,
      currentStep: locale ? "main_menu" : "choose_language",
      currentFlow: null,
      flowData: {},
      flowUpdatedAt: null,
      stateVersion: 0,
      alumniVerifyFailedCount: 0,
      alumniVerifyLockedUntil: null,
    };
  }

  lastOutbound?: OutboundReply;

  private applyChanges(changes: Awaited<ReturnType<typeof processWhatsAppMessage>>["conversationChanges"]) {
    if (changes.preferred_language) this.claim.preferredLanguage = changes.preferred_language;
    if (changes.current_step) this.claim.currentStep = changes.current_step;
    if (changes.update_flow) this.claim.currentFlow = changes.current_flow ?? null;
    if (changes.update_flow_data) {
      this.claim.flowData = changes.flow_data ?? {};
      this.claim.flowUpdatedAt =
        this.claim.currentFlow || Object.keys(this.claim.flowData).length > 0
          ? new Date(this.nowMs).toISOString()
          : null;
    }
    if (changes.update_alumni_verify) {
      this.claim.alumniVerifyFailedCount = changes.alumni_verify_failed_count ?? 0;
      this.claim.alumniVerifyLockedUntil = changes.alumni_verify_locked_until ?? null;
    }
  }

  async send(text: string, messageType = "text"): Promise<string> {
    const out = await processWhatsAppMessage({
      claim: this.claim,
      phoneE164: this.phoneE164,
      messageType,
      textBody: messageType === "text" ? text : undefined,
      store: this.store,
      nowMs: this.nowMs,
    });
    this.lastOutbound = out.outbound;
    this.applyChanges(out.conversationChanges);
    return out.reply;
  }

  async sendButton(id: string, title = "Ignored Title"): Promise<OutboundReply> {
    const interactiveReply: InboundInteractiveReply = {
      type: "button_reply",
      id,
      title,
      description: null,
    };
    const out = await processWhatsAppMessage({
      claim: this.claim,
      phoneE164: this.phoneE164,
      messageType: "interactive",
      textBody: undefined,
      interactiveReply,
      store: this.store,
      nowMs: this.nowMs,
    });
    this.lastOutbound = out.outbound;
    this.applyChanges(out.conversationChanges);
    return out.outbound;
  }

  async sendList(id: string, title = "Ignored Title"): Promise<OutboundReply> {
    const interactiveReply: InboundInteractiveReply = {
      type: "list_reply",
      id,
      title,
      description: null,
    };
    const out = await processWhatsAppMessage({
      claim: this.claim,
      phoneE164: this.phoneE164,
      messageType: "interactive",
      textBody: undefined,
      interactiveReply,
      store: this.store,
      nowMs: this.nowMs,
    });
    this.lastOutbound = out.outbound;
    this.applyChanges(out.conversationChanges);
    return out.outbound;
  }

  async sendMalformedInteractive(): Promise<OutboundReply> {
    const out = await processWhatsAppMessage({
      claim: this.claim,
      phoneE164: this.phoneE164,
      messageType: "interactive",
      textBody: undefined,
      interactiveReply: null,
      store: this.store,
      nowMs: this.nowMs,
    });
    this.lastOutbound = out.outbound;
    this.applyChanges(out.conversationChanges);
    return out.outbound;
  }
}

Deno.test("non-alumni English individual registration completes end-to-end and clears draft", async () => {
  const gw = new MockGateway();
  const d = new ConversationDriver("en", gw);

  const rStart = await d.send("1");
  assert(rStart.includes("full name"), "Expected name prompt");
  assert(d.claim.currentFlow === ALUMNI_MEET_2027_FLOW, "Expected active flow");

  const rName = await d.send("Karthik Raja");
  assert(rName.includes("Year of Passing"), `Expected passing year prompt directly after name, got ${rName}`);
  assert(d.claim.currentStep === "am27_collect_passout_year", "Expected direct transition to passout year");
  assert(d.claim.flowData.department === "Tool and Die", "Expected default department stored in flowData");
  await d.send("2015");
  const rAtt = await d.send("1"); // Individually -> wait, 2015 returned attendance prompt
  assert(rAtt.includes("T-shirt size"), `Expected T-shirt prompt, got ${rAtt}`);
  const rSummary = await d.send("XL");
  assert(rSummary.includes("Karthik Raja"), "Summary missing name");
  assert(rSummary.includes("Tool and Die"), "Summary missing department");
  assert(rSummary.includes("2015"), "Summary missing year");
  assert(rSummary.includes("+919876543210"), "Summary missing WhatsApp number");
  assert(rSummary.includes("Individual"), "Summary missing attendance");
  assert(rSummary.includes("Total Attendees: 1"), "Summary missing total");
  assert(rSummary.includes("T-shirt Size: XL"), "Summary missing T-shirt size");

  const rDone = await d.send("1");
  assert(rDone.includes("AM27-WA-TEST01"), "Confirmation missing code");
  assert(d.claim.currentFlow === null && Object.keys(d.claim.flowData).length === 0, "Expected draft cleared");
  assert(d.claim.currentStep === "main_menu", "Expected main_menu");
  assert(gw.createdInputs.length === 1, "Expected 1 registration created");
  assert(gw.createdInputs[0].department === "Tool and Die", "Expected default department saved");
  assert(gw.createdInputs[0].registrantType === "non_alumni", "Expected non_alumni");
  assert(gw.createdInputs[0].matchedUserId === null, "Expected null matchedUserId");
  assert(gw.createdInputs[0].familyMemberCount === 0, "Expected 0 family members");
  assert(gw.createdInputs[0].tshirtSize === "XL", "Expected XL");
});

Deno.test("non-alumni Tamil with-family registration validates counts 1..20 and saves", async () => {
  const gw = new MockGateway();
  const d = new ConversationDriver("ta", gw, "+919876500099");

  await d.send("1");
  const rTaName = await d.send("சரவணன் குமார்");
  assert(rTaName.includes("தேர்ச்சி ஆண்டை"), `Expected Tamil passing year prompt directly after name, got ${rTaName}`);
  assert(d.claim.currentStep === "am27_collect_passout_year", "Expected direct transition to passout year (TA)");
  assert(d.claim.flowData.department === "Tool and Die", "Expected default department stored in flowData (TA)");
  await d.send("2008");
  const rFam = await d.send("2"); // With family
  assert(rFam.includes("குடும்ப உறுப்பினர்களின்"), "Expected Tamil family count prompt");

  const rZero = await d.send("0");
  assert(rZero.includes("1 முதல் 20"), "Expected 0 rejected");
  const rOver = await d.send("21");
  assert(rOver.includes("1 முதல் 20"), "Expected 21 rejected");
  const rAlpha = await d.send("abc");
  assert(rAlpha.includes("1 முதல் 20"), "Expected alpha rejected");

  const rShirt = await d.send("3");
  assert(rShirt.includes("டி-ஷர்ட்"), "Expected Tamil T-shirt prompt");
  const rSummary = await d.send("6"); // 3XL
  assert(rSummary.includes("Tool and Die"), "Tamil summary missing default department");
  assert(rSummary.includes("குடும்பத்துடன்"), "Summary missing family label");
  assert(rSummary.includes("உடன் வரும் குடும்ப உறுப்பினர்கள்: 3"), "Summary missing family count");
  assert(rSummary.includes("மொத்த பங்கேற்பாளர்கள்: 4"), "Summary missing total");
  assert(rSummary.includes("3XL"), "Summary missing 3XL");

  const rDone = await d.send("1");
  assert(rDone.includes("AM27-WA-TEST01"), "Confirmation missing code");
  assert(gw.createdInputs[0].preferredLanguage === "ta", "Expected ta locale saved");
  assert(gw.createdInputs[0].department === "Tool and Die", "Expected default department saved (TA)");
  assert(gw.createdInputs[0].attendanceStatus === "attending_with_family", "Expected with family");
  assert(gw.createdInputs[0].familyMemberCount === 3, "Expected 3 family members");
  assert(gw.createdInputs[0].tshirtSize === "3XL", "Expected 3XL");
});

Deno.test("existing alumnus Challenge-then-Confirm reveals details ONLY after year match", async () => {
  const gw = new MockGateway();
  gw.alumniLookup = {
    matchCount: 1,
    matchedUserId: "user-123",
    matchedAlumniId: "DTEAA-2012-0042",
    fullName: "Meena Sundaram",
    departmentCandidate: "Tool and Die",
    passOutYear: "2012",
    hasWebRegistration: false,
  };
  const d = new ConversationDriver("en", gw);

  const rChallenge = await d.send("1");
  assert(!rChallenge.includes("Meena"), "MUST NOT reveal name before verification");
  assert(!rChallenge.includes("Tool and Die"), "MUST NOT reveal department before verification");
  assert(!rChallenge.includes("DTEAA-2012-0042"), "MUST NOT reveal alumni_id before verification");
  assert(rChallenge.includes("Skip Verification"), "Should mention Skip Verification button option");

  const rConfirm = await d.send("2012");
  assert(rConfirm.includes("Meena Sundaram"), "Expected name after verification");
  assert(rConfirm.includes("Tool and Die"), "Expected dept after verification");
  assert(rConfirm.includes("2012"), "Expected year after verification");
  assert(rConfirm.includes("will not be modified"), "Expected profile non-modification note");

  const rAtt = await d.send("1"); // Confirm profile -> goes straight to attendance
  assert(rAtt.includes("How will you be attending"), "Expected attendance prompt");
  assert(!("candidateName" in d.claim.flowData), "Temporary candidate keys must be stripped");

  await d.send("1"); // Individual
  await d.send("M"); // T-shirt
  const rDone = await d.send("1"); // Confirm summary
  assert(rDone.includes("AM27-WA-TEST01"), "Expected confirmation code");
  assert(gw.createdInputs[0].registrantType === "matched_alumni", "Expected matched_alumni");
  assert(gw.createdInputs[0].matchStatus === "phone_and_year_matched", "Expected phone_and_year_matched");
  assert(gw.createdInputs[0].matchedUserId === "user-123", "Expected matched user id");
});

Deno.test("matched alumnus with blank specialization defaults to Tool and Die without asking for department", async () => {
  const gw = new MockGateway();
  gw.alumniLookup = {
    matchCount: 1,
    matchedUserId: "user-456",
    matchedAlumniId: "DTEAA-2005-0009",
    fullName: "Ravi Shankar",
    departmentCandidate: null,
    passOutYear: "2005",
    hasWebRegistration: false,
  };
  const d = new ConversationDriver("en", gw);

  await d.send("1");
  const rConfirm = await d.send("2005");
  assert(rConfirm.includes("Tool and Die"), "Expected default Tool and Die shown on profile confirmation");
  assert(!rConfirm.includes("Not on file"), "Must not mention missing department prompt");
  const rAtt = await d.send("1");
  assert(d.claim.currentStep === "am27_attendance_type", "Expected direct transition to attendance");
  assert(rAtt.includes("How will you be attending"), "Expected attendance prompt directly after profile confirm");
  await d.send("1");
  await d.send("L");
  await d.send("1");
  assert(gw.createdInputs[0].department === "Tool and Die", "Expected default Tool and Die saved");
  assert(gw.createdInputs[0].registrantType === "matched_alumni", "Expected matched_alumni");
});

Deno.test("failed year verification (2 attempts) leaks zero PII and falls back to manual flow", async () => {
  const gw = new MockGateway();
  gw.alumniLookup = {
    matchCount: 1,
    matchedUserId: "secret-user",
    matchedAlumniId: "DTEAA-2010-0001",
    fullName: "Private Person",
    departmentCandidate: "Secret Dept",
    passOutYear: "2010",
    hasWebRegistration: true,
  };
  const d = new ConversationDriver("en", gw);

  await d.send("1");
  const rBadFmt = await d.send("not-a-year");
  assert(rBadFmt.includes("valid 4-digit"), "Invalid format should re-prompt");
  assert(d.claim.currentStep === "am27_verify_alumni", "Should stay on verify step");

  const rTry1 = await d.send("2011");
  assert(!rTry1.includes("Private Person") && !rTry1.includes("website"), "Must not leak PII or web reg");
  assert(d.claim.currentStep === "am27_verify_alumni", "Should allow 1 retry");

  const rTry2 = await d.send("2012");
  assert(!rTry2.includes("Private Person") && !rTry2.includes("Secret Dept") && !rTry2.includes("website"), "Must not leak PII on failure");
  assert(d.claim.currentStep === "am27_collect_name", "Should fall back to manual name entry");
  assert(!("candidateName" in d.claim.flowData), "Candidate fields must be wiped on failure");
  assert(d.claim.flowData.matchStatus === "verification_failed", "Expected verification_failed");
});

Deno.test("SKIP and Not-Me clear candidate fields and register manually as non_alumni", async () => {
  const gw = new MockGateway();
  gw.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-skip",
    matchedAlumniId: "DTEAA-2014-0003",
    fullName: "Other User",
    departmentCandidate: "Tool and Die",
    passOutYear: "2014",
    hasWebRegistration: false,
  };

  // Path A: SKIP during verification
  const d1 = new ConversationDriver("en", gw);
  await d1.send("1");
  const rSkip = await d1.send("SKIP");
  assert(!rSkip.includes("Other User"), "SKIP must not reveal profile");
  assert(d1.claim.currentStep === "am27_collect_name", "Expected manual name step");
  assert(d1.claim.flowData.matchStatus === "match_declined", "Expected match_declined");
  assert(!("candidateUserId" in d1.claim.flowData), "Expected candidate wiped");

  // Path B: Not me after verification
  const d2 = new ConversationDriver("en", gw);
  await d2.send("1");
  await d2.send("2014");
  const rNo = await d2.send("2");
  assert(d2.claim.currentStep === "am27_collect_name", "Expected manual name step on Not me");
  assert(d2.claim.flowData.registrantType === "non_alumni", "Expected non_alumni");
  assert(!("candidateUserId" in d2.claim.flowData), "Expected candidate wiped");
  assert(rNo.includes("will not be linked"), "Expected reassurance message");
});

Deno.test("ambiguous phone match skips challenge and reveals zero profile data", async () => {
  const gw = new MockGateway();
  gw.alumniLookup = {
    matchCount: 2,
    matchedUserId: null,
    matchedAlumniId: null,
    fullName: null,
    departmentCandidate: null,
    passOutYear: null,
    hasWebRegistration: false,
  };
  const d = new ConversationDriver("en", gw);
  const r = await d.send("1");
  assert(d.claim.currentStep === "am27_collect_name", "Ambiguous match must go straight to manual flow");
  assert(d.claim.flowData.matchStatus === "ambiguous_phone_match", "Expected ambiguous_phone_match");
  assert(r.includes("full name"), "Expected name prompt");
});

Deno.test("cross-channel web duplicate is blocked ONLY after year verification passes", async () => {
  const gw = new MockGateway();
  gw.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-web",
    matchedAlumniId: "DTEAA-2016-0010",
    fullName: "Deepa Nair",
    departmentCandidate: "Tool and Die",
    passOutYear: "2016",
    hasWebRegistration: true,
  };
  const d = new ConversationDriver("en", gw);
  const rChallenge = await d.send("1");
  assert(!rChallenge.includes("website") && !rChallenge.includes("Deepa"), "Must not reveal web reg before verify");

  const rAfter = await d.send("2016");
  assert(rAfter.includes("DTEAA website"), "Expected web duplicate notice after verify");
  assert(d.claim.currentFlow === null && d.claim.currentStep === "main_menu", "Expected flow cleared");
});

Deno.test("duplicate WhatsApp registration and closed event block new submissions", async () => {
  const gw = new MockGateway();
  gw.existingByPhone.set("+919876543210", {
    id: "existing-1",
    registrationCode: "AM27-WA-EXIST1",
    registrantType: "non_alumni",
    matchedAlumniId: null,
    fullName: "Already Here",
    department: "DME",
    passOutYear: "2018",
    phoneE164: "+919876543210",
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "L",
    createdAt: "2026-12-27T10:00:00.000Z",
  });
  const d = new ConversationDriver("en", gw);
  const rDup = await d.send("1");
  assert(rDup.includes("already registered") && rDup.includes("AM27-WA-EXIST1"), "Expected existing code");

  const rStatus = await d.send("2");
  assert(rStatus.includes("AM27-WA-EXIST1"), "Option 2 should show registration");

  // Closed event at entry
  const gwClosed = new MockGateway();
  gwClosed.eventStatus = { ...gwClosed.eventStatus, isOpen: false };
  const dClosed = new ConversationDriver("en", gwClosed);
  const rClosed = await dClosed.send("1");
  assert(rClosed.includes("closed"), "Expected closed notice");
  assert(dClosed.claim.currentStep === "main_menu", "Should remain in main_menu");

  // Closed event race on final confirm
  const gwRace = new MockGateway();
  const dRace = new ConversationDriver("en", gwRace);
  await dRace.send("1");
  await dRace.send("Late User");
  await dRace.send("2019");
  await dRace.send("1");
  await dRace.send("S");
  gwRace.createResultOverride = {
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
  const rRace = await dRace.send("1");
  assert(rRace.includes("not open"), "Expected closed race handling");
  assert(dRace.claim.currentFlow === null, "Expected draft cleared");
});

Deno.test("MENU, CANCEL, language switching, non-text preservation, and 24h expiry", async () => {
  const gw = new MockGateway();
  const d = new ConversationDriver("en", gw);

  await d.send("1");
  await d.send("Test User");
  // Non-text mid-flow does NOT wipe draft
  const rMedia = await d.send("", "image");
  assert(rMedia === unsupportedMessageReply("en"), "Expected unsupported message reply");
  assert(d.claim.currentStep === "am27_collect_passout_year", "Step must be preserved on non-text");
  assert(d.claim.flowData.fullName === "Test User", "Draft must be preserved on non-text");
  assert(d.claim.flowData.department === "Tool and Die", "Default department must be preserved on non-text");

  // CANCEL clears draft
  const rCancel = await d.send("CANCEL");
  assert(rCancel.includes("cancelled") && d.claim.currentFlow === null, "Expected draft cancelled");

  // 24h stale draft expiry
  await d.send("1");
  d.nowMs += 25 * 60 * 60 * 1000;
  const rExpired = await d.send("Late Name");
  assert(rExpired.includes("expired") && d.claim.currentFlow === null, "Expected expired session reset");

  // Language switch via option 3
  const rLang = await d.send("3");
  assert(rLang.includes("choose your language"), "Expected bilingual prompt");
  const rTaMenu = await d.send("2");
  assert(rTaMenu === buildMainMenuMessage("ta").body && d.claim.preferredLanguage === "ta", "Expected Tamil switch");

  // Global MENU command mid-flow
  await d.send("1");
  const rMenu = await d.send("MENU");
  assert(rMenu === buildMainMenuMessage("ta").body && d.claim.currentFlow === null, "Expected MENU reset");
});

Deno.test("H-1: persistent verification lockout survives MENU/CANCEL and expires after 24h", async () => {
  const gw = new MockGateway();
  let lookupCalls = 0;
  const origLookup = gw.lookupAlumniByPhone.bind(gw);
  gw.lookupAlumniByPhone = async (slug, phone) => {
    lookupCalls += 1;
    return await origLookup(slug, phone);
  };
  gw.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-lock",
    matchedAlumniId: "DTEAA-2013-0007",
    fullName: "Locked Alumnus",
    departmentCandidate: "Tool and Die",
    passOutYear: "2013",
    hasWebRegistration: false,
  };

  const d = new ConversationDriver("en", gw);
  // Attempt 1 fails -> MENU -> retry MUST remember 1 prior failure!
  await d.send("1");
  assert(lookupCalls === 1, "Expected initial lookup");
  await d.send("2000"); // Wrong year #1
  assert(d.claim.alumniVerifyFailedCount === 1, "Expected persistent failure count = 1");

  await d.send("MENU");
  assert(d.claim.alumniVerifyFailedCount === 1, "MENU must NOT reset failure count");

  await d.send("1");
  const rLock = await d.send("2001"); // Wrong year #2 -> triggers 24h lockout
  assert(!rLock.includes("Locked Alumnus"), "Must leak zero PII on lockout");
  assert(d.claim.currentStep === "am27_collect_name", "Should fall back to manual flow");
  assert(d.claim.alumniVerifyLockedUntil !== null, "Expected persistent lockout timestamp");

  // MENU + 1 during lockout MUST skip alumni lookup completely!
  const callsBeforeLocked = lookupCalls;
  await d.send("MENU");
  const rDuringLock = await d.send("1");
  assert(lookupCalls === callsBeforeLocked, "Locked conversation must NOT run alumni lookup");
  assert(d.claim.currentStep === "am27_collect_name", "Locked conversation must go straight to manual flow");
  assert(!rDuringLock.includes("Locked Alumnus"), "Locked conversation must leak zero PII");

  // After 24h expires, lookup resumes and matching year resets failure state.
  d.nowMs += 25 * 60 * 60 * 1000;
  await d.send("MENU");
  await d.send("1");
  assert(lookupCalls === callsBeforeLocked + 1, "Expired lockout should allow lookup again");
  const rMatch = await d.send("2013");
  assert(rMatch.includes("Locked Alumnus"), "Matching year should succeed after expiry");
  assert(d.claim.alumniVerifyFailedCount === 0, "Success must reset failure count");
  assert(d.claim.alumniVerifyLockedUntil === null, "Success must clear lockout timestamp");
});

Deno.test("M-1: already_registered_matched_alumni does not leak mismatched phone details", async () => {
  const gw = new MockGateway();
  gw.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-dup-wa",
    matchedAlumniId: "DTEAA-2012-0011",
    fullName: "Existing WA Member",
    departmentCandidate: "DTE",
    passOutYear: "2012",
    hasWebRegistration: false,
  };
  gw.createResultOverride = {
    outcome: "already_registered_matched_alumni",
    registrationId: "other-reg",
    registrationCode: "AM27-WA-OTHER9",
    fullName: "Existing WA Member",
    department: "DTE",
    passOutYear: "2012",
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "L",
    createdAt: "2026-12-27T09:00:00.000Z",
  };
  const d = new ConversationDriver("en", gw, "+919876599999");
  await d.send("1");
  await d.send("2012");
  await d.send("1");
  await d.send("1");
  await d.send("L");
  const r = await d.send("1");
  assert(r.includes("already registered"), "Expected duplicate notice");
  assert(!r.includes("+919876599999"), "Must NOT print mismatched phone number");
  assert(!r.includes("AM27-WA-OTHER9"), "Must NOT print other phone's code");
  assert(d.claim.currentFlow === null && d.claim.currentStep === "main_menu", "Expected flow cleared");
});

Deno.test("Tamil matched-alumnus full journey plus summary Restart, Cancel, and Tamil status alias", async () => {
  const gw = new MockGateway();
  gw.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-ta-1",
    matchedAlumniId: "DTEAA-2010-0055",
    fullName: "முருகன் செல்வம்",
    departmentCandidate: "Tool and Die",
    passOutYear: "2010",
    hasWebRegistration: false,
  };
  const d = new ConversationDriver("ta", gw, "+919876577777");

  await d.send("1");
  const rBad = await d.send("2011");
  assert(!rBad.includes("முருகன்"), "Must not leak Tamil profile name before verify");
  const rProfile = await d.send("2010");
  assert(rProfile.includes("முருகன் செல்வம்"), "Expected Tamil profile after verify");
  await d.send("ஆம்");
  await d.send("தனியாக");
  await d.send("XL");
  // Restart from summary with Tamil alias "மீண்டும்"
  const rRestart = await d.send("மீண்டும்");
  assert(rRestart.includes("தேர்ச்சி ஆண்டை"), "Restart should re-enter flow");
  // Complete again
  await d.send("2010");
  await d.send("1");
  await d.send("1");
  await d.send("L");
  const rDone = await d.send("1");
  assert(rDone.includes("AM27-WA-TEST01"), "Expected Tamil confirmation");

  // Tamil status alias "எனது பதிவு"
  const rStatus = await d.send("எனது பதிவு");
  assert(rStatus.includes("AM27-WA-TEST01"), "Expected Tamil status lookup");

  // Verify summary Cancel ("3") on a second user
  const gw2 = new MockGateway();
  const d2 = new ConversationDriver("ta", gw2, "+919876588888");
  await d2.send("1");
  await d2.send("கார்த்திக்");
  await d2.send("2015");
  await d2.send("1");
  await d2.send("M");
  const rCancel = await d2.send("3");
  assert(rCancel.includes("ரத்து செய்யப்பட்டது") && gw2.createdInputs.length === 0, "Cancel must not save");
});

Deno.test("interactive English non-alumni individual flow uses buttons and T-shirt list", async () => {
  const gw = new MockGateway();
  const d = new ConversationDriver(null, gw, "+919876501111");

  // First text shows interactive language prompt
  await d.send("Hello");
  assert(d.lastOutbound?.type === "interactive" && d.lastOutbound.interactive.type === "button", "Expected language buttons");

  const menuOut = await d.sendButton(INTERACTIVE_IDS.LANG_EN, "Tamil Spoof");
  assert(d.claim.preferredLanguage === "en", "Must route by LANG_EN ID, not title");
  assert(menuOut.type === "interactive" && menuOut.interactive.type === "button", "Expected main menu buttons");

  // Not-yet-registered status shows Register + Main Menu buttons
  const noStatus = await d.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  assert(noStatus.body.includes("No ALUMNI MEET 2027"), "Expected not-found notice");
  assert(noStatus.type === "interactive" && noStatus.interactive.type === "button", "Expected button follow-up");

  // Start registration
  const nameOut = await d.sendButton(INTERACTIVE_IDS.EVENT_REGISTER);
  assert(nameOut.body.includes("full name") && d.claim.currentStep === "am27_collect_name", "Expected name prompt");
  const nameReply = await d.send("Anand Raj");
  assert(nameReply.includes("Year of Passing"), "Expected passing year prompt after name");
  assert(d.claim.currentStep === "am27_collect_passout_year", "Expected passout year step after name");
  assert(d.claim.flowData.department === "Tool and Die", "Expected default department in flowData");
  await d.send("2017");
  const attOut = expectInteractive(d.lastOutbound, "Expected attendance buttons");
  assert(attOut.interactive.type === "button", "Expected attendance buttons");
  const attButtons = attOut.interactive.type === "button"
    ? attOut.interactive.action.buttons.map((b) => b.reply.id)
    : [];
  assert(
    JSON.stringify(attButtons) === JSON.stringify([
      INTERACTIVE_IDS.ATTEND_INDIVIDUAL,
      INTERACTIVE_IDS.ATTEND_FAMILY,
      INTERACTIVE_IDS.CANCEL_REGISTRATION,
    ]),
    "Attendance button IDs mismatch",
  );

  // Choose individually -> T-shirt list
  const tshirtOut = expectInteractive(
    await d.sendButton(INTERACTIVE_IDS.ATTEND_INDIVIDUAL),
    "Expected T-shirt list message",
  );
  assert(tshirtOut.interactive.type === "list", "Expected T-shirt list message");

  // Wrong delivery type (button_reply instead of list_reply) must be rejected safely
  const wrongType = await d.sendButton(INTERACTIVE_IDS.TSHIRT_M, "M");
  assert(wrongType.body.includes("invalid or no longer active"), "Expected rejection for button_reply T-shirt ID");
  assert(d.claim.currentStep === "am27_tshirt_size", "Must remain on T-shirt step");

  // Select via list_reply
  const summaryOut = expectInteractive(
    await d.sendList(INTERACTIVE_IDS.TSHIRT_XXL, "XXL"),
    "Expected summary buttons",
  );
  assert(summaryOut.interactive.type === "button", "Expected summary buttons");
  assert(summaryOut.body.includes("T-shirt Size: XXL"), "Summary missing XXL");
  const sumButtons = summaryOut.interactive.type === "button"
    ? summaryOut.interactive.action.buttons.map((b) => b.reply.id)
    : [];
  assert(
    JSON.stringify(sumButtons) === JSON.stringify([
      INTERACTIVE_IDS.CONFIRM_REGISTRATION,
      INTERACTIVE_IDS.RESTART_REGISTRATION,
      INTERACTIVE_IDS.CANCEL_REGISTRATION,
    ]),
    "Summary button IDs mismatch",
  );

  // Confirm & Submit
  const doneOut = await d.sendButton(INTERACTIVE_IDS.CONFIRM_REGISTRATION);
  assert(doneOut.body.includes("AM27-WA-TEST01"), "Expected confirmation code");
  assert(doneOut.type === "interactive" && doneOut.interactive.type === "button", "Expected Main Menu nav button");
  assert(gw.createdInputs.length === 1 && gw.createdInputs[0].tshirtSize === "XXL", "Registration not saved properly");
  assert(gw.createdInputs[0].department === "Tool and Die", "Expected default department saved");

  // View status after registration
  const statusOut = await d.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  assert(statusOut.body.includes("AM27-WA-TEST01"), "Expected status code");
});

Deno.test("interactive Tamil with-family flow, language change, restart, cancel, and alumni buttons", async () => {
  const gw = new MockGateway();
  gw.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-ta-int",
    matchedAlumniId: "DTEAA-2011-0077",
    fullName: "செந்தில் குமார்",
    departmentCandidate: "Mechanical",
    passOutYear: "2011",
    hasWebRegistration: false,
  };
  const d = new ConversationDriver(null, gw, "+919876502222");

  // Choose Tamil via button
  await d.sendButton(INTERACTIVE_IDS.LANG_TA);
  assert(d.claim.preferredLanguage === "ta", "Expected Tamil");

  // Switch to EN and back to TA via CHANGE_LANGUAGE button
  const langOut = await d.sendButton(INTERACTIVE_IDS.CHANGE_LANGUAGE);
  assert(langOut.type === "interactive" && langOut.interactive.type === "button", "Expected language buttons");
  await d.sendButton(INTERACTIVE_IDS.LANG_EN);
  assert(d.claim.preferredLanguage === "en", "Expected EN switch");
  await d.sendButton(INTERACTIVE_IDS.CHANGE_LANGUAGE);
  await d.sendButton(INTERACTIVE_IDS.LANG_TA);
  assert(d.claim.preferredLanguage === "ta", "Expected TA switch back");

  // Start -> Challenge -> Skip via VERIFY_SKIP -> Cancel via T-shirt list nav
  const verifyOut = await d.sendButton(INTERACTIVE_IDS.EVENT_REGISTER);
  assert(verifyOut.type === "interactive" && verifyOut.interactive.type === "button", "Expected verify buttons");
  await d.sendButton(INTERACTIVE_IDS.VERIFY_SKIP);
  assert(d.claim.currentStep === "am27_collect_name", "Expected manual name after VERIFY_SKIP");
  await d.send("கணேஷ்");
  await d.send("2016");
  await d.sendButton(INTERACTIVE_IDS.ATTEND_FAMILY);
  assert(d.claim.currentStep === "am27_family_count", "Expected family count step");
  await d.send("2");
  // Cancel directly from T-shirt list navigation row
  const cancelFromList = await d.sendList(INTERACTIVE_IDS.CANCEL_REGISTRATION);
  assert(cancelFromList.body.includes("ரத்து செய்யப்பட்டது"), "Expected Tamil cancel confirmation");
  assert(d.claim.currentFlow === null && gw.createdInputs.length === 0, "Flow must clear on list cancel");

  // Complete matched alumnus flow using PROFILE_CONFIRM and RESTART_REGISTRATION
  await d.sendButton(INTERACTIVE_IDS.EVENT_REGISTER);
  await d.send("2011");
  assert(d.claim.currentStep === "am27_confirm_profile", "Expected confirm profile step");
  await d.sendButton(INTERACTIVE_IDS.PROFILE_CONFIRM);
  await d.sendButton(INTERACTIVE_IDS.ATTEND_FAMILY);
  await d.send("2");
  await d.sendList(INTERACTIVE_IDS.TSHIRT_3XL);
  // Restart from summary
  const restarted = await d.sendButton(INTERACTIVE_IDS.RESTART_REGISTRATION);
  assert(restarted.body.includes("தேர்ச்சி ஆண்டை"), "Restart should re-enter verify step");
  // Decline profile after verification -> manual flow -> submit
  await d.send("2011");
  await d.sendButton(INTERACTIVE_IDS.PROFILE_DECLINE);
  assert(d.claim.currentStep === "am27_collect_name", "PROFILE_DECLINE must go to manual flow");
  await d.send("கணேஷ் பாபு");
  await d.send("2014");
  await d.sendButton(INTERACTIVE_IDS.ATTEND_INDIVIDUAL);
  await d.sendList(INTERACTIVE_IDS.TSHIRT_L);
  const done = await d.sendButton(INTERACTIVE_IDS.CONFIRM_REGISTRATION);
  assert(done.body.includes("AM27-WA-TEST01"), "Expected Tamil confirmation code");
  assert(gw.createdInputs[0].registrantType === "non_alumni", "Expected non_alumni after decline");
  assert(gw.createdInputs[0].department === "Tool and Die", "Expected default department saved (TA)");
});

Deno.test("invalid, stale, malformed, and title-spoofed interactive selections are rejected safely", async () => {
  const gw = new MockGateway();
  const d = new ConversationDriver(null, gw, "+919876503333");

  // Before language selected: stale button ID and malformed interactive
  const badLang = await d.sendButton(INTERACTIVE_IDS.CONFIRM_REGISTRATION, "English");
  assert(d.claim.preferredLanguage === null, "Spoofed title 'English' must NOT set language");
  assert(badLang.body.includes("invalid or no longer active"), "Expected stale notice before language");

  const malLang = await d.sendMalformedInteractive();
  assert(d.claim.preferredLanguage === null, "Malformed interactive must not set language");
  assert(malLang.body.includes("invalid or no longer active"), "Expected notice on malformed interactive");

  // Select EN
  await d.sendButton(INTERACTIVE_IDS.LANG_EN);

  // Stale button IDs at main menu
  for (const staleId of [
    INTERACTIVE_IDS.CONFIRM_REGISTRATION,
    INTERACTIVE_IDS.TSHIRT_L,
    INTERACTIVE_IDS.ATTEND_INDIVIDUAL,
    INTERACTIVE_IDS.LANG_EN,
    INTERACTIVE_IDS.CANCEL_REGISTRATION,
    "UNKNOWN_RANDOM_ID",
  ]) {
    const out = await d.sendButton(staleId, "Register Now");
    assert(out.body.includes("invalid or no longer active"), `Expected rejection for stale ID ${staleId} at main menu`);
    assert(d.claim.currentFlow === null && d.claim.currentStep === "main_menu", "Must stay at main menu");
  }

  // Mid-flow free-text step: stale button preserves draft
  await d.sendButton(INTERACTIVE_IDS.EVENT_REGISTER);
  await d.send("Priya Devi");
  const badMid = await d.sendButton(INTERACTIVE_IDS.EVENT_REGISTER);
  assert(badMid.body.includes("invalid or no longer active"), "Expected stale rejection mid-flow");
  assert(d.claim.currentStep === "am27_collect_passout_year", "Step must be preserved");
  assert(d.claim.flowData.fullName === "Priya Devi", "Draft must be preserved");

  // Advance to summary and test translated-title spoofing!
  await d.send("2018");
  await d.sendButton(INTERACTIVE_IDS.ATTEND_INDIVIDUAL);
  await d.sendList(INTERACTIVE_IDS.TSHIRT_S);
  assert(d.claim.currentStep === "am27_confirm_summary", "Expected summary step");

  // Unknown ID with title "Confirm & Submit" must NOT submit!
  const spoofUnknown = await d.sendButton("UNKNOWN_ID", "Confirm & Submit");
  assert(spoofUnknown.body.includes("invalid or no longer active"), "Spoofed unknown ID must be rejected");
  assert(gw.createdInputs.length === 0, "Spoofed unknown ID must NOT create registration");

  // CANCEL_REGISTRATION ID with spoofed title "Confirm & Submit" MUST cancel!
  const spoofCancel = await d.sendButton(INTERACTIVE_IDS.CANCEL_REGISTRATION, "Confirm & Submit");
  assert(spoofCancel.body.includes("cancelled"), "Must route by CANCEL_REGISTRATION ID, never title");
  assert(gw.createdInputs.length === 0 && d.claim.currentFlow === null, "Cancel must clear draft without saving");
});

Deno.test("MAIN_MENU button clears active flow without resetting persistent lockout", async () => {
  const gw = new MockGateway();
  gw.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-lock-btn",
    matchedAlumniId: "DTEAA-2013-0008",
    fullName: "Locked Via Button",
    departmentCandidate: "DTE",
    passOutYear: "2013",
    hasWebRegistration: false,
  };
  const d = new ConversationDriver("en", gw, "+919876504444");

  await d.sendButton(INTERACTIVE_IDS.EVENT_REGISTER);
  await d.send("2000"); // Wrong attempt #1
  assert(d.claim.alumniVerifyFailedCount === 1, "Expected failure count 1");
  await d.sendButton(INTERACTIVE_IDS.MAIN_MENU);
  assert(d.claim.currentFlow === null && d.claim.currentStep === "main_menu", "MAIN_MENU must clear flow");
  assert(d.claim.alumniVerifyFailedCount === 1, "MAIN_MENU must NOT reset persistent failure count");
});

Deno.test("legacy conversations paused at am27_collect_department recover safely with default Tool and Die", async () => {
  // 1. EN non-alumni paused at am27_collect_department without department in flowData
  const gw1 = new MockGateway();
  const d1 = new ConversationDriver("en", gw1, "+919876505551");
  d1.claim.currentFlow = ALUMNI_MEET_2027_FLOW;
  d1.claim.currentStep = "am27_collect_department";
  d1.claim.flowData = { fullName: "Legacy EN", registrantType: "non_alumni", matchStatus: "none" };
  d1.claim.flowUpdatedAt = new Date(d1.nowMs).toISOString();

  const r1 = await d1.send("Mechanical");
  assert(r1.includes("Year of Passing"), "Expected EN legacy recovery to prompt for Year of Passing");
  assert(d1.claim.currentStep === "am27_collect_passout_year", "Expected transition to am27_collect_passout_year");
  assert(d1.claim.flowData.department === "Tool and Die", "Expected default department, ignoring typed legacy text");
  await d1.send("2012");
  await d1.sendButton(INTERACTIVE_IDS.ATTEND_INDIVIDUAL);
  await d1.sendList(INTERACTIVE_IDS.TSHIRT_M);
  const done1 = await d1.sendButton(INTERACTIVE_IDS.CONFIRM_REGISTRATION);
  assert(done1.body.includes("AM27-WA-TEST01"), "Expected legacy EN flow to complete");
  assert(gw1.createdInputs[0].department === "Tool and Die", "Expected persisted default department for EN legacy flow");

  // 2. TA non-alumni paused at am27_collect_department receiving stale interactive button
  const gw2 = new MockGateway();
  const d2 = new ConversationDriver("ta", gw2, "+919876505552");
  d2.claim.currentFlow = ALUMNI_MEET_2027_FLOW;
  d2.claim.currentStep = "am27_collect_department";
  d2.claim.flowData = { fullName: "பழைய பதிவு", registrantType: "non_alumni", matchStatus: "none" };
  d2.claim.flowUpdatedAt = new Date(d2.nowMs).toISOString();

  const r2 = await d2.sendButton(INTERACTIVE_IDS.EVENT_REGISTER);
  assert(r2.body.includes("செல்லாது") && r2.body.includes("தேர்ச்சி ஆண்டை"), "Expected Tamil stale notice and passing year prompt");
  assert(d2.claim.currentStep === "am27_collect_passout_year", "Expected transition to am27_collect_passout_year (TA)");
  assert(d2.claim.flowData.department === "Tool and Die", "Expected default department (TA)");

  // 3. Matched alumnus paused at am27_collect_department with passOutYear present
  const gw3 = new MockGateway();
  const d3 = new ConversationDriver("en", gw3, "+919876505553");
  d3.claim.currentFlow = ALUMNI_MEET_2027_FLOW;
  d3.claim.currentStep = "am27_collect_department";
  d3.claim.flowData = {
    fullName: "Legacy Alumni",
    registrantType: "matched_alumni",
    matchStatus: "phone_and_year_matched",
    matchedUserId: "u-legacy",
    passOutYear: "2006",
  };
  d3.claim.flowUpdatedAt = new Date(d3.nowMs).toISOString();

  const r3 = await d3.send("Anything");
  assert(r3.includes("How will you be attending"), "Expected matched alumnus legacy recovery to go to attendance");
  assert(d3.claim.currentStep === "am27_attendance_type", "Expected transition to am27_attendance_type");
  assert(d3.claim.flowData.department === "Tool and Die", "Expected default department for legacy matched alumnus");

  // 4. Incomplete legacy draft missing fullName recovers safely to am27_collect_name
  const gw4 = new MockGateway();
  const d4 = new ConversationDriver("en", gw4, "+919876505554");
  d4.claim.currentFlow = ALUMNI_MEET_2027_FLOW;
  d4.claim.currentStep = "am27_collect_department";
  d4.claim.flowData = { registrantType: "non_alumni", matchStatus: "none" };
  d4.claim.flowUpdatedAt = new Date(d4.nowMs).toISOString();

  const r4 = await d4.send("Tool and Die");
  assert(r4.includes("full name"), "Expected incomplete legacy draft to prompt for full name");
  assert(d4.claim.currentStep === "am27_collect_name", "Expected recovery to am27_collect_name");
  assert(d4.claim.flowData.department === "Tool and Die", "Expected default department set on recovery");
});
