import * as v from 'valibot';
import pLimit from 'p-limit';
import { STORAGE_KEYS, STORAGE_SCHEMA_VERSION } from '../constants';
import { AppError } from '../errors';
import type { RepoRef } from '../github/repo-input';
import { repoFullName, repoKey } from '../github/repo-input';
import { TARGET_PATTERN_MAX_LENGTH, validateTargetPattern } from '../github/target-pattern';
import type { KeyValueStorage } from './key-value-storage';
import { loadDocument, saveDocument } from './document-store';
import type { DocumentDefinition, Migration } from './document-store';
import { IsoTimestampSchema } from './schema-primitives';

const ProjectSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
  owner: v.pipe(v.string(), v.minLength(1)),
  repo: v.pipe(v.string(), v.minLength(1)),
  addedAt: IsoTimestampSchema,
  /** Case-insensitive regular expression selecting which release files are shown; null = all. */
  pattern: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(TARGET_PATTERN_MAX_LENGTH))),
});

const ProjectsDocumentSchema = v.object({
  version: v.literal(STORAGE_SCHEMA_VERSION),
  items: v.array(ProjectSchema),
});

export type ProjectsDocument = v.InferOutput<typeof ProjectsDocumentSchema>;

export type Project = ProjectsDocument['items'][number];

export function defaultProjectsDocument(): ProjectsDocument {
  return { version: STORAGE_SCHEMA_VERSION, items: [] };
}

/** Validates a stored or synced projects document; null when it does not match the schema. */
export function parseProjectsDocument(value: unknown): ProjectsDocument | null {
  const result = v.safeParse(ProjectsDocumentSchema, value);
  return result.success ? result.output : null;
}

/** Field-by-field comparison so JSON key order never causes a false mismatch. */
export function projectsDocumentsEqual(left: ProjectsDocument, right: ProjectsDocument): boolean {
  if (left.version !== right.version || left.items.length !== right.items.length) {
    return false;
  }
  return left.items.every((item, index) => {
    const other = right.items[index];
    return (
      other !== undefined &&
      item.id === other.id &&
      item.owner === other.owner &&
      item.repo === other.repo &&
      item.addedAt === other.addedAt &&
      item.pattern === other.pattern
    );
  });
}

export type AddProjectResult =
  | { readonly ok: true; readonly project: Project }
  | { readonly ok: false; readonly reason: 'duplicate'; readonly project: Project };

export interface ProjectsRepositoryDeps {
  readonly now?: () => Date;
  readonly generateId?: () => string;
}

/** Version 1 documents predate per-project file-name patterns. */
const addPattern: Migration = (previous) => {
  const document = previous as { items?: unknown };
  if (!Array.isArray(document.items)) {
    return previous; // Not a document this migration understands; validation will reject it.
  }
  return {
    ...document,
    version: 2,
    items: (document.items as unknown[]).map((item: unknown) =>
      typeof item === 'object' && item !== null && !Array.isArray(item)
        ? { ...item, pattern: null }
        : item,
    ),
  };
};

const definition: DocumentDefinition<ProjectsDocument> = {
  key: STORAGE_KEYS.projects,
  schema: ProjectsDocumentSchema,
  createDefault: defaultProjectsDocument,
  migrations: { 1: addPattern },
};

/** The list of GitHub projects the user added, in the user's order. */
export class ProjectsRepository {
  private readonly storage: KeyValueStorage;
  private readonly now: () => Date;
  private readonly generateId: () => string;
  /**
   * Every write reads the document, changes it and writes it back. Running writes one at a
   * time keeps two quick additions (e.g. a double click) from overwriting each other.
   */
  private readonly writes = pLimit(1);

  constructor(storage: KeyValueStorage, deps: ProjectsRepositoryDeps = {}) {
    this.storage = storage;
    this.now = deps.now ?? (() => new Date());
    this.generateId = deps.generateId ?? (() => crypto.randomUUID());
  }

  async list(): Promise<readonly Project[]> {
    return (await loadDocument(this.storage, definition)).value.items;
  }

  /** Appends a project. Repositories are unique ignoring case; the existing entry is returned. */
  add(repo: RepoRef): Promise<AddProjectResult> {
    return this.writes(() => this.addOne(repo));
  }

  /** Removes a project. Returns whether it existed. */
  remove(id: string): Promise<boolean> {
    return this.writes(() => this.removeOne(id));
  }

  /**
   * Sets the file-name pattern of a project, or clears it with null. Throws INVALID_INPUT
   * when the pattern is not a usable regular expression. Returns whether the project existed.
   */
  setPattern(id: string, pattern: string | null): Promise<boolean> {
    return this.writes(() => this.setPatternOne(id, pattern));
  }

  /**
   * Moves a project to a zero-based position, keeping the other projects' relative order.
   * Positions past either end are clamped. Returns whether the project existed.
   */
  move(id: string, toIndex: number): Promise<boolean> {
    return this.writes(() => this.moveOne(id, toIndex));
  }

  private async addOne(repo: RepoRef): Promise<AddProjectResult> {
    const key = repoKey(repo);
    const document = (await loadDocument(this.storage, definition)).value;
    const existing = document.items.find((project) => repoKey(project) === key);
    if (existing) {
      return { ok: false, reason: 'duplicate', project: existing };
    }
    const project: Project = {
      id: this.generateId(),
      owner: repo.owner,
      repo: repo.repo,
      addedAt: this.now().toISOString(),
      pattern: null,
    };
    await saveDocument(this.storage, definition, {
      ...document,
      items: [...document.items, project],
    });
    return { ok: true, project };
  }

  private async removeOne(id: string): Promise<boolean> {
    const document = (await loadDocument(this.storage, definition)).value;
    const remaining = document.items.filter((project) => project.id !== id);
    if (remaining.length === document.items.length) {
      return false;
    }
    await saveDocument(this.storage, definition, { ...document, items: remaining });
    return true;
  }

  private async setPatternOne(id: string, pattern: string | null): Promise<boolean> {
    const check = validateTargetPattern(pattern ?? '');
    if (!check.ok) {
      throw new AppError('INVALID_INPUT', check.message);
    }
    const document = (await loadDocument(this.storage, definition)).value;
    if (!document.items.some((project) => project.id === id)) {
      return false;
    }
    await saveDocument(this.storage, definition, {
      ...document,
      items: document.items.map((project) =>
        project.id === id ? { ...project, pattern: check.pattern } : project,
      ),
    });
    return true;
  }

  private async moveOne(id: string, toIndex: number): Promise<boolean> {
    if (!Number.isInteger(toIndex)) {
      throw new AppError('INVALID_INPUT', `Destination position ${toIndex} is not an integer`);
    }
    const document = (await loadDocument(this.storage, definition)).value;
    const fromIndex = document.items.findIndex((project) => project.id === id);
    if (fromIndex === -1) {
      return false;
    }
    const targetIndex = Math.min(document.items.length - 1, Math.max(0, toIndex));
    if (targetIndex === fromIndex) {
      return true;
    }
    const items = [...document.items];
    const [moved] = items.splice(fromIndex, 1);
    if (!moved) {
      return false; // Unreachable after findIndex, but keeps the type honest.
    }
    items.splice(targetIndex, 0, moved);
    await saveDocument(this.storage, definition, { ...document, items });
    return true;
  }
}

export function projectFullName(project: Project): string {
  return repoFullName({ owner: project.owner, repo: project.repo });
}

export function projectRepo(project: Project): RepoRef {
  return { owner: project.owner, repo: project.repo };
}
