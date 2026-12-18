import { RenderImage, WebGLRender } from 'flex-stroke-render'

/**
 * ストローク描画に必要なペン先（Nib）と紙質（Surface）のテクスチャペア
 */
export interface StrokeTexturePair {
  nibTexture: RenderImage
  surfaceTexture: RenderImage
  dispose: () => void
}

/** 既存コード互換エイリアス */
export type StrokeSolidTexturePair = StrokeTexturePair

/**
 * プレイグラウンドで選択可能なテクスチャ質感プリセット
 */
export type StrokeTexturePreset = 'solid' | 'charcoal' | 'pencil' | 'felt-brush'

export interface StrokeTexturePresetOption {
  id: StrokeTexturePreset
  label: string
  description: string
}

export const STROKE_TEXTURE_PRESETS: readonly StrokeTexturePresetOption[] = [
  {
    id: 'solid',
    label: '単色',
    description: '従来の単色テクスチャ（ペン先: 50%グレー、紙質: 黒）',
  },
  {
    id: 'pencil',
    label: '鉛筆',
    description: '周期 Worley セルラー＋微細粒子による描画紙の歯ごたえ質感',
  },
  {
    id: 'charcoal',
    label: 'チョーク',
    description: '周期 fBm ノイズによる粗めの粒状かすれ質感',
  },
  {
    id: 'felt-brush',
    label: 'フェルト',
    description: '異方性 fBm＋3×3 ラップ描画による繊維・毛筋質感',
  },
] as const

const DEFAULT_SOLID_TEXTURE_SIZE = 64
const DEFAULT_PROCEDURAL_TEXTURE_SIZE = 256
const DEFAULT_PROCEDURAL_TEXTURE_SEED = 202501
const DEFAULT_NIB_SOLID_COLOR = 'rgb(128, 128, 128)'
const DEFAULT_SURFACE_SOLID_COLOR = '#000000'
const TARGET_NIB_MEAN_LUMINANCE = 0.5
const BYTE_CHANNEL_MAX = 255

const SURFACE_SEED_OFFSET = 7919
const GRAIN_HASH_SEED_OFFSET = 31337
const FIBER_SEED_OFFSET = 51423

const CHARCOAL_NIB_CONFIG = {
  basePeriod: 6,
  octaves: 5,
  persistence: 0.58,
  grainWeight: 0.28,
  contrastGain: 4.6,
} as const

const CHARCOAL_SURFACE_CONFIG = {
  fbmPeriod: 8,
  fbmOctaves: 4,
  fbmPersistence: 0.55,
  worleyCells: 12,
  worleyWeight: 0.45,
  valleyPower: 1.35,
  maxStrength: 0.92,
} as const

const PENCIL_NIB_CONFIG = {
  fbmPeriod: 14,
  fbmOctaves: 4,
  fbmPersistence: 0.52,
  worleyCells: 20,
  worleyWeight: 0.4,
  grainWeight: 0.52,
  contrastGain: 2.1,
} as const

const PENCIL_SURFACE_CONFIG = {
  fbmPeriod: 18,
  fbmOctaves: 3,
  fbmPersistence: 0.5,
  worleyCells: 26,
  worleyWeight: 0.65,
  valleyPower: 1.2,
  maxStrength: 0.88,
} as const

const FELT_NIB_CONFIG = {
  basePeriodX: 6,
  basePeriodY: 18,
  octaves: 4,
  persistence: 0.55,
  grainWeight: 0.14,
  contrastGain: 1.8,
  fiberCount: 280,
  fiberMinLength: 14,
  fiberMaxLength: 42,
  fiberMinWidth: 0.8,
  fiberMaxWidth: 2.2,
  fiberBaseAngleRad: 0.18,
  fiberAngleSpreadRad: 0.35,
  fiberMinAlpha: 0.08,
  fiberMaxAlpha: 0.22,
} as const

const FELT_SURFACE_CONFIG = {
  basePeriodX: 20,
  basePeriodY: 7,
  octaves: 3,
  persistence: 0.5,
  maxBaseStrength: 0.65,
  fiberCount: 180,
  fiberMinLength: 10,
  fiberMaxLength: 28,
  fiberMinWidth: 0.7,
  fiberMaxWidth: 1.6,
  fiberBaseAngleRad: -0.22,
  fiberAngleSpreadRad: 0.45,
  fiberMinAlpha: 0.06,
  fiberMaxAlpha: 0.18,
} as const

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function positiveModulo(value: number, modulus: number): number {
  const m = value % modulus
  return m < 0 ? m + modulus : m
}

