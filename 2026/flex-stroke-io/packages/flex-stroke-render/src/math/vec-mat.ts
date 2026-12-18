export type int = number
export type float = number

export type Vec2 = Float32Array | number[]
export type Vec3 = Float32Array | number[]
export type Vec4 = Float32Array | number[]
export type Mat4 = Float32Array | number[]

export class vec3 {
  static create(): Float32Array {
    return new Float32Array(3)
  }

  static fromValues(x: float, y: float, z: float): Float32Array {
    const out = new Float32Array(3)
    out[0] = x
    out[1] = y
    out[2] = z
    return out
  }

  static copy(out: Vec3, a: ArrayLike<number>): Vec3 {
    out[0] = a[0]
    out[1] = a[1]
    out[2] = a[2] ?? 0.0
    return out
  }

  static set(out: Vec3, x: float, y: float, z: float): Vec3 {
    out[0] = x
    out[1] = y
    out[2] = z
    return out
  }

  static add(out: Vec3, a: ArrayLike<number>, b: ArrayLike<number>): Vec3 {
    out[0] = a[0] + b[0]
    out[1] = a[1] + b[1]
    out[2] = (a[2] ?? 0.0) + (b[2] ?? 0.0)
    return out
  }

  static subtract(out: Vec3, a: ArrayLike<number>, b: ArrayLike<number>): Vec3 {
    out[0] = a[0] - b[0]
    out[1] = a[1] - b[1]
    out[2] = (a[2] ?? 0.0) - (b[2] ?? 0.0)
    return out
  }

  static scale(out: Vec3, a: ArrayLike<number>, b: float): Vec3 {
    out[0] = a[0] * b
    out[1] = a[1] * b
    out[2] = (a[2] ?? 0.0) * b
    return out
  }

  static distance(a: ArrayLike<number>, b: ArrayLike<number>): float {
    const x = b[0] - a[0]
    const y = b[1] - a[1]
    const z = (b[2] ?? 0.0) - (a[2] ?? 0.0)
    return Math.hypot(x, y, z)
  }

  static length(a: ArrayLike<number>): float {
    const x = a[0]
    const y = a[1]
    const z = a[2] ?? 0.0
    return Math.hypot(x, y, z)
  }

  static normalize(out: Vec3, a: ArrayLike<number>): Vec3 {
    const x = a[0]
    const y = a[1]
    const z = a[2] ?? 0.0
    let len = x * x + y * y + z * z
    if (len > 0) {
      len = 1 / Math.sqrt(len)
    }
    out[0] = x * len
    out[1] = y * len
    out[2] = z * len
    return out
  }

  static lerp(out: Vec3, a: ArrayLike<number>, b: ArrayLike<number>, t: float): Vec3 {
    const ax = a[0]
    const ay = a[1]
    const az = a[2] ?? 0.0
    out[0] = ax + t * (b[0] - ax)
    out[1] = ay + t * (b[1] - ay)
    out[2] = az + t * ((b[2] ?? 0.0) - az)
    return out
  }

  static transformMat4(out: Vec3, a: ArrayLike<number>, m: ArrayLike<number>): Vec3 {
    const x = a[0]
    const y = a[1]
    const z = a[2] ?? 0.0
    let w = m[3] * x + m[7] * y + m[11] * z + m[15]
    w = w || 1.0
    out[0] = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w
    out[1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w
    out[2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) / w
    return out
  }
}

export class vec4 {
  static create(): Float32Array {
    return new Float32Array(4)
  }

  static fromValues(x: float, y: float, z: float, w: float): Float32Array {
    const out = new Float32Array(4)
    out[0] = x
    out[1] = y
    out[2] = z
    out[3] = w
    return out
  }

  static copy(out: Vec4, a: ArrayLike<number>): Vec4 {
    out[0] = a[0]
    out[1] = a[1]
    out[2] = a[2]
    out[3] = a[3]
    return out
  }

  static set(out: Vec4, x: float, y: float, z: float, w: float): Vec4 {
    out[0] = x
    out[1] = y
    out[2] = z
    out[3] = w
    return out
  }
}

export class mat4 {
  static create(): Float32Array {
    const out = new Float32Array(16)
    out[0] = 1
    out[5] = 1
    out[10] = 1
    out[15] = 1
    return out
  }

  static identity(out: Mat4): Mat4 {
    out[0] = 1
    out[1] = 0
    out[2] = 0
    out[3] = 0
    out[4] = 0
    out[5] = 1
    out[6] = 0
    out[7] = 0
    out[8] = 0
    out[9] = 0
    out[10] = 1
    out[11] = 0
    out[12] = 0
    out[13] = 0
    out[14] = 0
    out[15] = 1
    return out
  }

  static copy(out: Mat4, a: ArrayLike<number>): Mat4 {
    for (let i = 0; i < 16; i++) {
      out[i] = a[i]
    }
    return out
  }

  static invert(out: Mat4, a: ArrayLike<number>): Mat4 | null {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3]
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7]
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11]
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15]

    const b00 = a00 * a11 - a01 * a10
    const b01 = a00 * a12 - a02 * a10
    const b02 = a00 * a13 - a03 * a10
    const b03 = a01 * a12 - a02 * a11
    const b04 = a01 * a13 - a03 * a11
    const b05 = a02 * a13 - a03 * a12
    const b06 = a20 * a31 - a21 * a30
    const b07 = a20 * a32 - a22 * a30
    const b08 = a20 * a33 - a23 * a30
    const b09 = a21 * a32 - a22 * a31
    const b10 = a21 * a33 - a23 * a31
    const b11 = a22 * a33 - a23 * a32

    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06
    if (!det) {
      return null
    }
    det = 1.0 / det

    out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det
    out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det
    out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det
    out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det
    out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det
    out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det
    out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det
    out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det
    out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det
    out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det
    out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det
    out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det
    out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det
    out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det
    out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det
    out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det

    return out
  }

  static ortho(out: Mat4, left: float, right: float, bottom: float, top: float, near: float, far: float): Mat4 {
    const lr = 1 / (left - right)
    const bt = 1 / (bottom - top)
    const nf = 1 / (near - far)
    out[0] = -2 * lr
    out[1] = 0
    out[2] = 0
    out[3] = 0
    out[4] = 0
    out[5] = -2 * bt
    out[6] = 0
    out[7] = 0
    out[8] = 0
    out[9] = 0
    out[10] = 2 * nf
    out[11] = 0
    out[12] = (left + right) * lr
    out[13] = (top + bottom) * bt
    out[14] = (far + near) * nf
    out[15] = 1
    return out
  }
}
