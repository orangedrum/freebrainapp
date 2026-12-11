# QA Role Coverage — Target Design

> **Purpose:** the spec for a test harness that exercises **every role with its real permissions, real data, real UI, and real onboarding** — not a menu that changes a localStorage string.
>
> **Status (2026-12-11): NOT BUILT.** The old static panel (`TestAccountsPanel` + `testAccounts.ts` + `docs/test-accounts.md`) was deleted this date: it hardcoded 7 rows as `role: "caregiver"` (retired by migration 63b), listed no B2B accounts, and drifted from the database the moment it was written. Nothing of it is reused — this file preserves the *intent* so the rebuild has a target.
>
> **Relationship to the current QA layer:** "Dev: Preview Role" stays as-is for now (see `docs/ROLES.md` §6). It is a *visual* preview. This document is the thing that replaces it when we build it.

---

## 1. Why the preview is not enough

`dev_role_override` swaps a string in localStorage. It changes **which nav renders**. It does not change:

- **Data** — RLS still sees the real account's rows, so a previewed Faculty sees their own data, not an org's residents.
- **Permissions** — a previewed Director can still click nothing, because `org_memberships` has no row for them.
- **Onboarding** — the preview lands *after* onboarding, so the flow that assigns the role is never exercised.
- **Persistence** — reload, logout, or a second tab loses it.

So "it looks right in preview" and "it works for a real user" are different claims, and only the second one ships. This is the exact divergence class called out in `AGENTS.md` §12 (Trace Before Touching).

---

## 2. The coverage matrix (the deliverable)

Every **role × journey** pair must be answerable with one action. Cells are what a real user of that role is supposed to experience.

| Journey | Platform Admin | FreeBrainer | BrainLover | Prof. Caregiver | B2B Director | B2B Faculty | B2B Trainer | Managed FB |
|---|---|---|---|---|---|---|---|---|
| Complete onboarding | — | ✅ | ✅ | ✅ (roster step) | ✅ (org setup) | ✅ (invite accept) | ✅ (invite accept) | ❌ no login |
| Land on correct default route | `/admin` | `/overview` | `/caregiver` | `/pro` | `/pro/account` | `/pro/account` | `/pro/account` | — |
| See only own data | all | own | own + linked | own + roster | own org | own org | own org | via org |
| Perform role's core action | manage platform | check in | proxy check-in | bulk invite | create org, invite faculty | proxy check-in | create video | — |
| Be denied what they must not do | — | no org data | no org data | no billing | — | no billing, no faculty mgmt | no faculty mgmt | no login |
| Survive reload / second tab | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — |

**Rule:** a row is only ✅ if it passes for a **real seeded account**, not for a previewed one.

---

## 3. Design constraints (from AGENTS.md — non-negotiable)

1. **One code path.** The harness must not fork logic. Seeded accounts go through the *same* Supabase client, RLS, and guards as production users. If a test needs an `if (isTestUser)` branch, the test is wrong, not the app.
2. **No role-preview branches in data hooks.** `dev_role_override` stays confined to `AuthContext`. The harness adds *accounts*, not *conditionals*.
3. **Seeds are migrations or an idempotent SQL script**, never hardcoded rows in TypeScript. `testAccounts.ts` was deleted precisely because a typed snapshot of a live database is a lie within a week.
4. **Test data is disposable and namespaced.** All seeded accounts use an `@example.test` domain (or a dedicated test project) so they can never be mistaken for real users, and cleanup is one ordered DELETE (public tables first, `auth.users` last — see `docs/MAINTENANCE.md` §Test-data hygiene).
5. **Onboarding must be exercised end-to-end**, because that is where the role is *written*. A harness that seeds `user_roles` directly has already skipped the step most likely to regress.

---

## 4. Build plan (deferred — not scheduled)

**Phase A — seed script (smallest useful thing)**
- Idempotent SQL that creates one account per row in §2 with the correct `user_roles`, `profiles`, `caregiver_links`, `org_memberships`, and `managed_freebrainers` rows.
- Runs in the SQL Editor; no app code changes.
- Delivers: real data behind every role, so RLS is actually testable.

**Phase B — coverage runner**
- A `docs/QA_ROLE_COVERAGE.md` checklist rendered as a runnable list (either on `/role-testing` or a script) that opens each seeded account and records pass/fail per matrix cell.
- Delivers: a repeatable regression pass before each release.

**Phase C — retire the preview**
- Once A + B exist, remove `dev_role_override` entirely and delete the "Dev: Preview Role" menu.
- Delivers: one authority mechanism instead of five (`docs/ROLES.md` §6).

**Do not start Phase A until the Pro side of §2 is real.** Faculty invites (`FacultyInvite.tsx`) do not exist yet — see `docs/PRO_B2B_PLAN.md` step 2.2. Seeding a role whose onboarding has no code path would only test the seed.

---

## 5. What exists today (so nobody rebuilds it by accident)

| Thing | Status |
|---|---|
| `TestAccountsPanel.tsx`, `testAccounts.ts` | **Deleted 2026-12-11.** Do not restore from git. |
| `docs/test-accounts.md` | **Deleted 2026-12-11.** Its two SQL lookups moved into `docs/MAINTENANCE.md`. |
| `adminAccounts` locale keys | **Deleted** from all 5 locales. |
| "Dev: Preview Role" menu | **Active**, visual-only. Intentionally kept. |
| `dev_bypass_auth` mock client | **Active**, dev-only. Separate concern (mock Supabase, not roles). |
