import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "./AuthContext";
import { GuestOnly, RequireApp, RequireSuperuser } from "./guards";

vi.mock("./AuthContext", () => ({ useAuth: vi.fn() }));
const mockedUseAuth = vi.mocked(useAuth);

type Session = { loading?: boolean; authenticated?: boolean; authRequired?: boolean; superuser?: boolean };

function setSession({ loading = false, authenticated = false, authRequired = true, superuser = false }: Session) {
  const me = {
    authenticated,
    auth_required: authRequired,
    user: authenticated ? { id: 1, email: "a@example.com", is_superuser: superuser } : null,
  };
  mockedUseAuth.mockReturnValue({ loading, me, canUseApp: authenticated || !authRequired } as unknown as ReturnType<typeof useAuth>);
}

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<GuestOnly><div>login form</div></GuestOnly>} />
        <Route path="/app" element={<RequireApp><div>dashboard</div></RequireApp>} />
        <Route path="/app/alerts" element={<RequireApp><div>alerts</div></RequireApp>} />
        <Route path="/app/admin" element={<RequireApp><RequireSuperuser><div>admin</div></RequireSuperuser></RequireApp>} />
      </Routes>
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const location = () => screen.getAllByTestId("where").slice(-1)[0].textContent;

describe("route guards", () => {
  beforeEach(() => mockedUseAuth.mockReset());

  it("sends signed-out visitors to sign-in and remembers where they were going", () => {
    setSession({});
    renderAt("/app/alerts?status=open");
    expect(screen.queryByText("alerts")).toBeNull();
    expect(location()).toBe(`/login?next=${encodeURIComponent("/app/alerts?status=open")}`);
  });

  it("lets signed-in users into the app", () => {
    setSession({ authenticated: true });
    renderAt("/app/alerts");
    expect(screen.getByText("alerts")).toBeTruthy();
  });

  it("lets anonymous visitors in when the server does not require sign-in", () => {
    setSession({ authRequired: false });
    renderAt("/app");
    expect(screen.getByText("dashboard")).toBeTruthy();
  });

  it("waits for the session check before deciding", () => {
    setSession({ loading: true });
    renderAt("/app");
    expect(screen.queryByText("dashboard")).toBeNull();
    expect(location()).toBe("/app");
  });

  it("keeps the admin area for platform administrators", () => {
    setSession({ authenticated: true });
    renderAt("/app/admin");
    expect(screen.queryByText("admin")).toBeNull();
    expect(screen.getByText("dashboard")).toBeTruthy();

    setSession({ authenticated: true, superuser: true });
    renderAt("/app/admin");
    expect(screen.getByText("admin")).toBeTruthy();
  });

  it("shows sign-in to signed-out visitors", () => {
    setSession({});
    renderAt("/login");
    expect(screen.getByText("login form")).toBeTruthy();
  });

  it("redirects signed-in users away from sign-in, honouring a safe ?next=", () => {
    setSession({ authenticated: true });
    renderAt("/login?next=/app/alerts");
    expect(screen.getByText("alerts")).toBeTruthy();
  });

  it("ignores ?next= pointing at another site", () => {
    setSession({ authenticated: true });
    renderAt("/login?next=//evil.example.com");
    expect(screen.getByText("dashboard")).toBeTruthy();
  });
});
