import { Bezier, float, int, Logic_Points, Mat4, mat4, Maths, Vec3, vec3, vec4 } from '../math'
import { StrokeCollectOptions, StrokeGroupInput, StrokeInput, StrokePointInput } from '../types'
import { GPUGeometryBuffer } from '../webgl'
import { GPULineStroke, GPUStrokePoint, GPUStrokeSubPoint } from './gpu-stroke-data'
import { GPULineStrokeVertexBuffer } from './stroke-vertex-buffer'

export interface BezierPolygonMapItem {
  cur: number
  loc: number
}

/**
 * 線画の頂点データを生成するためのロジッククラス
 */
export class GPULineStrokeLogic {
  // 略記アルファベットの意味
  //   F: Forward, B: Backward, L: Left, R: Right, C: Center

  // cur 対象となる点を指定する
  //     1: Fromの点、2: Toの点
  // loc その点の持つ座標値のどれを使用するか指定
  //     これはGPUStrokePointの持つポリゴン用サブ頂点のリストと一致する必要がある。
  //     1: location
  //     2: edgePointL, 3: controlPointVertexLF, 4: controlPointVertexLB
  //     5: edgePointR, 6: controlPointVertexRF, 7: controlPointVertexRB
  //
  //           4 -       - 3 ------------- 4 -       - 4
  //               - 2 -                       - 2 -
  //                 |                           |
  //   (cur = 1)     1 ------------------------- 1     (cur = 2)
  //                 |                           |
  //               - 5 -                       - 5 -
  //           7 -       - 6 ------------- 7 -       - 6
  static solidLinePolygonMap: BezierPolygonMapItem[] = [
    { cur: 1, loc: 2 }, { cur: 2, loc: 2 }, { cur: 1, loc: 5 },
    { cur: 1, loc: 5 }, { cur: 2, loc: 2 }, { cur: 2, loc: 5 },
  ]

  static bezierPolygonMap: BezierPolygonMapItem[] = [
    { cur: 1, loc: 2 }, { cur: 1, loc: 3 }, { cur: 1, loc: 5 },
    { cur: 1, loc: 5 }, { cur: 1, loc: 3 }, { cur: 1, loc: 6 },

    { cur: 1, loc: 6 }, { cur: 1, loc: 3 }, { cur: 2, loc: 4 },
    { cur: 1, loc: 6 }, { cur: 2, loc: 4 }, { cur: 2, loc: 7 },

    { cur: 2, loc: 7 }, { cur: 2, loc: 4 }, { cur: 2, loc: 2 },
    { cur: 2, loc: 7 }, { cur: 2, loc: 2 }, { cur: 2, loc: 5 },
  ]

  static vec = vec3.create()
  static scale = vec3.create()
  static direction = vec3.create()
  static controlPointVec = vec3.create()
  static new_controlPoint = vec3.create()
  static normal = vec3.create()
  static localNormal = vec3.create()
  static normal_target = vec3.create()
  static seed_location = vec3.create()
  static invMat = mat4.create()
  static tempMat = mat4.create()
  static calculateSegmentMat_Direction = vec3.create()

  private static relativeVecA = vec3.create()
  private static relativeVecB = vec3.create()
  private static relativeEdgePointVecA = vec3.create()
  private static relative_centerFrom = vec3.create()
  private static relative_centerTo = vec3.create()

  static readonly JOIN_STROKE_MAX_ANGLE = 30.0
  static readonly SHARP_CORNER_SPLIT_MAX_ANGLE = 120.0
  static readonly CONTROL_POINT_STRENGTH_FOR_SMOOTH = 0.33
  static readonly MINIMUM_SEGMENT_DISTANCE = 0.001

  /**
   * 頂点シェーダにおいて各ポリゴン頂点を法線方向（外側）へ膨張させる基準スケール（等倍表示 uViewScalePixelRate = 1.0 時のピクセル数）。
   */
  static readonly POLYGON_FATTEN_SCALE = 3.0

  /**
   * 端点側重なりセグメントの隣接頂点吸収を許可する基準上限を決める、POLYGON_FATTEN_SCALE に対する倍率。
   */
  static readonly ENDPOINT_COLLAPSE_FATTEN_MULTIPLIER = 2.0

  /**
   * オプション未指定時に端点隣接頂点の吸収を許可する最大セグメント距離（既定: 6.0）。
   */
  static readonly DEFAULT_ENDPOINT_COLLAPSE_MAX_DISTANCE =
    GPULineStrokeLogic.POLYGON_FATTEN_SCALE * GPULineStrokeLogic.ENDPOINT_COLLAPSE_FATTEN_MULTIPLIER

  /**
   * セグメントのエッジ伸縮率 λ_k = (ΔE_k · u_k) / L_k において、
   * 数値誤差を除外して「エッジ点が進行方向と逆向きに後退（逆転）している」とみなす負の閾値。
   */
  static readonly OVERLAP_EDGE_STRETCH_THRESHOLD = -0.01

  /** ぼかし幅の上限を決めるための、ストローク半径に対する倍率 */
  static readonly MAX_SMUDGE_RADIUS_RATIO = 1.5

  private static expandedEdgeAL = vec3.create()
  private static expandedEdgeAR = vec3.create()
  private static expandedEdgeBL = vec3.create()
  private static expandedEdgeBR = vec3.create()

  private static cap_subPoint1 = new GPUStrokeSubPoint()
  private static cap_subPoint2 = new GPUStrokeSubPoint()
  private static cap_subPoint3 = new GPUStrokeSubPoint()
  private static cap_subPoint4 = new GPUStrokeSubPoint()

  /** ストロークの線幅（直径）から半径を計算する */
  static getRadiusFromWidth(lineWidth: float): float {
    return lineWidth / 2
  }

  /** ストロークが長さゼロ（描画不可）であるか判定する */
  static isZeroLengthStroke(stroke: StrokeInput | null): boolean {
    if (stroke == null || stroke.points.length < 2) {
      return true
    }

    let totalLength = stroke.totalLength
    if (totalLength === undefined) {
      totalLength = 0.0
      for (let i = 1; i < stroke.points.length; i++) {
        totalLength += vec3.distance(stroke.points[i].location, stroke.points[i - 1].location)
      }
    }

    return totalLength < this.MINIMUM_SEGMENT_DISTANCE
  }

