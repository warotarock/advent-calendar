import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const cacheDir = path.resolve('node_modules/.cache');
fs.mkdirSync(cacheDir, { recursive: true });
const outFile = path.join(cacheDir, 'float-racer-course-analyzer.mjs');

await build({
  entryPoints: [path.resolve('src/tools/courseAnalyzer.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  outfile: outFile,
});

const mod = await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`);
const args = process.argv.slice(2);
const jsonFlag = args.includes('--json');
const courseArgIdx = args.indexOf('--course');
const courseId = courseArgIdx >= 0 ? args[courseArgIdx + 1] : undefined;

const exitCode = mod.runAllCourseAnalyses(courseId, jsonFlag);
try {
  fs.unlinkSync(outFile);
} catch {
  // ignore cleanup error
}
process.exit(exitCode);
