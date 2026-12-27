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
- ALUMNI MEET 2027 registration.
- Profile updates.
- Volunteer assignment dashboard.
- Voice messages.
- AI/LLM calls.
- Bulk messaging or proactive campaigns.

Menu choices 1–5 are visible in Phase 1, but each clearly explains that its workflow is coming in a later phase. This avoids collecting information before the intake and verification workflows are ready.

## Files

- `supabase/config.toml`: disables Supabase JWT verification only for this external webhook. The function verifies Meta's HMAC signature itself.
- `supabase/functions/whatsapp-webhook/index.ts`: webhook handler, persistence, Graph API text replies, language selection and menu.
- `supabase/functions/whatsapp-webhook/helpers.ts`: language, validation, copy and signature helpers.
- `supabase/functions/whatsapp-webhook/helpers_test.ts`: unit tests for helper behavior.
- `supabase/migrations/20261227000000_whatsapp_chatbot_phase1.sql`: private conversation/message tables.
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
- The webhook processes messages synchronously. A durable outbox/queue and retry worker should be added before high-volume use.
- A crash after WhatsApp accepts an outbound message but before the database marks the inbound message processed can cause a duplicate reply on Meta retry. This is an at-least-once delivery edge case; Phase 2/production hardening should introduce an outbound outbox and atomic processing claims.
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
