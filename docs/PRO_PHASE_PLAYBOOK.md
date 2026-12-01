# FreeBrain Pro — Phase Playbook (Manual vs AI)

> **Purpose:** Step-by-step build plan with explicit split between what **you do manually** and what **AI executes**. Timeline: **1-week MVP** (Phases 0–5), **3-week refinement** (Phase 6 + UX). Updated 2026-12-01.
>
> **Cross-reference:** `AGENTS.md` §13, `docs/ROLES.md`, `docs/PRO_FEATURES.md`.

---

## Phase 0 — Discovery & Audit (Days 1–2)

**Goal:** Confirm source-repo code is extractable and map every integration point.

### Manual (you)
1. Provide access to `product-shift-site` (already have: `github.com/orangedrum/product-shift-site` — AI can read via GitHub API; no action needed unless private).
2. Answer: Does PromoteKit use a JS SDK or webhook-only? (You said webhook-only — confirm no script tag in source.)
3. Answer: Does the source repo's Stripe use Checkout Sessions or Payment Links? (AI will determine from `backend/src/index.ts`.)

### AI prompt
> "Audit `github.com/orangedrum/product-shift-site` for Stripe checkout/webhook routes and PromoteKit integration. Produce a compatibility matrix (stack, auth, DB, styling) and an extraction plan per feature (Stripe, credits, referral). Identify what's ported vs rewritten."

**Verification:** Compatibility matrix exists; extraction plan identifies: port Stripe (adapt), port credits (adapt), replace referral tracking with PromoteKit, do NOT port Express auth.

**Rollback:** None (read-only audit).

---

## Phase 1 — Architecture Scaffolding (Day 3)

**Goal:** Feature flags, ProGuard, architecture-check enforcement. No user-facing change.

### Manual (you)
1. Set Vercel env vars: `VITE_PRO_STRIPE_ENABLED=false`, `VITE_PRO_AFFILIATE_ENABLED=false`, `VITE_PRO_CONTENT_CREDITS_ENABLED=false`.
2. Review `scripts/check-architecture.js` changes.

### AI prompt
> "Create `src/lib/featureFlags.ts` with `PRO_FEATURES` object (env-driven, OFF by default). Create `src/components/auth/ProGuard.tsx` (role + subscription check). Update `scripts/check-architecture.js` to fail on: imports from `src/features/pro/` into free features, Stripe imports outside `src/features/pro/stripe/`, `USING (true)` in new Pro migrations. Run `node scripts/check-architecture.js` to verify."

**Verification:** `node scripts/check-architecture.js` passes; `tsc --noEmit` clean; free-tier bundle unchanged.

**Rollback:** Delete `featureFlags.ts` + `ProGuard.tsx`; revert `check-architecture.js`.

---

## Phase 2 — Database Migrations (Day 3–4)

**Goal:** Org + membership + credits + affiliate schema. **Run manually, one statement per paste** (your preference).

### Manual (you)
Run each migration in Supabase SQL editor, ONE AT A TIME (editor shows only last result set):

1. `55_organizations.sql`
2. `56_org_memberships.sql`
3. `57_subscriptions.sql`
4. `58_invoices.sql`
5. `59_credits_ledger.sql`
6. `60_affiliate_codes.sql`
7. `61_affiliate_attributions.sql`
8. `62_pro_org_scoping.sql` (adds `org_id` to `managed_freebrainers`, `managed_checkins`, `caregiver_links`, `profiles`; fixes `managed_checkins` RLS from `USING (true)` to org-scoped)

After each: run `select * from <table> limit 1;` to confirm.

### AI prompt
> "Generate migrations 55–62 per `docs/PRO_FEATURES.md` §Schema and `docs/ROLES.md` §4. Each migration: additive-only, RLS enabled, org-scoped policies (never `USING (true)`), `org_id` nullable on existing tables. Provide each as a separate SQL file with a single statement per block where possible."

**Verification:** All 8 migrations apply cleanly; `org_id` present on 4 existing tables; `managed_checkins` RLS no longer `USING (true)`.

**Rollback:** Each migration has `DROP TABLE IF EXISTS` / `ALTER TABLE ... DROP COLUMN IF EXISTS` — run in reverse order.

---

## Phase 3 — Code Extraction (Days 4–6)

**Goal:** Adapt source-repo Stripe + credits into `src/features/pro/`. **Copy, adapt, never move** (AGENTS.md §13.10).

### Manual (you)
1. Review each extracted file for hardcoded source-repo URLs/secrets (strip before merge).
2. Provide Stripe test keys when ready (Phase 4).

### AI prompt (one per feature)

