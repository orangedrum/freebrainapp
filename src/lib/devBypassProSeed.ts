/**
 * devBypassProSeed — FreeBrain Pro preview data for dev-bypass mode.
 *
 * Admin "Dev: Preview Role" → b2b_director used to land on "You don't have an
 * organization yet", because only the CONSUMER sub-account set was ever seeded
 * (`devBypass.ts`). One idempotent seed gives the preview a complete Pro
 * screen: org + director membership + 2 residents + check-ins (one today so a
 * status badge reads "Checked in today", one yesterday so points ≠ today) —
 * list, badges and the points summary all render.
 *
 * Gate: `organizations` is empty. Seeded rows carry `dev-` ids; anything the
 * admin creates through the UI wins and is never re-seeded over. Same
 * sanctioned pattern as `seedDevCaregiverLinks` — the seed decides, data hooks
 * stay branch-free (AGENTS.md §4).
 */
import { isDevBypassMode, DEV_USER_ID } from "@/lib/devBypass";
import { readTable, writeTable } from "@/lib/mockTables";
import {
  buildResidentDailyCheckins,
  localDate,
  reconcileCheckInTables,
} from "@/lib/devBypassProHistory";

const ORG_ID = "dev-org-pro";
const RESIDENT_ALPHA = "dev-mfb-alpha";
const RESIDENT_BETA = "dev-mfb-beta";
/** Second seat — gives OrgMembers and the staff leaderboard two rows. */
const STAFF_USER_ID = "dev-staff-sam";
/** Second faculty seat — so the staff leaderboard has two rows, not one. */
const STAFF_USER_ID_2 = "dev-staff-rosa";

/** Pro roles the "Dev: Preview Role" menu can select. */
const PREVIEW_B2B_ROLES = ["b2b_director", "b2b_faculty", "b2b_trainer"];

/** The preview facility row (only written when `organizations` is empty). */
function previewOrg(now: string): Record<string, unknown> {
  return {
    id: ORG_ID,
    name: "Facility Dashboard",
    created_by: DEV_USER_ID,
    share_residents: true,
    created_at: now,
  };
}

/** Append rows whose ids are not present yet — never duplicates, never overwrites. */function appendMissing(table: string, rows: Array<Record<string, unknown>>): void {
  const existing = readTable(table);
  const seen = new Set(existing.map((row) => row.id));
  const fresh = rows.filter((row) => !seen.has(row.id));
  if (fresh.length > 0) writeTable(table, [...existing, ...fresh]);
}

/**
 * Fill gaps on rows keyed by `key` (tables without an `id` column, e.g.
 * profiles): a field the row already has is never touched — seats written by
 * `mockRpc`, `caregiver_type` edits and `email` all survive — while a field
 * the row is missing gets the seed's default. New rows are appended.
 */
function fillMissingBy(table: string, key: string, rows: Array<Record<string, unknown>>): void {
  const byKey = new Map<string, Record<string, unknown>>(
    readTable(table).map((row: Record<string, unknown>) => [String(row[key]), row])
  );
  let changed = false;
  for (const row of rows) {
    const id = String(row[key]);
    const prior = byKey.get(id);
    if (!prior) {
      byKey.set(id, row);
      changed = true;
      continue;
    }
    const gaps = Object.keys(row).filter((field) => prior[field] === undefined);
    if (gaps.length > 0) {
      byKey.set(id, { ...row, ...prior });
      changed = true;
    }
  }
  if (changed) writeTable(table, [...byKey.values()]);
}

/**
 * Point the previewed Pro seat's membership at the role currently selected in
 * "Dev: Preview Role". Runs on every Pro screen load; no-ops when the
 * selection is not a Pro role (freebrainer / brainlover / admin previews keep
 * the seeded director row untouched — those surfaces never read it).
 */
function syncPreviewOrgRole(): void {
  const override = localStorage.getItem("dev_role_override");
  if (!override || !PREVIEW_B2B_ROLES.includes(override)) return;

  const memberships = readTable("org_memberships");
  const idx = memberships.findIndex(
    (row: Record<string, unknown>) => row.user_id === DEV_USER_ID
  );
  if (idx === -1 || memberships[idx].role === override) return;

  memberships[idx] = { ...memberships[idx], role: override };
  writeTable("org_memberships", memberships);
}

/**
 * Idempotent. Safe to call on every Pro screen load.
 *
 * Creates the preview facility when none exists, then ALWAYS gap-fills the
 * rows this file seeded on earlier versions (the second seat, profile emails,
 * `share_residents`) — a preview org created before those fields existed must
 * gain them too. An org the admin created through the UI is never touched.
 */
