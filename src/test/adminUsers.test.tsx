import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, cleanup, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { AdminUsersSection } from "@/features/admin/AdminUsersSection";
import { deleteAdminUser, resendSignInEmail } from "@/lib/userAdmin";
import type { AdminStats } from "@/features/admin/useAdminStats";

/**
 * Admin Users panel: search filters the full account list, and deletion
 * always passes through a confirmation dialog before touching the
 * manage-users Edge Function (product-shift confirm-before-delete pattern).
 */
const toastSpy = vi.hoisted(() => vi.fn());

vi.mock("@/lib/userAdmin", () => ({
  resendSignInEmail: vi.fn(),
  updateUserEmail: vi.fn(),
  deleteAdminUser: vi.fn(),
  listOrgMembers: vi.fn(),
  removeOrgMember: vi.fn(),
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: toastSpy }),
  toast: toastSpy,
}));

const deleteMock = vi.mocked(deleteAdminUser);
const resendMock = vi.mocked(resendSignInEmail);

function makeStats(users: AdminStats["users"]): AdminStats {
  return {
    usersByRole: [],
    totals: { users: null, profiles: null, organizations: null, activeSubscriptions: null, todayCheckins: null, managedCheckins: null },
    orgs: [],
    users,
    recentCheckins: [],
    warnings: [],
  };
}

const USERS: AdminStats["users"] = [
  { id: "u1", email: "alice@test.com", roles: ["b2b_director"], created_at: "2026-12-01T00:00:00Z" },
  { id: "u2", email: "bob@other.com", roles: [], created_at: "2026-12-02T00:00:00Z" },
];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AdminUsersSection user management", () => {
  it("search narrows the list to matching emails", () => {
    render(<AdminUsersSection stats={makeStats(USERS)} onFacilityProvisioned={vi.fn()} />);
    expect(screen.getByText("alice@test.com")).toBeInTheDocument();
    expect(screen.getByText("bob@other.com")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/search by email/i), { target: { value: "alice" } });
    expect(screen.getByText("alice@test.com")).toBeInTheDocument();
    expect(screen.queryByText("bob@other.com")).toBeNull();
    expect(screen.queryByText(/no users match your search/i)).toBeNull(); // one match, not the empty state
  });

  it("deletion requires confirmation before the function is called", async () => {
    deleteMock.mockResolvedValue({ ok: true, data: { orgs: 0, residents: 0, checkins: 0 } });
    render(<AdminUsersSection stats={makeStats([USERS[0]])} onFacilityProvisioned={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /delete account/i }));
    // the dialog names the account and spells out the consequences
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/alice@test\.com/)).toBeInTheDocument();
    expect(within(dialog).getByText(/cannot be undone/i)).toBeInTheDocument();
    expect(deleteMock).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: /^delete$/i }));
    expect(deleteMock).toHaveBeenCalledWith("u1");
    // toast + panel refresh land after the awaited delete resolves
    await waitFor(() => expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ title: "Account deleted." })));
  });

  it("resend sends the sign-in email for the clicked row only", async () => {
    resendMock.mockResolvedValue({ ok: true });
    render(<AdminUsersSection stats={makeStats(USERS)} onFacilityProvisioned={vi.fn()} />);

    const resendButtons = screen.getAllByRole("button", { name: /resend sign-in email/i });
    fireEvent.click(resendButtons[0]);
    expect(resendMock).toHaveBeenCalledTimes(1);
    expect(resendMock).toHaveBeenCalledWith("alice@test.com");
    expect(resendMock).not.toHaveBeenCalledWith("bob@other.com");
    // toast fires after the awaited send resolves
    await waitFor(() => expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ title: "Sign-in email sent." })));
  });
});
