# Project state

> A short map of the project for any new chat. The code is the source of truth.
> Keep this under ~150 lines. Edit in place; do not turn it into a changelog.
> Never put secrets, credentials, or server addresses here.

Last updated: 2026-12-02

## What this app is

Nahala (Hebrew: נחלה) is a Hebrew-language management application for an agricultural packing facility. It handles pallets of fruit through two different sorting and packaging steps, including the creation of pallets and dedicated sorting stages. It produces reports and statistics on command. It also exposes an API that can perform every action available through the GUI.

Users and roles: pallet intake uses `access_grants` (global read or write, grower and kind limits, and a write grant per reference table). There is no user screen. The seed user gets one global write grant. No grant rows means no access. The plan is `docs/project/plans/pallet-intake.md`.

## Stack

- Next.js 16.4.3 (App Router), React 19.3.0, TypeScript, Tailwind CSS 4.3.3
- Better Auth 1.7.14 (self-hosted, email and password only) with `@better-auth/drizzle-adapter` 1.7.14. CLI package `auth` 1.7.14 is a devDependency.
- PostgreSQL with Drizzle ORM 0.45.4, postgres.js 3.4.9, drizzle-kit 0.31.11. Auth tables exist. Reference tables, `access_grants`, pallet sets, pallets, and the audit tables exist.
- Fully self-hosted. Deployment target: <TODO, e.g. VPS with Docker Compose>

## Current status

- Scaffold is in place: Hebrew RTL shell, Rubik, brand tokens, logo, and a light / dark / system toggle. The home page is a placeholder.
- Foundation tasks 1–6 are done. The foundation audit report is `docs/project/audits/foundation-audit.md`.
- Foundation tasks 3–6: email and password, public sign-up off, Hebrew `/sign-in`, static security headers, and one local seed user (`bootstrap@nahala.test`). Tasks 1–6 are in commit `a190d22`. A signed-in visit to `/` redirects to `/app`, so `/` is dynamic.
- Foundation audit (2026-10-28, `docs/project/audits/foundation-audit.md`): no critical or high findings. Applied: a running production process rejects a `BETTER_AUTH_URL` that does not start with `https://`, startup fails if `BETTER_AUTH_SECRETS` is set, `next dev` binds to `127.0.0.1`, and Node 22.22.1 is in `.nvmrc` and `engines`.
- Pallet intake task 1 is built: growers, yield types, package types, and pallet types, plus `access_grants`. Migrations `0001_nosy_the_call.sql` and `0002_flat_bloodstorm.sql` are applied locally. Package tare, net weight, and the recommended package count are optional.
- Pallet intake task 2 is built: `pallet_sets`, `pallets`, `audit_events`, and `audit_subjects`. Migration `0003_pallet_sets.sql` is applied locally.
- Pallet intake task 3 is built: set services, `scopeForSets`, audit writes, and the voided tare update.
- Pallet intake task 4 is built: מיון ראשוני list with a bottom pallet glimpse, detail, one-pallet add and remove, void, the voided list, a header-only new set, and a kind change. Name fields are a five-result search. The app header has home and the screens the user can open. `/api/v1` still waits on an API-key decision.
- Pallet intake task 5 is built: `/app/pallet-sets/new` and `/app/pallet-sets/[id]/edit` share a keyboard grid. One submit creates the set with its rows, or updates the header when it changed and sends one add/update/remove call for the rows that changed. The live preview uses the tares loaded with the form and does not clamp. A set the user can edit opens on `/edit`. There is no home tile for edit.
- Pallet intake task 6 is built: היסטוריה on a set opens in a popup from the edit screen. Pallet history is a popup for the selected rows only, split by pallet number. Reference rows keep an inline panel. Nothing reads the audit tables until that popup or panel is opened. The read-only and voided set view stays on `/app/pallet-sets/[id]`.
- Excel import tasks 1–3 are built. מיון ראשוני opens ייבוא מאקסל in a window for a user who can write a set. The summary lists created sets, קבצים שדולגו, failures, conflicts, and new type names. Conflicts and new types cannot be completed yet. Next is brief 17.

