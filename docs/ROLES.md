# FreeBrain Role Documentation

> **Purpose:** Canonical reference for all roles, capabilities, and terminology across FreeBrain (consumer) and FreeBrain Pro (B2B). Updated 2026-12-11. AI and human reference this file continuously — keep it current.
>
> **Cross-reference:** `AGENTS.md` §13 (Pro Feature Isolation), `docs/PRO_FEATURES.md` (technical design), `docs/PRO_B2B_PLAN.md` (build plan).
>
> **Rule of this file:** every role that exists in the database must appear here, and every string shown to a user for a role must match the `roles.*` namespace in `src/locales/*.json`. If you add a role, you add it here *and* to all 5 locale files in the same change.

---

## 1. Terminology (fixed — do not use synonyms)

| Canonical term | Meaning | Stored as |
|---|---|---|
| **Platform Admin** | FreeBrain owner; runs the platform and the B2B line | `user_roles` = `admin` + `isAdmin` email gate |
| **FreeBrainer** | Individual with a movement condition; self-managed account | `user_roles` = `freebrainer` |
| **BrainLover** | Individual caregiver supporting FreeBrainers (free tier) | `user_roles` = `brainlover` |
| **Professional Caregiver** | BrainLover who runs a facility roster (consumer feature) | `user_roles` = `pro` |
| **B2B Director** | Org admin; billing, reporting, faculty management | `user_roles` + `org_memberships` = `b2b_director` |
| **B2B Faculty** | Seat under a director; proxy check-ins, resident viewing | `user_roles` + `org_memberships` = `b2b_faculty` |
| **B2B Trainer** | Movement specialist; director + video creation/monetization | `user_roles` + `org_memberships` = `b2b_trainer` |
| **Managed FreeBrainer** | Hosted resident; NO login; profile owned by org | `managed_freebrainers` (no `auth.users`) |
| **Organization (org)** | B2B account unit; one Stripe subscription per org | `organizations` (migration 55) |

**Never say:** "hosted", "sub-account", "resident", "patient", "member" for these concepts. The schema uses `managed_freebrainers` and `managed_checkins`.

**Never say "Pro" alone.** It is overloaded three ways and has been the source of repeated confusion:

| Word | Means | Where |
|---|---|---|
| **Pro** (product name) | The B2B tier itself | `/pro/account`, `src/features/pro/` |
| **Professional Caregiver** (role `pro`) | Consumer role — a BrainLover running a facility roster | `/pro`, `profiles.caregiver_type = 'professional'` |
| **B2B \*** (roles `b2b_*`) | The three org roles | `/pro/account` |

The legacy `pro` role is a **consumer** role. It is *not* a B2B role and *not* a premium tier — `ProGuard.PRO_ROLES` excludes it, and no billing or feature flag has ever read it. It survives only for routing (nav item, default route, post-onboarding redirect) until the roster feature migrates to `caregiver_type`.

### Role tags (NOT roles)

These are attributes, not authorization. They never grant access and must not be added to `user_roles`.

| Tag | Meaning | Stored as |
|---|---|---|
| **Parent** (BrainLover) | Parent/guardian of a FreeBrainer — required by law for minors | `profiles.caregiver_type = 'parent'` |
| **Child** (FreeBrainer) | Under-18 account; flow requires an invited parent + consent | `StepAgeGate purpose="child"` → `brainlover_invites` |
| **Personal / Professional** | How a BrainLover relates to the people they support | `profiles.caregiver_type` |
| **Manage / Independent** | Whether the BrainLover acts *for* the FreeBrainer or alongside | `caregiver_links.management_mode` (migration 23) |
| **Age verified** | User cleared the age gate during onboarding | `profiles.age_verified` (migration 48) |
| **Child birth year** | Carried on the parent invite, never persisted to `profiles` | `brainlover_invites.child_birth_year` (migration 50) |

The direction reverses freely: an under-18 FreeBrainer may have a parent BrainLover, *and* a FreeBrainer parent may have an adult child BrainLover. `caregiver_type` + `management_mode` capture both without a new role.

---

## 2. Role Hierarchy

### Tier 0 — Platform
| Role | Description |
|---|---|
| `admin` | Platform Admin. `/admin` (production management) and `/role-testing` (QA). Grants RLS bypass on consumer tables and authorizes the `admin-stats` Edge Function. |

### Tier 1 — Individual (Free)
| Role | Description |
|---|---|
| `freebrainer` | Self-managed account. Own check-ins, symptoms, community, videos. |
| `brainlover` | Supports 1+ FreeBrainers (existing caregiver flow via `caregiver_links`). |