  /**
   * 0. 入力ストロークグループの頂点データをバッファへ収集する
   * @returns 今回追加されたストロークの開始インデックス（append=false の場合は 0）
   */
  static collectGroupPointDataToBuffer(
    vertexBuffer: GPULineStrokeVertexBuffer,
    group: StrokeGroupInput,
    options?: StrokeCollectOptions,
    append = false
  ): int {
    const lineWidthBiasRate = options?.lineWidthBiasRate ?? 1.0
    const useAdjustingLocation = options?.useAdjustingLocation ?? false
    const isLoopingEnabled = options?.isLoopingEnabled ?? false
    const enableSharpCornerMitigation = options?.enableSharpCornerMitigation ?? true
    const enablePointMerge = options?.enablePointMerge ?? true
    const sharpCornerSplitAngleDeg = options?.sharpCornerSplitAngleDeg ?? this.SHARP_CORNER_SPLIT_MAX_ANGLE
    const endpointCollapseMaxDistance =
      options?.endpointCollapseMaxDistance ?? this.DEFAULT_ENDPOINT_COLLAPSE_MAX_DISTANCE

    if (!append) {
      vertexBuffer.resetStrokes()
    }
    const startStrokeIndex = vertexBuffer.strokes.length
    vertexBuffer.enableSharpCornerMitigation = enableSharpCornerMitigation

    let pointCount = append ? vertexBuffer.pointCount : 0
    function getNewGPUPoint(strokePoint: StrokePointInput, totalLengthOverride?: float): GPUStrokePoint {
      let newPoint: GPUStrokePoint

      if (pointCount < vertexBuffer.recyclePoints.length) {
        newPoint = vertexBuffer.recyclePoints[pointCount] // 頂点データを再利用する場合
      } else {
        newPoint = new GPUStrokePoint()
        vertexBuffer.recyclePoints.push(newPoint)
      }

      newPoint.copyFrom(strokePoint, lineWidthBiasRate, useAdjustingLocation)
      if (totalLengthOverride !== undefined) {
        newPoint.totalLength = totalLengthOverride
      }

      pointCount++

      return newPoint
    }

    function getRadiusFromWidth(lineWidth: float): float {
      return GPULineStrokeLogic.getRadiusFromWidth(lineWidth) * lineWidthBiasRate
    }

    let gpuStroke = new GPULineStroke()
    let lastPoint: GPUStrokePoint | null = null

    for (const stroke of group.lines) {
      // GPU描画では長さゼロの線は正しく描画できないためスキップ
      if (this.isZeroLengthStroke(stroke)) {
        continue
      }

      // 色が設定されていない場合は描画できないためスキップ
      if (stroke.color == null) {
        continue
      }

      // ストロークの最大線幅と各頂点の累計長の算出（入力に未設定の場合のフォールバック）
      let maxWidth = stroke.maxWidth ?? 0.0
      if (stroke.maxWidth === undefined) {
        for (const pt of stroke.points) {
          if (pt.lineWidth > maxWidth) {
            maxWidth = pt.lineWidth
          }
        }
      }

      // GPUストロークの作成
      gpuStroke = new GPULineStroke()
      vec4.copy(gpuStroke.color, stroke.color)
      gpuStroke.maxRadius = getRadiusFromWidth(maxWidth)
      if (!isLoopingEnabled) {
        lastPoint = null
      }

      // 乱数シード位置
      const nibStyleSeed = stroke.nibStyleSeed ?? 0.0
      vec3.set(this.seed_location, nibStyleSeed, nibStyleSeed, 0.0)

      let runningTotalLength = 0.0

      // 頂点データ
      for (let currentIndex = 0; currentIndex < stroke.points.length; currentIndex++) {
        const strokePoint = stroke.points[currentIndex]

        if (currentIndex > 0) {
          runningTotalLength += vec3.distance(strokePoint.location, stroke.points[currentIndex - 1].location)
        }
        const pointTotalLength = strokePoint.totalLength ?? runningTotalLength

        // 一定以下の距離内にある点は無視する
        if (lastPoint != null) {
          const isNearestLocation = this.isInMinimusSegmentDistance(lastPoint.location, strokePoint.location)
          if (isNearestLocation) {
            continue
          }
        }

        // 頂点データの作成
        const lengthFrom = useAdjustingLocation ? (strokePoint.adjustingLengthFrom ?? 1.0) : 1.0
        const lengthTo = useAdjustingLocation ? (strokePoint.adjustingLengthTo ?? 0.0) : 0.0

        if (lengthFrom > 0.0) {
          const gpuPoint = getNewGPUPoint(strokePoint, pointTotalLength)
          vec3.copy(gpuPoint.seedLocation, this.seed_location)
          gpuStroke.points.push(gpuPoint)
          lastPoint = gpuPoint
        }

        const nextPointAvailable = currentIndex + 1 < stroke.points.length

        if (lengthFrom > 0.0 && lengthFrom < 1.0 && nextPointAvailable) {
          const toPoint = stroke.points[currentIndex + 1]
          const fromLoc = strokePoint.adjustingLocation ?? strokePoint.location
          const toLoc = toPoint.adjustingLocation ?? toPoint.location
          const fromWidth = strokePoint.adjustingLineWidth ?? strokePoint.lineWidth
          const toWidth = toPoint.adjustingLineWidth ?? toPoint.lineWidth

          const gpuPoint = getNewGPUPoint(toPoint)
          vec3.copy(gpuPoint.seedLocation, this.seed_location)
          vec3.lerp(gpuPoint.location, fromLoc, toLoc, lengthFrom)
          gpuPoint.radius = getRadiusFromWidth(Maths.lerp(lengthFrom, fromWidth, toWidth))
          gpuStroke.points.push(gpuPoint)

          lastPoint = gpuPoint
        }

        if (lengthTo > 0.0 && lengthTo < 1.0 && nextPointAvailable) {
          if (gpuStroke.points.length >= 2) {
            vertexBuffer.strokes.push(gpuStroke)
          }
          gpuStroke = gpuStroke.cloneWithBaseData()

          const toPoint = stroke.points[currentIndex + 1]
          const fromLoc = strokePoint.adjustingLocation ?? strokePoint.location
          const toLoc = toPoint.adjustingLocation ?? toPoint.location
          const fromWidth = strokePoint.adjustingLineWidth ?? strokePoint.lineWidth
          const toWidth = toPoint.adjustingLineWidth ?? toPoint.lineWidth

          const gpuPoint = getNewGPUPoint(toPoint)
          vec3.copy(gpuPoint.seedLocation, this.seed_location)
          vec3.lerp(gpuPoint.location, fromLoc, toLoc, lengthTo)
          gpuPoint.radius = getRadiusFromWidth(Maths.lerp(lengthTo, fromWidth, toWidth))
          gpuStroke.points.push(gpuPoint)

          lastPoint = gpuPoint
        }
      }

      if (gpuStroke.points.length >= 2) {
        vertexBuffer.strokes.push(gpuStroke)
      }
    }

    // セグメントが存在しない線を除外（新規追加分のみ対象）
    if (startStrokeIndex === 0) {
      vertexBuffer.strokes = vertexBuffer.strokes.filter((stroke) => stroke.points.length >= 2)
    } else {
      const validNewStrokes = vertexBuffer.strokes
        .slice(startStrokeIndex)
        .filter((stroke) => stroke.points.length >= 2)
      vertexBuffer.strokes.splice(
        startStrokeIndex,
        vertexBuffer.strokes.length - startStrokeIndex,
        ...validNewStrokes
      )
    }

    // 鋭角折れ曲がり（閾値角度以上）でのストローク分割（新規追加分のみ対象）
    if (enableSharpCornerMitigation && startStrokeIndex < vertexBuffer.strokes.length) {
      const splitAngleRad = sharpCornerSplitAngleDeg * Maths.Degree
      const splitStrokes: GPULineStroke[] = []

      function cloneGPUPoint(src: GPUStrokePoint): GPUStrokePoint {
        let newPoint: GPUStrokePoint
        if (pointCount < vertexBuffer.recyclePoints.length) {
          newPoint = vertexBuffer.recyclePoints[pointCount]
        } else {
          newPoint = new GPUStrokePoint()
          vertexBuffer.recyclePoints.push(newPoint)
        }
        vec3.copy(newPoint.location, src.location)
        newPoint.radius = src.radius
        newPoint.smudgeRadius = src.smudgeRadius
        newPoint.alpha = src.alpha
        vec3.copy(newPoint.seedLocation, src.seedLocation)
        newPoint.totalLength = src.totalLength
        newPoint.isEndPoint = false
        newPoint.isLeftInnerPivot = false
        newPoint.isRightInnerPivot = false
        pointCount++
        return newPoint
      }

      for (let s = startStrokeIndex; s < vertexBuffer.strokes.length; s++) {
        const stroke = vertexBuffer.strokes[s]
        if (stroke.points.length < 3) {
          splitStrokes.push(stroke)
          continue
        }

        let currentStroke = stroke.cloneWithBaseData()
        currentStroke.points.push(stroke.points[0])

        for (let i = 1; i < stroke.points.length - 1; i++) {
          const pPrev = stroke.points[i - 1]
          const pCur = stroke.points[i]
          const pNext = stroke.points[i + 1]

          currentStroke.points.push(pCur)

          const turnAngleRad = Math.abs(
            Logic_Points.directionAngleDifferenceOfCorner(pPrev.location, pCur.location, pNext.location)
          )

          if (turnAngleRad >= splitAngleRad) {
            splitStrokes.push(currentStroke)
            currentStroke = stroke.cloneWithBaseData()
            currentStroke.points.push(cloneGPUPoint(pCur))
          }
        }

        currentStroke.points.push(stroke.points[stroke.points.length - 1])
        if (currentStroke.points.length >= 2) {
          splitStrokes.push(currentStroke)
        }
      }

      vertexBuffer.strokes.splice(
        startStrokeIndex,
        vertexBuffer.strokes.length - startStrokeIndex,
        ...splitStrokes
      )

      // 複数の頂点がストローク半径に対して密に並ぶことで生じる内側ポリゴンの裏返り・重なりを、
      // 1回限定の頂点統合および残留重なり区間の2頂点ストローク分割によって解消する（新規追加分のみ対象）
      if (enablePointMerge) {
        const mitigatedStrokes: GPULineStroke[] = []
        for (let s = startStrokeIndex; s < vertexBuffer.strokes.length; s++) {
          const stroke = vertexBuffer.strokes[s]
          this.mergeOverlappingStrokePoints(stroke)
          this.collapseOverlappingEndpointAdjacentPoints(stroke, endpointCollapseMaxDistance)
          mitigatedStrokes.push(...this.splitRemainingOverlappingSegments(stroke, cloneGPUPoint))
        }
        vertexBuffer.strokes.splice(
          startStrokeIndex,
          vertexBuffer.strokes.length - startStrokeIndex,
          ...mitigatedStrokes
        )
      }
    }

    // ループ描画の線と線の接続の設定
    // 線の端点と端点のなす角度が一定以下の場合に線を接続する
    if (isLoopingEnabled) {
      const new_strokes: GPULineStroke[] = []
      const strokes = vertexBuffer.strokes
      for (let index = 0; index < strokes.length; index++) {
        const gpuStroke = strokes[index]

        new_strokes.push(gpuStroke)

        const isLastStroke = index == strokes.length - 1
        const nextIndex = isLastStroke ? 0 : index + 1
        const nextGPUStroke = strokes[nextIndex]

        const point1 = gpuStroke.points[gpuStroke.points.length - 2]
        const point2 = gpuStroke.points[gpuStroke.points.length - 1]
        const point3 = nextGPUStroke.points[0]
        const point4 = nextGPUStroke.points[1]

        const cornerAngleDiff1 = Math.abs(
          Logic_Points.directionAngleDifferenceOfCorner(point1.location, point2.location, point3.location) / Maths.Degree
        )
        const cornerAngleDiff2 = Math.abs(
          Logic_Points.directionAngleDifferenceOfCorner(point2.location, point3.location, point4.location) / Maths.Degree
        )

        if (
          cornerAngleDiff1 < this.JOIN_STROKE_MAX_ANGLE &&
          cornerAngleDiff2 < this.JOIN_STROKE_MAX_ANGLE &&
          !this.isInMinimusSegmentDistance(gpuStroke.lastPoint.location, nextGPUStroke.firstPoint.location)
        ) {
          // 線が接続される場合は互いに参照を設定する
          gpuStroke.setNextStroke(nextGPUStroke)
          nextGPUStroke.setPreviousStroke(gpuStroke)
        } else {
          // 線が接続されない場合は間に直線（2点のみのストローク）を追加する
          const connect_stroke = gpuStroke.cloneWithBaseData()
          connect_stroke.points.push(point2.cloneWithBaseData(this.seed_location))
          connect_stroke.points.push(point3.cloneWithBaseData(this.seed_location))
          new_strokes.push(connect_stroke)
        }
      }

      vertexBuffer.strokes = new_strokes
    }

    // 頂点個数とストローク内の全長の計算
    let buffer_pointCount = 0
    let totalLength = 0.0
    for (const gpuStroke of vertexBuffer.strokes) {
      // 頂点個数の計算
      buffer_pointCount += gpuStroke.points.length
      if (gpuStroke.isJoinedToNextStroke()) {
        buffer_pointCount++
      }

      // ストローク内の全長の計算
      if (gpuStroke.isJoinedFromPreviousStroke() && gpuStroke.previousStroke != null) {
        // 前のストロークの全長を加算する
        totalLength += gpuStroke.previousStroke.lastPoint.totalLength
        // 前のストロークの最後の点から現在のストロークの最初の点までの距離を加算する
        totalLength += vec3.distance(gpuStroke.previousStroke.lastPoint.location, gpuStroke.firstPoint.location)
        // ストローク内の点の全長を再計算
        for (const point of gpuStroke.points) {
          point.totalLength += totalLength
        }
      } else {
        totalLength = 0.0
      }
    }
    vertexBuffer.pointCount = buffer_pointCount
    return startStrokeIndex
  }

  protected static isInMinimusSegmentDistance(location1: ArrayLike<number>, location2: ArrayLike<number>): boolean {
    return vec3.distance(location1, location2) < this.MINIMUM_SEGMENT_DISTANCE
  }

  /**
   * 1. ポリラインの制御点（法線・左右エッジ点）の計算
   */
  static calculatePolyLineControlPoints(
    buffer: GPUGeometryBuffer,
    _isLoopingEnabled = false,
    startStrokeIndex = 0
  ): void {
    const vertexBuffer = <GPULineStrokeVertexBuffer>buffer
    const enableMitigation = vertexBuffer.enableSharpCornerMitigation ?? true

    for (let i = startStrokeIndex; i < vertexBuffer.strokes.length; i++) {
      this.updateStrokePolyLineNormalsAndEdges(vertexBuffer.strokes[i], enableMitigation)
    }
  }

