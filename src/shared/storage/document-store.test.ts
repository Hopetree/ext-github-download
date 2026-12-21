import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { STORAGE_SCHEMA_VERSION } from '../constants';
import { AppError } from '../errors';
import { createMemoryKeyValueStorage } from '../../testing/memory-key-value-storage';
import { decodeDocument, loadDocument, saveDocument } from './document-store';
import type { DocumentDefinition, Migration } from './document-store';
import type { KeyValueStorage } from './key-value-storage';

interface Greeting {
  readonly version: number;
  readonly text: string;
}

// Exercises the migration chain with a synthetic three-version history. The real documents
// start at version 1 and therefore register no migrations yet.
const CURRENT = 3;
const schema = v.object({ version: v.literal(3), text: v.string() });
const createDefault = (): Greeting => ({ version: 3, text: 'hello' });

const uppercaseText: Migration = (old) => {
  const previous = old as { text: unknown };
  return { ...previous, version: 2, text: String(previous.text).toUpperCase() };
};
const bumpToV3: Migration = (old) => ({ ...(old as object), version: 3 });

const definition: DocumentDefinition<Greeting> = {
  key: 'greeting',
  schema,
  createDefault,
  migrations: { 1: uppercaseText, 2: bumpToV3 },
};

const decode = (raw: unknown, target: DocumentDefinition<Greeting> = definition) =>
  decodeDocument(raw, target, CURRENT);
const load = (storage: KeyValueStorage) => loadDocument(storage, definition, CURRENT);
const save = (storage: KeyValueStorage, value: Greeting) =>
  saveDocument(storage, definition, value);

describe('decodeDocument', () => {
  it('returns the default document, not marked recovered, when nothing is stored', () => {
    expect(decode(undefined)).toEqual({ value: createDefault(), recovered: false });
  });

  it('accepts data of the current version', () => {
    expect(decode({ version: 3, text: 'hi' })).toEqual({
      value: { version: 3, text: 'hi' },
      recovered: false,
    });
  });

  it('runs stored data through every migration up to the current version', () => {
    expect(decode({ version: 1, text: 'old' })).toEqual({
      value: { version: 3, text: 'OLD' },
      recovered: false,
    });
    expect(decode({ version: 2, text: 'old' })).toEqual({
      value: { version: 3, text: 'old' },
      recovered: false,
    });
  });

  it('falls back to the default when a migration step is missing', () => {
    const withoutStep: DocumentDefinition<Greeting> = {
      ...definition,
      migrations: { 1: uppercaseText },
    };

    expect(decode({ version: 1, text: 'old' }, withoutStep)).toEqual({
      value: createDefault(),
      recovered: true,
    });
    expect(decode({ version: 0, text: 'x' })).toEqual({ value: createDefault(), recovered: true });
  });

  it('falls back to the default when a migration throws', () => {
    const throwing: DocumentDefinition<Greeting> = {
      ...definition,
      migrations: {
        1: () => {
          throw new Error('unrecognised legacy layout');
        },
      },
    };

    expect(decode({ version: 1, text: 'old' }, throwing)).toEqual({
      value: createDefault(),
      recovered: true,
    });
  });

  it('recovers instead of hanging when migrations never advance the stored version', () => {
    const stuck: DocumentDefinition<Greeting> = {
      ...definition,
      migrations: { 1: (old) => old, 2: (old) => old },
    };

    expect(decode({ version: 1, text: 'old' }, stuck)).toEqual({
      value: createDefault(),
      recovered: true,
    });
  });

  it('falls back to the default when the migrated data does not match the schema', () => {
    expect(decode({ version: 2, text: 42 })).toEqual({ value: createDefault(), recovered: true });
  });

  it('falls back to the default when data was written by a newer extension version', () => {
    expect(decode({ version: 4, text: 'future' })).toEqual({
      value: createDefault(),
      recovered: true,
    });
  });

  it.each([
    ['a non-object', 'corrupt'],
    ['an array', [1, 2]],
    ['null', null],
    ['an object without a version', { text: 'hi' }],
    ['an object with a non-numeric version', { version: '3', text: 'hi' }],
    ['a fractional version', { version: 2.5, text: 'hi' }],
    ['a negative version', { version: -1, text: 'hi' }],
    ['data violating the schema', { version: 3, text: 42 }],
  ])('recovers the default from %s', (_label, raw) => {
    expect(decode(raw)).toEqual({ value: createDefault(), recovered: true });
  });

  it('ignores unknown keys when validating, so extra fields never make data unreadable', () => {
    expect(decode({ version: 3, text: 'hi', extra: 1 })).toEqual({
      value: { version: 3, text: 'hi' },
      recovered: false,
    });
  });

  it('defaults to the schema version the application is built with', () => {
    const live: DocumentDefinition<Greeting> = {
      key: 'greeting',
      schema: v.object({ version: v.literal(STORAGE_SCHEMA_VERSION), text: v.string() }),
      createDefault: () => ({ version: STORAGE_SCHEMA_VERSION, text: 'live' }),
      migrations: {},
    };

    expect(decodeDocument({ version: STORAGE_SCHEMA_VERSION, text: 'ok' }, live)).toEqual({
      value: { version: STORAGE_SCHEMA_VERSION, text: 'ok' },
      recovered: false,
    });
    expect(
      decodeDocument({ version: STORAGE_SCHEMA_VERSION + 1, text: 'future' }, live).recovered,
    ).toBe(true);
  });
});

