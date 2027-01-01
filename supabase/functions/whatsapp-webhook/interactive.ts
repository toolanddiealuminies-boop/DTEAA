import type { Locale, TshirtSize } from "./helpers.ts";

// Stable, language-independent interactive button and list row IDs.
// Always route actions using these IDs — never translated button titles.
export const INTERACTIVE_IDS = {
  LANG_EN: "LANG_EN",
  LANG_TA: "LANG_TA",
  EVENT_REGISTER: "EVENT_REGISTER",
  EVENT_STATUS: "EVENT_STATUS",
  CHANGE_LANGUAGE: "CHANGE_LANGUAGE",
  ATTEND_INDIVIDUAL: "ATTEND_INDIVIDUAL",
  ATTEND_FAMILY: "ATTEND_FAMILY",
  CANCEL_REGISTRATION: "CANCEL_REGISTRATION",
  CONFIRM_REGISTRATION: "CONFIRM_REGISTRATION",
  RESTART_REGISTRATION: "RESTART_REGISTRATION",
  TSHIRT_S: "TSHIRT_S",
  TSHIRT_M: "TSHIRT_M",
  TSHIRT_L: "TSHIRT_L",
  TSHIRT_XL: "TSHIRT_XL",
  TSHIRT_XXL: "TSHIRT_XXL",
  TSHIRT_3XL: "TSHIRT_3XL",
  MAIN_MENU: "MAIN_MENU",
  VERIFY_SKIP: "VERIFY_SKIP",
  PROFILE_CONFIRM: "PROFILE_CONFIRM",
  PROFILE_DECLINE: "PROFILE_DECLINE",
  VIEW_REG_DETAILS: "VIEW_REG_DETAILS",
  EDIT_REGISTRATION: "EDIT_REGISTRATION",
  EDIT_FIELD_ATTENDANCE: "EDIT_FIELD_ATTENDANCE",
  EDIT_FIELD_FAMILY: "EDIT_FIELD_FAMILY",
  EDIT_FIELD_TSHIRT: "EDIT_FIELD_TSHIRT",
  CONFIRM_EDIT: "CONFIRM_EDIT",
  RESTART_EDIT: "RESTART_EDIT",
  CANCEL_EDIT: "CANCEL_EDIT",
} as const;

export type InteractiveId =
  (typeof INTERACTIVE_IDS)[keyof typeof INTERACTIVE_IDS];

export const TSHIRT_ID_TO_SIZE: Readonly<Record<string, TshirtSize>> = {
  [INTERACTIVE_IDS.TSHIRT_S]: "S",
  [INTERACTIVE_IDS.TSHIRT_M]: "M",
  [INTERACTIVE_IDS.TSHIRT_L]: "L",
  [INTERACTIVE_IDS.TSHIRT_XL]: "XL",
  [INTERACTIVE_IDS.TSHIRT_XXL]: "XXL",
  [INTERACTIVE_IDS.TSHIRT_3XL]: "3XL",
};

// Meta WhatsApp Cloud API interactive message limits.
export const META_LIMITS = {
  MAX_HEADER_CHARS: 60,
  MAX_BODY_CHARS: 1024,
  MAX_FOOTER_CHARS: 60,
  MAX_REPLY_BUTTONS: 3,
  MAX_BUTTON_TITLE_CHARS: 20,
  MAX_BUTTON_ID_CHARS: 256,
  MAX_LIST_BUTTON_CHARS: 20,
  MAX_LIST_SECTIONS: 10,
  MAX_LIST_SECTION_TITLE_CHARS: 24,
  MAX_LIST_ROWS: 10,
  MAX_LIST_ROW_ID_CHARS: 200,
  MAX_LIST_ROW_TITLE_CHARS: 24,
  MAX_LIST_ROW_DESC_CHARS: 72,
} as const;

export type WhatsAppInteractiveHeader = {
  type: "text";
  text: string;
};

export type WhatsAppInteractiveBody = {
  text: string;
};

export type WhatsAppInteractiveFooter = {
  text: string;
};

export type WhatsAppReplyButton = {
  type: "reply";
  reply: {
    id: string;
    title: string;
  };
};

export type WhatsAppInteractiveButtonPayload = {
  type: "button";
  header?: WhatsAppInteractiveHeader;
  body: WhatsAppInteractiveBody;
  footer?: WhatsAppInteractiveFooter;
  action: {
    buttons: WhatsAppReplyButton[];
  };
};

export type WhatsAppListRow = {
  id: string;
  title: string;
  description?: string;
};

