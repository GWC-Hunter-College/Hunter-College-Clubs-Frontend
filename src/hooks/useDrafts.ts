import { useCallback } from "react";
import { everyPage } from "../api";
import useApi from "./useApi";
import useLoad from "./useLoad";
import { useAuthInfo } from "../types/auth";
import type { Event } from "../types/events";

const NONE: Event[] = [];

/** The drafts of clubs the visitor manages. The API refuses to show them any others. */
export default function useDrafts(clubIds: number[]) {
  const api = useApi();
  const { signedIn } = useAuthInfo();
  const key = [...clubIds].sort((a, b) => a - b).join(",");
  const load = useCallback(async () => {
    const perClub = await Promise.all(key.split(",").map((id) => everyPage((page) => api.listClubDrafts(id, page))));
    // A draft that two of the clubs host together comes back from both.
    return [...new Map(perClub.flat().map((draft) => [draft.id, draft])).values()];
  }, [api, key]);
  const { data, ...rest } = useLoad(signedIn && key ? load : null);
  return { drafts: data ?? NONE, ...rest };
}
