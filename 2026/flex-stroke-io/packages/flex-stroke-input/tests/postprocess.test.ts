import { describe, expect, it } from 'vitest'
import {
  applyOpacityToStrokeGroup,
  applyWidthToStrokeGroup,
  computeStrokeGroupProfileFactors,
  normalizePressurePlateau,
  normalizeStrokeGroupPressurePlateau,
  PointerRawPoint,
} from '../src'

function createPoint(x: number, y: number, pressure = 0.5, idx = 0): PointerRawPoint {
  return {
    x,
    y,
    pressure,
    timestamp: 1000 + idx * 10,
    pointerType: 'pen',
  }
}

describe('normalizePressurePlateau', () => {
  it('applies smooth taper-in, stable mid plateau, and taper-out when enabled', () => {
    const stroke: PointerRawPoint[] = []
    for (let i = 0; i <= 20; i++) {
      const p = i === 10 ? 0.4 : 0.8
      stroke.push(createPoint(i * 10, 0, p, i))
    }

    const res = normalizePressurePlateau(stroke, {
      taperInLength: 40,
      taperOutLength: 40,
      minPressure: 0.05,
      plateauStrength: 0.9,
    })

    expect(res.applied).toBe(true)
    expect(res.points[0].pressure).toBeCloseTo(0.05, 2)
    expect(res.points[20].pressure).toBeCloseTo(0.05, 2)
    expect(res.points[10].pressure).toBeGreaterThan(0.7)
    expect(res.points[2].pressure).toBeGreaterThan(res.points[0].pressure)
    expect(res.points[2].pressure).toBeLessThan(res.points[10].pressure)
    expect(res.points[18].pressure).toBeGreaterThan(res.points[20].pressure)
    expect(res.points[18].pressure).toBeLessThan(res.points[10].pressure)
  })

  it('bypasses normalization when enabled is false', () => {
    const stroke: PointerRawPoint[] = [
      createPoint(0, 0, 0.5, 0),
      createPoint(50, 0, 0.5, 1),
      createPoint(100, 0, 0.5, 2),
    ]

    const skipped = normalizePressurePlateau(stroke, { enabled: false })
    expect(skipped.applied).toBe(false)
    expect(skipped.points[0].pressure).toBe(0.5)
  })

  it('uses custom plateauPercentile to determine target plateau pressure', () => {
    const stroke: PointerRawPoint[] = []
    for (let i = 0; i <= 20; i++) {
      const p = i >= 17 ? 0.9 : 0.4
      stroke.push(createPoint(i * 10, 0, p, i))
    }

    const lowPercentile = normalizePressurePlateau(stroke, {
      plateauStrength: 1.0,
      plateauPercentile: 0.5,
    })
    const highPercentile = normalizePressurePlateau(stroke, {
      plateauStrength: 1.0,
      plateauPercentile: 0.95,
    })

    expect(lowPercentile.points[10].pressure).toBeCloseTo(0.4, 2)
    expect(highPercentile.points[10].pressure).toBeCloseTo(0.9, 2)
  })

  it('supports independent taperInStartPressure and taperOutEndPressure', () => {
    const stroke: PointerRawPoint[] = []
    for (let i = 0; i <= 20; i++) {
      stroke.push(createPoint(i * 10, 0, 0.7, i))
    }

    const res = normalizePressurePlateau(stroke, {
      taperInLength: 40,
      taperOutLength: 40,
      taperInStartPressure: 0.35,
      taperOutEndPressure: 0.1,
      plateauStrength: 1.0,
    })

    expect(res.applied).toBe(true)
    // 始端は taperInStartPressure (0.35) になる
    expect(res.points[0].pressure).toBeCloseTo(0.35, 2)
    // 中盤は 0.7 になる
    expect(res.points[10].pressure).toBeCloseTo(0.7, 2)
    // 終端は taperOutEndPressure (0.1) になる
    expect(res.points[20].pressure).toBeCloseTo(0.1, 2)
  })

  it('supports ratio mode based on total stroke length', () => {
    // 全長 200px (0 ～ 200) のストローク
    const stroke: PointerRawPoint[] = []
    for (let i = 0; i <= 20; i++) {
      stroke.push(createPoint(i * 10, 0, 0.8, i))
    }

    // 入り 25% (50px), 抜き 25% (50px)
    const res = normalizePressurePlateau(stroke, {
      taperLengthUnit: 'ratio',
      taperInRatio: 0.25,
      taperOutRatio: 0.25,
      minPressure: 0.05,
      plateauStrength: 1.0,
    })

    expect(res.applied).toBe(true)
    expect(res.points[0].pressure).toBeCloseTo(0.05, 2)
    // 25px (i=2.5付近, i=2は20px) は入り区間途中なので中間値
    expect(res.points[2].pressure).toBeGreaterThan(0.05)
    expect(res.points[2].pressure).toBeLessThan(0.8)
    // 50px (i=5) 以降は中盤プラトー (0.8)
    expect(res.points[5].pressure).toBeCloseTo(0.8, 2)
    expect(res.points[10].pressure).toBeCloseTo(0.8, 2)
    expect(res.points[15].pressure).toBeCloseTo(0.8, 2)
    // 180px (i=18) は抜き区間途中
    expect(res.points[18].pressure).toBeGreaterThan(0.05)
    expect(res.points[18].pressure).toBeLessThan(0.8)
    expect(res.points[20].pressure).toBeCloseTo(0.05, 2)
  })
})

