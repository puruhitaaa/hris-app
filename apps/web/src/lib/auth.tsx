import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { setRefreshHandler } from "@/lib/api";

export type UserRole = "admin" | "hr" | "manager" | "employee";

export interface User {
  id: string;
  email: string;
  role: UserRole;
  name?: string;
}

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshAccessToken: () => Promise<string | null>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

const ACCESS_TOKEN_KEY = "hris_access_token";
const REFRESH_TOKEN_KEY = "hris_refresh_token";
const USER_KEY = "hris_user";

function getStoredTokens(): AuthTokens | null {
  const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
  if (!accessToken || !refreshToken) return null;
  return { accessToken, refreshToken };
}

function getStoredUser(): User | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

function storeAuth(user: User, tokens: AuthTokens) {
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function clearAuth() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(() => getStoredUser());
  const [isLoading, setIsLoading] = React.useState(false);
  const navigate = useNavigate();

  const login = React.useCallback(
    async (email: string, password: string) => {
      setIsLoading(true);
      try {
        const apiUrl = import.meta.env.VITE_API_URL ?? "http://localhost:8080";
        const res = await fetch(`${apiUrl}/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.message ?? "Login failed");
        }

        const data = (await res.json()) as {
          user: User;
          access_token: string;
          refresh_token: string;
        };

        storeAuth(data.user, {
          accessToken: data.access_token,
          refreshToken: data.refresh_token,
        });
        setUser(data.user);
        navigate({ to: "/" });
      } finally {
        setIsLoading(false);
      }
    },
    [navigate]
  );

  const logout = React.useCallback(() => {
    clearAuth();
    setUser(null);
    navigate({ to: "/login" });
  }, [navigate]);

  const refreshAccessToken = React.useCallback(async (): Promise<string | null> => {
    const tokens = getStoredTokens();
    if (!tokens) return null;

    try {
      const apiUrl = import.meta.env.VITE_API_URL ?? "http://localhost:8080";
      const res = await fetch(`${apiUrl}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: tokens.refreshToken }),
      });

      if (!res.ok) {
        clearAuth();
        setUser(null);
        return null;
      }

      const data = (await res.json()) as {
        access_token: string;
        refresh_token: string;
      };

      const storedUser = getStoredUser();
      if (storedUser) {
        storeAuth(storedUser, {
          accessToken: data.access_token,
          refreshToken: data.refresh_token,
        });
      }

      return data.access_token;
    } catch {
      return null;
    }
  }, []);

  React.useEffect(() => {
    setRefreshHandler(refreshAccessToken);
  }, [refreshAccessToken]);

  React.useEffect(() => {
    const handler = () => {
      clearAuth();
      setUser(null);
    };
    window.addEventListener("auth:expired", handler);
    return () => window.removeEventListener("auth:expired", handler);
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: !!user,
      isLoading,
      login,
      logout,
      refreshAccessToken,
    }),
    [user, isLoading, login, logout, refreshAccessToken]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export { AuthContext };
export type { AuthContextValue };