describe('loadDocument', () => {
  it('reads and returns the stored document', async () => {
    const storage = createMemoryKeyValueStorage();
    await storage.set('greeting', { version: 3, text: 'stored' });

    expect(await load(storage)).toEqual({
      value: { version: 3, text: 'stored' },
      recovered: false,
    });
  });

  it('returns the default without writing when nothing is stored', async () => {
    const storage = createMemoryKeyValueStorage();

    expect(await load(storage)).toEqual({ value: createDefault(), recovered: false });
    expect(await storage.get('greeting')).toBeUndefined();
  });

  it('repairs unusable stored data with the default document', async () => {
    const storage = createMemoryKeyValueStorage();
    await storage.set('greeting', 'corrupt');

    const outcome = await load(storage);

    expect(outcome.recovered).toBe(true);
    expect(await storage.get('greeting')).toEqual(createDefault());
  });

  it('does not rewrite migrated data until it is saved again', async () => {
    const storage = createMemoryKeyValueStorage();
    await storage.set('greeting', { version: 1, text: 'old' });

    const outcome = await load(storage);

    expect(outcome).toEqual({ value: { version: 3, text: 'OLD' }, recovered: false });
    expect(await storage.get('greeting')).toEqual({ version: 1, text: 'old' });
  });

  it('propagates a storage error unchanged instead of masking it as recovered data', async () => {
    // Turning a failed read into a default document would silently discard user data.
    const storage: KeyValueStorage = {
      ...createMemoryKeyValueStorage(),
      get: () => Promise.reject(new AppError('STORAGE', 'read failed')),
    };

    await expect(load(storage)).rejects.toMatchObject({ code: 'STORAGE' });
  });
});

describe('saveDocument', () => {
  it('strips unknown keys before writing', async () => {
    const storage = createMemoryKeyValueStorage();

    const valueWithExtraField: Greeting & { extra: number } = { version: 3, text: 'hi', extra: 1 };
    await save(storage, valueWithExtraField);

    expect(await storage.get('greeting')).toEqual({ version: 3, text: 'hi' });
  });

  it('refuses to store a value that violates the schema', async () => {
    const storage = createMemoryKeyValueStorage();

    await expect(
      save(storage, { version: 3, text: 42 } as unknown as Greeting),
    ).rejects.toThrowError(/invalid document/);
    expect(await storage.get('greeting')).toBeUndefined();
  });

  it('propagates a failing write unchanged', async () => {
    const storage: KeyValueStorage = {
      ...createMemoryKeyValueStorage(),
      set: () => Promise.reject(new AppError('STORAGE', 'write failed')),
    };

    await expect(save(storage, createDefault())).rejects.toMatchObject({ code: 'STORAGE' });
  });
});
