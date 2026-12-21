import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../auth";

function RouteLoading() {
  return (
    <div className="route-loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>Carregando…</span>
    </div>
  );
}

export function RequireAuth() {
  const { user, loading } = useAuth();

  if (loading) return <RouteLoading />;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export function GuestOnlyRoute() {
  const { user, loading } = useAuth();

  if (loading) return <RouteLoading />;
  if (user) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
