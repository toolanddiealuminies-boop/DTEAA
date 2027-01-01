import {
  ALUMNI_MEET_2027_FLOW,
  ALUMNI_MEET_2027_MANAGE_FLOW,
  parsePassOutYear,
  unsupportedMessageReply,
  type Locale,
  type TshirtSize,
} from "./helpers.ts";
import {
  INTERACTIVE_IDS,
  buildMainMenuMessage,
  extractInboundTemplateButtonReply,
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
  type UnifiedRegistrationLookupResult,
  type UnifiedRegistrationRecord,
  type UpdateEventRegistrationInput,
  type UpdateEventRegistrationResult,
  type VerifiedWebRegistrationResult,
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
    title: "Grand Trio Festival & ALUMNI MEET 2027",
    eventDate: "2027-01-17",
    location: "Institute of Tool Engineering, Dindigul",
    isActive: true,
    registrationDeadline: "2027-01-16T12:30:00.000Z",
    isOpen: true,
  };
  existingByPhone = new Map<string, WhatsAppRegistrationSummary>();
  waRowVersionById = new Map<string, number>();
  waCancelledPhones = new Set<string>();
  webRegistrationsByUserId = new Map<string, UnifiedRegistrationRecord>();
  alumniByPhone = new Map<
    string,
    Array<{ userId: string; passOutYear: string; fullName: string; alumniId: string; department: string }>
  >();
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
  updatedInputs: UpdateEventRegistrationInput[] = [];
  createResultOverride?: CreateWhatsAppRegistrationResult;
  updateResultOverride?: UpdateEventRegistrationResult;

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

  async lookupRegistrationStatus(
    _eventSlug: string,
    phoneE164: string,
  ): Promise<UnifiedRegistrationLookupResult> {
    const wa = this.existingByPhone.get(phoneE164);
    if (wa) {
      return {
        lookupStatus: "found_whatsapp",
        registration: {
          source: "whatsapp",
          registrationId: wa.id,
          registrationCode: wa.registrationCode,
          userId: null,
          alumniId: wa.matchedAlumniId,
          registrantType: wa.registrantType,
          fullName: wa.fullName,
          department: wa.department,
          passOutYear: wa.passOutYear,
          phoneE164: wa.phoneE164,
          attendanceStatus: wa.attendanceStatus,
          familyMemberCount: wa.familyMemberCount,
          totalParticipants: wa.totalParticipants,
          tshirtSize: wa.tshirtSize,
          registrationStatus: "confirmed",
          rowVersion: this.waRowVersionById.get(wa.id) ?? 1,
          createdAt: wa.createdAt,
          updatedAt: wa.createdAt,
        },
        alumniMatchCount: 0,
        candidateUserId: null,
        candidatePassOutYear: null,
      };
    }

    const matches = this.alumniByPhone.get(phoneE164) ?? [];
    if (matches.length > 1) {
      return {
        lookupStatus: "ambiguous_phone_match",
        registration: null,
        alumniMatchCount: matches.length,
        candidateUserId: null,
        candidatePassOutYear: null,
      };
    }
    if (matches.length === 1) {
      const validYear = parsePassOutYear(matches[0].passOutYear);
      if (!validYear) {
        return {
          lookupStatus: "verification_unavailable",
          registration: null,
          alumniMatchCount: 1,
          candidateUserId: null,
          candidatePassOutYear: null,
        };
      }
      return {
        lookupStatus: "web_verification_required",
        registration: null,
        alumniMatchCount: 1,
        candidateUserId: matches[0].userId,
        candidatePassOutYear: validYear,
      };
    }

    if (this.waCancelledPhones.has(phoneE164)) {
      return {
        lookupStatus: "cancelled_whatsapp",
        registration: null,
        alumniMatchCount: 0,
        candidateUserId: null,
        candidatePassOutYear: null,
      };
    }

    return {
      lookupStatus: "not_found",
      registration: null,
      alumniMatchCount: 0,
      candidateUserId: null,
      candidatePassOutYear: null,
    };
  }

  async getVerifiedWebRegistration(
    _eventSlug: string,
    phoneE164: string,
    userId: string,
  ): Promise<VerifiedWebRegistrationResult> {
    const matches = this.alumniByPhone.get(phoneE164) ?? [];
    if (matches.length !== 1 || matches[0].userId !== userId) {
      return { foundStatus: "unauthorized", registration: null };
    }
    const web = this.webRegistrationsByUserId.get(userId);
    if (!web) return { foundStatus: "not_found", registration: null };
    if (web.registrationStatus === "not_attending") {
      return { foundStatus: "web_not_attending", registration: null };
    }
    return { foundStatus: "found_web", registration: { ...web } };
  }

  async updateEventRegistration(
    input: UpdateEventRegistrationInput,
  ): Promise<UpdateEventRegistrationResult> {
    this.updatedInputs.push(input);
    if (this.updateResultOverride) return this.updateResultOverride;

    if (!this.eventStatus.eventFound || !this.eventStatus.isOpen) {
      return {
        outcome: "event_closed",
        registrationSource: input.registrationSource,
        registrationId: null,
        registrationCode: null,
        alumniId: null,
        fullName: null,
        department: null,
        passOutYear: null,
        attendanceStatus: null,
        familyMemberCount: null,
        totalParticipants: null,
        tshirtSize: null,
        rowVersion: null,
        createdAt: null,
        updatedAt: null,
      };
    }

    if (input.registrationSource === "whatsapp") {
      const wa = this.existingByPhone.get(input.phoneE164);
      if (!wa) {
        return {
          outcome: this.waCancelledPhones.has(input.phoneE164)
            ? "registration_cancelled"
            : "not_found",
          registrationSource: "whatsapp",
          registrationId: null,
          registrationCode: null,
          alumniId: null,
          fullName: null,
          department: null,
          passOutYear: null,
          attendanceStatus: null,
          familyMemberCount: null,
          totalParticipants: null,
          tshirtSize: null,
          rowVersion: null,
          createdAt: null,
          updatedAt: null,
        };
      }
      if (wa.id !== input.registrationId) {
        return {
          outcome: "unauthorized",
          registrationSource: "whatsapp",
          registrationId: null,
          registrationCode: null,
          alumniId: null,
          fullName: null,
          department: null,
          passOutYear: null,
          attendanceStatus: null,
          familyMemberCount: null,
          totalParticipants: null,
          tshirtSize: null,
          rowVersion: null,
          createdAt: null,
          updatedAt: null,
        };
      }
      const curVer = this.waRowVersionById.get(wa.id) ?? 1;
      if (curVer !== input.expectedRowVersion) {
        return {
          outcome: "concurrency_conflict",
          registrationSource: "whatsapp",
          registrationId: wa.id,
          registrationCode: wa.registrationCode,
          alumniId: wa.matchedAlumniId,
          fullName: wa.fullName,
          department: wa.department,
          passOutYear: wa.passOutYear,
          attendanceStatus: wa.attendanceStatus,
          familyMemberCount: wa.familyMemberCount,
          totalParticipants: wa.totalParticipants,
          tshirtSize: wa.tshirtSize,
          rowVersion: curVer,
          createdAt: wa.createdAt,
          updatedAt: "2026-12-29T01:00:00.000Z",
        };
      }
      const updated: WhatsAppRegistrationSummary = {
        ...wa,
        attendanceStatus: input.attendanceStatus,
        familyMemberCount: input.familyMemberCount,
        totalParticipants: 1 + input.familyMemberCount,
        tshirtSize: input.tshirtSize,
      };
      this.existingByPhone.set(input.phoneE164, updated);
      const nextVer = curVer + 1;
      this.waRowVersionById.set(wa.id, nextVer);
      return {
        outcome: "updated",
        registrationSource: "whatsapp",
        registrationId: updated.id,
        registrationCode: updated.registrationCode,
        alumniId: updated.matchedAlumniId,
        fullName: updated.fullName,
        department: updated.department,
        passOutYear: updated.passOutYear,
        attendanceStatus: updated.attendanceStatus,
        familyMemberCount: updated.familyMemberCount,
        totalParticipants: updated.totalParticipants,
        tshirtSize: updated.tshirtSize,
        rowVersion: nextVer,
        createdAt: updated.createdAt,
        updatedAt: "2026-12-29T02:00:00.000Z",
      };
    }

    const matches = this.alumniByPhone.get(input.phoneE164) ?? [];
    if (
      !input.verifiedUserId ||
      matches.length !== 1 ||
      matches[0].userId !== input.verifiedUserId
    ) {
      return {
        outcome: "unauthorized",
        registrationSource: "website",
        registrationId: null,
        registrationCode: null,
        alumniId: null,
        fullName: null,
        department: null,
        passOutYear: null,
        attendanceStatus: null,
        familyMemberCount: null,
        totalParticipants: null,
        tshirtSize: null,
        rowVersion: null,
        createdAt: null,
        updatedAt: null,
      };
    }
    const web = this.webRegistrationsByUserId.get(input.verifiedUserId);
    if (!web) {
      return {
        outcome: "not_found",
        registrationSource: "website",
        registrationId: null,
        registrationCode: null,
        alumniId: null,
        fullName: null,
        department: null,
        passOutYear: null,
        attendanceStatus: null,
        familyMemberCount: null,
        totalParticipants: null,
        tshirtSize: null,
        rowVersion: null,
        createdAt: null,
        updatedAt: null,
      };
    }
    if (web.registrationId !== input.registrationId) {
      return {
        outcome: "unauthorized",
        registrationSource: "website",
        registrationId: null,
        registrationCode: null,
        alumniId: null,
        fullName: null,
        department: null,
        passOutYear: null,
        attendanceStatus: null,
        familyMemberCount: null,
        totalParticipants: null,
        tshirtSize: null,
        rowVersion: null,
        createdAt: null,
        updatedAt: null,
      };
    }
    if (web.registrationStatus === "not_attending") {
      return {
        outcome: "registration_cancelled",
        registrationSource: "website",
        registrationId: web.registrationId,
        registrationCode: null,
        alumniId: web.alumniId,
        fullName: web.fullName,
        department: web.department,
        passOutYear: web.passOutYear,
        attendanceStatus: web.attendanceStatus,
        familyMemberCount: web.familyMemberCount,
        totalParticipants: web.totalParticipants,
        tshirtSize: web.tshirtSize,
        rowVersion: web.rowVersion,
        createdAt: web.createdAt,
        updatedAt: web.updatedAt,
      };
    }
    if (web.rowVersion !== input.expectedRowVersion) {
      return {
        outcome: "concurrency_conflict",
        registrationSource: "website",
        registrationId: web.registrationId,
        registrationCode: null,
        alumniId: web.alumniId,
        fullName: web.fullName,
        department: web.department,
        passOutYear: web.passOutYear,
        attendanceStatus: web.attendanceStatus,
        familyMemberCount: web.familyMemberCount,
        totalParticipants: web.totalParticipants,
        tshirtSize: web.tshirtSize,
        rowVersion: web.rowVersion,
        createdAt: web.createdAt,
        updatedAt: web.updatedAt,
      };
    }
    const updatedWeb: UnifiedRegistrationRecord = {
      ...web,
      attendanceStatus: input.attendanceStatus,
      familyMemberCount: input.familyMemberCount,
      totalParticipants: 1 + input.familyMemberCount,
      tshirtSize: input.tshirtSize as TshirtSize,
      rowVersion: web.rowVersion + 1,
      updatedAt: "2026-12-29T02:00:00.000Z",
    };
    this.webRegistrationsByUserId.set(input.verifiedUserId, updatedWeb);
    return {
      outcome: "updated",
      registrationSource: "website",
      registrationId: updatedWeb.registrationId,
      registrationCode: null,
      alumniId: updatedWeb.alumniId,
      fullName: updatedWeb.fullName,
      department: updatedWeb.department,
      passOutYear: updatedWeb.passOutYear,
      attendanceStatus: updatedWeb.attendanceStatus,
      familyMemberCount: updatedWeb.familyMemberCount,
      totalParticipants: updatedWeb.totalParticipants,
      tshirtSize: updatedWeb.tshirtSize,
      rowVersion: updatedWeb.rowVersion,
      createdAt: updatedWeb.createdAt,
      updatedAt: updatedWeb.updatedAt,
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

  async sendTemplateButton(rawButton: unknown): Promise<OutboundReply> {
    const templateButtonReply = extractInboundTemplateButtonReply(rawButton);
    const out = await processWhatsAppMessage({
      claim: this.claim,
      phoneE164: this.phoneE164,
      messageType: "button",
      textBody: undefined,
      templateButtonReply,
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
  assert(noStatus.body.includes("No Grand Trio Festival & ALUMNI MEET 2027"), "Expected not-found notice");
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

Deno.test("Option A: new user REGISTER stores pendingAction and auto-starts EN/TA registration after language selection", async () => {
  // 1. REGISTER (with whitespace/casing) -> bilingual prompt + pendingAction; LANG_EN button -> immediate EN registration
  const gwEn = new MockGateway();
  const dEn = new ConversationDriver(null, gwEn, "+919876506001");
  const promptEn = await dEn.send("  REGISTER  ");
  assert(promptEn.includes("choose your language"), "Expected bilingual language prompt");
  assert(dEn.lastOutbound?.type === "interactive" && dEn.lastOutbound.interactive.type === "button", "Expected language buttons");
  assert(dEn.claim.currentStep === "choose_language", "Expected choose_language step");
  assert(dEn.claim.currentFlow === null, "Expected no active flow yet");
  assert(dEn.claim.flowData.pendingAction === "start_am27_registration", "Expected pendingAction stored");

  // Unknown text and stale interactive reply keep pendingAction intact
  const rePrompt = await dEn.send("maybe later");
  assert(rePrompt.includes("choose your language"), "Expected language re-prompt");
  assert(dEn.claim.flowData.pendingAction === "start_am27_registration", "Pending action must be preserved on invalid text");
  const staleBtn = await dEn.sendButton(INTERACTIVE_IDS.EVENT_REGISTER, "English");
  assert(staleBtn.body.includes("invalid or no longer active"), "Expected stale notice");
  assert(dEn.claim.flowData.pendingAction === "start_am27_registration", "Pending action must be preserved on stale button");

  const startEn = await dEn.sendButton(INTERACTIVE_IDS.LANG_EN);
  assert(dEn.claim.preferredLanguage === "en", "Expected EN language saved");
  assert(dEn.claim.currentFlow === ALUMNI_MEET_2027_FLOW, "Expected Grand Trio Festival & ALUMNI MEET 2027 flow started immediately");
  assert(dEn.claim.currentStep === "am27_collect_name", "Expected name prompt directly without main menu");
  assert(startEn.body.includes("full name"), "Expected English name prompt");
  assert(!startEn.body.includes("View My Registration"), "Must skip main menu");
  assert(!("pendingAction" in dEn.claim.flowData), "pendingAction must be cleared");

  // 2. Text language choice ("1" / "English") also auto-starts English registration
  const gwTextEn = new MockGateway();
  const dTextEn = new ConversationDriver(null, gwTextEn, "+919876506002");
  await dTextEn.send("register");
  const textStartEn = await dTextEn.send("English");
  assert(dTextEn.claim.preferredLanguage === "en", "Expected EN language saved via text");
  assert(dTextEn.claim.currentStep === "am27_collect_name", "Expected direct registration start via text");
  assert(textStartEn.includes("full name"), "Expected EN name prompt");
  assert(!("pendingAction" in dTextEn.claim.flowData), "pendingAction must be cleared");

  // 3. Tamil path via "பதிவு" + LANG_TA button for matched alumnus (zero PII before verify)
  const gwTa = new MockGateway();
  gwTa.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-new-ta",
    matchedAlumniId: "DTEAA-2011-0099",
    fullName: "கண்ணன்",
    departmentCandidate: "Tool and Die",
    passOutYear: "2011",
    hasWebRegistration: false,
  };
  const dTa = new ConversationDriver(null, gwTa, "+919876506003");
  await dTa.send("பதிவு");
  assert(dTa.claim.flowData.pendingAction === "start_am27_registration", "Expected pendingAction for Tamil REGISTER");
  const startTa = await dTa.sendButton(INTERACTIVE_IDS.LANG_TA);
  assert(dTa.claim.preferredLanguage === "ta", "Expected TA language saved");
  assert(dTa.claim.currentFlow === ALUMNI_MEET_2027_FLOW, "Expected flow started in TA");
  assert(dTa.claim.currentStep === "am27_verify_alumni", "Expected alumni verify step");
  assert(startTa.body.includes("தேர்ச்சி ஆண்டை"), "Expected Tamil verify prompt");
  assert(!startTa.body.includes("கண்ணன்") && !startTa.body.includes("DTEAA-2011-0099"), "Must leak zero PII before verify");
  assert(!("pendingAction" in dTa.claim.flowData), "pendingAction must be cleared");

  // Text language choice ("2" / "தமிழ்") also auto-starts Tamil registration
  const gwTextTa = new MockGateway();
  const dTextTa = new ConversationDriver(null, gwTextTa, "+919876506004");
  await dTextTa.send("REGISTER");
  const textStartTa = await dTextTa.send("2");
  assert(dTextTa.claim.preferredLanguage === "ta", "Expected TA language saved via text '2'");
  assert(dTextTa.claim.currentStep === "am27_collect_name", "Expected TA name prompt");
  assert(textStartTa.includes("முழு பெயரை"), "Expected Tamil name prompt");

  // 4. Already registered or closed event clears pendingAction, saves language, and shows notice
  const gwDup = new MockGateway();
  gwDup.existingByPhone.set("+919876506005", {
    id: "dup-new-1",
    registrationCode: "AM27-WA-DUP01",
    registrantType: "non_alumni",
    matchedAlumniId: null,
    fullName: "Existing User",
    department: "Tool and Die",
    passOutYear: "2018",
    phoneE164: "+919876506005",
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "L",
    createdAt: "2026-12-27T10:00:00.000Z",
  });
  const dDup = new ConversationDriver(null, gwDup, "+919876506005");
  await dDup.send("REGISTER");
  const dupOut = await dDup.sendButton(INTERACTIVE_IDS.LANG_EN);
  assert(dDup.claim.preferredLanguage === "en", "Language must still be saved");
  assert(dDup.claim.currentFlow === null && dDup.claim.currentStep === "main_menu", "Should remain in main_menu");
  assert(!("pendingAction" in dDup.claim.flowData), "pendingAction must be cleared");
  assert(dupOut.body.includes("already registered") && dupOut.body.includes("AM27-WA-DUP01"), "Expected duplicate notice");

  const gwClosed = new MockGateway();
  gwClosed.eventStatus = { ...gwClosed.eventStatus, isOpen: false };
  const dClosed = new ConversationDriver(null, gwClosed, "+919876506006");
  await dClosed.send("REGISTER");
  const closedOut = await dClosed.sendButton(INTERACTIVE_IDS.LANG_EN);
  assert(dClosed.claim.preferredLanguage === "en", "Language must still be saved when closed");
  assert(dClosed.claim.currentFlow === null && !("pendingAction" in dClosed.claim.flowData), "pendingAction must be cleared when closed");
  assert(closedOut.body.includes("closed"), "Expected closed notice");

  // 5. Expired pendingAction (>24h) falls back to main menu instead of starting registration
  const gwExp = new MockGateway();
  const dExp = new ConversationDriver(null, gwExp, "+919876506007");
  await dExp.send("REGISTER");
  dExp.nowMs += 25 * 60 * 60 * 1000;
  const expOut = await dExp.sendButton(INTERACTIVE_IDS.LANG_EN);
  assert(dExp.claim.currentFlow === null && dExp.claim.currentStep === "main_menu", "Expired pendingAction must land on main menu");
  assert(!("pendingAction" in dExp.claim.flowData), "Expired pendingAction must be cleared");
  assert(expOut.body === buildMainMenuMessage("en").body, "Expected normal main menu after expired pendingAction");
});

Deno.test("Option A: new user sending HI, MENU, CANCEL, or MAIN_MENU button clears pendingAction", async () => {
  for (const resetCmd of ["HI", "MENU", "CANCEL"]) {
    const gw = new MockGateway();
    const d = new ConversationDriver(null, gw, "+919876506010");
    await d.send("REGISTER");
    assert(d.claim.flowData.pendingAction === "start_am27_registration", "Expected pendingAction set");
    const resetPrompt = await d.send(resetCmd);
    assert(resetPrompt.includes("choose your language"), `Expected language prompt after ${resetCmd}`);
    assert(Object.keys(d.claim.flowData).length === 0, `${resetCmd} must clear pendingAction`);
    const afterLang = await d.sendButton(INTERACTIVE_IDS.LANG_EN);
    assert(d.claim.currentFlow === null && d.claim.currentStep === "main_menu", `Expected main_menu after ${resetCmd} + LANG_EN`);
    assert(afterLang.body === buildMainMenuMessage("en").body, `Expected main menu body after ${resetCmd}`);
  }

  // Interactive MAIN_MENU / CANCEL_REGISTRATION nav before choosing language also clears pendingAction
  const gwNav = new MockGateway();
  const dNav = new ConversationDriver(null, gwNav, "+919876506011");
  await dNav.send("REGISTER");
  await dNav.sendButton(INTERACTIVE_IDS.CANCEL_REGISTRATION);
  assert(Object.keys(dNav.claim.flowData).length === 0, "CANCEL_REGISTRATION nav must clear pendingAction");
  const navAfterLang = await dNav.sendButton(INTERACTIVE_IDS.LANG_TA);
  assert(dNav.claim.currentFlow === null && navAfterLang.body === buildMainMenuMessage("ta").body, "Expected Tamil main menu");
});

Deno.test("Option A: returning user REGISTER/பதிவு works across main_menu, change_language, active flow, name step, and expired draft", async () => {
  // 1. main_menu (EN REGISTER and TA பதிவு)
  const gwMenu = new MockGateway();
  const dEnMenu = new ConversationDriver("en", gwMenu, "+919876506020");
  const rEnMenu = await dEnMenu.send("REGISTER");
  assert(dEnMenu.claim.currentFlow === ALUMNI_MEET_2027_FLOW && dEnMenu.claim.currentStep === "am27_collect_name", "Expected registration start from EN main_menu");
  assert(rEnMenu.includes("full name"), "Expected EN name prompt");

  const dTaMenu = new ConversationDriver("ta", gwMenu, "+919876506021");
  const rTaMenu = await dTaMenu.send("பதிவு");
  assert(dTaMenu.claim.currentFlow === ALUMNI_MEET_2027_FLOW && dTaMenu.claim.currentStep === "am27_collect_name", "Expected registration start from TA main_menu");
  assert(rTaMenu.includes("முழு பெயரை"), "Expected TA name prompt");

  // 2. change_language (EN and TA)
  const dEnLang = new ConversationDriver("en", gwMenu, "+919876506022");
  await dEnLang.sendButton(INTERACTIVE_IDS.CHANGE_LANGUAGE);
  assert(dEnLang.claim.currentStep === "change_language", "Expected change_language step");
  const rEnFromLang = await dEnLang.send("REGISTER");
  assert(dEnLang.claim.currentFlow === ALUMNI_MEET_2027_FLOW && dEnLang.claim.currentStep === "am27_collect_name", "Expected registration start from change_language (EN)");
  assert(rEnFromLang.includes("full name"), "Expected EN name prompt from change_language");

  const dTaLang = new ConversationDriver("ta", gwMenu, "+919876506023");
  await dTaLang.sendButton(INTERACTIVE_IDS.CHANGE_LANGUAGE);
  const rTaFromLang = await dTaLang.send("REGISTER");
  assert(dTaLang.claim.currentFlow === ALUMNI_MEET_2027_FLOW && dTaLang.claim.currentStep === "am27_collect_name", "Expected registration start from change_language (TA)");
  assert(rTaFromLang.includes("முழு பெயரை"), "Expected TA name prompt from change_language");

  // 3. Active mid-flow restart (am27_tshirt_size) and verify "1" is NOT global
  const dMid = new ConversationDriver("en", gwMenu, "+919876506024");
  await dMid.send("REGISTER");
  await dMid.send("Register Kumar"); // Multi-word name containing "register" MUST be accepted
  assert(dMid.claim.flowData.fullName === "Register Kumar", "Multi-word name 'Register Kumar' must be accepted");
  await dMid.send("2015");
  // Numeric "1" inside am27_attendance_type MUST select Attend Individually, NOT restart registration
  const rAttOne = await dMid.send("1");
  assert(dMid.claim.currentStep === "am27_tshirt_size" && rAttOne.includes("T-shirt size"), "Numeric '1' must stay scoped to current step");
  const rRestart = await dMid.send("REGISTER");
  assert(dMid.claim.currentStep === "am27_collect_name", "REGISTER mid-flow must restart cleanly");
  assert(!("fullName" in dMid.claim.flowData) && !("passOutYear" in dMid.claim.flowData), "Old draft fields must be cleared on restart");
  assert(rRestart.includes("full name"), "Expected fresh name prompt");

  // 4. At am27_collect_name: REGISTER and பதிவு MUST NOT be stored as fullName
  const rNameReg = await dMid.send("REGISTER");
  assert(dMid.claim.currentStep === "am27_collect_name", "REGISTER at name step must stay at name prompt (restarted)");
  assert(dMid.claim.flowData.fullName !== "REGISTER", "REGISTER must NOT be stored as fullName");
  assert(rNameReg.includes("full name"), "Expected fresh name prompt after REGISTER at name step");

  const rNameTa = await dMid.send("பதிவு");
  assert(dMid.claim.currentStep === "am27_collect_name", "பதிவு at name step must restart cleanly");
  assert(dMid.claim.flowData.fullName !== "பதிவு", "பதிவு must NOT be stored as fullName");
  assert(rNameTa.includes("full name"), "Expected fresh name prompt after பதிவு at name step");

  // 5. Expired draft (>24h): REGISTER starts fresh registration instead of session-expired main menu
  const dExp = new ConversationDriver("en", gwMenu, "+919876506025");
  await dExp.send("REGISTER");
  dExp.nowMs += 25 * 60 * 60 * 1000;
  const rFresh = await dExp.send("REGISTER");
  assert(dExp.claim.currentFlow === ALUMNI_MEET_2027_FLOW && dExp.claim.currentStep === "am27_collect_name", "REGISTER on expired draft must start fresh flow");
  assert(rFresh.includes("full name") && !rFresh.includes("expired"), "Expected fresh registration prompt, not expired main menu");
});

Deno.test("Option A: REGISTER preserves alumni lockout (H-1), duplicate protections, and EVENT_REGISTER boundaries", async () => {
  // 1. Persistent 2-attempt / 24h alumni verification lockout survives REGISTER
  const gwLock = new MockGateway();
  let lookupCalls = 0;
  const origLookup = gwLock.lookupAlumniByPhone.bind(gwLock);
  gwLock.lookupAlumniByPhone = async (slug, phone) => {
    lookupCalls += 1;
    return await origLookup(slug, phone);
  };
  gwLock.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-lock-reg",
    matchedAlumniId: "DTEAA-2013-0044",
    fullName: "Secret Lock User",
    departmentCandidate: "Tool and Die",
    passOutYear: "2013",
    hasWebRegistration: false,
  };
  const dLock = new ConversationDriver("en", gwLock, "+919876506030");
  await dLock.send("REGISTER");
  assert(lookupCalls === 1, "Expected initial lookup");
  await dLock.send("2000"); // Wrong attempt #1
  assert(dLock.claim.alumniVerifyFailedCount === 1, "Expected failure count = 1");

  await dLock.send("REGISTER");
  assert(dLock.claim.alumniVerifyFailedCount === 1, "REGISTER must NOT reset failure count");
  const rLocked = await dLock.send("2001"); // Wrong attempt #2 -> lockout
  assert(!rLocked.includes("Secret Lock User"), "Must leak zero PII on lockout");
  assert(dLock.claim.alumniVerifyLockedUntil !== null, "Expected persistent lockout timestamp");

  const callsBeforeLocked = lookupCalls;
  const rDuringLock = await dLock.send("REGISTER");
  assert(lookupCalls === callsBeforeLocked, "REGISTER during lockout must skip alumni lookup");
  assert(dLock.claim.currentStep === "am27_collect_name", "Locked REGISTER must go straight to manual flow");
  assert(!rDuringLock.includes("Secret Lock User"), "Locked REGISTER must leak zero PII");

  // 2. Duplicate protections: WhatsApp phone, cross-channel web, and matched alumni
  const gwDup = new MockGateway();
  gwDup.existingByPhone.set("+919876506031", {
    id: "ex-1",
    registrationCode: "AM27-WA-EX001",
    registrantType: "non_alumni",
    matchedAlumniId: null,
    fullName: "Phone Dup",
    department: "Tool and Die",
    passOutYear: "2016",
    phoneE164: "+919876506031",
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "M",
    createdAt: "2026-12-27T10:00:00.000Z",
  });
  const dPhoneDup = new ConversationDriver("en", gwDup, "+919876506031");
  const rPhoneDup = await dPhoneDup.send("REGISTER");
  assert(rPhoneDup.includes("already registered") && rPhoneDup.includes("AM27-WA-EX001"), "Phone duplicate must be blocked on REGISTER");

  const gwWeb = new MockGateway();
  gwWeb.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-web-reg",
    matchedAlumniId: "DTEAA-2017-0012",
    fullName: "Web Dup User",
    departmentCandidate: "Tool and Die",
    passOutYear: "2017",
    hasWebRegistration: true,
  };
  const dWeb = new ConversationDriver("en", gwWeb, "+919876506032");
  const rWebChallenge = await dWeb.send("REGISTER");
  assert(!rWebChallenge.includes("website") && !rWebChallenge.includes("Web Dup User"), "Must not reveal web reg before verify");
  const rWebAfter = await dWeb.send("2017");
  assert(rWebAfter.includes("DTEAA website"), "Cross-channel web duplicate must be blocked after verify");

  const gwMatchedDup = new MockGateway();
  gwMatchedDup.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-matched-dup",
    matchedAlumniId: "DTEAA-2014-0022",
    fullName: "Matched Dup",
    departmentCandidate: "Tool and Die",
    passOutYear: "2014",
    hasWebRegistration: false,
  };
  gwMatchedDup.createResultOverride = {
    outcome: "already_registered_matched_alumni",
    registrationId: "other-reg",
    registrationCode: "AM27-WA-OTHER2",
    fullName: "Matched Dup",
    department: "Tool and Die",
    passOutYear: "2014",
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "L",
    createdAt: "2026-12-27T09:00:00.000Z",
  };
  const dMatchedDup = new ConversationDriver("en", gwMatchedDup, "+919876506033");
  await dMatchedDup.send("REGISTER");
  await dMatchedDup.send("2014");
  await dMatchedDup.sendButton(INTERACTIVE_IDS.PROFILE_CONFIRM);
  await dMatchedDup.sendButton(INTERACTIVE_IDS.ATTEND_INDIVIDUAL);
  await dMatchedDup.sendList(INTERACTIVE_IDS.TSHIRT_L);
  const rMatchedDup = await dMatchedDup.sendButton(INTERACTIVE_IDS.CONFIRM_REGISTRATION);
  assert(rMatchedDup.body.includes("already registered"), "Matched alumni duplicate must be blocked");
  assert(!rMatchedDup.body.includes("+919876506033") && !rMatchedDup.body.includes("AM27-WA-OTHER2"), "Must not leak other phone details");

  // 3. Plain text "EVENT_REGISTER" is NOT recognized; interactive EVENT_REGISTER stays scoped to main_menu
  const gwBtn = new MockGateway();
  const dBtn = new ConversationDriver("en", gwBtn, "+919876506034");
  const rPlainEvent = await dBtn.send("EVENT_REGISTER");
  assert(dBtn.claim.currentFlow === null && dBtn.claim.currentStep === "main_menu", "Plain text EVENT_REGISTER must not start registration");
  assert(rPlainEvent.includes("Please tap one of the options below"), "Expected main menu fallback for text EVENT_REGISTER");

  const rBtnStart = await dBtn.sendButton(INTERACTIVE_IDS.EVENT_REGISTER);
  assert(dBtn.claim.currentFlow === ALUMNI_MEET_2027_FLOW && rBtnStart.body.includes("full name"), "Interactive EVENT_REGISTER must still work from main_menu");
  await dBtn.send("Suresh");
  const rStaleBtn = await dBtn.sendButton(INTERACTIVE_IDS.EVENT_REGISTER);
  assert(rStaleBtn.body.includes("invalid or no longer active"), "Stale interactive EVENT_REGISTER mid-flow must be rejected");
  assert(dBtn.claim.currentStep === "am27_collect_passout_year" && dBtn.claim.flowData.fullName === "Suresh", "Draft must be preserved on stale EVENT_REGISTER button");
});

Deno.test("Option A: hasActivePendingRegistration fails closed on missing/invalid/expired flowUpdatedAt", async () => {
  const baseNowMs = Date.parse("2026-12-28T12:00:00.000Z");
  const twentyFourHoursMs = 24 * 60 * 60 * 1000;

  // 1. Missing flowUpdatedAt (null and empty string) -> falls back to main_menu and clears pendingAction
  for (const missingTs of [null, ""]) {
    const gw = new MockGateway();
    const d = new ConversationDriver(null, gw, "+919876506040", baseNowMs);
    d.claim.flowData = { pendingAction: "start_am27_registration" };
    d.claim.flowUpdatedAt = missingTs;
    const out = await d.sendButton(INTERACTIVE_IDS.LANG_EN);
    assert(
      d.claim.currentFlow === null && d.claim.currentStep === "main_menu",
      `Expected main_menu for missing flowUpdatedAt (${String(missingTs)})`,
    );
    assert(!("pendingAction" in d.claim.flowData), "pendingAction must be cleared when flowUpdatedAt is missing");
    assert(out.body === buildMainMenuMessage("en").body, "Expected normal main menu when flowUpdatedAt is missing");
  }

  // 2. Invalid flowUpdatedAt -> falls back to main_menu and clears pendingAction
  {
    const gw = new MockGateway();
    const d = new ConversationDriver(null, gw, "+919876506041", baseNowMs);
    d.claim.flowData = { pendingAction: "start_am27_registration" };
    d.claim.flowUpdatedAt = "not-a-timestamp";
    const out = await d.sendButton(INTERACTIVE_IDS.LANG_TA);
    assert(
      d.claim.currentFlow === null && d.claim.currentStep === "main_menu",
      "Expected main_menu for invalid flowUpdatedAt",
    );
    assert(!("pendingAction" in d.claim.flowData), "pendingAction must be cleared when flowUpdatedAt is invalid");
    assert(out.body === buildMainMenuMessage("ta").body, "Expected Tamil main menu when flowUpdatedAt is invalid");
  }

  // 3. Valid timestamp within 24 hours (23h elapsed and exact 24h boundary) -> starts registration immediately
  for (const elapsedMs of [23 * 60 * 60 * 1000, twentyFourHoursMs]) {
    const gw = new MockGateway();
    const d = new ConversationDriver(null, gw, "+919876506042", baseNowMs);
    d.claim.flowData = { pendingAction: "start_am27_registration" };
    d.claim.flowUpdatedAt = new Date(baseNowMs - elapsedMs).toISOString();
    const out = await d.sendButton(INTERACTIVE_IDS.LANG_EN);
    assert(
      d.claim.currentFlow === ALUMNI_MEET_2027_FLOW && d.claim.currentStep === "am27_collect_name",
      `Expected immediate registration start for valid elapsedMs=${elapsedMs}`,
    );
    assert(!("pendingAction" in d.claim.flowData), "pendingAction must be cleared on registration start");
    assert(out.body.includes("full name"), "Expected name prompt for valid timestamp within TTL");
  }

  // 4. Timestamp older than 24 hours (24h + 1ms) -> falls back to main_menu and clears pendingAction
  {
    const gw = new MockGateway();
    const d = new ConversationDriver(null, gw, "+919876506043", baseNowMs);
    d.claim.flowData = { pendingAction: "start_am27_registration" };
    d.claim.flowUpdatedAt = new Date(baseNowMs - twentyFourHoursMs - 1).toISOString();
    const out = await d.sendButton(INTERACTIVE_IDS.LANG_EN);
    assert(
      d.claim.currentFlow === null && d.claim.currentStep === "main_menu",
      "Expected main_menu for timestamp older than 24h",
    );
    assert(!("pendingAction" in d.claim.flowData), "pendingAction must be cleared when timestamp is older than 24h");
    assert(out.body === buildMainMenuMessage("en").body, "Expected normal main menu when timestamp is older than 24h");
  }
});

Deno.test("template Quick Reply: new users get language selection and auto-start EN/TA registration", async () => {
  const cases = [
    {
      label: "Register Now",
      button: { payload: "Register Now", text: "Register Now" },
      localeBtn: INTERACTIVE_IDS.LANG_EN,
      expectedLang: "en" as const,
      expectedText: "full name",
    },
    {
      label: "custom REGISTER payload",
      button: { payload: "REGISTER", text: "Join Meet" },
      localeBtn: INTERACTIVE_IDS.LANG_EN,
      expectedLang: "en" as const,
      expectedText: "full name",
    },
    {
      label: "EVENT_REGISTER payload",
      button: { payload: "EVENT_REGISTER", text: "Register Now" },
      localeBtn: INTERACTIVE_IDS.LANG_TA,
      expectedLang: "ta" as const,
      expectedText: "முழு பெயரை",
    },
    {
      label: "Tamil பதிவு செய்க",
      button: { payload: "பதிவு செய்க", text: "பதிவு செய்க" },
      localeBtn: INTERACTIVE_IDS.LANG_TA,
      expectedLang: "ta" as const,
      expectedText: "முழு பெயரை",
    },
  ];

  for (const [idx, c] of cases.entries()) {
    const gw = new MockGateway();
    const d = new ConversationDriver(null, gw, `+91987650700${idx}`);
    const prompt = await d.sendTemplateButton(c.button);
    assert(
      prompt.type === "interactive" && prompt.interactive.type === "button",
      `${c.label}: expected language buttons`,
    );
    assert(
      d.claim.currentStep === "choose_language" &&
        d.claim.currentFlow === null &&
        d.claim.flowData.pendingAction === "start_am27_registration",
      `${c.label}: expected pendingAction stored at choose_language`,
    );

    const started = await d.sendButton(c.localeBtn);
    assert(
      d.claim.preferredLanguage === c.expectedLang,
      `${c.label}: expected saved language ${c.expectedLang}`,
    );
    assert(
      d.claim.currentFlow === ALUMNI_MEET_2027_FLOW &&
        d.claim.currentStep === "am27_collect_name",
      `${c.label}: expected immediate registration start`,
    );
    assert(
      started.body.includes(c.expectedText) &&
        !started.body.includes("View My Registration"),
      `${c.label}: expected registration prompt without main menu`,
    );
    assert(
      !("pendingAction" in d.claim.flowData),
      `${c.label}: pendingAction must be cleared`,
    );
  }
});

Deno.test("template Quick Reply: returning users, mid-flow restart, expired draft, lockout, and duplicate protection", async () => {
  // 1. Returning users from main_menu and change_language (EN and TA)
  const gw = new MockGateway();
  const dEnMenu = new ConversationDriver("en", gw, "+919876507010");
  const rEnMenu = await dEnMenu.sendTemplateButton({
    payload: "Register Now",
    text: "Register Now",
  });
  assert(
    dEnMenu.claim.currentFlow === ALUMNI_MEET_2027_FLOW &&
      dEnMenu.claim.currentStep === "am27_collect_name" &&
      rEnMenu.body.includes("full name"),
    "EN main_menu Quick Reply should start registration",
  );

  const dTaLang = new ConversationDriver("ta", gw, "+919876507011");
  await dTaLang.sendButton(INTERACTIVE_IDS.CHANGE_LANGUAGE);
  const rTaLang = await dTaLang.sendTemplateButton({
    payload: "பதிவு செய்க",
    text: "பதிவு செய்க",
  });
  assert(
    dTaLang.claim.currentFlow === ALUMNI_MEET_2027_FLOW &&
      dTaLang.claim.currentStep === "am27_collect_name" &&
      rTaLang.body.includes("முழு பெயரை"),
    "TA change_language Quick Reply should start registration in Tamil",
  );

  // 2. At am27_collect_name, Quick Reply restarts cleanly without saving label as fullName
  await dEnMenu.sendTemplateButton({
    payload: "Register Now",
    text: "Register Now",
  });
  assert(
    dEnMenu.claim.currentStep === "am27_collect_name" &&
      dEnMenu.claim.flowData.fullName !== "Register Now",
    "Quick Reply must not be stored as fullName",
  );

  // 3. Mid-flow restart clears prior draft fields
  await dEnMenu.send("Anbu Selvan");
  await dEnMenu.send("2014");
  assert(
    dEnMenu.claim.currentStep === "am27_attendance_type",
    "Expected attendance step",
  );
  await dEnMenu.sendTemplateButton({
    payload: "REGISTER",
    text: "Register Now",
  });
  assert(
    dEnMenu.claim.currentStep === "am27_collect_name" &&
      !("fullName" in dEnMenu.claim.flowData) &&
      !("passOutYear" in dEnMenu.claim.flowData),
    "Mid-flow Quick Reply must clear old draft and restart cleanly",
  );

  // 4. Expired draft (>24h) starts fresh registration
  const dExp = new ConversationDriver("en", gw, "+919876507012");
  await dExp.sendTemplateButton({
    payload: "Register Now",
    text: "Register Now",
  });
  dExp.nowMs += 25 * 60 * 60 * 1000;
  const rFresh = await dExp.sendTemplateButton({
    payload: "Register Now",
    text: "Register Now",
  });
  assert(
    dExp.claim.currentFlow === ALUMNI_MEET_2027_FLOW &&
      dExp.claim.currentStep === "am27_collect_name" &&
      !rFresh.body.includes("expired"),
    "Expired draft Quick Reply must start fresh registration",
  );

  // 5. Persistent 2-attempt / 24h alumni verification lockout survives Quick Reply
  const gwLock = new MockGateway();
  let lookupCalls = 0;
  const origLookup = gwLock.lookupAlumniByPhone.bind(gwLock);
  gwLock.lookupAlumniByPhone = async (slug, phone) => {
    lookupCalls += 1;
    return await origLookup(slug, phone);
  };
  gwLock.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-qr-lock",
    matchedAlumniId: "DTEAA-2013-0088",
    fullName: "Private Alumni",
    departmentCandidate: "Tool and Die",
    passOutYear: "2013",
    hasWebRegistration: false,
  };
  const dLock = new ConversationDriver("en", gwLock, "+919876507013");
  await dLock.sendTemplateButton({
    payload: "Register Now",
    text: "Register Now",
  });
  assert(lookupCalls === 1, "Expected initial alumni lookup");
  await dLock.send("2000");
  await dLock.sendTemplateButton({
    payload: "Register Now",
    text: "Register Now",
  });
  assert(
    dLock.claim.alumniVerifyFailedCount === 1,
    "Quick Reply must not reset verify failure count",
  );
  const rLock = await dLock.send("2001");
  assert(
    dLock.claim.alumniVerifyLockedUntil !== null &&
      !rLock.includes("Private Alumni"),
    "Expected lockout with zero PII leak",
  );
  const callsBeforeLocked = lookupCalls;
  const rDuringLock = await dLock.sendTemplateButton({
    payload: "Register Now",
    text: "Register Now",
  });
  assert(
    lookupCalls === callsBeforeLocked &&
      dLock.claim.currentStep === "am27_collect_name" &&
      !rDuringLock.body.includes("Private Alumni"),
    "Quick Reply during lockout must skip lookup and leak zero PII",
  );

  // 6. Duplicate protections remain intact (WhatsApp phone, web duplicate, matched alumni)
  const gwDup = new MockGateway();
  gwDup.existingByPhone.set("+919876507014", {
    id: "qr-dup-1",
    registrationCode: "AM27-WA-QR001",
    registrantType: "non_alumni",
    matchedAlumniId: null,
    fullName: "Existing QR User",
    department: "Tool and Die",
    passOutYear: "2015",
    phoneE164: "+919876507014",
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "L",
    createdAt: "2026-12-27T10:00:00.000Z",
  });
  const dPhoneDup = new ConversationDriver("en", gwDup, "+919876507014");
  const rPhoneDup = await dPhoneDup.sendTemplateButton({
    payload: "Register Now",
    text: "Register Now",
  });
  assert(
    rPhoneDup.body.includes("already registered") &&
      rPhoneDup.body.includes("AM27-WA-QR001"),
    "Phone duplicate must be blocked via Quick Reply",
  );

  const gwWeb = new MockGateway();
  gwWeb.alumniLookup = {
    matchCount: 1,
    matchedUserId: "u-qr-web",
    matchedAlumniId: "DTEAA-2016-0055",
    fullName: "Web QR User",
    departmentCandidate: "Tool and Die",
    passOutYear: "2016",
    hasWebRegistration: true,
  };
  const dWeb = new ConversationDriver("en", gwWeb, "+919876507015");
  const rWebChal = await dWeb.sendTemplateButton({
    payload: "Register Now",
    text: "Register Now",
  });
  assert(
    !rWebChal.body.includes("website") &&
      !rWebChal.body.includes("Web QR User"),
    "Must not reveal web registration before verify",
  );
  const rWebDone = await dWeb.send("2016");
  assert(
    rWebDone.includes("DTEAA website"),
    "Web duplicate must be blocked after verify",
  );
});

