/* Route guards: who may see which part of the app. */
import type { ReactNode } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router-dom";
import { Spinner } from "../components/ui";
import { safeNext } from "../pages/auth/AuthLayout";
import { useAuth } from "./AuthContext";

export function PageSpinner() {
  return (
    <div className="page-loading">
      <Spinner size="lg" />
    </div>
  );
}

/** Signed-in users (or anyone, when the server runs without AUTH_REQUIRED). Others go to sign-in and come back after. */
export function RequireApp({ children }: { children: ReactNode }) {
  const { loading, canUseApp } = useAuth();
  const loc = useLocation();
  if (loading) return <PageSpinner />;
  if (!canUseApp) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search + loc.hash)}`} replace />;
  return <>{children}</>;
}

/** Platform administrators only. */
export function RequireSuperuser({ children }: { children: ReactNode }) {
  const { loading, me } = useAuth();
  if (loading) return <PageSpinner />;
  if (!me?.user?.is_superuser) return <Navigate to="/app" replace />;
  return <>{children}</>;
}

/** Pages for signed-out visitors (sign-in, password recovery): signed-in users go straight to the app. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { loading, me } = useAuth();
  const [params] = useSearchParams();
  if (loading) return <PageSpinner />;
  if (me?.authenticated) return <Navigate to={safeNext(params.get("next"))} replace />;
  return <>{children}</>;
}
