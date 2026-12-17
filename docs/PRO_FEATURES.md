# FreeBrain Pro — Technical Feature Description

> **Purpose:** Technical description of B2B/Pro features for review before adding to `FEATURES.md`. Source repo for extraction: `github.com/orangedrum/product-shift-site` (React + Supabase + Tailwind + Express + Stripe + Resend — fully compatible stack). Updated 2026-12-01.
>
> **Cross-reference:** `AGENTS.md` §13, `docs/ROLES.md`, `docs/PRO_B2B_PLAN.md`.

---

## 0. Source Repo Audit Summary (Phase 0 findings)

| Aspect | Source repo (`product-shift-site`) | FreeBrain target |
|---|---|---|
| Frontend | React 18 + Vite + Tailwind + react-router | ✅ Same — direct adaptation |
| Backend | Express (`backend/src/index.ts`) | ⚠️ Replace with Supabase Edge Functions (FreeBrain has no Express) |
| Auth | Magic link via `/api/auth/login` + Resend branded email | ❌ Keep FreeBrain's `signInWithOtp` — do NOT port backend auth |
| DB | Supabase (`customers`, `notifications`, `add_credits` RPC) | ✅ Same — extend with `org_id` |
| Stripe | `new Stripe(STRIPE_SECRET_KEY)` in `services.ts`; checkout/webhook in `index.ts` | ✅ Port to Edge Function |
| Referral | Custom `ref` codes + `pendingReferral` localStorage + eligibility check | ⚠️ Replace tracking with PromoteKit webhook; keep credit logic |
| Credits | `customers` table + `add_credits(user_email, amount)` RPC | ✅ Adapt to append-only `credits_ledger` |
| Gating | `RequireSubscription.tsx` checks `customers.plan_status === 'active'` | ✅ Adapt to `org_memberships` + `subscriptions` |
| Canonical URL | `getPublicUrl()` uses env var (avoids Vercel deploy URLs) | ✅ FreeBrain already has `isProdHost()` + `getOtpRedirectUrl()` |

**Key decision:** The source repo's Express backend is replaced by Supabase Edge Functions (matching FreeBrain's existing `send-push` / `send-scheduled-notifications` pattern). Auth is NOT ported — FreeBrain's Supabase Auth is the source of truth.

---

## 1. Feature: Org Management

**User story:** A facility director signs up, creates an org, adds faculty seats, and adds managed FreeBrainers (residents).

**Data flow:**
1. Director signs up → `organizations` row created + `org_memberships` row (role=`b2b_director`).
2. Director adds faculty → invite → faculty accepts → `org_memberships` row (role=`b2b_faculty`).
3. Director/faculty adds managed FreeBrainer → `managed_freebrainers` row with `org_id`.
4. Faculty proxy-checks-in resident → `managed_checkins` row with `checked_by` + `org_id`.

**Schema:** `organizations`, `org_memberships`, extended `managed_freebrainers.org_id`, extended `managed_checkins.org_id`.

**RLS:** Org membership via `org_memberships`. Faculty can read/update `managed_freebrainers` where `org_id` matches their org. Director can additionally manage `org_memberships`.

---

## 2. Feature: Stripe Billing (Pro org only)

**User story:** Director subscribes the org to a Pro plan; manages billing via Stripe customer portal; views invoices.

**Data flow:**
1. Director clicks "Subscribe" → `useStripeCheckout` hook → Edge Function `stripe-create-checkout` → Stripe Checkout Session → redirect.
2. Payment succeeds → Stripe webhook → Edge Function `stripe-webhook` → upsert `subscriptions` + `organizations.stripe_customer_id` / `stripe_subscription_id` / `subscription_status`.
3. Director clicks "Manage billing" → Edge Function `stripe-portal` → Stripe Customer Portal redirect.
4. Invoices: `stripe-webhook` on `invoice.*` events → upsert `invoices` row.

**Schema:** `organizations` (stripe_customer_id, stripe_subscription_id, subscription_status), `subscriptions`, `invoices`.

**Flexibility note (user Q2):** No fixed tiers. Products/prices live in Stripe; we mirror only `subscription_status` + metadata. Adding a new tier = create Stripe price, no schema change. Supports one-time, subscription, invoice/PO via Stripe Invoicing.

