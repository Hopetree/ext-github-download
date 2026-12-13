import type { KeyValueStorage, Unsubscribe } from '../shared/storage/key-value-storage';

/** In-memory `KeyValueStorage` for unit tests; mirrors the change notifications of Chrome. */
export function createMemoryKeyValueStorage(): KeyValueStorage {
  const data = new Map<string, unknown>();
  const listeners = new Map<string, Set<() => void>>();

  const notify = (key: string): void => {
    for (const listener of listeners.get(key) ?? []) {
      listener();
    }
  };

  return {
    get: (key) => Promise.resolve(data.get(key)),
    set: (key, value) => {
      data.set(key, structuredClone(value));
      notify(key);
      return Promise.resolve();
    },
    remove: (key) => {
      if (data.delete(key)) {
        notify(key);
      }
      return Promise.resolve();
    },
    onChange: (key, listener): Unsubscribe => {
      const set = listeners.get(key) ?? new Set<() => void>();
      set.add(listener);
      listeners.set(key, set);
      return () => {
        set.delete(listener);
      };
    },
  };
}
