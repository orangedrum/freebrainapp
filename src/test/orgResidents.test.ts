import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup, waitFor } from "@testing-library/react";
import { useOrgResidents } from "@/features/pro/residents/useOrgResidents";

/**
 * useOrgResidents (PRO_B2B_PLAN 2.3): adding a resident must create BOTH
 * rows — the `managed_freebrainers` record AND the `caregiver_links` row
 * (lib/caregiverLink.ts) that makes it show up as a Linked FreeBrainer /
 * Sub-Account in every link-reading list. Regression guard for the
 * 2026-12-18 report: "resident added, but not linked anywhere".
 *
 * Fake client: in-memory tables, same chained API as src/lib/mockSupabase.
 */
const fromMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase", () => ({ supabase: { from: fromMock } }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "faculty-1" } }),
}));

type Row = Record<string, unknown>;
type ExecResult = { data: Row[] | null; error: { message: string } | null };

let tables: Record<string, Row[]>;
let failLinkInsert: boolean;
let seq: number;

interface FakeBuilder {
  select(columns?: string): FakeBuilder;
  eq(column: string, value: unknown): FakeBuilder;
  order(column?: string, options?: unknown): FakeBuilder;
  insert(row: Row): FakeBuilder;
  single(): Promise<{ data: Row | null; error: { message: string } | null }>;
  then(
    onFulfilled?: ((value: ExecResult) => unknown) | null,
    onRejected?: ((reason: unknown) => unknown) | null
  ): Promise<unknown>;
}

function makeBuilder(table: string): FakeBuilder {
  const state: { insertData: Row | null; filters: [string, unknown][] } = {
    insertData: null,
    filters: [],
  };
  let exec: Promise<ExecResult> | null = null;
  const run = (): Promise<ExecResult> => {
    if (!exec) {
      exec = (async (): Promise<ExecResult> => {
        if (state.insertData) {
          if (table === "caregiver_links" && failLinkInsert) {
            return { data: null, error: { message: "simulated RLS rejection" } };
          }
          const row: Row = {
            id: `gen-${++seq}`,
            created_at: new Date().toISOString(),
            ...state.insertData,
          };
          (tables[table] ??= []).push(row);
          return { data: [row], error: null };
        }
        const rows = (tables[table] ?? []).filter((r) =>
          state.filters.every(([col, val]) => r[col] === val)
        );
        return { data: rows, error: null };
      })();
    }
    return exec;
  };
  const builder: FakeBuilder = {
    select: () => builder,
    eq: (column, value) => {
      state.filters.push([column, value]);
      return builder;
    },
    order: () => builder,
    insert: (row) => {
      state.insertData = row;
      return builder;
    },
    single: () =>
      run().then((res) => ({
        data: Array.isArray(res.data) ? (res.data[0] ?? null) : res.data,
        error: res.error,
      })),
    then: (onFulfilled, onRejected) => run().then(onFulfilled, onRejected),
  };
  return builder;
}

beforeEach(() => {
  tables = { managed_freebrainers: [], caregiver_links: [] };
  failLinkInsert = false;
  seq = 0;
  fromMock.mockReset();
  fromMock.mockImplementation((table: string) => makeBuilder(table));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useOrgResidents — resident add creates the managed link (PRO_B2B_PLAN 2.3)", () => {
  it("creates BOTH the resident row and the caregiver_links row", async () => {
    const { result } = renderHook(() => useOrgResidents("org-1"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let ok = false;
    await act(async () => {
      ok = await result.current.addResident({
        display_name: "  Rita  ",
        conditions: "MS",
        location: "Berlin",
      });
    });

    expect(ok).toBe(true);
    expect(tables.managed_freebrainers).toHaveLength(1);
    expect(tables.managed_freebrainers[0]).toMatchObject({
      org_id: "org-1",
      managed_by: "faculty-1",
      display_name: "Rita",
    });
    // The second row — this is what every "Linked FreeBrainer" list reads.
    expect(tables.caregiver_links).toHaveLength(1);
    expect(tables.caregiver_links[0]).toMatchObject({
      caregiver_id: "faculty-1",
      patient_id: tables.managed_freebrainers[0].id,
      status: "managed",
      org_id: "org-1",
    });
    // Refetch picked the new resident up.
    expect(result.current.residents).toHaveLength(1);
  });

  it("keeps the resident and returns true when the link insert fails (logged, non-fatal)", async () => {
    failLinkInsert = true;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { result } = renderHook(() => useOrgResidents("org-1"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let ok = false;
    await act(async () => {
      ok = await result.current.addResident({
        display_name: "Rita",
        conditions: "",
        location: "",
      });
    });

    expect(ok).toBe(true);
    expect(tables.managed_freebrainers).toHaveLength(1);
    expect(tables.caregiver_links).toHaveLength(0);
    expect(warnSpy).toHaveBeenCalledWith(
      "[FB-DEBUG] createManagedLink failed:",
      "simulated RLS rejection"
    );
  });

  it("lists only the current org's residents", async () => {
    tables.managed_freebrainers = [
      {
        id: "r1",
        org_id: "org-1",
        managed_by: "faculty-1",
        display_name: "Rita",
        conditions: null,
        location: null,
        created_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "r2",
        org_id: "org-2",
        managed_by: "someone-else",
        display_name: "Rival",
        conditions: null,
        location: null,
        created_at: "2026-12-02T00:00:00Z",
      },
    ];
    const { result } = renderHook(() => useOrgResidents("org-1"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.residents).toHaveLength(1);
    expect(result.current.residents[0].display_name).toBe("Rita");
  });

  it("refuses to add without an org", async () => {
    const { result } = renderHook(() => useOrgResidents(null));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let ok = true;
    await act(async () => {
      ok = await result.current.addResident({
        display_name: "Rita",
        conditions: "",
        location: "",
      });
    });

    expect(ok).toBe(false);
    expect(tables.managed_freebrainers).toHaveLength(0);
    expect(tables.caregiver_links).toHaveLength(0);
  });
});
