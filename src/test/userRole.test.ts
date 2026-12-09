import { describe, it, expect, vi, beforeEach } from "vitest";
import { upsertUserRole } from "@/lib/userRole";

/**
 * upsertUserRole locks — the `admin` role is referenced by ~25 RLS policies
 * (playlists, virtual sessions). A Pro flow silently downgrading it would
 * break admin write access while the UI still looked fine, so these tests
 * pin the guard added in step 2.1.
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

function chainSelectResult(result: { data: any; error: any }) {
  mockSelect.mockReturnValue({
    eq: () => ({ maybeSingle: async () => result }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("upsertUserRole admin guard (step 2.1)", () => {
  it("never downgrades an existing admin role", async () => {
    chainSelectResult({ data: { id: "ur-1", role: "admin" }, error: null });

    await upsertUserRole("user-1", "brainlover_pro_director");

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("skips the write when the role is already set", async () => {
    chainSelectResult({ data: { id: "ur-1", role: "brainlover_pro_director" }, error: null });

    await upsertUserRole("user-1", "brainlover_pro_director");

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("updates a non-admin role to the requested role", async () => {
    chainSelectResult({ data: { id: "ur-1", role: "freebrainer" }, error: null });
    mockUpdate.mockReturnValue({ eq: async () => ({ error: null }) });

    await upsertUserRole("user-1", "brainlover_pro_director");

    expect(mockUpdate).toHaveBeenCalledWith({ role: "brainlover_pro_director" });
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("inserts when no role row exists", async () => {
    chainSelectResult({ data: null, error: null });
    mockInsert.mockResolvedValue({ error: null });

    await upsertUserRole("user-1", "brainlover_pro_director");

    expect(mockInsert).toHaveBeenCalledWith({
      user_id: "user-1",
      role: "brainlover_pro_director",
    });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("throws when the role check fails", async () => {
    chainSelectResult({ data: null, error: { message: "RLS denied" } });

    await expect(upsertUserRole("user-1", "brainlover_pro_director")).rejects.toThrow(
      "Role check failed: RLS denied"
    );
  });
});
