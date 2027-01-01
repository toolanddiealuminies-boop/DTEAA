import {
  INTERACTIVE_IDS,
  META_LIMITS,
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
  extractInboundInteractiveReply,
  extractInboundTemplateButtonReply,
  getCancelEditLabel,
  validateInteractivePayload,
  type WhatsAppInteractiveButtonPayload,
  type WhatsAppInteractiveListPayload,
} from "./interactive.ts";
import type { Locale } from "./helpers.ts";

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("all 16 required stable interactive IDs match exact specification", () => {
  const requiredIds: Record<string, string> = {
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
  };

  for (const [key, expected] of Object.entries(requiredIds)) {
    const actual = (INTERACTIVE_IDS as Record<string, string>)[key];
    assert(actual === expected, `Expected INTERACTIVE_IDS.${key} === ${expected}, got ${actual}`);
  }

  assert(TSHIRT_ID_TO_SIZE.TSHIRT_S === "S", "TSHIRT_S mapping mismatch");
  assert(TSHIRT_ID_TO_SIZE.TSHIRT_M === "M", "TSHIRT_M mapping mismatch");
  assert(TSHIRT_ID_TO_SIZE.TSHIRT_L === "L", "TSHIRT_L mapping mismatch");
  assert(TSHIRT_ID_TO_SIZE.TSHIRT_XL === "XL", "TSHIRT_XL mapping mismatch");
  assert(TSHIRT_ID_TO_SIZE.TSHIRT_XXL === "XXL", "TSHIRT_XXL mapping mismatch");
  assert(TSHIRT_ID_TO_SIZE.TSHIRT_3XL === "3XL", "TSHIRT_3XL mapping mismatch");
});

Deno.test("all English and Tamil interactive builders pass strict Meta API validation", () => {
  const locales: Locale[] = ["en", "ta"];

  const initialLang = buildLanguagePromptMessage();
  assert(initialLang.type === "interactive", "Language prompt must be interactive");
  assert(
    validateInteractivePayload(initialLang.interactive).valid,
    "Initial language prompt failed validation",
  );
  assert(initialLang.interactive.type === "button", "Language prompt must use reply buttons");
  assert(initialLang.interactive.action.buttons.length === 2, "Initial language prompt should have 2 buttons");
  assert(
    initialLang.interactive.action.buttons[0].reply.id === INTERACTIVE_IDS.LANG_EN &&
      initialLang.interactive.action.buttons[1].reply.id === INTERACTIVE_IDS.LANG_TA,
    "Language button IDs mismatch",
  );

  for (const locale of locales) {
    const messages = [
      {
        name: `change_language(${locale})`,
        msg: buildLanguagePromptMessage({ allowMainMenu: true, locale, prefix: "Notice" }),
      },
      { name: `main_menu(${locale})`, msg: buildMainMenuMessage(locale, "Welcome back") },
      { name: `verify_alumni(${locale})`, msg: buildVerifyAlumniMessage(locale, "Enter year") },
      { name: `confirm_profile(${locale})`, msg: buildConfirmProfileMessage(locale, "Confirm details") },
      { name: `text_input(${locale})`, msg: buildTextInputFlowMessage(locale, "Enter your name") },
      { name: `attendance(${locale})`, msg: buildAttendanceMessage(locale, "Choose attendance") },
      { name: `tshirt_list(${locale})`, msg: buildTshirtListMessage(locale, "Choose size") },
      { name: `summary(${locale})`, msg: buildSummaryMessage(locale, "Review your registration") },
      { name: `main_menu_nav(${locale})`, msg: buildMainMenuNavMessage(locale, "Done") },
      { name: `not_registered(${locale})`, msg: buildNotRegisteredStatusMessage(locale, "Not found") },
    ];

    for (const { name, msg } of messages) {
      assert(msg.type === "interactive", `${name} must be interactive`);
      const check = validateInteractivePayload(msg.interactive);
      assert(
        check.valid,
        `${name} failed Meta validation: ${check.valid ? "" : check.reason}`,
      );
      assert(
        msg.body === msg.interactive.body.text,
        `${name} body must mirror interactive.body.text`,
      );
      if (msg.interactive.type === "button") {
        assert(
          msg.interactive.action.buttons.length <= META_LIMITS.MAX_REPLY_BUTTONS,
          `${name} exceeds max 3 buttons`,
        );
        for (const btn of msg.interactive.action.buttons) {
          assert(
            btn.reply.title.length <= META_LIMITS.MAX_BUTTON_TITLE_CHARS &&
              [...btn.reply.title].length <= META_LIMITS.MAX_BUTTON_TITLE_CHARS,
            `${name} button "${btn.reply.title}" exceeds ${META_LIMITS.MAX_BUTTON_TITLE_CHARS} chars (len=${btn.reply.title.length})`,
          );
        }
      } else {
        const totalRows = msg.interactive.action.sections.reduce(
          (acc, s) => acc + s.rows.length,
          0,
        );
        assert(totalRows <= META_LIMITS.MAX_LIST_ROWS, `${name} exceeds max 10 list rows`);
        assert(
          msg.interactive.action.button.length <= META_LIMITS.MAX_LIST_BUTTON_CHARS,
          `${name} list button exceeds 20 chars`,
        );
      }
    }

    // Verify exact T-shirt list rows and order
    const tshirtMsg = buildTshirtListMessage(locale);
    assert(tshirtMsg.type === "interactive" && tshirtMsg.interactive.type === "list", "T-shirt must be list message");
    const sizeIds = tshirtMsg.interactive.action.sections[0].rows.map((r) => r.id);
    assert(
      JSON.stringify(sizeIds) === JSON.stringify([
        INTERACTIVE_IDS.TSHIRT_S,
        INTERACTIVE_IDS.TSHIRT_M,
        INTERACTIVE_IDS.TSHIRT_L,
        INTERACTIVE_IDS.TSHIRT_XL,
        INTERACTIVE_IDS.TSHIRT_XXL,
        INTERACTIVE_IDS.TSHIRT_3XL,
      ]),
      `T-shirt list IDs mismatch for ${locale}`,
    );
    const navIds = tshirtMsg.interactive.action.sections[1].rows.map((r) => r.id);
    assert(
      JSON.stringify(navIds) === JSON.stringify([
        INTERACTIVE_IDS.CANCEL_REGISTRATION,
        INTERACTIVE_IDS.MAIN_MENU,
      ]),
      `T-shirt navigation rows mismatch for ${locale}`,
    );
  }

  // Long dynamic body text is safely truncated to 1024 chars.
  const longSummary = buildSummaryMessage("en", "A".repeat(1500));
  assert(longSummary.type === "interactive", "Long summary must stay interactive");
  assert(longSummary.body.length <= META_LIMITS.MAX_BODY_CHARS, "Long body must truncate to <= 1024");
  assert(
    validateInteractivePayload(longSummary.interactive).valid,
    "Truncated long summary must pass validation",
  );

  // Plain text helper sanity check
  const plain = buildTextReply("Plain text");
  assert(plain.type === "text" && plain.body === "Plain text", "Plain text helper mismatch");
});

