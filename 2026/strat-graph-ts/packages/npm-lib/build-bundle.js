const esbuild = require('esbuild');
const { execSync } = require('child_process');
const path = require('path');

async function build() {
  const outDir = path.resolve(__dirname, 'dist');

  await esbuild.build({
    entryPoints: [path.resolve(__dirname, 'src', 'index.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'es2020',
    outfile: path.resolve(outDir, 'index.js'),
    sourcemap: false,
    logLevel: 'info',
    define: { 'process.env.NODE_ENV': '"production"' },
  });

  execSync(
    'npx dts-bundle-generator --out-file dist/index.d.ts src/index.ts',
    {
      cwd: path.resolve(__dirname),
      stdio: 'inherit',
    }
  );
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});