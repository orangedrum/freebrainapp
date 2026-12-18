import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { AddFacilityDialog } from "@/features/admin/AddFacilityDialog";
import { provisionFacility } from "@/features/admin/provisionFacility";

/**
 * AddFacilityDialog (plan 2.7) — the platform admin's facility provisioning:
 *  - nothing is sent until both fields validate
 *  - success shows the access URL the admin hands to the director
 * provisionFacility is mocked; the URL comes from the mocked module.
 */
vi.mock("@/features/admin/provisionFacility", () => ({
  provisionFacility: vi.fn(),
  facilityAccessUrl: () => "https://test.host/pro/account",
}));

const provisionMock = vi.mocked(provisionFacility);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderDialog(onProvisioned = vi.fn()) {
  render(<AddFacilityDialog open onOpenChange={vi.fn()} onProvisioned={onProvisioned} />);
  return onProvisioned;
}

describe("AddFacilityDialog (plan 2.7)", () => {
  it("requires a facility name before anything is sent", async () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: /create facility/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/enter a facility name/i);
    expect(provisionMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid email before anything is sent", async () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText(/facility name/i), {
      target: { value: "Sunrise Senior Living" },
    });
    fireEvent.change(screen.getByLabelText(/director email/i), {
      target: { value: "not-an-email" },
    });
    fireEvent.click(screen.getByRole("button", { name: /create facility/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/valid email/i);
    expect(provisionMock).not.toHaveBeenCalled();
  });

  it("provisions, refreshes the panel, and shows the access URL", async () => {
    provisionMock.mockResolvedValue({ ok: true });
    const onProvisioned = renderDialog();

    fireEvent.change(screen.getByLabelText(/facility name/i), {
      target: { value: "Sunrise Senior Living" },
    });
    fireEvent.change(screen.getByLabelText(/director email/i), {
      target: { value: "director@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /create facility/i }));

    expect(await screen.findByText("https://test.host/pro/account")).toBeInTheDocument();
    expect(provisionMock).toHaveBeenCalledWith("Sunrise Senior Living", "director@example.com");
    expect(onProvisioned).toHaveBeenCalledTimes(1);
  });

  it("surfaces a provisioning failure without leaving the form", async () => {
    provisionMock.mockResolvedValue({ ok: false, error: "Unauthorized" });
    renderDialog();

    fireEvent.change(screen.getByLabelText(/facility name/i), {
      target: { value: "Sunrise Senior Living" },
    });
    fireEvent.change(screen.getByLabelText(/director email/i), {
      target: { value: "director@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /create facility/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Unauthorized");
    expect(screen.getByLabelText(/director email/i)).toBeInTheDocument();
  });
});
