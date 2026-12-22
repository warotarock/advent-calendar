import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath, pathToFileURL } from 'node:url'

const BATCH_POINT_COUNTS = [300, 600, 1200]
const BATCH_TRIALS = 5
const WARMUP_POINT_COUNT = 80

const LONG_STROKE_POINT_COUNT = 2400
const BUCKET_RANGES = [
  [100, 200],
  [550, 650],
  [1100, 1200],
  [2300, 2400],
]

const POINT_SPACING_X = 3.0
const WAVE_FREQUENCY = 0.08
const WAVE_AMPLITUDE = 40.0
const DEFAULT_PRESSURE = 0.5
const PRESSURE_VARIATION = 0.3
const PRESSURE_FREQUENCY = 0.03
const BASE_TIMESTAMP_MS = 1000
const SAMPLE_INTERVAL_MS = 16

const BASE_RDP_EPSILON = 1.5
const FIXED_STEP_LENGTH = 8.0
const FIXED_MAX_ANGLE_PER_STEP_DEG = 30.0
const WIDTH_ADAPTIVE_STEP_RATIO = 0.25
const WIDTH_ADAPTIVE_MIN_STEP_LENGTH = 2.0
const WIDTH_ADAPTIVE_BASE_LINE_WIDTH = 20.0
const SG_WINDOW_RADIUS = 24.0
const SG_POLY_ORDER = 3
const SG_ITERATIONS = 1

const scriptDir = dirname(fileURLToPath(import.meta.url))
const distEntryPath = resolve(scriptDir, '..', 'dist', 'index.js')

if (!existsSync(distEntryPath)) {
  console.error(
    `Build output not found: ${distEntryPath}\nRun "npm run build -w flex-stroke-input" first.`
  )
  process.exit(1)
}

const {
  createStrokePipelineState,
  finishStrokePipeline,
  pushStrokePipeline,
  runStrokePipeline,
} = await import(pathToFileURL(distEntryPath).href)

function createWavePoints(count) {
  const points = new Array(count)
  for (let i = 0; i < count; i++) {
    points[i] = {
      x: i * POINT_SPACING_X,
      y: Math.sin(i * WAVE_FREQUENCY) * WAVE_AMPLITUDE,
      pressure: DEFAULT_PRESSURE + PRESSURE_VARIATION * Math.sin(i * PRESSURE_FREQUENCY),
      timestamp: BASE_TIMESTAMP_MS + i * SAMPLE_INTERVAL_MS,
      pointerType: 'pen',
    }
  }
  return points
}

function buildFixedOptions(sgEnabled) {
  return {
    smoothing: { enabled: true },
    rdp: { enabled: true, epsilon: BASE_RDP_EPSILON },
    interpolate: {
      enabled: true,
      spacingMode: 'fixed',
      stepLength: FIXED_STEP_LENGTH,
      maxAnglePerStepDeg: FIXED_MAX_ANGLE_PER_STEP_DEG,
      savitzkyGolay: {
        enabled: sgEnabled,
        windowRadius: SG_WINDOW_RADIUS,
        polyOrder: SG_POLY_ORDER,
        iterations: SG_ITERATIONS,
      },
    },
  }
}

function buildWidthAdaptiveOptions(sgEnabled) {
  return {
    smoothing: { enabled: true },
    rdp: { enabled: true, epsilon: BASE_RDP_EPSILON },
    interpolate: {
      enabled: true,
      spacingMode: 'width-adaptive',
      widthStepRatio: WIDTH_ADAPTIVE_STEP_RATIO,
      minStepLength: WIDTH_ADAPTIVE_MIN_STEP_LENGTH,
      savitzkyGolay: {
        enabled: sgEnabled,
        windowRadius: SG_WINDOW_RADIUS,
        polyOrder: SG_POLY_ORDER,
        iterations: SG_ITERATIONS,
      },
    },
    width: {
      enabled: true,
      baseLineWidth: WIDTH_ADAPTIVE_BASE_LINE_WIDTH,
      useProfileFactor: false,
    },
  }
}

