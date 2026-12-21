import * as v from 'valibot';
import pLimit from 'p-limit';
import { STORAGE_KEYS, STORAGE_SCHEMA_VERSION } from '../constants';
import { AppError } from '../errors';
import type { KeyValueStorage } from './key-value-storage';
import { loadDocument, saveDocument } from './document-store';
import type { DocumentDefinition, Migration } from './document-store';

const TOKEN_MAX_LENGTH = 255;

const AuthDocumentSchema = v.object({
  version: v.literal(STORAGE_SCHEMA_VERSION),
  token: v.nullable(v.string()),
  /** The GitHub login the token was confirmed with; null when unknown. */
  login: v.nullable(v.string()),
});

type AuthDocument = v.InferOutput<typeof AuthDocumentSchema>;

/** The configured access token, if any. The token is never rendered anywhere in the UI. */
export interface AuthState {
  readonly token: string | null;
  readonly login: string | null;
}

/** The layout did not change between version 1 and 2; only the version number moves on. */
const bumpFromVersion1: Migration = (previous) =>
  typeof previous === 'object' && previous !== null ? { ...previous, version: 2 } : previous;

const definition: DocumentDefinition<AuthDocument> = {
  key: STORAGE_KEYS.auth,
  schema: AuthDocumentSchema,
  createDefault: () => ({ version: STORAGE_SCHEMA_VERSION, token: null, login: null }),
  migrations: { 1: bumpFromVersion1 },
};

/**
 * Stores the optional GitHub access token in the extension's local storage. It is only sent
 * to `api.github.com` as an `Authorization` header; it is never logged or synced.
 */
export class AuthRepository {
  private readonly storage: KeyValueStorage;
  private readonly writes = pLimit(1);

  constructor(storage: KeyValueStorage) {
    this.storage = storage;
  }

  async get(): Promise<AuthState> {
    const document = (await loadDocument(this.storage, definition)).value;
    return { token: document.token, login: document.login };
  }

  async getToken(): Promise<string | null> {
    return (await this.get()).token;
  }

  /** Stores a token that a caller has already checked with GitHub. */
  async save(token: string, login: string | null): Promise<void> {
    const normalized = normalizeToken(token);
    return this.writes(async () => {
      const document = (await loadDocument(this.storage, definition)).value;
      await saveDocument(this.storage, definition, {
        ...document,
        token: normalized,
        login,
      });
    });
  }

  clear(): Promise<void> {
    return this.writes(async () => {
      const document = (await loadDocument(this.storage, definition)).value;
      await saveDocument(this.storage, definition, { ...document, token: null, login: null });
    });
  }
}

/** Tokens are opaque, but they never contain whitespace; anything else is a paste error. */
export function normalizeToken(token: string): string {
  const trimmed = token.trim();
  if (trimmed === '' || trimmed.length > TOKEN_MAX_LENGTH || /\s/.test(trimmed)) {
    throw new AppError('INVALID_INPUT', 'The access token is not a valid token string');
  }
  return trimmed;
}
