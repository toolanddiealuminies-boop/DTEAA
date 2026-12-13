# Phase 0 — authentication data guardrails

## Scope

- Keep `personal_details.email` required. Phone-first registration must collect an email address because the existing schema requires it and it remains useful for account recovery.
- Validate the email field in the registration form, including required and syntax checks.
- Normalize recognized Indian mobile formats to E.164 (`+91...`).
- Enforce E.164 format and uniqueness for non-null mobile values.
- Enforce case-insensitive uniqueness for personal email addresses.

## Production data audit (2026-12-13)

- 263 contact rows; 263 non-empty mobile values.
- 232 values were standard 10-digit Indian mobile numbers.
- 23 values had a leading zero.
- 1 value had the 91 country prefix.
- 7 values require manual review: 4 ten-digit values do not begin with an Indian mobile prefix (6–9), and 3 values do not match a recognized format.
- No duplicate mobile groups were found after normalizing recognized formats.
- 264 personal email values; no blanks or case-insensitive duplicates were found.

## Applying the migration safely

The migration is fail-closed. It checks for unrecognized mobile values, duplicate normalized mobile values, blank emails, and duplicate emails before changing data. If any check fails, the transaction stops without applying the normalization or indexes.

Before applying it to production:
1. Review the seven legacy mobile values in the Supabase dashboard with the association's authorized records.
2. Correct each value only after confirming the member's actual number; do not infer or auto-correct it.
3. Re-run the audit queries.
4. Apply this migration in a controlled maintenance window and verify the constraints and indexes afterwards.

No production database changes are made by committing this migration file.
