import { useMemo, useRef } from "react";
import { createApi } from "../api";
import type { Api } from "../api";
import { useAuthInfo } from "../types/auth";

/** The API as the current visitor. It stays the same object when their token is renewed. */
export default function useApi(): Api {
  const auth = useAuthInfo();
  const latest = useRef(auth);
  latest.current = auth;
  return useMemo(() => createApi(() => latest.current.getAccessToken()), []);
}
