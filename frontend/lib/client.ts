import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/**
 * Reads a browser-only value without a hydration mismatch: `server` is used for SSR and
 * the first hydration pass, `get()` afterwards. `get` must return a stable (primitive) value.
 */
export function useClientValue<T>(get: () => T, server: T): T {
  return useSyncExternalStore(noSubscribe, get, () => server);
}

export function useOrigin() {
  return useClientValue(() => location.origin, "");
}
