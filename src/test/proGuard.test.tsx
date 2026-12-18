import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ProGuard } from "@/components/auth/ProGuard";

/**
 * ProGuard signed-out bounce (plan 2.7): everyone under /pro/account is a
 * facility director/faculty or a testing admin — a signed-out visitor must
 * land on /auth (sign-in), never on consumer onboarding role selection.
 * The magic link then returns b2b_* users to /pro/account via
 * getDefaultRouteForRole.
 */
const authState = vi.hoisted(() => ({
  current: { session: null as unknown, isLoading: false, userRole: null as string | null, isAdmin: false },
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => authState.current,
}));

function renderAtProAccount() {
  return render(
    <MemoryRouter initialEntries={["/pro/account"]}>
      <Routes>
        <Route
          path="/pro/account"
          element={
            <ProGuard>
              <div>facility-page</div>
            </ProGuard>
          }
        />
        <Route path="/auth" element={<div>auth-page</div>} />
        <Route path="/onboarding" element={<div>onboarding-page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(cleanup);

describe("ProGuard signed-out bounce (plan 2.7)", () => {
  it("sends a signed-out visitor to sign-in, not consumer onboarding", () => {
    renderAtProAccount();
    expect(screen.getByText("auth-page")).toBeInTheDocument();
    expect(screen.queryByText("onboarding-page")).toBeNull();
    expect(screen.queryByText("facility-page")).toBeNull();
  });

  it("keeps the explicit-sign-out path on /auth and clears the flag", () => {
    sessionStorage.setItem("fb_signed_out", "true");
    renderAtProAccount();
    expect(screen.getByText("auth-page")).toBeInTheDocument();
    expect(sessionStorage.getItem("fb_signed_out")).toBeNull();
  });
});
