# DTEAA WhatsApp Chatbot — Phase 1

## Confirmed decisions

- Languages: English and Tamil.
- New alumni registration: pending verification; no automatic verification.
- Backend: Supabase Edge Functions.
- AI: not used in Phase 1. Add an optional fallback in a later phase.
- Website: existing React/Vite site remains on Render.

## Phase 1 scope

1. Meta WhatsApp webhook verification (GET challenge).
2. Verify every inbound POST using `X-Hub-Signature-256` and the Meta App Secret.
3. Receive text messages and delivery-status notifications.
4. Persist conversations and message IDs in private Supabase tables.
5. Ask the user to choose English or Tamil.
6. Show a bilingual main menu.
7. Reply safely to menu selections without pretending that registration is already implemented.
8. Deduplicate webhook retries using the WhatsApp provider message ID.

### Explicitly out of scope

- Alumni registration and identity matching.
- Grand Trio Festival & ALUMNI MEET 2027 registration.
- Profile updates.
- Volunteer assignment dashboard.
- Voice messages.
- AI/LLM calls.
- Bulk messaging or proactive campaigns.

Menu choices 1–5 are visible in Phase 1, but each clearly explains that its workflow is coming in a later phase. This avoids collecting information before the intake and verification workflows are ready.

## Files

- `deno.json`: workspace entry so `deno test` resolves the Edge Function's Deno compiler config instead of the root React `tsconfig.json`.
- `supabase/config.toml`: disables Supabase JWT verification only for this external webhook. The function verifies Meta's HMAC signature itself.
- `supabase/functions/whatsapp-webhook/deno.json`: strict Deno compiler options and pinned `@supabase/supabase-js` import map.
- `supabase/functions/whatsapp-webhook/index.ts`: thin Edge Function entrypoint wiring Supabase client, Graph API sender, and handler.
- `supabase/functions/whatsapp-webhook/handler.ts`: hardened GET/POST webhook handler (size limit, raw-byte HMAC, payload/field/phone validation, atomic claim + outbox enqueue, best-effort immediate dispatch).
- `supabase/functions/whatsapp-webhook/store.ts`: Postgres RPC store adapter and Meta Graph API sender with `AbortSignal.timeout` and retryable-error classification.
- `supabase/functions/whatsapp-webhook/helpers.ts`: language, validation, copy, delivery-status transition, constant-time comparison, and raw-byte HMAC helpers.
- `supabase/functions/whatsapp-webhook/helpers_test.ts`: unit tests for helper behavior.
- `supabase/functions/whatsapp-webhook/handler_test.ts`: handler and in-memory transactional tests covering deduplication, concurrency, retries, failures, security, status ordering, and EN/TA flows.
- `supabase/migrations/20261227000000_whatsapp_chatbot_phase1.sql`: initial private conversation/message tables (already applied).
- `supabase/migrations/20261227010000_whatsapp_chatbot_phase1_hardening.sql`: additive hardening migration adding lease columns, `whatsapp_outbox`, `whatsapp_pending_delivery_statuses`, and transaction-safe `SECURITY INVOKER` RPCs.
- `supabase/functions/.gitignore`: prevents local Edge Function secrets from being committed.

## Required Edge Function secrets

Set these in Supabase Dashboard → Edge Functions → Secrets. Do not commit actual values.

| Secret | Purpose |
|---|---|
| `META_APP_SECRET` | Verify Meta webhook HMAC signatures |
| `WHATSAPP_VERIFY_TOKEN` | Shared token used during webhook subscription verification |
| `WHATSAPP_ACCESS_TOKEN` | Meta access token used to send WhatsApp messages |
| `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp Business phone-number ID |
| `WHATSAPP_GRAPH_API_VERSION` | Explicit Graph API version, format `vNN.N` |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side database access; never expose to the browser |

Supabase injects some project values automatically in Edge Functions, but this implementation expects the service-role key under the explicit name above. Confirm it is present in the Edge Function environment before deployment.

## Deployment sequence

Do not deploy until the following are completed:

1. Review and apply the migration to the intended Supabase project.
2. Set all required Edge Function secrets.
3. Link the local Supabase CLI to the correct project.
4. Check the installed CLI's current command syntax with `supabase functions deploy --help`.
5. Deploy `whatsapp-webhook`.
6. Configure the Meta app webhook callback as:
   `https://<project-ref>.supabase.co/functions/v1/whatsapp-webhook`
7. Enter the exact same `WHATSAPP_VERIFY_TOKEN` in Meta's webhook configuration.
8. Subscribe the WhatsApp Business Account webhook to the `messages` field.
9. Send a test message from an allowed test recipient.

The webhook's `verify_jwt = false` setting is required because Meta does not send a Supabase JWT. This does **not** make the POST handler unauthenticated: the handler rejects requests without a valid Meta HMAC signature.

## Manual acceptance checklist

- [ ] Meta GET verification returns the exact challenge only when the verify token matches.
- [ ] A wrong verify token returns HTTP 403.
- [ ] A POST without a valid `X-Hub-Signature-256` returns HTTP 401.
- [ ] A valid text message creates one conversation and one inbound message.
- [ ] The first interaction asks the user to choose English or Tamil.
- [ ] Replying `1` selects English and displays the English menu.
- [ ] Replying `2` selects Tamil and displays the Tamil menu.
- [ ] Replying `MENU` redisplays the menu in the saved language.
- [ ] Selecting menu options explains that the workflow is not yet enabled.
- [ ] A duplicate Meta message ID is not processed twice.
- [ ] Delivery-status webhooks update the corresponding outbound message.
- [ ] No Supabase service-role key or Meta token is present in frontend assets or Git.
- [ ] Conversation and message tables are inaccessible to anon/authenticated roles.

## Operational notes and known limitations

- Phase 1 stores message text to support conversation continuity and troubleshooting. Restrict dashboard access and define a retention policy before public launch.
- Hardened webhook processing uses an atomic PostgreSQL inbound claim (`claim_whatsapp_inbound_message`) with leases and a durable transactional outbox (`whatsapp_outbox` with `UNIQUE (inbound_message_id)`). Outbound delivery is **at-least-once**, not exactly-once:
  - A crash, network drop, or DB failure after Meta accepts `POST /messages` and before `complete_whatsapp_outbox_sent` commits leaves the outbox row in `dispatching` with an expiring lease; when reclaimed and retried, a duplicate outbound WhatsApp message can be sent.
  - Due retry rows in `whatsapp_outbox` are drained opportunistically during subsequent webhook invocations until a dedicated scheduled worker (e.g., `pg_cron` or queue consumer) is added.
- Tamil message copy should be reviewed by a fluent Tamil speaker before public launch.
- Configure Meta's allowed test recipients and production business verification as required by Meta.
- Do not send unsolicited follow-up messages. Outside the customer-service window, use approved message templates and comply with Meta's current messaging policies.

## Phase 2 entry criteria

Before enabling registration, design and test:
- Existing alumni matching using normalized E.164 mobile numbers.
- A pending-registration intake table.
- Duplicate and ambiguous-match handling.
- Explicit consent and identity verification.
- A controlled server-side function to create/update the event registration only after identity has been established.
- Admin/volunteer review and audit history.