Deno.test("template Quick Reply: unrecognized, spoofed, numeric, and malformed buttons preserve state and interactive flows", async () => {
  const gw = new MockGateway();
  const d = new ConversationDriver("en", gw, "+919876507020");

  // Start via existing interactive EVENT_REGISTER button from main_menu
  await d.sendButton(INTERACTIVE_IDS.EVENT_REGISTER);
  await d.send("Murali");
  assert(
    d.claim.currentStep === "am27_collect_passout_year",
    "Expected passout year step",
  );

  const rejectedButtons = [
    { payload: "Stop Promotions", text: "Stop Promotions" },
    { payload: "OPT_OUT", text: "Register Now" }, // payload takes precedence
    { payload: "", text: "Register Now" }, // blank payload must not fall back
    { payload: "   ", text: "Register Now" },
    { payload: 12345, text: "Register Now" }, // non-string payload
    { payload: "x".repeat(257), text: "Register Now" }, // oversized payload
    { payload: "REGISTER", text: "   " }, // blank text rejects whole button
    { payload: "REGISTER", text: "y".repeat(257) }, // oversized text
    { payload: "Learn More", text: "Learn More" },
    { payload: "1", text: "1" },
    {},
    null,
  ];

  for (const raw of rejectedButtons) {
    const out = await d.sendTemplateButton(raw);
    assert(
      out.body === unsupportedMessageReply("en"),
      `Expected unsupported reply for ${JSON.stringify(raw)}`,
    );
    assert(
      d.claim.currentStep === "am27_collect_passout_year" &&
        d.claim.flowData.fullName === "Murali",
      `Draft must be preserved for rejected button ${JSON.stringify(raw)}`,
    );
  }

  // Existing stale interactive EVENT_REGISTER mid-flow still rejected safely
  const staleInt = await d.sendButton(INTERACTIVE_IDS.EVENT_REGISTER);
  assert(
    staleInt.body.includes("invalid or no longer active") &&
      d.claim.currentStep === "am27_collect_passout_year" &&
      d.claim.flowData.fullName === "Murali",
    "Stale interactive EVENT_REGISTER mid-flow must remain rejected",
  );

  // Existing CANCEL_REGISTRATION and MAIN_MENU interactive buttons remain intact
  const cancelOut = await d.sendButton(INTERACTIVE_IDS.CANCEL_REGISTRATION);
  assert(
    cancelOut.body.includes("cancelled") && d.claim.currentFlow === null,
    "Interactive CANCEL_REGISTRATION must still cancel flow",
  );

  // Valid text-only fallback still works when payload is genuinely absent or null
  for (
    const [idx, validTextOnly] of [
      { text: "Register Now" },
      { payload: null, text: "Register Now" },
    ].entries()
  ) {
    const dNew = new ConversationDriver(null, gw, `+91987650703${idx}`);
    const prompt = await dNew.sendTemplateButton(validTextOnly);
    assert(
      prompt.type === "interactive" &&
        dNew.claim.currentStep === "choose_language" &&
        dNew.claim.flowData.pendingAction === "start_am27_registration",
      "Text-only fallback must store pendingAction when payload is absent/null",
    );

    const dRet = new ConversationDriver("en", gw, `+91987650704${idx}`);
    const start = await dRet.sendTemplateButton(validTextOnly);
    assert(
      dRet.claim.currentFlow === ALUMNI_MEET_2027_FLOW &&
        dRet.claim.currentStep === "am27_collect_name" &&
        start.body.includes("full name"),
      "Text-only fallback must start registration when payload is absent/null",
    );
  }
});