Deno.test("validateInteractivePayload rejects Meta limit violations", () => {
  const validButtonBase: WhatsAppInteractiveButtonPayload = {
    type: "button",
    body: { text: "Choose one" },
    action: {
      buttons: [
        { type: "reply", reply: { id: "ID_1", title: "One" } },
      ],
    },
  };
  assert(validateInteractivePayload(validButtonBase).valid, "Base button payload should be valid");

  // >3 reply buttons
  const fourButtons: WhatsAppInteractiveButtonPayload = {
    ...validButtonBase,
    action: {
      buttons: [1, 2, 3, 4].map((i) => ({
        type: "reply",
        reply: { id: `ID_${i}`, title: `Option ${i}` },
      })),
    },
  };
  assert(!validateInteractivePayload(fourButtons).valid, "Should reject >3 buttons");

  // Button title >20 chars
  const longTitle: WhatsAppInteractiveButtonPayload = {
    ...validButtonBase,
    action: {
      buttons: [
        {
          type: "reply",
          reply: { id: "EVENT_REGISTER", title: "Register for Grand Trio Festival & ALUMNI MEET 2027" },
        },
      ],
    },
  };
  assert(!validateInteractivePayload(longTitle).valid, "Should reject button title >20 chars");

  // Duplicate button titles
  const dupTitles: WhatsAppInteractiveButtonPayload = {
    ...validButtonBase,
    action: {
      buttons: [
        { type: "reply", reply: { id: "A", title: "Same" } },
        { type: "reply", reply: { id: "B", title: "Same" } },
      ],
    },
  };
  assert(!validateInteractivePayload(dupTitles).valid, "Should reject duplicate button titles");

  // Duplicate button IDs
  const dupIds: WhatsAppInteractiveButtonPayload = {
    ...validButtonBase,
    action: {
      buttons: [
        { type: "reply", reply: { id: "SAME", title: "One" } },
        { type: "reply", reply: { id: "SAME", title: "Two" } },
      ],
    },
  };
  assert(!validateInteractivePayload(dupIds).valid, "Should reject duplicate button IDs");

  // Body >1024 chars
  assert(
    !validateInteractivePayload({
      ...validButtonBase,
      body: { text: "x".repeat(1025) },
    }).valid,
    "Should reject body >1024 chars",
  );

  // Header >60 chars
  assert(
    !validateInteractivePayload({
      ...validButtonBase,
      header: { type: "text", text: "h".repeat(61) },
    }).valid,
    "Should reject header >60 chars",
  );

  // Footer >60 chars
  assert(
    !validateInteractivePayload({
      ...validButtonBase,
      footer: { text: "f".repeat(61) },
    }).valid,
    "Should reject footer >60 chars",
  );

  const validListBase: WhatsAppInteractiveListPayload = {
    type: "list",
    body: { text: "Pick one" },
    action: {
      button: "Choose",
      sections: [
        {
          title: "Options",
          rows: [{ id: "R1", title: "Row 1", description: "Desc 1" }],
        },
      ],
    },
  };
  assert(validateInteractivePayload(validListBase).valid, "Base list payload should be valid");

  // >10 list rows
  assert(
    !validateInteractivePayload({
      ...validListBase,
      action: {
        button: "Choose",
        sections: [{
          title: "Too many",
          rows: Array.from({ length: 11 }, (_, i) => ({
            id: `R_${i}`,
            title: `Row ${i}`,
          })),
        }],
      },
    }).valid,
    "Should reject >10 list rows",
  );

  // Row title >24 chars
  assert(
    !validateInteractivePayload({
      ...validListBase,
      action: {
        button: "Choose",
        sections: [{
          title: "Sizes",
          rows: [{ id: "R1", title: "T".repeat(25) }],
        }],
      },
    }).valid,
    "Should reject row title >24 chars",
  );

  // Row description >72 chars
  assert(
    !validateInteractivePayload({
      ...validListBase,
      action: {
        button: "Choose",
        sections: [{
          title: "Sizes",
          rows: [{ id: "R1", title: "S", description: "D".repeat(73) }],
        }],
      },
    }).valid,
    "Should reject row description >72 chars",
  );

  // List button >20 chars
  assert(
    !validateInteractivePayload({
      ...validListBase,
      action: {
        ...validListBase.action,
        button: "B".repeat(21),
      },
    }).valid,
    "Should reject list button >20 chars",
  );

  // Section title >24 chars
  assert(
    !validateInteractivePayload({
      ...validListBase,
      action: {
        button: "Choose",
        sections: [{
          title: "S".repeat(25),
          rows: [{ id: "R1", title: "S" }],
        }],
      },
    }).valid,
    "Should reject section title >24 chars",
  );
});

