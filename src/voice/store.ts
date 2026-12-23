import { useSyncExternalStore } from "react";

/** State that lives outside React, so that a conversation survives a change of page. */
export interface Store<S> {
  get(): S;
  set(change: Partial<S> | ((s: S) => Partial<S>)): void;
  subscribe(listener: () => void): () => void;
  first: S;
}

export function createStore<S extends object>(first: S): Store<S> {
  let state = first;
  const listeners = new Set<() => void>();
  return {
    first,
    get: () => state,
    set(change) {
      const next = typeof change === "function" ? change(state) : change;
      if (Object.entries(next).every(([k, v]) => Object.is(state[k as keyof S], v))) return;
      state = { ...state, ...next };
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** `pick` must return something stable: a value, or a part of the state. */
export function useStore<S extends object, T>(store: Store<S>, pick: (s: S) => T): T {
  return useSyncExternalStore(
    store.subscribe,
    () => pick(store.get()),
    () => pick(store.first)
  );
}