**Stripe:**
> "Port Stripe checkout/portal/webhook from `product-shift-site/backend/src/index.ts` + `services.ts` into FreeBrain: `src/features/pro/stripe/useStripeCheckout.ts`, `src/features/pro/stripe/useStripePortal.ts`, and Supabase Edge Functions `stripe-create-checkout`, `stripe-portal`, `stripe-webhook`. Replace Express routes with Edge Functions. Replace source auth with FreeBrain's `useAuth()`. Replace `customers.plan_status` with `subscriptions.status` + `org_memberships`. Use FreeBrain's HSL tokens + shadcn components. Do NOT port Express auth middleware."

**Credits:**
> "Adapt source repo's `add_credits` RPC + `customers` credits into FreeBrain's append-only `credits_ledger`: `src/features/pro/credits/useCredits.ts` (hook) + `CreditsSection.tsx`. Balance = SUM of ledger. Never UPDATE ledger rows."

**Affiliate (PromoteKit):**
> "Create PromoteKit webhook Edge Function `promotekit-webhook` that: verifies signature, upserts `affiliate_attributions`, and on conversion credits `credits_ledger` (reason=`affiliate`) idempotently (unique constraint on `reference_id`). Create `src/features/pro/affiliate/AffiliateSection.tsx` + `useAffiliateCode.ts`. Replace source repo's custom `ref` tracking with PromoteKit."

**Verification:** `tsc --noEmit` clean; `npm run build` clean; architecture check passes; no Stripe import outside `src/features/pro/stripe/`.

**Rollback:** Delete `src/features/pro/stripe/`, `src/features/pro/credits/`, `src/features/pro/affiliate/`, and the 3 Edge Functions.

---

## Phase 4 — Integration Wiring (Days 6–7)

**Goal:** Auth gating, routes, Stripe/PromoteKit dashboard setup, env secrets.

### Manual (you)
1. **Stripe dashboard:** Create Pro legal entity's Stripe account. Create products/prices (flexible — any tiers). Configure webhook endpoint → `https://<project>.supabase.co/functions/v1/stripe-webhook`. Copy `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET`.
2. **PromoteKit dashboard:** Create campaign. Configure webhook URL → `https://<project>.supabase.co/functions/v1/promotekit-webhook`. Copy `PROMOTEKIT_API_KEY` + `PROMOTEKIT_WEBHOOK_SECRET`. (API key is project-agnostic — reuse existing key; just repoint webhook.)
3. **Supabase secrets:** `supabase secrets set STRIPE_SECRET_KEY=... STRIPE_WEBHOOK_SECRET=... PROMOTEKIT_API_KEY=... PROMOTEKIT_WEBHOOK_SECRET=...`
4. **Deploy Edge Functions:** Paste each function into Supabase Dashboard (git cannot deploy functions).

### AI prompt
> "Wire Pro routes into the router with `ProGuard`. Create `src/pages/ProAccount.tsx` (slim composition) with `BillingSection`, `CreditsSection`, `AffiliateSection`. Add Pro nav items gated by `PRO_FEATURES` + role. Ensure `getOtpRedirectUrl()` covers the Pro origin. Update `src/types/supabase.ts` with new tables."

**Verification:** Log in as test Pro director → `/pro/account` renders; Stripe checkout opens; webhook updates `subscriptions`; PromoteKit test event credits ledger.

**Rollback:** Remove Pro routes; unset Supabase secrets; disable webhook endpoints.

---

## Phase 4.5 — Minimal Admin Dashboard (Days 7–8)

**Goal:** You can operate the business during MVP testing — see roles, users, orgs, subscriptions, revenue.

### Manual (you)
1. Set Supabase secret: `supabase secrets set ADMIN_SECRET_KEY=<your-secret>`
2. Deploy Edge Function `admin-stats` (paste into Supabase Dashboard).
3. Create `user_roles` row with `role = 'admin'` for your account.

### AI prompt
> "Create `src/pages/admin/AdminDashboard.tsx` (slim composition <150 lines) with sections: `AdminStatsSection` (users by role, active orgs, MRR, recent check-ins), `AdminRolesSection` (renders `docs/ROLES.md` capability matrix live), `AdminUsersSection` (list with role/org/subscription). Gate behind `user_roles` admin role. Create Supabase Edge Function `admin-stats` (secret key auth, matches `send-push` pattern) querying `user_roles`, `organizations`, `subscriptions`, `profiles`, `daily_checkins`. Adapt from `product-shift-site/backend/src/admin.ts` `/stats` route."

**Verification:** Log in as admin → `/admin` renders stats + roles + users. Non-admin blocked.

**Rollback:** Remove `/admin` route; unset `ADMIN_SECRET_KEY`.

---

## Phase 5 — Testing (Days 7–9)

**Goal:** Prove full flow works + free tier unbroken.

### Manual (you)
1. Create test Pro org + director + faculty users.
2. Run through: signup → checkout → subscription active → portal → cancel → webhook → canceled.
3. Test PromoteKit: referral link → click → signup → conversion → credit appears.
4. **Compliance check:** Browser network tab — verify zero Stripe calls for free-tier users.
5. **RLS test:** Create second org → verify cross-org data is invisible.