Deno.test("extractInboundInteractiveReply parses button_reply and list_reply safely", () => {
  const btn = extractInboundInteractiveReply({
    type: "button_reply",
    button_reply: { id: " EVENT_REGISTER ", title: "Register Now" },
  });
  assert(
    btn !== null && btn.type === "button_reply" && btn.id === "EVENT_REGISTER" &&
      btn.title === "Register Now" && btn.description === null,
    "button_reply extraction mismatch",
  );

  const list = extractInboundInteractiveReply({
    type: "list_reply",
    list_reply: { id: "TSHIRT_XXL", title: "XXL", description: "Double Extra Large size" },
  });
  assert(
    list !== null && list.type === "list_reply" && list.id === "TSHIRT_XXL" &&
      list.title === "XXL" && list.description === "Double Extra Large size",
    "list_reply extraction mismatch",
  );

  assert(extractInboundInteractiveReply(null) === null, "Expected null for null");
  assert(extractInboundInteractiveReply({ type: "button_reply" }) === null, "Expected null for missing button_reply");
  assert(extractInboundInteractiveReply({ type: "button_reply", button_reply: { id: "   " } }) === null, "Expected null for blank id");
  assert(extractInboundInteractiveReply({ type: "list_reply", list_reply: { id: "x".repeat(201) } }) === null, "Expected null for oversized list id");
  assert(extractInboundInteractiveReply({ type: "nfm_reply", nfm_reply: { id: "foo" } }) === null, "Expected null for unsupported interactive type");
});

