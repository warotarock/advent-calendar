import { float, Lists, mat4, Vec3, vec3, Vec4, vec4 } from '../math'
import { StrokePointInput } from '../types'

/**
 * ポリゴン頂点や制御点の位置とバッファインデックスを保持するサブポイント
 */
export class GPUStrokeSubPoint {
  loc: Vec3 = vec3.fromValues(0.0, 0.0, 0.0)
  index = -1
}

/**
 * GPU頂点構築用のストローク頂点データ
 */
export class GPUStrokePoint {
  location: Vec3 = vec3.fromValues(0.0, 0.0, 0.0)
  radius = 1.0
  smudgeRadius = 0.0
  alpha = 1.0
  totalLength = 0.0
  seedLocation: Vec3 = vec3.fromValues(0.0, 0.0, 0.0)
  isEndPoint = false
  isLeftInnerPivot = false
  isRightInnerPivot = false

  controlPointC = new GPUStrokeSubPoint() // 中心位置のベクトルへの参照をもたせたもの

  direction = vec3.fromValues(0.0, 0.0, 0.0)
  controlPointCF = new GPUStrokeSubPoint() // 正方向への制御点の位置
  controlPointCB = new GPUStrokeSubPoint() // 逆方向への制御点の位置

  edgePointL = new GPUStrokeSubPoint() // 点の左側の頂点の位置
  controlPointLF = new GPUStrokeSubPoint() // 左側の頂点から正方向への制御点の位置
  controlPointLB = new GPUStrokeSubPoint() // 左側の頂点から負方向への制御点の位置

  edgePointR = new GPUStrokeSubPoint() // 点の右側の頂点の位置
  controlPointRF = new GPUStrokeSubPoint() // 右側の頂点から正方向への制御点の位置
  controlPointRB = new GPUStrokeSubPoint() // 右側の頂点から負方向への制御点の位置

  controlPointVertexLF = new GPUStrokeSubPoint() // 曲線を囲むように配置したポリゴンの頂点座標
  controlPointVertexLB = new GPUStrokeSubPoint()
  controlPointVertexRF = new GPUStrokeSubPoint()
  controlPointVertexRB = new GPUStrokeSubPoint()

  polygonVertexPoints: GPUStrokeSubPoint[]

  pointMat = mat4.create()
  invMat = mat4.create()

  constructor() {
    this.controlPointC.loc = this.location
    this.polygonVertexPoints = [
      this.controlPointC,
      this.edgePointL,
      this.controlPointVertexLF,
      this.controlPointVertexLB,
      this.edgePointR,
      this.controlPointVertexRF,
      this.controlPointVertexRB,
    ]
  }

  copyFrom(point: StrokePointInput, lineWidthBiasRate: float, useAdjustingLocation: boolean) {
    if (useAdjustingLocation && point.adjustingLocation != null) {
      this.location[0] = point.adjustingLocation[0]
      this.location[1] = point.adjustingLocation[1]
      const width = point.adjustingLineWidth ?? point.lineWidth
      this.radius = (width / 2) * lineWidthBiasRate
    } else {
      this.location[0] = point.location[0]
      this.location[1] = point.location[1]
      this.radius = (point.lineWidth / 2) * lineWidthBiasRate
    }
    this.smudgeRadius = point.smudgeRadius ?? 0.0
    this.alpha = point.alpha ?? 1.0
    this.totalLength = point.totalLength ?? 0.0

    this.isEndPoint = false
    this.isLeftInnerPivot = false
    this.isRightInnerPivot = false
  }

  cloneWithBaseData(seedLocation: Vec3): GPUStrokePoint {
    const new_point = new GPUStrokePoint()
    vec3.copy(new_point.location, this.location)
    new_point.radius = this.radius
    new_point.smudgeRadius = this.smudgeRadius
    new_point.alpha = this.alpha
    vec3.copy(new_point.seedLocation, seedLocation)
    new_point.totalLength = this.totalLength
    new_point.isLeftInnerPivot = false
    new_point.isRightInnerPivot = false

    return new_point
  }

  clearBufferIndex() {
    for (const point of this.polygonVertexPoints) {
      point.index = -1
    }
  }
}

/**
 * GPU頂点構築用の1本のストロークデータ
 */
export class GPULineStroke {
  points: GPUStrokePoint[] = []
  color: Vec4 = vec4.fromValues(0.0, 0.0, 0.0, 1.0)
  maxRadius: float = 0.0
  nextStroke: GPULineStroke | null = null
  previousStroke: GPULineStroke | null = null

  cloneWithBaseData(): GPULineStroke {
    const new_stroke = new GPULineStroke()
    vec4.copy(new_stroke.color, this.color)
    new_stroke.maxRadius = this.maxRadius
    return new_stroke
  }

  setNextStroke(nextStroke: GPULineStroke) {
    this.nextStroke = nextStroke
  }

  isJoinedToNextStroke(): boolean {
    return this.nextStroke != null
  }

  setPreviousStroke(previousStroke: GPULineStroke) {
    this.previousStroke = previousStroke
  }

  isJoinedFromPreviousStroke(): boolean {
    return this.previousStroke != null
  }

  get firstPoint(): GPUStrokePoint {
    return Lists.first(this.points)
  }

  get lastPoint(): GPUStrokePoint {
    return Lists.last(this.points)
  }
}
