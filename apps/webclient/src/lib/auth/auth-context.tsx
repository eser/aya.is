// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import * as React from "react";
import { getSessionCurrent } from "@/modules/backend/backend";
import type { SessionPreferences } from "@/modules/backend/types";
import type { AccessibleProfile } from "@/modules/backend/backend";
import { getCurrentLocale } from "@/modules/i18n/i18n";
import { siteConfig, getBackendUri } from "@/config";
import {
  publicBrowser,
  clearAuthData,
  getAuthToken,
  isTokenExpiringSoon,
  refreshTokenRequest,
  setAuthToken,
} from "@/modules/backend/fetcher";

export type IndividualProfile = {
  id: string;
  slug: string;
  kind: string;
  title: string;
  profile_picture_uri?: string | null;
  points?: number;
};

export type User = {
  id: string;
  kind: string;
  name: string;
  email?: string;
  github_handle?: string;
  individual_profile_id?: string;
  individual_profile_slug?: string;
  individual_profile?: IndividualProfile;
  accessible_profiles?: AccessibleProfile[];
  total_pending_envelopes?: number;
};

type AuthContextValue = {
  isLoading: boolean;
  isAuthenticated: boolean;
  user: User | null;
  token: string | null;
  preferences: SessionPreferences | null;
  login: (redirectUri?: string, provider?: string) => void;
  logout: () => Promise<void>;
  refreshAuth: () => Promise<void>;
};

const AuthContext = React.createContext<AuthContextValue | null>(null);

type AuthProviderProps = {
  children: React.ReactNode;
};

export function AuthProvider(props: AuthProviderProps) {
  const [state, setState] = React.useState<{
    isLoading: boolean;
    isAuthenticated: boolean;
    user: User | null;
    token: string | null;
    preferences: SessionPreferences | null;
  }>({
    isLoading: true,
    isAuthenticated: false,
    user: null,
    token: null,
    preferences: null,
  });

  const initAuth = React.useCallback(async () => {
    if (publicBrowser()) {
      clearAuthData();
      setState((prev) => ({ ...prev, isLoading: false }));
      return;
    }
    // SSR check
    if (typeof window === "undefined" || !globalThis.localStorage) {
      setState((prev) => ({ ...prev, isLoading: false }));
      return;
    }

    const locale = getCurrentLocale();
    const tokenAtStart = getAuthToken();

    // Single consolidated call: validates session cookie, returns auth + preferences
    const result = await getSessionCurrent(locale);

    if (result.authenticated && result.token !== undefined) {
      // User is authenticated - update local storage and state
      setAuthToken(result.token, result.expires_at ?? Date.now() + 24 * 60 * 60 * 1000);

      // Combine user data with profile slug and accessible profiles
      const individualProfile: IndividualProfile | undefined =
        result.selected_profile !== undefined && result.selected_profile !== null
          ? {
              id: result.selected_profile.id,
              slug: result.selected_profile.slug,
              kind: result.selected_profile.kind,
              // IndividualProfile.title is required but the session's title is optional
              title: result.selected_profile.title ?? "",
              profile_picture_uri: result.selected_profile.profile_picture_uri,
              points: result.selected_profile.points,
            }
          : undefined;

      const userData: User | null =
        result.user !== undefined && result.user !== null
          ? {
              ...result.user,
              individual_profile_slug: result.selected_profile?.slug,
              individual_profile: individualProfile,
              accessible_profiles: result.accessible_profiles,
              total_pending_envelopes: result.total_pending_envelopes,
            }
          : null;

      localStorage.setItem("auth_session", JSON.stringify({ user: userData }));
      setState({
        isLoading: false,
        isAuthenticated: true,
        user: userData,
        token: result.token,
        preferences: result.preferences ?? null,
      });
    } else {
      // User is NOT authenticated - clear any stale local data
      // This ensures logout on one domain propagates to all domains.
      // Skip it when the stored token changed while the request was in flight: the OAuth callback page stores a fresh
      // token and navigates away while this call (made without it) is still pending, and wiping it would undo the login.
      if (getAuthToken() === tokenAtStart) {
        clearAuthData();
      }
      setState({
        isLoading: false,
        isAuthenticated: false,
        user: null,
        token: null,
        preferences: result.preferences ?? null,
      });
    }
  }, []);

  React.useEffect(() => {
    initAuth();
  }, [initAuth]);

  // Auto-refresh token before expiration
  React.useEffect(() => {
    if (!state.isAuthenticated || state.token === null) {
      return;
    }

    const checkAndRefresh = async () => {
      if (isTokenExpiringSoon()) {
        const locale = getCurrentLocale();
        const result = await refreshTokenRequest(locale);
        if (result !== null) {
          setState((prev) => ({
            ...prev,
            token: result.token,
          }));
        }
      }
    };

    // Check every minute
    const interval = setInterval(checkAndRefresh, 60 * 1000);
    return () => clearInterval(interval);
  }, [state.isAuthenticated, state.token]);

  const login = React.useCallback((redirectUri?: string, provider = "github") => {
    const locale = getCurrentLocale();
    const backendUri = getBackendUri();

    // Build the callback URL using URL API to avoid double-encoding
    const origin = publicBrowser() ? new URL(siteConfig.host).origin : globalThis.location.origin;
    const callbackUrlObj = new URL(`${origin}/auth/callback`);
    // Profile membership links already include the locale and profile slug on the main site.
    callbackUrlObj.searchParams.set("redirect", redirectUri ?? `/${locale}`);

    const loginUrlObj = new URL(`${backendUri}/${locale}/auth/${provider}/login`);
    loginUrlObj.searchParams.set("redirect_uri", callbackUrlObj.toString());

    if (globalThis.location !== undefined) {
      globalThis.location.href = loginUrlObj.toString();
    }
  }, []);

  const logout = React.useCallback(async () => {
    const locale = getCurrentLocale();
    const backendUri = getBackendUri();

    // Call backend logout endpoint
    try {
      await fetch(`${backendUri}/${locale}/auth/logout`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(state.token !== null ? { Authorization: `Bearer ${state.token}` } : {}),
        },
      });
    } catch {
      // Ignore logout errors
    }

    // Clear local storage using centralized function
    clearAuthData();

    // Navigate to home - force page reload to clear state
    if (typeof window !== "undefined") {
      globalThis.location.href = `/${locale}`;
    }
  }, [state.token]);

  const refreshAuth = React.useCallback(async () => {
    setState((prev) => ({ ...prev, isLoading: true }));
    try {
      await initAuth();
    } catch {
      // Ensure isLoading is reset even if initAuth fails unexpectedly
      setState((prev) => ({ ...prev, isLoading: false }));
    }
  }, [initAuth]);

  const value = React.useMemo(
    () => ({
      ...state,
      login,
      logout,
      refreshAuth,
    }),
    [state, login, logout, refreshAuth],
  );

  return <AuthContext.Provider value={value}>{props.children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (ctx === null) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
