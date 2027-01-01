# AGENTS.md — FreeBrain AI Coding Rules

> **All AI coding tools (Copilot, Cursor, Claude, etc.) MUST read and follow these rules before writing any code.**

---

## 1. Coding Principles (Non-Negotiable)

### Modular
- One concern per file. Max **300 lines** per file — split if larger.
- Extract reusable logic into `src/lib/` or feature-level hooks (`use*.ts`).
- Pages are slim composition layers — they import sections, not logic.
- Sections live in `src/features/<role>/` (e.g., `src/features/freebrainer/`).
- Shared components live in `src/components/shared/`.

### Clean
- Meaningful, descriptive names. No abbreviations unless widely understood.
- No dead code. No commented-out blocks. Remove unused imports and variables.
- No `console.log` in production code (use `console.warn` or `console.error` for debugging only, prefixed with `[FB-DEBUG]`).

### Human-Readable
- Code should read like prose. Prefer clarity over cleverness.
- Use early returns to flatten nested conditionals.
- Name functions as verbs (`fetchCheckIns`, `submitCheckIn`) and booleans as questions (`hasCheckedIn`, `isLoading`).

### Non-Redundant
- **Never duplicate logic.** If a component or hook already exists, reuse it.
- Before creating any new file, check:
  - `src/features/<role>/` — role-specific sections and hooks
  - `src/components/shared/` — cross-role shared components
  - `src/lib/` — utilities and helpers
  - `src/hooks/` — global hooks
- If two files do similar things, extract the shared logic into a third file and have both import it.

### Language-Supported
- All user-facing strings MUST go through `useTranslation()` (from `react-i18next`).
- Translation keys must be added to ALL 5 locale files:
  - `src/locales/en.json`
  - `src/locales/de.json`
  - `src/locales/es.json`
  - `src/locales/fr.json`
  - `src/locales/pt.json`
- Never hardcode English text in JSX. Use `t("namespace.key")`.
- Fallback strings in `t()` calls are allowed but locale files are the source of truth.

### Never Regressive
- Never break existing functionality when refactoring.
- If refactoring, verify all import paths resolve and no props are dropped.
- If renaming a file, update ALL imports that reference it.
- Never remove a prop from a component without checking all call sites.
- Run `tsc --noEmit` mentally (or actually) before finishing — no type errors allowed.

### Trace Before Touching (Critical)
- **Before making any change, trace the actual code path a REAL user hits** — not the dev-bypass/admin preview path.
- The admin "Dev: Preview Role" preview and a real authenticated user can execute different code paths (dev-bypass uses localStorage mocks, real users query Supabase). Always verify which path the bug is on before editing.
- If you fix something on the dev-bypass path but not the real Supabase path (or vice versa), the fix is incomplete. Both paths must be fixed together.
- When a user reports "it works in preview but not in production," the bug is almost always a dev-bypass vs real-user path divergence.

### Refactor Instead of Stacking Fallbacks
- If you are adding a 3rd fallback to the same function, **stop and refactor the function** instead.
- Stacking fallbacks (`if (A) ... else if (B) ... else if (C) ...`) makes code harder to reason about and hides the real failure point.
- Identify the single source of truth for each piece of data and read from there — don't scatter reads across localStorage, user_metadata, URL params, and Supabase with cascading fallbacks.
- Centralize shared logic (e.g., invite sending, name resolution) into a single `src/lib/` function and have ALL callers use it — no exceptions.

### Role-Specific Customization via Props, Not Branches (Critical)
- **Never duplicate a component for a different role.** If the FreeBrainer and BrainLover both use a check-in flow, onboarding step, or card, they share ONE component.
- Customize per-role behavior via **props** (e.g., `perspective: "self" | "proxy"`), not via `if (role === "brainlover")` branches scattered through the component.
- All role-specific strings must use `t()` with a namespace that has both `self.*` and `proxy.*` variants (e.g., `checkin.proxy.moved` vs `checkin.moved`). The component picks the namespace based on the prop.
- If a step or sub-flow is only relevant to one role, gate it at the **page/orchestrator level** (e.g., skip step 5 for invited BrainLovers in `Onboarding.tsx`), not inside the step component.
- **Why:** Duplicating components means fixing a bug in one copy but not the other — the exact regression pattern we keep hitting. One component, parameterized by props, means one fix applies everywhere.

