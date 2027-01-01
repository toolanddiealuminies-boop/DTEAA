# DTEAA WhatsApp Chatbot — Phase 2 (Grand Trio Festival & ALUMNI MEET 2027 Registration)

> **Status:** Implemented locally and tested with automated tests. **Not yet applied to production.**

## Scope & Confirmed Product Decisions

- **Exclusive event:** `Grand Trio Festival & ALUMNI MEET 2027` (`slug: alumni-meet-2027`), sourced from `public.events` (`date`, `location`, `is_active`, `registration_deadline`).
- **Open registration:** Both existing alumni and non-alumni attendees can register. Alumni membership is NOT mandatory.
- **Profile isolation:** WhatsApp registration never creates or modifies `profiles`, `personal_details`, `contact_details`, or website `event_registrations`.
- **Family details:** Count only (`1`–`20` accompanying family members, excluding self). No individual guest names or relationships collected.
- **Existing alumnus verification (Challenge-then-Confirm):**
  - Phone matching uses `public.normalize_indian_mobile_e164(mobile)` (non-unique functional index; handles legacy formats without altering existing rows).
  - If an unambiguous single profile matches (`status IN ('verified', 'pending')`), the bot asks for **Year of Passing (YYYY)** or `SKIP` before revealing any profile information or web-registration existence.
  - Up to 2 year-check attempts are permitted. On failure, `SKIP`, `2 (Not me)`, or ambiguous match (`>1` profiles), all temporary candidate fields are wiped and manual registration proceeds with zero PII exposed.
  - Only after year verification succeeds does the bot show `Name`, `Department`, `Year of Passing`, and the incoming WhatsApp number for confirmation (never email, DOB, blood group, addresses, or alumni ID).
- **T-shirt size:** Required for every attending registrant (`S`, `M`, `L`, `XL`, `XXL`, `3XL`).
- **Bilingual support:** English (`en`) and Tamil (`ta`) using the existing `preferred_language` mechanism. Option `3` in the simplified menu switches language.
- **Admin dashboard:** Displays Website and WhatsApp registrations separately, computes deduplicated combined attendance and T-shirt totals (preventing double-counting when `matched_user_id` overlaps an attending website registration), and exports both channels to CSV.
- **No AI/LLM calls.** All transitions, validation, and replies are deterministic.

## Files Added / Modified

- `supabase/migrations/20261227030000_whatsapp_alumni_meet_2027.sql` (new additive migration; zero backslashes; all RPCs `SECURITY INVOKER` + `service_role`-only)
- `supabase/functions/whatsapp-webhook/helpers.ts` (extended `ConversationChanges`, simplified EN/TA menu, Phase 2 constants and parsers)
- `supabase/functions/whatsapp-webhook/registration_flow.ts` (new deterministic bilingual state machine)
- `supabase/functions/whatsapp-webhook/store.ts` (uses `_v2` RPCs and new registration/lookup RPCs)
- `supabase/functions/whatsapp-webhook/handler.ts` (delegates to `processWhatsAppMessage`, preserving HMAC signature, body limit, idempotent claim, outbox, and delivery-status handling)
- `supabase/functions/whatsapp-webhook/helpers_test.ts` (updated menu assertions + parser + SQL migration security assertions)
- `supabase/functions/whatsapp-webhook/registration_flow_test.ts` (new comprehensive state machine tests)
- `supabase/functions/whatsapp-webhook/handler_test.ts` (updated mock store + end-to-end signed webhook tests)
- `lib/alumniMeetStats.ts` (new pure stats & cross-channel deduplication helper)
- `lib/alumniMeet.ts` (re-exports stats helper + adds `fetchAllWhatsAppRegistrations`)
- `components/events/AlumniMeetAdmin.tsx` (combined deduplicated totals, separate Website and WhatsApp tables, combined CSV export)

## Database Changes (`20261227030000_whatsapp_alumni_meet_2027.sql`)

1. **`public.whatsapp_conversations`** — adds `flow_data JSONB NOT NULL DEFAULT '{}'::jsonb` (checked to be a JSON object ≤ 8192 bytes), `flow_updated_at TIMESTAMPTZ`, `state_version INTEGER NOT NULL DEFAULT 0` (optimistic concurrency), `alumni_verify_failed_count INTEGER NOT NULL DEFAULT 0`, and `alumni_verify_locked_until TIMESTAMPTZ` (persistent brute-force lockout not reset by `MENU`/`CANCEL`).
2. **`public.normalize_indian_mobile_e164(TEXT)`** — immutable `SECURITY INVOKER` normalizer (`service_role`-only) + non-unique functional index `contact_details_normalized_mobile_e164_idx`.
3. **`public.event_whatsapp_registrations`** — dedicated table linked to `public.events(slug)` and `public.whatsapp_conversations(id)`:
   - Partial unique index `(event_id, phone_e164) WHERE registration_status = 'confirmed'`
   - Partial unique index `(event_id, matched_user_id) WHERE registration_status = 'confirmed' AND matched_user_id IS NOT NULL`
   - Strict consistency CHECK constraints for `attendance_status`, `family_member_count`, `total_participants`, `tshirt_size`, `pass_out_year` (`1950–2027`), `phone_e164` (`^[+][1-9][0-9]{7,14}$`, zero backslashes), and `registrant_type`/`match_status` (compatible with `ON DELETE SET NULL` on `matched_user_id`).
   - `BEFORE UPDATE` trigger `touch_event_whatsapp_registrations_updated_at` keeps `updated_at` current.
   - RLS enabled: `service_role` full access; `authenticated` SELECT allowed only when `public.is_admin()`; `anon` and `PUBLIC` revoked.
