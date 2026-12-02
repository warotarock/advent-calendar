// 再現性のあるシード付き乱数 (Mulberry32)
export function createSeededRandom(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function hashString(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
    }
    return h;
}
function normalizeEntry(entry) {
    if (entry === null)
        return null;
    if (typeof entry === 'string') {
        return {
            variants: [entry],
            yOffset: 0,
            clusterMin: 1,
            clusterMax: 1,
            clusterRadius: 0,
        };
    }
    const variants = entry.variants && entry.variants.length > 0
        ? entry.variants
        : entry.artId
            ? [entry.artId]
            : [];
    if (variants.length === 0)
        return null;
    let clusterMin = 1;
    let clusterMax = 1;
    if (typeof entry.clusterCount === 'number') {
        clusterMin = Math.max(1, Math.floor(entry.clusterCount));
        clusterMax = clusterMin;
    }
    else if (Array.isArray(entry.clusterCount)) {
        clusterMin = Math.max(1, Math.floor(entry.clusterCount[0]));
        clusterMax = Math.max(clusterMin, Math.floor(entry.clusterCount[1]));
    }
    return {
        variants,
        scale: entry.scale,
        yOffset: entry.yOffset ?? 0,
        jitter: entry.jitter,
        scaleJitter: entry.scaleJitter,
        driftSpeed: entry.driftSpeed,
        clusterMin,
        clusterMax,
        clusterRadius: entry.clusterRadius ?? 0,
        avoidRoads: entry.avoidRoads,
    };
}
// JSON の配置セット群とハイトマップ・道ネットワークから全ビルボードインスタンスを展開
export function buildBillboardsFromScene(scene, registry, heightmap, roadNetwork) {
    const billboards = [];
    for (const set of scene.placements) {
        const rand = createSeededRandom(set.seed ?? hashString(set.id));
        const [originX, originY, originZ] = set.origin;
        const [cellX, cellZ] = set.cellSize;
        const defaultJitter = set.jitter ?? 0;
        const defaultScaleJitter = set.scaleJitter ?? 0;
        const defaultDriftSpeed = set.driftSpeed ?? 0;
        const setAvoidRoads = set.avoidRoads ?? set.heightMode === 'terrain';
        for (let r = 0; r < set.grid.length; r++) {
            const row = set.grid[r];
            for (let c = 0; c < row.length; c++) {
                const ch = row[c];
                if (ch === ' ' || ch === '.')
                    continue;
                const rawEntry = set.palette[ch];
                if (rawEntry === undefined) {
                    throw new Error(`Placement set "${set.id}" at (${c}, ${r}): unknown palette symbol "${ch}"`);
                }
                const entry = normalizeEntry(rawEntry);
                if (!entry)
                    continue;
                const jitter = entry.jitter ?? defaultJitter;
                const scaleJitter = entry.scaleJitter ?? defaultScaleJitter;
                const driftSpeed = entry.driftSpeed ?? defaultDriftSpeed;
                const avoidRoads = entry.avoidRoads ?? setAvoidRoads;
                const jx = jitter > 0 ? (rand() - 0.5) * 2.0 * jitter * cellX : 0;
                const jz = jitter > 0 ? (rand() - 0.5) * 2.0 * jitter * cellZ : 0;
                const centerX = originX + c * cellX + jx;
                const centerZ = originZ + r * cellZ + jz;
                const count = entry.clusterMax > entry.clusterMin
                    ? entry.clusterMin +
                        Math.floor(rand() * (entry.clusterMax - entry.clusterMin + 1))
                    : entry.clusterMin;
                for (let k = 0; k < count; k++) {
                    const artId = entry.variants.length === 1
                        ? entry.variants[0]
                        : entry.variants[Math.floor(rand() * entry.variants.length)];
                    const asset = registry.assetsById.get(artId);
                    if (!asset) {
                        throw new Error(`Placement set "${set.id}": unknown pixel art id "${artId}"`);
                    }
                    let worldX = centerX;
                    let worldZ = centerZ;
                    if (count > 1 && entry.clusterRadius > 0) {
                        const angle = rand() * Math.PI * 2;
                        // 中心ほど密になる自然な群生分布
                        const dist = Math.pow(rand(), 0.72) * entry.clusterRadius;
                        worldX += Math.cos(angle) * dist;
                        worldZ += Math.sin(angle) * dist;
                    }
                    // 地形配置かつ道回避有効時は、道・広場の上をスキップ
                    if (avoidRoads && roadNetwork && roadNetwork.isOnRoad(worldX, worldZ)) {
                        continue;
                    }
                    const baseY = set.heightMode === 'terrain'
                        ? heightmap.getHeight(worldX, worldZ) + originY
                        : originY;
                    const worldY = baseY + entry.yOffset;
                    const baseScale = entry.scale ?? asset.defaultScale;
                    const scaleFactor = scaleJitter > 0 ? 1.0 + (rand() - 0.5) * 2.0 * scaleJitter : 1.0;
                    const scaleY = baseScale * scaleFactor;
                    const scaleX = scaleY * asset.aspectRatio;
                    billboards.push({
                        asset,
                        pos: [worldX, worldY, worldZ],
                        scaleX,
                        scaleY,
                        bucketIndex: asset.bucketIndex,
                        layerIndex: asset.layerIndex,
                        driftSpeed,
                        depth: 0,
                    });
                }
            }
        }
    }
    return billboards;
}
