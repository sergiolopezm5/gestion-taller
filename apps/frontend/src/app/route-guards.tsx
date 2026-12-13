import { useEffect, useState, type ReactElement } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { afterLoginTarget, rememberAfterLogin } from "@/features/auth/lib/after-login";
import { useAuth } from "@/features/auth/model/auth-store";
import type { UserRole } from "@/features/auth/model/types";
import { LoadingState } from "@/shared/ui/states";

/** Manda al login guardando la ruta pedida para volver tras entrar (§7.4). */
function RedirectToLogin() {
  const location = useLocation();
  const requested = `${location.pathname}${location.search}`;
  useEffect(() => {
    rememberAfterLogin(requested);
  }, [requested]);
  return <Navigate to="/login" replace />;
}

export function RequireAuth({ children }: { children: ReactElement }) {
  const { token, isAuthenticated, isChecking } = useAuth();

  // Primero la comprobación: al arrancar sin token se intenta renovar con la cookie (T-0064).
  if (isChecking) {
    return <LoadingState label="Checking session..." />;
  }

  if (!token) {
    return <RedirectToLogin />;
  }

  if (!isAuthenticated) {
    return <RedirectToLogin />;
  }

  return children;
}

export function PublicOnly({ children }: { children: ReactElement }) {
  const { isAuthenticated } = useAuth();
  // La ruta pedida se lee al montar: el login la borra al navegar y, con el token
  // en memoria, este componente puede renderizar «autenticado» después de ese borrado.
  const [target] = useState(() => afterLoginTarget());

  if (isAuthenticated) {
    return <Navigate to={target} replace />;
  }

  return children;
}

export function RequireRole({
  children,
  allowed,
}: {
  children: ReactElement;
  allowed: (role: UserRole) => boolean;
}) {
  const { token, user, isChecking } = useAuth();

  if (isChecking) {
    return <LoadingState label="Checking permissions..." />;
  }

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  if (!user || !allowed(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
