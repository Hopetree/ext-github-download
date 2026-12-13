import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

/**
 * Reads every regular file below `root` into a map keyed by `/`-separated relative path,
 * so the same code works on macOS, Linux and Windows.
 */
export async function readDirectoryTree(root: string): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();

  async function walk(directory: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(path);
      } else if (entry.isFile()) {
        files.set(relative(root, path).split(sep).join('/'), new Uint8Array(await readFile(path)));
      }
    }
  }

  await walk(root);
  return files;
}
