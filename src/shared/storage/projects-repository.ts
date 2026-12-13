import * as v from 'valibot';
import pLimit from 'p-limit';
import { STORAGE_KEYS, STORAGE_SCHEMA_VERSION } from '../constants';
import type { RepoRef } from '../github/repo-input';
import { repoFullName, repoKey } from '../github/repo-input';
import type { KeyValueStorage } from './key-value-storage';
import { loadDocument, saveDocument } from './document-store';
import type { DocumentDefinition } from './document-store';
import { IsoTimestampSchema } from './schema-primitives';

const ProjectSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
  owner: v.pipe(v.string(), v.minLength(1)),
  repo: v.pipe(v.string(), v.minLength(1)),
  addedAt: IsoTimestampSchema,
});

const ProjectsDocumentSchema = v.object({
  version: v.literal(STORAGE_SCHEMA_VERSION),
  items: v.array(ProjectSchema),
});

type ProjectsDocument = v.InferOutput<typeof ProjectsDocumentSchema>;

export type Project = ProjectsDocument['items'][number];

export type AddProjectResult =
  | { readonly ok: true; readonly project: Project }
  | { readonly ok: false; readonly reason: 'duplicate'; readonly project: Project };

export interface ProjectsRepositoryDeps {
  readonly now?: () => Date;
  readonly generateId?: () => string;
}

const definition: DocumentDefinition<ProjectsDocument> = {
  key: STORAGE_KEYS.projects,
  schema: ProjectsDocumentSchema,
  createDefault: () => ({ version: STORAGE_SCHEMA_VERSION, items: [] }),
  migrations: {},
};

/** The list of GitHub projects the user added, in the order they were added. */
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
}

export function projectFullName(project: Project): string {
  return repoFullName({ owner: project.owner, repo: project.repo });
}

export function projectRepo(project: Project): RepoRef {
  return { owner: project.owner, repo: project.repo };
}
