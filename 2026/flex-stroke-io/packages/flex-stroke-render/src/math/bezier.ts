import { float, Mat4, Vec3, mat4, vec3 } from './vec-mat'

export class Bezier {
  static readonly CONTROL_POINT_STRENGTH_FOR_SMOOTH = 0.33

  private static calculateSegmentMat_Direction = vec3.create()
  private static controlPointVec = vec3.create()
  private static new_controlPoint = vec3.create()

  private static relative_edgeFrom = vec3.create()
  private static relative_edgeTo = vec3.create()
  private static relative_controlPointTo = vec3.create()

  private static tempVec3 = vec3.create()

  static calculateSegmentMat(result: Mat4, locationFrom: Vec3, locationTo: Vec3) {
    vec3.subtract(this.calculateSegmentMat_Direction, locationTo, locationFrom)
    vec3.normalize(this.calculateSegmentMat_Direction, this.calculateSegmentMat_Direction)
    mat4.identity(result)
    result[0] = this.calculateSegmentMat_Direction[0]
    result[1] = this.calculateSegmentMat_Direction[1]
    result[4] = -this.calculateSegmentMat_Direction[1]
    result[5] = this.calculateSegmentMat_Direction[0]
    result[12] = locationFrom[0]
    result[13] = locationFrom[1]
  }

  static calculateControlPoint(
    result: Vec3,
    prev_Point: Vec3,
    current_Point: Vec3,
    next_Point: Vec3,
    controlPoint_length: float
  ) {
    vec3.subtract(this.tempVec3, next_Point, prev_Point)
    vec3.normalize(this.tempVec3, this.tempVec3)
    vec3.scale(this.tempVec3, this.tempVec3, controlPoint_length)
    vec3.add(result, current_Point, this.tempVec3)
  }

  static calculateCotrolPointForEndpointSegment(
    result_controlPoint: Vec3,
    pointFrom: Vec3,
    pointTo: Vec3,
    controlPointTo: Vec3,
    pointMat: Mat4,
    invMat: Mat4,
    controlPointLengthRatio: float
  ) {
    const edge_distance = vec3.distance(pointFrom, pointTo)

    vec3.transformMat4(this.relative_edgeTo, pointTo, invMat)
    vec3.transformMat4(this.relative_controlPointTo, controlPointTo, invMat)
    vec3.subtract(this.controlPointVec, this.relative_controlPointTo, this.relative_edgeTo)
    vec3.normalize(this.controlPointVec, this.controlPointVec)
    vec3.scale(this.controlPointVec, this.controlPointVec, edge_distance * controlPointLengthRatio)

    vec3.transformMat4(this.relative_edgeFrom, pointFrom, invMat)

    this.new_controlPoint[0] = this.controlPointVec[0] * -1 + this.relative_edgeFrom[0]
    this.new_controlPoint[1] = this.controlPointVec[1] + this.relative_edgeFrom[1]
    this.new_controlPoint[2] = 0.0

    vec3.transformMat4(result_controlPoint, this.new_controlPoint, pointMat)
  }
}
