import { PointerRawPoint } from '../types'
import { analyzeGeometricCorners } from './geometric-corner-detector'
import {
  angleDifferenceRad,
  computeLineIntersection,
  findIncomingLinearSegment,
  findOutgoingLinearSegment,
} from './linearity'
import {
  DEFAULT_CORNER_DETECTION_MODE,
  DEFAULT_MAX_CORNER_VERTEX_COUNT,
  DEFAULT_MAX_CORNER_WINDOW_SCALE,
  DEFAULT_MAX_INTERSECTION_OFFSET_SCALE,
  DEFAULT_MIN_CORNER_ANGLE_DEG,
  DEFAULT_MIN_TURN_ANGLE_FOR_ACCUMULATION_DEG,
  DetectedCorner,
  StrokeSplitOptions,
} from './types'

export { computeLineIntersection }

/**
 * adjacent-turn（隣接セグメント偏向角）方式により90度以上の角領域を検出する
 * - 単一頂点で閾値以上の角: 交点推定を行わず、実測頂点をそのまま採用
 * - 複数頂点による面取り角: 進入・脱出直線の幾何交点を推定して採用
 *
 * @param points 入力点列
 * @param baseScale 基準スケール（ピクセル）
 * @param options 分割オプション
 */
export function detectCornersAdjacentTurn(
  points: readonly PointerRawPoint[],
  baseScale: number,
  options?: StrokeSplitOptions
): DetectedCorner[] {
  const count = points.length
  if (count < 3) {
    return []
  }

  const minAngleDeg = options?.minCornerAngleDeg ?? DEFAULT_MIN_CORNER_ANGLE_DEG
  const minAngleRad = (minAngleDeg * Math.PI) / 180
  const maxCornerVertexCount =
    options?.maxCornerVertexCount ?? DEFAULT_MAX_CORNER_VERTEX_COUNT
  const minTurnAngleDeg =
    options?.minTurnAngleForAccumulationDeg ?? DEFAULT_MIN_TURN_ANGLE_FOR_ACCUMULATION_DEG
  const minTurnAngleRad = (minTurnAngleDeg * Math.PI) / 180
  const maxCornerWindow =
    (options?.maxCornerWindowScale ?? DEFAULT_MAX_CORNER_WINDOW_SCALE) * baseScale
  const maxOffsetDist =
    (options?.maxIntersectionOffsetScale ?? DEFAULT_MAX_INTERSECTION_OFFSET_SCALE) *
    baseScale

  // 各セグメントの方向角および長さを事前計算
  const segAngles: number[] = new Array(count - 1)
  const segLengths: number[] = new Array(count - 1)
  for (let i = 0; i < count - 1; i++) {
    const dx = points[i + 1].x - points[i].x
    const dy = points[i + 1].y - points[i].y
    segAngles[i] = Math.atan2(dy, dx)
    segLengths[i] = Math.hypot(dx, dy)
  }

  // 各頂点 k (1 <= k <= count - 2) における偏向角
  const vertexTurns: number[] = new Array(count)
  vertexTurns[0] = 0
  vertexTurns[count - 1] = 0
  for (let k = 1; k < count - 1; k++) {
    vertexTurns[k] = angleDifferenceRad(segAngles[k], segAngles[k - 1])
  }

  const corners: DetectedCorner[] = []
  let i = 1

  while (i < count - 1) {
    const turn = vertexTurns[i]

    // 1. 単一頂点で閾値以上の急角度（単一頂点角）
    if (Math.abs(turn) >= minAngleRad) {
      const incomingLine = findIncomingLinearSegment(points, i, baseScale, options)
      const outgoingLine = findOutgoingLinearSegment(points, i, baseScale, options)
      const turnAngleDeg = (turn * 180) / Math.PI

      corners.push({
        cornerType: 'single-vertex',
        startIndex: i,
        endIndex: i,
        incomingLine,
        outgoingLine,
        turnAngleDeg,
        isIntersectionFitted: false,
        cornerPoint: { ...points[i] },
      })

      i++
      continue
    }

    // 2. 複数頂点による面取り角の探索
    // 個々の頂点では閾値未満だが、有意な曲がりが始まっている場合（かつ最大頂点数が2以上）
    if (Math.abs(turn) >= minTurnAngleRad && maxCornerVertexCount >= 2) {
      const startIndex = i
      const dominantSign = Math.sign(turn)
      let accumulatedAngle = turn
      let accumulatedDist = 0
      let endIndex = i

      for (let j = i + 1; j < count - 1; j++) {
        // 累積頂点数が上限に達した場合はこれ以上探索を広げない
        const currentVertexCount = j - startIndex + 1
        if (currentVertexCount > maxCornerVertexCount) {
          break
        }

        const nextTurn = vertexTurns[j]

        // 単一頂点急角に遭遇した場合は複数頂点探索を打ち切る
        if (Math.abs(nextTurn) >= minAngleRad) {
          break
        }

        // 有意な逆回転が発生した場合は曲がり区間の終了とみなす
        if (Math.sign(nextTurn) !== dominantSign && Math.abs(nextTurn) >= minTurnAngleRad) {
          break
        }

        accumulatedDist += segLengths[j - 1]
        // 許容窓距離を超えた場合は大円弧とみなし中断
        if (accumulatedDist > maxCornerWindow) {
          break
        }

        // 同一方向の曲がりを累積
        if (Math.sign(nextTurn) === dominantSign) {
          accumulatedAngle += nextTurn
          endIndex = j
        } else if (Math.abs(nextTurn) < minTurnAngleRad) {
          // すでに閾値角に達していれば直進セグメントに入ったため曲がり完了
          if (Math.abs(accumulatedAngle) >= minAngleRad) {
            break
          }
        }
      }

      // 複数頂点によって累積偏向角が閾値に達した場合のみ交点推定を実行
      if (Math.abs(accumulatedAngle) >= minAngleRad && endIndex > startIndex) {
        const turnAngleDeg = (accumulatedAngle * 180) / Math.PI

        const incomingLine = findIncomingLinearSegment(
          points,
          startIndex,
          baseScale,
          options
        )
        const outgoingLine = findOutgoingLinearSegment(
          points,
          endIndex,
          baseScale,
          options
        )

        // 角クラスタの幾何中心を計算
        let sumX = 0
        let sumY = 0
        let maxPressure = 0
        for (let k = startIndex; k <= endIndex; k++) {
          sumX += points[k].x
          sumY += points[k].y
          if (points[k].pressure > maxPressure) {
            maxPressure = points[k].pressure
          }
        }
        const clusterCount = endIndex - startIndex + 1
        const centerX = sumX / clusterCount
        const centerY = sumY / clusterCount

        const midPoint = points[Math.floor((startIndex + endIndex) / 2)]
        let cornerX = centerX
        let cornerY = centerY
        let isFitted = false

        // 信頼性の高い直線がある場合は交点計算
        if (incomingLine.isReliable && outgoingLine.isReliable) {
          const intersection = computeLineIntersection(
            incomingLine.origin[0],
            incomingLine.origin[1],
            incomingLine.direction[0],
            incomingLine.direction[1],
            outgoingLine.origin[0],
            outgoingLine.origin[1],
            outgoingLine.direction[0],
            outgoingLine.direction[1]
          )

          if (intersection) {
            const [ix, iy] = intersection
            const offsetDist = Math.hypot(ix - centerX, iy - centerY)

            if (offsetDist <= maxOffsetDist) {
              cornerX = ix
              cornerY = iy
              isFitted = true
            }
          }
        }

        // フォールバックの場合：角クラスタ内で最も方向変化が大きかった頂点（最深部）
        if (!isFitted) {
          let maxLocalTurn = -1
          let peakIdx = Math.floor((startIndex + endIndex) / 2)
          for (let k = startIndex; k <= endIndex; k++) {
            const localTurn = Math.abs(vertexTurns[k])
            if (localTurn > maxLocalTurn) {
              maxLocalTurn = localTurn
              peakIdx = k
            }
          }
          cornerX = points[peakIdx].x
          cornerY = points[peakIdx].y
        }

        const cornerPoint: PointerRawPoint = {
          x: cornerX,
          y: cornerY,
          pressure: maxPressure > 0 ? maxPressure : midPoint.pressure,
          timestamp: midPoint.timestamp,
          tiltX: midPoint.tiltX,
          tiltY: midPoint.tiltY,
          pointerType: midPoint.pointerType,
        }

        corners.push({
          cornerType: 'multi-vertex',
          startIndex,
          endIndex,
          incomingLine,
          outgoingLine,
          turnAngleDeg,
          isIntersectionFitted: isFitted,
          cornerPoint,
        })

        i = endIndex + 1
        continue
      }
    }

    i++
  }

  return corners
}

/**
 * 指定された検出方式（adjacent-turn または arc-five-point）を用いて角領域を検出する
 *
 * @param points 入力点列
 * @param baseScale 基準スケール（ピクセル）
 * @param options 分割オプション
 */
export function detectCorners(
  points: readonly PointerRawPoint[],
  baseScale: number,
  options?: StrokeSplitOptions
): DetectedCorner[] {
  const mode = options?.detectionMode ?? DEFAULT_CORNER_DETECTION_MODE
  if (mode === 'arc-five-point') {
    return analyzeGeometricCorners(points, baseScale, options).corners
  }
  return detectCornersAdjacentTurn(points, baseScale, options)
}
