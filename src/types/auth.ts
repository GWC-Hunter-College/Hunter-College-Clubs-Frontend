// auth.ts
import { COGNITO_CLIENT_ID, COGNITO_REDIRECT_URI } from "../config";
import { useMemo } from "react";
import { useAuth } from "react-oidc-context";
import type { AuthContextProps } from "react-oidc-context";

export type AuthInfo = {
  email?: string;
  signedIn: boolean;
  /** True while a saved session is being read, before we know if the visitor is signed in. */
  loading: boolean;
  signIn: () => void;
  signOut: () => void;

  accessToken?: string;
  getAccessToken: () => string | null;
};

// Given raw react-oidc-context auth, normalize to our shape
export function deriveAuthInfo(auth: Pick<AuthContextProps, "isLoading" | "isAuthenticated" | "user" | "signinRedirect" | "signoutRedirect">): AuthInfo {
  const email =
    auth?.user?.profile?.email ??
    auth?.user?.profile?.preferred_username ??
    auth?.user?.profile?.name ??
    undefined;

  const signIn =
    typeof auth?.signinRedirect === "function"
      ? () => auth.signinRedirect()
      : () => {};

  const signOut =
    typeof auth?.signoutRedirect === "function"
      ? () =>
          auth.signoutRedirect({
            post_logout_redirect_uri: COGNITO_REDIRECT_URI,
            extraQueryParams: {
              client_id: COGNITO_CLIENT_ID,
              logout_uri: COGNITO_REDIRECT_URI,
            },
          })
      : () => {};

  // react-oidc-context / oidc-client-ts keeps the token here
  const accessToken = auth?.user?.access_token ?? undefined;

  const getAccessToken = () => auth?.user?.access_token ?? null;

  return {
    email,
    signedIn: Boolean(auth?.isAuthenticated),
    loading: Boolean(auth?.isLoading),
    signIn,
    signOut,
    accessToken,
    getAccessToken,
  };
}

export function useAuthInfo(): AuthInfo {
  // Only these parts matter here, and each stays the same until it really changes.
  const { isLoading, isAuthenticated, user, signinRedirect, signoutRedirect } = useAuth();
  return useMemo(
    () => deriveAuthInfo({ isLoading, isAuthenticated, user, signinRedirect, signoutRedirect }),
    [isLoading, isAuthenticated, user, signinRedirect, signoutRedirect],
  );
}
