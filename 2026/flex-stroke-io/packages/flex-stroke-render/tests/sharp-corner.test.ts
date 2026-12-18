import { describe, expect, it } from 'vitest'
import {
  General2025StrokeShader,
  GPULineStrokeLogic,
  GPULineStrokeVertexBuffer,
  StrokeGroupInput,
  WebGLRender,
} from '../src'

function buildStrokeBuffer(
  group: StrokeGroupInput,
  enableSharpCornerMitigation = true,
  sharpCornerSplitAngleDeg = 120.0,
  endpointCollapseMaxDistance?: number
): GPULineStrokeVertexBuffer {
  const render = new WebGLRender()
  const shader = new General2025StrokeShader()
  const buffer = new GPULineStrokeVertexBuffer()

  GPULineStrokeLogic.collectGroupPointDataToBuffer(buffer, group, {
    enableSharpCornerMitigation,
    sharpCornerSplitAngleDeg,
    endpointCollapseMaxDistance,
  })

  const vertexCount = shader.getVertexCount(buffer.pointCount, buffer.strokes.length)
  if (vertexCount > 0) {
    buffer.allocateBuffer(vertexCount, shader.getVertexUnitSize(), vertexCount, render)
    shader.calculateBufferData(buffer, false)
  }

  return buffer
}

function countNonDegenerateTriangles(buffer: GPULineStrokeVertexBuffer): number {
  const ibo = buffer.indexBufferHolder.uintArray
  const totalIndices = buffer.indexBufferHolder.currentOffet
  let validTriangles = 0

  for (let i = 0; i <= totalIndices - 3; i += 3) {
    const i0 = ibo[i]
    const i1 = ibo[i + 1]
    const i2 = ibo[i + 2]
    if (i0 !== i1 && i1 !== i2 && i2 !== i0) {
      validTriangles++
    }
  }
  return validTriangles
}