Deno.test("extractInboundTemplateButtonReply parses template quick reply buttons safely", () => {
  const maxLen = META_LIMITS.MAX_BUTTON_ID_CHARS;

  // 1. Valid payload and text (trimmed)
  const trimmed = extractInboundTemplateButtonReply({
    payload: " Register Now ",
    text: " Register Now ",
  });
  assert(
    trimmed !== null && trimmed.payload === "Register Now" &&
      trimmed.text === "Register Now",
    "Expected trimmed payload and text",
  );

  // Custom payload preserved alongside visible text
  const custom = extractInboundTemplateButtonReply({
    payload: "REGISTER",
    text: "Register Now",
  });
  assert(
    custom !== null && custom.payload === "REGISTER" &&
      custom.text === "Register Now",
    "Expected custom payload preserved alongside text",
  );

  // Payload-only (text absent or null)
  const payloadOnly = extractInboundTemplateButtonReply({
    payload: "EVENT_REGISTER",
  });
  assert(
    payloadOnly !== null && payloadOnly.payload === "EVENT_REGISTER" &&
      payloadOnly.text === null,
    "Expected payload-only object accepted",
  );
  const payloadWithNullText = extractInboundTemplateButtonReply({
    payload: "EVENT_REGISTER",
    text: null,
  });
  assert(
    payloadWithNullText !== null &&
      payloadWithNullText.payload === "EVENT_REGISTER" &&
      payloadWithNullText.text === null,
    "Expected payload with null text accepted",
  );

  // 2. Payload absent with valid text: accepted
  const textOnly = extractInboundTemplateButtonReply({
    text: "பதிவு செய்க",
  });
  assert(
    textOnly !== null && textOnly.payload === null &&
      textOnly.text === "பதிவு செய்க",
    "Expected text-only object accepted",
  );

  // 3. Payload null with valid text: accepted
  const nullPayload = extractInboundTemplateButtonReply({
    payload: null,
    text: "Register Now",
  });
  assert(
    nullPayload !== null && nullPayload.payload === null &&
      nullPayload.text === "Register Now",
    "Expected null payload with valid text accepted",
  );

  // 4. Explicit blank payload with valid text: rejected (no fallback)
  for (const blank of ["", "   "]) {
    assert(
      extractInboundTemplateButtonReply({
        payload: blank,
        text: "Register Now",
      }) === null,
      "Expected blank payload rejected without falling back to text",
    );
  }

  // 5. Explicit non-string payload with valid text: rejected (no fallback)
  for (const badPayload of [12345, true, {}, []]) {
    assert(
      extractInboundTemplateButtonReply({
        payload: badPayload,
        text: "Register Now",
      }) === null,
      "Expected non-string payload rejected without falling back to text",
    );
  }

  // 6. Oversized payload with valid text: rejected (no fallback)
  assert(
    extractInboundTemplateButtonReply({
      payload: "x".repeat(maxLen + 1),
      text: "Register Now",
    }) === null,
    "Expected oversized payload rejected without falling back to text",
  );

  // 7. Explicit blank text: rejected
  for (const blank of ["", "   "]) {
    assert(
      extractInboundTemplateButtonReply({
        payload: "REGISTER",
        text: blank,
      }) === null,
      "Expected explicit blank text with payload rejected",
    );
    assert(
      extractInboundTemplateButtonReply({ text: blank }) === null,
      "Expected explicit blank text alone rejected",
    );
  }

  // 8. Non-string text: rejected
  for (const badText of [42, false, {}, []]) {
    assert(
      extractInboundTemplateButtonReply({
        payload: "REGISTER",
        text: badText,
      }) === null,
      "Expected non-string text with payload rejected",
    );
    assert(
      extractInboundTemplateButtonReply({ text: badText }) === null,
      "Expected non-string text alone rejected",
    );
  }

  // 9. Oversized text: rejected
  assert(
    extractInboundTemplateButtonReply({
      payload: "REGISTER",
      text: "y".repeat(maxLen + 1),
    }) === null,
    "Expected oversized text with payload rejected",
  );
  assert(
    extractInboundTemplateButtonReply({
      text: "y".repeat(maxLen + 1),
    }) === null,
    "Expected oversized text alone rejected",
  );

  // 10. Both fields absent or invalid: rejected
  for (
    const invalid of [
      null,
      undefined,
      "Register Now",
      {},
      { payload: null, text: null },
      { payload: "   ", text: "" },
      {
        payload: "x".repeat(maxLen + 1),
        text: "y".repeat(maxLen + 1),
      },
    ]
  ) {
    assert(
      extractInboundTemplateButtonReply(invalid) === null,
      "Expected invalid button object rejected",
    );
  }
});