function fadeQuintic(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function createSeededPrng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * トーラス（周期境界）上の格子点ハッシュ値 [0, 1) を返す
 */
function hash2DPeriodic(
  ix: number,
  iy: number,
  periodX: number,
  periodY: number,
  seed: number
): number {
  const wx = positiveModulo(ix, periodX)
  const wy = positiveModulo(iy, periodY)
  let h = (Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041)) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/**
 * 周期境界対応の 2D Value ノイズ [0, 1)
 */
function samplePeriodicValueNoise(
  u: number,
  v: number,
  periodX: number,
  periodY: number,
  seed: number
): number {
  const gx = u * periodX
  const gy = v * periodY
  const ix0 = Math.floor(gx)
  const iy0 = Math.floor(gy)
  const fx = fadeQuintic(gx - ix0)
  const fy = fadeQuintic(gy - iy0)

  const n00 = hash2DPeriodic(ix0, iy0, periodX, periodY, seed)
  const n10 = hash2DPeriodic(ix0 + 1, iy0, periodX, periodY, seed)
  const n01 = hash2DPeriodic(ix0, iy0 + 1, periodX, periodY, seed)
  const n11 = hash2DPeriodic(ix0 + 1, iy0 + 1, periodX, periodY, seed)

  return lerp(lerp(n00, n10, fx), lerp(n01, n11, fx), fy)
}

/**
 * 周期境界対応の fBm（複数オクターブ合成）ノイズ [0, 1]
 */
function samplePeriodicFbm(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  persistence: number,
  seed: number
): number {
  let amplitude = 1.0
  let total = 0.0
  let norm = 0.0

  for (let o = 0; o < octaves; o++) {
    const mult = 1 << o
    const px = Math.max(1, basePeriodX * mult)
    const py = Math.max(1, basePeriodY * mult)
    total += amplitude * samplePeriodicValueNoise(u, v, px, py, seed + o * 1013)
    norm += amplitude
    amplitude *= persistence
  }

  return norm > 0 ? total / norm : 0.5
}

/**
 * 周期境界対応の Worley（セルラー）最近傍距離 [0, 1]
 */
function samplePeriodicWorley(
  u: number,
  v: number,
  cellsX: number,
  cellsY: number,
  seed: number
): number {
  const gx = u * cellsX
  const gy = v * cellsY
  const cx0 = Math.floor(gx)
  const cy0 = Math.floor(gy)

  let minDistSq = Number.POSITIVE_INFINITY
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ncx = cx0 + dx
      const ncy = cy0 + dy
      const jx = hash2DPeriodic(ncx, ncy, cellsX, cellsY, seed + 17)
      const jy = hash2DPeriodic(ncx, ncy, cellsX, cellsY, seed + 53)
      const px = ncx + jx
      const py = ncy + jy
      const distSq = (gx - px) * (gx - px) + (gy - py) * (gy - py)
      if (distSq < minDistSq) {
        minDistSq = distSq
      }
    }
  }

  // セル単位で最大距離は約 √2、中央値は 0.5 前後のため 0.85 で正規化
  return clamp01(Math.sqrt(minDistSq) / 0.85)
}

function applyCenterContrast(value: number, gain: number): number {
  const centered = (value - 0.5) * gain
  return clamp01(0.5 + 0.5 * Math.tanh(centered))
}

function writeGrayscaleFieldToCanvas(
  size: number,
  sampler: (x: number, y: number, u: number, v: number) => number,
  targetMean?: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return canvas
  }

  const pixelCount = size * size
  const values = new Float32Array(pixelCount)
  let sum = 0

  for (let y = 0; y < size; y++) {
    const v = y / size
    const rowOffset = y * size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const val = clamp01(sampler(x, y, u, v))
      values[rowOffset + x] = val
      sum += val
    }
  }

  const mean = pixelCount > 0 ? sum / pixelCount : 0.5
  const meanShift = targetMean !== undefined ? targetMean - mean : 0

  const imageData = ctx.createImageData(size, size)
  const data = imageData.data
  for (let i = 0; i < pixelCount; i++) {
    const byte = Math.round(clamp01(values[i] + meanShift) * BYTE_CHANNEL_MAX)
    const offset = i * 4
    data[offset] = byte
    data[offset + 1] = byte
    data[offset + 2] = byte
    data[offset + 3] = BYTE_CHANNEL_MAX
  }
  ctx.putImageData(imageData, 0, 0)
  return canvas
}

