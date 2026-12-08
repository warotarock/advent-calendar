import {
  RGBAImageBuffer,
  BoundingBox,
  BoundingBoxSet,
  VoxelBuildParams,
  DEFAULT_VOXEL_BUILD_PARAMS,
  SerializedVoxelModel,
} from './types';

export interface CarvedVoxelResult {
  positions: number[];
  normals: number[];
  uvs: number[];
  atlasBuffer: RGBAImageBuffer;
  bounds: SerializedVoxelModel['bounds'];
  voxelCount: number;
  faceCount: number;
}

type ViewKey = keyof BoundingBoxSet;
const VIEW_KEYS: ViewKey[] = ['front', 'leftSide', 'rightSide', 'top', 'bottom', 'rear'];

/**
 * Pure TypeScript 6-view pixel-art -> 64x64x64 3D voxel carving engine.
 * Works identically in both Node.js CLI tools and browser environments (zero DOM dependency).
 */
export function carveSixViewImage(
  source: RGBAImageBuffer,
  partialParams?: Partial<VoxelBuildParams>
): CarvedVoxelResult {
  const params: VoxelBuildParams = {
    ...DEFAULT_VOXEL_BUILD_PARAMS,
    ...partialParams,
    dimensionPriority: {
      ...DEFAULT_VOXEL_BUILD_PARAMS.dimensionPriority,
      ...(partialParams?.dimensionPriority ?? {}),
    },
    viewFlips: {
      ...DEFAULT_VOXEL_BUILD_PARAMS.viewFlips,
      ...(partialParams?.viewFlips ?? {}),
    },
  };

  const gridRes = params.gridRes;
  const cellSize = params.cellTexSize;

  // Step 1: Background transparency (auto-skip if already transparent PNG; else border flood-fill)
  const transparentImg = removeBackgroundPerCell(source, params.tolerance, params.autoSkipTransparent);

  // Step 2: Measure connected-component bounding boxes across the 3x2 grid
  const rawBBoxes = measureBoundingBoxes(transparentImg);

  // Step 3: Normalize pair & cross-axis X/Y/Z dimensions
  const normBBoxes = normalizeBoundingBoxes(rawBBoxes, params.dimensionPriority);

  // Step 4: Quantize each view into cellSize x cellSize (64x64) and build 3x2 atlas (192x128)
  const { cells, atlas } = buildNormalizedCellsAndAtlas(
    transparentImg,
    normBBoxes,
    cellSize,
    params.viewFlips
  );

  // Step 5: Carve 64x64x64 voxel grid & generate culled/merged UV-mapped geometry
  return buildVoxelGeometry(cells, atlas, gridRes, cellSize, params.mergeHorizontalPolygons);
}

/**
 * Removes solid background per cell using 4-neighbor border flood-fill so interior dark pixels
 * (cockpits, nozzles, outlines) on black-background JPGs are preserved intact.
 */
