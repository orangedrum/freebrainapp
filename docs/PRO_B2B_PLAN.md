# FreeBrain Pro — B2B Plan (UX-First, Merged)

> **Purpose:** The single source of truth for building FreeBrain Pro. Merges: (a) B2B/Pro integration, (b) admin dashboard, (c) BrainAvatar + animations, (d) org creation priority, (e) games-as-library-content.
>
> **Priority principles:** 1) Org creation = HIGH (first Pro screen). 2) BrainAvatar + animations = HIGH (Duolingo feel, everywhere). 3) Billing = wiring only (flags OFF). 4) Admin (minimal) from day 1. 5) Games = a category of the movement library (Phase 6).
>
> **Branch:** `pro-b2b` (off `dev`). All Pro work lands here. **Timeline:** MVP ~day 12, refinement through day 30.
> **Cross-reference:** `AGENTS.md` §13, `docs/ROLES.md`, `docs/PRO_FEATURES.md`.

---

## How to use this plan

- **You drive, I execute.** Copy an **AI prompt** below and paste it to me. Run a **manual step** yourself when the plan says to.
- **Every step has Test Criteria.** Do not advance to the next step until ALL its checkboxes pass. If a checkbox fails, tell me which one — that's the bug we fix.
- Steps are numbered (`1.1`, `1.2`…) and run in order within each phase. Phases may overlap as noted.

## Roadmap Overview

| Phase | Days | Focus |
|---|---|---|
| **1 — Foundation** | 1–3 | Migrations 55–62, flags/ProGuard/arch-check, minimal admin, Motion + BrainAvatar scaffold |
| **2 — Org Creation + Pro Core** | 3–7 | Org UI, faculty invite, managed FreeBrainer add, Pro dashboard, proxy check-in, finalize BrainAvatar |
| **3 — Engagement Everywhere** | 5–8 | Motion + confetti across consumer check-in + dashboard *(overlaps Phase 2)* |
| **4 — Billing Wiring** | 8–10 | Stripe + PromoteKit + credits Edge Functions (flags OFF) |
| **5 — Test + MVP** | 10–12 | Full flow, compliance, RLS, ship |
| **6 — Refinement** | 12–30 | Full admin, UX polish, games category, onboarding, user testing |

---

