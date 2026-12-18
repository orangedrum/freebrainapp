import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { FacultyInvite } from "@/features/pro/org/FacultyInvite";
import { useCurrentOrg } from "@/features/pro/org/useCurrentOrg";

/**
 * FacultyInvite capability gate (docs/ROLES.md §3): only directors add
 * seats — the org_invites INSERT policy is is_org_director, so rendering
 * the form to faculty meant a form that could only fail ("Could not send
 * the invite" with a quiet console). The panel must not exist for them.
 */
vi.mock("@/features/pro/org/useCurrentOrg", () => ({
  useCurrentOrg: vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));
vi.mock("@/features/pro/org/orgInvites", () => ({
  createOrgInvite: vi.fn(),
  listOrgInvites: vi.fn().mockResolvedValue({ invites: [] }),
  revokeOrgInvite: vi.fn(),
  sendInviteEmail: vi.fn(),
  normalizeInviteEmail: (value: string) => (value.includes("@") ? value : null),
}));

const orgMock = vi.mocked(useCurrentOrg);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderWithRole(role: string) {
  orgMock.mockReturnValue({
    org: { id: "org-1", name: "Test Facility", role },
  } as ReturnType<typeof useCurrentOrg>);
  return render(<FacultyInvite />);
}

describe("FacultyInvite capability gate (docs/ROLES.md §3)", () => {
  it("renders the invite form for a director", () => {
    renderWithRole("b2b_director");
    expect(screen.getByLabelText(/faculty email/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /send invite/i })).toBeInTheDocument();
  });

  it("renders NOTHING for faculty — the form could only fail against RLS", () => {
    renderWithRole("b2b_faculty");
    expect(screen.queryByLabelText(/faculty email/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /send invite/i })).toBeNull();
    expect(screen.queryByText(/invite faculty/i)).toBeNull();
  });

  it("renders nothing when the user has no organization", () => {
    orgMock.mockReturnValue({ org: null } as ReturnType<typeof useCurrentOrg>);
    render(<FacultyInvite />);
    expect(screen.queryByLabelText(/faculty email/i)).toBeNull();
  });
});