describe('normalizeStrokeGroupPressurePlateau', () => {
  it('applies taper only at group start and end, keeping corner junction full thickness', () => {
    // 角(100, 0)で分割された L字の2セグメント（各100px、合計200px）
    const seg1: PointerRawPoint[] = []
    for (let i = 0; i <= 10; i++) {
      seg1.push(createPoint(i * 10, 0, 0.8, i))
    }

    const seg2: PointerRawPoint[] = []
    for (let i = 0; i <= 10; i++) {
      seg2.push(createPoint(100, i * 10, 0.8, 11 + i))
    }

    const res = normalizeStrokeGroupPressurePlateau([seg1, seg2], {
      taperInLength: 40,
      taperOutLength: 40,
      minPressure: 0.05,
      plateauStrength: 1.0,
    })

    expect(res.applied).toBe(true)
    expect(res.strokes.length).toBe(2)

    const out1 = res.strokes[0]
    const out2 = res.strokes[1]

    // グループ先頭(seg1[0])は入りで細い
    expect(out1[0].pressure).toBeCloseTo(0.05, 2)
    // 角の接続点(seg1末尾およびseg2先頭)は中盤なのでくびれずに 0.8 を維持
    expect(out1[out1.length - 1].pressure).toBeCloseTo(0.8, 2)
    expect(out2[0].pressure).toBeCloseTo(0.8, 2)
    // グループ末尾(seg2末尾)は抜きで細い
    expect(out2[out2.length - 1].pressure).toBeCloseTo(0.05, 2)
  })
})

describe('computeStrokeGroupProfileFactors & applyWidthToStrokeGroup & applyOpacityToStrokeGroup', () => {
  it('computes bezier fatten_middle factors without mutating original pressure, then applies width and opacity independently', () => {
    const stroke: PointerRawPoint[] = []
    for (let i = 0; i <= 20; i++) {
      stroke.push(createPoint(i * 10, 0, 0.8, i)) // 全長 200px, pressure = 0.8
    }

    const factorRes = computeStrokeGroupProfileFactors([stroke], {
      profileMode: 'bezier',
      bezierPreset: 'fatten_middle',
      taperInStartPressure: 0.1,
      taperOutEndPressure: 0.05,
    })

    expect(factorRes.applied).toBe(true)
    const factored = factorRes.strokes[0]
    // 元の pressure は保持される
    expect(factored[0].pressure).toBe(0.8)
    expect(factored[10].pressure).toBe(0.8)
    // 係数は始端が 0.1, 中盤が 1.0 付近, 終端が 0.05
    expect(factored[0].widthFactor).toBeCloseTo(0.1, 2)
    expect(factored[10].widthFactor).toBeGreaterThan(0.95)
    expect(factored[20].widthFactor).toBeCloseTo(0.05, 2)

    // 太さ反映（ON）: baseLineWidth=20 * pressure=0.8 * factor
    const withWidth = applyWidthToStrokeGroup(factorRes.strokes, {
      enabled: true,
      baseLineWidth: 20,
    })
    expect(withWidth[0][0].lineWidth).toBeCloseTo(20 * 0.8 * 0.1, 1)
    expect(withWidth[0][10].lineWidth).toBeGreaterThan(15)

    // 不透明度反映（OFF）: baseOpacity=0.9 均一
    const withOpacityOff = applyOpacityToStrokeGroup(withWidth, {
      enabled: false,
      baseOpacity: 0.9,
    })
    expect(withOpacityOff[0][0].opacity).toBeCloseTo(0.9, 2)
    expect(withOpacityOff[0][10].opacity).toBeCloseTo(0.9, 2)

    // 不透明度反映（ON）: baseOpacity=1.0 * pressure=0.8 * opacityFactor
    const withOpacityOn = applyOpacityToStrokeGroup(withWidth, {
      enabled: true,
      baseOpacity: 1.0,
    })
    expect(withOpacityOn[0][0].opacity).toBeCloseTo(0.8 * 0.1, 2)
    expect(withOpacityOn[0][10].opacity).toBeGreaterThan(0.75)
  })

  it('scales down lineWidth proportionally for short strokes (< baseLineWidth * 3)', () => {
    // 全長 30px, baseLineWidth = 20px (しきい値 60px の半分 -> スケール 0.5)
    const shortStroke: PointerRawPoint[] = []
    for (let i = 0; i <= 10; i++) {
      shortStroke.push(createPoint(i * 3, 0, 1.0, i))
    }

    const factorRes = computeStrokeGroupProfileFactors([shortStroke], {
      profileMode: 'bezier',
      bezierPreset: 'flat',
    })
    const withWidth = applyWidthToStrokeGroup(factorRes.strokes, {
      enabled: true,
      baseLineWidth: 20,
      enableShortStrokeScaling: true,
      shortStrokeLengthWidthRatio: 3.0,
    })

    // 30 / 60 = 0.5 倍になるため 20 * 0.5 = 10px
    expect(withWidth[0][5].lineWidth).toBeCloseTo(10, 1)
  })
})