// ---------------------------------------------------------------------------
// Unified lookup & source-aware editing tests (Scenarios 1–18)
// ---------------------------------------------------------------------------

Deno.test("unified lookup finds website registration after year verification, displays details, and edits safely", async () => {
  const gw = new MockGateway();
  const phone = "+919876590001";
  gw.alumniByPhone.set(phone, [{
    userId: "u-web-edit",
    alumniId: "DTEAA-2012-0042",
    fullName: "Priya Sundaram",
    department: "Tool and Die",
    passOutYear: "2012",
  }]);
  gw.webRegistrationsByUserId.set("u-web-edit", {
    source: "website",
    registrationId: "web-reg-1",
    registrationCode: null,
    userId: "u-web-edit",
    alumniId: "DTEAA-2012-0042",
    registrantType: "matched_alumni",
    fullName: "Priya Sundaram",
    department: "Tool and Die",
    passOutYear: "2012",
    phoneE164: phone,
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "M",
    registrationStatus: "confirmed",
    rowVersion: 3,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
  });

  const d = new ConversationDriver("en", gw, phone);
  // Step 1: Select View My Registration -> must challenge year before leaking PII or web source
  const challenge = await d.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  assert(
    d.claim.currentFlow === ALUMNI_MEET_2027_MANAGE_FLOW &&
      d.claim.currentStep === "am27_manage_verify_alumni",
    "Expected manage verify step",
  );
  assert(
    !challenge.body.includes("Priya") &&
      !challenge.body.includes("DTEAA-2012-0042") &&
      !challenge.body.includes("Website"),
    "Must not reveal profile or web registration before year verification",
  );

  // Step 2: Verify year -> shows manage menu with Website source
  await d.send("2012");
  const manageMenu = expectInteractive(d.lastOutbound, "Expected manage menu");
  assert(
    manageMenu.body.includes("Website") && manageMenu.body.includes("DTEAA-2012-0042"),
    "Expected Website source and Alumni ID in manage menu",
  );
  assert(
    d.claim.currentStep === "am27_manage_menu",
    "Expected am27_manage_menu step",
  );

  // Step 3: View Details
  const details = await d.sendButton(INTERACTIVE_IDS.VIEW_REG_DETAILS);
  assert(
    details.body.includes("Registration Source: Website") &&
      details.body.includes("Priya Sundaram") &&
      details.body.includes("Attendance: Individual") &&
      details.body.includes("T-shirt Size: M"),
    "Website details mismatch",
  );

  // Step 4: Edit Registration -> individual to family (3 members)
  await d.sendButton(INTERACTIVE_IDS.EDIT_REGISTRATION);
  assert(d.claim.currentStep === "am27_edit_select_field", "Expected field select step");
  await d.sendList(INTERACTIVE_IDS.EDIT_FIELD_ATTENDANCE);
  await d.sendButton(INTERACTIVE_IDS.ATTEND_FAMILY);
  const confirmOut = await d.send("3");
  assert(
    d.claim.currentStep === "am27_edit_confirm" &&
      confirmOut.includes("Current Values:") &&
      confirmOut.includes("Attendance: Individual") &&
      confirmOut.includes("Proposed New Values:") &&
      confirmOut.includes("Attendance: With family") &&
      confirmOut.includes("Family Members: 3") &&
      confirmOut.includes("Total Attendees: 4"),
    "Expected summary comparing old and new values",
  );
  assert(gw.updatedInputs.length === 0, "Must not save before explicit confirmation");

  // Step 5: Confirm & Save -> updates website record ONLY, preserves immutable fields
  const savedOut = await d.sendButton(INTERACTIVE_IDS.CONFIRM_EDIT);
  assert(
    savedOut.body.includes("updated") &&
      savedOut.body.includes("Website") &&
      savedOut.body.includes("Total Attendees: 4"),
    "Expected confirmation with updated details",
  );
  assert(gw.createdInputs.length === 0, "Must not create duplicate registration");
  assert(gw.updatedInputs.length === 1, "Expected 1 update call");
  assert(gw.updatedInputs[0].registrationSource === "website", "Must update website source");
  assert(gw.updatedInputs[0].expectedRowVersion === 3, "Must send optimistic rowVersion");
  const updatedWeb = gw.webRegistrationsByUserId.get("u-web-edit")!;
  assert(
    updatedWeb.registrationId === "web-reg-1" &&
      updatedWeb.userId === "u-web-edit" &&
      updatedWeb.alumniId === "DTEAA-2012-0042" &&
      updatedWeb.createdAt === "2026-12-16T08:00:00.000Z" &&
      updatedWeb.attendanceStatus === "attending_with_family" &&
      updatedWeb.familyMemberCount === 3 &&
      updatedWeb.totalParticipants === 4 &&
      updatedWeb.rowVersion === 4,
    "Website record immutable fields or updated values mismatch",
  );
});

