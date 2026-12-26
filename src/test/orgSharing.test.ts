import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup, waitFor } from "@testing-library/react";
import { useOrgSharing } from "@/features/pro/org/useOrgSharing";
import { makeFakeClient, type FakeTables, type FailFn } from "./fakeSupabase";

/**
 * useOrgSharing (PRO_B2B_PLAN 5.4): the director's public/private switch.
 * Default is ON (today's behavior — migration 70's DEFAULT true), the read
 * picks up the stored value, the write persists it, and a failed write
 * rolls the UI back so the switch never lies about server state.
 */
const fromMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase", () => ({ supabase: { from: fromMock } }));

let tables: FakeTables;
let failExec: FailFn | null;

beforeEach(() => {
  tables = { organizations: [] };
  failExec = null;
  fromMock.mockReset();
  const client = makeFakeClient(tables, (t, mode) =>
    failExec ? failExec(t, mode) : null
  );
  fromMock.mockImplementation((table: string) => client.from(table));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useOrgSharing — director sharing switch (PRO_B2B_PLAN 5.4)", () => {
  it("defaults to sharing ON when the org row has no stored value", async () => {
    const { result } = renderHook(() => useOrgSharing("org-1"));
    await waitFor(() => expect(result.current.shareResidents).toBe(true));
  });

  it("reads the stored value (off) from the org row", async () => {
    tables.organizations = [{ id: "org-1", name: "Sunrise", share_residents: false }];

    const { result } = renderHook(() => useOrgSharing("org-1"));
    await waitFor(() => expect(result.current.shareResidents).toBe(false));
  });

  it("persists a toggle to the org row", async () => {
    tables.organizations = [{ id: "org-1", name: "Sunrise", share_residents: true }];
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const { result } = renderHook(() => useOrgSharing("org-1"));
    await waitFor(() => expect(result.current.shareResidents).toBe(true));

    let saved = false;
    await act(async () => {
      saved = await result.current.setSharing(false);
    });

    expect(saved).toBe(true);
    expect(result.current.shareResidents).toBe(false);
    expect(tables.organizations[0].share_residents).toBe(false);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("rolls the switch back when the write fails", async () => {
    tables.organizations = [{ id: "org-1", name: "Sunrise", share_residents: true }];
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    failExec = (_table, mode) => (mode === "update" ? "simulated RLS rejection" : null);

    const { result } = renderHook(() => useOrgSharing("org-1"));
    await waitFor(() => expect(result.current.shareResidents).toBe(true));

    let saved = true;
    await act(async () => {
      saved = await result.current.setSharing(false);
    });

    expect(saved).toBe(false);
    expect(result.current.shareResidents).toBe(true);
    expect(tables.organizations[0].share_residents).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith(
      "[FB-DEBUG] setSharing failed:",
      "simulated RLS rejection"
    );
  });

  it("refuses to write without an org", async () => {
    const { result } = renderHook(() => useOrgSharing(null));

    let saved = true;
    await act(async () => {
      saved = await result.current.setSharing(false);
    });

    expect(saved).toBe(false);
  });
});
