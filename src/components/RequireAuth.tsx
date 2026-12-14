import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { homePathFor } from "../lib/routes";

interface RequireAuthProps {
  children: ReactNode;
  role?: "admin";
}

export default function RequireAuth({ children, role }: RequireAuthProps) {
  const { user, loading } = useAuth();

  if (loading) return null;
  if (!user) return <Navigate to="/" replace />;
  if (role && user.role !== role) {
    return <Navigate to={homePathFor(user)} replace />;
  }
  return <>{children}</>;
}