"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { AppUserRole } from "@/lib/jwt";

export interface ClientUser {
  id: string;
  username: string;
  email: string | null;
  role: AppUserRole;
}

export interface AuthContextValue {
  user: ClientUser | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isUser: boolean;
  isLoading: boolean;
  setUser: (user: ClientUser | null) => void;
  refreshUser: () => Promise<ClientUser | null>;
  logout: () => Promise<void>;
}

const DEFAULT_AUTH_CONTEXT: AuthContextValue = {
  user: null,
  isAuthenticated: false,
  isAdmin: false,
  isUser: false,
  isLoading: false,
  setUser: () => {},
  refreshUser: async () => null,
  logout: async () => {},
};

export const AuthContext = createContext<AuthContextValue>(DEFAULT_AUTH_CONTEXT);

export interface AuthProviderProps {
  initialUser?: ClientUser | null;
  children: ReactNode;
}

export function AuthProvider({
  initialUser = null,
  children,
}: AuthProviderProps) {
  const [user, setUser] = useState<ClientUser | null>(initialUser);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    setUser(initialUser);
  }, [initialUser]);

  const refreshUser = useCallback(async (): Promise<ClientUser | null> => {
    setIsLoading(true);
    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      if (!response.ok) {
        setUser(null);
        return null;
      }
      const data = (await response.json().catch(() => null)) as
        | { user?: ClientUser | null }
        | null;
      const nextUser = data?.user ?? null;
      setUser(nextUser);
      return nextUser;
    } catch {
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== null,
      isAdmin: user?.role === "ADMIN",
      isUser: user?.role === "USER",
      isLoading,
      setUser,
      refreshUser,
      logout,
    }),
    [user, isLoading, refreshUser, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