function removeBackgroundPerCell(
  src: RGBAImageBuffer,
  tolerance: number,
  autoSkipTransparent: boolean
): RGBAImageBuffer {
  const w = src.width;
  const h = src.height;
  const data = new Uint8ClampedArray(src.data);
  const thirdW = Math.floor(w / 3);
  const halfH = Math.floor(h / 2);

  const cellRects = [
    { startX: 0, startY: 0, endX: thirdW, endY: halfH },
    { startX: thirdW, startY: 0, endX: thirdW * 2, endY: halfH },
    { startX: thirdW * 2, startY: 0, endX: w, endY: halfH },
    { startX: 0, startY: halfH, endX: thirdW, endY: h },
    { startX: thirdW, startY: halfH, endX: thirdW * 2, endY: h },
    { startX: thirdW * 2, startY: halfH, endX: w, endY: h },
  ];

  const tolSq = tolerance * tolerance;

  for (const rect of cellRects) {
    const padX = Math.min(6, Math.floor((rect.endX - rect.startX) / 8));
    const padY = Math.min(6, Math.floor((rect.endY - rect.startY) / 8));
    const corners = [
      [rect.startX + padX, rect.startY + padY],
      [rect.endX - 1 - padX, rect.startY + padY],
      [rect.startX + padX, rect.endY - 1 - padY],
      [rect.endX - 1 - padX, rect.endY - 1 - padY],
    ];

    // If corners are already transparent, skip removal for this cell
    let transparentCorners = 0;
    for (const [cx, cy] of corners) {
      if (data[(cy * w + cx) * 4 + 3] <= 10) {
        transparentCorners++;
      }
    }
    if (autoSkipTransparent && transparentCorners >= 3) {
      continue;
    }

    // Sample median/average background RGB from top-left corner
    const sx = corners[0][0];
    const sy = corners[0][1];
    const sIdx = (sy * w + sx) * 4;
    const bgR = data[sIdx];
    const bgG = data[sIdx + 1];
    const bgB = data[sIdx + 2];

    const cw = rect.endX - rect.startX;
    const ch = rect.endY - rect.startY;
    const visited = new Uint8Array(cw * ch);
    const stack: number[] = [];

    const isBgMatch = (gx: number, gy: number): boolean => {
      const idx = (gy * w + gx) * 4;
      if (data[idx + 3] <= 10) return true;
      const dr = data[idx] - bgR;
      const dg = data[idx + 1] - bgG;
      const db = data[idx + 2] - bgB;
      return dr * dr + dg * dg + db * db <= tolSq;
    };

    const trySeed = (gx: number, gy: number): void => {
      const lx = gx - rect.startX;
      const ly = gy - rect.startY;
      const vIdx = ly * cw + lx;
      if (visited[vIdx]) return;
      if (isBgMatch(gx, gy)) {
        visited[vIdx] = 1;
        stack.push(gx, gy);
      }
    };

    // Seed along all 4 cell borders
    for (let x = rect.startX; x < rect.endX; x++) {
      trySeed(x, rect.startY);
      trySeed(x, rect.endY - 1);
    }
    for (let y = rect.startY; y < rect.endY; y++) {
      trySeed(rect.startX, y);
      trySeed(rect.endX - 1, y);
    }

    // 4-neighbor flood fill clearing exterior background
    while (stack.length > 0) {
      const cy = stack.pop()!;
      const cx = stack.pop()!;
      data[(cy * w + cx) * 4 + 3] = 0;

      if (cx + 1 < rect.endX) trySeed(cx + 1, cy);
      if (cx - 1 >= rect.startX) trySeed(cx - 1, cy);
      if (cy + 1 < rect.endY) trySeed(cx, cy + 1);
      if (cy - 1 >= rect.startY) trySeed(cx, cy - 1);
    }
  }

  return { width: w, height: h, data };
}

/**
 * Measures bounding boxes of the 6 cells using noise-filtered center scanning + 4-neighbor flood fill.
 */
