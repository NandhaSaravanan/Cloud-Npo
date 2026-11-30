# noedu student portal (app.noedu.org)

Next.js 16 (App Router) + Supabase + Tailwind v4 + Resend + Anthropic. Students sign up, link
GitHub, apply for a GPU compute grant, and track tranches, usage and milestones. Reviewers
review assigned applications; admins manage everything. The marketing site at the repo root is
a separate static site; this app is deployed from `portal/`.

```
npm install
cp .env.example .env.local   # fill in real values
npm run dev
npm run build && npx tsc --noEmit
```

## Layout

| Path | What |
|---|---|
| `proxy.ts`, `lib/supabase/proxy.ts` | Session refresh; unauthenticated users are redirected from protected routes to `/` (Next 16 renamed `middleware` to `proxy`) |
| `app/page.tsx` | Log in / sign up |
| `app/onboard` | GitHub link (`linkIdentity`) and public repo picker |
| `app/apply` | Application form; PDF goes straight from the browser to Storage |
| `app/dashboard` | Student: status, credit, tranches, usage chart, milestones, outputs, profile |
| `app/review`, `app/review/[id]` | Reviewer queue and detail (proposal link, automated evaluation, decision, milestone review) |
| `app/admin/*` | Applications (assign reviewer, re-run evaluation), users/roles, tranches, usage + outputs, sponsors, cohorts, audit log |
| `app/impact` | Public aggregate stats via `impact_stats()` |
| `app/auth/callback` | Code exchange; captures and encrypts the GitHub `provider_token` |
| `app/proposal/[id]` | Mints a 60 s signed URL with the caller's session and redirects |
| `app/api/jobs/evaluate` | Re-run trigger for the LLM evaluation (secret, admin, or owner-once) |
| `app/api/cron/usage` | Vercel Cron target, every 15 min |
| `lib/eval.ts`, `lib/github.ts` | Repo snapshot through the GitHub API and the Claude evaluation |
| `lib/providers/*` | Usage adapters (stubs) |
| `supabase/migrations/0001_init.sql` | Schema, RLS, helpers, triggers, storage bucket + policies |
| `supabase/seed.sql` | One open cohort |

## Security model in one paragraph

Every table has RLS. Policies never select from their own table; cross-table checks go through
`SECURITY DEFINER` helpers with `set search_path = ''` (`current_role()`, `is_admin()`,
`is_reviewer()`, `can_view_application()`, ...). Privileged columns are guarded by BEFORE
triggers: students can only change `full_name, school, country` on their profile; inserted
applications are forced to `decision='pending'` with no reviewer, notes or evaluation;
milestones are forced to `approved=false`; outputs to `acknowledgment_verified=false`; reviewers
may only change `reviewer_notes, decision` (applications) and `reviewer_notes, approved`
(milestones), with `decision_date`, `reviewed_by`, `reviewed_at`, `approved_by`, `approved_at`
stamped by triggers. `llm_evaluation` and `eval_error` are not column-granted to
`authenticated`, so students cannot read their own evaluation; reviewers and admins read it via
`get_application_evaluation()`. GitHub tokens are AES-256-GCM encrypted and stored in
`private.github_tokens`, reachable only by the service role through two RPCs. Audit rows are
written by triggers for decision changes, reviewer assignment, tranche approvals/status changes,
milestone approvals and role changes. The service-role code paths (eval job, cron, OAuth
callback) authorise explicitly before using the service key.

## Setup

### 1. Supabase

1. Create a project. Copy the project URL, anon (or publishable) key and service-role key from
   Project Settings > API into `.env.local` / Vercel.
2. Run the migration, then the seed. Either `supabase link && supabase db push` followed by
   running `supabase/seed.sql` in the SQL editor, or paste both files into the SQL editor in
   order.
3. Authentication > Providers > Email: enabled. Decide whether to require email confirmation.
   If you do, the confirmation link goes to `/auth/callback`.
4. Authentication > URL Configuration: Site URL `https://app.noedu.org`; add
   `https://app.noedu.org/auth/callback` and `http://localhost:3000/auth/callback` to the
   redirect allow list.
