import { float, int, Mat4, Vec3, mat4, vec3 } from './vec-mat'

export class Lists {
  static first<T>(list: T[]): T {
    if (list.length == 0) {
      throw new Error('List is empty')
    }
    return list[0]
  }

  static last<T>(list: T[]): T {
    if (list.length == 0) {
      throw new Error('List is empty')
    }
    return list[list.length - 1]
  }

  static firstOrNull<T>(list: T[]): T | null {
    return list.length > 0 ? list[0] : null
  }

  static lastOrNull<T>(list: T[]): T | null {
    return list.length > 0 ? list[list.length - 1] : null
  }

  static isSafeIndex<T>(list: T[], index: int): boolean {
    return index >= 0 && index < list.length
  }
}

export class Maths {
  static readonly HalfPI = Math.PI * 0.5
  static readonly DoublePI = Math.PI * 2.0
  static readonly Degree = Math.PI / 180.0

  static clamp(x: float, min: float, max: float): float {
    return x < min ? min : x > max ? max : x
  }

  static lerp(x: float, a: float, b: float): float {
    return a + x * (b - a)
  }

  static smoothstep(edge0: float, edge1: float, x: float): float {
    const t = Maths.clamp((x - edge0) / (edge1 - edge0), 0, 1)
    return t * t * (3 - 2 * t)
  }
}

export class Logic_Points {
  static segmentMat_DifferenceVec = vec3.create()

  static angle(fromPoint: Vec3, ToPoint: Vec3): float {
    const vx = ToPoint[0] - fromPoint[0]
    const vy = ToPoint[1] - fromPoint[1]
    return Math.atan2(vy, vx)
  }

  /** 点１→点２→点３の順に並んだ点のなす角の角度を返す。値は反時計回りを正として[-PI, PI]の範囲となる。 */
  static angleOfCorner(point1: Vec3, point2: Vec3, point3: Vec3): float {
    const ax = point3[0] - point2[0]
    const ay = point3[1] - point2[1]
    const bx = point1[0] - point2[0]
    const by = point1[1] - point2[1]

    return Math.atan2(ax * by - bx * ay, ax * bx + ay * by)
  }

  /** 点１→点２→点３の順に並んだ点の直線の状態を０としたときの角度の差を返す。値は反時計回りを正として[0, 2 * PI]の範囲となる。 */
  static directionAngleDifferenceOfCorner(point1: Vec3, point2: Vec3, point3: Vec3): float {
    const angle = Logic_Points.angleOfCorner(point1, point2, point3)
    return angle >= 0.0 ? Math.PI - angle : -Math.PI - angle
  }

  static segmentMat(result: Mat4, locationFrom: Vec3, locationTo: Vec3) {
    vec3.subtract(this.segmentMat_DifferenceVec, locationTo, locationFrom)
    vec3.normalize(this.segmentMat_DifferenceVec, this.segmentMat_DifferenceVec)
    mat4.identity(result)
    result[0] = this.segmentMat_DifferenceVec[0]
    result[1] = this.segmentMat_DifferenceVec[1]
    result[4] = -this.segmentMat_DifferenceVec[1]
    result[5] = this.segmentMat_DifferenceVec[0]
    result[12] = locationFrom[0]
    result[13] = locationFrom[1]
  }
}
