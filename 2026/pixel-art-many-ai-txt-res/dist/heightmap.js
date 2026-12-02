function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
}
function lerp(a, b, t) {
    return a + (b - a) * t;
}
function mixColor(c1, c2, t) {
    const k = clamp(t, 0, 1);
    return [
        lerp(c1[0], c2[0], k),
        lerp(c1[1], c2[1], k),
        lerp(c1[2], c2[2], k),
    ];
}
// ハイトマップ地形の補間評価とメッシュ生成
export class Heightmap {
    constructor(def) {
        if (!def.grid.length || !def.grid[0].length) {
            throw new Error('Heightmap grid must be non-empty');
        }
        this.originX = def.originX;
        this.originZ = def.originZ;
        this.sizeX = def.sizeX;
        this.sizeZ = def.sizeZ;
        this.baseY = def.baseY;
        this.heightScale = def.heightScale;
        this.grid = def.grid;
        this.rows = def.grid.length;
        this.cols = def.grid[0].length;
        let maxVal = 0;
        for (let r = 0; r < this.rows; r++) {
            if (def.grid[r].length !== this.cols) {
                throw new Error(`Heightmap row ${r} length mismatch`);
            }
            for (let c = 0; c < this.cols; c++) {
                if (def.grid[r][c] > maxVal) {
                    maxVal = def.grid[r][c];
                }
            }
        }
        this.maxHeight = this.baseY + maxVal * this.heightScale;
    }
    // ワールド座標 (x, z) における地形高さをバイリニア補間で取得
    getHeight(worldX, worldZ) {
        const u = clamp((worldX - this.originX) / this.sizeX, 0, 1);
        const v = clamp((worldZ - this.originZ) / this.sizeZ, 0, 1);
        const fx = u * (this.cols - 1);
        const fz = v * (this.rows - 1);
        const x0 = Math.floor(fx);
        const z0 = Math.floor(fz);
        const x1 = Math.min(this.cols - 1, x0 + 1);
        const z1 = Math.min(this.rows - 1, z0 + 1);
        const tx = fx - x0;
        const tz = fz - z0;
        const h00 = this.grid[z0][x0];
        const h10 = this.grid[z0][x1];
        const h01 = this.grid[z1][x0];
        const h11 = this.grid[z1][x1];
        const h0 = lerp(h00, h10, tx);
        const h1 = lerp(h01, h11, tx);
        return this.baseY + lerp(h0, h1, tz) * this.heightScale;
    }
    // 中心差分による法線ベクトル算出
    getNormal(worldX, worldZ) {
        const eps = 0.75;
        const hL = this.getHeight(worldX - eps, worldZ);
        const hR = this.getHeight(worldX + eps, worldZ);
        const hD = this.getHeight(worldX, worldZ - eps);
        const hU = this.getHeight(worldX, worldZ + eps);
        const nx = hL - hR;
        const ny = 2.0 * eps;
        const nz = hD - hU;
        const len = Math.hypot(nx, ny, nz) || 1;
        return [nx / len, ny / len, nz / len];
    }
    // ヨーロッパ山麓の色調と太陽光シェーディング付きの地形メッシュを生成
    // 頂点レイアウト: [x, y, z, r, g, b, u, v] (8 floats)
    buildTerrainMesh(subdivX, subdivZ) {
        const vertsX = subdivX + 1;
        const vertsZ = subdivZ + 1;
        const vertices = new Float32Array(vertsX * vertsZ * 8);
        // ヨーロッパ山麓の草原・丘陵・岩肌・山頂のパレット
        const valleyGrass = [0.40, 0.67, 0.28];
        const sunlitMeadow = [0.49, 0.74, 0.31];
        const alpineSlope = [0.30, 0.54, 0.27];
        const rockySlope = [0.47, 0.51, 0.49];
        const peakStone = [0.68, 0.73, 0.76];
        const snowCap = [0.89, 0.93, 0.96];
        // 太陽光方向（穏やかな午前の斜光）
        const sunLen = Math.hypot(0.55, 0.74, 0.39);
        const sunDir = [0.55 / sunLen, 0.74 / sunLen, 0.39 / sunLen];
        const uvRepeat = 0.32;
        const heightRange = Math.max(0.001, this.maxHeight - this.baseY);
        let ptr = 0;
        for (let iz = 0; iz < vertsZ; iz++) {
            const vz = iz / subdivZ;
            const worldZ = this.originZ + vz * this.sizeZ;
            for (let ix = 0; ix < vertsX; ix++) {
                const vx = ix / subdivX;
                const worldX = this.originX + vx * this.sizeX;
                const worldY = this.getHeight(worldX, worldZ);
                const normal = this.getNormal(worldX, worldZ);
                const normH = clamp((worldY - this.baseY) / heightRange, 0, 1);
                const slope = 1.0 - normal[1]; // 0 = 平坦, 大きいほど急斜面
                // 標高に応じたベースカラー
                let color = mixColor(valleyGrass, sunlitMeadow, clamp(normH * 3.0, 0, 1));
                if (normH > 0.25) {
                    color = mixColor(color, alpineSlope, clamp((normH - 0.25) / 0.35, 0, 1));
                }
                if (normH > 0.62) {
                    color = mixColor(color, peakStone, clamp((normH - 0.62) / 0.22, 0, 1));
                }
                if (normH > 0.80) {
                    color = mixColor(color, snowCap, clamp((normH - 0.80) / 0.16, 0, 1));
                }
                // 急斜面は岩肌をブレンド
                const rockBlend = clamp((slope - 0.16) * 3.0, 0, 0.85);
                color = mixColor(color, rockySlope, rockBlend);
                // 柔らかなディレクショナルライト＋空の環境光
                const ndotl = Math.max(0, normal[0] * sunDir[0] + normal[1] * sunDir[1] + normal[2] * sunDir[2]);
                const light = 0.58 + ndotl * 0.48;
                vertices[ptr++] = worldX;
                vertices[ptr++] = worldY;
                vertices[ptr++] = worldZ;
                vertices[ptr++] = clamp(color[0] * light, 0, 1);
                vertices[ptr++] = clamp(color[1] * light, 0, 1);
                vertices[ptr++] = clamp(color[2] * light, 0, 1);
                vertices[ptr++] = worldX * uvRepeat;
                vertices[ptr++] = worldZ * uvRepeat;
            }
        }
        const indices = new Uint32Array(subdivX * subdivZ * 6);
        let idx = 0;
        for (let iz = 0; iz < subdivZ; iz++) {
            for (let ix = 0; ix < subdivX; ix++) {
                const i00 = iz * vertsX + ix;
                const i10 = i00 + 1;
                const i01 = i00 + vertsX;
                const i11 = i01 + 1;
                indices[idx++] = i00;
                indices[idx++] = i01;
                indices[idx++] = i10;
                indices[idx++] = i10;
                indices[idx++] = i01;
                indices[idx++] = i11;
            }
        }
        return {
            vertices,
            indices,
            indexCount: indices.length,
        };
    }
}