function measureBoundingBoxes(img: RGBAImageBuffer): BoundingBoxSet {
  const w = img.width;
  const h = img.height;
  const data = img.data;
  const thirdW = Math.floor(w / 3);
  const halfH = Math.floor(h / 2);

  const cellRects = {
    front: { startX: 0, startY: 0, endX: thirdW, endY: halfH, isTopRow: true },
    leftSide: { startX: thirdW, startY: 0, endX: thirdW * 2, endY: halfH, isTopRow: true },
    rightSide: { startX: thirdW * 2, startY: 0, endX: w, endY: halfH, isTopRow: true },
    top: { startX: 0, startY: halfH, endX: thirdW, endY: h, isTopRow: false },
    bottom: { startX: thirdW, startY: halfH, endX: thirdW * 2, endY: h, isTopRow: false },
    rear: { startX: thirdW * 2, startY: halfH, endX: w, endY: h, isTopRow: false },
  };

  const getAlpha = (x: number, y: number): number => {
    if (x < 0 || x >= w || y < 0 || y >= h) return 0;
    return data[(y * w + x) * 4 + 3];
  };

  const measureCell = (rect: typeof cellRects.front): BoundingBox => {
    const cellW = rect.endX - rect.startX;
    const cellH = rect.endY - rect.startY;
    const centerX = rect.startX + Math.floor(cellW / 2);
    const marginX = Math.floor(cellW * 0.25);
    const marginY = Math.floor(cellH * 0.25);
    const searchMinX = Math.max(0, rect.startX - marginX);
    const searchMaxX = Math.min(w, rect.endX + marginX);
    const searchMinY = Math.max(0, rect.startY - marginY);
    const searchMaxY = Math.min(h, rect.endY + marginY);

    const checkDist = Math.max(1, Math.floor(h * 0.04));
    const isValidStart = (candX: number, candY: number, stepDir: 1 | -1): boolean => {
      if (getAlpha(candX, candY) <= 10) return false;
      const targetY =
        stepDir === 1
          ? Math.min(searchMaxY - 1, candY + checkDist)
          : Math.max(searchMinY, candY - checkDist);
      const y0 = Math.min(candY, targetY);
      const y1 = Math.max(candY, targetY);
      for (let cy = y0; cy <= y1; cy++) {
        if (getAlpha(candX, cy) <= 10) return false;
      }
      return true;
    };

    let startPoint: { x: number; y: number } | null = null;
    if (rect.isTopRow) {
      for (let y = rect.startY; y < rect.endY && !startPoint; y++) {
        for (let dx = 0; dx <= cellW / 2; dx++) {
          const x1 = centerX + dx;
          const x2 = centerX - dx;
          if (x1 < rect.endX && isValidStart(x1, y, 1)) {
            startPoint = { x: x1, y };
            break;
          }
          if (x2 >= rect.startX && isValidStart(x2, y, 1)) {
            startPoint = { x: x2, y };
            break;
          }
        }
      }
    } else {
      for (let y = rect.endY - 1; y >= rect.startY && !startPoint; y--) {
        for (let dx = 0; dx <= cellW / 2; dx++) {
          const x1 = centerX + dx;
          const x2 = centerX - dx;
          if (x1 < rect.endX && isValidStart(x1, y, -1)) {
            startPoint = { x: x1, y };
            break;
          }
          if (x2 >= rect.startX && isValidStart(x2, y, -1)) {
            startPoint = { x: x2, y };
            break;
          }
        }
      }
    }

    if (!startPoint) {
      for (let y = rect.startY; y < rect.endY && !startPoint; y++) {
        for (let x = rect.startX; x < rect.endX; x++) {
          if (getAlpha(x, y) > 10) {
            startPoint = { x, y };
            break;
          }
        }
      }
    }

    if (!startPoint) {
      return {
        minX: rect.startX,
        minY: rect.startY,
        maxX: rect.endX - 1,
        maxY: rect.endY - 1,
        width: cellW,
        height: cellH,
        centerX: rect.startX + cellW / 2,
        centerY: rect.startY + cellH / 2,
      };
    }

    const visited = new Uint8Array(w * h);
    const stack: number[] = [startPoint.x, startPoint.y];
    visited[startPoint.y * w + startPoint.x] = 1;
    let minX = startPoint.x;
    let maxX = startPoint.x;
    let minY = startPoint.y;
    let maxY = startPoint.y;

    while (stack.length > 0) {
      const cy = stack.pop()!;
      const cx = stack.pop()!;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      const neighbors = [
        [cx + 1, cy],
        [cx - 1, cy],
        [cx, cy + 1],
        [cx, cy - 1],
      ];
      for (const [nx, ny] of neighbors) {
        if (nx >= searchMinX && nx < searchMaxX && ny >= searchMinY && ny < searchMaxY) {
          const idx = ny * w + nx;
          if (visited[idx] === 0 && getAlpha(nx, ny) > 10) {
            visited[idx] = 1;
            stack.push(nx, ny);
          }
        }
      }
    }

    const boxW = Math.max(1, maxX - minX + 1);
    const boxH = Math.max(1, maxY - minY + 1);
    return {
      minX,
      minY,
      maxX,
      maxY,
      width: boxW,
      height: boxH,
      centerX: minX + boxW / 2,
      centerY: minY + boxH / 2,
    };
  };

  return {
    front: measureCell(cellRects.front),
    leftSide: measureCell(cellRects.leftSide),
    rightSide: measureCell(cellRects.rightSide),
    top: measureCell(cellRects.top),
    bottom: measureCell(cellRects.bottom),
    rear: measureCell(cellRects.rear),
  };
}

