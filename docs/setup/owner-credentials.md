# Owner setup: OAuth providers and OpenAlex key

These steps need the project owner's own accounts. They are free. Never paste the resulting
secrets into chats, issues, screenshots or commits; put them only in the gitignored
`.private/oauth.env` file (or directly into the Supabase/Vercel dashboards).

Supabase auth callback (used by both providers):
`https://qhddiqvtpwndkwlppyqk.supabase.co/auth/v1/callback`

## 1. Google OAuth (free)

1. Google Cloud Console → create or pick a project → **APIs & Services → OAuth consent screen**:
   User type External, app name "ScholarStratum", your support email. Scopes: `openid`, `email`,
   `profile` only. While the app is in "Testing", add your own Google account as a test user;
   publish it when you want anyone to sign in.
2. **Credentials → Create credentials → OAuth client ID** → type **Web application**.
   - Authorised JavaScript origin: `https://scholar-stratum.vercel.app`
   - Authorised redirect URI: the Supabase callback above.
3. Save `GOOGLE_CLIENT_ID=` and `GOOGLE_CLIENT_SECRET=` in `.private/oauth.env`.

## 2. GitHub OAuth (free)

1. GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**.
   - Homepage URL: `https://scholar-stratum.vercel.app`
   - Authorization callback URL: the Supabase callback above.
2. Generate a client secret.
3. Save `GITHUB_CLIENT_ID=` and `GITHUB_CLIENT_SECRET=` in `.private/oauth.env`.

## 3. OpenAlex API key (free)

1. Create an account at openalex.org and open **Settings → API**.
2. Save `OPENALEX_API_KEY=` in `.private/oauth.env`.

## What the maintainer agent does next

- Adds `[auth.external.google]` / `[auth.external.github]` to `supabase/config.jsonc` using
  `env(...)` references and pushes auth config (secrets are read from the local file, never committed).
- Sets `NEXT_PUBLIC_AUTH_PROVIDERS=google,github` and `OPENALEX_API_KEY` (sensitive) in Vercel.
- Verifies sign-in end to end on production with the owner's own account.
