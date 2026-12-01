// 整数グリッドでアンチエイリアスのない純粋なドット絵を描くヘルパー
export class PixelGrid {
    constructor(size) {
        this.size = size;
        this.data = new Uint8ClampedArray(size * size * 4);
    }
    parseHex(hex) {
        const clean = hex.startsWith('#') ? hex.slice(1) : hex;
        const num = parseInt(clean, 16);
        return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
    }
    setPixel(x, y, hex, alpha = 255) {
        const ix = Math.floor(x);
        const iy = Math.floor(y);
        if (ix < 0 || ix >= this.size || iy < 0 || iy >= this.size)
            return;
        const [r, g, b] = this.parseHex(hex);
        const idx = (iy * this.size + ix) * 4;
        this.data[idx + 0] = r;
        this.data[idx + 1] = g;
        this.data[idx + 2] = b;
        this.data[idx + 3] = alpha;
    }
    fillRect(x, y, w, h, hex) {
        const [r, g, b] = this.parseHex(hex);
        const x0 = Math.max(0, Math.floor(x));
        const y0 = Math.max(0, Math.floor(y));
        const x1 = Math.min(this.size, Math.floor(x + w));
        const y1 = Math.min(this.size, Math.floor(y + h));
        for (let py = y0; py < y1; py++) {
            for (let px = x0; px < x1; px++) {
                const idx = (py * this.size + px) * 4;
                this.data[idx + 0] = r;
                this.data[idx + 1] = g;
                this.data[idx + 2] = b;
                this.data[idx + 3] = 255;
            }
        }
    }
    fillCircle(cx, cy, radius, hex) {
        const [r, g, b] = this.parseHex(hex);
        const rSq = radius * radius;
        const x0 = Math.max(0, Math.floor(cx - radius));
        const y0 = Math.max(0, Math.floor(cy - radius));
        const x1 = Math.min(this.size - 1, Math.ceil(cx + radius));
        const y1 = Math.min(this.size - 1, Math.ceil(cy + radius));
        for (let py = y0; py <= y1; py++) {
            for (let px = x0; px <= x1; px++) {
                const dx = px + 0.5 - cx;
                const dy = py + 0.5 - cy;
                if (dx * dx + dy * dy <= rSq) {
                    const idx = (py * this.size + px) * 4;
                    this.data[idx + 0] = r;
                    this.data[idx + 1] = g;
                    this.data[idx + 2] = b;
                    this.data[idx + 3] = 255;
                }
            }
        }
    }
    fillEllipse(cx, cy, rx, ry, hex) {
        const [r, g, b] = this.parseHex(hex);
        const x0 = Math.max(0, Math.floor(cx - rx));
        const y0 = Math.max(0, Math.floor(cy - ry));
        const x1 = Math.min(this.size - 1, Math.ceil(cx + rx));
        const y1 = Math.min(this.size - 1, Math.ceil(cy + ry));
        for (let py = y0; py <= y1; py++) {
            for (let px = x0; px <= x1; px++) {
                const dx = (px + 0.5 - cx) / rx;
                const dy = (py + 0.5 - cy) / ry;
                if (dx * dx + dy * dy <= 1.0) {
                    const idx = (py * this.size + px) * 4;
                    this.data[idx + 0] = r;
                    this.data[idx + 1] = g;
                    this.data[idx + 2] = b;
                    this.data[idx + 3] = 255;
                }
            }
        }
    }
}
// 実験用シンプルシーン向け：オリジナルの64x64ピクセルアート花生成
export function createPixelFlowerTexture(size) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('Failed to get 2D rendering context');
    }
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    const center = size / 2;
    const petalRadius = size * 0.22;
    const petalDistance = size * 0.22;
    const centerRadius = size * 0.16;
    // 1. 赤い花びら（5枚）
    ctx.fillStyle = '#e63946';
    for (let i = 0; i < 5; i++) {
        const angle = (i * 2 * Math.PI) / 5 - Math.PI / 2;
        const px = center + Math.cos(angle) * petalDistance;
        const py = center + Math.sin(angle) * petalDistance;
        ctx.beginPath();
        ctx.arc(px, py, petalRadius, 0, Math.PI * 2);
        ctx.fill();
    }
    // 2. 黄色い花芯
    ctx.fillStyle = '#ffb703';
    ctx.beginPath();
    ctx.arc(center, center, centerRadius, 0, Math.PI * 2);
    ctx.fill();
    // 3. 中心部のドットアクセント
    ctx.fillStyle = '#fb8500';
    ctx.beginPath();
    ctx.arc(center, center, centerRadius * 0.45, 0, Math.PI * 2);
    ctx.fill();
    const imgData = ctx.getImageData(0, 0, size, size);
    return imgData.data;
}
// 茎・葉付きの花データ生成
export function createStemFlowerData(size, palette) {
    const pg = new PixelGrid(size);
    // 茎 (下端 y=size-1 から 花の中心 y=24 まで)
    for (let y = 24; y < size; y++) {
        const curve = Math.round(Math.sin((y - 24) * 0.09) * 1.5);
        const sx = 31 + curve;
        pg.fillRect(sx, y, 3, 1, '#2b6e2e');
        pg.setPixel(sx + 1, y, '#43943e');
    }
    // 左右の葉
    pg.fillEllipse(25, 48, 6, 3, '#2b6e2e');
    pg.fillEllipse(25, 47, 5, 2, '#43943e');
    pg.fillEllipse(38, 42, 6, 3, '#2b6e2e');
    pg.fillEllipse(38, 41, 5, 2, '#43943e');
    // 花びら (5枚)
    const cx = 32;
    const cy = 22;
    const petalDist = 10.5;
    const petalR = 8.5;
    for (let i = 0; i < 5; i++) {
        const angle = (i * 2 * Math.PI) / 5 - Math.PI / 2;
        const px = cx + Math.cos(angle) * petalDist;
        const py = cy + Math.sin(angle) * petalDist;
        pg.fillCircle(px, py + 1, petalR, palette.petalDark);
        pg.fillCircle(px, py, petalR - 0.5, palette.petalMain);
        pg.fillCircle(px - 1, py - 1.5, petalR * 0.55, palette.petalLight);
    }
    // 花芯
    pg.fillCircle(cx, cy, 6.5, palette.coreMain);
    pg.fillCircle(cx + 1, cy + 1, 3.2, palette.coreDot);
    pg.setPixel(cx - 2, cy - 2, '#ffffff');
    return pg.data;
}
// 草の束（短い草 / 背の高い草）
export function createGrassTuftData(size, tall) {
    const pg = new PixelGrid(size);
    const blades = tall
        ? [
            { xBase: 20, lean: -7, height: 34, c1: '#1e4d20', c2: '#2d6a30' },
            { xBase: 25, lean: -4, height: 42, c1: '#2d6a30', c2: '#459942' },
            { xBase: 30, lean: -1, height: 46, c1: '#235926', c2: '#5cb352' },
            { xBase: 34, lean: 3, height: 44, c1: '#2d6a30', c2: '#459942' },
            { xBase: 39, lean: 6, height: 38, c1: '#1e4d20', c2: '#378238' },
            { xBase: 43, lean: 9, height: 30, c1: '#2d6a30', c2: '#5cb352' },
        ]
        : [
            { xBase: 18, lean: -6, height: 22, c1: '#1e4d20', c2: '#2d6a30' },
            { xBase: 24, lean: -3, height: 28, c1: '#2d6a30', c2: '#459942' },
            { xBase: 29, lean: 0, height: 32, c1: '#235926', c2: '#5cb352' },
            { xBase: 34, lean: 2, height: 29, c1: '#2d6a30', c2: '#459942' },
            { xBase: 39, lean: 5, height: 25, c1: '#1e4d20', c2: '#378238' },
            { xBase: 44, lean: 7, height: 20, c1: '#2d6a30', c2: '#5cb352' },
        ];
    for (const b of blades) {
        for (let i = 0; i < b.height; i++) {
            const t = i / b.height;
            const y = size - 1 - i;
            const x = Math.round(b.xBase + b.lean * t * t);
            const width = t < 0.4 ? 4 : t < 0.75 ? 3 : 2;
            pg.fillRect(x, y, width, 1, b.c1);
            if (width >= 2) {
                pg.setPixel(x + 1, y, b.c2);
            }
        }
        // 背の高い草には穂先をつける
        if (tall && b.height >= 40) {
            const topY = size - 1 - b.height;
            const topX = Math.round(b.xBase + b.lean);
            pg.fillEllipse(topX + 1, topY, 2.2, 4.0, '#d9ed92');
        }
    }
    return pg.data;
}
// 茂み（ブッシュ: 通常 / 木の実付き）
export function createBushData(size, withBerries) {
    const pg = new PixelGrid(size);
    // ベースシャドウ（下部）
    pg.fillEllipse(32, 50, 25, 13, '#183d1d');
    pg.fillCircle(18, 48, 12, '#183d1d');
    pg.fillCircle(46, 48, 12, '#183d1d');
    // 中間トーンの葉塊
    const midBlobs = [
        [20, 44, 12],
        [44, 44, 12],
        [32, 38, 15],
        [23, 35, 11],
        [41, 35, 11],
    ];
    for (const [cx, cy, r] of midBlobs) {
        pg.fillCircle(cx, cy, r, '#29632e');
    }
    // 明るい葉塊（上部ハイライト）
    const lightBlobs = [
        [20, 41, 9],
        [44, 41, 9],
        [32, 33, 12],
        [24, 32, 9],
        [40, 32, 9],
    ];
    for (const [cx, cy, r] of lightBlobs) {
        pg.fillCircle(cx, cy, r, '#43943e');
    }
    const topHighlights = [
        [31, 28, 7],
        [22, 30, 6],
        [41, 30, 6],
        [17, 39, 5],
        [46, 39, 5],
    ];
    for (const [cx, cy, r] of topHighlights) {
        pg.fillCircle(cx, cy, r, '#65b855');
    }
    if (withBerries) {
        const spots = [
            [22, 36],
            [33, 31],
            [41, 38],
            [27, 44],
            [37, 45],
            [16, 44],
            [47, 43],
        ];
        for (const [bx, by] of spots) {
            pg.fillCircle(bx, by, 2.2, '#ff5964');
            pg.setPixel(bx - 1, by - 1, '#ffe66d');
        }
    }
    return pg.data;
}
// 広葉樹（木）
export function createBroadleafTreeData(size) {
    const pg = new PixelGrid(size);
    const s = size / 64;
    // 幹と根元
    pg.fillRect(28 * s, 36 * s, 8 * s, 28 * s, '#4a2c18');
    pg.fillRect(29 * s, 36 * s, 5 * s, 28 * s, '#694024');
    pg.fillRect(30 * s, 38 * s, 2 * s, 26 * s, '#825231');
    // 根元の広がり
    pg.fillRect(25 * s, 59 * s, 14 * s, 5 * s, '#4a2c18');
    pg.fillRect(27 * s, 57 * s, 10 * s, 5 * s, '#694024');
    // 樹冠（奥の濃い影）
    const shadowCircles = [
        [32, 26, 18],
        [17, 31, 13],
        [47, 31, 13],
        [22, 18, 13],
        [42, 18, 13],
        [32, 13, 13],
    ];
    for (const [cx, cy, r] of shadowCircles) {
        pg.fillCircle(cx * s, cy * s, r * s, '#193d1f');
    }
    // 樹冠（中間色）
    const midCircles = [
        [32, 24, 16],
        [17, 29, 11],
        [47, 29, 11],
        [23, 17, 11],
        [41, 17, 11],
        [32, 12, 11],
    ];
    for (const [cx, cy, r] of midCircles) {
        pg.fillCircle(cx * s, cy * s, r * s, '#29632e');
    }
    // 樹冠（明るい緑）
    const brightCircles = [
        [31, 21, 12],
        [18, 26, 8],
        [45, 26, 8],
        [24, 15, 9],
        [39, 15, 9],
        [32, 10, 9],
    ];
    for (const [cx, cy, r] of brightCircles) {
        pg.fillCircle(cx * s, cy * s, r * s, '#43943e');
    }
    // 樹冠（日向のハイライト）
    const highlightCircles = [
        [31, 8, 6],
        [23, 13, 6],
        [38, 13, 5.5],
        [29, 18, 7],
        [17, 24, 5],
        [44, 24, 5],
    ];
    for (const [cx, cy, r] of highlightCircles) {
        pg.fillCircle(cx * s, cy * s, r * s, '#68b856');
    }
    return pg.data;
}
// 針葉樹（マツ/モミの木）
export function createPineTreeData(size) {
    const pg = new PixelGrid(size);
    const s = size / 64;
    const centerX = 32 * s;
    // 幹
    pg.fillRect(29 * s, 48 * s, 6 * s, 16 * s, '#4a2c18');
    pg.fillRect(30 * s, 48 * s, 3 * s, 16 * s, '#694024');
    // 4段の三角形の葉層（下から上へ）
    const tiers = [
        { topY: 26, bottomY: 52, halfW: 23 },
        { topY: 17, bottomY: 41, halfW: 19 },
        { topY: 9, bottomY: 30, halfW: 15 },
        { topY: 2, bottomY: 19, halfW: 10 },
    ];
    for (const tier of tiers) {
        const topY = Math.round(tier.topY * s);
        const bottomY = Math.round(tier.bottomY * s);
        const halfW = tier.halfW * s;
        const h = bottomY - topY;
        for (let y = topY; y <= bottomY; y++) {
            const t = h > 0 ? (y - topY) / h : 0;
            const w = Math.max(1, Math.round(t * halfW));
            // 影ベース
            pg.fillRect(centerX - w, y, w * 2, 1, '#163824');
            // 中間色
            if (y < bottomY - 2 * s) {
                const mw = Math.max(1, Math.round(w - 2 * s));
                pg.fillRect(centerX - mw, y, Math.max(1, mw * 2 - Math.round(1 * s)), 1, '#235937');
            }
            // ハイライト（左側〜中央）
            if (y < bottomY - 4 * s) {
                const hw = Math.max(1, Math.floor(w * 0.55));
                pg.fillRect(centerX - hw - Math.round(1 * s), y, hw, 1, '#398550');
            }
        }
    }
    return pg.data;
}
// 雲（3種類のシルエット）
export function createCloudData(size, variant) {
    const pg = new PixelGrid(size);
    const puffs = variant === 0
        ? [
            [20, 36, 11],
            [44, 36, 11],
            [32, 30, 14],
            [23, 28, 11],
            [40, 29, 10],
            [13, 39, 8],
            [51, 39, 8],
        ]
        : variant === 1
            ? [
                [24, 35, 13],
                [41, 36, 11],
                [15, 39, 9],
                [49, 39, 8],
                [27, 26, 12],
                [39, 29, 10],
            ]
            : [
                [22, 36, 10],
                [39, 35, 12],
                [31, 29, 12],
                [15, 39, 7],
                [47, 39, 8],
            ];
    // 下部の影色（淡いブルーグレー）
    for (const [cx, cy, r] of puffs) {
        pg.fillCircle(cx, cy + 3, r, '#b5cde6');
    }
    pg.fillRect(14, 37, 36, 9, '#b5cde6');
    // 中間トーン（ごく薄い水色）
    for (const [cx, cy, r] of puffs) {
        pg.fillCircle(cx, cy + 1, r, '#d9e9f9');
    }
    // 純白のハイライト（上部）
    for (const [cx, cy, r] of puffs) {
        pg.fillCircle(cx, cy - 1, r - 1, '#ffffff');
    }
    return pg.data;
}
// 地面の草原リピートタイル（64x64）
export function createGrassTileData(size) {
    const pg = new PixelGrid(size);
    // 少し明るめで陽光を感じる芝生のベースカラー
    pg.fillRect(0, 0, size, size, '#4f9441');
    // 固定シードの疑似乱数でドット模様を配置
    let seed = 1337;
    const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 0xffffffff;
    };
    // 芝の濃いトーン（陰影パッチ）
    for (let i = 0; i < 90; i++) {
        const x = Math.floor(rand() * size);
        const y = Math.floor(rand() * size);
        pg.fillRect(x, y, 3, 2, '#3f7c34');
        pg.fillRect((x + 1) % size, (y + 1) % size, 2, 2, '#356d2a');
    }
    // 明るい草葉のディテール
    for (let i = 0; i < 120; i++) {
        const x = Math.floor(rand() * size);
        const y = Math.floor(rand() * size);
        pg.setPixel(x, y, '#63ab4e');
        pg.setPixel(x, (y + 1) % size, '#63ab4e');
        pg.setPixel((x + 1) % size, y, '#7bc95b');
    }
    // 小さな若草色のハイライトアクセント
    for (let i = 0; i < 35; i++) {
        const x = Math.floor(rand() * size);
        const y = Math.floor(rand() * size);
        pg.fillRect(x, y, 2, 2, '#98e070');
    }
    return pg.data;
}