function normalizeBoundingBoxes(
  bboxes: BoundingBoxSet,
  priority: VoxelBuildParams['dimensionPriority']
): BoundingBoxSet {
  const norm: BoundingBoxSet = JSON.parse(JSON.stringify(bboxes));

  const syncPairs = (a: BoundingBox, b: BoundingBox) => {
    const tw = Math.max(a.width, b.width);
    const th = Math.max(a.height, b.height);
    a.targetWidth = tw;
    a.targetHeight = th;
    b.targetWidth = tw;
    b.targetHeight = th;
  };
  syncPairs(norm.top, norm.bottom);
  syncPairs(norm.front, norm.rear);
  syncPairs(norm.leftSide, norm.rightSide);

  let targetX = Math.max(
    norm.front.targetWidth!,
    norm.rear.targetWidth!,
    norm.top.targetWidth!,
    norm.bottom.targetWidth!
  );
  if (priority.xPriority === 'front') targetX = norm.front.targetWidth!;
  else if (priority.xPriority === 'top') targetX = norm.top.targetWidth!;

  let targetY = Math.max(
    norm.front.targetHeight!,
    norm.rear.targetHeight!,
    norm.leftSide.targetHeight!,
    norm.rightSide.targetHeight!
  );
  if (priority.yPriority === 'front') targetY = norm.front.targetHeight!;
  else if (priority.yPriority === 'leftSide') targetY = norm.leftSide.targetHeight!;

  let targetZ = Math.max(
    norm.leftSide.targetWidth!,
    norm.rightSide.targetWidth!,
    norm.top.targetHeight!,
    norm.bottom.targetHeight!
  );
  if (priority.zPriority === 'leftSide') targetZ = norm.leftSide.targetWidth!;
  else if (priority.zPriority === 'top') targetZ = norm.top.targetHeight!;

  norm.front.targetWidth = targetX;
  norm.front.targetHeight = targetY;
  norm.rear.targetWidth = targetX;
  norm.rear.targetHeight = targetY;
  norm.leftSide.targetWidth = targetZ;
  norm.leftSide.targetHeight = targetY;
  norm.rightSide.targetWidth = targetZ;
  norm.rightSide.targetHeight = targetY;
  norm.top.targetWidth = targetX;
  norm.top.targetHeight = targetZ;
  norm.bottom.targetWidth = targetX;
  norm.bottom.targetHeight = targetZ;

  return norm;
}

/**
 * Nearest-neighbor resamples each view into a cellSize x cellSize (64x64) RGBA buffer
 * and packs all 6 views into a 3x2 composite atlas (192x128).
 */
