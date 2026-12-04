import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { isMain, projectRoot } from './quality.ts';

export const testGlobs = ['src/**/*.test.ts', 'server/**/*.test.ts', 'scripts/**/*.test.ts'] as const;

export function discoverTestFiles(root: string): string[] {
  return [...new Set(testGlobs.flatMap(pattern => globSync(pattern, { cwd: root })))].sort();
}

if (isMain(import.meta.url)) {
  const files = discoverTestFiles(projectRoot);
  if (!files.length) {
    console.error('No *.test.ts files discovered.');
    process.exit(1);
  }
  const result = spawnSync(process.execPath, ['--experimental-strip-types', '--test', ...files], {
    cwd: projectRoot,
    stdio: 'inherit',
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}
