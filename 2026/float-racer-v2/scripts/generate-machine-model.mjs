import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

/**
 * CLI auxiliary tool to convert 6-view pixel-art images (PNG / JPG) into
 * game-ready 64x64x64 3D voxel models (.vmodel.json) with 192x128 (64x64/view) texture atlases.
 *
 * Usage:
 *   npm run generate-model                                       # Batch convert assets/machines -> public/models
 *   npm run generate-model -- --input path/to/img.png --out public/models/my-ship.vmodel.json
 *   npm run generate-model -- --input assets/machines --out-dir public/models --tolerance 32 --grid 64
 */

function parseArgs(argv) {
  const opts = {
    input: path.resolve('assets/machines'),
    out: null,
    outDir: path.resolve('public/models'),
    gridRes: 64,
    tolerance: 10,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--input' && argv[i + 1]) opts.input = path.resolve(argv[++i]);
    else if (a === '--out' && argv[i + 1]) opts.out = path.resolve(argv[++i]);
    else if (a === '--out-dir' && argv[i + 1]) opts.outDir = path.resolve(argv[++i]);
    else if (a === '--grid' && argv[i + 1]) opts.gridRes = Number(argv[++i]);
    else if (a === '--tolerance' && argv[i + 1]) opts.tolerance = Number(argv[++i]);
  }
  return opts;
}

function decodeImageFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const buf = fs.readFileSync(filePath);
  if (ext === '.png') {
    const png = PNG.sync.read(buf);
    return {
      width: png.width,
      height: png.height,
      data: new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.byteLength),
    };
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    const decoded = jpeg.decode(buf, { useTArray: true });
    return {
      width: decoded.width,
      height: decoded.height,
      data: new Uint8ClampedArray(decoded.data.buffer, decoded.data.byteOffset, decoded.data.byteLength),
    };
  }
  throw new Error(`Unsupported image format: ${ext}`);
}

function encodeRGBAToPngDataUrl(rgba) {
  const png = new PNG({ width: rgba.width, height: rgba.height });
  png.data = Buffer.from(rgba.data.buffer, rgba.data.byteOffset, rgba.data.byteLength);
  const pngBuf = PNG.sync.write(png);
  return `data:image/png;base64,${pngBuf.toString('base64')}`;
}

