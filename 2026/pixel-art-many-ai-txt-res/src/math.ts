// 簡易行列ライブラリ (4x4 Matrix)
export const Mat4 = {
  perspective(
    out: Float32Array,
    fovy: number,
    aspect: number,
    near: number,
    far: number
  ): Float32Array {
    const f = 1.0 / Math.tan(fovy / 2);
    const nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
  },

  lookAt(
    out: Float32Array,
    eye: readonly [number, number, number],
    target: readonly [number, number, number],
    up: readonly [number, number, number]
  ): Float32Array {
    let z0 = eye[0] - target[0];
    let z1 = eye[1] - target[1];
    let z2 = eye[2] - target[2];
    let len = 1 / Math.hypot(z0, z1, z2);
    z0 *= len;
    z1 *= len;
    z2 *= len;

    let x0 = up[1] * z2 - up[2] * z1;
    let x1 = up[2] * z0 - up[0] * z2;
    let x2 = up[0] * z1 - up[1] * z0;
    len = 1 / Math.hypot(x0, x1, x2);
    x0 *= len;
    x1 *= len;
    x2 *= len;

    const y0 = z1 * x2 - z2 * x1;
    const y1 = z2 * x0 - z0 * x2;
    const y2 = z0 * x1 - z1 * x0;

    out[0] = x0;
    out[1] = y0;
    out[2] = z0;
    out[3] = 0;
    out[4] = x1;
    out[5] = y1;
    out[6] = z1;
    out[7] = 0;
    out[8] = x2;
    out[9] = y2;
    out[10] = z2;
    out[11] = 0;
    out[12] = -(x0 * eye[0] + x1 * eye[1] + x2 * eye[2]);
    out[13] = -(y0 * eye[0] + y1 * eye[1] + y2 * eye[2]);
    out[14] = -(z0 * eye[0] + z1 * eye[1] + z2 * eye[2]);
    out[15] = 1;
    return out;
  },

  translation(
    out: Float32Array,
    v: readonly [number, number, number]
  ): Float32Array {
    out.fill(0);
    out[0] = 1;
    out[5] = 1;
    out[10] = 1;
    out[15] = 1;
    out[12] = v[0];
    out[13] = v[1];
    out[14] = v[2];
    return out;
  },

  // カメラの水平向き(yaw)に正対するY軸ビルボード変換＋スケール
  billboardY(
    out: Float32Array,
    pos: readonly [number, number, number],
    scaleX: number,
    scaleY: number,
    camYaw: number
  ): Float32Array {
    const c = Math.cos(camYaw);
    const s = Math.sin(camYaw);
    out.fill(0);
    out[0] = c * scaleX;
    out[1] = 0;
    out[2] = s * scaleX;
    out[3] = 0;

    out[4] = 0;
    out[5] = scaleY;
    out[6] = 0;
    out[7] = 0;

    out[8] = -s;
    out[9] = 0;
    out[10] = c;
    out[11] = 0;

    out[12] = pos[0];
    out[13] = pos[1];
    out[14] = pos[2];
    out[15] = 1;
    return out;
  },
};
