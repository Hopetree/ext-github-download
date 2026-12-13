import { AppError } from '../errors';

export type Unsubscribe = () => void;

/** Minimal key/value contract implemented over a `chrome.storage` area. */
export interface KeyValueStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  /** Calls `listener` whenever `key` changes, from any extension context. */
  onChange(key: string, listener: () => void): Unsubscribe;
}

/** The part of a `chrome.storage` area the adapter relies on; small enough to fake in tests. */
export interface StorageAreaLike {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
  onChanged: {
    addListener(listener: (changes: Record<string, unknown>) => void): void;
    removeListener(listener: (changes: Record<string, unknown>) => void): void;
  };
}

/**
 * Persistent storage: survives browser restarts. Chrome only exposes `chrome.storage` to
 * extensions that declare the "storage" permission.
 */
export function createLocalKeyValueStorage(): KeyValueStorage {
  return createKeyValueStorageForArea(chrome.storage.local);
}

export function createKeyValueStorageForArea(area: StorageAreaLike): KeyValueStorage {
  return {
    async get(key) {
      try {
        const items = await area.get(key);
        return items[key];
      } catch (error) {
        throw storageError('read', key, error);
      }
    },
    async set(key, value) {
      try {
        await area.set({ [key]: value });
      } catch (error) {
        throw storageError('write', key, error);
      }
    },
    async remove(key) {
      try {
        await area.remove(key);
      } catch (error) {
        throw storageError('remove', key, error);
      }
    },
    onChange(key, listener) {
      const handler = (changes: Record<string, unknown>) => {
        if (key in changes) {
          listener();
        }
      };
      area.onChanged.addListener(handler);
      return () => {
        area.onChanged.removeListener(handler);
      };
    },
  };
}

function storageError(operation: string, key: string, cause: unknown): AppError {
  const reason = cause instanceof Error ? cause.message : String(cause);
  return new AppError(
    'STORAGE',
    `Could not ${operation} "${key}" from extension storage: ${reason}`,
    { key, operation },
    { cause },
  );
}
