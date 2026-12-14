import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { getMe, loginUser, logoutUser } from "../lib/api";
import type { User } from "../lib/api";
import { AuthContext } from "./auth-context";

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // On first load, ask the server whether the login cookie is still valid.
  useEffect(() => {
    let active = true;
    getMe()
      .then((u) => {
        if (active) setUser(u);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (email: string, password: string, remember: boolean) => {
      const u = await loginUser(email, password, remember);
      setUser(u);
      return u;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } catch {
      // If the server is unreachable we still log out in the browser.
    }
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, logout }),
    [user, loading, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}