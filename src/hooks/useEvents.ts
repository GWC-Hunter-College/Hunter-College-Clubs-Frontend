import { useCallback } from "react";
import { everyPage } from "../api";
import useApi from "./useApi";
import useLoad from "./useLoad";
import type { Event } from "../types/events";

const NONE: Event[] = [];

/** Every upcoming event of a verified club, soonest first. Includes cancelled ones. */
export default function useEvents() {
  const api = useApi();
  const load = useCallback(() => everyPage((page) => api.listEvents({ when: "upcoming", ...page })), [api]);
  const { data, ...rest } = useLoad(load);
  return { events: data ?? NONE, ...rest };
}
