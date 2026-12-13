import type { KeyValueStorage } from '../shared/storage/key-value-storage';
import { createMemoryKeyValueStorage } from './memory-key-value-storage';

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * In-memory `KeyValueStorage` that answers on a later task, as Chrome's storage does. It
 * makes interleaved read-modify-write cycles observable in tests.
 */
export function createSlowKeyValueStorage(
  inner: KeyValueStorage = createMemoryKeyValueStorage(),
): KeyValueStorage {
  return {
    async get(key) {
      await tick();
      return inner.get(key);
    },
    async set(key, value) {
      await tick();
      await inner.set(key, value);
    },
    async remove(key) {
      await tick();
      await inner.remove(key);
    },
    onChange: (key, listener) => inner.onChange(key, listener),
  };
}