  /**
   * 1本のストロークに含まれる各頂点の接線方向（direction）、法線ベクトル、
   * 左右のエッジ点座標（edgePointL, edgePointR）、およびカーブ内側のピボット縮退フラグを計算・更新する。
   *
   * 【内側ピボット縮退の原理】
   * 各中間頂点において、前セグメントの単位方向ベクトル u_in と次セグメントの単位方向ベクトル u_out の差
   * k = u_out - u_in（折れ曲がりの内側＝凹側へ向かう離散曲率ベクトル）を求め、
   * 右側法線 (+normal = edgePointR 方向) との内積 k · normal の符号から、
   * 右側または左側のどちらがカーブの内側（凹側）にあたるかを判定する。
   */
  static updateStrokePolyLineNormalsAndEdges(gpuStroke: GPULineStroke, enableMitigation: boolean): void {
    const gpuPoints = gpuStroke.points
    const normal = this.normal

    for (let index = 0; index < gpuPoints.length; index++) {
      const gpuPoint = gpuPoints[index]
      gpuPoint.isEndPoint = false
      gpuPoint.isLeftInnerPivot = false
      gpuPoint.isRightInnerPivot = false

      let gpuPointPrev: GPUStrokePoint
      let gpuPointNext: GPUStrokePoint

      if (index == 0) {
        // 最初の点
        if (gpuStroke.isJoinedFromPreviousStroke() && gpuStroke.previousStroke != null) {
          gpuPointPrev = gpuStroke.previousStroke.lastPoint
        } else {
          gpuPointPrev = gpuPoints[index]
        }
        gpuPointNext = gpuPoints[index + 1]
      } else if (index == gpuPoints.length - 1) {
        // 最後の点
        gpuPointPrev = gpuPoints[index - 1]
        if (gpuStroke.isJoinedToNextStroke() && gpuStroke.nextStroke != null) {
          gpuPointNext = gpuStroke.nextStroke.firstPoint
        } else {
          gpuPointNext = gpuPoints[index]
        }

        // 最後の点にはフラグを設定
        gpuPoint.isEndPoint = true
      } else {
        // 中間の点
        gpuPointPrev = gpuPoints[index - 1]
        gpuPointNext = gpuPoints[index + 1]
      }

      vec3.subtract(gpuPoint.direction, gpuPointNext.location, gpuPointPrev.location)
      const dirLen = vec3.length(gpuPoint.direction)
      if (dirLen < 1e-5) {
        vec3.subtract(gpuPoint.direction, gpuPoint.location, gpuPointPrev.location)
      }
      vec3.normalize(gpuPoint.direction, gpuPoint.direction)

      const unitNormalX = gpuPoint.direction[1]
      const unitNormalY = -gpuPoint.direction[0]
      vec3.set(normal, unitNormalX, unitNormalY, 0.0) // 法線ベクトル
      vec3.scale(normal, normal, gpuPoint.radius)

      vec3.subtract(gpuPoint.edgePointL.loc, gpuPoint.location, normal)
      vec3.add(gpuPoint.edgePointR.loc, gpuPoint.location, normal)

      // 中間点（またはループ接続点）におけるカーブ内側のピボット縮退判定（曲がりの内側は常に縮退）
      if (enableMitigation && gpuPointPrev !== gpuPoint && gpuPointNext !== gpuPoint) {
        const lPrev = vec3.distance(gpuPointPrev.location, gpuPoint.location)
        const lNext = vec3.distance(gpuPoint.location, gpuPointNext.location)
        const uInX = lPrev > 1e-6 ? (gpuPoint.location[0] - gpuPointPrev.location[0]) / lPrev : 0.0
        const uInY = lPrev > 1e-6 ? (gpuPoint.location[1] - gpuPointPrev.location[1]) / lPrev : 0.0
        const uOutX = lNext > 1e-6 ? (gpuPointNext.location[0] - gpuPoint.location[0]) / lNext : 0.0
        const uOutY = lNext > 1e-6 ? (gpuPointNext.location[1] - gpuPoint.location[1]) / lNext : 0.0

        // 折れ曲がりの内側へ向かう曲率ベクトル k = u_out - u_in と法線 (+normal = edgePointR側) の内積
        const kDotNormal = (uOutX - uInX) * unitNormalX + (uOutY - uInY) * unitNormalY
        if (kDotNormal > 1e-6) {
          gpuPoint.isRightInnerPivot = true
        } else if (kDotNormal < -1e-6) {
          gpuPoint.isLeftInnerPivot = true
        }
      }
    }
  }

  /**
   * 【エッジ伸縮率（進行方向投影比）λ の評価】
   *
   * 定義：
   * セグメントの中心線移動ベクトルを ΔC = P_B - P_A（長さ L = ‖ΔC‖、単位方向ベクトル u = ΔC / L）とし、
   * 対応する左側または右側のエッジ点の移動ベクトルを ΔE = E_B - E_A としたとき、
   * エッジ伸縮率（進行方向投影比）λ を次式で定義する：
   *   λ = (ΔE · u) / L = (ΔE · ΔC) / L^2
   *
   * 幾何学的意味：
   * - λ > 0 : 中心線が P_A → P_B へ前進するのに伴い、エッジ点 E_A → E_B も同じ進行方向へ前進している正常な状態。
   * - λ ≤ 0 : 中心線が前進しているにもかかわらず、エッジ点 E_A → E_B が進行方向とは逆向き（後方）へ後退している状態。
   *           このとき四角形 P_A P_B E_B E_A はX字（砂時計型）に自己交差して裏返っており、ポリゴンの重なりが発生している。
   */
  static evaluateSegmentEdgeStretchRatio(pA: Vec3, pB: Vec3, edgeA: Vec3, edgeB: Vec3): float {
    const dCx = pB[0] - pA[0]
    const dCy = pB[1] - pA[1]
    const lenSq = dCx * dCx + dCy * dCy
    if (lenSq < 1e-10) {
      return 1.0
    }

    const dEx = edgeB[0] - edgeA[0]
    const dEy = edgeB[1] - edgeA[1]

    return (dEx * dCx + dEy * dCy) / lenSq
  }

  /**
   * 【頂点からエッジ点へ向かう線分同士の2D交差判定と食い込み比率の評価】
   *
   * 定義と原理：
   * ポリゴン構築の基準となる頂点 P_A からエッジ点 E_A への線分（長さ r_A、単位方向 n_A = (E_A - P_A) / r_A）と、
   * 頂点 P_B からエッジ点 E_B への線分（長さ r_B、単位方向 n_B = (E_B - P_B) / r_B）について、
   * 2本の半直線 P_A + t_A * n_A と P_B + t_B * n_B の交点距離パラメータ (t_A, t_B) を2次元外積により求める：
   *   t_A = ((P_B - P_A) × n_B) / (n_A × n_B)
   *   t_B = ((P_B - P_A) × n_A) / (n_A × n_B)
   *
   * 0 < t_A ≤ r_A かつ 0 < t_B ≤ r_B が成立するとき、2本の線分はエッジ点に到達する手前の交点 Q で実際に交差しており、
   * 交点 Q を越えた先端のエッジ点 E_A, E_B の左右順序が逆転してポリゴンの重なりが生じる。
   *
   * 戻り値：
   * 線分が交差している場合は、半径に対する交差後の食い込み比率 min((r_A - t_A) / r_A, (r_B - t_B) / r_B) (> 0) を返す。
   * 交差していない場合は 0.0 を返す。
   */
  static evaluateEdgeVectorIntersectionRatio(
    pA: Vec3,
    edgeA: Vec3,
    rA: float,
    pB: Vec3,
    edgeB: Vec3,
    rB: float
  ): float {
    if (rA <= 1e-6 || rB <= 1e-6) {
      return 0.0
    }

    const nAx = (edgeA[0] - pA[0]) / rA
    const nAy = (edgeA[1] - pA[1]) / rA
    const nBx = (edgeB[0] - pB[0]) / rB
    const nBy = (edgeB[1] - pB[1]) / rB

    const crossN = nAx * nBy - nAy * nBx
    if (Math.abs(crossN) < 1e-7) {
      return 0.0
    }

    const dPx = pB[0] - pA[0]
    const dPy = pB[1] - pA[1]

    const tA = (dPx * nBy - dPy * nBx) / crossN
    const tB = (dPx * nAy - dPy * nAx) / crossN

    if (tA > 0.0 && tA <= rA && tB > 0.0 && tB <= rB) {
      const ratioA = (rA - tA) / rA
      const ratioB = (rB - tB) / rB
      return Math.min(ratioA, ratioB)
    }

    return 0.0
  }

  /**
   * 頂点中心 centerLoc からエッジ点 edgeLoc へ向かう外向き法線方向に fattenScale だけ膨張させた
   * エッジ点座標を outExpandedEdge に格納し、中心から膨張後エッジ点までの距離（膨張後半径）を返す。
   */
  protected static computeExpandedEdgePoint(
    outExpandedEdge: Vec3,
    centerLoc: Vec3,
    edgeLoc: Vec3,
    fattenScale: float
  ): float {
    const dx = edgeLoc[0] - centerLoc[0]
    const dy = edgeLoc[1] - centerLoc[1]
    const baseRadius = Math.hypot(dx, dy)
    if (baseRadius <= 1e-6 || fattenScale === 0.0) {
      vec3.copy(outExpandedEdge, edgeLoc)
      return baseRadius
    }

    const scale = (baseRadius + fattenScale) / baseRadius
    outExpandedEdge[0] = centerLoc[0] + dx * scale
    outExpandedEdge[1] = centerLoc[1] + dy * scale
    outExpandedEdge[2] = edgeLoc[2]
    return baseRadius + fattenScale
  }

