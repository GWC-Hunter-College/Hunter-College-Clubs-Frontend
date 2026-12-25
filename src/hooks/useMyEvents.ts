import { useCallback } from "react";
import { everyPage } from "../api";
import useApi from "./useApi";
import useLoad from "./useLoad";
import { useAuthInfo } from "../types/auth";
import type { Event } from "../types/events";

const NONE: Event[] = [];

/** Upcoming events of the signed-in visitor's clubs, soonest first. Empty when signed out. */
export default function useMyEvents() {
  const api = useApi();
  const { signedIn } = useAuthInfo();
  const load = useCallback(() => everyPage((page) => api.listMyEvents({ when: "upcoming", ...page })), [api]);
  const { data, ...rest } = useLoad(signedIn ? load : null);
  return { events: data ?? NONE, ...rest };
}
