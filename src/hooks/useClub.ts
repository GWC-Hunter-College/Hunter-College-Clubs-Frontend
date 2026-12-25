import { useCallback } from "react";
import useApi from "./useApi";
import useLoad from "./useLoad";

export default function useClub(clubId?: string) {
  const api = useApi();
  const load = useCallback(() => api.getClub(clubId!), [api, clubId]);
  const { data: club, ...rest } = useLoad(clubId ? load : null);
  return { club, notFound: rest.error?.status === 404 || rest.error?.status === 400, ...rest };
}
