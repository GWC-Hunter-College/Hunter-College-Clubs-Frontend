import useApi from "./useApi";
import useLoad from "./useLoad";
import type { Club } from "../types/club";

const NONE: Club[] = [];

/** Every verified club, by name. */
export default function useClubs() {
  const api = useApi();
  const { data, ...rest } = useLoad(api.listClubs);
  return { clubs: data ?? NONE, ...rest };
}
