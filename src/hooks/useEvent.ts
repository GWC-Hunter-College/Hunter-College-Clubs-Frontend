import { useCallback } from "react";
import useApi from "./useApi";
import useLoad from "./useLoad";

/** One posted or cancelled event. A draft counts as not found here. */
export default function useEvent(eventId?: string) {
  const api = useApi();
  const load = useCallback(() => api.getEvent(eventId!), [api, eventId]);
  const { data: event, ...rest } = useLoad(eventId ? load : null);
  return { event, notFound: rest.error?.status === 404 || rest.error?.status === 400, ...rest };
}
