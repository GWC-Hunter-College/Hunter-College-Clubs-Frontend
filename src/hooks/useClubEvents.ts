import { useCallback } from "react";
import { everyPage } from "../api";
import useApi from "./useApi";
import useLoad from "./useLoad";
import type { Event } from "../types/events";

const NONE: Event[] = [];

/** All of a club's posted and cancelled events. Drafts are in useDrafts. */
export default function useClubEvents(clubId?: string) {
  const api = useApi();
  const load = useCallback(() => everyPage((page) => api.listClubEvents(clubId!, page)), [api, clubId]);
  const { data, ...rest } = useLoad(clubId ? load : null);
  return { events: data ?? NONE, ...rest };
}