Deno.test("WhatsApp registration view, family->individual edit, T-shirt validation, cancel, restart, and save", async () => {
  const gw = new MockGateway();
  const phone = "+919876590002";
  gw.existingByPhone.set(phone, {
    id: "wa-reg-1",
    registrationCode: "AM27-WA-EDIT01",
    registrantType: "non_alumni",
    matchedAlumniId: null,
    fullName: "Karthik Raja",
    department: "Tool and Die",
    passOutYear: "2015",
    phoneE164: phone,
    attendanceStatus: "attending_with_family",
    familyMemberCount: 2,
    totalParticipants: 3,
    tshirtSize: "L",
    createdAt: "2026-12-27T09:00:00.000Z",
  });
  gw.waRowVersionById.set("wa-reg-1", 1);

  const d = new ConversationDriver("en", gw, phone);
  const menu = await d.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  assert(
    menu.body.includes("WhatsApp") && menu.body.includes("AM27-WA-EDIT01"),
    "Expected WA registration menu",
  );

  const details = await d.sendButton(INTERACTIVE_IDS.VIEW_REG_DETAILS);
  assert(
    details.body.includes("Registration Source: WhatsApp") &&
      details.body.includes("Accompanying Family Members: 2") &&
      details.body.includes("Total Attendees: 3"),
    "Expected WA details",
  );

  // Cancel editing at confirmation step -> zero writes
  await d.sendButton(INTERACTIVE_IDS.EDIT_REGISTRATION);
  await d.sendList(INTERACTIVE_IDS.EDIT_FIELD_ATTENDANCE);
  await d.sendButton(INTERACTIVE_IDS.ATTEND_INDIVIDUAL);
  const cancelOut = await d.sendButton(INTERACTIVE_IDS.CANCEL_EDIT);
  assert(
    cancelOut.body.includes("Editing cancelled") &&
      gw.updatedInputs.length === 0 &&
      d.claim.currentFlow === null,
    "Cancel editing must not save changes",
  );

  // Validate family count rejections including "0" (must not escape to main menu)
  await d.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  await d.sendButton(INTERACTIVE_IDS.EDIT_REGISTRATION);
  await d.sendList(INTERACTIVE_IDS.EDIT_FIELD_FAMILY);
  for (const badCount of ["0", "-1", "21", "2.5", "abc"]) {
    const err = await d.send(badCount);
    assert(
      err.includes("1 to 20") && d.claim.currentStep === "am27_edit_family_count",
      `Expected validation error for family count "${badCount}"`,
    );
  }
  await d.send("1");
  assert(d.claim.currentStep === "am27_edit_confirm", "Expected confirm step for count 1");

  // Restart editing -> test T-shirt validation and change family -> individual + T-shirt XL
  await d.sendButton(INTERACTIVE_IDS.RESTART_EDIT);
  assert(d.claim.currentStep === "am27_edit_select_field", "Restart must return to field select");
  await d.sendList(INTERACTIVE_IDS.EDIT_FIELD_TSHIRT);
  const badSizeText = await d.send("XS");
  assert(
    badSizeText.includes("valid T-shirt size") && d.claim.currentStep === "am27_edit_tshirt",
    "Must reject unsupported XS T-shirt size",
  );
  const badSizeBtn = await d.sendButton(INTERACTIVE_IDS.TSHIRT_XL);
  assert(
    badSizeBtn.body.includes("invalid or no longer active") &&
      d.claim.currentStep === "am27_edit_tshirt",
    "Must reject button_reply for list-only T-shirt selection",
  );
  await d.sendList(INTERACTIVE_IDS.TSHIRT_XL);
  await d.sendButton(INTERACTIVE_IDS.CONFIRM_EDIT);
  const afterTshirt = gw.existingByPhone.get(phone)!;
  assert(
    afterTshirt.tshirtSize === "XL" &&
      afterTshirt.familyMemberCount === 2 &&
      afterTshirt.registrationCode === "AM27-WA-EDIT01" &&
      gw.waRowVersionById.get("wa-reg-1") === 2,
    "Expected WA T-shirt updated cleanly with rowVersion 2",
  );

  // Switch family -> individual
  await d.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  await d.sendButton(INTERACTIVE_IDS.EDIT_REGISTRATION);
  await d.sendList(INTERACTIVE_IDS.EDIT_FIELD_ATTENDANCE);
  await d.sendButton(INTERACTIVE_IDS.ATTEND_INDIVIDUAL);
  const saveFamToInd = await d.sendButton(INTERACTIVE_IDS.CONFIRM_EDIT);
  assert(saveFamToInd.body.includes("Total Attendees: 1"), "Expected total 1 after switch to individual");
  const finalWa = gw.existingByPhone.get(phone)!;
  assert(
    finalWa.attendanceStatus === "attending_without_family" &&
      finalWa.familyMemberCount === 0 &&
      finalWa.totalParticipants === 1 &&
      finalWa.tshirtSize === "XL" &&
      finalWa.id === "wa-reg-1" &&
      finalWa.registrationCode === "AM27-WA-EDIT01" &&
      gw.createdInputs.length === 0,
    "Expected family->individual update preserving immutable fields",
  );
});