function computeStats(samples) {
  const sorted = [...samples].sort((a, b) => a - b)
  const sum = sorted.reduce((acc, v) => acc + v, 0)
  const mid = Math.floor(sorted.length / 2)
  const median =
    sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
  const p95Index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))
  return {
    avg: sum / sorted.length,
    median,
    p95: sorted[p95Index],
    max: sorted[sorted.length - 1],
  }
}

function formatMs(value, digits = 3) {
  return `${value.toFixed(digits)} ms`
}

function measureRunStrokePipeline(points, options) {
  const samples = []
  for (let t = 0; t < BATCH_TRIALS; t++) {
    const start = performance.now()
    runStrokePipeline(points, options)
    samples.push(performance.now() - start)
  }
  return computeStats(samples)
}

function measureStreamingBuckets(points, options) {
  const state = createStrokePipelineState()
  const buckets = BUCKET_RANGES.map(() => [])

  for (let i = 0; i < points.length; i++) {
    const start = performance.now()
    pushStrokePipeline(state, [points[i]], options)
    const elapsed = performance.now() - start

    for (let b = 0; b < BUCKET_RANGES.length; b++) {
      const [lo, hi] = BUCKET_RANGES[b]
      if (i >= lo && i < hi) {
        buckets[b].push(elapsed)
      }
    }
  }

  const finishStart = performance.now()
  finishStrokePipeline(state, options)
  const finishMs = performance.now() - finishStart

  return {
    bucketStats: buckets.map((bucket) => computeStats(bucket)),
    finishMs,
  }
}

// JIT ウォームアップ
const warmupPoints = createWavePoints(WARMUP_POINT_COUNT)
const warmupConfigs = [
  buildFixedOptions(false),
  buildFixedOptions(true),
  buildWidthAdaptiveOptions(true),
]
for (const cfg of warmupConfigs) {
  runStrokePipeline(warmupPoints, { ...cfg, simulateIncremental: false })
  runStrokePipeline(warmupPoints, { ...cfg, simulateIncremental: true })
  const st = createStrokePipelineState()
  for (let i = 0; i < warmupPoints.length; i++) {
    pushStrokePipeline(st, [warmupPoints[i]], cfg)
  }
  finishStrokePipeline(st, cfg)
}

console.log(`=== flex-stroke-input Pipeline Benchmark Report ===`)
console.log(`Node: ${process.version}`)
console.log(`Target: ${distEntryPath}`)
console.log(`Batch trials per case: ${BATCH_TRIALS}\n`)

console.log(`--- 1. runStrokePipeline (median / avg) ---`)
const runCases = [
  { label: 'fixed (SG OFF)', opts: buildFixedOptions(false) },
  { label: 'fixed (SG ON)', opts: buildFixedOptions(true) },
  { label: 'width-adaptive (SG ON)', opts: buildWidthAdaptiveOptions(true) },
]

for (const { label, opts } of runCases) {
  console.log(`\n[${label}]`)
  const rows = BATCH_POINT_COUNTS.map((count) => {
    const pts = createWavePoints(count)
    const batch = measureRunStrokePipeline(pts, { ...opts, simulateIncremental: false })
    const inc = measureRunStrokePipeline(pts, { ...opts, simulateIncremental: true })
    return {
      n: count,
      'batch (med)': formatMs(batch.median, 2),
      'batch (avg)': formatMs(batch.avg, 2),
      'simulateIncremental (med)': formatMs(inc.median, 2),
      'simulateIncremental (avg)': formatMs(inc.avg, 2),
    }
  })
  console.table(rows)
}

console.log(`\n--- 2. pushStrokePipeline scaling by stroke index (n=${LONG_STROKE_POINT_COUNT}) ---`)
const longPoints = createWavePoints(LONG_STROKE_POINT_COUNT)
for (const { label, opts } of runCases) {
  const { bucketStats, finishMs } = measureStreamingBuckets(longPoints, opts)
  console.log(`\n[${label}]`)
  const rows = BUCKET_RANGES.map(([lo, hi], idx) => ({
    range: `[${lo}..${hi})`,
    avg: formatMs(bucketStats[idx].avg, 3),
    p95: formatMs(bucketStats[idx].p95, 3),
    max: formatMs(bucketStats[idx].max, 3),
  }))
  console.table(rows)
  console.log(`finishStrokePipeline: ${formatMs(finishMs, 3)}`)
}