> **Status snapshot (2026-12-16, plan-vs-codebase audit):**
> **Phase 1 — done except manual 1.6.** Migrations 55–62 all present; `featureFlags.ts` (28 ln), `ProGuard.tsx` (54 ln), arch-check green; `AdminDashboard.tsx` (73 ln <150) + `admin-stats` Edge Function; `motion` + `react-confetti` installed; `BrainAvatar.tsx` scaffolded (132 ln). Unconfirmed: **1.6** (owner sees `/admin`, test FreeBrainer blocked); 1.8's checkbox is stale — everything is pushed.
> **Phase 2 — active: 2.1 ✅ 2.2 ✅ · 2.3 ✅ 2.4 ✅ 2.5 ✅ (real-DB validated 2026-12-18: faculty added residents, recorded proxy check-ins, double-click = one row, points once per day — checkboxes below ticked) · 2.6 built 2026-12-17 (visual checks run inside 2.7) · 2.7 walkthrough in progress — director provisioning decided: platform admin via the /admin "Add facility with director" UI (Edge Function `provision-facility`; `/auth` is sign-in-only by design, consumer onboarding has no facility role).** 2.2 verified end-to-end 2026-12-16 (see its note). **2.3** — `ManagedFreeBrainerForm` + `useOrgResidents` (`src/features/pro/residents/`) insert org-scoped `managed_freebrainers` rows via migration 62's `org_id` — extends the existing table, no new table, no `auth.users` entry. **2026-12-18 owner report: residents weren't appearing as Linked FreeBrainer/Sub-Account — cause: only ONE of the two rows was created.** Fix: `addResident` now also writes the `caregiver_links` row (status `managed`, org-tagged) through the new shared writer `src/lib/caregiverLink.ts` (same writer the consumer sub-account flows use — no duplicated insert); `delete_org` purges org-owned links so no ghost rows survive. 4 new tests (66/66 total). **2.4** — `ProDashboard` composes `ResidentsSection` (per-resident status badge from today's `managed_checkins`) + `PointsSummaryCard` (SUM `points_earned`); data hooks `useOrgResidents`/`useOrgCheckins` own the queries; every file ≤300 ln. **2.5** — `ProxyCheckIn` (`src/features/pro/checkin/`) upserts `managed_checkins` on UNIQUE(`managed_freebrainer_id`,`checkin_date`) with `checked_by` = faculty, +10 pts; fixed a latent mock-client bug where composite `onConflict` keys clobbered row 0. Dev-bypass preview: `seedDevProTables` (`src/lib/devBypassProSeed.ts`) gives Preview Role a full Pro screen (org + 2 residents + check-ins) and `seedMockTables` no longer wipes Pro-created residents on startup. **2.6** — built 2026-12-17: 14 placeholder layers inlined from `design/brain-avatar/` (`brainAvatarLayers.tsx`, delivery contract in `docs/PRO_FEATURES.md` §12 — designer art swaps in file-by-file, API unchanged), awake/sleeping face swap + composable accessories, `OrgCelebration` confetti (once, fired from the success event), Motion springs on OrgCreation + ProDashboard; 4 component tests, vitest 40/40. **2.7** — director → org → invite → faculty accept ✅ (2026-12-16); real-director onboarding decided 2026-12-17: provisioned by the platform administrator from the **/admin UI** — "Add facility with director" button on the Organizations panel (modal: facility name + director email) → `provision-facility` Edge Function (service role: auth user auto-confirmed, org, membership, `b2b_director` role, rollback on partial failure) → sign-in email via `signInWithOtp` + access URL shown in modal and on every org row. `/auth` is sign-in-only and consumer onboarding has no facility role, so admin UI provisioning is the standing path; ProGuard's signed-out bounce moved from `/onboarding` to `/auth`. Final walkthrough (confetti, avatar states, resident + double check-in, faculty proxy points, SQL verify) in progress. **2.8 built 2026-12-22:** proxy points now credit the recorder's `profiles.total_score` (first record of a resident-day only — re-records never double-credit) + `StaffLeaderboardCard` ranking staff by points on the Pro dashboard; no SQL (uses existing `checked_by`/`points_earned`), vitest 91/91.
> **Beyond-plan additions (2026-12-18, owner-requested admin tooling):** `manage-users` Edge Function (admin + director authorized; safety rails: no self-delete, never platform admins) powers — platform-admin **Users** panel (search ALL accounts, resend sign-in email, change email **with auto sign-in email to the new address**, delete behind confirm dialog) and **Organizations** CRUD (create ✅ / rename + director-email edit paired in ONE dialog / delete behind confirm; `/pro/account` path shown in panel header, per-row links removed). Also: `OrgMembers` director seat list with removal, `FacultyInvite` director-only capability gate (RLS `is_org_director` correctly rejected a faculty invite — form was rendering without its documented gate), `admin-stats` v2 (all users paginated, not 50). **62/62 tests.**
> **Beyond-plan additions (2026-12-18, org-as-team):** every organization IS its own team by default. **Migration 67** adds `organizations.team_id`, one idempotent `ensure_org_team()` RPC (creates the team — org name + 6-digit join code — links it, and adds the caller as a member; join rule later superseded — see the 2026-12-19 org-membership note), and a trigger that dissolves the team when its org is deleted (covers `delete_org` + creation rollback). Client wrapper `src/lib/orgTeam.ts`; `useCurrentOrg` syncs the signed-in member once per session (covers provisioned directors, self-serve `OrgCreation` directors, and accepted faculty with no extra UI); `addResident` puts each new resident on the org team (resident may also be a `team_members` row — migration 38's validation trigger accepts `managed_freebrainers` ids); dev-bypass mirror in `mockRpc.ts` (One Code Path). Resident proxy points are NOT yet scored into rally/leaderboards — that wiring is Phase 3+ (owner decision 2026-12-18). **Closed 2026-12-22 by step 2.8:** proxy points credit the recorder's score and rank the new staff leaderboard; resident-side scoring stays N/A — hosted residents have no account. Org teams behave exactly like consumer teams (listed in team search, join-by-code works).
> **Beyond-plan additions (2026-12-19, org membership propagation — owner role-model fixes):** walkthrough failures "director's residents invisible to faculty" + "org team never shows its people" traced to three gaps, fixed in **migration 69** + client: (1) **org membership REPLACES a personal team** (owner decision) — `ensure_org_team` now moves a member off any other team instead of skipping them, and `accept_org_invite` joins the org team at accept time (non-fatal, lazy sync retries); (2) `is_linked_brainlover` gained an **org branch** — any active org member may read/write `daily_checkins` of any resident of their org (faculty = brainlover-equivalent on Pro surfaces; full role merge deferred, owner decision); (3) sub-account creation from a Pro surface now **tags `org_id`** (`useSubAccountCreate(caregiverId, orgId?)` + org-aware `ProSubAccountManager` list), and migration 69's idempotent data repair re-tags pre-existing orgless residents + link rows and lands every org member/resident on the org team. Consumer paths unchanged (orgId omitted → old behavior). Leaderboard scoring of proxy points and the director public/private sharing toggle were scheduled from the CTO review 2026-12-19 as steps **2.8** and **5.4** — both built 2026-12-22.
> **Phase 3 started 2026-12-26 — step 3.5 (bundle split) done:** every page is now `React.lazy` (one `Suspense` reusing `BrainFactLoader`), heaviest vendors grouped in `vite.config.ts`, app shell 702 kB → **183 kB gzip**, Pro/admin pages isolated as on-demand chunks (free users no longer download them — AGENTS §13 bundle hygiene), chunk-size warning gone; gates green (tsc 0, vitest 95/95, arch clean, eslint 0, build clean). Owner mandate for Phase 3: **stick to plan scope (3.1–3.4 next), no UX perfectionism.** Shipped as `51442e1` (with migration 70 self-repair); owner validated locally + on deploy 2026-12-26.
> **Owner-validated consistency work (2026-12-28, unplanned Phase-2/5-grade fix session):** check-in status now displays identically across `/pro/account` (landing, reads `managed_checkins`) and `/pro` (roster, union read), and the `/pro` "Check-in Your FreeBrainer" CTA always yields the full flow. Root causes fixed: (1) the full flow wrote only `daily_checkins` while the landing badge reads only `managed_checkins` — new shared helper `src/lib/checkinMirror.ts` (`ensureManagedCheckin`) mirrors after every **proxy** flow write, existence-check → insert (no upsert — no UNIQUE on `user_id,checkin_date`), one-time staff credit matching `recordCheckIn`, never double-credits across paths; (2) `BrainLoverCheckInModal` now passes `allowBonusSession` — a deliberate CTA click can no longer be auto-closed by the already-checked-in state (the auto-close exists for stale AUTO-opens only); (3) roster's `profiles` select requested a nonexistent `condition` column → PostgREST 400 killed the whole query silently (conditions live in `medical_profiles`); (4) fail-loud `[FB-DEBUG] landing verdict` / `roster verdict` / `ensureManagedCheckin` verdict logs (AGENTS §12.3) so any future disagreement is diagnosable from one console paste; (5) `fetchResidentCheckinDays()` union read (managed ∪ daily, daily wins ties) keeps roster/weekly/drawer agreeing by construction; preview seed self-heals via `reconcileCheckInTables()`. Gates: tsc 0, vitest 116/116, arch clean, build clean, lint at baselines. Owner verified both directions on the Vercel preview 2026-12-28. **Note:** `app.freethebrains.com` deploys from `main` (10+ commits behind `pro-b2b`, no `/pro/account`) — all Pro testing must happen on the preview URL until `pro-b2b` merges.
> **Owner-validated hardening + code review (2026-12-30):** full diff/hygiene review of the consistency work, all findings fixed and owner-validated (YouTube videos confirmed loading on the rotated key). (1) Atomic write-once helper `writeManagedCheckinOnce` (src/lib/checkinMirror.ts) shared by landing + flow — credit fires only when the caller's INSERT lands the row (23505 race loser never credits), re-records refresh status fields, every skip logs a verdict; mirror also wired into the dev-bypass submit path (one code path). (2) `PlaylistManager` hooks-order crash bug fixed (early return moved below `useEffect`). (3) CI unblocked: style rules demoted to warnings in eslint.config.js (owner decision — redesign pending; rules-of-hooks stays error), max-lines moved into config (the old `--max-lines` CLI flag doesn't exist in ESLint 9), CI triggers now include `pro-b2b`; lint exits 0. (4) `console.log`→`console.warn` sweep (0 left), dead exports removed (pushNotify ×3, getDevPatientName, stepToState), locales reconciled to identical key sets (en gained onboarding.uploadFailed; es pruned 28 stale keys), repo-root junk deleted. (5) YouTube API key rotated: old key was hardcoded in src/lib/youtube/api.ts; new key placed in code **with Google Cloud restrictions** (HTTP referrers = app.freethebrains.com/*, *.vercel.app/*, localhost:8080/*; API restricted to YouTube Data API v3) — verified live 2026-12-30 (allowed referers 200, none 403). No Vercel env var (VITE_* ships in the public bundle by design). Gates: tsc 0, vitest 117/117, arch clean, build clean, lint exit 0. **Phase 2 code is complete**; remaining open items are owner walkthrough eyeballs (2.6 jank call, 2.7 zero-console-errors + SQL sweep, 2.8 real points-line check) — next up Phase 3.1–3.4 per plan order.
> **Phase 3.1–3.3 built + owner-validated (2026-12-30/2027-01-01):** consumer check-in flow rebuilt per owner storyboard — manual-only full-screen entry (auto-pop-up removed; dashboard CTA card; big ✕ top-left, hidden during video), Move/Rest/Support labels, directional step slides, video-end auto-advance into confetti celebration ("Great Job Keeping Your Brain Healthy!" + "Now let's log your symptoms", Move path only), one-symptom-per-screen pager with BrainAvatar mood mouth (0 sad → 10 happy; default General Wellness only; "settings" deep-links to Profile → Wellness Parameters; toggles now instant-save and the flow re-reads params on every open), split Review & Compare screen (Summary left, last-3+today chart right, sticky CTA "Looking Good"), rattling tap-to-burst gift (no spin screen) → "Add these to my Points" count-up → confetti (canvas-confetti; react-confetti removed). BrainAvatar on consumer dashboard (3.2, awake/sleeping by checked-in-today) and dashboard card `layout` animations (3.3, reduce-motion aware). Owner iterated the flow live through several rounds and validated locally + on preview. Remaining pre-existing console ref warnings are in untouched Radix/shadcn paths (sidebar Select, BrainFactLoader), not Phase 3. **Phase 3.4 (owner review) effectively done through the iteration sessions; formal close on owner say-so. Next: Phase 4 (blocked on owner's Stripe 4.1 + PromoteKit 4.3 manual steps) or Phase 5.1 prep / 6.2 games.**
> **Phases 3(beyond 3.5)–6 — not yet reached.** `src/hooks/useCelebration.ts` (referenced by 3.1) does not exist; no Stripe/PromoteKit Edge Functions (5 functions exist, none billing); no `src/features/pro/stripe/`; **there is no mock "table map" to break** — `mockTables.ts` is a generic `readTable`/`writeTable` over `dev_table_<name>` and a missing table returns `[]`, never a 400; Pro preview data is seeded by `seedDevProTables()`, and the one real 400 source (Preview Role running without Bypass Auth, i.e. against the live client with `dev-user-id`) was fixed 2026-12-26 — see "Dev-Role Preview Hardening" below; `proIsolation.test.ts` covers flags + role gate only (no two-org RLS test yet); no `games` category in locales; Pro onboarding = `B2bWelcome` placeholder — the real wizard is **6.3**, which is also where the faculty-onboarding quality complaint lands.

## Phase 1 — Foundation (Days 1–3)

**Goal:** Schema + scaffolding + minimal admin. Everything else builds on this.

> **Status (2026-12-04):** AI steps **1.1 ✅ 1.4 ✅ 1.5 ✅ 1.7 ✅**; **yours 1.2 ✅ (8 migrations) and 1.3 ✅ (3 Vercel flags)**. Step 1.6 collapsed to "open `/admin`" — the secret, role-row insert, and curl test were all redundant (see the audit note under 1.5). Remaining: **1.6 (verify `/admin`) → 1.8 (commit)**.
> **Quality audit (2026-12-04):** removed `AdminRolesSection` (duplicated `docs/ROLES.md`) + its 22 keys × 5 locales; bundle −3.63 kB gzipped. Verified the `admin-stats` Edge Function is the *minimal* backend — the alternative (admin RLS policies on 5 tables) is more code and still cannot read `auth.users` emails.
> **Two admin views (2026-12-04, deliberate):** one login, two jobs. **`/admin` → "Platform Admin"** = production management (stats, users, orgs, global playlists/videos). **`/role-testing` → "Role Testing"** = QA (test-account org chart, check-in reset, fake Calendly sessions, cache wipe) — including the **"Dev: Preview Role"** menu, which overrides a localStorage string so an admin can *see* each role's view; it never grants real authority and never writes to the DB. `PlaylistManager` moved from the old `AdminControls` page to Admin — it sets content for *all* FreeBrainers, so it was misfiled under testing. Mirrors productshift's dashboard/blog-admin/styleguide/career tab split. Do not merge these.
> **Accepted authority fork (2026-12-11):** the `/admin` **page** gates on the hardcoded `isAdmin` email, while the `admin-stats` **Edge Function** gates on the `user_roles` `admin` row. They can diverge (page renders + "Partial data", or function allows + page refuses). Kept deliberately — see `docs/ROLES.md` §6. Do not collapse one into the other without re-opening this note.
> **Role vocabulary (2026-12-11, migrations 63a/63b):** B2B identifiers renamed `brainlover_pro_director|brainlover_pro_faculty|freebrain_trainer` → **`b2b_director|b2b_faculty|b2b_trainer`**, and the legacy `caregiver` role retired to `brainlover`. The consumer role `pro` is retained and relabelled **"Professional Caregiver"** (it is *not* B2B and *not* premium). Full table: `docs/ROLES.md`.
> Side note: arch-check now uses a ratchet baseline (`scripts/arch-baseline.json`, 20 legacy cross-feature debts recorded — only NEW violations fail CI) and one pre-existing failing test (`twoTierArchitecture` streak save-order) was fixed.

### 1.1 [AI] Generate migrations 55–62
**Prompt:** "Generate migrations 55–62 per `docs/PRO_FEATURES.md` §Schema and `docs/ROLES.md` §4. Each: additive-only, RLS enabled, org-scoped policies (never `USING (true)`), `org_id` nullable on existing tables. Provide each as a separate SQL file with single statements where possible."
**Test criteria:**
- [ ] 8 new files exist: `supabase/migrations/55_organizations.sql` … `62_pro_org_scoping.sql`
- [ ] Each file contains `ENABLE ROW LEVEL SECURITY` and org-scoped `CREATE POLICY`
- [ ] Zero occurrences of `USING (true)` in any of the 8 files
- [ ] `62_pro_org_scoping.sql` adds `org_id` to `managed_freebrainers`, `managed_checkins`, `caregiver_links`, `profiles` (4 tables)
- [ ] No `DROP` of existing tables/columns anywhere in the 8 files

### 1.2 [You] Run migrations 55–62 in Supabase SQL editor
**Action:** Paste ONE file at a time (the editor shows only the last result). After each, run its check query.
**Test criteria (run after each migration):**
- [ ] `55` → `select count(*) from organizations;` → returns `0` (no error = table exists)
- [ ] `56` → `select count(*) from org_memberships;` → `0`
- [ ] `57` → `select count(*) from subscriptions;` → `0`
- [ ] `58` → `select count(*) from invoices;` → `0`
- [ ] `59` → `select count(*) from credits_ledger;` → `0`
- [ ] `60` → `select count(*) from affiliate_codes;` → `0`
- [ ] `61` → `select count(*) from affiliate_attributions;` → `0`
- [ ] `62` → `select table_name from information_schema.columns where column_name='org_id' and table_name in ('managed_freebrainers','managed_checkins','caregiver_links','profiles');` → returns **4 rows**
- [ ] `62` → `select count(*) from pg_policies where tablename='managed_checkins' and qual like '%true%';` → `0` (old `USING (true)` policy gone)

### 1.3 [You] Set Vercel env vars (all OFF)
**Action:** Vercel dashboard → Settings → Environment Variables. Add all three, value `false`, for Production + Preview + Development.
**Test criteria:**
- [ ] `VITE_PRO_STRIPE_ENABLED=false` exists
- [ ] `VITE_PRO_AFFILIATE_ENABLED=false` exists
- [ ] `VITE_PRO_CONTENT_CREDITS_ENABLED=false` exists
- [ ] After next deploy: no `/pro` route reachable, no Stripe script loaded (check browser network tab on the consumer dashboard → zero `stripe` requests)

### 1.4 [AI] Scaffolding: feature flags + ProGuard + architecture check
**Prompt:** "Create `src/lib/featureFlags.ts` with `PRO_FEATURES` object (env-driven, OFF by default). Create `src/components/auth/ProGuard.tsx` (role + subscription check, mirrors `RoleGuards.tsx`). Update `scripts/check-architecture.js` to fail on: imports from `src/features/pro/` into free features, Stripe imports outside `src/features/pro/stripe/`, `USING (true)` in new Pro migrations. Run `node scripts/check-architecture.js`."
**Test criteria:**
- [ ] `tsc --noEmit` → zero errors
- [ ] `node scripts/check-architecture.js` → passes (exit 0)
- [ ] Temporary test: add `import "@/features/pro/anything"` to a free-tier file → arch check **fails** → remove it → passes again (proves the guard works)
- [ ] `PRO_FEATURES` all return `false` when env vars are absent (delete vars locally → still false)
- [ ] `ProGuard.tsx` blocks a non-Pro role (renders fallback, not children)

### 1.5 [AI] Minimal admin dashboard
**Prompt:** "Create `src/pages/admin/AdminDashboard.tsx` (slim composition <150 lines) with `AdminStatsSection` (users by role, active orgs, MRR, recent check-ins), `AdminRolesSection` (renders `docs/ROLES.md` capability matrix live), `AdminUsersSection` (list with role/org/subscription). Gate behind `user_roles` admin role. Create Supabase Edge Function `admin-stats` (secret key auth, matches `send-push` pattern) querying `user_roles`, `organizations`, `subscriptions`, `profiles`, `daily_checkins`. Adapt from `product-shift-site/backend/src/admin.ts` `/stats`."
**Test criteria:**
- [ ] `tsc --noEmit` + `npm run build` both clean
- [ ] File `src/pages/admin/AdminDashboard.tsx` is under 150 lines
- [ ] Edge Function `admin-stats` exists in `supabase/functions/` and rejects any request lacking a valid admin JWT (401)
- [ ] No `USING (true)` or service-role key exposed to the client

> **Audit note (2026-12-04):** `AdminRolesSection` was **removed** — it duplicated `docs/ROLES.md` (its own comment required "keep the two in sync") and cost 22 locale keys × 5 languages of docs content. `docs/ROLES.md` is the single source of truth for role capabilities. Also dropped: `ADMIN_SECRET_KEY` (the function authenticates the app's admin JWT — same mechanism RLS already uses).

### 1.6 [You] Verify admin access
**Action:** Nothing to install. Two of the three original sub-steps were redundant and are cancelled:
- ~~create `ADMIN_SECRET_KEY`~~ — not needed; `useAdminStats` sends your logged-in session, and the function checks your `user_roles` admin row.
- ~~insert admin role row~~ — already exists; migration 07 created it for `jeankaluza@gmail.com`.
- ~~curl test~~ — superseded by simply opening the page.

**Test criteria:**
- [ ] Logged in as you → `/admin` renders stats + recent users + orgs, with **no** "Partial data" warning line (a warning means a migration is missing)
- [ ] Logged in as test FreeBrainer (`jeankaluza+freebrainer@gmail.com`) → `/admin` shows "Platform Admin access required."

### 1.7 [AI] Install Motion + react-confetti, scaffold BrainAvatar
**Prompt:** "Install `motion` (hybrid) + `react-confetti`. Scaffold `src/components/shared/BrainAvatar.tsx` with props `state`, `accessories`, `size`, `className` — placeholder SVG body + CSS `@keyframes float`. Full SVG assets arriving from designer."
**Test criteria:**
- [ ] `npm run build` clean; bundle growth ≤ ~30KB gzipped (compare before/after)
- [ ] `<BrainAvatar state="awake" size={64} />` renders a placeholder brain that floats
- [ ] `<BrainAvatar state="sleeping" />` renders a visibly different (closed-eyes) state
- [ ] Colors come from HSL tokens only — grep the file for `#` hex or `text-white` → zero hits

### 1.8 [You] Commit Phase 1
**Action:**
```bash
git add -A
git commit -m "feat(pro): Phase 1 — schema, scaffolding, minimal admin, BrainAvatar scaffold"
git push origin pro-b2b
```
**Test criteria:**
- [ ] Push succeeds; Vercel preview deploy builds green
- [ ] Consumer app on the preview URL behaves identically to before (spot-check dashboard + check-in)

---

## Phase 2 — Org Creation + Pro Core UX (Days 3–7) ← HIGH

**Goal:** First Pro screen (org creation) works end-to-end, plus core Pro surfaces.

### 2.1 [AI] Org creation UI
**Prompt:** "Create org creation UI: `src/features/pro/org/OrgCreation.tsx` (facility name → `organizations` row + `org_memberships` director row → redirect to Pro dashboard). First screen of Pro onboarding. Use HSL tokens + shadcn."
**Test criteria:**
- [x] `tsc --noEmit` + build clean; file < 300 lines (240)
- [x] Submitting a facility name creates exactly ONE `organizations` row + ONE `org_memberships` row (verified 2026-12-11: `org_memberships` = 1 `b2b_director` row)
- [x] No hardcoded colors/strings (grep for `#`, `text-white`, bare English in JSX)
- [x] Arch check passes (imports only within `src/features/pro/` or `shared/`/`lib/`)

> **Shipped 2026-12-11 with a fix:** the role self-heal now runs on mount (an existing org shows "opening your dashboard", not an empty Create form), and `upsertUserRole` lets an admin account *gain* `b2b_director` as a second row instead of refusing the write. `user_roles` is unique on `(user_id, role)`; the `admin` row is never modified.

### 2.2 [AI] Faculty invite flow
**Prompt:** "Create faculty invite flow: `src/features/pro/org/FacultyInvite.tsx` (director enters email → invite → faculty accepts → `org_memberships` role=`b2b_faculty`). Adapt from existing `brainloverInvites.ts` patterns."
**Status (2026-12-11): code complete — migration `64_org_invites.sql` (table + `accept_org_invite()` RPC), `orgInvites.ts`, `FacultyInvite.tsx`, `ProJoin.tsx` (route `/pro/join`), 2 new locale namespaces × 5 languages. Invite/accept SQL criteria verified 2026-12-16 (below); the remaining criteria are verified in the 2.7 walkthrough.
**Status (2026-12-16 evening):** invite acceptance **verified end-to-end** with a real second account — magic link carried `redirect_to=…/pro/join`, session established, `accept_org_invite()` succeeded after **migration 65** (enum/text cast: `user_roles.role` is the enum `user_role` while `org_invites.role` is TEXT — the error was `operator does not exist: user_role = text`, made visible by putting the RPC error on screen in `ProJoin`). SQL confirms: invite `status=accepted` + `accepted_at` set · invitee `user_roles` = `user`,`b2b_faculty` · `org_memberships` = `b2b_faculty` active. Remaining 2.2 checkboxes: two-org isolation test (cheap — do next); billing-UI block (no billing UI exists yet — retest in Phase 4).
**Status (2026-12-16):** member onboarding added — `B2bWelcome.tsx` (org context → how-it-works placeholder) at `/pro/account/welcome`, reached automatically from `ProJoin` and from `ProDashboard` when unseen. `AuthContext` now treats a `b2b_*` role as onboarding-complete (no consumer profile exists for a Pro seat; without this every Pro member bounced into consumer role selection on their first nav click).
**External dependency — Supabase → Authentication → URL Configuration (verified from dashboard export 2026-12-16):**
- **Site URL was set to the deprecated `https://freebrain-m-21be7110.vibepreview.com`** — the single most dangerous setting: any redirect Supabase rejects falls back to it. Must be `https://app.freethebrains.com`.
- **Allowlist entries match the FULL URL.** The pathless `https://*.vercel.app` covers bare-origin links (sign-in) but NOT `https://host/pro/join` (invites) — a pathed entry `https://*.vercel.app/**` is required, or every invite silently falls back to the Site URL.
- vibepreview.com entries (Site URL + 3 redirect URLs) are deprecated and must be deleted; the deprecated deployment itself must be unpublished (its build bounces visitors to `app.freethebrains.com/onboarding` — this repo never contained a cross-origin navigation, verified by `git log -G` across all history).
- **Code-side guard:** `getOtpRedirectUrl()` is now the single source of truth for every `emailRedirectTo`; it collapses any host outside the allowlist (prod, `*.vercel.app`, `*.freethebrains.com`, localhost) to production and logs `[FB-DEBUG]`. Invite recovery regardless of landing host: `useProInviteRedirect`.
**Test criteria:**
- [x] Invite for an email creates a pending invite row; accepting creates `org_memberships` with role `b2b_faculty` (SQL check — verified 2026-12-16)
- [x] Faculty user sees ONLY their org's data (create a 2nd org in SQL → faculty sees zero rows from it) — **verified 2026-12-17**: migration 66 scoped the legacy policies to `org_id IS NULL`, D-probe returned `rival_visible: 0`
- [ ] Faculty cannot reach billing UI (navigating to it → blocked by `ProGuard`/role check) — **no billing UI exists yet; retest in Phase 4**

### 2.3 [AI] Managed FreeBrainer add
**Prompt:** "Create managed FreeBrainer add: `src/features/pro/residents/ManagedFreeBrainerForm.tsx` (name, avatar, conditions, location → `managed_freebrainers` row with `org_id`). Extend existing `managed_freebrainers` schema — do NOT create a parallel table."
**Test criteria:**
- [x] Submitting creates a `managed_freebrainers` row with correct `org_id` (SQL check) — **no new table created** (verify `select count(*) from information_schema.tables where table_name like '%freebrainer%';` unchanged except existing) — **verified 2026-12-18**: real faculty added residents from the dashboard
- [x] Row has NO `auth.users` entry (managed FB = hosted, not a user) — **verified 2026-12-18**: `ManagedFreeBrainerForm` inserts into `managed_freebrainers` only; final SQL sweep in 2.7
- [x] Faculty of same org can read it; other org cannot (SQL check with two orgs) — **verified 2026-12-17/18**: `rival_visible: 0` (migration 66) + faculty dashboard shows only own-org residents

### 2.4 [AI] Pro dashboard
**Prompt:** "Create Pro dashboard: `src/features/pro/dashboard/ProDashboard.tsx` (residents list + statuses + org points summary). Reuse existing `daily_checkins` + `managed_checkins` data."
**Test criteria:**
- [x] Dashboard lists only the org's managed FreeBrainers (two-org test passes) — **verified 2026-12-18**: real faculty sees own-org residents only
- [x] Points summary = sum of `managed_checkins.points_earned` for the org (spot-check against SQL: `select sum(points_earned) from managed_checkins where org_id='<org>';`) — **verified 2026-12-18**: card matches recorded check-ins (final SQL echo in 2.7)
- [x] Under 300 lines; sections extracted to feature folder — **verified**: `ProDashboard.tsx` 146 ln, sections in `src/features/pro/dashboard/`

### 2.5 [AI] Proxy check-in
**Prompt:** "Create proxy check-in: `src/features/pro/checkin/ProxyCheckIn.tsx` (faculty selects resident → records check-in → `managed_checkins` row with `checked_by` + `points_earned`). Faculty does movements WITH resident."
**Test criteria:**
- [x] Completing one creates exactly ONE `managed_checkins` row: `checked_by` = faculty user id, `points_earned` = 10 (or configured value) — **verified 2026-12-18** (real faculty proxy check-in)
- [x] Same resident + same date twice → second is blocked/updates (UNIQUE(`managed_freebrainer_id`,`checkin_date`) respected — no duplicate row) — **verified 2026-12-18**: double-click recorded one row, points credited once
- [x] Points total on dashboard increases accordingly — **verified 2026-12-18**

### 2.6 [AI] Finalize BrainAvatar + Pro animations
**Prompt:** "Finalize `BrainAvatar.tsx` with designer's SVGs (state swap: awake/sleeping, accessory layers). Apply Motion spring animations to Pro screens (org creation, dashboard transitions). Add confetti on org creation success."
**Test criteria:**
- [x] Awake/sleeping toggle visibly works; accessories compose (glasses + hat together) — **verified 2026-12-17**: 4 component tests + live dashboard render
- [x] Confetti fires exactly once on org creation success — **verified**: `OrgCelebration` fires once from the OrgCreation success event (test-covered)
- [ ] No animation jank on a mid-tier phone / throttled CPU (DevTools 4× slowdown) — **owner's visual call inside 2.7**
- [x] HSL tokens only; bundle still ≤ ~30KB over baseline — **verified 2026-12-18**: grep = zero hex/`text-white` hits (only a comment about the rule); avatar + celebration source = 8.5 KB total (~2–3 KB gzipped), far under budget

### 2.7 [You] End-to-end Pro walkthrough + commit
**Action:** Provision test director via the /admin "Add facility with director" button (modal: facility name + director email → `provision-facility` Edge Function + sign-in email + access URL) → director opens the magic link → create org happens in the same step (confetti on first visit is now from OrgCreation only for self-serve directors) → add test managed FB → record the same check-in twice (one row, points once) → faculty proxy check-in → confirm points → SQL verify. Then:
```bash
git add -A
git commit -m "feat(pro): Phase 2 — org creation, faculty, residents, dashboard, proxy check-in"
git push origin pro-b2b
```
**Test criteria:**
- [ ] Full walkthrough completes with zero console errors
- [ ] Every step above passes its SQL checks
- [ ] Preview deploy green; consumer app unaffected

### 2.8 [AI] Leaderboard scoring of proxy points *(added 2026-12-22 from the CTO review 2026-12-19)*
**Prompt:** "Give proxy check-in points to the person who records them: `recordCheckIn` (in `useOrgCheckins`) credits the recorder's own FreeBrain score via `lib/scoreManager.addFreeBrainPoints` when the row is NEW (first record of a resident-day — a re-record is an update on the UNIQUE(resident, date) row and never double-credits; a failed pre-check withholds the credit rather than risk double-counting). The org Points card keeps its org SUM and gains a 'points from your check-ins' line; a new `StaffLeaderboardCard` ranks director/faculty by points recorded (hidden until the first check-in). Residents are never credited — hosted residents have no account. No SQL: `managed_checkins.checked_by`/`points_earned` already exist (migration 02)."
**Owner context (2026-12-22, not part of this step):** eventual director-level **reporting** over per-resident points, days active, and symptoms. Preparation now: raw `managed_checkins` rows are kept per resident-day with `checked_by` + `org_id` + `points_earned`, so points and days-active are derivable later. **Known gap:** proxy check-ins capture no symptom data (only `checkin_status`/`movement_type`) — symptom capture for org residents must be added before symptom reports are possible.
**Test criteria:**
- [x] First record of a resident-day → `addFreeBrainPoints(recorder, 10)` exactly once; re-record → no second credit, still one row — **unit-tested 2026-12-22** (`orgCheckinsPoints.test.ts`, incl. pre-check-failure path)
- [x] Staff leaderboard sums by `checked_by`, sorts desc, skips recorder-less rows — **unit-tested 2026-12-22** (`staffLeaderboard.test.ts`)
- [x] Org Points card unchanged (org SUM) + new "points from your check-ins" line; all files ≤300 ln — **verified 2026-12-22** (vitest 91/91)
- [ ] Real walkthrough: faculty records → their points line + leaderboard row appear; SQL `select total_score from profiles where user_id='<faculty>'` grows by 10 per new resident-day; org-team score on the consumer team leaderboard reflects staff points

---

## Phase 3 — Engagement Everywhere (Days 5–8) ← overlaps Phase 2

**Goal:** Duolingo feel across the WHOLE app.

### 3.1 [AI] Consumer check-in animations
**Prompt:** "Apply Motion + confetti animations to consumer check-in flow: bouncy transitions between steps, spring on button presses, confetti on check-in complete + streak milestones. Use `src/hooks/useCelebration.ts` (confetti helper)."
**Test criteria:**
- [ ] Every check-in step transition animates (no skipped/abrupt jumps)
- [ ] Confetti fires on check-in complete AND on streak milestone — and only then (complete a check-in twice → no double confetti)
- [ ] PWA update deferral still works: trigger an update during video step → reload happens only after video completes (existing `usePWAUpdate` behavior unbroken)
- [ ] `tsc` + build clean

### 3.2 [AI] BrainAvatar on consumer dashboard
**Prompt:** "Add BrainAvatar to consumer FreeBrainer dashboard (awake when checked in today, sleeping when not). Floating CSS animation."
**Test criteria:**
- [ ] Checked in today → awake; not checked in → sleeping (verify both states same day by toggling test data)
- [ ] Float animation runs without layout shift (no CLS impact — inspect performance tab)
- [ ] Works in dev-bypass mode too (admin "Preview Role" preview shows the avatar)

### 3.3 [AI] Dashboard card animations
**Prompt:** "Add Motion `layout` animations to dashboard cards (streak, ratio, insights) for smooth reordering."
**Test criteria:**
- [ ] Cards reorder smoothly when data changes (no pop-in)
- [ ] No performance regression: dashboard interaction latency feels unchanged on throttled CPU
- [ ] Arch check + build clean

### 3.4 [You] Review + commit
**Action:** Review animations on consumer flow (phone + desktop). Then:
```bash
git add -A
git commit -m "feat(pro): Phase 3 — app-wide motion, celebrations, BrainAvatar"
git push origin pro-b2b
```
**Test criteria:**
- [ ] Animations feel light/fast (your subjective call — flag anything that feels slow)
- [ ] Existing check-in 7/7 notification tests still pass (nothing regressed)
- [ ] Preview deploy green

### 3.5 [AI] Bundle split (route-level code splitting) — added 2026-12-26 (CTO review follow-through)
**Action:** `App.tsx` now lazy-loads every page (`React.lazy` + one `Suspense` reusing `BrainFactLoader`); `vite.config.ts` groups the heaviest vendors (`vendor-supabase`, `vendor-motion`, `vendor-i18n`, `vendor-data`, `vendor-radix`) and raises `chunkSizeWarningLimit` to 600 with a documented rationale.
**Test criteria:**
- [x] App-shell chunk ≤ ~360 kB gzip — **verified 2026-12-26: 183 kB gzip / 579 kB raw** (was one 702 kB gzip / 2.5 MB raw monolith)
- [x] Pro (`ProDashboard`, `OrgCreation`, `B2bWelcome`) + admin pages ship as separate on-demand chunks — **verified: ProDashboard 8 kB, AdminDashboard 9 kB, OrgCreation 5 kB**
- [x] `tsc` 0 · vitest 95/95 · arch clean · eslint 0 on touched · build clean **with no chunk-size warning**
- [x] Owner spot-check: consumer dashboard + check-in behave identically on first load — **verified 2026-12-26** (local checks 1–4 + production deploy green, check-in opens/closes clean)
- [ ] Offline PWA shell + update deferral during video — **not yet exercised; re-check in Phase 5 full flow**
- [ ] Known remainder (Phase 6 candidate, NOT plan scope): `recharts` (~113 kB gzip) rides the shared dashboard chunk because insights charts import it statically — it always shipped pre-split, so this is not a regression

---

## Phase 4 — Billing Wiring (Days 8–10) ← flags stay OFF

**Goal:** Working plumbing, not a polished UX flow.

> **Setup decisions (2027-01-01, owner-approved):** (1) **Separate PromoteKit organization** on the freethebrains email, Free plan initially (1 campaign, ≤3 referrals, no API/webhooks). Existing ProductShift campaign ("User Mirror, The Website Optimizer") and its tracking-script/checkout wiring are **untouched**. (2) **Separate Stripe account** created as a second account under the owner's existing Stripe login (same EIN for now; becomes the FreeBrain Pro entity account at go-live — satisfies AGENTS §13 separation structurally). Sandbox ("UX Dome") secrets/products from initial setup are superseded for attribution rehearsal because Stripe apps cannot install into sandboxes; placeholders are recreated in the new account's test mode and its `sk_test_` becomes the primary test key. (3) **Wiring mirrors ProductShift exactly** (verified in that repo 2027-01-01): tracking script in app head, `/referral-claim?ref=` capture page (eligibility + `pendingReferral` through magic-link redirect), checkout sends `promotekit_referral` into Stripe session metadata. No PromoteKit webhook receiver in v1 — 4.4 webhook/credits automation waits for a Pro upgrade of the FreeBrain org. (4) Commission **20% lifetime/recurring**. (5) Secrets are set only via Supabase Dashboard/CLI by the owner, never via chat (AGENTS §15).

### 4.1 [You] Stripe dashboard setup
**Action:** Create Pro legal entity's Stripe account → products/prices (flexible tiers) → webhook endpoint → `https://omcbwbhtjrozbgvzqdya.supabase.co/functions/v1/stripe-webhook`. Copy secret + signing secret.
**Test criteria:**
- [ ] Webhook endpoint shows in Stripe (URL exactly as above, events: `checkout.session.completed`, `customer.subscription.*`, `invoice.*`)
- [ ] You have `STRIPE_SECRET_KEY` (test mode) + `STRIPE_WEBHOOK_SECRET` saved somewhere safe

### 4.2 [AI] Stripe Edge Functions
**Prompt:** "Port Stripe checkout/portal/webhook from `product-shift-site/backend/src/index.ts` + `services.ts` into FreeBrain Edge Functions: `stripe-create-checkout`, `stripe-portal`, `stripe-webhook`. Replace Express routes with Edge Functions. Replace `customers.plan_status` with `subscriptions.status` + `org_memberships`. Idempotent webhook (unique on Stripe event ID). Do NOT port Express auth middleware."
**Test criteria:**
- [ ] Zero Stripe imports outside `supabase/functions/` + `src/features/pro/stripe/` (grep + arch check)
- [ ] Webhook rejects bad signatures (send fake signature → 400)
- [ ] Same Stripe event delivered twice → only ONE `subscriptions`/event row (idempotency SQL check)
- [ ] No Express auth middleware ported; no service-role key in client code

### 4.3 [You] PromoteKit dashboard + secrets
**Action:** Create campaign → webhook URL → `https://omcbwbhtjrozbgvzqdya.supabase.co/functions/v1/promotekit-webhook`. Copy API key + webhook secret. Then set all 4 secrets:
```bash
supabase secrets set STRIPE_SECRET_KEY=... STRIPE_WEBHOOK_SECRET=... PROMOTEKIT_API_KEY=... PROMOTEKIT_WEBHOOK_SECRET=...
```
**Test criteria:**
- [ ] `supabase secrets list` (or Dashboard → Edge Functions → Secrets) shows all 4
- [ ] Old project's webhook no longer points at conflicting URL (or events filtered by campaign)

### 4.4 [AI] PromoteKit webhook + credits ledger UI
**Prompt:** "Create PromoteKit webhook Edge Function `promotekit-webhook`: verify signature, upsert `affiliate_attributions`, on conversion credit `credits_ledger` (reason=`affiliate`) idempotently (unique on `reference_id`). Wire credits ledger: `src/features/pro/credits/useCredits.ts` — balance = SUM of ledger rows, never UPDATE. `CreditsSection.tsx` shows balance + history."
**Test criteria:**
- [ ] Test PromoteKit event → `affiliate_attributions` row created
- [ ] Conversion event → `credits_ledger` row with `reason='affiliate'`; replaying the same event → still ONE row
- [ ] Balance displayed = `select sum(amount) from credits_ledger where org_id='…'` exactly
- [ ] No `UPDATE` statement touches `credits_ledger` (grep the feature folder)

### 4.5 [You] Deploy functions + commit
**Action:** Paste 4 functions into Supabase Dashboard. Verify flags still `false` in Vercel. Then:
```bash
git add -A
git commit -m "feat(pro): Phase 4 — Stripe + PromoteKit + credits wiring (flags OFF)"
git push origin pro-b2b
```
**Test criteria:**
- [ ] All 4 functions listed in Supabase Dashboard and return sane errors without secrets/signatures
- [ ] Flags still OFF → zero Pro UI visible to regular users
- [ ] Preview deploy green

---

## Phase 5 — Test + MVP (Days 10–12)

### 5.1 [AI] Dev-bypass + integration tests
**Prompt:** "~~Add Pro tables to dev-bypass mock Supabase client's table map (no 400 errors).~~ *Superseded 2026-12-26: there is no table map — `mockTables.ts` reads any `dev_table_<name>` and returns `[]` when absent; Pro preview data comes from `seedDevProTables()` and the real uuid-400 cause (Preview Role without Bypass Auth) is fixed — see 'Dev-Role Preview Hardening'.* Write integration test: director subscribes → `subscriptions.status` active → faculty reads `managed_freebrainers` in org → second org invisible. Verify `credits_ledger` idempotency (same webhook twice = one credit)."
**Test criteria:**
- [ ] Dev-bypass (admin Preview Role) on a Pro screen → no `400 invalid input syntax for type uuid` errors — **fixed 2026-12-26 (see hardening note); needs an owner eyeball of the console on each Pro screen**
- [ ] Integration test suite passes
- [ ] Two-org RLS test passes (org B sees nothing of org A)

### 5.2 [You] Real-user + compliance testing
**Action:** Full walkthrough: signup → org → faculty → managed FB → proxy check-in → (test) subscribe → portal → cancel. Check network tab on a free-tier session. Create a 2nd org for the RLS test.
**Test criteria:**
- [ ] Full flow completes end-to-end with zero console errors
- [ ] Free-tier session network tab → ZERO `stripe.com` / `api.stripe.com` requests
- [ ] Org B sees none of Org A's data
- [ ] Cancel subscription → webhook → `subscriptions.status` = `canceled`

### 5.3 [You] Enable flags for test org + commit
**Action:** Set `VITE_PRO_STRIPE_ENABLED=true` (staging branch domain first), then:
```bash
git add -A
git commit -m "feat(pro): Phase 5 — tests, dev-bypass mapping, MVP ready"
git push origin pro-b2b
```
**Test criteria:**
- [ ] Test org sees Pro UI; regular users still don't (flag per-environment verified)
- [ ] All tests green; preview deploy green
- [ ] **MVP SHIP checklist complete** — all Phase 1–5 checkboxes checked

### 5.4 [AI] Director public/private sharing toggle *(added 2026-12-22 from the CTO review 2026-12-19)*
**Prompt:** "Director-only switch on the Pro dashboard: `ResidentSharingToggle` + `useOrgSharing` read/write `organizations.share_residents` (migration 70, DEFAULT true = today's behavior, optimistic toggle with rollback). Migration 70 also rewrites the `community_posts` SELECT policy: a post attributed to an org resident (a `posted_as_pro` post linked to the org, or `on_behalf_of_id` pointing at an org resident) is hidden from everyone except its author while that org's sharing is off. Enforcement is server-side via SECURITY DEFINER `is_org_sharing_enabled()`, so a stale client cannot leak; consumer posts (no org link) are untouched. Faculty render nothing (same `b2b_director` gate as FacultyInvite/OrgMembers)."
**Test criteria:**
- [x] Migration 70 runs clean — **verified 2026-12-26** (self-repair added same day: live DB was missing `posted_as_pro`, run now succeeds; verify = `share_column 1 / policy_exists 1 / attribution_columns 2`)
- [x] Toggle visible to the director; choice persists across reload — **verified 2026-12-26** (SQL flips `true ↔ false` with the switch; faculty-hides-it spot-check still open)
- [ ] Sharing off → org-attributed posts invisible to another account, author still sees their own post; consumer posts unaffected — **needs an end-to-end post: the B2B composer cannot attach residents yet (known deferral); schedule with Phase 5 full flow**
- [ ] Sharing on (default) → feed byte-identical to before — zero behavior change for existing orgs — **owner eyeball of the community feed pending**

---

## Phase 6 — Refinement (Days 12–30)

### 6.1 [AI] Full admin port
**Prompt:** "Port remaining `product-shift-site/backend/src/admin.ts` routes to FreeBrain Edge Functions: `/invite-user`, `/compensate-user` (credits_ledger INSERT), `/refund` (Stripe refund API), `/delete-users`, `/coupons`, `/errors/:id`, `/test-email`. Add admin sections."
**Test criteria:**
- [ ] Each admin action works AND is admin-gated (non-admin gets 401/403 on every route)
- [ ] `compensate-user` creates an INSERT (not UPDATE) in `credits_ledger` with `reason='manual_adjustment'`
- [ ] All new Edge Functions validate the secret key

### 6.2 [AI] Games category + "shoot the bunny"
**Prompt:** "Add **games** as a category to the movement library (alongside yoga, dance, boxing). Extend playlist/video category taxonomy. Read `github.com/orangedrum/freebrainsite` and port 'shoot the bunny' into `src/features/library/` as a game-category movement."
**Test criteria:**
- [ ] Library shows `games` category alongside yoga/dance/boxing (all 5 locale files updated)
- [ ] "Shoot the bunny" plays from the library in all 5 locales
- [ ] No import crosses feature folders (arch check passes)

### 6.3 [AI] Pro onboarding wizard + content credits
**Prompt:** "Add Pro onboarding flow (org creation → faculty invite → managed FB add → subscribe) as a guided wizard. Implement content-view credits (reason=`content_view`) when metric confirmed (views for now)."
**Test criteria:**
- [ ] New Pro user can complete onboarding start-to-finish without dead ends
- [ ] Content view → exactly one `credits_ledger` row per view event (idempotency check)
- [ ] Onboarding uses `t()` everywhere — switch locale, no English leaks

### 6.4 [You] UX polish + user testing
**Action:** Run user-testing sessions; report issues; monitor Stripe/PromoteKit/Supabase logs.
**Test criteria:**
- [ ] Every reported issue has a fix or a documented deferral
- [ ] Zero failed webhook deliveries in logs over the test window
- [ ] BrainAvatar + animations pass your "feels light and fast" bar on a real phone

---

## Dev-Role Preview Hardening (2026-12-26 — done, supports Phase 3 + 5 validation)

A code review of the dev-bypass stack against what the remaining steps need found one blocker and several gaps. Fixed in this pass:

- **Blocker — Preview Role without "Bypass Auth" ran against the REAL Supabase client** with `dev-user-id` → every Pro query 400'd ("invalid input syntax for type uuid") and `saveProfile` could write to the live `profiles` table. Selecting any role in the menu now also sets `dev_bypass_auth`, so the mock client is always active (the debug panel's `dataMode: MOCK` line confirms it).
- **Faculty preview rendered director-only UI** — the membership row was seeded once as `b2b_director` and never followed the menu. `syncPreviewOrgRole()` now keeps the seat's role in step with the selection (covered by a test).
- **OrgMembers was always empty** — the `manage-users` Edge Function refuses to run in bypass, so the list short-circuited to "No members yet". `listPreviewOrgMembers()` serves the same shape from the mock seat table + profiles. The seed now has **two** seats (director + faculty) and the staff leaderboard has **two** rows — one row proves nothing.
- **Bypass check-in dropped its side effects** — no FreeBrain score credit, no Wall post, no `daily_checkins` row, so step 3.3's score cards read 0 and check-in → Wall was untestable. The bypass branch now runs the same score + `postToWall` + row write as production (`isDevBypassMode()`-guarded so it can never touch the live DB).
- **Preview streak/tallies were hard-coded** (`streak = 1`, `0/0/0`) — extracted `src/lib/checkinStats.ts` (`summarizeCheckIns`) as ONE definition used by both the production and bypass branches, and added `src/lib/devCheckInHistory.ts` to seed 30 plausible past days for `dev-` accounts only (never today, never a real UUID, never overwrites an existing row).
- **`seedMockTables` wholesale-overwrote `profiles` and `user_roles`** on every BrainLover load — it wiped `profiles.email` (breaking mock email lookups) and reset b2b seats to `freebrainer`. Both now merge by key.
- **Mock client had no `.or()`** — call sites (JoinTeam, RallyTeam, onboarding) silently fell into `catch` and reported a false "not found" in preview. Added, plus a test.
- **Admin preview landed on the consumer overview** instead of `/admin`.
- **`organizations.share_residents` was never seeded**, so the director toggle read `undefined`.
- **Org name / staff attribution / residents card**: the seeded org is now named "Facility Dashboard"; the two check-ins recorded on Avery's days are attributed to faculty seats (Sam Preview 2 days/20 pts, Rosa Sample 1 day/10 pts) instead of the director, so the staff "Points leaderboard" ranks faculty only and the platform admin never appears there; and a **Residents card** (new: `buildResidentLeaderboard` + `ResidentLeaderboardCard`, ranking residents by check-in days) lists Avery Preview and Robin Sample. This residents-ranking card is a owner-mandated override of "residents are never credited" — flagged here so it stays a deliberate, documented exception.

Known gaps deliberately NOT fixed (not plan-blocking):

- No preview menu entry for `caregiver_type = "professional"` (legacy `/pro` dashboard) — Phase 5 item.
- Mock never enforces `UNIQUE(org_id, email)` on invites, so duplicate-invite protection (`23505`) can't be demonstrated in preview.
- Mock `.not(col, op, val)` only implements `IS NOT NULL` (one cosmetic call site in `lib/youtube/storage.ts`).
- `devBypass.ts` (507), `mockSupabase.ts` (342) and `useCheckInData.ts` (641) exceed the 300-line rule — all pre-existing; splitting them is a regression-risk refactor, deferred.

Validation for the reviewer: in Preview Role, check the debug panel says `dataMode: MOCK`, then (a) b2b_director → Pro dashboard: org named "Facility Dashboard", Residents card (Avery Preview 2 check-in days, Robin Sample 1), Faculty Leaderboard with 2 faculty rows (Sam Preview 20 pts, Rosa Sample 10 pts), 2 residents, 3 org members (1 director + 2 faculty), toggle on; (b) b2b_faculty → same screens but NO invite button and NO sharing toggle; (c) freebrainer → streak card shows a real streak, check-in submit moves the score and posts to the Wall; (d) the legacy `/pro` page (reached via "Facility tools") still renders for b2b members as their data-verification screen: the FreeBrainer Roster lists Avery Preview / Robin Sample by name with condition, today status and streak from the seeded resident `daily_checkins`; the "Symptom Correlation" card shows the merged weekly Movement Insights (per-week average movement minutes + average general wellness across all residents, via `OrgWeeklyMovementCard` slot — consumer/professional caregivers keep the per-patient chart); clicking a roster row opens the drawer with that resident's own chart/history/name. If names/dates look stale, clear `dev_*` localStorage keys once so the b2b seed re-runs fresh.

---

## Post-Plan Backlog (owner notes, 2026-12-26 — NOT plan scope, do not build until Phase 6+)

1. **Faculty/community wall on Pro surfaces** — there is no wall for faculty today; faculty check-in → wall sharing was an explicit deferral ("build later"). Owner wants one eventually.
2. **Community page UI fixes** (owner's list): (a) feed should be infinite scroll; (b) the filters "All Posts / SOS / Recommendations" belong below the header break; (c) "Post to Wall" should be a right-aligned button in the header.
3. **recharts out of the shared dashboard chunk** (from 3.5's remainder note).

---

## Manual To-Do Master List

| # | Task | Step |
|---|---|---|
| 1 | Run migrations 55–62 (one at a time + check queries) | 1.2 |
| 2 | Set Vercel env vars (flags OFF) | 1.3 |
| 3 | Verify `/admin` renders for you and blocks the test FreeBrainer | 1.6 |
| 4 | Commit/push Phase 1 | 1.8 |
| 5 | Test org + director + faculty + managed FB walkthrough | 2.7 |
| 6 | Provide BrainAvatar SVGs (14 assets) | 2.6 |
| 7 | Review consumer animations | 3.4 |
| 8 | Stripe account + products + webhook | 4.1 |
| 9 | PromoteKit campaign + webhook + 4 Supabase secrets | 4.3 |
| 10 | Deploy 4 billing functions + commit | 4.5 |
| 11 | Real-user + compliance + RLS testing | 5.2 |
| 12 | Enable flags for test org + commit | 5.3 |
| 13 | Monitor + UX feedback + "shoot the bunny" assets | 6.4 |
