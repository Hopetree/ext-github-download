import * as v from 'valibot';
import { STORAGE_SCHEMA_VERSION } from '../constants';
import type { KeyValueStorage } from './key-value-storage';

/** Converts data written by an older extension version to the next schema version. */
export type Migration = (previous: unknown) => unknown;

export interface DocumentDefinition<T> {
  readonly key: string;
  readonly schema: v.GenericSchema<T>;
  readonly createDefault: () => T;
  /** Keyed by the schema version the stored data is migrating *from*. */
  readonly migrations: Readonly<Record<number, Migration>>;
}

export interface LoadOutcome<T> {
  readonly value: T;
  /** True when stored data was unusable and the default document was used instead. */
  readonly recovered: boolean;
}

interface VersionedRecord {
  readonly version?: unknown;
}

/**
 * Validates stored data against the current schema. Data written by an older version runs
 * through the registered migrations first; data that cannot be migrated or validated falls
 * back to the default document. Never throws and never loops: the migration count is driven
 * by the stored version, not by what a migration writes.
 */
export function decodeDocument<T>(
  raw: unknown,
  definition: DocumentDefinition<T>,
  currentVersion: number = STORAGE_SCHEMA_VERSION,
): LoadOutcome<T> {
  if (raw === undefined) {
    return { value: definition.createDefault(), recovered: false };
  }
  const recovered = (): LoadOutcome<T> => ({
    value: definition.createDefault(),
    recovered: true,
  });
  const version = isVersionedRecord(raw) ? raw.version : undefined;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return recovered();
  }
  if (version > currentVersion) {
    // Written by a newer extension version; this version must not guess at its meaning.
    return recovered();
  }

  let data: unknown = raw;
  for (let from = version; from < currentVersion; from += 1) {
    const migrate = definition.migrations[from];
    if (!migrate) {
      return recovered();
    }
    try {
      data = migrate(data);
    } catch {
      return recovered();
    }
  }

  const result = v.safeParse(definition.schema, data);
  return result.success ? { value: result.output, recovered: false } : recovered();
}

/** Loads a document and, when the stored data was unusable, repairs it with the default. */
export async function loadDocument<T>(
  storage: KeyValueStorage,
  definition: DocumentDefinition<T>,
  currentVersion: number = STORAGE_SCHEMA_VERSION,
): Promise<LoadOutcome<T>> {
  const raw = await storage.get(definition.key);
  const outcome = decodeDocument(raw, definition, currentVersion);
  if (outcome.recovered) {
    await storage.set(definition.key, outcome.value);
  }
  return outcome;
}

/** Validates `value` and writes it. Values that do not match the schema are never stored. */
export async function saveDocument<T>(
  storage: KeyValueStorage,
  definition: DocumentDefinition<T>,
  value: T,
): Promise<void> {
  const result = v.safeParse(definition.schema, value);
  if (!result.success) {
    throw new Error(
      `Refusing to store an invalid document under "${definition.key}" (${result.issues.length} schema issue(s))`,
    );
  }
  await storage.set(definition.key, result.output);
}

function isVersionedRecord(value: unknown): value is VersionedRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
