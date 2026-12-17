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

const ORG_ID = "dev-org-pro";
const RESIDENT_ALPHA = "dev-mfb-alpha";
const RESIDENT_BETA = "dev-mfb-beta";

/** Local calendar date — `checkin_date` is a DATE and "today" is the viewer's today. */
function localDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Append rows whose ids are not present yet — never duplicates, never overwrites. */
function appendMissing(table: string, rows: Array<Record<string, unknown>>): void {
  const existing = readTable(table);
  const seen = new Set(existing.map((row) => row.id));
  const fresh = rows.filter((row) => !seen.has(row.id));
  if (fresh.length > 0) writeTable(table, [...existing, ...fresh]);
}

/** Idempotent. Safe to call on every Pro screen load — no-ops once seeded. */
export function seedDevProTables(): void {
  if (!isDevBypassMode()) return;
  if (readTable("organizations").length > 0) return;

  const now = new Date().toISOString();

  writeTable("organizations", [
    { id: ORG_ID, name: "Preview Facility", created_by: DEV_USER_ID, created_at: now },
  ]);
  writeTable("org_memberships", [
    {
      id: "dev-orgm-director",
      org_id: ORG_ID,
      user_id: DEV_USER_ID,
      role: "b2b_director",
      status: "active",
      created_at: now,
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
      checked_by: DEV_USER_ID,
      checkin_date: localDate(0),
      checkin_status: "moved",
      points_earned: 10,
      created_at: now,
    },
    {
      id: "dev-mci-beta-yesterday",
      org_id: ORG_ID,
      managed_freebrainer_id: RESIDENT_BETA,
      checked_by: DEV_USER_ID,
      checkin_date: localDate(-1),
      checkin_status: "moved",
      points_earned: 10,
      created_at: now,
    },
  ]);
}