  /**
   * 【セグメントを構成する各ポリゴン三角形の回転方向（時計回り）反転評価】
   *
   * 定義と原理：
   * 本クラスの法線ベクトルは unitNormal = (direction.y, -direction.x) と定義されており、
   * 進行方向ベクトル direction と unitNormal の2次元外積は常に
   *   direction × unitNormal = -direction.x^2 - direction.y^2 = -1 (< 0)
   * となる（Y軸上向き座標系における時計回り）。
   * bezierPolygonMap に定義されたセグメント内の全6個の三角形（各3頂点 v0, v1, v2）はすべてこの回転方向に揃えられており、
   * 正常な状態（ポリゴンの裏返りがない状態）では2次元外積
   *   cross2D = (v1.x - v0.x) * (v2.y - v0.y) - (v1.y - v0.y) * (v2.x - v0.x)
   * はすべて負（cross2D < 0、内側ピボット縮退による面積ゼロの三角形では cross2D = 0）となる。
   *
   * さらに頂点シェーダでは、各ポリゴン頂点に対して属する頂点（pointA または pointB）の左右外向き単位法線方向に
   * fattenScale（等倍表示 uViewScalePixelRate = 1.0 時の膨張量）だけ外側へ膨張させた座標が最終的な描画頂点となる。
   * 本関数ではこの膨張オフセットを各頂点に適用した後の座標で三角形の2次元外積 cross2D を評価する。
   *
   * もしエッジ点や補助頂点（controlPointVertexLF/LB/RF/RB）が交差・追い越しを起こして
   * いずれかの三角形の回転方向が逆転（cross2D > 0）している場合、そのセグメントでポリゴン重なりが発生している。
   *
   * 戻り値：
   * 回転方向が逆転（cross2D > 0）している三角形が存在する場合、その反転面積（cross2D）を
   * 基準面積（セグメント長 × 膨張後平均直径）で正規化した反転比率の最大値 (> 0) を返す。
   * すべての三角形が正常な回転方向（または面積ゼロの縮退）であれば 0.0 を返す。
   */
  static evaluateSegmentTriangleWindingInversionRatio(
    pointA: GPUStrokePoint,
    pointB: GPUStrokePoint,
    fattenScale: float = this.POLYGON_FATTEN_SCALE
  ): float {
    const pA = pointA.location
    const pB = pointB.location
    const segLen = vec3.distance(pA, pB)
    const meanDiameter = Math.max(1e-6, pointA.radius + pointB.radius + 2.0 * fattenScale)
    const referenceArea2 = Math.max(1e-6, segLen * meanDiameter)

    // 各頂点（pointA, pointB）の左側（loc 2..4）および右側（loc 5..7）の膨張オフセットベクトルを計算
    const dALx = pointA.edgePointL.loc[0] - pA[0]
    const dALy = pointA.edgePointL.loc[1] - pA[1]
    const lenAL = Math.hypot(dALx, dALy)
    const offsetALx = lenAL > 1e-6 ? (dALx / lenAL) * fattenScale : 0.0
    const offsetALy = lenAL > 1e-6 ? (dALy / lenAL) * fattenScale : 0.0

    const dARx = pointA.edgePointR.loc[0] - pA[0]
    const dARy = pointA.edgePointR.loc[1] - pA[1]
    const lenAR = Math.hypot(dARx, dARy)
    const offsetARx = lenAR > 1e-6 ? (dARx / lenAR) * fattenScale : 0.0
    const offsetARy = lenAR > 1e-6 ? (dARy / lenAR) * fattenScale : 0.0

    const dBLx = pointB.edgePointL.loc[0] - pB[0]
    const dBLy = pointB.edgePointL.loc[1] - pB[1]
    const lenBL = Math.hypot(dBLx, dBLy)
    const offsetBLx = lenBL > 1e-6 ? (dBLx / lenBL) * fattenScale : 0.0
    const offsetBLy = lenBL > 1e-6 ? (dBLy / lenBL) * fattenScale : 0.0

    const dBRx = pointB.edgePointR.loc[0] - pB[0]
    const dBRy = pointB.edgePointR.loc[1] - pB[1]
    const lenBR = Math.hypot(dBRx, dBRy)
    const offsetBRx = lenBR > 1e-6 ? (dBRx / lenBR) * fattenScale : 0.0
    const offsetBRy = lenBR > 1e-6 ? (dBRy / lenBR) * fattenScale : 0.0

    const getExpandedVertexX = (m: BezierPolygonMapItem): float => {
      const pt = m.cur === 1 ? pointA : pointB
      const baseX = pt.polygonVertexPoints[m.loc - 1].loc[0]
      if (m.cur === 1) {
        return baseX + (m.loc <= 4 ? offsetALx : offsetARx)
      }
      return baseX + (m.loc <= 4 ? offsetBLx : offsetBRx)
    }

    const getExpandedVertexY = (m: BezierPolygonMapItem): float => {
      const pt = m.cur === 1 ? pointA : pointB
      const baseY = pt.polygonVertexPoints[m.loc - 1].loc[1]
      if (m.cur === 1) {
        return baseY + (m.loc <= 4 ? offsetALy : offsetARy)
      }
      return baseY + (m.loc <= 4 ? offsetBLy : offsetBRy)
    }

    let maxInversionRatio = 0.0

    for (let i = 0; i <= this.bezierPolygonMap.length - 3; i += 3) {
      const m0 = this.bezierPolygonMap[i]
      const m1 = this.bezierPolygonMap[i + 1]
      const m2 = this.bezierPolygonMap[i + 2]

      const v0x = getExpandedVertexX(m0)
      const v0y = getExpandedVertexY(m0)
      const v1x = getExpandedVertexX(m1)
      const v1y = getExpandedVertexY(m1)
      const v2x = getExpandedVertexX(m2)
      const v2y = getExpandedVertexY(m2)

      // 膨張後の三角形 (v0, v1, v2) の2次元外積（符号付き面積の2倍）
      // 正常な回転方向では cross2D <= 0、裏返って回転方向が逆転している場合は cross2D > 0 となる
      const cross2D = (v1x - v0x) * (v2y - v0y) - (v1y - v0y) * (v2x - v0x)
      if (cross2D > 1e-4) {
        const inversionRatio = cross2D / referenceArea2
        if (inversionRatio > maxInversionRatio) {
          maxInversionRatio = inversionRatio
        }
      }
    }

    return maxInversionRatio
  }

  /**
   * 【セグメントの重なり深刻度（Overlap Severity）S_k の評価】
   *
   * 定義：
   * 隣接する2頂点 pointA (P_k), pointB (P_{k+1}) から成るセグメント k において、
   * 頂点シェーダでのポリゴン膨張（fattenScale）を適用した状態でポリゴンの裏返り・重なりが
   * どの程度深刻に発生しているかを表す正のスコア S_k（重なりがない場合は 0.0）。
   *
   * 算出方法：
   * 以下の3つの評価値（すべて fattenScale による外向き法線膨張を適用した座標で算出）のうち最大のものを
   * セグメント全体の重なり深刻度 S_k とする：
   * 1. 膨張後エッジ点の伸縮率 λ_k = evaluateSegmentEdgeStretchRatio(...) が負（λ_k < OVERLAP_EDGE_STRETCH_THRESHOLD）の場合、
   *    その逆転比率 -λ_k = -(ΔE_k · u_k) / L_k（中心線距離 L_k に対してエッジが逆方向へ何倍食い込んでいるか）。
   * 2. 頂点→膨張後エッジ点線分の交差食い込み比率 evaluateEdgeVectorIntersectionRatio(...)。
   * 3. セグメントを構成する膨張後の最終ポリゴン三角形の回転方向（時計回り）反転比率 evaluateSegmentTriangleWindingInversionRatio(...)。
   */
  static evaluateSegmentOverlapSeverity(
    pointA: GPUStrokePoint,
    pointB: GPUStrokePoint,
    fattenScale: float = this.POLYGON_FATTEN_SCALE
  ): float {
    const pA = pointA.location
    const pB = pointB.location

    const rAL = this.computeExpandedEdgePoint(this.expandedEdgeAL, pA, pointA.edgePointL.loc, fattenScale)
    const rBL = this.computeExpandedEdgePoint(this.expandedEdgeBL, pB, pointB.edgePointL.loc, fattenScale)
    const rAR = this.computeExpandedEdgePoint(this.expandedEdgeAR, pA, pointA.edgePointR.loc, fattenScale)
    const rBR = this.computeExpandedEdgePoint(this.expandedEdgeBR, pB, pointB.edgePointR.loc, fattenScale)

    // 左側エッジ（膨張後 edgePointL）の評価
    const stretchL = this.evaluateSegmentEdgeStretchRatio(pA, pB, this.expandedEdgeAL, this.expandedEdgeBL)
    const reversalSeverityL = stretchL < this.OVERLAP_EDGE_STRETCH_THRESHOLD ? -stretchL : 0.0
    const edgeCrossSeverityL = this.evaluateEdgeVectorIntersectionRatio(
      pA,
      this.expandedEdgeAL,
      rAL,
      pB,
      this.expandedEdgeBL,
      rBL
    )
    const severityL = Math.max(reversalSeverityL, edgeCrossSeverityL)

    // 右側エッジ（膨張後 edgePointR）の評価
    const stretchR = this.evaluateSegmentEdgeStretchRatio(pA, pB, this.expandedEdgeAR, this.expandedEdgeBR)
    const reversalSeverityR = stretchR < this.OVERLAP_EDGE_STRETCH_THRESHOLD ? -stretchR : 0.0
    const edgeCrossSeverityR = this.evaluateEdgeVectorIntersectionRatio(
      pA,
      this.expandedEdgeAR,
      rAR,
      pB,
      this.expandedEdgeBR,
      rBR
    )
    const severityR = Math.max(reversalSeverityR, edgeCrossSeverityR)

    // セグメントを構成する膨張後ポリゴン三角形（補助頂点を含む）の時計回り反転評価
    const triangleInversionSeverity = this.evaluateSegmentTriangleWindingInversionRatio(pointA, pointB, fattenScale)

    return Math.max(severityL, severityR, triangleInversionSeverity)
  }

  /**
   * 頂点列 points (頂点数 N ≥ 4) 内のすべてのセグメント k (0 ≤ k ≤ N - 2) の重なり深刻度 S_k を評価し、
   * 次に統合すべき最も深刻な重なりセグメントのインデックス k* を返す（重なりが存在しない場合は -1）。
   * lockedPoints に含まれる頂点を端点とするセグメントは統合対象から除外する。
   */
  static findMostSevereOverlappingSegmentIndex(
    points: GPUStrokePoint[],
    lockedPoints?: ReadonlySet<GPUStrokePoint>
  ): int {
    const segmentCount = points.length - 1
    if (segmentCount < 3) {
      return -1
    }

    let bestIndex = -1
    let bestSeverity = 0.0

    for (let k = 0; k < segmentCount; k++) {
      if (lockedPoints && (lockedPoints.has(points[k]) || lockedPoints.has(points[k + 1]))) {
        continue
      }

      const severity = this.evaluateSegmentOverlapSeverity(points[k], points[k + 1])
      if (severity > bestSeverity) {
        bestSeverity = severity
        bestIndex = k
      }
    }

    return bestIndex
  }