### AI prompt
> "Add Pro tables to the dev-bypass mock Supabase client's table map (so dev-bypass works without 400 errors). Write integration test: director subscribes → `subscriptions.status` active → faculty can read `managed_freebrainers` in org → second org's data invisible. Verify `credits_ledger` idempotency (same webhook twice = one credit)."

**Verification:** Full flow passes; free tier unchanged (architecture check + bundle analysis); RLS blocks cross-org; webhook idempotent.

**Rollback:** Feature flags stay OFF in prod.

---

## Phase 6 — Rollout + Refinement (Days 9–30)

**Goal:** Enable for real, then perfect UX/onboarding/user testing + **full admin + brain avatar + animations** (3-week refinement window).

### Manual (you)
1. Enable `VITE_PRO_STRIPE_ENABLED=true` (staging branch domain first).
2. Enable for one real test Pro org.
3. Monitor Stripe + PromoteKit dashboards, Supabase logs.
4. Full rollout once stable.
5. UX refinement, onboarding, user testing (per 3-week window).

### AI prompts (refinement)

**Full admin (port remaining routes):**
> "Port remaining `product-shift-site/backend/src/admin.ts` routes to FreeBrain Edge Functions: `/invite-user` (adapt FreeBrain invite flow), `/compensate-user` (credits_ledger INSERT + Resend), `/refund` (Stripe refund API), `/delete-users`, `/coupons`, `/errors/:id`, `/test-email`. Add corresponding admin sections."

**Brain avatar:**
> "Create `src/components/shared/BrainAvatar.tsx` — custom SVG cartoon brain with `state: 'awake'|'sleeping'` (eye state swap + optional Zzz), `accessories: string[]` (composable SVG `<g>` layers: glasses, hat, bowtie), `size`, `color: string` (HSL token). CSS `@keyframes float` for hovering. Bundle target: ~3–5KB. No hardcoded colors — use HSL tokens."

**Animations:**
> "Install `motion` (hybrid build) + `react-confetti`. Create `src/hooks/useCelebration.ts` (confetti helper for streak/milestone). Add bouncy `spring` transitions to Pro account sections, check-in flow, and BrainAvatar state changes. Total bundle impact target: ~28KB gzipped."

**Pro onboarding:**
> "Add Pro onboarding flow (org creation → faculty invite → managed FreeBrainer add → subscribe). Implement content-view credits (reason=`content_view`) when metric confirmed."

**Verification:** Zero webhook failures; credits accurate; BrainAvatar renders in dashboard; celebrations fire on streak milestones; user-testing feedback addressed.

**Rollback:** Set feature flags back to `false`.

---

## Timeline Summary (updated)

| Phase | Days | Owner |
|---|---|---|
| 0 — Discovery | 1–2 | AI (audit) + you (answers) |
| 1 — Scaffolding | 3 | AI + you (env vars) |
| 2 — Migrations | 3–4 | AI (generate) + you (run SQL) |
| 3 — Extraction | 4–6 | AI (port) + you (review) |
| 4 — Wiring | 6–7 | AI (code) + you (dashboards/secrets) |
| **4.5 — Minimal Admin** | **7–8** | AI (code) + you (secrets/role) |
| 5 — Testing | 8–9 | AI (tests) + you (real user) |
| **MVP ship** | **~9** | — |
| 6 — Refinement (full admin, brain avatar, animations, UX) | 9–30 | Both |

---

## Timeline Summary

| Phase | Days | Owner |
|---|---|---|
| 0 — Discovery | 1–2 | AI (audit) + you (answers) |
| 1 — Scaffolding | 3 | AI + you (env vars) |
| 2 — Migrations | 3–4 | AI (generate) + you (run SQL) |
| 3 — Extraction | 4–6 | AI (port) + you (review) |
| 4 — Wiring | 6–7 | AI (code) + you (dashboards/secrets) |
| 5 — Testing | 7–9 | AI (tests) + you (real user) |
| **MVP ship** | **~9** | — |
| 6 — Refinement | 9–30 | Both |

---

## Risk Register (from Phase 0)

| Risk | Mitigation |
|---|---|
| Source repo Express ≠ FreeBrain Edge Functions | Replace Express with Edge Functions (documented in Phase 3) |
| Source auth ≠ FreeBrain auth | Do NOT port auth; rebuild gating on FreeBrain `useAuth()` |
| PromoteKit old-project webhook conflict | Repoint webhook URL; filter by campaign metadata |
| Stripe flexible tiers | Products/prices in Stripe; mirror only status + metadata |
| `managed_checkins` RLS `USING (true)` | Migration 62 fixes to org-scoped |
| Free tier regression | Feature flags OFF + architecture check + bundle analysis |