## Architecture map

What exists now:

- `app/layout.tsx`, `app/page.tsx`, `app/globals.css` : root shell. A session on `/` redirects to `/app`. A signed-out visit redirects to `/sign-in`.
- `app/brand.css` : Tailwind v4 theme tokens (light and dark)
- `app/icon.svg` : favicon
- `public/brand/` : `logo-mark.svg` and `logo-mark-dark.svg`
- `components/brand/logo.tsx` : logo, switched with CSS for dark mode
- `components/theme-toggle.tsx` : light / dark / system toggle
- `lib/utils.ts` : `cn()` helper
- `lib/env.ts` : server-only Zod check of `DATABASE_URL`, `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL`. A running production process rejects a URL that does not start with `https://` (`next build` is exempt). A set `BETTER_AUTH_SECRETS` fails startup. No database connection.
- `.nvmrc` : Node 22.22.1, the same pin as `package.json` `engines`
- `db/index.ts` : the single postgres.js client (`max: 10`) and Drizzle instance. Server-only. Uses `DATABASE_URL`.
- `db/schema/auth.ts` : Better Auth tables (`user`, `session`, `account`, `verification`) and v1 `relations()`, generated by the CLI
- `db/schema/index.ts` : re-exports auth, reference data, and access grants
- `db/schema/reference-data.ts`, `db/schema/access-grants.ts` : growers, yield types, package types, pallet types, and grants. Domain ids are UUIDs. Timestamps are `timestamptz`. Package types store optional tare, optional net weight, and an optional recommended package count.
- `db/schema/pallet-sets.ts`, `db/schema/audit.ts` : pallet sets, pallets, and append-only audit tables. `received_on` is a Postgres `date`. Active reference numbers and active grower pallet numbers are partial unique indexes. Pallets reference `(id, grower_id, voided)` with `ON UPDATE CASCADE`.
- `db/migrations/0001_nosy_the_call.sql` : applied locally. Auth migration `0000_auth.sql` is unchanged. `0002_flat_bloodstorm.sql` is applied locally: package tare is nullable, and net weight and recommended package count are optional columns. `0003_pallet_sets.sql` is applied locally and only creates the pallet and audit tables.
- `lib/access.ts` : cached `getActor`, reference read/write checks, `scopeForSets`, and `canWriteSet`. No grant rows means no access.
- `lib/services/reference-data.ts` : the only writer for the four reference tables. A tare change updates voided pallets in the same transaction and writes one `tare_changed` audit event.
- `lib/services/pallet-sets.ts` : list, detail, reference lookup, create, header update, pallet changes, void, and the set-form grower list. `lib/services/audit.ts` reads one subject’s history after the visibility check. `lib/pallet-sets/kinds.ts` and `lib/pallet-sets/net-weight.ts` have no database import.
- `lib/kilograms.ts` : kilogram text to integer grams, no `server-only` import
- `lib/pallet-sets/excel-import.ts` : Agroline batch parser. `agroline-lookups.ts` is the Hebrew id table. ExcelJS is imported only from the server parser. The zip is capped before ExcelJS reads it. `lib/services/pallet-set-import.ts` classifies the batch. The list posts through `features/pallet-sets/import-action.ts`.
- `components/ui/launcher-tile.tsx` : the shared launcher tile
- `app/app/page.tsx` : launcher. Tiles are טבלאות and, when the actor can read sets, מיון ראשוני.
- `app/app/pallet-sets/` : active list with `selected` glimpse, voided list, new set with the grid, and `[id]/edit` as the screen for a set the user can change. `[id]` remains the read-only and voided view. Feature UI is in `features/pallet-sets/`. History for an editable set is a popup. The read-only view and reference rows still use `features/audit/history-panel.tsx`. Actions call the pallet-set services. `components/app-nav.tsx` is the header menu.
- `app/app/tables/page.tsx` and the four table screens under `app/app/`. Each table is a condensed list; details and editing open for the selected row.
- `db/migrations/0000_auth.sql` : the applied auth migration. Ids are `text`. Timestamps are `timestamp` without time zone.
- `lib/auth.ts` : server-only Better Auth instance. Public sign-up disabled unless this process sets `BOOTSTRAP_SIGN_UP=1` outside production. `nextCookies()` is the only plugin.
- `lib/auth-client.ts` : browser Better Auth client. Same-origin `/api/auth`. No server imports.
- `lib/session.ts` : server-only `getSession`, wrapped in React `cache()`
- `app/sign-in/` : Hebrew sign-in. An existing session redirects to `/app`. Sign-out is on `/app`. No session redirects to `/sign-in`.
- `app/api/auth/[...all]/route.ts` : `GET`, `POST`, `PUT`, `PATCH`, `DELETE` from `toNextJsHandler`
- `next.config.ts` : static security headers for all routes. HSTS and `upgrade-insecure-requests` only when `NODE_ENV` is production. No nonce, no `proxy.ts`.
- `drizzle.config.ts` : Kit config. Uses `MIGRATE_DATABASE_URL`. Does not import `db/index.ts`.
- `db/seed.ts`, `db/register-seed.mjs` : local bootstrap user. `npm run db:seed`. The loader transpiles TypeScript because this Node build cannot strip types.
- `instrumentation.ts`, `instrumentation-node.ts` : call that check when the Node server starts
- `docker-compose.yml`, `docker/postgres/init-roles.sh` : dev Postgres only
- `docs/project/` : this file, plans, and task briefs

