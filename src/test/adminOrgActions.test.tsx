import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, cleanup, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { AdminOrgActions } from "@/features/admin/AdminOrgActions";
import { deleteAdminOrg, updateAdminOrg, listOrgMembers, resendSignInEmail } from "@/lib/userAdmin";

/**
 * AdminOrgActions (org CRUD): the pencil pairs the facility name with its
 * director's email in one dialog; any email change sends a fresh sign-in
 * email; deletion always passes through an "are you sure" confirmation
 * that names the facility — no accidental one-click destruction.
 */
const toastSpy = vi.hoisted(() => vi.fn());

vi.mock("@/lib/userAdmin", () => ({
  updateAdminOrg: vi.fn(),
  deleteAdminOrg: vi.fn(),
  listOrgMembers: vi.fn(),
  resendSignInEmail: vi.fn(),
  resendSignInEmailLegacy: vi.fn(),
  updateUserEmail: vi.fn(),
  deleteAdminUser: vi.fn(),
  removeOrgMember: vi.fn(),
}));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: toastSpy }),
  toast: toastSpy,
}));

const updateMock = vi.mocked(updateAdminOrg);
const deleteMock = vi.mocked(deleteAdminOrg);
const listMock = vi.mocked(listOrgMembers);
const inviteMock = vi.mocked(resendSignInEmail);

const DIRECTOR = {
  user_id: "director-1",
  email: "boss@facility.com",
  role: "b2b_director",
  status: "active",
  joined_at: "2026-12-01T00:00:00Z",
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderRow() {
  listMock.mockResolvedValue({ members: [DIRECTOR] });
  updateMock.mockResolvedValue({ ok: true });
  inviteMock.mockResolvedValue({ ok: true });
  return render(<AdminOrgActions orgId="org-1" name="FreeBrain Institute" onChanged={vi.fn()} />);
}

async function openEditDialog() {
  fireEvent.click(screen.getByRole("button", { name: /edit facility/i }));
  const dialog = await screen.findByRole("dialog");
  await waitFor(() => expect(listMock).toHaveBeenCalledWith("org-1"));
  return dialog;
}

describe("AdminOrgActions (org CRUD)", () => {
  it("the pencil opens ONE dialog pairing the facility name with the director's email", async () => {
    renderRow();
    const dialog = await openEditDialog();

    // both fields prefilled — org name from the row, director from list_members
    expect((within(dialog).getByLabelText(/facility name/i) as HTMLInputElement).value).toBe("FreeBrain Institute");
    expect((within(dialog).getByLabelText(/director email/i) as HTMLInputElement).value).toBe("boss@facility.com");
  });

  it("saving only the name never touches the email or sends an invite", async () => {
    renderRow();
    const dialog = await openEditDialog();

    fireEvent.change(within(dialog).getByLabelText(/facility name/i), { target: { value: "Renamed Institute" } });
    fireEvent.submit(within(dialog).getByRole("button", { name: /^save$/i }));

    expect(updateMock).toHaveBeenCalledWith("org-1", "Renamed Institute", undefined);
    expect(inviteMock).not.toHaveBeenCalled();
    await waitFor(() => expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ title: "Facility updated." })));
  });

  it("changing the director's email sends a sign-in email to the new address", async () => {
    renderRow();
    const dialog = await openEditDialog();

    fireEvent.change(within(dialog).getByLabelText(/director email/i), { target: { value: "NewBoss@Facility.com" } });
    fireEvent.submit(within(dialog).getByRole("button", { name: /^save$/i }));

    expect(updateMock).toHaveBeenCalledWith("org-1", "FreeBrain Institute", "newboss@facility.com"); // trimmed + lowercased
    await waitFor(() => expect(inviteMock).toHaveBeenCalledWith("newboss@facility.com"));
    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({ description: expect.stringContaining("sign-in email was sent") })
      )
    );
  });

  it("an invalid new email never reaches the server", async () => {
    renderRow();
    const dialog = await openEditDialog();

    fireEvent.change(within(dialog).getByLabelText(/director email/i), { target: { value: "not-an-email" } });
    fireEvent.submit(within(dialog).getByRole("button", { name: /^save$/i }));

    expect(updateMock).not.toHaveBeenCalled();
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ title: "Enter a valid email address." }));
  });

  it("empty name never reaches the server", async () => {
    renderRow();
    const dialog = await openEditDialog();
    fireEvent.change(within(dialog).getByLabelText(/facility name/i), { target: { value: "   " } });
    fireEvent.submit(within(dialog).getByRole("button", { name: /^save$/i }));
    expect(updateMock).not.toHaveBeenCalled();
    expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ title: "Enter a facility name." }));
  });

  it("delete requires confirmation naming the facility before anything is removed", async () => {
    deleteMock.mockResolvedValue({ ok: true, data: { residents: 3, checkins: 7 } });
    renderRow();

    fireEvent.click(screen.getByRole("button", { name: /delete facility/i }));
    const dialog = await screen.findByRole("alertdialog");
    // description is split across text nodes — match with a function
    expect(within(dialog).getByText((content) => content.includes("FreeBrain Institute"))).toBeInTheDocument();
    expect(within(dialog).getByText(/cannot be undone/i)).toBeInTheDocument();
    expect(deleteMock).not.toHaveBeenCalled(); // nothing destroyed before "Delete"

    fireEvent.click(within(dialog).getByRole("button", { name: /^delete$/i }));
    expect(deleteMock).toHaveBeenCalledWith("org-1");
    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Facility deleted.",
          // test env t() does not interpolate — assert the stable clause
          description: expect.stringContaining("removed with it"),
        })
      )
    );
  });

  it("surfaces a server-side deletion failure", async () => {
    deleteMock.mockResolvedValue({ ok: false, error: "Platform admin only" });
    renderRow();

    fireEvent.click(screen.getByRole("button", { name: /delete facility/i }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /^delete$/i }));
    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "destructive", title: "Could not delete that facility." })
      )
    );
  });
});
