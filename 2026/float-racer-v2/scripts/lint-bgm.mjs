import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const cacheDir = path.resolve('node_modules/.cache');
fs.mkdirSync(cacheDir, { recursive: true });
const outFile = path.join(cacheDir, 'float-racer-bgm-linter.mjs');

await build({
  entryPoints: [path.resolve('src/tools/bgmLinterCli.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  outfile: outFile,
});

const mod = await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`);
const args = process.argv.slice(2);
const jsonFlag = args.includes('--json');
const selfTestFlag = args.includes('--self-test');
const songArgIdx = args.indexOf('--song');
const songId = songArgIdx >= 0 ? args[songArgIdx + 1] : undefined;

const exitCode = mod.runBgmLinterCli(songId, jsonFlag, selfTestFlag);
try {
  fs.unlinkSync(outFile);
} catch {
  // ignore cleanup error
}
process.exit(exitCode);