### One Code Path for Dev-Bypass and Real Users (Critical)
- **Dev-bypass and real users MUST run the same code.** The only difference is the data source (localStorage vs Supabase), NOT the logic.
- **NEVER branch with `if (isDevBypassUser()) { ...localStorage... return; }` in hooks or components.** This creates parallel implementations that drift apart — the #1 source of "works in preview, broken in production" bugs.
- Instead, intercept at the Supabase client level: `src/lib/supabase.ts` exports a mock client (same chained API: `.from().select().eq().insert().delete().maybeSingle()`) when in dev-bypass mode, and the real client otherwise.
- All hooks and components use `import { supabase } from "@/lib/supabase"` with zero branching. The mock client transparently reads/writes localStorage using the same table names and column names as Supabase.
- **Migration plan:** Replace all `isDevBypassUser()` branches in data hooks with the mock client. Keep `isDevBypassUser()` ONLY for non-data concerns (e.g., skipping real OTP emails, hiding admin-only buttons).
- If you add a new data hook, it should work identically in dev-bypass and production with NO conditional branches.

---

## 2. Architecture — Lego-Block Model

```
src/
├── pages/              ← Slim composition layers (routes). Import sections, not logic.
├── features/           ← Role-specific sections + hooks
│   ├── freebrainer/    ← FreeBrainer dashboard sections, love page, team roster
│   ├── brainlover/     ← BrainLover dashboard, love-their-brain, profile tabs
│   ├── checkin/        ← Check-in flow (modal, steps, mystery box, keep-moving)
│   ├── community/      ← Community feed hooks
│   ├── pro/            ← Pro dashboard (facility admin)
│   ├── onboarding/     ← Onboarding hooks
│   ├── profile/        ← Profile data hooks
│   ├── sessions/       ← Virtual session hooks
│   └── shared/         ← Cross-role shared features (invite, bulk operations)
├── components/
│   ├── shared/         ← Cross-role UI components (modals, cards, charts)
│   ├── ui/             ← shadcn/ui primitives (DO NOT modify)
│   ├── onboarding/     ← Onboarding step components
│   ├── profile/        ← Profile section components
│   ├── community/      ← Community feed components
│   ├── dashboard/      ← Legacy dashboard components
│   ├── layout/         ← DashboardLayout, nav
│   └── auth/           ← Role guards, auth UI
├── lib/                ← Utilities, Supabase client, dev-bypass, i18n, youtube
├── hooks/              ← Global hooks (PWA, speech, toast)
├── contexts/           ← React contexts (AuthContext)
├── locales/            ← i18n translation files (en, de, es, fr, pt)
└── types/              ← TypeScript type definitions (Supabase types)
```

**Rules:**
- Pages (`src/pages/`) should be under 150 lines. They compose sections.
- Feature folders own their data hooks (`use*.ts`) and section components (`*.tsx`).
- Cross-feature imports must go through `src/components/shared/` or `src/lib/` — never import directly from another feature folder.
- **Architecture is enforced in CI** via `scripts/check-architecture.js` — a zero-dependency script that detects cross-feature imports and circular dependencies. See `docs/architecture-check.md` for details.
- To run locally: `node scripts/check-architecture.js`
- **Feature docs are auto-generated.** Run `npm run docs:generate` (wraps `scripts/generate-docs.js`) before each release to regenerate `FEATURES.md`. **Never hand-edit `FEATURES.md`** — edit page/feature JSDoc instead, then regenerate.

---

## 3. Design Token System

- All colors are defined as HSL CSS custom properties in `src/index.css`.
- **NEVER hardcode colors** (e.g., `text-white`, `bg-blue-500`, `#4338ca`).
- Use semantic Tailwind classes that reference tokens:
  - `bg-background`, `text-foreground`, `bg-card`, `text-card-foreground`
  - `bg-primary`, `text-primary-foreground`, `bg-secondary`
  - `bg-success`, `bg-warning`, `bg-danger`, `bg-info`, `bg-gold`
- Semantic status tokens:
  - `--success` → positive states (checked in, streak alive, "Freed My Brain")
  - `--warning` → cautionary states (not checked in, "Tested My Brain")
  - `--danger` → destructive actions (SOS, account deletion)
  - `--info` → neutral informational states ("Rested My Brain")
  - `--gold` → accent highlight (insights chart, sparkles)
- Fonts: `Sora` (headings), `Manrope` (body) — configured in `tailwind.config.ts`.

---