**Compliance note (user Q1):** Stripe lives ONLY in Pro. Separate Stripe account for the Pro legal entity. Free tier has zero Stripe code (PCI scope reduction).

**Isolation:** No Stripe import outside `src/features/pro/stripe/` + its Edge Function (AGENTS.md §13.6).

---

## 3. Feature: PromoteKit Affiliate (B2B only)

**User story:** A Pro org shares a referral link; when another org signs up, the referrer earns credits.

**Data flow:**
1. Director/trainer generates referral code → `affiliate_codes` row (mapped to PromoteKit referral ID).
2. Referred user clicks link → PromoteKit tracks click → `affiliate_attributions` row (via PromoteKit webhook).
3. Referred user converts (subscribes) → PromoteKit webhook → Edge Function `promotekit-webhook` → credit referrer's `credits_ledger` (reason=`affiliate`).

**Schema:** `affiliate_codes`, `affiliate_attributions`, `credits_ledger`.

**Integration method (user Q1):** Webhook-only. PromoteKit API key is **project-agnostic** — the key works for any project; you just repoint the webhook URL to FreeBrain's Edge Function. **No need to dismantle the old project.** Caveat: if the old project's webhook is still active, you'll receive foreign events — filter by campaign metadata or update the webhook URL in PromoteKit to point only at FreeBrain.

**Isolation:** Pro-only (AGENTS.md §13.1). Affiliate is B2B-only per user Q3.

---

## 4. Feature: Credits Ledger

**User story:** Org sees its credit balance (affiliate earnings, future content-view earnings) and transaction history.

**Design:** Append-only ledger (AGENTS.md §13.5). Balance = `SUM(amount)`. Never UPDATE a row.

**Schema:** `credits_ledger` (`org_id`, `user_id`, `amount`, `reason` enum `affiliate|proxy_checkin|content_view|manual_adjustment`, `reference_id`, `created_at`).

**Why append-only:** Auditability + no balance-corruption bugs. Mirrors source repo's `add_credits` RPC but as a ledger for compliance.

**Relationship to points:** `managed_checkins.points_earned` (existing) = per-faculty activity metric. `credits_ledger` = org currency. Separate concepts (see `docs/ROLES.md` §6).

---

## 5. Feature: Minimal Pro Account Area

**User story:** Director/faculty/trainer has a `/pro/account` page with: profile, billing (portal + invoices), credits (balance + history), affiliate (code + dashboard).

**Components (in `src/features/pro/`):**
- `ProAccount.tsx` (slim composition, <150 lines)
- `BillingSection.tsx` (Stripe portal link + invoice list)
- `CreditsSection.tsx` (balance + transaction history)
- `AffiliateSection.tsx` (code + PromoteKit dashboard)

**Gating:** `ProGuard` route guard (role + `subscriptions.status === 'active'`), mirroring source repo's `RequireSubscription.tsx` but org-scoped.

---

## 6. Feature: Storage (Video — deferred, schema now)

**Question (user Q6): How does Supabase play into self-hosted storage?**

**Answer:** Supabase Storage provides S3-compatible buckets with RLS policies. For Pro video:

- **MVP (now):** Supabase Storage bucket `pro-videos` with org-scoped RLS. Private videos = signed URLs (expire). Public videos = public bucket + CDN caching.
- **Scale (later):** Supabase Storage free tier is 1GB — insufficient for production video. Migrate to Cloudflare R2 (no egress fees), Bunny.net, or Mux (adaptive bitrate) while keeping the same `videos` table schema (store `storage_path` or `cdn_url`).
- **Recommendation:** Design `videos` table with a `storage_provider` enum (`supabase|r2|mux|youtube`) + `storage_path` so the provider is swappable without schema changes.

**Deferred:** Video creation UI, privacy toggle, public monetization (FreeBrainTrainer). Schema accommodates now (`videos` table, `reason: content_view` in ledger).

---

## 7. Feature: FreeBrainTrainer Video Library (deferred)

**Schema now, UI later:**
- `videos` table: `id`, `creator_user_id`, `org_id`, `title`, `description`, `storage_provider`, `storage_path`, `privacy` (`private|public`), `monetization_enabled`, `view_count`, `created_at`.
- Private = visible only to `org_id`'s managed FreeBrainers + faculty.
- Public = visible to all authenticated users; `view_count` increments → `credits_ledger` (reason=`content_view`).