## Key decisions

- 2026-10-26 Fully self-hosted, no third-party backend services, because the owner wants to control all data and infrastructure.
- 2026-10-26 Better Auth over Auth.js/Clerk/Supabase Auth, because it runs inside the app, stores data in our own database, and Auth.js is in maintenance mode.
- 2026-10-26 PostgreSQL + Drizzle over Prisma, because the schema is plain TypeScript and it pairs well with Better Auth's Drizzle adapter.
- 2026-10-26 PostgreSQL is never exposed to the internet. Only the app server has public ports.
- 2026-10-26 Library docs are pulled from Context7 instead of relying on model memory.
- 2026-10-26 Scaffold uses Tailwind v4 (CSS-first tokens in `app/brand.css`) and `next-themes` with `attribute="class"`, because dark mode is a `.dark` class on `<html>`.
- 2026-10-26 `next.config.ts` sets `agentRules: false`, so `next dev` does not generate `AGENTS.md`.
- 2026-10-27 Dev Postgres is `postgres:18`, volume mounted at `/var/lib/postgresql` (`PGDATA` is `/var/lib/postgresql/18/docker`). Dev compose publishes `127.0.0.1:5432:5432` only. Production compose publishes no database port and pins an exact image version.
- 2026-12-02 Public sign-up is off again. A signed-out visit to `/` opens `/sign-in`. Creating users waits for an admin control panel (`docs/project/todo.md` item 7). Sign-in ignores client IP headers until the reverse proxy is named, so the rate limit is one shared bucket.
- 2026-10-27 Static CSP, with `'unsafe-inline'` only on scripts and styles, so `next-themes` keeps working. A nonce CSP is reconsidered in the foundation audit and is not adopted without a new approval.
- 2026-10-27 Role passwords are hex, so the database URLs need no encoding. The app role also gets `USAGE` and `SELECT` on sequences the migrator creates, so a later insert into an identity column can work. It still cannot `CREATE`.
- 2026-10-27 Env validation runs from instrumentation `register()` on Node only and exits the process on failure, so Next does not render the error as a page. `next build` does not call `register()`.
- 2026-10-27 The app client calls `drizzle({ client, schema })` from `drizzle-orm/postgres-js`. That form is accepted by the 0.45.4 types and is not marked deprecated. There is no `db:push` script. `drizzle-kit migrate` opens its own connection.
- 2026-10-27 Auth tables stay as the CLI emitted them: relations v1, `text` ids, `timestamp` without time zone. `account.updated_at` and `session.updated_at` are `NOT NULL` with no SQL default; Better Auth sets those values on write.
- 2026-10-27 `auth generate` cannot load `import "server-only"`. Remove it from `lib/auth.ts`, `db/index.ts`, and `lib/env.ts` only for that command, then restore it. `NODE_OPTIONS=--conditions=react-server` does not help; the CLI uses jiti.
- 2026-10-27 Production HSTS is `max-age=63072000; includeSubDomains` with no `preload`. Cookie flags stay at Better Auth's defaults: `useSecureCookies` is unset, so `Secure` follows an `https` base URL and local `http` stays unset.
- 2026-10-27 `signUpEmail` honors `disableSignUp`, so the seed sets `BOOTSTRAP_SIGN_UP=1` only in its own process, after it refuses production and a non-local database. Production keeps sign-up disabled even if that flag is set. The host check follows the hosts postgres.js dials, including a comma-separated host and a `#` fragment.
- 2026-10-28 A running production process rejects a `BETTER_AUTH_URL` that does not start with `https://`, because Better Auth sets the `Secure` cookie from that prefix. `next build` is exempt: it sets `NODE_ENV=production` but does not serve traffic, and the local URL is `http`. Dev and test still allow `http`.
- 2026-10-28 `BETTER_AUTH_SECRETS` fails startup. Better Auth would prefer it over the checked `BETTER_AUTH_SECRET`. The error names the variable and does not print the value.
- 2026-10-28 `next dev` binds to `127.0.0.1`. Node 22.22.1 is recorded in `.nvmrc` and `package.json` `engines`.
- 2026-10-31 Pallet intake is approved. A set may have no pallets. Reference and pallet numbers are positive integers. Grants enforce grower and kind limits. API keys are not approved.
- 2026-10-31 Reference names are unique only among active rows. Tare is integer grams, at most 100 kg. A reference grant writes one table. The seed adds one global write grant and does nothing if it is already there.
- 2026-10-31 Package tare, package net weight, and the recommended package count are optional. A missing package tare counts as 0 when a pallet is saved. Package net weight is stored and shown, and is not part of pallet net weight. Pallet-type tare stays required.
- 2026-10-31 A package-tare change does not take a date. Recalculating pallet net weight from a chosen date is deferred (`docs/project/todo.md` item 12). Pallet intake still updates voided pallets immediately and leaves active pallets until the next save.
- 2026-11-02 Pallet net weight is a check constraint: active rows must equal the formula, and voided rows store `greatest(0, formula)`. The composite foreign key cascades `voided` and `grower_id`. Un-void stays unbuilt.
- 2026-11-02 Set visibility is `scopeForSets` in the query. A hidden set and a missing id both return `NOT_FOUND`. A tare edit rewrites voided pallets in one statement and leaves active pallets until the next save.
- 2026-11-02 Pallet-set screens send the loaded revision through Server Actions. Detail is `getPalletSet`. Kind labels are כניסה למיון ראשוני, כניסה למיון סופי, and העברה למיון סופי. A kind, grower, or date change saves on commit. Creating a missing name returns only to an `/app/pallet-sets` path. Dark-mode `danger` is `#D46E66`.
- 2026-11-03 A signed-in request for `/` redirects to `/app`. The public home reads the session, so that route is dynamic.
- 2026-11-03 The entry grid previews with the tares loaded on the form and saves through `createPalletSet` or one `changePallets` call. The client does not send net weight or tare. A header change and a pallet change are two service calls; the header runs first, and a failed pallet save returns the new revision.
- 2026-11-07 History is a separate limited read. A removed pallet stays on the set history. Opening that pallet id after the live row is gone returns `NOT_FOUND`, the same as a hidden set.
- 2026-12-01 API keys and `/api/v1` stay deferred while screen work continues. The services already take an actor, so later routes can call them. The machine user that would own a key is still undecided (`docs/project/todo.md` item 9).
- 2026-12-02 Agroline import matches the bundled Hebrew names. The generate number only picks the newest file. `exceljs` is pinned at 4.4.0. A workbook that inflates past 8 MB is rejected before ExcelJS reads it.
- 2026-12-02 Import creates a missing grower or yield type only when that set is saved. A missing package or pallet type is not created until its tare is entered. An actor who cannot write that table gets a failed file, not a prompt.
- 2026-12-02 Every Server Action accepts an 8 MB body (`experimental.serverActions.bodySizeLimit`). The import action still caps the batch at 100 files, 8 MB, and 1 MB each, and ignores React’s `$ACTION_*` fields.