function buildNormalizedCellsAndAtlas(
  src: RGBAImageBuffer,
  bboxes: BoundingBoxSet,
  cellSize: number,
  viewFlips: VoxelBuildParams['viewFlips']
): { cells: Record<ViewKey, RGBAImageBuffer>; atlas: RGBAImageBuffer } {
  let maxDestDim = 1;
  for (const key of VIEW_KEYS) {
    const b = bboxes[key];
    maxDestDim = Math.max(maxDestDim, b.targetWidth ?? b.width, b.targetHeight ?? b.height);
  }

  const padding = 2;
  const maxAllowed = Math.max(8, cellSize - padding);
  const fitScale = maxAllowed / maxDestDim;

  const cells = {} as Record<ViewKey, RGBAImageBuffer>;
  const atlasW = cellSize * 3;
  const atlasH = cellSize * 2;
  const atlasData = new Uint8ClampedArray(atlasW * atlasH * 4);
  // Fill embedded atlas with opaque black (#000000, alpha=255) so there are zero transparent pixels
  for (let i = 3; i < atlasData.length; i += 4) {
    atlasData[i] = 255;
  }

  const layout: Array<{ key: ViewKey; col: number; row: number }> = [
    { key: 'front', col: 0, row: 0 },
    { key: 'leftSide', col: 1, row: 0 },
    { key: 'rightSide', col: 2, row: 0 },
    { key: 'top', col: 0, row: 1 },
    { key: 'bottom', col: 1, row: 1 },
    { key: 'rear', col: 2, row: 1 },
  ];

  for (const { key, col, row } of layout) {
    const box = bboxes[key];
    const flip = viewFlips[key] ?? { flipH: false, flipV: false };
    const cellData = new Uint8ClampedArray(cellSize * cellSize * 4);

    const drawW = Math.max(1, Math.round((box.targetWidth ?? box.width) * fitScale));
    const drawH = Math.max(1, Math.round((box.targetHeight ?? box.height) * fitScale));
    const drawX = Math.floor((cellSize - drawW) / 2);
    const drawY = Math.floor((cellSize - drawH) / 2);

    for (let dy = 0; dy < drawH; dy++) {
      const ty = drawY + dy;
      if (ty < 0 || ty >= cellSize) continue;
      const vNorm = (dy + 0.5) / drawH;
      const sv = flip.flipV ? 1 - vNorm : vNorm;
      const sy = Math.min(box.maxY, Math.max(box.minY, Math.floor(box.minY + sv * box.height)));

      for (let dx = 0; dx < drawW; dx++) {
        const tx = drawX + dx;
        if (tx < 0 || tx >= cellSize) continue;
        const uNorm = (dx + 0.5) / drawW;
        const su = flip.flipH ? 1 - uNorm : uNorm;
        const sx = Math.min(box.maxX, Math.max(box.minX, Math.floor(box.minX + su * box.width)));

        const sIdx = (sy * src.width + sx) * 4;
        const sr = src.data[sIdx];
        const sg = src.data[sIdx + 1];
        const sb = src.data[sIdx + 2];
        const sa = src.data[sIdx + 3];

        // Preserve transparency in cellData for exact voxel silhouette carving
        const dIdx = (ty * cellSize + tx) * 4;
        cellData[dIdx] = sr;
        cellData[dIdx + 1] = sg;
        cellData[dIdx + 2] = sb;
        cellData[dIdx + 3] = sa;

        // Alpha-composite onto solid black background for embedded 3D model atlas (no gaps/holes)
        const ax = col * cellSize + tx;
        const ay = row * cellSize + ty;
        const aIdx = (ay * atlasW + ax) * 4;
        const alpha = sa / 255;
        atlasData[aIdx] = Math.round(sr * alpha);
        atlasData[aIdx + 1] = Math.round(sg * alpha);
        atlasData[aIdx + 2] = Math.round(sb * alpha);
        atlasData[aIdx + 3] = 255;
      }
    }

    cells[key] = { width: cellSize, height: cellSize, data: cellData };
  }

  return {
    cells,
    atlas: { width: atlasW, height: atlasH, data: atlasData },
  };
}

/**
 * Carves the 64x64x64 voxel grid from TOP x FRONT x LEFT_SIDE silhouettes,
 * builds culled + horizontally-merged UV geometry, rotates 180 deg around Y so the nose faces -Z
 * (game forward axis), and normalizes to game machine dimensions (~5.8m length).
 */