  /**
   * 指定された重なりセグメント（インデックス k = segmentIndex）の2頂点を
   * 三次ベジエ曲線の中点 B(0.5) へ統合する（頂点数 N ≥ 4 が対象）。
   * 統合後に生成された頂点は lockedPoints へ追加し、連鎖的な過剰統合を防止する。
   *
   * 【中間頂点ペア (P_a, P_b) の統合原理：三次ベジエ曲線中点 B(0.5) 補間】
   * P_a と P_b を単純な直線の中点 0.5 * (P_a + P_b) に統合すると、
   * カーブの外側（凸側）の膨らみが削られてアーチが低く平らに痩せてしまう。
   * これを防ぐため、統合前の各頂点の単位接線ベクトル d_a, d_b と弦長 L_ab = ‖P_b - P_a‖、
   * および制御点強度 γ = CONTROL_POINT_STRENGTH_FOR_SMOOTH (0.33) から定まる中心三次ベジエ曲線：
   *   C_{a,F} = P_a + (γ * L_ab) * d_a
   *   C_{b,B} = P_b - (γ * L_ab) * d_b
   * の t = 0.5 における点 B(0.5) を統合後の新しい頂点位置 P_new とする：
   *   P_new = (1/8) P_a + (3/8) C_{a,F} + (3/8) C_{b,B} + (1/8) P_b
   *         = 0.5 * (P_a + P_b) + (3/8) * γ * L_ab * (d_a - d_b)
   */
  static mergeSegmentPoints(
    points: GPUStrokePoint[],
    segmentIndex: int,
    lockedPoints?: Set<GPUStrokePoint>
  ): void {
    const n = points.length
    if (n < 4 || segmentIndex < 0 || segmentIndex >= n - 1) {
      return
    }

    const pointA = points[segmentIndex]
    const pointB = points[segmentIndex + 1]

    const pA = pointA.location
    const pB = pointB.location
    const dA = pointA.direction
    const dB = pointB.direction

    const segLen = vec3.distance(pA, pB)
    const tangentOffsetScale = 0.375 * this.CONTROL_POINT_STRENGTH_FOR_SMOOTH * segLen // (3 / 8) * γ * L_ab

    pA[0] = 0.5 * (pA[0] + pB[0]) + tangentOffsetScale * (dA[0] - dB[0])
    pA[1] = 0.5 * (pA[1] + pB[1]) + tangentOffsetScale * (dA[1] - dB[1])
    pA[2] = 0.5 * (pA[2] + pB[2])

    pointA.radius = 0.5 * (pointA.radius + pointB.radius)
    pointA.smudgeRadius = 0.5 * (pointA.smudgeRadius + pointB.smudgeRadius)
    pointA.alpha = 0.5 * (pointA.alpha + pointB.alpha)

    lockedPoints?.add(pointA)
    points.splice(segmentIndex + 1, 1)
  }

  /**
   * 1本のストロークに対して、ポリゴンの重なり（裏返り・エッジ交差・三角形の回転方向反転）を
   * 1回限定の頂点統合で緩和する。始点・終点および統合後の頂点をロックすることで、
   * 連鎖的な過剰統合による入力軌道からの乖離を防ぐ。
   * 統合完了後、ストローク内の各頂点の始点からの累計長（totalLength）を再計算する。
   */
  static mergeOverlappingStrokePoints(gpuStroke: GPULineStroke): void {
    const points = gpuStroke.points
    if (points.length <= 3) {
      return
    }

    const lockedPoints = new Set<GPUStrokePoint>([points[0], points[points.length - 1]])
    const maxIterations = points.length - 3
    let mergedAny = false

    for (let iter = 0; iter < maxIterations && points.length > 3; iter++) {
      this.updateStrokePolyLineNormalsAndEdges(gpuStroke, true)
      this.updateStrokeBezierControlPoints(gpuStroke)
      this.updateStrokeControlPointVertexLocations(gpuStroke, true)

      const targetSegmentIndex = this.findMostSevereOverlappingSegmentIndex(points, lockedPoints)
      if (targetSegmentIndex === -1) {
        break
      }

      this.mergeSegmentPoints(points, targetSegmentIndex, lockedPoints)
      mergedAny = true
    }

    if (mergedAny) {
      this.recalculateStrokeTotalLengths(points)
    }
  }

  /**
   * ストローク内の各頂点の始点からの累計長（totalLength）を再計算する。
   */
  private static recalculateStrokeTotalLengths(points: GPUStrokePoint[]): void {
    if (points.length === 0) {
      return
    }
    let runningLength = points[0].totalLength
    for (let i = 1; i < points.length; i++) {
      runningLength += vec3.distance(points[i].location, points[i - 1].location)
      points[i].totalLength = runningLength
    }
  }

  /**
   * 頂点統合後に始点・終点の端セグメントが重なっている場合に限り、
   * 端点（P_0, P_{N-1}）の座標・幅・不透明度を保ったまま隣接頂点（P_1, P_{N-2}）を各最大1回だけ吸収削除する。
   * 距離が maxDistance 以下の近接重なりのみを対象とし、反復ループを行わないことで連鎖的な軌道崩壊を防ぐ。
   */
  static collapseOverlappingEndpointAdjacentPoints(
    gpuStroke: GPULineStroke,
    maxDistance: float = this.DEFAULT_ENDPOINT_COLLAPSE_MAX_DISTANCE
  ): void {
    const points = gpuStroke.points
    if (maxDistance <= 0.0 || points.length < 3) {
      return
    }

    const sides: readonly ('start' | 'end')[] = ['start', 'end']
    let collapsedAny = false
    let needsGeometryUpdate = true

    for (const side of sides) {
      if (points.length < 3) {
        break
      }

      if (needsGeometryUpdate) {
        this.updateStrokePolyLineNormalsAndEdges(gpuStroke, true)
        this.updateStrokeBezierControlPoints(gpuStroke)
        this.updateStrokeControlPointVertexLocations(gpuStroke, true)
        needsGeometryUpdate = false
      }

      const segmentIndex = side === 'start' ? 0 : points.length - 2
      const removeIndex = side === 'start' ? 1 : points.length - 2
      const segDistance = vec3.distance(points[segmentIndex].location, points[segmentIndex + 1].location)

      if (
        segDistance <= maxDistance &&
        this.evaluateSegmentOverlapSeverity(points[segmentIndex], points[segmentIndex + 1]) > 0.0
      ) {
        points.splice(removeIndex, 1)
        collapsedAny = true
        needsGeometryUpdate = true
      }
    }

    if (collapsedAny) {
      this.recalculateStrokeTotalLengths(points)
    }
  }

  /**
   * 頂点統合後もポリゴン重なりが残存するセグメントを独立した2頂点ストロークへ分割し、
   * 残りの重なりがない区間は連続した曲線ストロークとして維持する。
   * 分割による端点の法線再計算で隣接セグメントに新たな重なりが生じた場合も解消されるまで反復する。
   */
  static splitRemainingOverlappingSegments(
    gpuStroke: GPULineStroke,
    clonePoint: (src: GPUStrokePoint) => GPUStrokePoint
  ): GPULineStroke[] {
    const completed: GPULineStroke[] = []
    const queue: GPULineStroke[] = [gpuStroke]

    while (queue.length > 0) {
      const target = queue.shift()!
      const points = target.points

      if (points.length <= 2) {
        completed.push(target)
        continue
      }

      this.updateStrokePolyLineNormalsAndEdges(target, true)
      this.updateStrokeBezierControlPoints(target)
      this.updateStrokeControlPointVertexLocations(target, true)

      const segmentCount = points.length - 1
      const isOverlapping = new Array<boolean>(segmentCount)
      let hasOverlap = false
      for (let k = 0; k < segmentCount; k++) {
        const overlapping = this.evaluateSegmentOverlapSeverity(points[k], points[k + 1]) > 0.0
        isOverlapping[k] = overlapping
        if (overlapping) {
          hasOverlap = true
        }
      }

      if (!hasOverlap) {
        completed.push(target)
        continue
      }

      const splitPieces: GPULineStroke[] = []
      let currentStroke = target.cloneWithBaseData()
      currentStroke.points.push(points[0])

      for (let k = 0; k < segmentCount; k++) {
        const pEnd = points[k + 1]
        if (isOverlapping[k]) {
          if (currentStroke.points.length >= 2) {
            splitPieces.push(currentStroke)
          }

          const isolatedSegment = target.cloneWithBaseData()
          isolatedSegment.points.push(
            currentStroke.points.length === 1 ? currentStroke.points[0] : clonePoint(points[k]),
            pEnd
          )
          splitPieces.push(isolatedSegment)

          currentStroke = target.cloneWithBaseData()
          currentStroke.points.push(clonePoint(pEnd))
        } else {
          currentStroke.points.push(pEnd)
        }
      }

      if (currentStroke.points.length >= 2) {
        splitPieces.push(currentStroke)
      }

      // 分割によって新たに端点となった頂点の法線変化で重なりが生じる場合があるため、
      // 3頂点以上のピースは先頭順を保ったまま再評価キューへ戻す
      for (let i = splitPieces.length - 1; i >= 0; i--) {
        queue.unshift(splitPieces[i])
      }
    }

    return completed
  }

  /**
   * 2. ベジエ曲線の制御点の計算
   */
  static calculateBezierStrokeControlPoints(
    buffer: GPUGeometryBuffer,
    _isLoopingEnabled = false,
    startStrokeIndex = 0
  ): void {
    const vertexBuffer = <GPULineStrokeVertexBuffer>buffer

    for (let i = startStrokeIndex; i < vertexBuffer.strokes.length; i++) {
      this.updateStrokeBezierControlPoints(vertexBuffer.strokes[i])
    }
  }

