import { strFromU8, unzipSync, zipSync } from 'fflate';
import type { Zippable } from 'fflate';
import type { FileMap } from './dist-rules.ts';

/**
 * One time stamp for every entry: the zip is a build artifact, so a rebuild of the same
 * sources must produce the same bytes instead of baking in checkout or clock differences.
 */
const FIXED_MTIME = new Date('1980-01-01T00:00:00Z');
const ZIP_OS_UNIX = 3;
const COMPRESSION_LEVEL = 9;
/**
 * Unix mode `-rw-r--r--` in the upper 16 bits of the external attributes. Without it an
 * extracted `manifest.json` has no read permission and the browser refuses to load the
 * extension (measured with a fresh `unzip`).
 */
const FILE_ATTRIBUTES = 0o100644 * 0x10000;

/** Release package name: `<project name>-v<version>.zip`. */
export function artifactFileName(projectName: string, version: string): string {
  return `${projectName}-v${version}.zip`;
}

/** Zips a build output with its files at the archive root, in a reproducible order. */
export function createExtensionZip(files: FileMap): Uint8Array {
  const entries: Zippable = {};
  for (const path of [...files.keys()].sort()) {
    const bytes = files.get(path);
    if (bytes) {
      entries[path] = [
        bytes,
        {
          mtime: FIXED_MTIME,
          level: COMPRESSION_LEVEL,
          os: ZIP_OS_UNIX,
          attrs: FILE_ATTRIBUTES,
        },
      ];
    }
  }
  return zipSync(entries);
}

/** Paths inside a zip archive, as written by `createExtensionZip`. */
export function listZipEntries(zip: Uint8Array): string[] {
  return Object.keys(unzipSync(zip)).sort();
}

export function readZipText(zip: Uint8Array, path: string): string {
  return strFromU8(unzipSync(zip)[path] ?? new Uint8Array());
}