Deno.test("legacy website registration with null T-shirt requires selecting size before save", async () => {
  const gw = new MockGateway();
  const phone = "+919876590003";
  gw.alumniByPhone.set(phone, [{
    userId: "u-legacy",
    alumniId: "DTEAA-2005-0009",
    fullName: "Legacy Member",
    department: "Tool and Die",
    passOutYear: "2005",
  }]);
  gw.webRegistrationsByUserId.set("u-legacy", {
    source: "website",
    registrationId: "web-legacy-1",
    registrationCode: null,
    userId: "u-legacy",
    alumniId: "DTEAA-2005-0009",
    registrantType: "matched_alumni",
    fullName: "Legacy Member",
    department: "Tool and Die",
    passOutYear: "2005",
    phoneE164: phone,
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: null,
    registrationStatus: "confirmed",
    rowVersion: 1,
    createdAt: "2026-12-15T10:00:00.000Z",
    updatedAt: "2026-12-15T10:00:00.000Z",
  });

  const d = new ConversationDriver("en", gw, phone);
  await d.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  await d.send("2005");
  const det = await d.sendButton(INTERACTIVE_IDS.VIEW_REG_DETAILS);
  assert(det.body.includes("Not chosen yet"), "Expected Not chosen yet for null T-shirt");

  await d.sendButton(INTERACTIVE_IDS.EDIT_REGISTRATION);
  await d.sendList(INTERACTIVE_IDS.EDIT_FIELD_ATTENDANCE);
  const mustPickTshirt = await d.sendButton(INTERACTIVE_IDS.ATTEND_INDIVIDUAL);
  assert(
    d.claim.currentStep === "am27_edit_tshirt" &&
      mustPickTshirt.body.includes("T-shirt size"),
    "Legacy null T-shirt must prompt for size before confirmation",
  );
  await d.sendList(INTERACTIVE_IDS.TSHIRT_XXL);
  await d.sendButton(INTERACTIVE_IDS.CONFIRM_EDIT);
  assert(
    gw.webRegistrationsByUserId.get("u-legacy")?.tshirtSize === "XXL",
    "Expected XXL saved for legacy website row",
  );
});

