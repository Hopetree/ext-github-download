import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { artifactFileName, createExtensionZip, listZipEntries, readZipText } from './artifact.ts';

const encoder = new TextEncoder();

function files(): Map<string, Uint8Array> {
  return new Map([
    ['assets/app.js', encoder.encode('export const answer = 42;\n'.repeat(20))],
    ['manifest.json', encoder.encode('{"manifest_version":3,"name":"ext-github-download"}')],
    ['icons/icon-16.png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])],
  ]);
}

describe('artifactFileName', () => {
  it('is the project name, a "v" and the version', () => {
    expect(artifactFileName('ext-github-download', '1.0.0')).toBe('ext-github-download-v1.0.0.zip');
    expect(artifactFileName('ext-github-download', '1.2.3')).toBe('ext-github-download-v1.2.3.zip');
  });
});

describe('createExtensionZip', () => {
  it('puts manifest.json and the other files at the archive root', () => {
    const zip = createExtensionZip(files());

    expect(listZipEntries(zip)).toEqual(['assets/app.js', 'icons/icon-16.png', 'manifest.json']);
    expect(readZipText(zip, 'manifest.json')).toBe(
      '{"manifest_version":3,"name":"ext-github-download"}',
    );
  });

  it('keeps the content of every file byte for byte', () => {
    const unzipped = unzipSync(createExtensionZip(files()));

    for (const [path, bytes] of files()) {
      expect(Array.from(unzipped[path] ?? [])).toEqual(Array.from(bytes));
    }
  });

  it('produces identical bytes for identical input, whatever the file order or the clock', () => {
    const first = createExtensionZip(files());
    const reordered = new Map([...files()].reverse());

    expect(createExtensionZip(reordered)).toEqual(first);
    expect(createExtensionZip(files()).byteLength).toBe(first.byteLength);
  });

  it('compresses the content', () => {
    const source = files().get('assets/app.js')?.byteLength ?? 0;
    const zip = createExtensionZip(files());

    expect(zip.byteLength).toBeLessThan(source + 100);
  });

  it('writes Unix permissions so that an extracted file stays readable', () => {
    for (const [path, entry] of Object.entries(
      zipCentralDirectoryEntries(createExtensionZip(files())),
    )) {
      // The high byte of "version made by" names Unix, which makes extractors honour the mode.
      expect(entry.madeBy >>> 8, path).toBe(3);
      expect((entry.attributes >>> 16) & 0o777, path).toBe(0o644);
    }
  });
});

interface CentralDirectoryEntry {
  /** "Version made by": the upper byte is the host system. */
  readonly madeBy: number;
  /** External file attributes; on Unix the mode is in the upper 16 bits. */
  readonly attributes: number;
}

/** Reads the central directory fields of a zip, which `unzipSync` does not expose. */
function zipCentralDirectoryEntries(zip: Uint8Array): Record<string, CentralDirectoryEntry> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const entries: Record<string, CentralDirectoryEntry> = {};
  for (let offset = 0; offset + 46 <= zip.byteLength; offset += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) {
      continue; // Not a central directory header.
    }
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const name = new TextDecoder().decode(zip.subarray(offset + 46, offset + 46 + nameLength));
    entries[name] = {
      madeBy: view.getUint16(offset + 4, true),
      attributes: view.getUint32(offset + 38, true),
    };
    offset += 45 + nameLength + extraLength + commentLength;
  }
  return entries;
}
