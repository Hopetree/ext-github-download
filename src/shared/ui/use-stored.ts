import { useEffect, useRef, useState } from 'preact/hooks';
import { AppError } from '../errors';
import type { KeyValueStorage } from '../storage/key-value-storage';

export interface WatchedKey {
  readonly storage: KeyValueStorage;
  readonly key: string;
}

export interface StoredValue<T> {
  /** The last successfully loaded value; `undefined` until the first load succeeded. */
  readonly value: T | undefined;
  /** The failure of the most recent load attempt, if any; `value` is kept when there is one. */
  readonly error: AppError | undefined;
  /** Triggers a reload without waiting for a storage change. */
  readonly reload: () => void;
}

/**
 * Loads a value asynchronously and reloads it whenever one of the watched storage keys
 * changes, no matter which extension context wrote it.
 */
export function useStored<T>(
  load: () => Promise<T>,
  watch: readonly WatchedKey[] = [],
): StoredValue<T> {
  const [state, setState] = useState<{ value: T | undefined; error: AppError | undefined }>({
    value: undefined,
    error: undefined,
  });
  const [attempt, setAttempt] = useState(0);
  // The loader closure changes on every render; the latest one is read through a ref so the
  // loading effect only re-runs for a reload, not for every render.
  const loadRef = useRef(load);
  loadRef.current = load;
  const watchKey = watch.map((entry) => entry.key).join('\u0000');

  useEffect(() => {
    let cancelled = false;
    loadRef.current().then(
      (value) => {
        if (!cancelled) {
          setState({ value, error: undefined });
        }
      },
      (error: unknown) => {
        if (!cancelled) {
          setState((previous) => ({ value: previous.value, error: AppError.from(error) }));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, watchKey]);

  useEffect(() => {
    const unsubscribes = watch.map((entry) =>
      entry.storage.onChange(entry.key, () => setAttempt((current) => current + 1)),
    );
    return () => {
      for (const unsubscribe of unsubscribes) {
        unsubscribe();
      }
    };
    // Subscriptions only depend on which keys are watched, not on the identities in `watch`.
  }, [watchKey]);

  return {
    value: state.value,
    error: state.error,
    reload: () => setAttempt((current) => current + 1),
  };
}