**Deferred per user:** Not in 1-week MVP. Schema accommodates.

---

## 8. Feature: Proxy Check-in + Points (extends existing)

**Existing:** `managed_checkins` (migration 02) already has `checked_by`, `points_earned` (default 10), `movement_type`. RLS is `USING (true)` — **must be fixed to org-scoped** for Pro multi-tenancy.

**Pro addition:** Faculty proxy-check-in UI (faculty does movements WITH resident, records check-in). Points credit faculty. Director sees org-level points report.

**Note:** This is the "faculty earns points when they check in with residents" feature — **already in schema**, needs UI + RLS fix.

---

## 9. Env Vars & Secrets (Pro)

**Vercel (frontend, `VITE_` prefix):**
- `VITE_PRO_STRIPE_ENABLED` (feature flag)
- `VITE_PRO_AFFILIATE_ENABLED` (feature flag)
- `VITE_PRO_CONTENT_CREDITS_ENABLED` (feature flag)

**Supabase Edge Function secrets:**
- `STRIPE_SECRET_KEY` (Pro legal entity's account)
- `STRIPE_WEBHOOK_SECRET`
- `PROMOTEKIT_API_KEY`
- `PROMOTEKIT_WEBHOOK_SECRET`

---

## 10. Architecture Enforcement

`scripts/check-architecture.js` updated to:
- Detect imports from `src/features/pro/` into free/brainlover/checkin/onboarding features → fail CI.
- Detect Stripe imports outside `src/features/pro/stripe/` → fail CI.
- Detect `USING (true)` in new Pro migrations → warn/fail.

---

## 11. Admin Dashboard (ported from `product-shift-site`)

**Source:** `backend/src/admin.ts` (Express router, `ADMIN_SECRET_KEY` middleware) + `frontend/src/pages/AdminDashboard.tsx` (53KB) + `AdminHeader.tsx`.

**FreeBrain architecture:** Supabase Edge Function `admin-stats` (secret key, matches `send-push` pattern) + `user_roles` admin role for UI gating. Dashboard lives in `src/pages/admin/` (slim composition) with sections in `src/features/admin/`.

### Port map

| Source route | FreeBrain target | Priority |
|---|---|---|
| `/stats` | `admin-stats` Edge Function → `AdminStatsSection` (users by role, orgs, subs, revenue, check-ins) | **MVP (Phase 4.5)** |
| Roles documentation | **Not ported** — `docs/ROLES.md` is the single source of truth (an in-app copy was built in Phase 1.5, then removed in the 2026-12-04 audit as a duplicate) | — |
| User list | `AdminUsersSection` | **MVP (Phase 4.5)** |
| `/invite-user` | Adapt (FreeBrain invite flow + magic link) | Week 2–3 |
| `/compensate-user` | Adapt → `credits_ledger` INSERT + Resend email | Week 2–3 |
| `/refund` | Adapt → Stripe refund API | Week 2–3 |
| `/delete-users`, `/test-users` | Adapt | Week 2–3 |
| `/coupons` | Adapt (Pro discount codes) | Week 2–3 |
| `/errors/:id` | Adapt | Week 2–3 |
| `/test-email` | Adapt (Resend debug) | Week 2–3 |
| `/draft-blog-post` | Defer (content team) | Deferred |

### MVP Admin (Phase 4.5) — minimal
- **Stats:** total users by role, active orgs, subscription MRR, recent check-ins
- **Roles:** live capability matrix from `docs/ROLES.md` (user request: "see the roles documented and defined")
- **Users:** list with role, org, subscription status

---

## 12. Brain Avatar & Animations (engagement layer)

**Research conclusion:** No existing library has brain avatars. Closest (DiceBear, Bean Heads, picto, bot-avatars) are faces/robots/characters. **Build custom `BrainAvatar.tsx` SVG component.**

### BrainAvatar design spec
```tsx
<BrainAvatar
  state="awake" | "sleeping"
  accessories={["glasses", "hat", "bowtie"]}  // composable SVG <g> layers
  size={64}
  color="hsl(var(--primary))"                 // HSL token, never hardcoded
/>
```
- **Floating:** CSS `@keyframes float` (zero dependency)
- **Awake vs sleeping:** SVG eye state swap (open circles vs closed curves) + optional "Zzz"
- **Accessories:** SVG layers toggled by props
- Bundle: ~3–5KB SVG

### SVG asset inventory (manual #6 — designer deliverable, defined 2026-12-16)

14 assets, one layer per file, kebab-case. Drop them in `design/brain-avatar/`;
integration converts each file to an inline `<g>` layer inside `BrainAvatar.tsx`.

| # | File | Layer |
|---|---|---|
| 1 | `brain-base.svg` | Brain silhouette + fold lines (replaces the placeholder ellipse) |
| 2 | `face-awake-eyes.svg` | Two open eyes (awake) |
| 3 | `face-awake-mouth.svg` | Smile (awake) |
| 4 | `face-sleep-eyes.svg` | Closed-eye curves (sleeping) |
| 5 | `face-sleep-mouth.svg` | Small o mouth (sleeping) |
| 6 | `face-sleep-zzz.svg` | Zzz, vector paths (sleeping) |
| 7 | `acc-glasses-round.svg` | Accessory |
| 8 | `acc-glasses-square.svg` | Accessory |
| 9 | `acc-cap.svg` | Accessory |
| 10 | `acc-beanie.svg` | Accessory |
| 11 | `acc-bowtie.svg` | Accessory |
| 12 | `acc-headphones.svg` | Accessory |
| 13 | `acc-party-hat.svg` | Accessory |
| 14 | `acc-crown.svg` | Accessory |

Accessory slots are swappable — the filename minus `acc-` becomes the
`accessories={["glasses-round", …]}` prop value.

**Formatting contract (hard rules):**
1. `viewBox="0 0 128 128"` on every file; each layer drawn in its FINAL
   position on this shared canvas (paste-in-place overlay). Landmarks: body
   center ~(64, 62), eyes ~y58 at x48/x80, mouth ~y74–76, crown zone y≈16–40.
2. Root: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">` —
   no `width`/`height`, no `<style>`, no `<defs>`/`<use>` (id collisions when
   several avatars render on one page), no external references.
3. **HSL tokens only — no hex, no named colors** (files are inlined into JSX,
   so CSS custom properties resolve). Allowed: `hsl(var(--brand-pink))`,
   `hsl(var(--brand-accent))`, `hsl(var(--brand-primary))`,
   `hsl(var(--brand-primary-hover))`, `hsl(var(--foreground))`,
   `hsl(var(--muted-foreground))`, `hsl(var(--gold))`.
4. No fonts: any text (Zzz) must be outlined to paths.
5. No animation inside files (float = `.fb-float` CSS; springs = Motion).
6. Pure vector: no `<image>`, no base64 raster, no blur filters (mid-tier
   phone perf criterion).
7. Strokes: `stroke-width="3"`, `stroke-linecap="round"` (matches the
   placeholder at this canvas size).
8. Budget: ≤ ~500B per file, ~5KB total — strip editor metadata
   (comments, `<desc>`, `sodipodi`, editor namespaces).
9. No `<title>`/`<desc>` — accessibility is handled by the component wrapper.

### Animation stack
| Library | Bundle | Use |
|---|---|---|
| **Motion hybrid** (framer-motion) | 23KB | Enter/exit, layout, bouncy springs, gestures |
| **react-confetti** | ~5KB | Streak/milestone celebrations |
| **CSS/Tailwind** | 0KB | Floating, hover, micro-transitions |
| **Total** | **~28KB gzipped** | Duolingo-quality feel |

**Rejected:** Lottie (58KB), Rive (100KB), GSAP (71KB) — overkill for "floating + sleeping/awake".

### Duolingo-style mapping
- Floating/hovering brain → CSS `@keyframes` (0KB)
- Sleeping/awake → SVG state swap (BrainAvatar, ~3KB)
- Streak celebration → `react-confetti` + Motion spring
- Bouncy transitions → Motion `spring` physics
- Progress/milestone → Motion `layout` animations

**Placement:** `src/components/shared/BrainAvatar.tsx` (cross-role shared) + `src/hooks/useCelebration.ts` (confetti helper). Deferred to Phase 6 (weeks 2–3).