async function loadCarvingEngine() {
  const cacheDir = path.resolve('node_modules/.cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const bundlePath = path.join(cacheDir, 'six-view-voxel-engine.mjs');
  await build({
    entryPoints: [path.resolve('src/voxel/SixViewVoxelEngine.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: bundlePath,
  });
  return import(`${pathToFileURL(bundlePath).href}?t=${Date.now()}`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { carveSixViewImage } = await loadCarvingEngine();

  const stat = fs.statSync(opts.input);
  const targets = [];

  if (stat.isDirectory()) {
    fs.mkdirSync(opts.outDir, { recursive: true });
    const files = fs
      .readdirSync(opts.input)
      .filter((f) => /\.(png|jpe?g)$/i.test(f))
      .sort();
    for (const f of files) {
      const baseName = path.basename(f, path.extname(f));
      targets.push({
        inFile: path.join(opts.input, f),
        outFile: path.join(opts.outDir, `${baseName}.vmodel.json`),
      });
    }
  } else {
    const outFile =
      opts.out ??
      path.join(
        opts.outDir,
        `${path.basename(opts.input, path.extname(opts.input))}.vmodel.json`
      );
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    targets.push({ inFile: opts.input, outFile });
  }

  console.log(`Generating ${opts.gridRes}x${opts.gridRes}x${opts.gridRes} voxel models (${targets.length} files)...`);

  for (const t of targets) {
    const t0 = performance.now();
    const rgba = decodeImageFile(t.inFile);
    const carved = carveSixViewImage(rgba, {
      gridRes: opts.gridRes,
      cellTexSize: opts.gridRes,
      tolerance: opts.tolerance,
      autoSkipTransparent: true,
      mergeHorizontalPolygons: true,
    });
    const atlasDataUrl = encodeRGBAToPngDataUrl(carved.atlasBuffer);
    const baseId = path.basename(t.inFile, path.extname(t.inFile));
    const b = carved.bounds;
    const rz = Number((b.rearZ - 0.12).toFixed(3));
    const ty = b.thrusterY;
    const tx = b.thrusterHalfSpacing;

    const makeSingle = (outerColor, innerColor, scale = 1.35) => [
      { x: 0, y: ty, z: rz, scale, outerColor, innerColor },
    ];
    const makeTwin = (outerColor, innerColor, halfX = Math.max(0.32, tx), scale = 0.98) => [
      { x: -halfX, y: ty, z: rz, scale, outerColor, innerColor },
      { x: halfX, y: ty, z: rz, scale, outerColor, innerColor },
    ];
    const makeTriple = (outerColor, innerColor, sideX = Math.max(0.55, tx * 1.1), scale = 0.88) => [
      { x: -sideX, y: ty, z: rz, scale: scale * 0.9, outerColor, innerColor },
      { x: 0, y: ty, z: rz, scale: scale * 1.1, outerColor, innerColor },
      { x: sideX, y: ty, z: rz, scale: scale * 0.9, outerColor, innerColor },
    ];
    const makeQuad = (outerColor, innerColor, innerX = 0.34, outerX = 0.86, scale = 0.85) => [
      { x: -outerX, y: ty, z: rz, scale: scale * 0.92, outerColor, innerColor },
      { x: -innerX, y: ty, z: rz, scale, outerColor, innerColor },
      { x: innerX, y: ty, z: rz, scale, outerColor, innerColor },
      { x: outerX, y: ty, z: rz, scale: scale * 0.92, outerColor, innerColor },
    ];

    let thrusters = makeTwin('#ff6b1a', '#fff59d');
    if (baseId === 'falcon-x' || baseId === 'machine_001') {
      thrusters = [
        { x: -0.45, y: ty, z: rz, scale: 1.0, outerColor: '#00c8ff', innerColor: '#e0ffff' },
        { x: 0.45, y: ty, z: rz, scale: 1.0, outerColor: '#00c8ff', innerColor: '#e0ffff' },
      ];
    } else if (baseId === 'crimson-bolt' || baseId === 'machine_014') {
      thrusters = [
        { x: -0.85, y: ty, z: rz, scale: 0.85, outerColor: '#ff6b1a', innerColor: '#fff59d' },
        { x: -0.35, y: ty, z: rz, scale: 0.95, outerColor: '#ff6b1a', innerColor: '#fff59d' },
        { x: 0.35, y: ty, z: rz, scale: 0.95, outerColor: '#ff6b1a', innerColor: '#fff59d' },
        { x: 0.85, y: ty, z: rz, scale: 0.85, outerColor: '#ff6b1a', innerColor: '#fff59d' },
      ];
    } else if (baseId === 'emerald-dart' || baseId === 'machine_003') {
      thrusters = [
        { x: -0.95, y: ty, z: rz, scale: 0.8, outerColor: '#ff2a85', innerColor: '#ffd1eb' },
        { x: -0.32, y: ty, z: rz, scale: 0.95, outerColor: '#00c8ff', innerColor: '#e0ffff' },
        { x: 0.32, y: ty, z: rz, scale: 0.95, outerColor: '#00c8ff', innerColor: '#e0ffff' },
        { x: 0.95, y: ty, z: rz, scale: 0.8, outerColor: '#ff2a85', innerColor: '#ffd1eb' },
      ];
    } else if (baseId === 'solar-titan' || baseId === 'machine_002') {
      thrusters = [
        { x: 0, y: ty, z: rz, scale: 1.45, outerColor: '#ffb800', innerColor: '#ffffff' },
      ];
    } else {
      const thrusterPresets = {
        machine_004: makeQuad('#38e860', '#eaffd0', 0.32, 0.82, 0.85),
        machine_005: makeSingle('#38d8ff', '#e8ffff', 1.3),
        machine_006: makeTriple('#ff5518', '#fff0a0', 0.52, 0.9),
        machine_007: makeTriple('#18f0c8', '#e0fff8', 0.45, 0.85),
        machine_008: makeSingle('#ff4030', '#ffe0b0', 1.35),
        machine_009: makeQuad('#00c8ff', '#e0ffff', 0.3, 0.8, 0.82),
        machine_010: makeTriple('#ffb820', '#fff8c0', 0.5, 0.88),
        machine_011: makeQuad('#ff7a1a', '#fff0b0', 0.36, 0.92, 0.9),
        machine_012: makeQuad('#ff38a8', '#ffd8f4', 0.34, 0.86, 0.86),
        machine_013: makeSingle('#ff8020', '#fff0b0', 1.4),
        machine_015: makeQuad('#ff5810', '#fff0a8', 0.34, 0.86, 0.88),
        machine_016: makeTwin('#ff8818', '#fff4b0', 0.48, 0.98),
        machine_017: makeQuad('#00d4ff', '#e4ffff', 0.32, 0.78, 0.85),
        machine_018: makeQuad('#e844ff', '#ffe0ff', 0.34, 0.86, 0.86),
        machine_019: makeTwin('#ff3030', '#ffd8b0', 0.48, 1.0),
        machine_020: makeTwin('#ffb820', '#fff8c8', 0.46, 0.95),
        machine_021: makeQuad('#ff9820', '#fff4c0', 0.34, 0.82, 0.86),
        machine_022: makeQuad('#00b8ff', '#e0ffff', 0.34, 0.88, 0.88),
        machine_023: makeSingle('#ff7020', '#ffe8a8', 1.4),
        machine_024: makeTwin('#ffe028', '#ffffff', 0.46, 0.98),
        machine_025: makeQuad('#38a0ff', '#e0f4ff', 0.32, 0.82, 0.86),
        machine_026: makeTriple('#ff2888', '#ffd8f0', 0.48, 0.88),
        machine_027: makeQuad('#a8ff28', '#f0ffd0', 0.34, 0.84, 0.86),
        machine_028: [
          { x: -0.55, y: 2.021, z: 2.424, scale: 1, outerColor: '#ffb800', innerColor: '#ffffff' },
          { x: 0, y: 2.379, z: 2.784, scale: 1, outerColor: '#ffb800', innerColor: '#ffffff' },
          { x: 0.557, y: 2.043, z: 2.424, scale: 1, outerColor: '#ffb800', innerColor: '#ffffff' },
        ],
        machine_029: makeTriple('#38d0ff', '#e4ffff', 0.42, 0.86),
        machine_030: makeSingle('#28d8ff', '#e8ffff', 1.35),
        machine_031: makeTwin('#28d8ff', '#e4ffff', 0.42, 0.98),
        machine_032: makeTwin('#ff9018', '#fff0b0', 0.44, 1.0),
        machine_033: makeQuad('#78ff20', '#e8ffd0', 0.3, 0.74, 0.82),
        machine_034: makeTriple('#ff6820', '#fff0b0', 0.46, 0.88),
        machine_035: makeQuad('#ff6018', '#fff0a8', 0.34, 0.84, 0.86),
        machine_036: makeQuad('#ff4028', '#ffe8a8', 0.3, 0.68, 0.8),
        machine_037: makeQuad('#38c8ff', '#e4ffff', 0.36, 0.92, 0.88),
        machine_038: makeQuad('#ffb828', '#fff4c8', 0.32, 0.8, 0.82),
        machine_039: makeTwin('#28b8ff', '#e4ffff', 0.4, 0.95),
        machine_040: makeTwin('#c838ff', '#f4d8ff', 0.48, 0.98),
        machine_041: makeQuad('#ff7818', '#fff0b0', 0.34, 0.82, 0.84),
        machine_042: makeTwin('#ffe028', '#ffffff', 0.46, 0.95),
      };
      if (thrusterPresets[baseId]) {
        thrusters = thrusterPresets[baseId];
      }
    }

    const serialized = {
      version: 1,
      gridRes: opts.gridRes,
      atlasWidth: carved.atlasBuffer.width,
      atlasHeight: carved.atlasBuffer.height,
      atlasDataUrl,
      positions: carved.positions,
      normals: carved.normals,
      uvs: carved.uvs,
      bounds: carved.bounds,
      thrusters,
      voxelCount: carved.voxelCount,
      faceCount: carved.faceCount,
    };

    fs.writeFileSync(t.outFile, JSON.stringify(serialized));

    // Also export lightweight 64x64 left-side thumbnail PNG (top-center cell of 3x2 atlas: x=gridRes, y=0)
    const cellSize = opts.gridRes;
    const thumbPng = new PNG({ width: cellSize, height: cellSize });
    const atlas = carved.atlasBuffer;
    for (let y = 0; y < cellSize; y++) {
      for (let x = 0; x < cellSize; x++) {
        const srcIdx = (y * atlas.width + (cellSize + x)) * 4;
        const dstIdx = (y * cellSize + x) * 4;
        thumbPng.data[dstIdx] = atlas.data[srcIdx];
        thumbPng.data[dstIdx + 1] = atlas.data[srcIdx + 1];
        thumbPng.data[dstIdx + 2] = atlas.data[srcIdx + 2];
        thumbPng.data[dstIdx + 3] = atlas.data[srcIdx + 3];
      }
    }
    const thumbFile = path.join(path.dirname(t.outFile), `${baseId}_thumb.png`);
    fs.writeFileSync(thumbFile, PNG.sync.write(thumbPng));

    const sizeKb = (fs.statSync(t.outFile).size / 1024).toFixed(1);
    const thumbKb = (fs.statSync(thumbFile).size / 1024).toFixed(1);
    const elapsed = (performance.now() - t0).toFixed(0);
    console.log(
      `  [OK] ${path.basename(t.inFile)} -> ${path.relative(process.cwd(), t.outFile)} (${sizeKb}KB) + thumb (${thumbKb}KB) | ` +
        `voxels=${carved.voxelCount}, tris=${carved.faceCount}, atlas=${carved.atlasBuffer.width}x${carved.atlasBuffer.height} (${elapsed}ms)`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