## Conventions not obvious from the code

- Database code is server-only. Never import `db` into client components.
- Schemas for user-submitted data omit or allowlist server-controlled fields (id, timestamps, userId, role).
- Security audit procedure lives in `.cursor/rules/security-audit.mdc` (invoke with `@security-audit`).
- The UI is Hebrew and RTL (`lang="he" dir="rtl"`), with light and dark themes. All UI follows `.cursor/rules/brand-design.mdc`, the tokens in `app/brand.css`, and the logo files in `public/brand/`. User-facing text is Hebrew; code, identifiers and API field names are English.
- Tabular editing (the pallet grid, and later grids) follows `docs/project/tabular-ui.md`.
- Every action available in the GUI (creating pallets and sorting stages, reports, etc.) must also be available through the API (`/api/v1`). Business logic lives once, in plain functions in `lib/services/` (one file per domain area); the UI and API entry points are thin wrappers. Details are in the "Services and API parity" section of `.cursor/rules/nextjs-react-tailwind-ts.mdc`.

## Known issues and risks

- This machine’s Node v22.22.1 reports `process.features.typescript` false, so `node --experimental-strip-types` throws `ERR_NO_TYPESCRIPT`. The seed uses `db/register-seed.mjs` and the installed TypeScript compiler instead. The version is pinned; the loader stays.