Deno.test("concurrency conflict, unauthorized/ambiguous phone, cancelled rows, closed event, and Tamil flow", async () => {
  // 1. Concurrent website update detected safely (no silent overwrite)
  const gwConc = new MockGateway();
  const concPhone = "+919876590010";
  gwConc.alumniByPhone.set(concPhone, [{
    userId: "u-conc",
    alumniId: "DTEAA-2011-0011",
    fullName: "Concurrent User",
    department: "Tool and Die",
    passOutYear: "2011",
  }]);
  gwConc.webRegistrationsByUserId.set("u-conc", {
    source: "website",
    registrationId: "web-conc-1",
    registrationCode: null,
    userId: "u-conc",
    alumniId: "DTEAA-2011-0011",
    registrantType: "matched_alumni",
    fullName: "Concurrent User",
    department: "Tool and Die",
    passOutYear: "2011",
    phoneE164: concPhone,
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "M",
    registrationStatus: "confirmed",
    rowVersion: 1,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
  });
  const dConc = new ConversationDriver("en", gwConc, concPhone);
  await dConc.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  await dConc.send("2011");
  await dConc.sendButton(INTERACTIVE_IDS.EDIT_REGISTRATION);
  await dConc.sendList(INTERACTIVE_IDS.EDIT_FIELD_TSHIRT);
  await dConc.sendList(INTERACTIVE_IDS.TSHIRT_3XL);

  // Simulate concurrent website edit bumping rowVersion 1 -> 2 with family=4, size=XL
  const currentWeb = gwConc.webRegistrationsByUserId.get("u-conc")!;
  gwConc.webRegistrationsByUserId.set("u-conc", {
    ...currentWeb,
    attendanceStatus: "attending_with_family",
    familyMemberCount: 4,
    totalParticipants: 5,
    tshirtSize: "XL",
    rowVersion: 2,
    updatedAt: "2026-12-29T01:30:00.000Z",
  });

  const conflictOut = await dConc.sendButton(INTERACTIVE_IDS.CONFIRM_EDIT);
  assert(
    conflictOut.body.includes("updated elsewhere") &&
      conflictOut.body.includes("Total Attendees: 5") &&
      conflictOut.body.includes("T-shirt Size: XL") &&
      dConc.claim.currentStep === "am27_manage_menu" &&
      dConc.claim.flowData.rowVersion === 2,
    "Expected concurrency conflict message with refreshed latest details and rowVersion",
  );
  assert(
    gwConc.webRegistrationsByUserId.get("u-conc")?.tshirtSize === "XL",
    "Concurrent website edit must NOT be overwritten",
  );

  // 2. Unauthorized / ambiguous phone / wrong year lockout
  const gwAuth = new MockGateway();
  gwAuth.alumniByPhone.set("+919876590011", [
    { userId: "u-a", alumniId: "DTEAA-2010-1", fullName: "Dup A", department: "DTE", passOutYear: "2010" },
    { userId: "u-b", alumniId: "DTEAA-2010-2", fullName: "Dup B", department: "DTE", passOutYear: "2010" },
  ]);
  const dAmb = new ConversationDriver("en", gwAuth, "+919876590011");
  const ambOut = await dAmb.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  assert(
    ambOut.body.includes("multiple alumni profiles") &&
      !ambOut.body.includes("Dup A") &&
      !ambOut.body.includes("Dup B"),
    "Ambiguous phone must leak zero PII",
  );

  gwAuth.alumniByPhone.set("+919876590012", [{
    userId: "u-sec",
    alumniId: "DTEAA-2014-0077",
    fullName: "Secret Member",
    department: "DTE",
    passOutYear: "2014",
  }]);
  const dLock = new ConversationDriver("en", gwAuth, "+919876590012");
  await dLock.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  await dLock.send("2001");
  const lockedOut = await dLock.send("2002");
  assert(
    lockedOut.includes("Verification did not match") &&
      !lockedOut.includes("Secret Member") &&
      dLock.claim.alumniVerifyLockedUntil !== null,
    "2 failed verify attempts must lock out with zero PII",
  );
  const retryLocked = await dLock.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  assert(
    retryLocked.body.includes("Verification did not match") &&
      dLock.claim.currentFlow === null,
    "Subsequent lookup during lockout must be blocked",
  );

  // 3. Cancelled WhatsApp registration & not_attending website row & verified alumnus with no reg
  const gwCan = new MockGateway();
  gwCan.waCancelledPhones.add("+919876590013");
  const dCan = new ConversationDriver("en", gwCan, "+919876590013");
  const canOut = await dCan.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  assert(
    canOut.body.includes("cancelled") && canOut.body.includes("Register Now"),
    "Cancelled WA registration must display cancelled notice with Register Now",
  );

  gwCan.alumniByPhone.set("+919876590014", [{
    userId: "u-na",
    alumniId: "DTEAA-2018-0001",
    fullName: "Not Attending",
    department: "DTE",
    passOutYear: "2018",
  }]);
  gwCan.webRegistrationsByUserId.set("u-na", {
    source: "website",
    registrationId: "web-na-1",
    registrationCode: null,
    userId: "u-na",
    alumniId: "DTEAA-2018-0001",
    registrantType: "matched_alumni",
    fullName: "Not Attending",
    department: "DTE",
    passOutYear: "2018",
    phoneE164: "+919876590014",
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 0,
    tshirtSize: null,
    registrationStatus: "not_attending",
    rowVersion: 1,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
  });
  const dNa = new ConversationDriver("en", gwCan, "+919876590014");
  await dNa.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  const naOut = await dNa.send("2018");
  assert(naOut.includes("Not attending"), "not_attending website row must be handled safely");

  // Verified alumnus with NO website or WA registration
  gwCan.alumniByPhone.set("+919876590015", [{
    userId: "u-noreg",
    alumniId: "DTEAA-2019-0001",
    fullName: "No Reg Alumnus",
    department: "DTE",
    passOutYear: "2019",
  }]);
  const dNoReg = new ConversationDriver("en", gwCan, "+919876590015");
  await dNoReg.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  const noRegOut = await dNoReg.send("2019");
  assert(
    noRegOut.includes("No Grand Trio Festival & ALUMNI MEET 2027 registration was found"),
    "Verified alumnus without registration must see not-found message",
  );

  // 4. Closed event hides Edit button while allowing View Details
  const gwClosed = new MockGateway();
  gwClosed.eventStatus = { ...gwClosed.eventStatus, isOpen: false };
  gwClosed.existingByPhone.set("+919876590016", {
    id: "wa-closed",
    registrationCode: "AM27-WA-CLOSED",
    registrantType: "non_alumni",
    matchedAlumniId: null,
    fullName: "Closed Event User",
    department: "Tool and Die",
    passOutYear: "2017",
    phoneE164: "+919876590016",
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "M",
    createdAt: "2026-12-27T08:00:00.000Z",
  });
  const dClosed = new ConversationDriver("en", gwClosed, "+919876590016");
  const closedMenu = expectInteractive(
    await dClosed.sendButton(INTERACTIVE_IDS.EVENT_STATUS),
    "Expected closed manage menu",
  );
  const closedIds = closedMenu.interactive.type === "button"
    ? closedMenu.interactive.action.buttons.map((b) => b.reply.id)
    : [];
  assert(
    !closedIds.includes(INTERACTIVE_IDS.EDIT_REGISTRATION) &&
      closedIds.includes(INTERACTIVE_IDS.VIEW_REG_DETAILS),
    "Closed event must hide Edit button and keep View Details",
  );
  const closedTryEdit = await dClosed.send("2");
  assert(
    closedTryEdit.includes("closed") && gwClosed.updatedInputs.length === 0,
    "Text edit attempt on closed event must be blocked",
  );

  // 5. Full Tamil flow (lookup website reg -> view -> edit -> confirm)
  const gwTa = new MockGateway();
  const taPhone = "+919876590020";
  gwTa.alumniByPhone.set(taPhone, [{
    userId: "u-ta-web",
    alumniId: "DTEAA-2013-0021",
    fullName: "அருண் செல்வன்",
    department: "Tool and Die",
    passOutYear: "2013",
  }]);
  gwTa.webRegistrationsByUserId.set("u-ta-web", {
    source: "website",
    registrationId: "web-ta-1",
    registrationCode: null,
    userId: "u-ta-web",
    alumniId: "DTEAA-2013-0021",
    registrantType: "matched_alumni",
    fullName: "அருண் செல்வன்",
    department: "Tool and Die",
    passOutYear: "2013",
    phoneE164: taPhone,
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "L",
    registrationStatus: "confirmed",
    rowVersion: 1,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
  });
  const dTa = new ConversationDriver("ta", gwTa, taPhone);
  const taChallenge = await dTa.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  assert(taChallenge.body.includes("தேர்ச்சி ஆண்டை"), "Expected Tamil verify prompt");
  const taMenu = await dTa.send("2013");
  assert(taMenu.includes("இணையதளம் (Website)"), "Expected Tamil Website source");
  const taDetails = await dTa.sendButton(INTERACTIVE_IDS.VIEW_REG_DETAILS);
  assert(taDetails.body.includes("அருண் செல்வன்"), "Expected Tamil details");
  await dTa.sendButton(INTERACTIVE_IDS.EDIT_REGISTRATION);
  await dTa.sendList(INTERACTIVE_IDS.EDIT_FIELD_ATTENDANCE);
  await dTa.sendButton(INTERACTIVE_IDS.ATTEND_FAMILY);
  const taBad = await dTa.send("0");
  assert(taBad.includes("1 முதல் 20"), "Expected Tamil family count validation");
  const taConfirm = await dTa.send("2");
  assert(
    taConfirm.includes("தற்போதைய விவரங்கள்") &&
      taConfirm.includes("புதிய விவரங்கள்") &&
      taConfirm.includes("குடும்பத்துடன்"),
    "Expected Tamil confirm summary",
  );
  const taSaved = await dTa.sendButton(INTERACTIVE_IDS.CONFIRM_EDIT);
  assert(
    taSaved.body.includes("சேமிக்கப்பட்டன") &&
      gwTa.webRegistrationsByUserId.get("u-ta-web")?.totalParticipants === 3,
    "Expected Tamil edit saved confirmation",
  );
});