describe('Sharp corner mitigation in GPULineStrokeLogic', () => {
  it('collapses inner auxiliary vertices via duplicate indices on moderate bends', () => {
    // 90度折れ曲がる3頂点ストローク（折れ曲がり角90度が分割閾値120度未満なので分割されない）
    const group: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points: [
            { location: [0, 0, 0], lineWidth: 40, smudgeRadius: 20, alpha: 1.0 },
            { location: [100, 0, 0], lineWidth: 40, smudgeRadius: 20, alpha: 1.0 },
            { location: [100, 100, 0], lineWidth: 40, smudgeRadius: 20, alpha: 1.0 },
          ],
        },
      ],
    }

    const bufferWithMitigation = buildStrokeBuffer(group, true, 120.0)
    const bufferWithoutMitigation = buildStrokeBuffer(group, false, 120.0)

    expect(bufferWithMitigation.strokes.length).toBe(1)
    const middlePoint = bufferWithMitigation.strokes[0].points[1]
    expect(middlePoint.isLeftInnerPivot || middlePoint.isRightInnerPivot).toBe(true)

    // 内側ピボットが縮退したことで、有効（非縮退）三角形数が前後セグメントで1個ずつ（計2個）減少する
    const trisWith = countNonDegenerateTriangles(bufferWithMitigation)
    const trisWithout = countNonDegenerateTriangles(bufferWithoutMitigation)
    expect(trisWithout - trisWith).toBe(2)
  })

  it('splits the stroke and adds round caps when turn angle exceeds threshold', () => {
    // 150度の鋭角折り返し（閾値120度以上）
    const group: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points: [
            { location: [0, 0, 0], lineWidth: 30, smudgeRadius: 15, alpha: 1.0 },
            { location: [100, 0, 0], lineWidth: 30, smudgeRadius: 15, alpha: 1.0 },
            { location: [13.4, 50, 0], lineWidth: 30, smudgeRadius: 15, alpha: 1.0 },
          ],
        },
      ],
    }

    const buffer = buildStrokeBuffer(group, true, 120.0)
    expect(buffer.strokes.length).toBe(2)
    expect(buffer.strokes[0].points.length).toBe(2)
    expect(buffer.strokes[1].points.length).toBe(2)
    // 分割された頂点の累計長 (totalLength) が維持されていること
    expect(buffer.strokes[1].points[0].totalLength).toBeCloseTo(buffer.strokes[0].points[1].totalLength, 4)
  })

  it('always collapses inner auxiliary vertices on any bend without splitting below angle threshold', () => {
    // 非常に浅い折れ曲がり（約5.7度）でも内側の補助頂点が常に縮退し、かつ短いセグメントでも閾値(120度)未満なら分割されないことを確認
    const group: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points: [
            { location: [0, 0, 0], lineWidth: 60, smudgeRadius: 30, alpha: 1.0 },
            { location: [100, 0, 0], lineWidth: 60, smudgeRadius: 30, alpha: 1.0 },
            { location: [200, 10, 0], lineWidth: 60, smudgeRadius: 30, alpha: 1.0 },
          ],
        },
      ],
    }

    const bufferWithMitigation = buildStrokeBuffer(group, true, 120.0)
    const bufferWithoutMitigation = buildStrokeBuffer(group, false, 120.0)

    expect(bufferWithMitigation.strokes.length).toBe(1)
    const middlePoint = bufferWithMitigation.strokes[0].points[1]
    expect(middlePoint.isLeftInnerPivot || middlePoint.isRightInnerPivot).toBe(true)

    const trisWith = countNonDegenerateTriangles(bufferWithMitigation)
    const trisWithout = countNonDegenerateTriangles(bufferWithoutMitigation)
    expect(trisWithout - trisWith).toBe(2)
  })

  it('merges overlapping dense curve points while preserving stroke start and end points', () => {
    // 半径(60px, lineWidth=120)に対して複数の頂点(P1, P2, P3, P4)が短い距離でアーチ状に並び、
    // P2-P3 や隣接セグメントで法線線分が交差して内側エッジが逆転する6頂点ストローク
    const group: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points: [
            { location: [150, 360, 0], lineWidth: 100, smudgeRadius: 50, alpha: 1.0 },
            { location: [220, 300, 0], lineWidth: 110, smudgeRadius: 55, alpha: 1.0 },
            { location: [280, 260, 0], lineWidth: 120, smudgeRadius: 60, alpha: 1.0 },
            { location: [305, 255, 0], lineWidth: 120, smudgeRadius: 60, alpha: 1.0 },
            { location: [355, 270, 0], lineWidth: 120, smudgeRadius: 60, alpha: 1.0 },
            { location: [430, 320, 0], lineWidth: 130, smudgeRadius: 65, alpha: 1.0 },
          ],
        },
      ],
    }

    const bufferWithoutMitigation = buildStrokeBuffer(group, false, 120.0)
    const bufferWithMitigation = buildStrokeBuffer(group, true, 120.0)

    expect(bufferWithoutMitigation.strokes[0].points.length).toBe(6)
    const mergedPoints = bufferWithMitigation.strokes[0].points
    expect(mergedPoints.length).toBeLessThan(6)
    expect(mergedPoints.length).toBeGreaterThanOrEqual(3)

    // 始点 P0 と終点 P5 の座標・半径が完全に維持されていること
    const firstPt = mergedPoints[0]
    const lastPt = mergedPoints[mergedPoints.length - 1]
    expect(firstPt.location[0]).toBeCloseTo(150, 5)
    expect(firstPt.location[1]).toBeCloseTo(360, 5)
    expect(firstPt.radius).toBeCloseTo(50, 5)

    expect(lastPt.location[0]).toBeCloseTo(430, 5)
    expect(lastPt.location[1]).toBeCloseTo(320, 5)
    expect(lastPt.radius).toBeCloseTo(65, 5)

    // 統合後のすべてのセグメントで重なり深刻度および三角形の回転方向反転比率が 0 に解消されていること
    for (let k = 0; k < mergedPoints.length - 1; k++) {
      const severity = GPULineStrokeLogic.evaluateSegmentOverlapSeverity(mergedPoints[k], mergedPoints[k + 1])
      const windingInversion = GPULineStrokeLogic.evaluateSegmentTriangleWindingInversionRatio(
        mergedPoints[k],
        mergedPoints[k + 1]
      )
      expect(severity).toBe(0)
      expect(windingInversion).toBe(0)
    }

    // 緩和処理なし（未統合）のストロークでは、実際に反転した三角形が存在し evaluateSegmentTriangleWindingInversionRatio > 0 で検出されること
    const unmergedPoints = bufferWithoutMitigation.strokes[0].points
    let maxUnmergedWindingInversion = 0
    for (let k = 0; k < unmergedPoints.length - 1; k++) {
      const windingInversion = GPULineStrokeLogic.evaluateSegmentTriangleWindingInversionRatio(
        unmergedPoints[k],
        unmergedPoints[k + 1]
      )
      if (windingInversion > maxUnmergedWindingInversion) {
        maxUnmergedWindingInversion = windingInversion
      }
    }
    expect(maxUnmergedWindingInversion).toBeGreaterThan(0)
  })

  it('splits remaining overlapping segments into 2-point strokes while protecting start/end points on short thick arches', () => {
    // ストローク全長に対して半径が非常に大きく、1回限定の統合では重なりが残存するケースで、
    // 過剰統合を防ぎつつ残留重なり区間を2頂点ストロークへ分割してポリゴン破綻を解消することを確認
    const group: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points: [
            { location: [100, 200, 0], lineWidth: 160, smudgeRadius: 80, alpha: 1.0 },
            { location: [120, 188, 0], lineWidth: 160, smudgeRadius: 80, alpha: 1.0 },
            { location: [140, 182, 0], lineWidth: 160, smudgeRadius: 80, alpha: 1.0 },
            { location: [160, 188, 0], lineWidth: 150, smudgeRadius: 75, alpha: 1.0 },
            { location: [180, 205, 0], lineWidth: 140, smudgeRadius: 70, alpha: 1.0 },
          ],
        },
      ],
    }

    const buffer = buildStrokeBuffer(group, true, 120.0)
    expect(buffer.strokes.length).toBeGreaterThan(1)

    // 始点 P0 と終点 P4 の座標・半径が維持されていること
    const firstStrokePts = buffer.strokes[0].points
    const lastStrokePts = buffer.strokes[buffer.strokes.length - 1].points
    expect(firstStrokePts[0].location[0]).toBeCloseTo(100, 5)
    expect(firstStrokePts[0].location[1]).toBeCloseTo(200, 5)
    expect(firstStrokePts[0].radius).toBeCloseTo(80, 5)
    expect(lastStrokePts[lastStrokePts.length - 1].location[0]).toBeCloseTo(180, 5)
    expect(lastStrokePts[lastStrokePts.length - 1].location[1]).toBeCloseTo(205, 5)
    expect(lastStrokePts[lastStrokePts.length - 1].radius).toBeCloseTo(70, 5)

    // すべての分割ストロークでポリゴン重なりおよび三角形反転が 0 であること
    for (const stroke of buffer.strokes) {
      for (let k = 0; k < stroke.points.length - 1; k++) {
        expect(GPULineStrokeLogic.evaluateSegmentOverlapSeverity(stroke.points[k], stroke.points[k + 1])).toBe(0)
        expect(
          GPULineStrokeLogic.evaluateSegmentTriangleWindingInversionRatio(stroke.points[k], stroke.points[k + 1])
        ).toBe(0)
      }
    }
  })

  it('preserves outer trajectory vertices on spirals starting inside stroke radius', () => {
    // 渦巻き中心（半径30pxより狭い範囲）から開始し、徐々に大きく外周へ抜ける18頂点のストローク
    const points = []
    const totalPoints = 18
    for (let i = 0; i < totalPoints; i++) {
      const t = i / (totalPoints - 1)
      const angle = t * Math.PI * 2.2
      const spiralRadius = 8 + t * t * 180
      points.push({
        location: [300 + Math.cos(angle) * spiralRadius, 300 + Math.sin(angle) * spiralRadius, 0],
        lineWidth: 60,
        smudgeRadius: 30,
        alpha: 1.0,
      })
    }

    const group: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points,
        },
      ],
    }

    const buffer = buildStrokeBuffer(group, true, 120.0)

    // 外周の大きな軌道頂点が連鎖的に省略されず、十分な頂点数が保持されていること
    const totalRemainingPoints = buffer.strokes.reduce((sum, s) => sum + s.points.length, 0)
    expect(totalRemainingPoints).toBeGreaterThanOrEqual(10)

    // 終点付近の外周軌道が維持されていること
    const lastStroke = buffer.strokes[buffer.strokes.length - 1]
    const lastPt = lastStroke.points[lastStroke.points.length - 1]
    const expectedEnd = points[points.length - 1].location
    expect(lastPt.location[0]).toBeCloseTo(expectedEnd[0], 4)
    expect(lastPt.location[1]).toBeCloseTo(expectedEnd[1], 4)

    // すべての出力セグメントでポリゴン破綻（重なり・三角形反転）が 0 であること
    for (const stroke of buffer.strokes) {
      for (let k = 0; k < stroke.points.length - 1; k++) {
        expect(GPULineStrokeLogic.evaluateSegmentOverlapSeverity(stroke.points[k], stroke.points[k + 1])).toBe(0)
        expect(
          GPULineStrokeLogic.evaluateSegmentTriangleWindingInversionRatio(stroke.points[k], stroke.points[k + 1])
        ).toBe(0)
      }
    }
  })

  it('produces no NaN values in VBO even on a 180-degree complete foldback', () => {
    const group: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points: [
            { location: [50, 50, 0], lineWidth: 40, smudgeRadius: 20, alpha: 1.0 },
            { location: [150, 50, 0], lineWidth: 40, smudgeRadius: 20, alpha: 1.0 },
            { location: [50, 50, 0], lineWidth: 40, smudgeRadius: 20, alpha: 1.0 },
          ],
        },
      ],
    }

    const buffer = buildStrokeBuffer(group, true, 120.0)
    expect(buffer.strokes.length).toBe(2)

    const vbo = buffer.vertexBufferHolder.floatArray
    for (let i = 0; i < buffer.usedDataArraySize; i++) {
      expect(Number.isNaN(vbo[i])).toBe(false)
      expect(Number.isFinite(vbo[i])).toBe(true)
    }
  })

  it('detects overlap caused by vertex shader polygon expansion on borderline segments', () => {
    // 膨張なし(radius=30)では内側法線交点(距離約31.5)に届かず重ならないが、
    // シェーダ膨張(fattenScale=3.0 → 実効半径33.0)を適用すると交差して重なる境界付近の4頂点ストローク
    const R = 31.5
    const group: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points: [
            { location: [100 - R, 200, 0], lineWidth: 60, smudgeRadius: 30, alpha: 1.0 },
            {
              location: [100 - R * Math.cos(Math.PI / 3), 200 - R * Math.sin(Math.PI / 3), 0],
              lineWidth: 60,
              smudgeRadius: 30,
              alpha: 1.0,
            },
            {
              location: [100 + R * Math.cos(Math.PI / 3), 200 - R * Math.sin(Math.PI / 3), 0],
              lineWidth: 60,
              smudgeRadius: 30,
              alpha: 1.0,
            },
            { location: [100 + R, 200, 0], lineWidth: 60, smudgeRadius: 30, alpha: 1.0 },
          ],
        },
      ],
    }

    const bufferWithoutMitigation = buildStrokeBuffer(group, false, 120.0)
    const ptsUnmerged = bufferWithoutMitigation.strokes[0].points

    // 中央セグメント(P1-P2)は膨張なし(fattenScale=0)では重なり深刻度 0 だが、膨張あり(fattenScale=3.0)では > 0 となる
    const severityUnexpanded = GPULineStrokeLogic.evaluateSegmentOverlapSeverity(ptsUnmerged[1], ptsUnmerged[2], 0.0)
    const severityExpanded = GPULineStrokeLogic.evaluateSegmentOverlapSeverity(
      ptsUnmerged[1],
      ptsUnmerged[2],
      GPULineStrokeLogic.POLYGON_FATTEN_SCALE
    )
    expect(severityUnexpanded).toBe(0)
    expect(severityExpanded).toBeGreaterThan(0)

    // 緩和処理有効時にはこの境界セグメントも統合されて重なりが解消される
    const bufferWithMitigation = buildStrokeBuffer(group, true, 120.0)
    expect(bufferWithMitigation.strokes[0].points.length).toBeLessThan(4)
  })

  it('collapses overlapping endpoint-adjacent vertices within endpointCollapseMaxDistance while keeping endpoints fixed', () => {
    const group: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points: [
            { location: [0, 3, 0], lineWidth: 80, smudgeRadius: 40, alpha: 0.9 },
            { location: [3, 0, 0], lineWidth: 80, smudgeRadius: 40, alpha: 0.9 },
            { location: [40, -15, 0], lineWidth: 80, smudgeRadius: 40, alpha: 0.9 },
            { location: [80, 0, 0], lineWidth: 80, smudgeRadius: 40, alpha: 0.9 },
            { location: [83, 3, 0], lineWidth: 80, smudgeRadius: 40, alpha: 0.9 },
          ],
        },
      ],
    }

    const bufferRaw = buildStrokeBuffer(group, false, 120.0)
    const rawPts = bufferRaw.strokes[0].points
    expect(GPULineStrokeLogic.evaluateSegmentOverlapSeverity(rawPts[0], rawPts[1])).toBeGreaterThan(0)
    expect(
      GPULineStrokeLogic.evaluateSegmentOverlapSeverity(rawPts[rawPts.length - 2], rawPts[rawPts.length - 1])
    ).toBeGreaterThan(0)

    const bufferMitigated = buildStrokeBuffer(group, true, 120.0, 6.0)
    expect(bufferMitigated.strokes.length).toBe(1)

    const pts = bufferMitigated.strokes[0].points
    expect(pts.length).toBe(3)
    expect(pts[0].location[0]).toBeCloseTo(0, 4)
    expect(pts[0].location[1]).toBeCloseTo(3, 4)
    expect(pts[0].radius).toBe(40)
    expect(pts[0].alpha).toBeCloseTo(0.9, 4)
    expect(pts[pts.length - 1].location[0]).toBeCloseTo(83, 4)
    expect(pts[pts.length - 1].location[1]).toBeCloseTo(3, 4)
    expect(pts[pts.length - 1].radius).toBe(40)
    expect(pts[pts.length - 1].alpha).toBeCloseTo(0.9, 4)
    for (let k = 0; k < pts.length - 1; k++) {
      expect(GPULineStrokeLogic.evaluateSegmentOverlapSeverity(pts[k], pts[k + 1])).toBe(0)
    }
  })

  it('absorbs overlapping adjacent vertex on 3-point strokes instead of splitting', () => {
    const group: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points: [
            { location: [0, 0, 0], lineWidth: 80, smudgeRadius: 40, alpha: 1.0 },
            { location: [20, 0, 0], lineWidth: 80, smudgeRadius: 40, alpha: 1.0 },
            { location: [23, 3, 0], lineWidth: 80, smudgeRadius: 40, alpha: 1.0 },
          ],
        },
      ],
    }

    const buffer = buildStrokeBuffer(group, true, 120.0, 6.0)
    expect(buffer.strokes.length).toBe(1)
    expect(buffer.strokes[0].points.length).toBe(2)
    expect(buffer.strokes[0].points[0].location[0]).toBeCloseTo(0, 4)
    expect(buffer.strokes[0].points[1].location[0]).toBeCloseTo(23, 4)
    expect(buffer.strokes[0].points[1].location[1]).toBeCloseTo(3, 4)
  })

  it('falls back to 2-point splitting when overlapping endpoint segment exceeds endpointCollapseMaxDistance', () => {
    // 終端セグメント (50,0)->(58,9) の長さは約 12.04px (> 6.0px) かつ重なりが発生するため削除せず 2 頂点分割する
    const group: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points: [
            { location: [0, 0, 0], lineWidth: 100, smudgeRadius: 50, alpha: 1.0 },
            { location: [50, 0, 0], lineWidth: 100, smudgeRadius: 50, alpha: 1.0 },
            { location: [58, 9, 0], lineWidth: 100, smudgeRadius: 50, alpha: 1.0 },
          ],
        },
      ],
    }

    const buffer = buildStrokeBuffer(group, true, 120.0, 6.0)
    expect(buffer.strokes.length).toBe(2)
    expect(buffer.strokes[1].points[0].location[0]).toBeCloseTo(50, 4)
    expect(buffer.strokes[1].points[1].location[0]).toBeCloseTo(58, 4)
    expect(buffer.strokes[1].points[1].location[1]).toBeCloseTo(9, 4)
  })

  it('limits endpoint collapse to once per endpoint and never collapses 2-point strokes', () => {
    // P3削除後も (P2, P4) の距離が 4.0px (<= 6.0px) かつ重なりが残る状態でも、終点側の吸収は 1 回で止まり連続崩壊しない
    const multiShortEnd: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points: [
            { location: [0, 0, 0], lineWidth: 80, smudgeRadius: 40, alpha: 1.0 },
            { location: [40, 0, 0], lineWidth: 80, smudgeRadius: 40, alpha: 1.0 },
            { location: [80, 0, 0], lineWidth: 80, smudgeRadius: 40, alpha: 1.0 },
            { location: [83, 2, 0], lineWidth: 80, smudgeRadius: 40, alpha: 1.0 },
            { location: [80, 4, 0], lineWidth: 80, smudgeRadius: 40, alpha: 1.0 },
          ],
        },
      ],
    }

    const rawBuffer = buildStrokeBuffer(multiShortEnd, false, 120.0)
    const targetStroke = rawBuffer.strokes[0]
    expect(targetStroke.points.length).toBe(5)

    GPULineStrokeLogic.collapseOverlappingEndpointAdjacentPoints(targetStroke, 6.0)
    expect(targetStroke.points.length).toBe(4)
    expect(targetStroke.points[2].location[0]).toBeCloseTo(80, 4)
    expect(targetStroke.points[2].location[1]).toBeCloseTo(0, 4)
    expect(targetStroke.points[3].location[0]).toBeCloseTo(80, 4)
    expect(targetStroke.points[3].location[1]).toBeCloseTo(4, 4)

    // 2頂点ストロークは吸収対象にならないこと
    const twoPointGroup: StrokeGroupInput = {
      lines: [
        {
          color: [0.1, 0.2, 0.3, 1.0],
          points: [
            { location: [10, 10, 0], lineWidth: 80, smudgeRadius: 40, alpha: 1.0 },
            { location: [12, 10, 0], lineWidth: 80, smudgeRadius: 40, alpha: 1.0 },
          ],
        },
      ],
    }
    const twoPointBuffer = buildStrokeBuffer(twoPointGroup, true, 120.0, 6.0)
    expect(twoPointBuffer.strokes.length).toBe(1)
    expect(twoPointBuffer.strokes[0].points.length).toBe(2)
  })
})