export function seedDevProTables(): void {
  if (!isDevBypassMode()) return;

  // The membership row is written once, but the role being PREVIEWED changes
  // per menu selection — keep them in sync so `b2b_faculty` does not render
  // director-only controls (FacultyInvite, ResidentSharingToggle, badge).
  syncPreviewOrgRole();

  // Heal check-ins recorded on ONE surface before the record-time mirror
  // existed (append-only; see reconcileCheckInTables). Runs before the
  // org gate below so it also applies when the admin built their own
  // preview org through the UI.
  reconcileCheckInTables(STAFF_USER_ID);

  const now = new Date().toISOString();
  const orgs = readTable("organizations");

  if (orgs.length === 0) {
    writeTable("organizations", [previewOrg(now)]);
  } else if (!orgs.some((row: Record<string, unknown>) => row.id === ORG_ID)) {
    // The admin built their own facility through the UI — hands off.
    return;
  }

  // `share_residents` mirrors the real migration-70 column (DEFAULT true) so
  // the director toggle reads a truthful value instead of undefined.
  fillMissingBy("organizations", "id", [{ id: ORG_ID, share_residents: true }]);
  appendMissing("org_memberships", [
    {
      id: "dev-orgm-director",
      org_id: ORG_ID,
      user_id: DEV_USER_ID,
      role: "b2b_director",
      status: "active",
      created_at: now,
    },
    // Two faculty seats so OrgMembers and the staff leaderboard have
    // something to render — one member/one row proves nothing.
    {
      id: "dev-orgm-faculty",
      org_id: ORG_ID,
      user_id: STAFF_USER_ID,
      role: "b2b_faculty",
      status: "active",
      created_at: now,
    },
    {
      id: "dev-orgm-faculty-2",
      org_id: ORG_ID,
      user_id: STAFF_USER_ID_2,
      role: "b2b_faculty",
      status: "active",
      created_at: now,
    },
  ]);
  fillMissingBy("profiles", "user_id", [
    // Emails only exist server-side in production (the Edge Function is the
    // only reader), so preview seats carry stand-ins for the member list.
    {
      user_id: DEV_USER_ID,
      display_name: "Dev Admin",
      email: "director@preview.test",
      avatar_url: "",
      location: "",
      caregiver_type: "personal",
      total_score: 0,
    },
    {
      user_id: STAFF_USER_ID,
      display_name: "Sam Preview",
      email: "sam@preview.test",
      avatar_url: "",
      location: "",
      caregiver_type: "",
      total_score: 0,
    },
    {
      user_id: STAFF_USER_ID_2,
      display_name: "Rosa Sample",
      email: "rosa@preview.test",
      avatar_url: "",
      location: "",
      caregiver_type: "",
      total_score: 0,
    },
  ]);
  appendMissing("managed_freebrainers", [
    {
      id: RESIDENT_ALPHA,
      org_id: ORG_ID,
      managed_by: DEV_USER_ID,
      display_name: "Avery Preview",
      conditions: "Multiple sclerosis",
      location: "Berlin",
      avatar_url: "",
      share_consent: false,
      created_at: now,
    },
    {
      id: RESIDENT_BETA,
      org_id: ORG_ID,
      managed_by: DEV_USER_ID,
      display_name: "Robin Sample",
      conditions: null,
      location: "Boston",
      avatar_url: "",
      share_consent: false,
      created_at: now,
    },
  ]);
  appendMissing("managed_checkins", [
    {
      id: "dev-mci-alpha-today",
      org_id: ORG_ID,
      managed_freebrainer_id: RESIDENT_ALPHA,
      checked_by: STAFF_USER_ID,
      checkin_date: localDate(0),
      checkin_status: "moved",
      points_earned: 10,
      created_at: now,
    },
    {
      id: "dev-mci-beta-yesterday",
      org_id: ORG_ID,
      managed_freebrainer_id: RESIDENT_BETA,
      checked_by: STAFF_USER_ID_2,
      checkin_date: localDate(-1),
      checkin_status: "moved",
      points_earned: 10,
      created_at: now,
    },
    // Checked by the second seat so the staff leaderboard ranks two people.
    {
      id: "dev-mci-alpha-yesterday-staff",
      org_id: ORG_ID,
      managed_freebrainer_id: RESIDENT_ALPHA,
      checked_by: STAFF_USER_ID,
      checkin_date: localDate(-1),
      checkin_status: "rest_day",
      points_earned: 10,
      created_at: now,
    },
  ]);

  // Tier-2 daily check-ins for the residents (weekly aggregate + drawer).
  appendMissing("daily_checkins", buildResidentDailyCheckins(RESIDENT_ALPHA, RESIDENT_BETA));

  // Re-run now that the seat exists — the first load of a fresh browser
  // creates the membership above, so the earlier call had nothing to point
  // at the previewed role yet.
  syncPreviewOrgRole();
}

/**
 * Preview equivalent of the `manage-users` Edge Function's `list_members`
 * (which refuses to run in bypass — a sandbox must never call out with a fake
 * token). Reads the mock seat table joined against mock profiles for emails.
 */
export function listPreviewOrgMembers(orgId: string): Array<{
  user_id: string;
  email: string;
  role: string;
  status: string;
  joined_at: string;
}> {
  const profiles = new Map<string, Record<string, unknown>>(
    readTable("profiles").map((row: Record<string, unknown>) => [String(row.user_id), row])
  );
  return readTable("org_memberships")
    .filter((row: Record<string, unknown>) => row.org_id === orgId)
    .map((row: Record<string, unknown>) => {
      const profile = profiles.get(String(row.user_id));
      const name = String(profile?.display_name || "Preview member");
      return {
        user_id: String(row.user_id),
        email: String(profile?.email || `${name.toLowerCase().replace(/\s+/g, ".")}@preview.test`),
        role: String(row.role),
        status: String(row.status),
        joined_at: String(row.created_at || new Date().toISOString()),
      };
    });
}
