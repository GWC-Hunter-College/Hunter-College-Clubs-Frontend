import useApi from "./useApi";
import useLoad from "./useLoad";
import { useAuthInfo } from "../types/auth";
import type { Club } from "../types/club";

const NONE: Club[] = [];

/** The signed-in visitor's clubs, each with `role` set. Empty when signed out. */
export default function useMyClubs() {
  const api = useApi();
  const { signedIn, loading: signingIn } = useAuthInfo();
  const { data, loading, ...rest } = useLoad(signedIn ? api.listMyClubs : null);
  return { clubs: data ?? NONE, loading: loading || signingIn, ...rest };
}