## Deferred

Postponed product decisions are listed in `docs/project/todo.md` (short, for agents) and `docs/project/architect-todo.md` (longer notes for the owner).

From the 2026-10-28 foundation audit. Not changed by the fixes applied that day:

- Trusted proxies and `X-Forwarded-For`, together with the reverse proxy. The rate limiter stays on and still trusts one client-supplied header until `advanced.ipAddress.trustedProxies` names that proxy.
- Pin the Postgres image tag in the production compose file, and publish no database port. The dev compose file stays `postgres:18`.
- `drizzle-kit` 0.31.11 depends on nested esbuild 0.18.20 (GHSA-67mh-4wv8-2f99). Dev-only. Do not run `npm audit fix` blindly.
- Auth timestamps are `timestamp` without time zone. A later migration can move expiry to `timestamptz`. Do not edit `0000_auth.sql`.
- The nonce CSP decision. The static policy stays until a new approval; a nonce would make `/` dynamic.
- HTTPS and HSTS on the production host were not reviewed. The running server now refuses an `http` `BETTER_AUTH_URL`. Response HSTS is already production-only.
- Backups and restore tests are not set up.
- How the first production user is created. The seed refuses production.

## Next up

1. Excel import brief 17: the tare form for new package and pallet types. API keys stay in `docs/project/todo.md` item 9.
2. Deployment plan for the deferred items above.

## Commands

- `npm run dev:up` — start local Postgres, migrate, then the dev server on 127.0.0.1:3000
- `npm run dev` — dev server only, on 127.0.0.1:3000
- `npm run build` — production build
- `npm run start` — serve the production build
- `npm run lint` — ESLint
- `npm run typecheck` — `tsc --noEmit`
- `npm test` — Vitest 5.0.5. Refuses a database host that is not localhost or 127.0.0.1.
- `npm run db:generate` — `drizzle-kit generate`
- `npm run db:migrate` — `drizzle-kit migrate`
- `npm run db:seed` — local bootstrap user. Refuses production and a non-local database.
