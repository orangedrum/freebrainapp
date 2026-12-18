import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, cleanup, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { AdminOrgActions } from "@/features/admin/AdminOrgActions";
import { deleteAdminOrg, renameAdminOrg } from "@/lib/userAdmin";

/**
 * AdminOrgActions (org CRUD): rename goes through a dialog, deletion always
 * passes through an "are you sure" confirmation that names the facility and
 * spells out what is removed — no accidental one-click destruction.
 */
const toastSpy = vi.hoisted(() => vi.fn());

vi.mock("@/lib/userAdmin", () => ({
  renameAdminOrg: vi.fn(),
  deleteAdminOrg: vi.fn(),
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

const renameMock = vi.mocked(renameAdminOrg);
const deleteMock = vi.mocked(deleteAdminOrg);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderRow() {
  return render(<AdminOrgActions orgId="org-1" name="FreeBrain Institute" onChanged={vi.fn()} />);
}

describe("AdminOrgActions (org CRUD)", () => {
  it("rename opens a dialog prefilled with the current name", async () => {
    renameMock.mockResolvedValue({ ok: true });
    renderRow();

    fireEvent.click(screen.getByRole("button", { name: /rename facility/i }));
    const dialog = await screen.findByRole("dialog");
    const input = within(dialog).getByLabelText(/facility name/i) as HTMLInputElement;
    expect(input.value).toBe("FreeBrain Institute");

    fireEvent.change(input, { target: { value: "  New Name  " } });
    fireEvent.submit(within(dialog).getByRole("button", { name: /^save$/i }));
    expect(renameMock).toHaveBeenCalledWith("org-1", "New Name"); // trimmed
    await waitFor(() => expect(toastSpy).toHaveBeenCalledWith(expect.objectContaining({ title: "Facility renamed." })));
  });

  it("empty name never reaches the server", async () => {
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /rename facility/i }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/facility name/i), { target: { value: "   " } });
    fireEvent.submit(within(dialog).getByRole("button", { name: /^save$/i }));
    expect(renameMock).not.toHaveBeenCalled();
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
