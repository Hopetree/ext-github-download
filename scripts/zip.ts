import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { artifactFileName, createExtensionZip } from './lib/artifact.ts';
import { readDirectoryTree } from './lib/dist-files.ts';
import { findDistProblems } from './lib/dist-rules.ts';

/**
 * Packages the build output as `artifacts/<project name>-v<version>.zip`. The project name
 * is the directory name; the version is read from the manifest inside `dist/`, the single
 * source of truth for the display name and version. The build output is checked first, so a
 * broken package is never produced.
 */
const root = resolve(import.meta.dirname, '..');
const projectName = basename(root);
const distDirectory = join(root, 'dist');
const outputDirectory = join(root, 'artifacts');

async function main(): Promise<number> {
  let files: Map<string, Uint8Array>;
  try {
    files = await readDirectoryTree(distDirectory);
  } catch (error) {
    console.error(
      `zip: cannot read ${relative(root, distDirectory) || 'dist'}: ${error instanceof Error ? error.message : String(error)}`,
    );
    console.error('zip: run "npm run build" first');
    return 1;
  }

  const problems = findDistProblems(files);
  if (problems.length > 0) {
    for (const problem of problems) {
      console.error(`zip: ${problem}`);
    }
    console.error(`zip: refusing to package a build output with ${problems.length} problem(s)`);
    return 1;
  }

  const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json'))) as {
    version: string;
  };
  const fileName = artifactFileName(projectName, manifest.version);
  const zip = createExtensionZip(files);
  await mkdir(outputDirectory, { recursive: true });
  const outputPath = join(outputDirectory, fileName);
  await writeFile(outputPath, zip);
  console.log(
    `zip: wrote ${relative(root, outputPath)} (${files.size} files, ${zip.byteLength} bytes)`,
  );
  return 0;
}

process.exitCode = await main();