Deno.test("registration management and edit interactive IDs and EN/TA builders pass Meta validation", () => {
  const newIds: Record<string, string> = {
    VIEW_REG_DETAILS: "VIEW_REG_DETAILS",
    EDIT_REGISTRATION: "EDIT_REGISTRATION",
    EDIT_FIELD_ATTENDANCE: "EDIT_FIELD_ATTENDANCE",
    EDIT_FIELD_FAMILY: "EDIT_FIELD_FAMILY",
    EDIT_FIELD_TSHIRT: "EDIT_FIELD_TSHIRT",
    CONFIRM_EDIT: "CONFIRM_EDIT",
    RESTART_EDIT: "RESTART_EDIT",
    CANCEL_EDIT: "CANCEL_EDIT",
  };
  for (const [key, expected] of Object.entries(newIds)) {
    const actual = (INTERACTIVE_IDS as Record<string, string>)[key];
    assert(actual === expected, `Expected INTERACTIVE_IDS.${key} === ${expected}, got ${actual}`);
  }

  for (const locale of ["en", "ta"] as Locale[]) {
    const cancelOpts = {
      cancelId: INTERACTIVE_IDS.CANCEL_EDIT,
      cancelLabel: getCancelEditLabel(locale),
    };
    const builders = [
      {
        name: `manage_menu_open(${locale})`,
        msg: buildManageRegistrationMenuMessage(locale, "Found registration", { allowEdit: true }),
      },
      {
        name: `manage_menu_closed(${locale})`,
        msg: buildManageRegistrationMenuMessage(locale, "Found registration", { allowEdit: false }),
      },
      {
        name: `reg_details_open(${locale})`,
        msg: buildRegistrationDetailsMessage(locale, "Details", { allowEdit: true }),
      },
      {
        name: `reg_details_closed(${locale})`,
        msg: buildRegistrationDetailsMessage(locale, "Details", { allowEdit: false }),
      },
      {
        name: `manage_verify(${locale})`,
        msg: buildManageVerifyAlumniMessage(locale, "Enter year"),
      },
      {
        name: `edit_field_list(${locale})`,
        msg: buildEditFieldListMessage(locale, "Choose field"),
      },
      {
        name: `edit_confirm(${locale})`,
        msg: buildEditConfirmMessage(locale, "Confirm changes"),
      },
      {
        name: `existing_reg_nav(${locale})`,
        msg: buildExistingRegistrationNavMessage(locale, "Already registered"),
      },
      {
        name: `edit_attendance(${locale})`,
        msg: buildAttendanceMessage(locale, undefined, cancelOpts),
      },
      {
        name: `edit_text_input(${locale})`,
        msg: buildTextInputFlowMessage(locale, "Enter family count", cancelOpts),
      },
      {
        name: `edit_tshirt_list(${locale})`,
        msg: buildTshirtListMessage(locale, undefined, cancelOpts),
      },
    ];

    for (const { name, msg } of builders) {
      assert(msg.type === "interactive", `${name} must be interactive`);
      const check = validateInteractivePayload(msg.interactive);
      assert(
        check.valid,
        `${name} failed Meta validation: ${check.valid ? "" : check.reason}`,
      );
      if (msg.interactive.type === "button") {
        assert(
          msg.interactive.action.buttons.length <= META_LIMITS.MAX_REPLY_BUTTONS,
          `${name} exceeds max 3 buttons`,
        );
        for (const btn of msg.interactive.action.buttons) {
          assert(
            btn.reply.title.length <= META_LIMITS.MAX_BUTTON_TITLE_CHARS &&
              [...btn.reply.title].length <= META_LIMITS.MAX_BUTTON_TITLE_CHARS,
            `${name} button "${btn.reply.title}" exceeds ${META_LIMITS.MAX_BUTTON_TITLE_CHARS} chars (len=${btn.reply.title.length})`,
          );
        }
      } else {
        assert(
          msg.interactive.action.button.length <= META_LIMITS.MAX_LIST_BUTTON_CHARS,
          `${name} list button exceeds 20 chars`,
        );
        const totalRows = msg.interactive.action.sections.reduce(
          (acc, s) => acc + s.rows.length,
          0,
        );
        assert(totalRows <= META_LIMITS.MAX_LIST_ROWS, `${name} exceeds max 10 rows`);
        for (const section of msg.interactive.action.sections) {
          if (section.title) {
            assert(
              section.title.length <= META_LIMITS.MAX_LIST_SECTION_TITLE_CHARS,
              `${name} section title "${section.title}" exceeds 24 chars`,
            );
          }
          for (const row of section.rows) {
            assert(
              row.title.length <= META_LIMITS.MAX_LIST_ROW_TITLE_CHARS,
              `${name} row title "${row.title}" exceeds 24 chars`,
            );
          }
        }
      }
    }
  }
});
