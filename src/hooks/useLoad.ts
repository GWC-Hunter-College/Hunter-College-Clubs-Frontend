import { useCallback, useEffect, useRef, useState } from "react";
import { toApiError } from "../api";
import type { ApiError } from "../api";

type State<T> = { load: (() => Promise<T>) | null; data: T | null; error: ApiError | null };

/**
 * Runs an API read and tracks how it went. Pass a memoized function: a new one starts over,
 * and null means there's nothing to load yet. `reload` keeps showing the old data meanwhile, and
 * if it fails.
 */
export default function useLoad<T>(load: (() => Promise<T>) | null) {
  const [state, setState] = useState<State<T>>({ load: null, data: null, error: null });
  const wanted = useRef(load);

  const reload = useCallback(async () => {
    if (!load) return;
    setState((before) => (before.error ? { load: null, data: null, error: null } : before));
    let after: State<T>;
    try {
      after = { load, data: await load(), error: null };
    } catch (error) {
      after = { load, data: null, error: toApiError(error) };
    }
    if (wanted.current !== load) return;
    setState((before) => (after.error && before.load === load && before.data !== null ? before : after));
  }, [load]);

  useEffect(() => {
    wanted.current = load;
    void reload();
  }, [load, reload]);

  // An answer to an earlier question, such as the previous club, doesn't count.
  const current = load !== null && state.load === load;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: load !== null && !current,
    reload,
  };
}