### Tier 2 — Professional (Free, consumer)
| Role | Description |
|---|---|
| `pro` | Professional Caregiver. Facility roster, bulk invite, sub-account management at `/pro`. Retire when roster moves to `caregiver_type`. |

### Tier 3 — FreeBrain Pro (B2B, separate legal entity)
| Role | Description |
|---|---|
| `b2b_director` | Org admin. Full access: billing, prefs, reporting, video library, faculty management, managed FreeBrainers, PromoteKit affiliate dashboard. |
| `b2b_faculty` | "Seat" under director. Views all residents + statuses; performs proxy check-ins **with** residents (earns points). Cannot bill, manage faculty, or export reports. |
| `b2b_trainer` | Movement specialist (PT, neuro coach). Everything director has **+** video creation with privacy toggle (private to org's FreeBrainers OR public to community for monetization/notoriety/patients). |
| `managed_freebrainer` | **Not a user.** Hosted resident with no login. Profile owned by org. Check-ins recorded via faculty proxy (`managed_checkins.checked_by`). Appears in reporting. |

### Retired / legacy values

| Value | Status | Notes |
|---|---|---|
| `caregiver` | **Retired (migration 63b)** | Original token for BrainLover (`4a947e1`); replaced by `brainlover` (`3fadc6b`). Read paths still accept it as an alias; no code writes it. |
| `user` | **Legacy rows only** | Never written by current code. Locale key exists as the fallback label for unknown roles. |
| `brainlover_pro_director` / `brainlover_pro_faculty` / `freebrain_trainer` | **Renamed (migrations 63a/63b)** | Now `b2b_director` / `b2b_faculty` / `b2b_trainer`. Old literals must not reappear in code or docs. |

---

## 3. Capability Matrix

| Capability | Director | Faculty | Trainer | Managed FB |
|---|---|---|---|---|
| View all residents + statuses | ✅ | ✅ | ✅ | — |
| Proxy check-in (earn points) | ✅ | ✅ | ✅ | — |
| Own account login | ✅ | ✅ | ✅ | ❌ (hosted) |
| Billing / invoices (Stripe) | ✅ | ❌ | ✅ | — |
| Account preferences | ✅ | ❌ | ✅ | — |
| Add/remove faculty | ✅ | ❌ | ✅ | — |
| Add/remove managed FreeBrainers | ✅ | ✅ | ✅ | — |
| Edit managed FreeBrainer profile | ✅ | ✅ | ✅ | — |
| Video library management | ✅ | View only | ✅ + create | — |
| Create public videos (monetize) | ❌ | ❌ | ✅ | — |
| FreeBrainer reporting export | ✅ | ❌ | ✅ | — |
| PromoteKit affiliate dashboard | ✅ | ❌ | ✅ | — |
| View credits balance/ledger | ✅ | Own only | ✅ | — |

Platform Admin holds **every** capability above across **all** orgs, plus consumer-table administration. It is not an org role and never appears in `org_memberships`.

---

## 4. Schema Mapping (existing + new)

### Existing (extend, never duplicate — AGENTS.md §13.7)
- **`user_roles`** (⚠️ **no `CREATE TABLE` migration exists** — created outside the repo): `user_id`, `role`, where `role` is the **PostgreSQL enum `user_role`** (also created outside migrations). Unique on `(user_id, role)` — **a user may hold several roles at once.** All reads must accept an array, never `.maybeSingle()`.
  - Because `role` is an enum, any **new** role value requires an `ALTER TYPE public.user_role ADD VALUE` **run as its own query** before code can write it (Postgres will not let a value be added and used in the same transaction). Migration `63a`/`63b` is the worked example.
  - Comparing an enum column against a label that is *not* in the enum fails with `22P02 invalid input value for enum user_role`. Compare with `role::text = '...'` instead.
  - Never assume a type or column exists because a migration *reads* it — grep for `CREATE`, not just the name.
- **`managed_freebrainers`** (migrations 02, 25): `id`, `managed_by` (→ auth.users), `display_name`, `avatar_url`, `conditions`, `location`, `diagnosis_story`, `share_consent`, `favorite_movements`, `wearable_connected`, `locale`, `updated_at`, `created_at`. **Pro adds `org_id` (nullable).**
- **`managed_checkins`** (migration 02): `id`, `managed_freebrainer_id`, `checked_by` (faculty), `checkin_date`, `checkin_status`, `points_earned` (default 10), `movement_type`, `created_at`. UNIQUE(`managed_freebrainer_id`, `checkin_date`). **Pro adds `org_id` (nullable) + fixes RLS from `USING (true)` to org-scoped.**
- **`caregiver_links`** (migration 01): `caregiver_id`, `patient_id` (→ auth.users OR managed_freebrainers via trigger), `status`. **Pro adds `org_id` (nullable)** and `management_mode` (migration 23).
- **`profiles`** (migration 02): `managed_by`, `is_managed`, `caregiver_type`, `age_verified` (migration 48).

### New (Pro, migrations 55+)
- `organizations` — B2B orgs, Stripe customer/subscription state
- `org_memberships` — user ↔ org with role CHECK `('b2b_director','b2b_faculty','b2b_trainer')` (migrations 63a/63b)
- `subscriptions` — Stripe subscription mirror (source of truth = Stripe)
- `invoices` — invoice records
- `credits_ledger` — append-only: `org_id`, `user_id`, `amount`, `reason` (`affiliate|proxy_checkin|content_view|manual_adjustment`), `reference_id`, `created_at`
- `affiliate_codes` — PromoteKit referral codes per org/user
- `affiliate_attributions` — click → signup → conversion tracking

---

## 5. RLS Policy Summary

| Table | Personal (free) | Pro (org) |
|---|---|---|
| `managed_freebrainers` | `managed_by = auth.uid()` | `org_id IN (SELECT org_id FROM org_memberships WHERE user_id = auth.uid())` |
| `managed_checkins` | *(currently `USING (true)` — fix)* | org-scoped via `managed_freebrainers.org_id` |
| `caregiver_links` | *(currently `USING (true)` — fix)* | org-scoped |
| `organizations` | — | member of org |
| `org_memberships` | — | own membership; INSERT via `is_org_director()` |
| `credits_ledger` | — | org member + own rows |
| `affiliate_codes` | — | org member (director/trainer) |
| `affiliate_attributions` | — | via `affiliate_codes.org_id` |

**Rule:** New Pro tables never use `USING (true)` (AGENTS.md §13.4).

**Rule:** `org_memberships.role` literals live in **four** places — the CHECK constraint, the `is_org_director()` SECURITY DEFINER function, the "Users can join orgs" INSERT policy, and `ProGuard.PRO_ROLES`. Renaming a role means updating all four (migrations 63a/63b are the worked example).

---

## 6. Authority Model — five separate mechanisms

The docs previously described two of these. All five exist today and they are **not** interchangeable.

| # | Mechanism | Stored | Gates |
|---|---|---|---|
| **A** | `user_roles.role` | DB, multi-row | `userRole` → nav, default route, guards; ~25 RLS policies; `admin-stats` Edge Function |
| **B** | `org_memberships.role` | DB, CHECK-constrained | All Pro data scoping via `org_id` |
| **C** | `isAdmin` = `email === "jeankaluza@gmail.com"` | Hardcoded, `AuthContext.tsx` | `/admin`, `/role-testing`, admin sidebar, ProGuard bypass |
| **D** | `dev_role_override` | localStorage | **QA only.** Overrides `userRole` for an admin; sets `isTestingMode` |
| **E** | `dev_bypass_auth` | localStorage | **QA only.** Mock user `dev-user-id` + mock Supabase client |

**Known fork (accepted by decision 2026-12-11):** `/admin` renders on **C** while `admin-stats` authorizes on **A**. The two can diverge: lose the `admin` row and the page renders but every stat reports "Partial data"; gain the row and the Edge Function lets you through while the page says access required. We keep the fork deliberately — do not "fix" it without re-opening that decision.

**Multi-role resolution (decision 2026-12-11, extended 2026-12-16):** when an account holds several `user_roles` rows, precedence is `admin` > `b2b_*` > first row — `AuthContext` applies exactly this order. `admin` **always wins**: an owner-admin who also holds `b2b_director` gets **admin** navigation, not director navigation, even though both rows exist. The 2026-12-16 extension: with no `admin` row, a Pro seat beats legacy/default rows. Reason — a new signup receives a trigger-created `user` row (the trigger lives outside migrations, like the table itself, §9.7), and resolving `roleData[0]` left an accepted faculty as `user`, so `ProGuard` bounced them out of `/pro/account/welcome` immediately after accept. Precedence decides which *held* role is resolved; it never grants authority the account does not have.

This is deliberate and is *not* to be "fixed" by reordering the resolution. Two reasons:
1. The `admin` identity drives ~25 RLS policies. Letting a secondary role win the nav while RLS still answers to `admin` creates the exact "UI says one thing, data says another" split this file exists to prevent.
2. **Seeing another role's view is the QA layer's job, not the resolver's.** That is what **"Dev: Preview Role"** (`dev_role_override`) is for, and the roadmap for making it show *real data and onboarding* rather than just nav — seeded accounts, not overrides — is `docs/QA_ROLE_COVERAGE.md`. Do not build mock-data logic into `AuthContext`.

If a future need arises for "admin sees director nav", the answer is a **separate resolved role for display** (e.g. a `displayRole` alongside `userRole`), never a change to which role wins authorization.

**Role preview (D) is a preview, not a permission change.** The sidebar menu labelled **"Dev: Preview Role"** changes a localStorage string so an admin can *see* each role's view. It never grants real authority, and it does not write to the database. Data fidelity of the preview is a known limitation — build real test accounts for anything beyond a visual check.

---

## 7. Points & Credits

- **`managed_checkins.points_earned`** (default 10): faculty earns points for proxy check-ins. Existing schema — Pro surfaces it in a leaderboard/report.
- **`credits_ledger`**: org-level balance (affiliate earnings, future content-view earnings). Append-only; balance = SUM.
- **Relationship:** Points = per-faculty activity metric (existing). Credits = org currency for billing/affiliate (new). They are separate concepts — do not conflate.

---

## 8. Route ↔ Guard Map

| Route | Guard | Notes |
|---|---|---|
| `/overview`, `/caregiver`, `/profile`, … | `ProtectedRoute` | Any authenticated user |
| `/pro` | `ProtectedRoute` | **Legacy** Professional Caregiver dashboard — consumer feature, deliberately not ProGuard'd |
| `/pro/account` | `ProGuard` | Requires `b2b_*` **or** Platform Admin (mounted 2026-12-11) |
| `/pro/account/setup` | `ProtectedRoute` | **Not** ProGuard'd — a first-time director has no `b2b_*` role yet; `OrgCreation` is what creates it |
| `/admin` | `isAdmin` (email) | Platform Admin — production management |
| `/role-testing` | `isAdmin` (email) | Platform Admin — QA only; never merge with `/admin` |

---

## 9. Open Decisions (documented for future reference)

1. **B2B Trainer as separate role vs capability flag:** Chosen = separate role (`b2b_trainer`). Reasoning: cleaner RLS + UI gating; a flag would require conditional logic scattered across components (violates AGENTS.md §1 "Role-Specific Customization via Props, Not Branches").
2. **Content viewership metric:** Views for now (enum `content_view`). Revisit later.
3. **Video hosting:** Self-hosted via Supabase Storage (MVP), path to CDN (R2/Bunny/Mux) for scale. See `docs/PRO_FEATURES.md` §Storage.
4. **Monorepo split:** Deferred to Phase 4 (post-revenue). Single repo with feature gating now.
5. **`pro` role retirement:** Kept 2026-12-11 with the label "Professional Caregiver". Retire in one dedicated pass once `AuthContext` carries `caregiver_type` — until then the roster components (`ProRosterTable`, `ProBulkInvitePanel`, …) still need an anchor, and Phase 2.4 extends them.
6. **Admin authority fork (C vs A):** Kept as-is — see §6.
7. **Schema drift: three things have no migration of their own.** `user_roles` has no `CREATE TABLE`, its `role` column's type **`user_role` is an enum created outside migrations**, and `profiles.caregiver_type` is live in the DB with `grep -r caregiver_type supabase/` returning nothing. All three were added via the Dashboard. Needs a back-fill migration to restore reproducibility — otherwise a fresh environment cannot be built from the repo alone, and adding a role silently requires a manual `ALTER TYPE ... ADD VALUE`.
   *Correction 2026-12-11:* an earlier revision of this file claimed `user_roles.role` was `TEXT` with no constraint. That was inferred from grepping migrations for `CREATE TYPE` — wrong, because the type isn't in the migrations. The enum surfaced as a hard failure when migration 63b tried to rewrite role values.
8. **A minor's `child_birth_year` is never copied to `profiles`.** After onboarding, "this FreeBrainer is a minor" is not persisted. Required by law for the under-18 flow — needs a follow-up.
9. **`FacultyInvite.tsx` was never built.** `PRO_B2B_PLAN` step 2.2 has no code path, so there is currently no way to create a `b2b_faculty` membership. Blocking item for the QA role-coverage harness (`docs/QA_ROLE_COVERAGE.md` §4).