Deno.test("missing, blank, or invalid pass_out_year returns verification_unavailable without claiming no registration", async () => {
  for (const [idx, badYear] of ["", "   ", "1940", "abcd"].entries()) {
    const gw = new MockGateway();
    const phone = `+91987659200${idx}`;
    gw.alumniByPhone.set(phone, [{
      userId: `u-missing-yr-${idx}`,
      alumniId: `DTEAA-0000-000${idx}`,
      fullName: "Private Incomplete Profile",
      department: "Tool and Die",
      passOutYear: badYear,
    }]);
    gw.webRegistrationsByUserId.set(`u-missing-yr-${idx}`, {
      source: "website",
      registrationId: `web-missing-${idx}`,
      registrationCode: null,
      userId: `u-missing-yr-${idx}`,
      alumniId: `DTEAA-0000-000${idx}`,
      registrantType: "matched_alumni",
      fullName: "Private Incomplete Profile",
      department: "Tool and Die",
      passOutYear: badYear,
      phoneE164: phone,
      attendanceStatus: "attending_without_family",
      familyMemberCount: 0,
      totalParticipants: 1,
      tshirtSize: "M",
      registrationStatus: "confirmed",
      rowVersion: 1,
      createdAt: "2026-12-16T08:00:00.000Z",
      updatedAt: "2026-12-16T08:00:00.000Z",
    });
    // Even if a cancelled WA row exists for the same phone, must return verification_unavailable.
    gw.waCancelledPhones.add(phone);

    const dEn = new ConversationDriver("en", gw, phone);
    const outEn = await dEn.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
    assert(
      outEn.body.includes("Year of Passing is missing or incomplete") &&
        !outEn.body.includes("No Grand Trio Festival & ALUMNI MEET 2027 registration was found") &&
        !outEn.body.includes("Private Incomplete Profile") &&
        !outEn.body.includes("DTEAA-0000"),
      `EN missing pass_out_year "${badYear}" must show verification_unavailable with zero PII`,
    );

    const dTa = new ConversationDriver("ta", gw, phone);
    const outTa = await dTa.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
    assert(
      outTa.body.includes("தேர்ச்சி ஆண்டு முழுமையாக இல்லாததால்") &&
        !outTa.body.includes("பதிவு எதுவும் இல்லை") &&
        !outTa.body.includes("Private Incomplete Profile"),
      `TA missing pass_out_year "${badYear}" must show Tamil verification_unavailable with zero PII`,
    );
  }
});