export type WhatsAppListSection = {
  title?: string;
  rows: WhatsAppListRow[];
};

export type WhatsAppInteractiveListPayload = {
  type: "list";
  header?: WhatsAppInteractiveHeader;
  body: WhatsAppInteractiveBody;
  footer?: WhatsAppInteractiveFooter;
  action: {
    button: string;
    sections: WhatsAppListSection[];
  };
};

export type WhatsAppInteractivePayload =
  | WhatsAppInteractiveButtonPayload
  | WhatsAppInteractiveListPayload;

export type OutboundReply =
  | { type: "text"; body: string }
  | {
    type: "interactive";
    body: string;
    interactive: WhatsAppInteractivePayload;
  };

export type InboundInteractiveReply = {
  type: "button_reply" | "list_reply";
  id: string;
  title: string | null;
  description: string | null;
};

export type InboundTemplateButtonReply = {
  payload: string | null;
  text: string | null;
};

export type ValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exceedsMaxLength(value: string, max: number): boolean {
  return value.length > max || [...value].length > max;
}

function isNonEmptyWithinLimit(value: unknown, max: number): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && !exceedsMaxLength(value, max);
}

function truncateBodyText(text: string): string {
  if (!exceedsMaxLength(text, META_LIMITS.MAX_BODY_CHARS)) return text;
  const codePoints = [...text];
  let result = codePoints.slice(0, META_LIMITS.MAX_BODY_CHARS - 1).join("");
  while (result.length > META_LIMITS.MAX_BODY_CHARS - 1) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

export function extractInboundInteractiveReply(
  rawInteractive: unknown,
): InboundInteractiveReply | null {
  if (!isRecord(rawInteractive)) return null;

  if (rawInteractive.type === "button_reply") {
    const reply = rawInteractive.button_reply;
    if (!isRecord(reply) || typeof reply.id !== "string") return null;
    const id = reply.id.trim();
    if (!id || exceedsMaxLength(id, META_LIMITS.MAX_BUTTON_ID_CHARS)) {
      return null;
    }
    return {
      type: "button_reply",
      id,
      title: typeof reply.title === "string" ? reply.title : null,
      description: null,
    };
  }

  if (rawInteractive.type === "list_reply") {
    const reply = rawInteractive.list_reply;
    if (!isRecord(reply) || typeof reply.id !== "string") return null;
    const id = reply.id.trim();
    if (!id || exceedsMaxLength(id, META_LIMITS.MAX_LIST_ROW_ID_CHARS)) {
      return null;
    }
    return {
      type: "list_reply",
      id,
      title: typeof reply.title === "string" ? reply.title : null,
      description: typeof reply.description === "string"
        ? reply.description
        : null,
    };
  }

  return null;
}

export function extractInboundTemplateButtonReply(
  rawButton: unknown,
): InboundTemplateButtonReply | null {
  if (!isRecord(rawButton)) return null;

  let payload: string | null = null;
  if (rawButton.payload !== undefined && rawButton.payload !== null) {
    if (typeof rawButton.payload !== "string") return null;
    const trimmed = rawButton.payload.trim();
    if (
      trimmed.length === 0 ||
      exceedsMaxLength(trimmed, META_LIMITS.MAX_BUTTON_ID_CHARS)
    ) {
      return null;
    }
    payload = trimmed;
  }

  let text: string | null = null;
  if (rawButton.text !== undefined && rawButton.text !== null) {
    if (typeof rawButton.text !== "string") return null;
    const trimmed = rawButton.text.trim();
    if (
      trimmed.length === 0 ||
      exceedsMaxLength(trimmed, META_LIMITS.MAX_BUTTON_ID_CHARS)
    ) {
      return null;
    }
    text = trimmed;
  }

  if (!payload && !text) return null;
  return { payload, text };
}

export function isInteractivePayloadObject(
  value: unknown,
): value is WhatsAppInteractivePayload {
  return isRecord(value) && (value.type === "button" || value.type === "list");
}

export function validateInteractivePayload(
  payload: WhatsAppInteractivePayload,
): ValidationResult {
  if (!isRecord(payload)) {
    return { valid: false, reason: "payload_not_object" };
  }

  if (payload.header !== undefined) {
    if (
      !isRecord(payload.header) ||
      payload.header.type !== "text" ||
      !isNonEmptyWithinLimit(payload.header.text, META_LIMITS.MAX_HEADER_CHARS)
    ) {
      return { valid: false, reason: "invalid_header" };
    }
  }

  if (
    !isRecord(payload.body) ||
    !isNonEmptyWithinLimit(payload.body.text, META_LIMITS.MAX_BODY_CHARS)
  ) {
    return { valid: false, reason: "invalid_body" };
  }

  if (payload.footer !== undefined) {
    if (
      !isRecord(payload.footer) ||
      !isNonEmptyWithinLimit(payload.footer.text, META_LIMITS.MAX_FOOTER_CHARS)
    ) {
      return { valid: false, reason: "invalid_footer" };
    }
  }

  if (!isRecord(payload.action)) {
    return { valid: false, reason: "missing_action" };
  }

  if (payload.type === "button") {
    const buttons = payload.action.buttons;
    if (
      !Array.isArray(buttons) ||
      buttons.length < 1 ||
      buttons.length > META_LIMITS.MAX_REPLY_BUTTONS
    ) {
      return { valid: false, reason: "invalid_button_count" };
    }

    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();

    for (const button of buttons) {
      if (!isRecord(button) || button.type !== "reply" || !isRecord(button.reply)) {
        return { valid: false, reason: "invalid_button_entry" };
      }
      const { id, title } = button.reply;
      if (!isNonEmptyWithinLimit(id, META_LIMITS.MAX_BUTTON_ID_CHARS)) {
        return { valid: false, reason: "invalid_button_id" };
      }
      if (!isNonEmptyWithinLimit(title, META_LIMITS.MAX_BUTTON_TITLE_CHARS)) {
        return { valid: false, reason: "invalid_button_title" };
      }
      const trimmedId = id.trim();
      const trimmedTitle = title.trim();
      if (seenIds.has(trimmedId)) {
        return { valid: false, reason: "duplicate_button_id" };
      }
      if (seenTitles.has(trimmedTitle)) {
        return { valid: false, reason: "duplicate_button_title" };
      }
      seenIds.add(trimmedId);
      seenTitles.add(trimmedTitle);
    }

    return { valid: true };
  }

  if (payload.type === "list") {
    if (
      !isNonEmptyWithinLimit(
        payload.action.button,
        META_LIMITS.MAX_LIST_BUTTON_CHARS,
      )
    ) {
      return { valid: false, reason: "invalid_list_button_text" };
    }

    const sections = payload.action.sections;
    if (
      !Array.isArray(sections) ||
      sections.length < 1 ||
      sections.length > META_LIMITS.MAX_LIST_SECTIONS
    ) {
      return { valid: false, reason: "invalid_list_section_count" };
    }

    const requiresSectionTitle = sections.length > 1;
    const seenRowIds = new Set<string>();
    let totalRows = 0;

    for (const section of sections) {
      if (!isRecord(section)) {
        return { valid: false, reason: "invalid_list_section" };
      }
      if (requiresSectionTitle || section.title !== undefined) {
        if (
          !isNonEmptyWithinLimit(
            section.title,
            META_LIMITS.MAX_LIST_SECTION_TITLE_CHARS,
          )
        ) {
          return { valid: false, reason: "invalid_list_section_title" };
        }
      }
      if (!Array.isArray(section.rows) || section.rows.length < 1) {
        return { valid: false, reason: "empty_list_section_rows" };
      }

      for (const row of section.rows) {
        totalRows += 1;
        if (totalRows > META_LIMITS.MAX_LIST_ROWS) {
          return { valid: false, reason: "too_many_list_rows" };
        }
        if (!isRecord(row)) {
          return { valid: false, reason: "invalid_list_row" };
        }
        if (!isNonEmptyWithinLimit(row.id, META_LIMITS.MAX_LIST_ROW_ID_CHARS)) {
          return { valid: false, reason: "invalid_list_row_id" };
        }
        if (
          !isNonEmptyWithinLimit(
            row.title,
            META_LIMITS.MAX_LIST_ROW_TITLE_CHARS,
          )
        ) {
          return { valid: false, reason: "invalid_list_row_title" };
        }
        if (
          row.description !== undefined &&
          !isNonEmptyWithinLimit(
            row.description,
            META_LIMITS.MAX_LIST_ROW_DESC_CHARS,
          )
        ) {
          return { valid: false, reason: "invalid_list_row_description" };
        }
        const trimmedRowId = row.id.trim();
        if (seenRowIds.has(trimmedRowId)) {
          return { valid: false, reason: "duplicate_list_row_id" };
        }
        seenRowIds.add(trimmedRowId);
      }
    }

    if (totalRows < 1 || totalRows > META_LIMITS.MAX_LIST_ROWS) {
      return { valid: false, reason: "invalid_list_row_count" };
    }

    return { valid: true };
  }

  return { valid: false, reason: "unsupported_interactive_type" };
}

// ---------------------------------------------------------------------------
// Localized button & list label helpers (all strictly within Meta limits)
// ---------------------------------------------------------------------------

const LABELS = {
  mainMenu: (locale: Locale) => (locale === "ta" ? "முதன்மை மெனு" : "Main Menu"),
  cancelReg: (locale: Locale) =>
    locale === "ta" ? "பதிவை ரத்து செய்" : "Cancel Registration",
  registerNow: (locale: Locale) =>
    locale === "ta" ? "பதிவு செய்க" : "Register Now",
  viewStatus: (locale: Locale) =>
    locale === "ta" ? "எனது பதிவு" : "View My Registration",
  changeLang: (locale: Locale) =>
    locale === "ta" ? "மொழி மாற்றம்" : "Change Language",
  skipVerify: (locale: Locale) =>
    locale === "ta" ? "தவிர்த்து தொடர" : "Skip Verification",
  confirmProfile: (locale: Locale) =>
    locale === "ta" ? "ஆம், தொடரவும்" : "Confirm & Continue",
  declineProfile: (locale: Locale) =>
    locale === "ta" ? "இது நான் அல்ல" : "Not Me",
  attendIndividual: (locale: Locale) =>
    locale === "ta" ? "தனியாக" : "Attend Individually",
  attendFamily: (locale: Locale) =>
    locale === "ta" ? "குடும்பத்துடன்" : "Attend With Family",
  confirmSubmit: (locale: Locale) =>
    locale === "ta" ? "உறுதிசெய்து பதிவு" : "Confirm & Submit",
  restartReg: (locale: Locale) =>
    locale === "ta" ? "மீண்டும் தொடங்கு" : "Restart Registration",
  tshirtButton: (locale: Locale) =>
    locale === "ta" ? "அளவைத் தேர்ந்தெடு" : "Select T-Shirt",
  tshirtSectionSizes: (locale: Locale) =>
    locale === "ta" ? "டி-ஷர்ட் அளவுகள்" : "T-Shirt Sizes",
  tshirtSectionNav: (locale: Locale) =>
    locale === "ta" ? "வழிசெலுத்தல்" : "Navigation",
  viewDetails: (locale: Locale) =>
    locale === "ta" ? "விவரங்கள்" : "View Details",
  editReg: (locale: Locale) =>
    locale === "ta" ? "பதிவை மாற்று" : "Edit Registration",
  confirmSave: (locale: Locale) =>
    locale === "ta" ? "உறுதிசெய்து சேமி" : "Confirm & Save",
  restartEdit: (locale: Locale) =>
    locale === "ta" ? "மீண்டும் திருத்து" : "Restart Editing",
  cancelEdit: (locale: Locale) =>
    locale === "ta" ? "திருத்தம் ரத்து" : "Cancel Editing",
  selectFieldBtn: (locale: Locale) =>
    locale === "ta" ? "விவரம் தேர்ந்தெடு" : "Select Field",
  editableFieldsSection: (locale: Locale) =>
    locale === "ta" ? "மாற்றக்கூடிய விவரம்" : "Editable Fields",
  footerDefault: (locale: Locale) =>
    locale === "ta"
      ? "கீழே உள்ள பொத்தானைப் பயன்படுத்தவும்"
      : "Use the buttons below to respond",
} as const;

function replyButton(id: string, title: string): WhatsAppReplyButton {
  return {
    type: "reply",
    reply: { id, title },
  };
}

function makeButtonReply(
  bodyText: string,
  buttons: WhatsAppReplyButton[],
  options?: { header?: string; footer?: string },
): OutboundReply {
  const safeBody = truncateBodyText(bodyText);
  const interactive: WhatsAppInteractiveButtonPayload = {
    type: "button",
    ...(options?.header
      ? { header: { type: "text", text: options.header } }
      : {}),
    body: { text: safeBody },
    ...(options?.footer ? { footer: { text: options.footer } } : {}),
    action: { buttons },
  };
  return {
    type: "interactive",
    body: safeBody,
    interactive,
  };
}

function makeListReply(
  bodyText: string,
  buttonLabel: string,
  sections: WhatsAppListSection[],
  options?: { header?: string; footer?: string },
): OutboundReply {
  const safeBody = truncateBodyText(bodyText);
  const interactive: WhatsAppInteractiveListPayload = {
    type: "list",
    ...(options?.header
      ? { header: { type: "text", text: options.header } }
      : {}),
    body: { text: safeBody },
    ...(options?.footer ? { footer: { text: options.footer } } : {}),
    action: {
      button: buttonLabel,
      sections,
    },
  };
  return {
    type: "interactive",
    body: safeBody,
    interactive,
  };
}

export function buildTextReply(body: string): OutboundReply {
  return { type: "text", body };
}

export function buildLanguagePromptMessage(options?: {
  allowMainMenu?: boolean;
  locale?: Locale;
  prefix?: string;
}): OutboundReply {
  const baseBody = [
    "Vanakkam! Welcome to the DTEAA Alumni Association WhatsApp assistant.",
    "வணக்கம்! DTEAA முன்னாள் மாணவர் சங்க WhatsApp உதவியாளருக்கு வரவேற்கிறோம்.",
    "",
    "Please choose your language / உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்:",
  ].join("\n");
  const body = options?.prefix ? `${options.prefix}\n\n${baseBody}` : baseBody;

  const buttons: WhatsAppReplyButton[] = [
    replyButton(INTERACTIVE_IDS.LANG_EN, "English"),
    replyButton(INTERACTIVE_IDS.LANG_TA, "தமிழ்"),
  ];
  if (options?.allowMainMenu) {
    buttons.push(
      replyButton(
        INTERACTIVE_IDS.MAIN_MENU,
        LABELS.mainMenu(options.locale ?? "en"),
      ),
    );
  }

  return makeButtonReply(body, buttons, {
    footer: "DTEAA Grand Trio Festival & ALUMNI MEET 2027",
  });
}

export function buildMainMenuMessage(
  locale: Locale,
  prefix?: string,
): OutboundReply {
  const coreBody = locale === "ta"
    ? [
      "வணக்கம்! DTEAA WhatsApp உதவியாளருக்கு வரவேற்கிறோம்.",
      "",
      "📅 17 ஜனவரி 2027 (ஞாயிறு)",
      "📍 Institute of Tool Engineering, Dindigul",
      "",
      "தொடர கீழே உள்ள விருப்பங்களில் ஒன்றைத் தேர்ந்தெடுக்கவும்:",
      "• Grand Trio Festival & ALUMNI MEET 2027-க்கு பதிவு செய்ய",
      "• எனது பதிவை பார்க்க",
      "• மொழியை மாற்ற",
    ].join("\n")
    : [
      "Vanakkam! Welcome to the DTEAA WhatsApp assistant.",
      "",
      "📅 17 January 2027 (Sunday)",
      "📍 Institute of Tool Engineering, Dindigul",
      "",
      "Please choose an option below:",
      "• Register for Grand Trio Festival & ALUMNI MEET 2027",
      "• View My Registration",
      "• Change Language",
    ].join("\n");

  const body = prefix ? `${prefix}\n\n${coreBody}` : coreBody;

  return makeButtonReply(
    body,
    [
      replyButton(INTERACTIVE_IDS.EVENT_REGISTER, LABELS.registerNow(locale)),
      replyButton(INTERACTIVE_IDS.EVENT_STATUS, LABELS.viewStatus(locale)),
      replyButton(INTERACTIVE_IDS.CHANGE_LANGUAGE, LABELS.changeLang(locale)),
    ],
    {
      header: "Grand Trio Festival & ALUMNI MEET 2027",
      footer: locale === "ta"
        ? "MENU எனவும் எப்போதும் அனுப்பலாம்"
        : "You can also type MENU anytime",
    },
  );
}

export function buildVerifyAlumniMessage(
  locale: Locale,
  bodyText: string,
): OutboundReply {
  return makeButtonReply(
    bodyText,
    [
      replyButton(INTERACTIVE_IDS.VERIFY_SKIP, LABELS.skipVerify(locale)),
      replyButton(
        INTERACTIVE_IDS.CANCEL_REGISTRATION,
        LABELS.cancelReg(locale),
      ),
    ],
    {
      footer: locale === "ta"
        ? "ஆண்டை (YYYY) தட்டச்சு செய்யவும்"
        : "Type your year (YYYY) or tap below",
    },
  );
}

export function buildConfirmProfileMessage(
  locale: Locale,
  bodyText: string,
): OutboundReply {
  return makeButtonReply(
    bodyText,
    [
      replyButton(
        INTERACTIVE_IDS.PROFILE_CONFIRM,
        LABELS.confirmProfile(locale),
      ),
      replyButton(
        INTERACTIVE_IDS.PROFILE_DECLINE,
        LABELS.declineProfile(locale),
      ),
      replyButton(
        INTERACTIVE_IDS.CANCEL_REGISTRATION,
        LABELS.cancelReg(locale),
      ),
    ],
    {
      header: locale === "ta" ? "சுயவிவர சரிபார்ப்பு" : "Confirm Profile",
      footer: LABELS.footerDefault(locale),
    },
  );
}

export type FlowCancelOptions = {
  cancelId?: string;
  cancelLabel?: string;
};

export function buildTextInputFlowMessage(
  locale: Locale,
  bodyText: string,
  options?: FlowCancelOptions,
): OutboundReply {
  return makeButtonReply(
    bodyText,
    [
      replyButton(
        options?.cancelId ?? INTERACTIVE_IDS.CANCEL_REGISTRATION,
        options?.cancelLabel ?? LABELS.cancelReg(locale),
      ),
      replyButton(INTERACTIVE_IDS.MAIN_MENU, LABELS.mainMenu(locale)),
    ],
    {
      footer: locale === "ta"
        ? "தட்டச்சு செய்யவும் அல்லது பொத்தானை அழுத்தவும்"
        : "Reply with text or tap a button",
    },
  );
}

export function buildAttendanceMessage(
  locale: Locale,
  prefix?: string,
  options?: FlowCancelOptions,
): OutboundReply {
  const coreBody = locale === "ta"
    ? "Grand Trio Festival & ALUMNI MEET 2027-ல் நீங்கள் எவ்வாறு கலந்துகொள்ள உள்ளீர்கள்?"
    : "How will you be attending Grand Trio Festival & ALUMNI MEET 2027?";
  const body = prefix ? `${prefix}\n\n${coreBody}` : coreBody;

  return makeButtonReply(
    body,
    [
      replyButton(
        INTERACTIVE_IDS.ATTEND_INDIVIDUAL,
        LABELS.attendIndividual(locale),
      ),
      replyButton(INTERACTIVE_IDS.ATTEND_FAMILY, LABELS.attendFamily(locale)),
      replyButton(
        options?.cancelId ?? INTERACTIVE_IDS.CANCEL_REGISTRATION,
        options?.cancelLabel ?? LABELS.cancelReg(locale),
      ),
    ],
    {
      header: locale === "ta" ? "பங்கேற்பு வகை" : "Attendance",
      footer: LABELS.footerDefault(locale),
    },
  );
}

export function buildTshirtListMessage(
  locale: Locale,
  prefix?: string,
  options?: FlowCancelOptions,
): OutboundReply {
  const coreBody = locale === "ta"
    ? "உங்கள் டி-ஷர்ட் அளவைப் பட்டியலில் இருந்து தேர்ந்தெடுக்கவும் (பங்கேற்கும் ஒவ்வொருவருக்கும் ஒரு டி-ஷர்ட்)."
    : "Please select your T-shirt size from the list (one T-shirt per attending registrant).";
  const body = prefix ? `${prefix}\n\n${coreBody}` : coreBody;

  const sizeRows: WhatsAppListRow[] = locale === "ta"
    ? [
      { id: INTERACTIVE_IDS.TSHIRT_S, title: "S", description: "அளவு S (Small)" },
      { id: INTERACTIVE_IDS.TSHIRT_M, title: "M", description: "அளவு M (Medium)" },
      { id: INTERACTIVE_IDS.TSHIRT_L, title: "L", description: "அளவு L (Large)" },
      { id: INTERACTIVE_IDS.TSHIRT_XL, title: "XL", description: "அளவு XL (Extra Large)" },
      { id: INTERACTIVE_IDS.TSHIRT_XXL, title: "XXL", description: "அளவு XXL" },
      { id: INTERACTIVE_IDS.TSHIRT_3XL, title: "3XL", description: "அளவு 3XL" },
    ]
    : [
      { id: INTERACTIVE_IDS.TSHIRT_S, title: "S", description: "Small size" },
      { id: INTERACTIVE_IDS.TSHIRT_M, title: "M", description: "Medium size" },
      { id: INTERACTIVE_IDS.TSHIRT_L, title: "L", description: "Large size" },
      { id: INTERACTIVE_IDS.TSHIRT_XL, title: "XL", description: "Extra Large size" },
      { id: INTERACTIVE_IDS.TSHIRT_XXL, title: "XXL", description: "Double Extra Large size" },
      { id: INTERACTIVE_IDS.TSHIRT_3XL, title: "3XL", description: "Triple Extra Large size" },
    ];

  const isCancelEdit = options?.cancelId === INTERACTIVE_IDS.CANCEL_EDIT;
  const navRows: WhatsAppListRow[] = [
    {
      id: options?.cancelId ?? INTERACTIVE_IDS.CANCEL_REGISTRATION,
      title: options?.cancelLabel ?? LABELS.cancelReg(locale),
      description: isCancelEdit
        ? (locale === "ta"
          ? "மாற்றங்களைச் சேமிக்காமல் நிறுத்த"
          : "Exit editing without saving")
        : (locale === "ta"
          ? "பதிவு செயல்முறையை ரத்து செய்ய"
          : "Stop and discard this draft"),
    },
    {
      id: INTERACTIVE_IDS.MAIN_MENU,
      title: LABELS.mainMenu(locale),
      description: locale === "ta"
        ? "முதன்மை மெனுவுக்குத் திரும்ப"
        : "Return to the main menu",
    },
  ];

  return makeListReply(
    body,
    LABELS.tshirtButton(locale),
    [
      { title: LABELS.tshirtSectionSizes(locale), rows: sizeRows },
      { title: LABELS.tshirtSectionNav(locale), rows: navRows },
    ],
    {
      header: locale === "ta" ? "டி-ஷர்ட் அளவு" : "T-Shirt Size",
      footer: locale === "ta"
        ? "அளவு பட்டியலைத் திறக்க தட்டவும்"
        : "Tap below to open size options",
    },
  );
}

export function buildSummaryMessage(
  locale: Locale,
  bodyText: string,
): OutboundReply {
  return makeButtonReply(
    bodyText,
    [
      replyButton(
        INTERACTIVE_IDS.CONFIRM_REGISTRATION,
        LABELS.confirmSubmit(locale),
      ),
      replyButton(
        INTERACTIVE_IDS.RESTART_REGISTRATION,
        LABELS.restartReg(locale),
      ),
      replyButton(
        INTERACTIVE_IDS.CANCEL_REGISTRATION,
        LABELS.cancelReg(locale),
      ),
    ],
    {
      header: locale === "ta" ? "பதிவு சுருக்கம்" : "Confirm Registration",
      footer: LABELS.footerDefault(locale),
    },
  );
}

export function buildMainMenuNavMessage(
  locale: Locale,
  bodyText: string,
): OutboundReply {
  return makeButtonReply(
    bodyText,
    [replyButton(INTERACTIVE_IDS.MAIN_MENU, LABELS.mainMenu(locale))],
    { footer: "DTEAA Grand Trio Festival & ALUMNI MEET 2027" },
  );
}

export function buildNotRegisteredStatusMessage(
  locale: Locale,
  bodyText: string,
): OutboundReply {
  return makeButtonReply(
    bodyText,
    [
      replyButton(INTERACTIVE_IDS.EVENT_REGISTER, LABELS.registerNow(locale)),
      replyButton(INTERACTIVE_IDS.MAIN_MENU, LABELS.mainMenu(locale)),
    ],
    {
      header: locale === "ta" ? "பதிவு நிலை" : "Registration Status",
      footer: LABELS.footerDefault(locale),
    },
  );
}

export function buildExistingRegistrationNavMessage(
  locale: Locale,
  bodyText: string,
): OutboundReply {
  return makeButtonReply(
    bodyText,
    [
      replyButton(INTERACTIVE_IDS.EVENT_STATUS, LABELS.viewStatus(locale)),
      replyButton(INTERACTIVE_IDS.MAIN_MENU, LABELS.mainMenu(locale)),
    ],
    {
      header: locale === "ta" ? "பதிவு நிலை" : "Registration Status",
      footer: LABELS.footerDefault(locale),
    },
  );
}

export function buildManageVerifyAlumniMessage(
  locale: Locale,
  bodyText: string,
): OutboundReply {
  return makeButtonReply(
    bodyText,
    [replyButton(INTERACTIVE_IDS.MAIN_MENU, LABELS.mainMenu(locale))],
    {
      header: locale === "ta" ? "சுயவிவர சரிபார்ப்பு" : "Verify Alumni",
      footer: locale === "ta"
        ? "ஆண்டை (YYYY) தட்டச்சு செய்யவும்"
        : "Type your year (YYYY) or tap below",
    },
  );
}

export function buildManageRegistrationMenuMessage(
  locale: Locale,
  bodyText: string,
  options?: { allowEdit?: boolean },
): OutboundReply {
  const buttons: WhatsAppReplyButton[] = [
    replyButton(INTERACTIVE_IDS.VIEW_REG_DETAILS, LABELS.viewDetails(locale)),
  ];
  if (options?.allowEdit !== false) {
    buttons.push(
      replyButton(INTERACTIVE_IDS.EDIT_REGISTRATION, LABELS.editReg(locale)),
    );
  }
  buttons.push(replyButton(INTERACTIVE_IDS.MAIN_MENU, LABELS.mainMenu(locale)));

  return makeButtonReply(bodyText, buttons, {
    header: locale === "ta" ? "எனது பதிவு" : "My Registration",
    footer: LABELS.footerDefault(locale),
  });
}

export function buildRegistrationDetailsMessage(
  locale: Locale,
  bodyText: string,
  options?: { allowEdit?: boolean },
): OutboundReply {
  const buttons: WhatsAppReplyButton[] = [];
  if (options?.allowEdit !== false) {
    buttons.push(
      replyButton(INTERACTIVE_IDS.EDIT_REGISTRATION, LABELS.editReg(locale)),
    );
  }
  buttons.push(replyButton(INTERACTIVE_IDS.MAIN_MENU, LABELS.mainMenu(locale)));

  return makeButtonReply(bodyText, buttons, {
    header: locale === "ta" ? "பதிவு விவரங்கள்" : "Registration Details",
    footer: LABELS.footerDefault(locale),
  });
}

export function buildEditFieldListMessage(
  locale: Locale,
  bodyText: string,
): OutboundReply {
  const fieldRows: WhatsAppListRow[] = locale === "ta"
    ? [
      {
        id: INTERACTIVE_IDS.EDIT_FIELD_ATTENDANCE,
        title: "பங்கேற்பு நிலை",
        description: "தனியாக அல்லது குடும்பத்துடன்",
      },
      {
        id: INTERACTIVE_IDS.EDIT_FIELD_FAMILY,
        title: "குடும்ப உறுப்பினர்",
        description: "உடன் வருவோர் எண்ணிக்கை (1–20)",
      },
      {
        id: INTERACTIVE_IDS.EDIT_FIELD_TSHIRT,
        title: "டி-ஷர்ட் அளவு",
        description: "S, M, L, XL, XXL அல்லது 3XL",
      },
    ]
    : [
      {
        id: INTERACTIVE_IDS.EDIT_FIELD_ATTENDANCE,
        title: "Attendance Status",
        description: "Individual or with family",
      },
      {
        id: INTERACTIVE_IDS.EDIT_FIELD_FAMILY,
        title: "Family Members",
        description: "Accompanying count (1–20)",
      },
      {
        id: INTERACTIVE_IDS.EDIT_FIELD_TSHIRT,
        title: "T-Shirt Size",
        description: "S, M, L, XL, XXL, or 3XL",
      },
    ];

  const navRows: WhatsAppListRow[] = [
    {
      id: INTERACTIVE_IDS.CANCEL_EDIT,
      title: LABELS.cancelEdit(locale),
      description: locale === "ta"
        ? "மாற்றங்களைச் சேமிக்காமல் நிறுத்த"
        : "Exit editing without saving",
    },
    {
      id: INTERACTIVE_IDS.MAIN_MENU,
      title: LABELS.mainMenu(locale),
      description: locale === "ta"
        ? "முதன்மை மெனுவுக்குத் திரும்ப"
        : "Return to the main menu",
    },
  ];

  return makeListReply(
    bodyText,
    LABELS.selectFieldBtn(locale),
    [
      { title: LABELS.editableFieldsSection(locale), rows: fieldRows },
      { title: LABELS.tshirtSectionNav(locale), rows: navRows },
    ],
    {
      header: locale === "ta" ? "பதிவை திருத்து" : "Edit Registration",
      footer: locale === "ta"
        ? "மாற்ற வேண்டிய விவரத்தைத் தேர்ந்தெடுக்கவும்"
        : "Tap below to choose a field",
    },
  );
}

export function buildEditConfirmMessage(
  locale: Locale,
  bodyText: string,
): OutboundReply {
  return makeButtonReply(
    bodyText,
    [
      replyButton(INTERACTIVE_IDS.CONFIRM_EDIT, LABELS.confirmSave(locale)),
      replyButton(INTERACTIVE_IDS.RESTART_EDIT, LABELS.restartEdit(locale)),
      replyButton(INTERACTIVE_IDS.CANCEL_EDIT, LABELS.cancelEdit(locale)),
    ],
    {
      header: locale === "ta" ? "மாற்றங்களை உறுதிசெய்" : "Confirm Changes",
      footer: LABELS.footerDefault(locale),
    },
  );
}

export function getCancelEditLabel(locale: Locale): string {
  return LABELS.cancelEdit(locale);
}