4. **Additive `SECURITY INVOKER` RPCs (`service_role` execute only):**
   - `claim_whatsapp_inbound_message_v2` (checks duplicate `provider_message_id` first, then enforces per-conversation in-flight serialization via `conversation_busy`, and returns `state_version`, `alumni_verify_failed_count`, `alumni_verify_locked_until`)
   - `enqueue_whatsapp_outbox_and_complete_inbound_v2` (locks conversation before message, verifies optimistic `p_expected_state_version` returning `state_conflict`, increments `state_version`, and updates lockout fields only when `p_update_alumni_verify` is true)
   - `get_whatsapp_event_status` (exact IST deadline formula matching `enforce_event_registration()`)
   - `get_whatsapp_registration_by_phone`
   - `lookup_alumni_by_whatsapp_phone` (returns profile fields ONLY when `match_count = 1`)
   - `create_whatsapp_event_registration` (atomic, deadline-checked, duplicate-safe with `unique_violation` handling and idempotent `source_inbound_message_id` confirm retry)

> **Operational note:** Phase 1 RPCs (`claim_whatsapp_inbound_message` and `enqueue_whatsapp_outbox_and_complete_inbound`) are kept intact so the migration can be applied before deploying the updated Edge Function with zero downtime.

## Privacy & Security Considerations

- Phone matching is **never** treated as identity verification.
- **Brute-force protection (H-1):** `alumni_verify_failed_count` and `alumni_verify_locked_until` persist on `whatsapp_conversations` and are never cleared by `MENU`, `Hi`, or `CANCEL`. After 2 wrong year guesses, alumni lookup is skipped for 24 hours and the user is routed directly to manual non-alumni registration with zero PII leaked.
- **Same-phone concurrency protection (H-2):** `claim_whatsapp_inbound_message_v2` returns `conversation_busy` if another inbound message holds an active lease on the same conversation, and `enqueue_whatsapp_outbox_and_complete_inbound_v2` verifies optimistic `state_version` before updating state.
- `candidate*` fields inside `flow_data` are wiped immediately on verification failure, `SKIP`, `Not me`, cancellation, expiration (24h), confirmation, or `MENU`.
- No PII is logged by `store.ts` or `handler.ts`; all DB errors pass through `extractSafeDbErrorDiagnostics()`.
- Cross-channel web registration existence is never disclosed before passing the year-of-passing challenge.
- `already_registered_matched_alumni` never prints a mismatched phone number or another phone's registration details.
- All E.164 regex constraints use `[+]` (zero backslashes) to avoid escaping corruption.
- `event_whatsapp_registrations_match_consistency_check` remains compatible with `ON DELETE SET NULL` on `matched_user_id` while `create_whatsapp_event_registration` enforces `matched_user_id IS NOT NULL` at insert time.
- **Admin Dashboard resilience (H-4):** `AlumniMeetAdmin.tsx` loads WhatsApp registrations independently so website registrations and event settings remain available even if the WhatsApp table is unavailable or before migration.

## Controlled Production Rollout Checklist (After Approval)

1. Review `git diff` and verify all automated tests, `tsc --noEmit`, and `npm run build` pass.
2. Apply `supabase/migrations/20261227030000_whatsapp_alumni_meet_2027.sql` to the target Supabase project (`wdlgexgtvrmifoexjxqb`).
3. Verify migration self-checks succeeded, confirm `event_whatsapp_registrations` RLS blocks `anon`/non-admin `authenticated`, and run Supabase security advisors.
4. Deploy `whatsapp-webhook` Edge Function (no new secrets required).
5. Run live acceptance tests with Meta test numbers in English and Tamil:
   - Non-alumni individual registration & family registration (1–20)
   - Existing alumnus Challenge-then-Confirm (verify profile unchanged)
   - Wrong year (2x) and `SKIP` (verify zero PII leaked)
   - Duplicate registration attempt & cross-channel web duplicate block
   - View registration (`2`) and language switch (`3`)
   - Verify rows in Admin Dashboard `Grand Trio Festival & ALUMNI MEET 2027` tab (separate tables, deduplicated combined totals, CSV export with Tamil UTF-8 characters).
6. Merge `feature/whatsapp-chatbot-phase-1` (or Phase 2 branch) to production and deploy the React frontend to Render.
