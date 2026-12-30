import * as v from 'valibot';
import pLimit from 'p-limit';
import { STORAGE_KEYS, STORAGE_SCHEMA_VERSION } from '../constants';
import { AppError } from '../errors';
import { validateMirrorTemplate } from '../github/download-mirror';
import type { KeyValueStorage } from './key-value-storage';
import { loadDocument, saveDocument } from './document-store';
import type { DocumentDefinition } from './document-store';

const DownloadSettingsDocumentSchema = v.object({
  version: v.literal(STORAGE_SCHEMA_VERSION),
  /** `null` means direct GitHub downloads; otherwise a `{url}` mirror template. */
  mirrorTemplate: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(2048))),
});

type DownloadSettingsDocument = v.InferOutput<typeof DownloadSettingsDocumentSchema>;

export type DownloadSettings = DownloadSettingsDocument;

const definition: DocumentDefinition<DownloadSettingsDocument> = {
  key: STORAGE_KEYS.downloadSettings,
  schema: DownloadSettingsDocumentSchema,
  createDefault: () => ({ version: STORAGE_SCHEMA_VERSION, mirrorTemplate: null }),
  migrations: {},
};

/** Local-only download preferences; never synced to DataRoost. */
export class DownloadSettingsRepository {
  private readonly storage: KeyValueStorage;
  private readonly writes = pLimit(1);

  constructor(storage: KeyValueStorage) {
    this.storage = storage;
  }

  async get(): Promise<DownloadSettings> {
    return (await loadDocument(this.storage, definition)).value;
  }

  /** Saves or clears the download mirror template after validating it. */
  setMirrorTemplate(template: string | null): Promise<void> {
    return this.writes(async () => {
      let normalized: string | null = null;
      if (template !== null) {
        const check = validateMirrorTemplate(template);
        if (!check.ok) {
          throw new AppError('INVALID_INPUT', check.message);
        }
        normalized = check.template;
      }
      const document = (await loadDocument(this.storage, definition)).value;
      await saveDocument(this.storage, definition, {
        ...document,
        mirrorTemplate: normalized,
      });
    });
  }
}
