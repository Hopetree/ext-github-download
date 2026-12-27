import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { createMemoryKeyValueStorage } from '../../testing/memory-key-value-storage';
import { createSlowKeyValueStorage } from '../../testing/slow-key-value-storage';
import {
  ProjectsRepository,
  defaultProjectsDocument,
  parseProjectsDocument,
  projectFullName,
  projectRepo,
  projectsDocumentsEqual,
} from './projects-repository';
import type { KeyValueStorage } from './key-value-storage';

const now = () => new Date('2026-06-01T12:00:00.000Z');
let counter = 0;
const generateId = () => `id-${(counter += 1)}`;

function setup(storage: KeyValueStorage = createMemoryKeyValueStorage()): ProjectsRepository {
  return new ProjectsRepository(storage, { now, generateId });
}

describe('ProjectsRepository', () => {
  it('starts empty on a fresh installation', async () => {
    expect(await setup().list()).toEqual([]);
  });

  it('adds projects in the order they were added and keeps the case as typed', async () => {
    const repository = setup();

    const first = await repository.add({ owner: 'octocat', repo: 'Hello-World' });
    await repository.add({ owner: 'OctoCat', repo: 'Spoon-Knife' });

    expect(first).toEqual({
      ok: true,
      project: {
        id: 'id-1',
        owner: 'octocat',
        repo: 'Hello-World',
        addedAt: now().toISOString(),
        pattern: null,
      },
    });
    expect((await repository.list()).map(projectFullName)).toEqual([
      'octocat/Hello-World',
      'OctoCat/Spoon-Knife',
    ]);
  });

  it('rejects a repository that was already added, ignoring case', async () => {
    const repository = setup();
    const first = await repository.add({ owner: 'octocat', repo: 'Hello-World' });
    if (!first.ok) {
      throw new Error('the first project was not added');
    }

    const result = await repository.add({ owner: 'OCTOCAT', repo: 'hello-world' });

    expect(result).toEqual({ ok: false, reason: 'duplicate', project: first.project });
    expect(await repository.list()).toHaveLength(1);
  });

  it('removes a project and reports whether it existed', async () => {
    const repository = setup();
    const { project } = await repository.add({ owner: 'octocat', repo: 'Hello-World' });

    expect(await repository.remove('missing')).toBe(false);
    expect(await repository.remove(project.id)).toBe(true);
    expect(await repository.list()).toEqual([]);
    expect(await repository.remove(project.id)).toBe(false);
  });

  it('moves a project to a new position while keeping the others in order', async () => {
    const repository = setup();
    const first = await repository.add({ owner: 'a', repo: 'one' });
    const second = await repository.add({ owner: 'b', repo: 'two' });
    await repository.add({ owner: 'c', repo: 'three' });

    expect(await repository.move(first.project.id, 2)).toBe(true);
    expect((await repository.list()).map(projectFullName)).toEqual(['b/two', 'c/three', 'a/one']);

    expect(await repository.move(first.project.id, 0)).toBe(true);
    expect(await repository.move(second.project.id, 0)).toBe(true);
    expect((await repository.list()).map(projectFullName)).toEqual(['b/two', 'a/one', 'c/three']);
  });

  it('clamps out-of-range positions and reports unknown projects', async () => {
    const repository = setup();
    const { project } = await repository.add({ owner: 'a', repo: 'one' });
    await repository.add({ owner: 'b', repo: 'two' });

    expect(await repository.move(project.id, 99)).toBe(true);
    expect((await repository.list()).map(projectFullName)).toEqual(['b/two', 'a/one']);

    expect(await repository.move(project.id, -5)).toBe(true);
    expect((await repository.list()).map(projectFullName)).toEqual(['a/one', 'b/two']);

    expect(await repository.move('missing', 0)).toBe(false);
    expect(await repository.move(project.id, 0)).toBe(true);
  });

  it('rejects a non-integer destination position', async () => {
    const repository = setup();
    const { project } = await repository.add({ owner: 'a', repo: 'one' });

    await expect(repository.move(project.id, 1.5)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
  });

  it('does not generate ids for a rejected duplicate', async () => {
    const repository = setup();
    await repository.add({ owner: 'octocat', repo: 'Hello-World' });
    const idsGeneratedSoFar = counter;

    await repository.add({ owner: 'octocat', repo: 'Hello-World' });

    expect(counter).toBe(idsGeneratedSoFar);
  });

  // Chrome's storage answers asynchronously, so two quick additions read the same list unless
  // writes wait for each other; the slow storage reproduces that interleaving.
  it('keeps every project when several are added at the same time', async () => {
    const repository = setup(createSlowKeyValueStorage());

    await Promise.all([
      repository.add({ owner: 'a', repo: 'one' }),
      repository.add({ owner: 'b', repo: 'two' }),
      repository.add({ owner: 'c', repo: 'three' }),
    ]);

    expect((await repository.list()).map(projectFullName)).toEqual(['a/one', 'b/two', 'c/three']);
  });

  it('reports a duplicate when the same repository is added twice at the same time', async () => {
    const repository = setup(createSlowKeyValueStorage());

    const results = await Promise.all([
      repository.add({ owner: 'a', repo: 'one' }),
      repository.add({ owner: 'A', repo: 'ONE' }),
    ]);

    expect(results.map((result) => result.ok)).toEqual([true, false]);
    expect(await repository.list()).toHaveLength(1);
  });

  it('does not resurrect a project that is removed while another one is added', async () => {
    const repository = setup(createSlowKeyValueStorage());
    const added = await repository.add({ owner: 'a', repo: 'gone' });
    if (!added.ok) {
      throw new Error('the project was not added');
    }

    await Promise.all([
      repository.remove(added.project.id),
      repository.add({ owner: 'b', repo: 'kept' }),
    ]);

    expect((await repository.list()).map(projectFullName)).toEqual(['b/kept']);
  });

  it('recovers an empty list when stored data is unusable', async () => {
    const storage = createMemoryKeyValueStorage();
    await storage.set('projects', { version: 1, items: 'not-a-list' });

    expect(await setup(storage).list()).toEqual([]);
    expect(await storage.get('projects')).toEqual({ version: 2, items: [] });
  });

  it('sets, trims and clears the file-name pattern of a project', async () => {
    const repository = setup();
    const { project } = await repository.add({ owner: 'octocat', repo: 'Hello-World' });

    expect(await repository.setPattern(project.id, '  \\.zip$  ')).toBe(true);
    expect((await repository.list())[0]?.pattern).toBe('\\.zip$');

    expect(await repository.setPattern(project.id, '   ')).toBe(true);
    expect((await repository.list())[0]?.pattern).toBeNull();

    expect(await repository.setPattern(project.id, null)).toBe(true);
    expect((await repository.list())[0]?.pattern).toBeNull();
  });

  it('rejects a pattern that is not a valid regular expression and keeps the stored one', async () => {
    const storage = createMemoryKeyValueStorage();
    const repository = setup(storage);
    const { project } = await repository.add({ owner: 'octocat', repo: 'Hello-World' });
    await repository.setPattern(project.id, '\\.zip$');

    await expect(repository.setPattern(project.id, '(')).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    expect((await repository.list())[0]?.pattern).toBe('\\.zip$');
  });

  it('reports an unknown project when setting a pattern', async () => {
    expect(await setup().setPattern('missing', '\\.zip$')).toBe(false);
  });

  it('migrates version 1 projects by adding an empty pattern', async () => {
    const storage = createMemoryKeyValueStorage();
    await storage.set('projects', {
      version: 1,
      items: [{ id: 'id-1', owner: 'octocat', repo: 'Hello-World', addedAt: now().toISOString() }],
    });
    const repository = setup(storage);

    expect(await repository.list()).toEqual([
      {
        id: 'id-1',
        owner: 'octocat',
        repo: 'Hello-World',
        addedAt: now().toISOString(),
        pattern: null,
      },
    ]);
    // The migrated document is written in the current shape by the next change.
    await repository.setPattern('id-1', '\\.zip$');
    expect(await storage.get('projects')).toMatchObject({
      version: 2,
      items: [{ pattern: '\\.zip$' }],
    });
  });

  it('propagates a storage failure instead of reporting an empty project list', async () => {
    const storage: KeyValueStorage = {
      ...createMemoryKeyValueStorage(),
      get: () => Promise.reject(new AppError('STORAGE', 'read failed')),
    };

    await expect(setup(storage).list()).rejects.toMatchObject({ code: 'STORAGE' });
  });
});

describe('project document helpers', () => {
  const document = {
    version: 2 as const,
    items: [
      {
        id: 'id-1',
        owner: 'octocat',
        repo: 'Hello-World',
        addedAt: now().toISOString(),
        pattern: '\\.zip$',
      },
    ],
  };

  it('parses valid documents and rejects damaged ones', () => {
    expect(parseProjectsDocument(document)).toEqual(document);
    expect(parseProjectsDocument({ version: 2, items: 'not-a-list' })).toBeNull();
    expect(defaultProjectsDocument()).toEqual({ version: 2, items: [] });
  });

  it('compares documents field by field', () => {
    const reorderedKeys = {
      items: [
        {
          pattern: '\\.zip$',
          addedAt: document.items[0]?.addedAt,
          repo: 'Hello-World',
          owner: 'octocat',
          id: 'id-1',
        },
      ],
      version: 2 as const,
    };
    expect(projectsDocumentsEqual(document, parseProjectsDocument(reorderedKeys)!)).toBe(true);
    expect(
      projectsDocumentsEqual(document, {
        ...document,
        items: [{ ...document.items[0]!, pattern: null }],
      }),
    ).toBe(false);
    expect(projectsDocumentsEqual(document, defaultProjectsDocument())).toBe(false);
  });

  it('derive the display name and the repository reference from a project', () => {
    const project = {
      id: 'id-1',
      owner: 'octocat',
      repo: 'Hello-World',
      addedAt: now().toISOString(),
      pattern: null,
    };

    expect(projectFullName(project)).toBe('octocat/Hello-World');
    expect(projectRepo(project)).toEqual({ owner: 'octocat', repo: 'Hello-World' });
  });
});