5. Authentication > Providers > GitHub: enable, paste the GitHub OAuth app's client id and
   secret (step 2 below).
6. Authentication > Sign In / Providers (or Auth settings): turn on **Allow manual linking**.
   `linkIdentity` fails without it.
7. Data API settings: leave exposed schemas as `public` (and `graphql_public`). Do **not**
   expose `private`.
8. The migration creates the private `proposals` bucket (5 MB, `application/pdf` only). Check it
   exists under Storage.
9. Make the first admin. Sign up through the app, then in the SQL editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@noedu.org';
   ```
   The SQL editor runs without a JWT, which the role-guard trigger treats as privileged. After
   that, roles are managed from `/admin/students`.

### 2. GitHub

1. Settings > Developer settings > OAuth Apps > New OAuth App.
2. Homepage URL: `https://app.noedu.org`.
3. Authorization callback URL: `https://<your-project-ref>.supabase.co/auth/v1/callback`
   (Supabase's callback, not the app's; Supabase then redirects to `/auth/callback`).
4. Copy the client id and generate a client secret into the Supabase GitHub provider.
5. The app requests only `read:user`. Supabase may add `user:email` on its side; neither grants
   repository write access or private repo access.

### 3. Vercel

1. Import the repository as a **new** project. Settings > General > Root Directory: `portal`.
   Framework preset: Next.js.
2. Environment variables (Production and Preview), from `.env.example`:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
   `NEXT_PUBLIC_SITE_URL=https://app.noedu.org`, `GITHUB_TOKEN_KEY` (`openssl rand -base64 32`),
   `ANTHROPIC_API_KEY`, optional `EVAL_MODEL`, `RESEND_API_KEY`, `EMAIL_FROM`, `CRON_SECRET`,
   `INTERNAL_JOB_SECRET`.
3. `vercel.json` registers the cron (`/api/cron/usage`, every 15 minutes). Vercel sends
   `Authorization: Bearer $CRON_SECRET` when `CRON_SECRET` is set. Sub-hourly crons need a paid
   Vercel plan; on Hobby, change the schedule to daily or the deploy will fail.
4. The evaluation runs in `after()` on the submitting request, with `maxDuration = 300` on
   `/apply`, `/admin` and the job route. Check that your plan allows 300 s (Fluid compute) or
   lower it.
5. Domains: add `app.noedu.org` to this project. At your DNS provider create
   `CNAME app -> cname.vercel-dns.com` (Vercel shows the exact target). Leave the apex record
   for the marketing site alone.

### 4. Resend

Verify the `noedu.org` sending domain (SPF/DKIM records) and set `EMAIL_FROM` to an address on
it.

### 5. Rotating `GITHUB_TOKEN_KEY`

Changing the key makes stored tokens undecryptable; the app then falls back to unauthenticated
GitHub calls (60 requests/hour). Students can re-link GitHub from `/onboard` to store a fresh
token.

## What is stubbed

- **Provider usage polling.** `lib/providers/{modal,runpod,together}.ts` throw
  `NotImplementedError` with TODOs pointing at each provider's docs. No billing endpoints were
  invented. The cron loop records each provider's error per tranche and keeps going. Lambda,
  AWS and `other` have no adapter. Until adapters exist, `amount_used` only changes if an
  adapter is implemented or the value is edited in the database; the 80 % email and
  `exhausted` transition still run against whatever `amount_used` holds.
- **Provider account provisioning.** Creating the provider workspace/credits for a tranche is
  manual; record its id in `provider_account_ref` on `/admin/tranches`.
- **Proposal page count.** The PDF is checked for type, `%PDF-` header and 5 MB, not for being
  one page.

## Testing notes

The migration was exercised against PGlite (Postgres in WASM) with stand-ins for Supabase's
`auth`, `storage` and API roles: 64 checks covering role escalation, forged decisions,
milestone/output forgery, column hiding of `llm_evaluation`, token RPC access, anon access to
sponsors/audit_log/profiles, storage folder isolation and audit rows. It has not been run against
a real Supabase project; do that before launch.
