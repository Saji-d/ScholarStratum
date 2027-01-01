# ADR-0002: Authentication, data isolation and AI privacy

- **Status:** Accepted
- **Date:** 2027-01-01

## Authentication

- Supabase Auth with **Google and GitHub OAuth** only. The email provider is disabled: Supabase's default SMTP only delivers to project members, so public magic links would not work, and open email/password sign-up would invite abuse. It can be enabled later with a verified free SMTP service.
- Sign-in buttons are shown only for providers listed in `NEXT_PUBLIC_AUTH_PROVIDERS`, so unconfigured providers never appear.
- PKCE code exchange at `/auth/callback`; the `next` parameter accepts same-origin relative paths only (no open redirects). Redirect URLs in Supabase are an exact allow-list (production + localhost).
- Server code trusts `auth.getUser()` (validated by Supabase Auth), never an unverified session cookie. The proxy refreshes sessions and marks `/library` responses `private, no-store`.

## Data isolation

- `papers` holds shared scholarly metadata. Clients can read it but cannot write it; writes go through the `security definer` function `upsert_paper`, which only fills empty fields and never overwrites existing metadata.
- Every private table (`saved_papers`, `collections`, `collection_papers`, `notes`, `tags`, `paper_tags`, `profiles`) has RLS scoped to `auth.uid()` for SELECT, INSERT, UPDATE and DELETE. Join tables use composite foreign keys `(id, user_id)`, so a row can never link two users' data even if a policy were wrong.
- `anon` has no privileges on private tables.
- `supabase/tests/database/rls.test.sql` (pgTAP, 24 assertions) runs in CI against a throwaway local database: two users plus anonymous, covering reads, forged inserts, cross-user updates and deletes, and metadata vandalism.
- Session-dependent data is never read inside `"use cache"` scopes.

## Guest mode

Signed-out visitors can keep a reading list in `localStorage` holding only identifiers and minimal bibliographic fields (no abstracts, notes or personal data), capped at 200 items. After sign-in the user can import it explicitly; import is idempotent and never overwrites existing saves.

## AI privacy (applies from Milestone 2)

Private uploaded documents, private notes and user research queries are **never sent to third-party inference providers**. Only public scholarly metadata may be sent to free hosted models, and only within budgets. Embeddings for private documents must run inside our own infrastructure or locally. This supersedes any earlier "opt-in" wording.