function buildVoxelGeometry(
  cells: Record<ViewKey, RGBAImageBuffer>,
  atlas: RGBAImageBuffer,
  gridRes: number,
  cellSize: number,
  mergeHorizontalPolygons: boolean
): CarvedVoxelResult {
  const sampleAlpha = (buf: RGBAImageBuffer, u: number, v: number): number => {
    const px = Math.min(cellSize - 1, Math.max(0, Math.floor(u * cellSize)));
    const py = Math.min(cellSize - 1, Math.max(0, Math.floor(v * cellSize)));
    return buf.data[(py * cellSize + px) * 4 + 3];
  };

  const grid = new Uint8Array(gridRes * gridRes * gridRes);
  const idxOf = (x: number, y: number, z: number) => (z * gridRes + y) * gridRes + x;

  let activeCount = 0;
  for (let z = 0; z < gridRes; z++) {
    const uZ = (z + 0.5) / gridRes;
    for (let y = 0; y < gridRes; y++) {
      const uY = 1.0 - (y + 0.5) / gridRes;
      if (sampleAlpha(cells.leftSide, 1.0 - uZ, uY) <= 20) continue;

      for (let x = 0; x < gridRes; x++) {
        const uX = (x + 0.5) / gridRes;
        if (sampleAlpha(cells.top, uX, 1.0 - uZ) <= 20) continue;
        if (sampleAlpha(cells.front, uX, uY) <= 20) continue;

        grid[idxOf(x, y, z)] = 1;
        activeCount++;
      }
    }
  }

  const hasVoxel = (x: number, y: number, z: number): boolean => {
    if (x < 0 || x >= gridRes || y < 0 || y >= gridRes || z < 0 || z >= gridRes) return false;
    return grid[idxOf(x, y, z)] === 1;
  };

  const isEnclosed = (x: number, y: number, z: number): boolean =>
    hasVoxel(x + 1, y, z) &&
    hasVoxel(x - 1, y, z) &&
    hasVoxel(x, y + 1, z) &&
    hasVoxel(x, y - 1, z) &&
    hasVoxel(x, y, z + 1) &&
    hasVoxel(x, y, z - 1);

  const atlasW = atlas.width;
  const atlasH = atlas.height;
  const halfTexelU = 0.5 / atlasW;
  const halfTexelV = 0.5 / atlasH;

  const getCellUVBounds = (faceName: string) => {
    let col = 0;
    let row = 0;
    if (faceName === 'front') { col = 0; row = 0; }
    else if (faceName === 'left') { col = 1; row = 0; }
    else if (faceName === 'right') { col = 2; row = 0; }
    else if (faceName === 'top') { col = 0; row = 1; }
    else if (faceName === 'bottom') { col = 1; row = 1; }
    else if (faceName === 'rear') { col = 2; row = 1; }

    const pxMinX = col * cellSize;
    const pxMaxX = pxMinX + cellSize;
    const pxMinY = row * cellSize;
    const pxMaxY = pxMinY + cellSize;

    const minU = pxMinX / atlasW + halfTexelU;
    const maxU = pxMaxX / atlasW - halfTexelU;
    const maxV = 1.0 - pxMinY / atlasH - halfTexelV;
    const minV = 1.0 - pxMaxY / atlasH + halfTexelV;
    return { minU, maxU, minV, maxV };
  };

  const computeQuadUVs = (
    faceName: string,
    u0: number,
    v0: number,
    u1: number,
    v1: number
  ): number[][] => {
    const { minU, maxU, minV, maxV } = getCellUVBounds(faceName);
    const mapU = (u: number) => minU + u * (maxU - minU);
    const mapV = (v: number) => minV + v * (maxV - minV);

    if (faceName === 'top') {
      return [
        [mapU(u0), mapV(v1)],
        [mapU(u1), mapV(v1)],
        [mapU(u1), mapV(v0)],
        [mapU(u0), mapV(v0)],
      ];
    } else if (faceName === 'right' || faceName === 'left') {
      return [
        [mapU(u1), mapV(1.0 - v1)],
        [mapU(u0), mapV(1.0 - v1)],
        [mapU(u0), mapV(1.0 - v0)],
        [mapU(u1), mapV(1.0 - v0)],
      ];
    }
    return [
      [mapU(u0), mapV(1.0 - v1)],
      [mapU(u1), mapV(1.0 - v1)],
      [mapU(u1), mapV(1.0 - v0)],
      [mapU(u0), mapV(1.0 - v0)],
    ];
  };

  const rawPositions: number[] = [];
  const rawNormals: number[] = [];
  const uvs: number[] = [];

  const voxelSize = 2.0 / gridRes;
  const offset = 1.0;

  const addQuad = (v: number[][], nx: number, ny: number, nz: number, quadUVs: number[][]) => {
    const indices = [0, 1, 2, 0, 2, 3];
    for (const idx of indices) {
      rawPositions.push(v[idx][0], v[idx][1], v[idx][2]);
      rawNormals.push(nx, ny, nz);
      uvs.push(quadUVs[idx][0], quadUVs[idx][1]);
    }
  };

  const faces = [
    { dir: [0, 0, 1], name: 'front' },
    { dir: [0, 0, -1], name: 'rear' },
    { dir: [0, 1, 0], name: 'top' },
    { dir: [0, -1, 0], name: 'bottom' },
    { dir: [1, 0, 0], name: 'right' },
    { dir: [-1, 0, 0], name: 'left' },
  ];

  for (const face of faces) {
    const [nx, ny, nz] = face.dir;

    if (mergeHorizontalPolygons) {
      if (face.name === 'front' || face.name === 'rear') {
        for (let z = 0; z < gridRes; z++) {
          for (let y = 0; y < gridRes; y++) {
            let x = 0;
            while (x < gridRes) {
              if (!hasVoxel(x, y, z) || isEnclosed(x, y, z) || hasVoxel(x + nx, y + ny, z + nz)) {
                x++;
                continue;
              }
              const startX = x;
              let endX = x;
              while (
                endX + 1 < gridRes &&
                hasVoxel(endX + 1, y, z) &&
                !isEnclosed(endX + 1, y, z) &&
                !hasVoxel(endX + 1 + nx, y + ny, z + nz)
              ) {
                endX++;
              }

              const posX0 = startX * voxelSize - offset;
              const posX1 = (endX + 1) * voxelSize - offset;
              const posY = y * voxelSize - offset;
              const posZ = z * voxelSize - offset;
              let v: number[][];
              let localU0 = startX / gridRes;
              let localU1 = (endX + 1) / gridRes;
              const localV0 = 1.0 - (y + 1) / gridRes;
              const localV1 = 1.0 - y / gridRes;

              if (nz === 1) {
                v = [
                  [posX0, posY, posZ + voxelSize],
                  [posX1, posY, posZ + voxelSize],
                  [posX1, posY + voxelSize, posZ + voxelSize],
                  [posX0, posY + voxelSize, posZ + voxelSize],
                ];
              } else {
                v = [
                  [posX1, posY, posZ],
                  [posX0, posY, posZ],
                  [posX0, posY + voxelSize, posZ],
                  [posX1, posY + voxelSize, posZ],
                ];
                localU0 = 1.0 - (endX + 1) / gridRes;
                localU1 = 1.0 - startX / gridRes;
              }
              addQuad(v, nx, ny, nz, computeQuadUVs(face.name, localU0, localV0, localU1, localV1));
              x = endX + 1;
            }
          }
        }
      } else {
        for (let x = 0; x < gridRes; x++) {
          for (let y = 0; y < gridRes; y++) {
            let z = 0;
            while (z < gridRes) {
              if (!hasVoxel(x, y, z) || isEnclosed(x, y, z) || hasVoxel(x + nx, y + ny, z + nz)) {
                z++;
                continue;
              }
              const startZ = z;
              let endZ = z;
              while (
                endZ + 1 < gridRes &&
                hasVoxel(x, y, endZ + 1) &&
                !isEnclosed(x, y, endZ + 1) &&
                !hasVoxel(x + nx, y + ny, endZ + 1 + nz)
              ) {
                endZ++;
              }

              const posX = x * voxelSize - offset;
              const posY = y * voxelSize - offset;
              const posZ0 = startZ * voxelSize - offset;
              const posZ1 = (endZ + 1) * voxelSize - offset;
              let v: number[][] = [];
              let localU0 = 0;
              let localU1 = 0;
              let localV0 = 0;
              let localV1 = 0;

              if (ny === 1) {
                v = [
                  [posX, posY + voxelSize, posZ1],
                  [posX + voxelSize, posY + voxelSize, posZ1],
                  [posX + voxelSize, posY + voxelSize, posZ0],
                  [posX, posY + voxelSize, posZ0],
                ];
                localU0 = x / gridRes;
                localU1 = (x + 1) / gridRes;
                localV0 = startZ / gridRes;
                localV1 = (endZ + 1) / gridRes;
              } else if (ny === -1) {
                v = [
                  [posX, posY, posZ0],
                  [posX + voxelSize, posY, posZ0],
                  [posX + voxelSize, posY, posZ1],
                  [posX, posY, posZ1],
                ];
                localU0 = x / gridRes;
                localU1 = (x + 1) / gridRes;
                localV0 = 1.0 - (endZ + 1) / gridRes;
                localV1 = 1.0 - startZ / gridRes;
              } else if (nx === 1) {
                v = [
                  [posX + voxelSize, posY, posZ1],
                  [posX + voxelSize, posY, posZ0],
                  [posX + voxelSize, posY + voxelSize, posZ0],
                  [posX + voxelSize, posY + voxelSize, posZ1],
                ];
                localU0 = startZ / gridRes;
                localU1 = (endZ + 1) / gridRes;
                localV0 = 1.0 - (y + 1) / gridRes;
                localV1 = 1.0 - y / gridRes;
              } else {
                v = [
                  [posX, posY, posZ0],
                  [posX, posY, posZ1],
                  [posX, posY + voxelSize, posZ1],
                  [posX, posY + voxelSize, posZ0],
                ];
                localU0 = 1.0 - (endZ + 1) / gridRes;
                localU1 = 1.0 - startZ / gridRes;
                localV0 = 1.0 - (y + 1) / gridRes;
                localV1 = 1.0 - y / gridRes;
              }
              addQuad(v, nx, ny, nz, computeQuadUVs(face.name, localU0, localV0, localU1, localV1));
              z = endZ + 1;
            }
          }
        }
      }
    }
  }

  // Rotate 180 deg around Y so nose (+Z in voxelEngine) faces -Z (game forward),
  // compute tight bounds, and scale uniformly to game machine dimensions (~6.0m length).
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (let i = 0; i < rawPositions.length; i += 3) {
    const rx = -rawPositions[i];
    const ry = rawPositions[i + 1];
    const rz = -rawPositions[i + 2];
    if (rx < minX) minX = rx;
    if (rx > maxX) maxX = rx;
    if (ry < minY) minY = ry;
    if (ry > maxY) maxY = ry;
    if (rz < minZ) minZ = rz;
    if (rz > maxZ) maxZ = rz;
  }

  const rawW = Math.max(0.01, maxX - minX);
  const rawH = Math.max(0.01, maxY - minY);
  const rawL = Math.max(0.01, maxZ - minZ);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  // Target length ~6.0m, cap width at 4.4m so it fits comfortably inside collision radius
  const scale = Math.min(6.0 / rawL, 4.4 / rawW);
  const baseElevation = 0.12;

  const positions: number[] = new Array(rawPositions.length);
  const normals: number[] = new Array(rawNormals.length);

  for (let i = 0; i < rawPositions.length; i += 3) {
    const rx = -rawPositions[i];
    const ry = rawPositions[i + 1];
    const rz = -rawPositions[i + 2];
    positions[i] = Number(((rx - cx) * scale).toFixed(4));
    positions[i + 1] = Number(((ry - minY) * scale + baseElevation).toFixed(4));
    positions[i + 2] = Number(((rz - cz) * scale).toFixed(4));

    normals[i] = -rawNormals[i];
    normals[i + 1] = rawNormals[i + 1];
    normals[i + 2] = -rawNormals[i + 2];
  }

  const finalWidth = Number((rawW * scale).toFixed(3));
  const finalHeight = Number((rawH * scale).toFixed(3));
  const finalLength = Number((rawL * scale).toFixed(3));
  const rearZ = Number((finalLength * 0.5).toFixed(3));
  const thrusterY = Number((baseElevation + finalHeight * 0.36).toFixed(3));
  const thrusterHalfSpacing = Number(Math.min(0.85, finalWidth * 0.16).toFixed(3));

  return {
    positions,
    normals,
    uvs,
    atlasBuffer: atlas,
    bounds: {
      width: finalWidth,
      height: finalHeight,
      length: finalLength,
      rearZ,
      thrusterY,
      thrusterHalfSpacing,
    },
    voxelCount: activeCount,
    faceCount: Math.round(positions.length / 9),
  };
}