  /**
   * 1本のストロークに含まれる各頂点のセグメントローカル行列およびベジエ制御点座標を計算・更新する。
   */
  static updateStrokeBezierControlPoints(gpuStroke: GPULineStroke): void {
    const gpuPoints = gpuStroke.points

    // 点のローカル行列の計算
    for (let index = 0; index < gpuPoints.length - 1; index++) {
      const gpuPoint = gpuPoints[index]
      const gpuPointNext = gpuPoints[index + 1]
      Bezier.calculateSegmentMat(gpuPoint.pointMat, gpuPoint.location, gpuPointNext.location)
      mat4.invert(gpuPoint.invMat, gpuPoint.pointMat)
    }

    if (gpuStroke.isJoinedToNextStroke() && gpuStroke.nextStroke != null) {
      const gpuPoint = gpuStroke.lastPoint
      const gpuPointNext = gpuStroke.nextStroke.firstPoint
      Bezier.calculateSegmentMat(gpuPoint.pointMat, gpuPoint.location, gpuPointNext.location)
      mat4.invert(gpuPoint.invMat, gpuPoint.pointMat)
    }

    // 制御点の位置を計算
    for (let index = 0; index < gpuPoints.length; index++) {
      const gpuPoint = gpuPoints[index]

      let gpuPointPrev: GPUStrokePoint
      let gpuPointNext: GPUStrokePoint

      if (index == 0) {
        if (gpuStroke.isJoinedFromPreviousStroke() && gpuStroke.previousStroke != null) {
          gpuPointNext = gpuPoints[index + 1]
          gpuPointPrev = gpuStroke.previousStroke.lastPoint
        } else {
          continue
        }
      } else if (index == gpuPoints.length - 1) {
        if (gpuStroke.isJoinedToNextStroke() && gpuStroke.nextStroke != null) {
          gpuPointNext = gpuStroke.nextStroke.firstPoint
          gpuPointPrev = gpuPoints[index - 1]
        } else {
          continue
        }
      } else {
        gpuPointNext = gpuPoints[index + 1]
        gpuPointPrev = gpuPoints[index - 1]
      }

      this.calculateControlPoint(
        gpuPoint.controlPointCF.loc,
        gpuPoint.controlPointCB.loc,
        gpuPoint.direction,
        gpuPoint.location,
        gpuPointPrev.location,
        gpuPointNext.location
      )

      this.calculateControlPoint(
        gpuPoint.controlPointLF.loc,
        gpuPoint.controlPointLB.loc,
        gpuPoint.direction,
        gpuPoint.edgePointL.loc,
        gpuPointPrev.edgePointL.loc,
        gpuPointNext.edgePointL.loc
      )

      this.calculateControlPoint(
        gpuPoint.controlPointRF.loc,
        gpuPoint.controlPointRB.loc,
        gpuPoint.direction,
        gpuPoint.edgePointR.loc,
        gpuPointPrev.edgePointR.loc,
        gpuPointNext.edgePointR.loc
      )
    }

    // 最初と最後の点の制御点の位置の調整
    if (gpuPoints.length == 2) {
      const direction = this.direction
      const controlPointStrength = this.CONTROL_POINT_STRENGTH_FOR_SMOOTH

      // 最初の点
      {
        const gpuPoint = gpuPoints[0]
        const gpuPointTo = gpuPoints[1]
        vec3.scale(direction, vec3.subtract(direction, gpuPointTo.location, gpuPoint.location), controlPointStrength)
        vec3.add(gpuPoint.controlPointCF.loc, gpuPoint.location, direction)
        vec3.add(gpuPoint.controlPointLF.loc, gpuPoint.edgePointL.loc, direction)
        vec3.add(gpuPoint.controlPointRF.loc, gpuPoint.edgePointR.loc, direction)
      }

      // 最後の点
      {
        const gpuPoint = gpuPoints[1]
        const gpuPointTo = gpuPoints[0]
        vec3.scale(direction, vec3.subtract(direction, gpuPointTo.location, gpuPoint.location), controlPointStrength)
        vec3.add(gpuPoint.controlPointCB.loc, gpuPoint.location, direction)
        vec3.add(gpuPoint.controlPointLB.loc, gpuPoint.edgePointL.loc, direction)
        vec3.add(gpuPoint.controlPointRB.loc, gpuPoint.edgePointR.loc, direction)
      }
    } else if (gpuPoints.length > 2) {
      // 最初の点
      if (!gpuStroke.isJoinedFromPreviousStroke()) {
        // １つ次の点の正方向の制御点と対称にする
        const gpuPoint = gpuPoints[0]
        const gpuPointNext = gpuPoints[1]

        this.calculateMirroredEndpoints(
          gpuPoint.controlPointCF.loc,
          null,
          gpuPointNext.controlPointCB.loc,
          gpuPoint.location,
          gpuPoint.location,
          gpuPoint.radius,
          gpuPointNext.location,
          gpuPointNext.location,
          gpuPointNext.controlPointCB.loc,
          gpuPoint.pointMat,
          gpuPoint.invMat,
          this.CONTROL_POINT_STRENGTH_FOR_SMOOTH
        )

        this.calculateMirroredEndpoints(
          gpuPoint.controlPointLF.loc,
          gpuPoint.edgePointL.loc,
          gpuPointNext.controlPointLB.loc,
          gpuPoint.location,
          gpuPoint.edgePointL.loc,
          gpuPoint.radius,
          gpuPointNext.location,
          gpuPointNext.edgePointL.loc,
          gpuPointNext.controlPointLB.loc,
          gpuPoint.pointMat,
          gpuPoint.invMat,
          this.CONTROL_POINT_STRENGTH_FOR_SMOOTH
        )

        this.calculateMirroredEndpoints(
          gpuPoint.controlPointRF.loc,
          gpuPoint.edgePointR.loc,
          gpuPointNext.controlPointRB.loc,
          gpuPoint.location,
          gpuPoint.edgePointR.loc,
          gpuPoint.radius,
          gpuPointNext.location,
          gpuPointNext.edgePointR.loc,
          gpuPointNext.controlPointRB.loc,
          gpuPoint.pointMat,
          gpuPoint.invMat,
          this.CONTROL_POINT_STRENGTH_FOR_SMOOTH
        )
      }

      // 最後の点
      if (!gpuStroke.isJoinedToNextStroke()) {
        // １つ前の点の負方向の制御点と対称にする
        const point = gpuPoints[gpuPoints.length - 1]
        const pointNext = gpuPoints[gpuPoints.length - 2]

        this.calculateMirroredEndpoints(
          point.controlPointCB.loc,
          null,
          pointNext.controlPointCF.loc,
          point.location,
          point.location,
          point.radius,
          pointNext.location,
          pointNext.location,
          pointNext.controlPointCF.loc,
          pointNext.pointMat,
          pointNext.invMat,
          this.CONTROL_POINT_STRENGTH_FOR_SMOOTH
        )

        this.calculateMirroredEndpoints(
          point.controlPointLB.loc,
          point.edgePointL.loc,
          pointNext.controlPointLF.loc,
          point.location,
          point.edgePointL.loc,
          point.radius,
          pointNext.location,
          pointNext.edgePointL.loc,
          pointNext.controlPointLF.loc,
          pointNext.pointMat,
          pointNext.invMat,
          this.CONTROL_POINT_STRENGTH_FOR_SMOOTH
        )

        this.calculateMirroredEndpoints(
          point.controlPointRB.loc,
          point.edgePointR.loc,
          pointNext.controlPointRF.loc,
          point.location,
          point.edgePointR.loc,
          point.radius,
          pointNext.location,
          pointNext.edgePointR.loc,
          pointNext.controlPointRF.loc,
          pointNext.pointMat,
          pointNext.invMat,
          this.CONTROL_POINT_STRENGTH_FOR_SMOOTH
        )
      }
    }
  }

  protected static calculateControlPoint(
    resultF: Vec3,
    resultB: Vec3,
    direction: Vec3,
    edgePoint: Vec3,
    prevEdgePoint: Vec3,
    nextEdgePoint: Vec3
  ): void {
    const controlPointStrength = this.CONTROL_POINT_STRENGTH_FOR_SMOOTH // セグメントの長さを二つの制御点のベクトルと何もない部分で三分割するようにしている。制御点のベクトルは交差しないようがよい（たぶん）ため。

    const distanceF = vec3.distance(nextEdgePoint, edgePoint)
    vec3.scale(this.controlPointVec, direction, distanceF * controlPointStrength)
    vec3.add(resultF, edgePoint, this.controlPointVec)

    const distanceB = vec3.distance(prevEdgePoint, edgePoint)
    vec3.scale(this.controlPointVec, direction, -distanceB * controlPointStrength)
    vec3.add(resultB, edgePoint, this.controlPointVec)
  }

  protected static calculateMirroredEndpoints(
    result_controlPoint: Vec3 | null,
    result_edgePoint: Vec3 | null,
    result_controlPointTo: Vec3,
    centerPointFrom: Vec3,
    edgePointFrom: Vec3,
    radiusFrom: float,
    centerPointTo: Vec3,
    edgePointTo: Vec3,
    controlPointTo: Vec3,
    pointMat: Mat4,
    invMat: Mat4,
    controlPointLengthRatio: float
  ): void {
    if (result_edgePoint != null) {
      // セグメントのローカル空間で水平方向に対称となるようFromエッジ点の位置を計算する。
      // エッジ点は中心点から伸びる点であるため、中心点を中心に水平方向に反転させる。
      // ベクトル演算的に表現すると Fromエッジ点 = (Toエッジ点 - To中心点) * -1 + From中心点 のようになる。
      // ただし垂直方向は反転しない。

      vec3.transformMat4(this.relative_centerTo, centerPointTo, invMat)
      vec3.transformMat4(this.relative_centerFrom, centerPointFrom, invMat)
      vec3.transformMat4(this.relativeVecA, edgePointTo, invMat)

      vec3.subtract(this.relativeVecB, this.relativeVecA, this.relative_centerTo) // Toエッジ点の相対位置を計算
      const length = vec3.length(this.relativeVecB)
      if (length > 0) {
        vec3.scale(this.relativeVecB, this.relativeVecB, radiusFrom / length) // Toエッジ点の相対位置をFrom点の半径にスケールしている
      } else {
        vec3.set(this.relativeVecB, 0.0, 0.0, 0.0)
      }

      this.relativeVecB[0] = this.relativeVecB[0] * -1 + this.relative_centerFrom[0]
      this.relativeVecB[1] = this.relativeVecB[1] + this.relative_centerFrom[1]
      this.relativeVecB[2] = 0.0
      vec3.transformMat4(result_edgePoint, this.relativeVecB, pointMat)
    }

    // この上の処理でエッジ点が再計算されるため、上の処理と下の処理の順序を入れ替えてはいけない。

    if (result_controlPoint != null) {
      // セグメントのローカル空間で水平方向に対称となるようFrom制御点の位置を計算する。
      // 制御点はエッジ点（中心線の制御点を計算するときは中心点）から伸びる点であるため、エッジ点を中心に水平方向に反転させる。
      // ベクトル演算的に表現すると From制御点 = (To制御点 - Toエッジ点) * -1 + Fromエッジ点 のようになる。
      // ただし垂直方向は反転しない。

      const edge_distance = vec3.distance(edgePointFrom, edgePointTo)

      // To側の制御点の修正（エッジ点が再計算されるため、エッジ点から制御点へのベクトルの長さを修正する必要がある）
      vec3.subtract(this.controlPointVec, controlPointTo, edgePointTo)
      vec3.normalize(this.controlPointVec, this.controlPointVec)
      vec3.scale(this.controlPointVec, this.controlPointVec, edge_distance * controlPointLengthRatio)
      vec3.add(result_controlPointTo, this.controlPointVec, edgePointTo)

      // From側の制御点の修正
      Bezier.calculateCotrolPointForEndpointSegment(
        result_controlPoint,
        edgePointFrom,
        edgePointTo,
        controlPointTo,
        pointMat,
        invMat,
        controlPointLengthRatio
      )
    }
  }

