import * as v from 'valibot';
import pLimit from 'p-limit';
import { STORAGE_KEYS, STORAGE_SCHEMA_VERSION } from '../constants';
import type { CachedReleases } from '../github/release-cache';
import { CachedReleasesSchema } from '../github/release-cache';
import type { KeyValueStorage } from './key-value-storage';
import { loadDocument, saveDocument } from './document-store';
import type { DocumentDefinition, Migration } from './document-store';

const ReleaseCacheEntrySchema = v.object({
  latest: v.optional(CachedReleasesSchema),
  list: v.optional(CachedReleasesSchema),
});

const ReleaseCacheDocumentSchema = v.object({
  version: v.literal(STORAGE_SCHEMA_VERSION),
  entries: v.record(v.pipe(v.string(), v.minLength(1)), ReleaseCacheEntrySchema),
});

type ReleaseCacheDocument = v.InferOutput<typeof ReleaseCacheDocumentSchema>;

export type ReleaseCacheEntry = ReleaseCacheDocument['entries'][string];

export type ReleaseCacheQuery = keyof ReleaseCacheEntry;

/** The layout did not change between version 1 and 2; only the version number moves on. */
const bumpFromVersion1: Migration = (previous) =>
  typeof previous === 'object' && previous !== null ? { ...previous, version: 2 } : previous;

const definition: DocumentDefinition<ReleaseCacheDocument> = {
  key: STORAGE_KEYS.releaseCache,
  schema: ReleaseCacheDocumentSchema,
  createDefault: () => ({ version: STORAGE_SCHEMA_VERSION, entries: {} }),
  migrations: { 1: bumpFromVersion1 },
};

/**
 * Newest known releases per project (keyed by case-insensitive `owner/repo`). The cache is
 * disposable: it only saves GitHub requests and is rebuilt from the API when dropped.
 */
export class ReleaseCacheRepository {
  private readonly storage: KeyValueStorage;
  /** Writes are read-modify-write of one shared document, so they run one at a time. */
  private readonly writes = pLimit(1);

  constructor(storage: KeyValueStorage) {
    this.storage = storage;
  }

  /** Every cached entry, keyed by case-insensitive `owner/repo`. */
  async listEntries(): Promise<Readonly<Record<string, ReleaseCacheEntry>>> {
    return (await loadDocument(this.storage, definition)).value.entries;
  }

  /** Stores the result of one release query, leaving the project's other query untouched. */
  save(key: string, query: ReleaseCacheQuery, cache: CachedReleases): Promise<void> {
    return this.writes(async () => {
      const entryKey = key.toLowerCase();
      const document = (await loadDocument(this.storage, definition)).value;
      await saveDocument(this.storage, definition, {
        ...document,
        entries: {
          ...document.entries,
          [entryKey]: { ...document.entries[entryKey], [query]: cache },
        },
      });
    });
  }

  /** Drops every entry whose key is not in `keys`, e.g. after projects were removed. */
  retainOnly(keys: readonly string[]): Promise<void> {
    return this.writes(async () => {
      const wanted = new Set(keys.map((key) => key.toLowerCase()));
      const document = (await loadDocument(this.storage, definition)).value;
      const entries = Object.fromEntries(
        Object.entries(document.entries).filter(([key]) => wanted.has(key)),
      );
      await saveDocument(this.storage, definition, { ...document, entries });
    });
  }
}