Deno.test("cancelled WhatsApp registration respects lookup precedence with existing website registration", async () => {
  const gw = new MockGateway();
  const phone = "+919876592100";
  gw.waCancelledPhones.add(phone);
  gw.alumniByPhone.set(phone, [{
    userId: "u-can-web",
    alumniId: "DTEAA-2016-0044",
    fullName: "Deepa Krishnan",
    department: "Tool and Die",
    passOutYear: "2016",
  }]);
  gw.webRegistrationsByUserId.set("u-can-web", {
    source: "website",
    registrationId: "web-can-1",
    registrationCode: null,
    userId: "u-can-web",
    alumniId: "DTEAA-2016-0044",
    registrantType: "matched_alumni",
    fullName: "Deepa Krishnan",
    department: "Tool and Die",
    passOutYear: "2016",
    phoneE164: phone,
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "S",
    registrationStatus: "confirmed",
    rowVersion: 2,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
  });

  // 1. Cancelled WA + active website registration -> skips cancelled WA, verifies year, edits website reg
  const d = new ConversationDriver("en", gw, phone);
  const challenge = await d.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  assert(
    d.claim.currentStep === "am27_manage_verify_alumni" &&
      !challenge.body.includes("cancelled") &&
      !challenge.body.includes("Deepa"),
    "Must challenge year rather than showing cancelled WA notice when active profile matches",
  );
  const menu = await d.send("2016");
  assert(
    menu.includes("Website") && menu.includes("DTEAA-2016-0044"),
    "Must load existing website registration",
  );
  await d.sendButton(INTERACTIVE_IDS.EDIT_REGISTRATION);
  await d.sendList(INTERACTIVE_IDS.EDIT_FIELD_TSHIRT);
  await d.sendList(INTERACTIVE_IDS.TSHIRT_L);
  const saved = await d.sendButton(INTERACTIVE_IDS.CONFIRM_EDIT);
  assert(
    saved.body.includes("Website") &&
      gw.webRegistrationsByUserId.get("u-can-web")?.tshirtSize === "L" &&
      gw.webRegistrationsByUserId.get("u-can-web")?.rowVersion === 3 &&
      gw.waCancelledPhones.has(phone) &&
      gw.createdInputs.length === 0,
    "Website edit must leave cancelled WA state untouched and create zero duplicates",
  );

  // 2. Cancelled WA + newer confirmed WA -> returns ONLY the confirmed WA registration
  gw.existingByPhone.set(phone, {
    id: "wa-new-1",
    registrationCode: "AM27-WA-NEW001",
    registrantType: "matched_alumni",
    matchedAlumniId: "DTEAA-2016-0044",
    fullName: "Deepa Krishnan",
    department: "Tool and Die",
    passOutYear: "2016",
    phoneE164: phone,
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "M",
    createdAt: "2026-12-28T10:00:00.000Z",
  });
  const dNewWa = new ConversationDriver("en", gw, phone);
  const newWaMenu = await dNewWa.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  assert(
    newWaMenu.body.includes("WhatsApp") && newWaMenu.body.includes("AM27-WA-NEW001"),
    "Newer confirmed WA registration must take precedence over cancelled WA row",
  );

  // 3. Cancelled WA + active alumni profile with NO website registration -> reports no registration after verify
  const noWebPhone = "+919876592101";
  gw.waCancelledPhones.add(noWebPhone);
  gw.alumniByPhone.set(noWebPhone, [{
    userId: "u-can-noweb",
    alumniId: "DTEAA-2017-0011",
    fullName: "No Web User",
    department: "Tool and Die",
    passOutYear: "2017",
  }]);
  const dNoWeb = new ConversationDriver("en", gw, noWebPhone);
  await dNoWeb.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  const noWebResult = await dNoWeb.send("2017");
  assert(
    noWebResult.includes("No Grand Trio Festival & ALUMNI MEET 2027 registration was found"),
    "Cancelled WA + alumni without web reg must report no active registration after verify",
  );
});

Deno.test("edit confirm guards: mid-edit event deadline close, unauthorized RPC rejection, and replayed CONFIRM_EDIT", async () => {
  // 1. Event closes AFTER entering edit flow, BEFORE tapping CONFIRM_EDIT
  const gwClosed = new MockGateway();
  const phone = "+919876592200";
  gwClosed.existingByPhone.set(phone, {
    id: "wa-deadline-1",
    registrationCode: "AM27-WA-DEAD1",
    registrantType: "non_alumni",
    matchedAlumniId: null,
    fullName: "Deadline User",
    department: "Tool and Die",
    passOutYear: "2014",
    phoneE164: phone,
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "M",
    createdAt: "2026-12-27T08:00:00.000Z",
  });
  gwClosed.waRowVersionById.set("wa-deadline-1", 1);

  const dClosed = new ConversationDriver("en", gwClosed, phone);
  await dClosed.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  await dClosed.sendButton(INTERACTIVE_IDS.EDIT_REGISTRATION);
  await dClosed.sendList(INTERACTIVE_IDS.EDIT_FIELD_TSHIRT);
  await dClosed.sendList(INTERACTIVE_IDS.TSHIRT_XL);

  // Deadline passes before user confirms
  gwClosed.eventStatus = { ...gwClosed.eventStatus, isOpen: false };
  const deadlineOut = await dClosed.sendButton(INTERACTIVE_IDS.CONFIRM_EDIT);
  assert(
    deadlineOut.body.includes("not open") &&
      dClosed.claim.currentFlow === null &&
      dClosed.claim.currentStep === "main_menu" &&
      gwClosed.existingByPhone.get(phone)?.tshirtSize === "M",
    "Mid-edit event close must block update and clear flow",
  );

  // Replaying CONFIRM_EDIT button at main_menu must be rejected without calling updateEventRegistration
  const callsBeforeReplay = gwClosed.updatedInputs.length;
  const replayOut = await dClosed.sendButton(INTERACTIVE_IDS.CONFIRM_EDIT);
  assert(
    replayOut.body.includes("invalid or no longer active") &&
      gwClosed.updatedInputs.length === callsBeforeReplay,
    "Replayed CONFIRM_EDIT at main_menu must be ignored safely",
  );

  // 2. Unauthorized RPC rejection (e.g., phone ownership changed mid-edit)
  const gwUnauth = new MockGateway();
  const webPhone = "+919876592201";
  gwUnauth.alumniByPhone.set(webPhone, [{
    userId: "u-idor-1",
    alumniId: "DTEAA-2015-0303",
    fullName: "Original Owner",
    department: "Tool and Die",
    passOutYear: "2015",
  }]);
  gwUnauth.webRegistrationsByUserId.set("u-idor-1", {
    source: "website",
    registrationId: "web-idor-1",
    registrationCode: null,
    userId: "u-idor-1",
    alumniId: "DTEAA-2015-0303",
    registrantType: "matched_alumni",
    fullName: "Original Owner",
    department: "Tool and Die",
    passOutYear: "2015",
    phoneE164: webPhone,
    attendanceStatus: "attending_without_family",
    familyMemberCount: 0,
    totalParticipants: 1,
    tshirtSize: "L",
    registrationStatus: "confirmed",
    rowVersion: 1,
    createdAt: "2026-12-16T08:00:00.000Z",
    updatedAt: "2026-12-16T08:00:00.000Z",
  });

  const dUnauth = new ConversationDriver("en", gwUnauth, webPhone);
  await dUnauth.sendButton(INTERACTIVE_IDS.EVENT_STATUS);
  await dUnauth.send("2015");
  await dUnauth.sendButton(INTERACTIVE_IDS.EDIT_REGISTRATION);
  await dUnauth.sendList(INTERACTIVE_IDS.EDIT_FIELD_TSHIRT);
  await dUnauth.sendList(INTERACTIVE_IDS.TSHIRT_3XL);

  // Simulate profile phone number reassigned / removed before CONFIRM_EDIT
  gwUnauth.alumniByPhone.delete(webPhone);
  const unauthOut = await dUnauth.sendButton(INTERACTIVE_IDS.CONFIRM_EDIT);
  assert(
    unauthOut.body.includes("not authorized") &&
      dUnauth.claim.currentFlow === null &&
      dUnauth.claim.currentStep === "main_menu" &&
      gwUnauth.webRegistrationsByUserId.get("u-idor-1")?.tshirtSize === "L",
    "Unauthorized mid-edit ownership change must fail closed without mutating registration",
  );
});