  /**
   * 3. ベジエ曲線を囲むポリゴンのうち制御点のポリゴン頂点座標の計算
   */
  static calculateControlPointVertexLocations(
    buffer: GPUGeometryBuffer,
    _isLoopingEnabled = false,
    startStrokeIndex = 0
  ): void {
    const vertexBuffer = <GPULineStrokeVertexBuffer>buffer
    const enableMitigation = vertexBuffer.enableSharpCornerMitigation ?? true

    for (let i = startStrokeIndex; i < vertexBuffer.strokes.length; i++) {
      this.updateStrokeControlPointVertexLocations(vertexBuffer.strokes[i], enableMitigation)
    }
  }

  /**
   * 1本のストロークに含まれる各頂点の補助頂点座標（controlPointVertexLF/LB/RF/RB）を計算・更新する。
   */
  static updateStrokeControlPointVertexLocations(gpuStroke: GPULineStroke, enableMitigation: boolean): void {
    const gpuPoints = gpuStroke.points

    for (let index = 0; index < gpuPoints.length; index++) {
      const gpuPoint = gpuStroke.points[index]

      // ループを考慮して頂点を取得
      let gpuPointPrev: GPUStrokePoint | null = null
      let gpuPointNext: GPUStrokePoint | null = null

      if (index == 0) {
        gpuPointNext = gpuPoints[index + 1]
        if (gpuStroke.isJoinedFromPreviousStroke() && gpuStroke.previousStroke != null) {
          gpuPointPrev = gpuStroke.previousStroke.lastPoint
        }
      } else if (index == gpuPoints.length - 1) {
        if (gpuStroke.isJoinedToNextStroke() && gpuStroke.nextStroke != null) {
          gpuPointNext = gpuStroke.nextStroke.firstPoint
        }
        gpuPointPrev = gpuPoints[index - 1]
      } else {
        gpuPointNext = gpuPoints[index + 1]
        gpuPointPrev = gpuPoints[index - 1]
      }

      // 前方向への制御点のポリゴン座標を計算
      if (gpuPointNext != null) {
        this.calculateControlPointVertexLocation(
          gpuPoint.controlPointVertexLF.loc,
          gpuPoint.edgePointL.loc,
          gpuPoint.controlPointLF.loc,
          gpuPointNext.edgePointL.loc,
          gpuPointNext.controlPointLB.loc,
          1.0
        )

        this.calculateControlPointVertexLocation(
          gpuPoint.controlPointVertexRF.loc,
          gpuPoint.edgePointR.loc,
          gpuPoint.controlPointRF.loc,
          gpuPointNext.edgePointR.loc,
          gpuPointNext.controlPointRB.loc,
          -1.0
        )
      }

      // 後方向への制御点の位置を計算
      if (gpuPointPrev != null) {
        this.calculateControlPointVertexLocation(
          gpuPoint.controlPointVertexLB.loc,
          gpuPoint.edgePointL.loc,
          gpuPoint.controlPointLB.loc,
          gpuPointPrev.edgePointL.loc,
          gpuPointPrev.controlPointLF.loc,
          -1.0
        )

        this.calculateControlPointVertexLocation(
          gpuPoint.controlPointVertexRB.loc,
          gpuPoint.edgePointR.loc,
          gpuPoint.controlPointRB.loc,
          gpuPointPrev.edgePointR.loc,
          gpuPointPrev.controlPointRF.loc,
          1.0
        )
      }

      // 内側ピボット頂点の場合は補助頂点座標をエッジ点（ピボット）へ一致させる
      if (enableMitigation) {
        if (gpuPoint.isLeftInnerPivot) {
          vec3.copy(gpuPoint.controlPointVertexLF.loc, gpuPoint.edgePointL.loc)
          vec3.copy(gpuPoint.controlPointVertexLB.loc, gpuPoint.edgePointL.loc)
        }
        if (gpuPoint.isRightInnerPivot) {
          vec3.copy(gpuPoint.controlPointVertexRF.loc, gpuPoint.edgePointR.loc)
          vec3.copy(gpuPoint.controlPointVertexRB.loc, gpuPoint.edgePointR.loc)
        }
      }
    }
  }

  // ポリゴンを凸形状に保つためのエッジ部分の制御点のポリゴン座標の修正
  protected static calculateControlPointVertexLocation(
    result_controlPoint: Vec3,
    edgePointFrom: Vec3,
    controlPointFrom: Vec3,
    edgePointTo: Vec3,
    _controlPointTo: Vec3,
    flipY: float
  ): void {
    // 制御点の座標をそのままポリゴン座標にしてしまうと、制御点がストロークの半径より内側にある場合に
    // ポリゴンが欠けるため、それを修正したポリゴン座標を計算する。

    // セグメントのエッジ部分のローカル座標系
    Bezier.calculateSegmentMat(this.tempMat, edgePointFrom, edgePointTo)
    mat4.invert(this.invMat, this.tempMat)

    // 手前側のエッジ点と制御点のローカル座標
    vec3.transformMat4(this.relativeVecB, controlPointFrom, this.invMat)

    if (this.relativeVecB[1] * flipY < 0.0) {
      const edge_distance = vec3.distance(edgePointFrom, edgePointTo)

      result_controlPoint[0] = this.relativeVecB[0]
      result_controlPoint[1] = edge_distance * 0.1 * flipY
      result_controlPoint[2] = 0.0
      vec3.transformMat4(result_controlPoint, result_controlPoint, this.tempMat)
    } else {
      vec3.copy(result_controlPoint, controlPointFrom)
    }
  }

  /**
   * 4A. ポリライン頂点バッファデータの計算
   */
  static calculateBufferData_PolyLine(buffer: GPUGeometryBuffer): void {
    const vertexBuffer = <GPULineStrokeVertexBuffer>buffer
    const data = vertexBuffer.vertexBufferHolder.floatArray
    let offset = 0

    for (const line of vertexBuffer.strokes) {
      for (let index = 0; index < line.points.length - 1; index++) {
        const gpuPoint = line.points[index]
        const gpuPointNext = line.points[index + 1]

        if (gpuPoint.isEndPoint) {
          continue
        }

        for (const map of this.solidLinePolygonMap) {
          let cur_point: GPUStrokePoint
          if (map.cur == 1) {
            cur_point = gpuPoint
          } else {
            cur_point = gpuPointNext
          }

          let loc: Vec3
          if (map.loc == 1) {
            loc = cur_point.location
          } else if (map.loc == 2) {
            loc = cur_point.edgePointL.loc
          } else {
            loc = cur_point.edgePointR.loc
          }

          data[offset++] = loc[0]
          data[offset++] = loc[1]
        }
      }
    }

    vertexBuffer.usedDataArraySize = offset
  }

  /**
   * 4B. ベジエ曲線頂点・インデックスバッファデータの計算
   */
  static calculateBufferData_BezierLine(
    buffer: GPULineStrokeVertexBuffer,
    _isLoopingEnabled = false,
    startStrokeIndex = 0
  ): void {
    const vertexBuffer = <GPULineStrokeVertexBuffer>buffer
    if (startStrokeIndex === 0) {
      buffer.vertexBufferHolder.currentOffet = 0
      buffer.indexBufferHolder.currentOffet = 0
      buffer.indexBufferHolder.currentIndex = 0
    }

    for (let i = startStrokeIndex; i < vertexBuffer.strokes.length; i++) {
      const gpuStroke = vertexBuffer.strokes[i]
      const gpuPoints = gpuStroke.points

      if (!gpuStroke.isJoinedFromPreviousStroke()) {
        const gpuPoint = gpuPoints[0]
        const gpuPointNext = gpuPoints[1]
        this.calculateBufferData_addBezierCapPoints(buffer, gpuPoint, gpuPointNext, gpuStroke, true)
      }

      for (let index = 0; index < gpuPoints.length; index++) {
        let gpuPoint: GPUStrokePoint
        let gpuPointNext: GPUStrokePoint

        if (index == gpuPoints.length - 1) {
          if (gpuStroke.isJoinedToNextStroke() && gpuStroke.nextStroke != null) {
            gpuPoint = gpuPoints[index]
            gpuPointNext = gpuStroke.nextStroke.firstPoint
          } else {
            break
          }
        } else {
          gpuPoint = gpuPoints[index]
          gpuPointNext = gpuPoints[index + 1]
        }

        this.calculateBufferData_addSegmentBezierPoints(buffer, gpuPoint, gpuPointNext, gpuStroke)
      }

      if (!gpuStroke.isJoinedToNextStroke()) {
        const gpuPoint = gpuPoints[gpuPoints.length - 2]
        const gpuPointNext = gpuPoints[gpuPoints.length - 1]
        this.calculateBufferData_addBezierCapPoints(buffer, gpuPoint, gpuPointNext, gpuStroke, false)
      }
    }

    vertexBuffer.usedDataArraySize = buffer.vertexBufferHolder.currentOffet
  }

