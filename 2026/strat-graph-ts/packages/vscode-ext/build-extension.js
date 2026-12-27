const esbuild = require('esbuild');
const path = require('path');
const fs = require('fs');

async function run() {
  const outDir = path.resolve(__dirname, 'dist');
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  await esbuild.build({
    entryPoints: [path.resolve(__dirname, 'editor', 'src', 'extension.ts')],
    bundle: true,
    platform: 'node',
    target: 'node16',
    format: 'cjs',
    outfile: path.resolve(outDir, 'extension.js'),
    sourcemap: true,
    external: ['vscode'],
    logLevel: 'info',
    resolveExtensions: ['.ts', '.js', '.json'],
  });

  await esbuild.build({
    entryPoints: [path.resolve(__dirname, 'editor', 'src', 'astGraphDocument', 'index.ts')],
    bundle: true,
    platform: 'node',
    target: 'node16',
    format: 'cjs',
    outfile: path.resolve(outDir, 'astGraphDocument.js'),
    sourcemap: true,
    external: ['vscode'],
    logLevel: 'info',
    resolveExtensions: ['.ts', '.js', '.json'],
  });

  console.log('Extension bundle built at', path.resolve(outDir, 'extension.js'));
  console.log('astGraphDocument bundle built at', path.resolve(outDir, 'astGraphDocument.js'));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});