function calibrateCanvasMeanLuminance(canvas: HTMLCanvasElement, targetMean: number): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const { width, height } = canvas
  const imageData = ctx.getImageData(0, 0, width, height)
  const data = imageData.data
  const pixelCount = width * height
  if (pixelCount === 0) return

  let sum = 0
  for (let i = 0; i < pixelCount; i++) {
    sum += data[i * 4] / BYTE_CHANNEL_MAX
  }

  const shift = targetMean - sum / pixelCount
  for (let i = 0; i < pixelCount; i++) {
    const offset = i * 4
    const nextByte = Math.round(
      clamp01(data[offset] / BYTE_CHANNEL_MAX + shift) * BYTE_CHANNEL_MAX
    )
    data[offset] = nextByte
    data[offset + 1] = nextByte
    data[offset + 2] = nextByte
    data[offset + 3] = BYTE_CHANNEL_MAX
  }
  ctx.putImageData(imageData, 0, 0)
}

interface WrappedFiberStrokeOptions {
  fiberCount: number
  minLength: number
  maxLength: number
  minWidth: number
  maxWidth: number
  baseAngleRad: number
  angleSpreadRad: number
  minAlpha: number
  maxAlpha: number
  seed: number
  /** true の場合は明暗両方の繊維、false の場合は明るい繊維寄り（紙目用） */
  bidirectionalTone: boolean
}

/**
 * 3×3 タイルラップ描画を用いてシームレスな繊維ストロークを重ね描きする
 */
function drawWrappedFiberLayer(
  canvas: HTMLCanvasElement,
  options: WrappedFiberStrokeOptions
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const size = canvas.width
  const rand = createSeededPrng(options.seed)

  ctx.save()
  ctx.lineCap = 'round'

  for (let i = 0; i < options.fiberCount; i++) {
    const cx = rand() * size
    const cy = rand() * size
    const length = lerp(options.minLength, options.maxLength, rand())
    const angle = options.baseAngleRad + (rand() - 0.5) * options.angleSpreadRad
    const halfDx = Math.cos(angle) * length * 0.5
    const halfDy = Math.sin(angle) * length * 0.5
    const alpha = lerp(options.minAlpha, options.maxAlpha, rand())
    const lineWidth = lerp(options.minWidth, options.maxWidth, rand())

    const tone = options.bidirectionalTone
      ? rand() < 0.5
        ? 255
        : 0
      : rand() < 0.75
        ? 235
        : 40

    ctx.strokeStyle = `rgba(${tone}, ${tone}, ${tone}, ${alpha.toFixed(3)})`
    ctx.lineWidth = lineWidth

    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const shiftX = ox * size
        const shiftY = oy * size
        ctx.beginPath()
        ctx.moveTo(cx - halfDx + shiftX, cy - halfDy + shiftY)
        ctx.lineTo(cx + halfDx + shiftX, cy + halfDy + shiftY)
        ctx.stroke()
      }
    }
  }

  ctx.restore()
}

/**
 * Canvas API を使用して単色で塗りつぶした HTMLCanvasElement を作成する
 */
export function createSolidColorCanvas(
  width: number,
  height: number,
  fillStyle: string
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = fillStyle
    ctx.fillRect(0, 0, width, height)
  }
  return canvas
}

/**
 * Canvas API で単色画像を作成し、WebGLテクスチャとして転送済みの RenderImage を生成する
 */
export function createSolidColorRenderImage(
  render: WebGLRender,
  fillStyle: string,
  size = DEFAULT_SOLID_TEXTURE_SIZE
): RenderImage {
  const canvas = createSolidColorCanvas(size, size, fillStyle)
  const image = new RenderImage()
  render.initializeCanvasTexture(image, canvas, true, false)
  return image
}

/**
 * 指定プリセットに応じたシームレスな Nib / Surface 用キャンバスペアを生成する
 */