## 4. Dev-Bypass Pattern (Critical for Admin Testing)

The admin can proxy any role via `dev_role_override` in localStorage. This creates a fake user with `id = "dev-user-id"`.

**Architecture: Mock Supabase Client (NOT per-hook branches)**

The dev-bypass works by swapping the Supabase client at the import level. `src/lib/supabase.ts` checks `isDevBypassMode()` and exports either:
- The **real Supabase client** (production users)
- A **mock client** with the same chained API (`.from().select().eq().insert().delete().maybeSingle()`) that reads/writes localStorage (admin proxy)

This means **all hooks and components use the same code** regardless of mode. No `if (isDevBypassUser())` branches in data hooks.

**What `isDevBypassUser()` is still used for (non-data concerns only):**
- Skipping real OTP email sends (don't spam real emails in dev mode)
- Hiding admin-only UI elements
- Deciding whether to seed initial mock data

**What `isDevBypassUser()` must NEVER be used for:**
- Branching data fetch logic (use the mock client instead)
- Conditional localStorage reads in hooks (the mock client handles this)
- Parallel implementations of the same query

**Mock data lives in localStorage under `dev_*` keys** and is seeded by `seedDevCaregiverLinks()` and `createDevSubAccount()`.

**If you see `400 (Bad Request)` with `invalid input syntax for type uuid: "dev-user-id"` in console, the mock client isn't intercepting a query — add the table to the mock client's table map.**

---

## 5. i18n Pattern

- Initialized in `src/lib/i18n.ts` using `i18next` + `i18next-browser-languagedetector`.
- Usage in components:

```typescript
import { useTranslation } from "react-i18next";
const { t } = useTranslation();
// In JSX:
{t("dashboard.title")}
{t("checkin.step1.ready")}
```

- Translation keys use dot notation: `namespace.key` (e.g., `dashboard.title`, `checkin.step1.ready`).
- When adding a new string, add it to ALL 5 locale files simultaneously.
- When updating a string, update it in ALL 5 locale files.
- Locale files are JSON objects with nested namespaces.

---

## 6. PWA Update Strategy

- `vite-plugin-pwa` runs in `autoUpdate` mode — the service worker calls `skipWaiting()` and silently reloads.
- `src/hooks/usePWAUpdate.ts` intercepts reloads during:
  - **Check-in video playback** — deferred until video step is complete
  - **Post creation** — deferred until modal is closed
- **No user-facing update prompts.** Updates are silent. Users are non-technical and debilitated — they should never see "update available" toasts.
- Bundle version is stamped in `src/main.tsx` as `FB_BUNDLE_VERSION` and logged on load for debugging.

---

## 7. Check-In Flow State Machine

The check-in is a multi-step modal:

1. **Movement choice** — "What do you feel up to today?" (video, rest, test)
2. **Time step** — duration slider + video selection + cast-to-TV option
3. **Video step** — YouTube playback (PWA updates deferred here)
4. **Symptom step** — symptom sliders ("Bad" to "Great")
5. **Review step** — summary before submit
6. **Mystery box** — animated reward reveal

**Rules:**
- Modal auto-opens ONCE daily when `hasCheckedInToday` is false.
- After check-in, the modal does NOT reopen — a `KeepMovingCard` appears on the dashboard instead.
- `checkInProgressGlobal(true)` is set ONLY during video playback (step 3), not when the modal opens.
- The `completedCheckInThisSession` flag in `Overview.tsx` prevents re-trigger during the refetch cycle.

---

## 8. Onboarding State Machine

The onboarding flow is driven by a state machine defined in `src/lib/onboardingStateMachine.ts`.
Each role has explicit state transitions — no scattered `step === N` arithmetic.

### State Definitions

All possible onboarding states:

```typescript
type OnboardingState =
  | "role_selection"           // Step 1: "I am a..." — user picks role
  | "session_verified"        // User clicked magic link, session exists
  | "condition"               // FreeBrainer: conditions
  | "mobility"                // FreeBrainer: mobility
  | "symptoms"                // FreeBrainer: symptoms
  | "profile"                 // FreeBrainer/BrainLover: profile details
  | "video_intro"             // FreeBrainer: video intro
  | "confirmation"            // FreeBrainer: confirmation
  | "magic_link"              // Auth: email verification
  | "install_app"             // FreeBrainer: install app
  | "brainlover_details"      // BrainLover: name, photo, location
  | "management_mode"         // BrainLover: manage vs independent
  | "connect_freebrainer"     // BrainLover: connect FreeBrainer
  | "support_options"         // BrainLover: want support?
  | "brainlover_confirmation" // BrainLover: confirmation
  | "brainlover_magic_link"   // BrainLover: magic link auth
  | "brainlover_install"      // BrainLover: install app
  | "invited_context"         // Invited flow: show FreeBrainer's name/photo
  | "how_youll_help"          // Invited flow: 3-column explanation
  | "get_sample"              // Invited flow: "Get a Sample"
  | "move_together"           // Invited flow: sample video
  | "age_gate"                // Parent flow: 18+ check
  | "consent"                 // Parent flow: "I consent to my child using FreeBrain"
  | "onboarding_complete"     // Terminal: user finished onboarding
  | "onboarding_failed"       // Terminal: handleComplete returned false
  | "redirect_to_dashboard";  // Terminal: navigate to role dashboard
```

### State Transitions per Role

| Role | Transitions |
|------|-------------|
| **FreeBrainer** | role_selection → condition → mobility → symptoms → profile → video_intro → confirmation → magic_link → install_app |
| **BrainLover (personal)** | role_selection → brainlover_details → management_mode → connect_freebrainer → support_options → brainlover_confirmation → brainlover_magic_link → brainlover_install |
| **BrainLover (professional)** | role_selection → brainlover_details → management_mode → connect_freebrainer → support_options → brainlover_confirmation → brainlover_magic_link → brainlover_install |
| **Parent (invited)** | role_selection → invited_context → how_youll_help → profile → get_sample → move_together → age_gate → consent → magic_link |
| **Invited BrainLover** | role_selection → invited_context → how_youll_help → profile → get_sample → move_together → magic_link |

### Key Files

- `src/lib/onboardingStateMachine.ts` — State definitions and transitions
- `src/features/onboarding/useOnboardingStateMachine.ts` — Hook for state management
- `src/pages/Onboarding.tsx` — Orchestrator (renders steps based on state)
- `src/lib/inviteRouting.ts` — Invite intent computation (determines which flow)
- `src/components/onboarding/StepBrainLoverFlow.tsx` — Routes step → component

### Rules

- **No `step === N` arithmetic** — use state machine transitions instead
- **No scattered `if (role === "brainlover")` branches** — gate at page/orchestrator level
- **Reuse components across roles** — customize via props (e.g., `caregiverType: "parent"`)
- **Parent flow reuses invited brainlover components** — BLStepInvitedWelcome, BLStepHowYoullHelp, etc.
- **Magic link IS email validation** — no separate email input for invited users
- **Age gate comes AFTER seeing child's context** — parent sees child's name/photo first

### Invite Routing

The `computeInviteIntent()` function in `src/lib/inviteRouting.ts` reduces all invites to ONE of five intents:

```typescript
type InviteKind =
  | "support_existing_fb"  // BrainLover supporting existing FreeBrainer
  | "join_as_freebrainer"  // New FreeBrainer joining
  | "join_as_brainlover"   // New BrainLover joining (self-signup)
  | "team_only"            // Team-only join
  | "parent_invite";       // Parent invited by their child
```

The intent determines:
- Which onboarding flow to use
- Whether to show role selection (invited users skip it)
- Total steps for progress bar

### Parent Flow Details

When a child invites a parent:
1. Parent receives magic link email
2. Clicks link → arrives at `/onboarding` with invite context
3. `computeInviteIntent()` sets `kind: "parent_invite"`, `caregiverType: "parent"`
4. State machine uses `PARENT_TRANSITIONS` (reuses invited brainlover components)
5. Steps 2-6: Same as invited brainlover (welcome, how you'll help, profile, sample, video)
6. Step 7: Age gate (18+ check) — AFTER seeing child's context
7. Step 8: Consent checkbox ("I consent to my child using FreeBrain")
8. Step 9: Magic link auth (email verification)
9. Complete: Role = "brainlover", caregiver_type = "parent"

### Error Handling

If an invite is expired or invalid:
- Show message: "This invite link has expired or is invalid"
- Offer: "Would you like to invite your FreeBrainer child to FreeBrain instead?"
- If yes → redirect to brainlover self-signup flow (reuses existing BLStepConnectFreeBrainer)

---

## 9. Supabase & RLS

- Client initialized in `src/lib/supabase.ts`.
- Database types in `src/types/supabase.ts`.
- Row-Level Security (RLS) is enabled on all tables.
- Migrations live in `supabase/migrations/` — numbered sequentially.
- When adding new tables or columns, create a new migration file (next number in sequence).
- RLS policies must account for:
  - Users reading their own data (`user_id = auth.uid()`)
  - BrainLovers reading their managed FreeBrainers' data (via `caregiver_links` or `managed_freebrainers` join)
  - Admins having full access — via `user_roles.role = 'admin'` **and** the `isAdmin` email gate. These are two different checks (ROLES.md §6); keep both in sync when touching either.

---

## 10. File Conventions

- **Components**: PascalCase `.tsx` (e.g., `StreakRatioCard.tsx`)
- **Hooks**: camelCase `use*.ts` (e.g., `useOverviewData.ts`)
- **Utilities**: camelCase `.ts` (e.g., `devBypass.ts`)
- **Pages**: PascalCase `.tsx` in `src/pages/`
- **Locales**: lowercase `.json` in `src/locales/`
- **Migrations**: `NN_description.sql` in `supabase/migrations/`

---

## 11. Never-Do List

- ❌ Hardcode colors (`text-white`, `bg-blue-500`, `#hex`)
- ❌ Hardcode English text in JSX (bypass `useTranslation`)
- ❌ Duplicate a component or hook that already exists
- ❌ Create a file over 300 lines without splitting
- ❌ Import from one feature folder into another (use `shared/` or `lib/`)
- ❌ Duplicate a component for a different role — parameterize with props instead
- ❌ Branch with `isDevBypassUser()` in data hooks — use the mock Supabase client instead
- ❌ Add `console.log` (use `console.warn` with `[FB-DEBUG]` prefix)
- ❌ Comment out code instead of deleting it
- ❌ Suppress ESLint rules without documenting why
- ❌ Break existing functionality during refactoring
- ❌ Define React components inside other component functions
- ❌ Import a component file that doesn't exist yet
- ❌ Run git commands (checkout, commit, pull, push, reset) — user handles all git commands themselves
- ❌ Delete or rename the platform administrator account (`jeankaluza@gmail.com`) — enforced by migration 68's `auth.users` triggers (both DELETE and email changes raise an exception). This rule outranks any cleanup, testing, or org-deletion task.

---

## 12. Debugging Discipline (learned 2026-09-30 — read before theorizing)

When production misbehaves, work evidence-first in this order. Skipping
steps is how multi-hour spirals happen:

1. **Prove which code runs.** Bundle hash / build stamp / `FreeBrain build:`
   console line FIRST. Never diagnose behavior until the running code is
   identified — stale service-worker bundles and immutable preview URLs have
   impersonated "current code" repeatedly.
2. **Read your own recent changes as suspects.** New/modified code paths
   (purges, gates, migrations) get audited for overreach BEFORE blaming
   environment, browser, cache, or user setup. The checklist: what did I
   last touch that runs on this path? What does it delete/overwrite/gate?
3. **Trust structured logs over narrative.** Fail-loud beats fail-silent:
   every failure path must log the verdict (which key, which row, which
   call). If a failure produces no log, the instrumentation is the bug.
4. **Distinguish stores with identical names.** Vercel env vars, Supabase
   Secrets, and `.env` are THREE different stores. A value "set" in the
   wrong store is the same as unset — verify location, exact name, and
   which build consumed it, never just existence.
5. **Size your payloads.** Anything embedded in JWTs, URLs, or QR codes
   (avatars, blobs, long metadata) breaks Safari/mail handoffs first and
   silently: no session, no logs, parked at onboarding. References, not
   blobs — always recover display data post-login from database rows.
6. **One decisive test per round.** Each debugging turn must name the single
   observation that would kill the leading theory, and stop when it lands.
   No stacked hypotheses; no second theory until the first is falsified.

---

## 7. Deployment Authorization (Non-Negotiable)

**Never deploy without explicit user confirmation.**

Before any `git push` that triggers a deploy (Vercel, Supabase, etc.):
1. Show the exact `git push` command I intend to run.
2. Wait for the user to explicitly say "push" or "deploy".
3. Only then run the command.

This applies to:
- Vercel (web app deploys on `git push` to `main` or preview branches)
- Supabase Edge Functions (Dashboard paste or `supabase functions deploy`)
- Supabase migrations (Dashboard SQL editor or `supabase db push`)
- Any other service that auto-deploys on push

**Exception:** None. Zero exceptions. If the user hasn't explicitly said "push" or "deploy", do not push.

---

## 13. B2B / FreeBrain Pro Feature Isolation (Added 2026-12-01)

> **Reasoning (read before editing):** FreeBrain Pro is a B2B tier sold under a **separate legal entity**. Stripe billing, PromoteKit affiliate, and org management must be isolated from the free consumer tier for (a) **legal/compliance separation**, (b) **PCI scope reduction**, and (c) **bundle hygiene** (free users never download billing code).
>
> We deliberately use a **SINGLE repo with strict feature gating** (not two repos). Two codebases drift — this is the exact "dev-bypass vs real user" bug class already documented in Section 1. A monorepo split is **deferred until Pro revenue justifies it** (Phase 4 in `docs/PRO_B2B_PLAN.md`).
>
> Reference docs: `docs/ROLES.md`, `docs/PRO_FEATURES.md`, `docs/PRO_B2B_PLAN.md`. Source repo for extraction: `github.com/orangedrum/product-shift-site` (read-only reference; never move code, only copy + adapt).

### Rules

1. **Pro code lives only in `src/features/pro/`.** No import from `src/features/pro/` into `src/features/freebrainer/`, `src/features/brainlover/`, `src/features/checkin/`, or `src/features/onboarding/`. Enforced by `scripts/check-architecture.js`.
2. **Free-tier code path must remain untouched.** Pro changes may not modify free-tier behavior. If a shared helper needs a change, it goes in `src/lib/` and both tiers import it — never a `if (isPro)` branch inside free-tier code (this is the "One Code Path" principle from Section 1 applied to tiers).
3. **All Pro features gated by `role` + `PRO_FEATURES` flag.** `role` comes from `user_roles` (`b2b_director` | `b2b_faculty` | `b2b_trainer`) — identifiers renamed from `brainlover_pro_*` / `freebrain_trainer` by migrations 63a/63b. Flags live in `src/lib/featureFlags.ts`, env-driven, **OFF by default**.
4. **New Pro tables use `org_id` + RLS.** Every Pro table has `org_id` and RLS policies scoped to org membership. Never a `USING (true)` policy on Pro tables (note: legacy `managed_checkins` and `caregiver_links` use `USING (true)` — do not copy that pattern into new tables).
5. **Credits ledger is append-only.** Balance = SUM of ledger rows. Never `UPDATE` a ledger row's `amount`. New earnings = `INSERT`. (Mirrors source repo's `add_credits` RPC but as an append-only ledger for auditability.)
6. **Stripe only in Pro.** No Stripe import outside `src/features/pro/stripe/` and its Supabase Edge Function. Free tier has zero Stripe code. One Stripe account per legal entity.
7. **Extend, never duplicate.** `managed_freebrainers`, `managed_checkins`, `caregiver_links` already exist (migrations 01, 02, 25). Pro adds `org_id` to them; it does NOT create parallel tables. (User mandate: "no creating duplicate code!!")
8. **Managed freebrainer = hosted resident, NOT a user.** `managed_freebrainers` rows have **no `auth.users` entry** (no login). `managed_checkins.checked_by` is the faculty who recorded the check-in; `points_earned` is their points credit.
9. **Terminology is fixed.** Use `managed_freebrainer` (not "hosted", "sub-account", "resident", "patient") in code and docs. Reference `docs/ROLES.md` §Terminology.
10. **Source-repo code is copied, adapted, never moved.** `product-shift-site` stays intact as read-only reference. Adapt: auth → `useAuth()`, styling → HSL tokens, Supabase client → `@/lib/supabase`, canonical URL → `getOtpRedirectUrl()` / `isProdHost()` patterns.
11. **Reasoning is documented.** Every Pro rule above has a "Reasoning" note. When a future question arises ("why two repos? why append-only?"), the answer lives here — do not re-litigate without new information.

---

## 14. Roles, Labels & Authority (Added 2026-12-11)

> **Canonical reference is `docs/ROLES.md`.** This section is the rule set; ROLES.md is the full table. If they disagree, ROLES.md is stale — fix it in the same change.

### Rules

1. **Every role in the DB appears in ROLES.md.** Adding a role means: ROLES.md + all 5 locale files (`roles.*`) + `getRoleLocaleKey()` in one change. A missing locale key renders the raw key to the user.
2. **Never write a retired role value.** `caregiver`, `user`, `brainlover_pro_*`, `freebrain_trainer` are retired (migrations 63a/63b). Read them only as aliases.
3. **Role ≠ role tag.** `caregiver_type`, `management_mode`, `age_verified`, `child_birth_year` are attributes. They never grant access and never go in `user_roles`. See ROLES.md §1 "Role tags".
4. **Label discipline.** "Pro" alone is ambiguous (product name vs. `pro` role vs. `b2b_*`). Use **Platform Admin**, **Professional Caregiver**, **B2B Director / Faculty / Trainer** in all user-facing strings.
5. **The QA layer is not authority.** `dev_role_override` ("Dev: Preview Role") and `dev_bypass_auth` change what an admin *sees*, never what they *hold*, and never write to the database. They are not roles and must not be added to ROLES.md's role tables. The preview is **visual only** — it does not exercise real data, permissions, or onboarding. The target for a real role-coverage harness is `docs/QA_ROLE_COVERAGE.md`; build from that spec, never from a hardcoded account snapshot.
6. **`user_roles` is multi-row.** Unique on `(user_id, role)`, not `user_id`. Reads must select an array — never `.maybeSingle()`. `upsertUserRole()` in `src/lib/userRole.ts` is the only writer.
7. **`user_roles.role` is a PostgreSQL enum (`user_role`), not text.** Adding a role value needs `ALTER TYPE public.user_role ADD VALUE` **run as its own query** first — Postgres refuses to add and use a value in the same transaction, and the SQL Editor runs a whole script as one transaction. To match an enum column against a label that is not in the enum, compare `role::text = '...'`, never `role IN ('...')` (that casts and fails with `22P02`).
8. **Two admin checks exist on purpose.** `isAdmin` (email) gates the pages; `user_roles.role = 'admin'` authorizes RLS and the `admin-stats` Edge Function. The fork is accepted — see ROLES.md §6. Do not collapse one into the other without re-opening that decision.

---

## 15. Credential & Data-Loss Guardrails (Added 2027-01-01)

> **Incident:** a routine "hygiene" recommendation rotated the YouTube API key. The key change itself deleted nothing (playlists live in Supabase; the key only reads YouTube metadata), but the library UI silently fell back to the single default playlist — indistinguishable from catastrophic data loss — and the owner reasonably concluded the library was destroyed. Rules below exist so the next incident is (a) prevented, (b) diagnosable in one console paste, and (c) never mistaken for data loss.

### Rules

1. **Prove necessity before touching credentials.** Prefer restricting a key in place over rotating it. Rotation requires an owner-approved blast-radius list — every surface consuming the credential (dev ports, preview URLs, production, Edge Functions) — verification in **each** surface, and the old credential stays valid until every surface passes. Never retire the old credential on a curl test alone.
2. **"Data gone" is a read-path symptom until proven otherwise.** First diagnostic is always the source-of-truth row count (Supabase dashboard), then read-path context: dev-bypass mock client, RLS identity, in-memory cache, fallback defaults. Rebuild-from-scratch is the last resort and requires owner approval.
3. **Fallbacks must be loud.** Any fallback to default/seed data when a query returns empty or errors must `console.error` a verdict naming the probable causes (mock mode? RLS? empty table?). Silent fallbacks convert read failures into apparent data loss (the `getStoredPlaylists` incident pattern).
4. **No auto-delete on load paths without sign-off.** Self-healing purges that delete rows on app load require owner approval, a dry-run count in the logs before any delete, and a documented recovery path. Dead destructive code is deleted, not left armed (the never-called `purgeInvalidPlaylists` — which would have wiped UU/LL/FL playlist IDs — was removed 2027-01-01).
5. **Mock parity for catalogs.** The dev-bypass mock returns empty for unseeded tables. Any surface fed by mock-backed catalog data (playlists, videos) must either be seeded by the mock seeders or verdict-log its emptiness, so preview never masquerades as production data loss.
6. **External-integration changes get a written checklist.** Keys, quotas, referrer/API restrictions, connection strings: commit/PR must list affected surfaces, verification per surface (in the actual app contexts users run, not just curl), and rollback steps (restore prior value).
7. **Repair before rebuild.** Exhaust read-only avenues first: database rows, provider-side objects (YouTube playlists live on Google's side and survive any app-side reference loss), backups, git history. Recreating data from scratch is the final option, never the first.
