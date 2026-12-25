import { useCallback, useState } from "react";
import { everyPage } from "../api";
import useApi from "./useApi";
import useLoad from "./useLoad";
import type { Event } from "../types/events";

const NONE: Event[] = [];

/** All of a club's upcoming events, soonest first. Includes cancelled ones, and ones it co-hosts. */
export function useUpcomingClubEvents(clubId?: string) {
  const api = useApi();
  const load = useCallback(() => everyPage((page) => api.listClubEvents(clubId!, { when: "upcoming", ...page })), [api, clubId]);
  const { data, ...rest } = useLoad(clubId ? load : null);
  return { events: data ?? NONE, ...rest };
}

const PAGE_SIZE = 50;

type LaterPages = { after: Event[] | null; pages: Event[][]; loading: boolean; failed: boolean };
const NO_PAGES: LaterPages = { after: null, pages: [], loading: false, failed: false };

/**
 * A club's past events, latest first: one page now, and the next with each `loadMore`. The API
 * doesn't say how many there are, so until `hasMore` is false the real count isn't known.
 */
export function usePastClubEvents(clubId?: string) {
  const api = useApi();
  const loadPage = useCallback((page: number) => api.listClubEvents(clubId!, { when: "past", limit: PAGE_SIZE, page }), [api, clubId]);
  const loadFirst = useCallback(() => loadPage(0), [loadPage]);
  const { data: first, loading, error, reload } = useLoad(clubId ? loadFirst : null);

  // Later pages belong to the first page they follow. If that's loaded again, they start over.
  const [state, setState] = useState(NO_PAGES);
  const later = state.after === first ? state : NO_PAGES;
  const pages = first ? [first, ...later.pages] : [];

  const loadMore = async () => {
    const before = { after: first, pages: later.pages };
    const settle = (after: LaterPages) => setState((now) => (now.after === first ? after : now));
    setState({ ...before, loading: true, failed: false });
    try {
      const next = await loadPage(pages.length);
      settle({ ...before, pages: [...before.pages, next], loading: false, failed: false });
    } catch {
      settle({ ...before, loading: false, failed: true });
    }
  };

  return {
    // An event that ends between two loads pushes the rest along, so one can come back twice.
    events: [...new Map(pages.flat().map((event) => [event.id, event])).values()],
    hasMore: pages.length > 0 && pages[pages.length - 1].length === PAGE_SIZE,
    loading,
    error,
    reload,
    loadMore,
    loadingMore: later.loading,
    moreFailed: later.failed,
  };
}

export type PastEvents = ReturnType<typeof usePastClubEvents>;