export function createProceduralTextureCanvases(options: {
  preset: StrokeTexturePreset
  size?: number
  seed?: number
  nibColor?: string
  surfaceColor?: string
}): { nibCanvas: HTMLCanvasElement; surfaceCanvas: HTMLCanvasElement } {
  const preset = options.preset
  if (preset === 'solid') {
    const solidSize = options.size ?? DEFAULT_SOLID_TEXTURE_SIZE
    return {
      nibCanvas: createSolidColorCanvas(
        solidSize,
        solidSize,
        options.nibColor ?? DEFAULT_NIB_SOLID_COLOR
      ),
      surfaceCanvas: createSolidColorCanvas(
        solidSize,
        solidSize,
        options.surfaceColor ?? DEFAULT_SURFACE_SOLID_COLOR
      ),
    }
  }

  const size = options.size ?? DEFAULT_PROCEDURAL_TEXTURE_SIZE
  const seed = options.seed ?? DEFAULT_PROCEDURAL_TEXTURE_SEED
  const surfaceSeed = seed + SURFACE_SEED_OFFSET

  if (preset === 'charcoal') {
    const nibCanvas = writeGrayscaleFieldToCanvas(
      size,
      (x, y, u, v) => {
        const fbm = samplePeriodicFbm(
          u,
          v,
          CHARCOAL_NIB_CONFIG.basePeriod,
          CHARCOAL_NIB_CONFIG.basePeriod,
          CHARCOAL_NIB_CONFIG.octaves,
          CHARCOAL_NIB_CONFIG.persistence,
          seed
        )
        const grain = hash2DPeriodic(x, y, size, size, seed + GRAIN_HASH_SEED_OFFSET)
        const combined = lerp(fbm, grain, CHARCOAL_NIB_CONFIG.grainWeight)
        return applyCenterContrast(combined, CHARCOAL_NIB_CONFIG.contrastGain)
      },
      TARGET_NIB_MEAN_LUMINANCE
    )

    const surfaceCanvas = writeGrayscaleFieldToCanvas(size, (_x, _y, u, v) => {
      const fbm = samplePeriodicFbm(
        u,
        v,
        CHARCOAL_SURFACE_CONFIG.fbmPeriod,
        CHARCOAL_SURFACE_CONFIG.fbmPeriod,
        CHARCOAL_SURFACE_CONFIG.fbmOctaves,
        CHARCOAL_SURFACE_CONFIG.fbmPersistence,
        surfaceSeed
      )
      const worley = samplePeriodicWorley(
        u,
        v,
        CHARCOAL_SURFACE_CONFIG.worleyCells,
        CHARCOAL_SURFACE_CONFIG.worleyCells,
        surfaceSeed + 101
      )
      const tooth = lerp(fbm, worley, CHARCOAL_SURFACE_CONFIG.worleyWeight)
      return (
        Math.pow(clamp01(tooth), CHARCOAL_SURFACE_CONFIG.valleyPower) *
        CHARCOAL_SURFACE_CONFIG.maxStrength
      )
    })

    return { nibCanvas, surfaceCanvas }
  }

  if (preset === 'pencil') {
    const nibCanvas = writeGrayscaleFieldToCanvas(
      size,
      (x, y, u, v) => {
        const fbm = samplePeriodicFbm(
          u,
          v,
          PENCIL_NIB_CONFIG.fbmPeriod,
          PENCIL_NIB_CONFIG.fbmPeriod,
          PENCIL_NIB_CONFIG.fbmOctaves,
          PENCIL_NIB_CONFIG.fbmPersistence,
          seed
        )
        const worley =
          1.0 -
          samplePeriodicWorley(
            u,
            v,
            PENCIL_NIB_CONFIG.worleyCells,
            PENCIL_NIB_CONFIG.worleyCells,
            seed + 211
          )
        const grain = hash2DPeriodic(x, y, size, size, seed + GRAIN_HASH_SEED_OFFSET)
        const structure = lerp(fbm, worley, PENCIL_NIB_CONFIG.worleyWeight)
        const combined = lerp(structure, grain, PENCIL_NIB_CONFIG.grainWeight)
        return applyCenterContrast(combined, PENCIL_NIB_CONFIG.contrastGain)
      },
      TARGET_NIB_MEAN_LUMINANCE
    )

    const surfaceCanvas = writeGrayscaleFieldToCanvas(size, (_x, _y, u, v) => {
      const fbm = samplePeriodicFbm(
        u,
        v,
        PENCIL_SURFACE_CONFIG.fbmPeriod,
        PENCIL_SURFACE_CONFIG.fbmPeriod,
        PENCIL_SURFACE_CONFIG.fbmOctaves,
        PENCIL_SURFACE_CONFIG.fbmPersistence,
        surfaceSeed
      )
      const worley = samplePeriodicWorley(
        u,
        v,
        PENCIL_SURFACE_CONFIG.worleyCells,
        PENCIL_SURFACE_CONFIG.worleyCells,
        surfaceSeed + 307
      )
      const tooth = lerp(fbm, worley, PENCIL_SURFACE_CONFIG.worleyWeight)
      return (
        Math.pow(clamp01(tooth), PENCIL_SURFACE_CONFIG.valleyPower) *
        PENCIL_SURFACE_CONFIG.maxStrength
      )
    })

    return { nibCanvas, surfaceCanvas }
  }

  // 'felt-brush': 異方性 fBm ＋ 3×3 ラップ描画による繊維質感
  const nibCanvas = writeGrayscaleFieldToCanvas(size, (x, y, u, v) => {
    const fbm = samplePeriodicFbm(
      u,
      v,
      FELT_NIB_CONFIG.basePeriodX,
      FELT_NIB_CONFIG.basePeriodY,
      FELT_NIB_CONFIG.octaves,
      FELT_NIB_CONFIG.persistence,
      seed
    )
    const grain = hash2DPeriodic(x, y, size, size, seed + GRAIN_HASH_SEED_OFFSET)
    return applyCenterContrast(
      lerp(fbm, grain, FELT_NIB_CONFIG.grainWeight),
      FELT_NIB_CONFIG.contrastGain
    )
  })

  drawWrappedFiberLayer(nibCanvas, {
    fiberCount: FELT_NIB_CONFIG.fiberCount,
    minLength: FELT_NIB_CONFIG.fiberMinLength,
    maxLength: FELT_NIB_CONFIG.fiberMaxLength,
    minWidth: FELT_NIB_CONFIG.fiberMinWidth,
    maxWidth: FELT_NIB_CONFIG.fiberMaxWidth,
    baseAngleRad: FELT_NIB_CONFIG.fiberBaseAngleRad,
    angleSpreadRad: FELT_NIB_CONFIG.fiberAngleSpreadRad,
    minAlpha: FELT_NIB_CONFIG.fiberMinAlpha,
    maxAlpha: FELT_NIB_CONFIG.fiberMaxAlpha,
    seed: seed + FIBER_SEED_OFFSET,
    bidirectionalTone: true,
  })
  calibrateCanvasMeanLuminance(nibCanvas, TARGET_NIB_MEAN_LUMINANCE)

  const surfaceCanvas = writeGrayscaleFieldToCanvas(size, (_x, _y, u, v) => {
    const fbm = samplePeriodicFbm(
      u,
      v,
      FELT_SURFACE_CONFIG.basePeriodX,
      FELT_SURFACE_CONFIG.basePeriodY,
      FELT_SURFACE_CONFIG.octaves,
      FELT_SURFACE_CONFIG.persistence,
      surfaceSeed
    )
    return fbm * FELT_SURFACE_CONFIG.maxBaseStrength
  })

  drawWrappedFiberLayer(surfaceCanvas, {
    fiberCount: FELT_SURFACE_CONFIG.fiberCount,
    minLength: FELT_SURFACE_CONFIG.fiberMinLength,
    maxLength: FELT_SURFACE_CONFIG.fiberMaxLength,
    minWidth: FELT_SURFACE_CONFIG.fiberMinWidth,
    maxWidth: FELT_SURFACE_CONFIG.fiberMaxWidth,
    baseAngleRad: FELT_SURFACE_CONFIG.fiberBaseAngleRad,
    angleSpreadRad: FELT_SURFACE_CONFIG.fiberAngleSpreadRad,
    minAlpha: FELT_SURFACE_CONFIG.fiberMinAlpha,
    maxAlpha: FELT_SURFACE_CONFIG.fiberMaxAlpha,
    seed: surfaceSeed + FIBER_SEED_OFFSET,
    bidirectionalTone: false,
  })

  return { nibCanvas, surfaceCanvas }
}

