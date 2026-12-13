import { resolve } from 'node:path';
import { readDirectoryTree } from './lib/dist-files.ts';
import { findDistProblems } from './lib/dist-rules.ts';

/**
 * Fails when the build output could not be loaded as an extension, or breaks one of the
 * rules of this project (remote code, eval, catch-all permissions, missing files).
 * Run it after `vite build`; it never modifies anything.
 */
const distDirectory = resolve(import.meta.dirname, '..', 'dist');

async function main(): Promise<number> {
  let files: Map<string, Uint8Array>;
  try {
    files = await readDirectoryTree(distDirectory);
  } catch (error) {
    console.error(`check-dist: cannot read ${distDirectory}: ${describe(error)}`);
    console.error('check-dist: run "npm run build" first');
    return 1;
  }

  const problems = findDistProblems(files);
  if (problems.length > 0) {
    for (const problem of problems) {
      console.error(`check-dist: ${problem}`);
    }
    console.error(`check-dist: ${problems.length} problem(s) found in the build output`);
    return 1;
  }
  console.log(`check-dist: ${files.size} files checked, no problems found`);
  return 0;
}

function describe(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  return error instanceof Error ? `${error.message}${code ? ` (${code})` : ''}` : String(error);
}

process.exitCode = await main();
