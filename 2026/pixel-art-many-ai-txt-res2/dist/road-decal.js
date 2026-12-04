function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return (0.5 *
        (2 * p1 +
            (-p0 + p2) * t +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
            (-p0 + 3 * p1 - 3 * p2 + p3) * t3));
}
function sampleSpline(points, stepDist = 1.1) {
    if (points.length < 2)
        return [...points];
    const out = [];
    for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[Math.max(0, i - 1)];
        const p1 = points[i];
        const p2 = points[i + 1];
        const p3 = points[Math.min(points.length - 1, i + 2)];
        const approxLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
        const steps = Math.max(4, Math.ceil(approxLen / stepDist));
        for (let s = 0; s < steps; s++) {
            const t = s / steps;
            out.push([
                catmullRom(p0[0], p1[0], p2[0], p3[0], t),
                catmullRom(p0[1], p1[1], p2[1], p3[1], t),
            ]);
        }
    }
    out.push(points[points.length - 1]);
    return out;
}
function distSqPointToSegment(px, pz, ax, az, bx, bz) {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq <= 1e-6) {
        const dx = px - ax;
        const dz = pz - az;
        return dx * dx + dz * dz;
    }
    let t = ((px - ax) * abx + (pz - az) * abz) / lenSq;
    if (t < 0)
        t = 0;
    else if (t > 1)
        t = 1;
    const cx = ax + abx * t;
    const cz = az + abz * t;
    const dx = px - cx;
    const dz = pz - cz;
    return dx * dx + dz * dz;
}
// 道・広場のスプライン管理、クリアランス判定、ハイトマップ追従デカールメッシュ生成
export class RoadNetwork {
    constructor(roads = [], plazas = []) {
        this.segments = [];
        this.roads = roads;
        this.plazas = plazas;
        this.sampledPaths = [];
        for (const road of roads) {
            const pts = sampleSpline(road.points, 1.0);
            this.sampledPaths.push(pts);
            const halfWidth = road.width * 0.5 + (road.clearance ?? 0.35);
            for (let i = 0; i < pts.length - 1; i++) {
                this.segments.push({
                    ax: pts[i][0],
                    az: pts[i][1],
                    bx: pts[i + 1][0],
                    bz: pts[i + 1][1],
                    halfWidth,
                });
            }
        }
    }
    get hasGeometry() {
        return this.roads.length > 0 || this.plazas.length > 0;
    }
    // 指定ワールド座標 (x, z) が道または広場のクリアランス範囲内にあるか判定
    isOnRoad(worldX, worldZ, extraMargin = 0) {
        for (let i = 0; i < this.plazas.length; i++) {
            const p = this.plazas[i];
            const rx = p.radiusX + (p.clearance ?? 0.3) + extraMargin;
            const rz = p.radiusZ + (p.clearance ?? 0.3) + extraMargin;
            const nx = (worldX - p.center[0]) / rx;
            const nz = (worldZ - p.center[1]) / rz;
            if (nx * nx + nz * nz <= 1.0) {
                return true;
            }
        }
        for (let i = 0; i < this.segments.length; i++) {
            const seg = this.segments[i];
            const r = seg.halfWidth + extraMargin;
            if (distSqPointToSegment(worldX, worldZ, seg.ax, seg.az, seg.bx, seg.bz) <=
                r * r) {
                return true;
            }
        }
        return false;
    }
    // 全道・広場を 1 つのハイトマップ追従デカールメッシュへ統合
    // 頂点レイアウト: [x, y, z, u, v, styleId, edgeFactor, shade] (8 floats)
    buildDecalMesh(heightmap) {
        const verts = [];
        const indices = [];
        const sunLen = Math.hypot(0.55, 0.74, 0.39);
        const sunDir = [0.55 / sunLen, 0.74 / sunLen, 0.39 / sunLen];
        const liftY = 0.04;
        const calcShade = (x, z) => {
            const n = heightmap.getNormal(x, z);
            const ndotl = Math.max(0, n[0] * sunDir[0] + n[1] * sunDir[1] + n[2] * sunDir[2]);
            return 0.60 + ndotl * 0.44;
        };
        // 1) スプライン道リボン（横方向4分割して地形の微妙な起伏にも追従）
        const crossSteps = 4;
        for (let rIdx = 0; rIdx < this.roads.length; rIdx++) {
            const road = this.roads[rIdx];
            const pts = this.sampledPaths[rIdx];
            if (pts.length < 2)
                continue;
            const styleId = road.style === 'cobble' ? 1.0 : 0.0;
            const halfW = road.width * 0.5;
            const baseVertex = verts.length / 8;
            let distAlong = 0;
            for (let i = 0; i < pts.length; i++) {
                const curr = pts[i];
                if (i > 0) {
                    distAlong += Math.hypot(curr[0] - pts[i - 1][0], curr[1] - pts[i - 1][1]);
                }
                const prev = pts[Math.max(0, i - 1)];
                const next = pts[Math.min(pts.length - 1, i + 1)];
                let tx = next[0] - prev[0];
                let tz = next[1] - prev[1];
                const tLen = Math.hypot(tx, tz) || 1;
                tx /= tLen;
                tz /= tLen;
                // 進行方向に対する右方向ベクトル
                const rx = -tz;
                const rz = tx;
                for (let c = 0; c <= crossSteps; c++) {
                    const frac = (c / crossSteps) * 2.0 - 1.0; // -1 .. +1
                    const wx = curr[0] + rx * frac * halfW;
                    const wz = curr[1] + rz * frac * halfW;
                    const wy = heightmap.getHeight(wx, wz) + liftY;
                    const u = (frac * 0.5 + 0.5) * (road.width * 0.55);
                    const v = distAlong * 0.55;
                    const edgeFactor = Math.abs(frac);
                    const shade = calcShade(wx, wz);
                    verts.push(wx, wy, wz, u, v, styleId, edgeFactor, shade);
                }
            }
            const rowStride = crossSteps + 1;
            for (let i = 0; i < pts.length - 1; i++) {
                for (let c = 0; c < crossSteps; c++) {
                    const i00 = baseVertex + i * rowStride + c;
                    const i10 = i00 + 1;
                    const i01 = i00 + rowStride;
                    const i11 = i01 + 1;
                    indices.push(i00, i01, i10);
                    indices.push(i10, i01, i11);
                }
            }
        }
        // 2) 村の石畳広場（同心円リング分割で地形に滑らかに追従）
        const radialRings = 5;
        const angularSteps = 28;
        for (const plaza of this.plazas) {
            const styleId = plaza.style === 'cobble' ? 1.0 : 0.0;
            const [cx, cz] = plaza.center;
            const centerVertIdx = verts.length / 8;
            const cy = heightmap.getHeight(cx, cz) + liftY + 0.01;
            verts.push(cx, cy, cz, cx * 0.55, cz * 0.55, styleId, 0.0, calcShade(cx, cz));
            const ringStartBase = centerVertIdx + 1;
            for (let r = 1; r <= radialRings; r++) {
                const rf = r / radialRings;
                for (let a = 0; a < angularSteps; a++) {
                    const ang = (a / angularSteps) * Math.PI * 2;
                    const wx = cx + Math.cos(ang) * plaza.radiusX * rf;
                    const wz = cz + Math.sin(ang) * plaza.radiusZ * rf;
                    const wy = heightmap.getHeight(wx, wz) + liftY + 0.01;
                    verts.push(wx, wy, wz, wx * 0.55, wz * 0.55, styleId, rf, calcShade(wx, wz));
                }
            }
            // 中心ファン
            for (let a = 0; a < angularSteps; a++) {
                const nextA = (a + 1) % angularSteps;
                indices.push(centerVertIdx, ringStartBase + a, ringStartBase + nextA);
            }
            // 外側リング
            for (let r = 1; r < radialRings; r++) {
                const innerStart = ringStartBase + (r - 1) * angularSteps;
                const outerStart = ringStartBase + r * angularSteps;
                for (let a = 0; a < angularSteps; a++) {
                    const nextA = (a + 1) % angularSteps;
                    const i0 = innerStart + a;
                    const i1 = innerStart + nextA;
                    const o0 = outerStart + a;
                    const o1 = outerStart + nextA;
                    indices.push(i0, o0, i1);
                    indices.push(i1, o0, o1);
                }
            }
        }
        return {
            vertices: new Float32Array(verts),
            indices: new Uint32Array(indices),
            indexCount: indices.length,
        };
    }
}