  protected static calculateBufferData_addSegmentBezierPoints(
    buffer: GPULineStrokeVertexBuffer,
    gpuPoint: GPUStrokePoint,
    gpuPointNext: GPUStrokePoint,
    gpuStroke: GPULineStroke
  ): void {
    gpuPoint.clearBufferIndex()
    gpuPointNext.clearBufferIndex()

    const enableMitigation = buffer.enableSharpCornerMitigation ?? true

    for (const map of this.bezierPolygonMap) {
      let cur_point: GPUStrokePoint
      if (map.cur == 1) {
        cur_point = gpuPoint
      } else {
        cur_point = gpuPointNext
      }

      let subPoint = cur_point.polygonVertexPoints[map.loc - 1]
      if (enableMitigation) {
        if (cur_point.isLeftInnerPivot && (map.loc === 3 || map.loc === 4)) {
          subPoint = cur_point.edgePointL
        } else if (cur_point.isRightInnerPivot && (map.loc === 6 || map.loc === 7)) {
          subPoint = cur_point.edgePointR
        }
      }
      const loc = subPoint.loc

      let normal_target: Vec3 | null = null
      if (map.loc >= 2 && map.loc <= 4) {
        normal_target = vec3.add(
          this.normal_target,
          loc,
          vec3.subtract(this.direction, cur_point.edgePointL.loc, cur_point.location)
        )
      } else if (map.loc >= 5 && map.loc <= 7) {
        normal_target = vec3.add(
          this.normal_target,
          loc,
          vec3.subtract(this.direction, cur_point.edgePointR.loc, cur_point.location)
        )
      }

      this.calculateBufferData_AddBezierPoint(
        buffer,
        subPoint,
        normal_target,
        gpuPoint,
        gpuPointNext,
        gpuPoint.radius,
        gpuPointNext.radius,
        gpuPoint.alpha,
        gpuPointNext.alpha,
        gpuStroke,
        gpuPoint.seedLocation
      )
    }
  }

  protected static calculateBufferData_addBezierCapPoints(
    buffer: GPULineStrokeVertexBuffer,
    gpuPoint: GPUStrokePoint,
    gpuPointNext: GPUStrokePoint,
    gpuStroke: GPULineStroke,
    isTopCap: boolean
  ): void {
    const capPoint = isTopCap ? gpuPoint : gpuPointNext

    // 左のエッジ点へのベクトルを９０度回転してキャップの正方形のカドの位置を計算
    const direction = isTopCap ? 1.0 : -1.0
    const capTopRelativeX = -(capPoint.edgePointL.loc[1] - capPoint.location[1]) * direction
    const capTopRelativeY = (capPoint.edgePointL.loc[0] - capPoint.location[0]) * direction

    const leftTopX = capPoint.edgePointL.loc[0] + capTopRelativeX
    const leftTopY = capPoint.edgePointL.loc[1] + capTopRelativeY
    const rightTopX = capPoint.edgePointR.loc[0] + capTopRelativeX
    const rightTopY = capPoint.edgePointR.loc[1] + capTopRelativeY

    const leftBottomX = capPoint.edgePointL.loc[0]
    const leftBottomY = capPoint.edgePointL.loc[1]
    const rightBottomX = capPoint.edgePointR.loc[0]
    const rightBottomY = capPoint.edgePointR.loc[1]

    const radius = capPoint.radius
    const alpha = capPoint.alpha
    const seedLocation = capPoint.seedLocation

    vec3.set(this.cap_subPoint1.loc, leftTopX, leftTopY, 0.0)
    vec3.set(this.cap_subPoint2.loc, leftBottomX, leftBottomY, 0.0)
    vec3.set(this.cap_subPoint3.loc, rightBottomX, rightBottomY, 0.0)
    vec3.set(this.cap_subPoint4.loc, rightTopX, rightTopY, 0.0)

    this.cap_subPoint1.index = -1
    this.cap_subPoint2.index = -1
    this.cap_subPoint3.index = -1
    this.cap_subPoint4.index = -1

    // 1つめのポリゴン
    let point = this.cap_subPoint1
    vec3.add(this.normal_target, point.loc, vec3.subtract(this.direction, point.loc, capPoint.location))
    this.calculateBufferData_AddBezierPoint(
      buffer,
      point,
      this.normal_target,
      gpuPoint,
      gpuPointNext,
      radius,
      radius,
      alpha,
      alpha,
      gpuStroke,
      seedLocation
    )

    point = this.cap_subPoint2
    vec3.add(this.normal_target, point.loc, vec3.subtract(this.direction, capPoint.edgePointL.loc, capPoint.location))
    this.calculateBufferData_AddBezierPoint(
      buffer,
      point,
      this.normal_target,
      gpuPoint,
      gpuPointNext,
      radius,
      radius,
      alpha,
      alpha,
      gpuStroke,
      seedLocation
    )

    point = this.cap_subPoint3
    vec3.add(this.normal_target, point.loc, vec3.subtract(this.direction, capPoint.edgePointR.loc, capPoint.location))
    this.calculateBufferData_AddBezierPoint(
      buffer,
      point,
      this.normal_target,
      gpuPoint,
      gpuPointNext,
      radius,
      radius,
      alpha,
      alpha,
      gpuStroke,
      seedLocation
    )

    // 2つめのポリゴン
    point = this.cap_subPoint3
    vec3.add(this.normal_target, point.loc, vec3.subtract(this.direction, capPoint.edgePointR.loc, capPoint.location))
    this.calculateBufferData_AddBezierPoint(
      buffer,
      point,
      this.normal_target,
      gpuPoint,
      gpuPointNext,
      radius,
      radius,
      alpha,
      alpha,
      gpuStroke,
      seedLocation
    )

    point = this.cap_subPoint4
    vec3.add(this.normal_target, point.loc, vec3.subtract(this.direction, point.loc, capPoint.location))
    this.calculateBufferData_AddBezierPoint(
      buffer,
      point,
      this.normal_target,
      gpuPoint,
      gpuPointNext,
      radius,
      radius,
      alpha,
      alpha,
      gpuStroke,
      seedLocation
    )

    point = this.cap_subPoint1
    vec3.add(this.normal_target, point.loc, vec3.subtract(this.direction, point.loc, capPoint.location))
    this.calculateBufferData_AddBezierPoint(
      buffer,
      point,
      this.normal_target,
      gpuPoint,
      gpuPointNext,
      radius,
      radius,
      alpha,
      alpha,
      gpuStroke,
      seedLocation
    )
  }

  protected static calculateBufferData_AddBezierPoint(
    buffer: GPULineStrokeVertexBuffer,
    subPoint: GPUStrokeSubPoint,
    normal_target: Vec3 | null,
    gpuPoint: GPUStrokePoint,
    gpuPointNext: GPUStrokePoint,
    radiusFrom: float,
    radiusTo: float,
    alphaFrom: float,
    alphaTo: float,
    gpuStroke: GPULineStroke,
    seedLocation: Vec3
  ): void {
    if (subPoint.index != -1) {
      buffer.indexBufferHolder.writeIndex(subPoint.index)
      return
    } else {
      subPoint.index = buffer.indexBufferHolder.currentIndex
      buffer.indexBufferHolder.currentIndex++
      buffer.indexBufferHolder.writeIndex(subPoint.index)
    }

    const fatten_scale = this.POLYGON_FATTEN_SCALE
    const loc = subPoint.loc
    const data = buffer.vertexBufferHolder.floatArray
    let offset = buffer.vertexBufferHolder.currentOffet

    // 頂点位置 vec2
    data[offset++] = loc[0]
    data[offset++] = loc[1]

    // 太らせる用の法線 vec2
    if (normal_target != null) {
      vec3.subtract(this.normal, normal_target, loc)
      vec3.normalize(this.normal, this.normal)
      vec3.scale(this.normal, this.normal, fatten_scale)
    } else {
      vec3.set(this.normal, 0.0, 0.0, 0.0)
    }
    data[offset++] = this.normal[0]
    data[offset++] = this.normal[1]

    // ローカル座標 vec3 (x, y, t)
    vec3.transformMat4(this.relativeVecA, loc, gpuPoint.invMat)
    data[offset++] = this.relativeVecA[0]
    data[offset++] = this.relativeVecA[1]

    const segmentLength = vec3.distance(gpuPoint.location, gpuPointNext.location)
    data[offset++] = this.relativeVecA[0] / segmentLength

    // 太らせた分をセグメントローカル座標に反映するためのローカル法線 vec2
    if (normal_target != null) {
      vec3.transformMat4(this.relativeVecB, normal_target, gpuPoint.invMat)
      vec3.subtract(this.relativeVecB, this.relativeVecB, this.relativeVecA)
      vec3.normalize(this.relativeVecB, this.relativeVecB)
      vec3.scale(this.localNormal, this.relativeVecB, fatten_scale)
    } else {
      vec3.set(this.localNormal, 0.0, 0.0, 0.0)
    }
    data[offset++] = this.localNormal[0]
    data[offset++] = this.localNormal[1]

    // ストローク中の全長位置、最大幅、終点側アルファ vec4(from, to, maxRadius, colorAlphaTo)
    data[offset++] = gpuPoint.totalLength
    data[offset++] = gpuPointNext.totalLength
    data[offset++] = gpuStroke.maxRadius * this.MAX_SMUDGE_RADIUS_RATIO
    data[offset++] = gpuStroke.color[3] * alphaTo

    // ベジエ頂点１ vec2
    vec3.transformMat4(this.relativeVecA, gpuPoint.location, gpuPoint.invMat)
    data[offset++] = this.relativeVecA[0]
    data[offset++] = this.relativeVecA[1]

    // ベジエ制御点１ vec2
    vec3.transformMat4(this.relativeVecA, gpuPoint.controlPointCF.loc, gpuPoint.invMat)
    data[offset++] = this.relativeVecA[0]
    data[offset++] = this.relativeVecA[1]

    // ベジエ制御点２ vec2
    vec3.transformMat4(this.relativeVecA, gpuPointNext.controlPointCB.loc, gpuPoint.invMat)
    data[offset++] = this.relativeVecA[0]
    data[offset++] = this.relativeVecA[1]

    // ベジエ頂点２ vec2
    vec3.transformMat4(this.relativeVecA, gpuPointNext.location, gpuPoint.invMat)
    data[offset++] = this.relativeVecA[0]
    data[offset++] = this.relativeVecA[1]

    // 太さ vec2 (from, to)
    data[offset++] = radiusFrom
    data[offset++] = radiusTo

    // ぼかし vec2 (from, to)
    data[offset++] = gpuPoint.smudgeRadius
    data[offset++] = gpuPointNext.smudgeRadius

    // 色 vec4 (a には始点側アルファ colorAlphaFrom を格納)
    data[offset++] = gpuStroke.color[0]
    data[offset++] = gpuStroke.color[1]
    data[offset++] = gpuStroke.color[2]
    data[offset++] = gpuStroke.color[3] * alphaFrom

    // 乱数シード float
    data[offset++] = seedLocation[0] * 2.3 + seedLocation[1] * 3.4 // 倍率に特別な意味はなくパターンが見えづらければよい

    buffer.vertexBufferHolder.currentOffet = offset
  }
}

// 既存コードのタイポ名（GPULineStokeLogic）との互換エイリアス
export { GPULineStrokeLogic as GPULineStokeLogic }
