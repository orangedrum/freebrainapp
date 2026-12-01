# FreeBrain Role Documentation

> **Purpose:** Canonical reference for all roles, capabilities, and terminology across FreeBrain (consumer) and FreeBrain Pro (B2B). Updated 2026-12-01. AI and human reference this file continuously — keep it current.
>
> **Cross-reference:** `AGENTS.md` §13 (Pro Feature Isolation), `docs/PRO_FEATURES.md` (technical design), `docs/PRO_PHASE_PLAYBOOK.md` (build plan).

---

## 1. Terminology (fixed — do not use synonyms)

| Canonical term | Meaning | Existing table |
|---|---|---|
| **FreeBrainer** | Individual with a movement condition; self-managed account | `profiles` (user) |
| **BrainLover** | Individual caregiver supporting FreeBrainers (free tier) | `user_roles` = `brainlover` |
| **BrainLover Pro Director** | Org admin; billing, reporting, faculty management | `user_roles` = `brainlover_pro_director` |
| **BrainLover Pro Faculty** | Seat under a director; proxy check-ins, resident viewing | `user_roles` = `brainlover_pro_faculty` |
| **FreeBrainTrainer** | Movement specialist; director + video creation/monetization | `user_roles` = `freebrain_trainer` |
| **Managed FreeBrainer** | Hosted resident; NO login; profile owned by org | `managed_freebrainers` (no `auth.users`) |
| **Organization (org)** | B2B account unit; one Stripe subscription per org | `organizations` (new, migration 55) |

**Never say:** "hosted", "sub-account", "resident", "patient", "member" for these concepts. The schema uses `managed_freebrainers` and `managed_checkins`.

---

## 2. Role Hierarchy

### Tier 0 — Individual (Free)
| Role | Description |
|---|---|
| `freebrainer` | Self-managed account. Own check-ins, symptoms, community, videos. |
| `brainlover` | Supports 1+ FreeBrainers (existing caregiver flow via `caregiver_links`). |

### Tier 1 — BrainLover Pro (B2B, separate legal entity)
| Role | Description |
|---|---|
| `brainlover_pro_director` | Org admin. Full access: billing, prefs, reporting, video library, faculty management, managed FreeBrainers, PromoteKit affiliate dashboard. |
| `brainlover_pro_faculty` | "Seat" under director. Views all residents + statuses; performs proxy check-ins **with** residents (earns points). Cannot bill, manage faculty, or export reports. |
| `freebrain_trainer` | Movement specialist (PT, neuro coach). Everything director has **+** video creation with privacy toggle (private to org's FreeBrainers OR public to community for monetization/notoriety/patients). |
| `managed_freebrainer` | **Not a user.** Hosted resident with no login. Profile owned by org. Check-ins recorded via faculty proxy (`managed_checkins.checked_by`). Appears in reporting. |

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

---

## 4. Schema Mapping (existing + new)

### Existing (extend, never duplicate — AGENTS.md §13.7)
- **`managed_freebrainers`** (migrations 02, 25): `id`, `managed_by` (→ auth.users), `display_name`, `avatar_url`, `conditions`, `location`, `diagnosis_story`, `share_consent`, `favorite_movements`, `wearable_connected`, `locale`, `updated_at`, `created_at`. **Pro adds `org_id` (nullable).**
- **`managed_checkins`** (migration 02): `id`, `managed_freebrainer_id`, `checked_by` (faculty), `checkin_date`, `checkin_status`, `points_earned` (default 10), `movement_type`, `created_at`. UNIQUE(`managed_freebrainer_id`, `checkin_date`). **Pro adds `org_id` (nullable) + fixes RLS from `USING (true)` to org-scoped.**
- **`caregiver_links`** (migration 01): `caregiver_id`, `patient_id` (→ auth.users OR managed_freebrainers via trigger), `status`. **Pro adds `org_id` (nullable).**
- **`profiles`** (migration 02): `managed_by`, `is_managed`. **Pro adds `org_id` (nullable).**

### New (Pro, migrations 55+)
- `organizations` — B2B orgs, Stripe customer/subscription state
- `org_memberships` — user ↔ org with role (director|faculty|trainer)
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
| `org_memberships` | — | own membership |
| `credits_ledger` | — | org member + own rows |
| `affiliate_codes` | — | org member (director/trainer) |
| `affiliate_attributions` | — | via `affiliate_codes.org_id` |

**Rule:** New Pro tables never use `USING (true)` (AGENTS.md §13.4).

---

## 6. Points & Credits

- **`managed_checkins.points_earned`** (default 10): faculty earns points for proxy check-ins. Existing schema — Pro surfaces it in a leaderboard/report.
- **`credits_ledger`**: org-level balance (affiliate earnings, future content-view earnings). Append-only; balance = SUM.
- **Relationship:** Points = per-faculty activity metric (existing). Credits = org currency for billing/affiliate (new). They are separate concepts — do not conflate.

---

## 7. Open Decisions (documented for future reference)

1. **FreeBrainTrainer as separate role vs capability flag:** Chosen = separate role enum (`freebrain_trainer`). Reasoning: cleaner RLS + UI gating; a flag would require conditional logic scattered across components (violates AGENTS.md §1 "Role-Specific Customization via Props, Not Branches").
2. **Content viewership metric:** Views for now (enum `content_view`). Revisit later.
3. **Video hosting:** Self-hosted via Supabase Storage (MVP), path to CDN (R2/Bunny/Mux) for scale. See `docs/PRO_FEATURES.md` §Storage.
4. **Monorepo split:** Deferred to Phase 4 (post-revenue). Single repo with feature gating now.
