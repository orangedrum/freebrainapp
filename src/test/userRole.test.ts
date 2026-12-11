import { describe, it, expect, vi, beforeEach } from "vitest";
import { upsertUserRole } from "@/lib/userRole";

/**
 * upsertUserRole locks — the `admin` role is referenced by ~25 RLS policies
 * (playlists, virtual sessions). A Pro flow silently downgrading it would
 * break admin write access while the UI still looked fine, so these tests
 * pin the guard added in step 2.1.
 *
 * The multi-row cases pin the regression from step 2.1 testing: `user_roles`
 * is unique on (user_id, role), so an account can hold several rows and a
 * `.maybeSingle()` read used to throw "JSON object requested, multiple (or
 * no) rows returned" — bricking Pro org creation for the admin test account.
 */

const mockSelect = vi.fn();
const mockUpdate = vi.fn();
const mockInsert = vi.fn();

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({
      select: mockSelect,
      update: mockUpdate,
      insert: mockInsert,
    }),
  },
}));

/** The read is `.select().eq()` awaited directly — no terminal `.maybeSingle()`. */
function chainSelectResult(rows: any[] | null, error: { message: string } | null = null) {
  mockSelect.mockReturnValue({
    eq: () => Promise.resolve({ data: rows, error }),
  });
}

/** `.update(row).eq("user_id", …).eq("id", …)` — two chained filters. */
function chainUpdateResult() {
  const byUserId = vi.fn();
  const byId = vi.fn().mockResolvedValue({ error: null });
  byUserId.mockReturnValue({ eq: byId });
  mockUpdate.mockReturnValue({ eq: byUserId });
  return { byUserId, byId };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("upsertUserRole admin guard (step 2.1)", () => {
  it("never downgrades an existing admin role", async () => {
    chainSelectResult([{ id: "ur-1", role: "admin" }]);

    await upsertUserRole("user-1", "b2b_director");

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("keeps admin even when the account also holds another role row", async () => {
    chainSelectResult([
      { id: "ur-1", role: "freebrainer" },
      { id: "ur-2", role: "admin" },
    ]);

    await upsertUserRole("user-1", "b2b_director");

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("skips the write when the role is already set", async () => {
    chainSelectResult([{ id: "ur-1", role: "b2b_director" }]);

    await upsertUserRole("user-1", "b2b_director");

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("skips the write when the requested role is one of several rows", async () => {
    chainSelectResult([
      { id: "ur-1", role: "freebrainer" },
      { id: "ur-2", role: "b2b_director" },
    ]);

    await upsertUserRole("user-1", "b2b_director");

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("updates a non-admin role to the requested role", async () => {
    chainSelectResult([{ id: "ur-1", role: "freebrainer" }]);
    const { byUserId, byId } = chainUpdateResult();

    await upsertUserRole("user-1", "b2b_director");

    expect(mockUpdate).toHaveBeenCalledWith({ role: "b2b_director" });
    expect(byUserId).toHaveBeenCalledWith("user_id", "user-1");
    expect(byId).toHaveBeenCalledWith("id", "ur-1");
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("inserts when no role row exists", async () => {
    chainSelectResult([]);
    mockInsert.mockResolvedValue({ error: null });

    await upsertUserRole("user-1", "b2b_director");

    expect(mockInsert).toHaveBeenCalledWith({
      user_id: "user-1",
      role: "b2b_director",
    });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("throws when the role check fails", async () => {
    chainSelectResult(null, { message: "RLS denied" });

    await expect(upsertUserRole("user-1", "b2b_director")).rejects.toThrow(
      "Role check failed: RLS denied"
    );
  });
});
