import { describe, test } from 'vitest'
import type { PointerRawPoint, StrokePipelineOptions } from '../src'
import {
  createStrokePipelineState,
  finishStrokePipeline,
  pushStrokePipeline,
  runStrokePipeline,
} from '../dist/index.js'

const POINT_COUNTS = [300, 600, 1200] as const
const PUSH_THROUGHPUT_POINT_COUNT = 600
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

function createWavePoints(count: number): PointerRawPoint[] {
  const points: PointerRawPoint[] = new Array(count)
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

function buildFixedOptions(sgEnabled: boolean): StrokePipelineOptions {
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

function buildWidthAdaptiveOptions(sgEnabled: boolean): StrokePipelineOptions {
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

const FIXED_NO_SG = buildFixedOptions(false)
const FIXED_SG = buildFixedOptions(true)
const ADAPTIVE_SG = buildWidthAdaptiveOptions(true)

const BENCH_RUN_OPTIONS = { time: 250, warmupTime: 50, iterations: 5, warmupIterations: 1 } as const
const STREAMING_BENCH_OPTIONS = { time: 250, warmupTime: 50, iterations: 3, warmupIterations: 1 } as const

const datasets = new Map<number, PointerRawPoint[]>(
  POINT_COUNTS.map((n) => [n, createWavePoints(n)])
)
const pushDataset = createWavePoints(PUSH_THROUGHPUT_POINT_COUNT)

describe('stroke pipeline batch vs simulateIncremental (fixed spacing)', () => {
  for (const count of POINT_COUNTS) {
    const points = datasets.get(count)!

    test(`n=${count} fixed spacing`, async ({ bench }) => {
      await bench.compare(
        bench('batch (SG OFF)', () => {
          runStrokePipeline(points, { ...FIXED_NO_SG, simulateIncremental: false })
        }),
        bench('simulateIncremental (SG OFF)', () => {
          runStrokePipeline(points, { ...FIXED_NO_SG, simulateIncremental: true })
        }),
        bench('batch (SG ON)', () => {
          runStrokePipeline(points, { ...FIXED_SG, simulateIncremental: false })
        }),
        bench('simulateIncremental (SG ON)', () => {
          runStrokePipeline(points, { ...FIXED_SG, simulateIncremental: true })
        }),
        { name: `n=${count} fixed`, ...BENCH_RUN_OPTIONS }
      )
    })
  }
})

describe('stroke pipeline width-adaptive spacing (SG ON)', () => {
  for (const count of POINT_COUNTS) {
    const points = datasets.get(count)!

    test(`n=${count} width-adaptive`, async ({ bench }) => {
      await bench.compare(
        bench('batch (width-adaptive, SG ON)', () => {
          runStrokePipeline(points, { ...ADAPTIVE_SG, simulateIncremental: false })
        }),
        bench('simulateIncremental (width-adaptive, SG ON)', () => {
          runStrokePipeline(points, { ...ADAPTIVE_SG, simulateIncremental: true })
        }),
        { name: `n=${count} width-adaptive`, ...BENCH_RUN_OPTIONS }
      )
    })
  }
})

describe('pushStrokePipeline + finishStrokePipeline streaming (n=600)', () => {
  test('streaming throughput comparison', async ({ bench }) => {
    await bench.compare(
      bench('fixed (SG OFF)', () => {
        const state = createStrokePipelineState()
        for (let i = 0; i < pushDataset.length; i++) {
          pushStrokePipeline(state, [pushDataset[i]], FIXED_NO_SG)
        }
        finishStrokePipeline(state, FIXED_NO_SG)
      }),
      bench('fixed (SG ON)', () => {
        const state = createStrokePipelineState()
        for (let i = 0; i < pushDataset.length; i++) {
          pushStrokePipeline(state, [pushDataset[i]], FIXED_SG)
        }
        finishStrokePipeline(state, FIXED_SG)
      }),
      bench('width-adaptive (SG ON)', () => {
        const state = createStrokePipelineState()
        for (let i = 0; i < pushDataset.length; i++) {
          pushStrokePipeline(state, [pushDataset[i]], ADAPTIVE_SG)
        }
        finishStrokePipeline(state, ADAPTIVE_SG)
      }),
      { name: 'streaming n=600', ...STREAMING_BENCH_OPTIONS }
    )
  })
})