/**
 * 指定プリセットに応じたシームレステクスチャペアを生成し、WebGL テクスチャとして転送して返す
 */
export function createProceduralTextures(
  render: WebGLRender,
  options: {
    preset: StrokeTexturePreset
    size?: number
    seed?: number
    nibColor?: string
    surfaceColor?: string
  }
): StrokeTexturePair {
  const { nibCanvas, surfaceCanvas } = createProceduralTextureCanvases(options)
  const nibTexture = new RenderImage()
  const surfaceTexture = new RenderImage()
  render.initializeCanvasTexture(nibTexture, nibCanvas, true, false)
  render.initializeCanvasTexture(surfaceTexture, surfaceCanvas, true, false)

  return {
    nibTexture,
    surfaceTexture,
    dispose: () => {
      render.releaseImageTexture(nibTexture)
      render.releaseImageTexture(surfaceTexture)
    },
  }
}

/**
 * ストローク描画に必要なデフォルトの単色テクスチャペア（ペン先：50%グレー、紙質：黒）を生成する。
 * General2025シェーダーはペン先テクスチャの輝度 0.5 を基準（nib_textureBaseStrength = 0.5）としているため、
 * 単色時は rgb(128, 128, 128) をデフォルトとする。
 */
export function createDefaultSolidTextures(
  render: WebGLRender,
  options?: {
    nibColor?: string
    surfaceColor?: string
    size?: number
  }
): StrokeSolidTexturePair {
  return createProceduralTextures(render, {
    preset: 'solid',
    size: options?.size,
    nibColor: options?.nibColor,
    surfaceColor: options?.surfaceColor,
  })
}
