import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchVisibleCareLists, fetchActiveOrgMembership } from "@/lib/orgScope";

/**
 * orgScope — the client-side "personal rows UNION my org's rows" helper
 * behind the legacy BrainLover dashboard card and the Profile Them tab.
 *
 * Regression guard for the 2026-12-22 walkthrough report: faculty saw
 * "No Linked FreeBrainer Yet" for residents the director created, because
 * both lists were filtered by `managed_by`/`caregiver_id` = self.
 *
 * Fake client: in-memory tables, same chained API as src/lib/mockSupabase.
 */
const fromMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase", () => ({ supabase: { from: fromMock } }));

type Row = Record<string, unknown>;
type ExecResult = { data: Row[]; error: null };

let tables: Record<string, Row[]>;

interface FakeBuilder {
  select(columns?: string): FakeBuilder;
  eq(column: string, value: unknown): FakeBuilder;
  order(column?: string, options?: unknown): FakeBuilder;
  limit(n: number): FakeBuilder;
  maybeSingle(): Promise<{ data: Row | null; error: null }>;
  then(
    onFulfilled?: ((value: ExecResult) => unknown) | null,
    onRejected?: ((reason: unknown) => unknown) | null
  ): Promise<unknown>;
}

function makeBuilder(table: string): FakeBuilder {
  const filters: Array<[string, unknown]> = [];
  let exec: Promise<ExecResult> | null = null;
  const run = (): Promise<ExecResult> => {
    if (!exec) {
      exec = Promise.resolve({
        data: (tables[table] ?? []).filter((row) =>
          filters.every(([col, val]) => row[col] === val)
        ),
        error: null,
      });
    }
    return exec;
  };
  const builder: FakeBuilder = {
    select: () => builder,
    eq: (column, value) => {
      filters.push([column, value]);
      return builder;
    },
    order: () => builder,
    limit: () => builder,
    maybeSingle: () =>
      run().then((res) => ({ data: res.data[0] ?? null, error: null })),
    then: (onFulfilled, onRejected) => run().then(onFulfilled, onRejected),
  };
  return builder;
}

beforeEach(() => {
  tables = {
    org_memberships: [],
    managed_freebrainers: [],
    caregiver_links: [],
  };
  fromMock.mockReset();
  fromMock.mockImplementation((table: string) => makeBuilder(table));
});

afterEach(() => {
  vi.restoreAllMocks();
});

const MEMBERSHIP = {
  id: "m1",
  user_id: "faculty-1",
  org_id: "org-1",
  role: "b2b_faculty",
  status: "active",
  created_at: "2026-12-01T00:00:00Z",
};

describe("fetchActiveOrgMembership", () => {
  it("returns the active membership row", async () => {
    tables.org_memberships = [MEMBERSHIP];
    const membership = await fetchActiveOrgMembership("faculty-1");
    expect(membership).toMatchObject({ org_id: "org-1", role: "b2b_faculty" });
  });

  it("returns null when the user has no membership (degrades to personal scope)", async () => {
    const membership = await fetchActiveOrgMembership("stranger");
    expect(membership).toBeNull();
  });
});

describe("fetchVisibleCareLists", () => {
  it("returns ONLY personal rows when the user has no org", async () => {
    tables.managed_freebrainers = [
      { id: "own", managed_by: "faculty-1", org_id: null, display_name: "Own" },
      { id: "rival", managed_by: "someone-else", org_id: "org-9", display_name: "Rival" },
    ];
    tables.caregiver_links = [
      { patient_id: "own", caregiver_id: "faculty-1", org_id: null },
      { patient_id: "rival", caregiver_id: "someone-else", org_id: "org-9" },
    ];

    const { managedFreebrainers, caregiverLinks } = await fetchVisibleCareLists(
      "faculty-1",
      "id, display_name",
      "patient_id"
    );

    expect(managedFreebrainers.map((r) => r.id)).toEqual(["own"]);
    expect(caregiverLinks.map((r) => r.patient_id)).toEqual(["own"]);
  });

  it("adds EVERY org row for members — personal first, then org-only rows", async () => {
    tables.org_memberships = [MEMBERSHIP];
    tables.managed_freebrainers = [
      { id: "own", managed_by: "faculty-1", org_id: null, display_name: "Own" },
      { id: "r1", managed_by: "director-1", org_id: "org-1", display_name: "Resident One" },
      { id: "r2", managed_by: "director-1", org_id: "org-1", display_name: "Resident Two" },
      { id: "x", managed_by: "other-director", org_id: "org-2", display_name: "Rival Org" },
    ];
    tables.caregiver_links = [
      { patient_id: "own", caregiver_id: "faculty-1", org_id: null },
      // Link created by the DIRECTOR — must surface for the faculty too.
      { patient_id: "r1", caregiver_id: "director-1", org_id: "org-1" },
      { patient_id: "x", caregiver_id: "other-director", org_id: "org-2" },
    ];

    const { managedFreebrainers, caregiverLinks } = await fetchVisibleCareLists(
      "faculty-1",
      "id, display_name",
      "patient_id"
    );

    expect(managedFreebrainers.map((r) => r.id)).toEqual(["own", "r1", "r2"]);
    expect(caregiverLinks.map((r) => r.patient_id)).toEqual(["own", "r1"]);
  });

  it("deduplicates a row that is both personal and org-owned", async () => {
    tables.org_memberships = [MEMBERSHIP];
    tables.managed_freebrainers = [
      { id: "both", managed_by: "faculty-1", org_id: "org-1", display_name: "Both" },
    ];
    tables.caregiver_links = [
      { patient_id: "both", caregiver_id: "faculty-1", org_id: "org-1" },
    ];

    const { managedFreebrainers, caregiverLinks } = await fetchVisibleCareLists(
      "faculty-1",
      "id, display_name",
      "patient_id"
    );

    expect(managedFreebrainers).toHaveLength(1);
    expect(caregiverLinks).toHaveLength(1);
  });

  it("returns empty lists for a missing userId without touching tables", async () => {
    const { managedFreebrainers, caregiverLinks } = await fetchVisibleCareLists(
      "",
      "id",
      "patient_id"
    );
    expect(managedFreebrainers).toEqual([]);
    expect(caregiverLinks).toEqual([]);
    expect(fromMock).not.toHaveBeenCalled();
  });
});
