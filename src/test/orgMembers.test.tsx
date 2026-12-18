import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, cleanup, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { OrgMembers } from "@/features/pro/org/OrgMembers";
import { useCurrentOrg } from "@/features/pro/org/useCurrentOrg";
import { listOrgMembers, removeOrgMember } from "@/lib/userAdmin";

/**
 * OrgMembers (docs/ROLES.md §3): directors see the seat list and can remove
 * members; faculty see nothing (their RLS would reject every action);
 * nobody can remove their own seat.
 */
const toastSpy = vi.hoisted(() => vi.fn());

vi.mock("@/features/pro/org/useCurrentOrg", () => ({ useCurrentOrg: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "director-1" } }),
}));
vi.mock("@/lib/userAdmin", () => ({
  listOrgMembers: vi.fn(),
  removeOrgMember: vi.fn(),
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: toastSpy }),
  toast: toastSpy,
}));

const orgMock = vi.mocked(useCurrentOrg);
const listMock = vi.mocked(listOrgMembers);
const removeMock = vi.mocked(removeOrgMember);

const MEMBERS = [
  { user_id: "director-1", email: "boss@facility.com", role: "b2b_director", status: "active", joined_at: "2026-12-01T00:00:00Z" },
  { user_id: "faculty-1", email: "nurse@facility.com", role: "b2b_faculty", status: "active", joined_at: "2026-12-02T00:00:00Z" },
];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderAs(role: string) {
  orgMock.mockReturnValue({ org: { id: "org-1", name: "Test Facility", role } } as ReturnType<typeof useCurrentOrg>);
  listMock.mockResolvedValue({ members: MEMBERS });
  return render(<OrgMembers />);
}

describe("OrgMembers (ROLES.md §3)", () => {
  it("lists members for a director, without a remove button on their own row", async () => {
    renderAs("b2b_director");
    expect(await screen.findByText("boss@facility.com")).toBeInTheDocument();
    expect(screen.getByText("nurse@facility.com")).toBeInTheDocument();
    // one remove button — the colleague's, never the director's own row
    expect(screen.getAllByRole("button", { name: /remove member/i })).toHaveLength(1);
  });

  it("renders nothing for faculty", () => {
    renderAs("b2b_faculty");
    expect(screen.queryByText("boss@facility.com")).toBeNull();
    expect(screen.queryByRole("button", { name: /remove member/i })).toBeNull();
    expect(listMock).not.toHaveBeenCalled();
  });

  it("asks for confirmation, then removes the selected member", async () => {
    removeMock.mockResolvedValue({ ok: true });
    renderAs("b2b_director");

    fireEvent.click(await screen.findByRole("button", { name: /remove member/i }));
    // confirmation dialog names the person before anything is destroyed
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/they lose access/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /^remove$/i }));
    expect(removeMock).toHaveBeenCalledWith("org-1", "faculty-1");
    // toast + list refresh land after the awaited removal resolves
    await waitFor(() => expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ title: "Member removed." })));
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2));
  });
});
