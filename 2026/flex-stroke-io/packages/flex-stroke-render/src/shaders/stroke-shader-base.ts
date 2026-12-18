import { GPULineStrokeLogic, GPULineStrokeVertexBuffer } from '../geometry'
import { float, int } from '../math'
import { StrokeShaderMode } from '../types'
import { GPUGeometryBuffer, RenderImage, RenderShader } from '../webgl'
import { BEZIER_DISTANCE_VERTEX_SHADER_BODY } from './glsl-chunks'

/**
 * ストローク描画シェーダーの抽象基底クラス
 */
export class GPUStrokeShader extends RenderShader {
  getVertexUnitSize(): int {
    return -1
  }

  getVertexCount(_pointCount: int, _strokeCount: int): int {
    return -1
  }

  setTextures(_images: RenderImage[]) {}

  calculateBufferData(_buffer: GPUGeometryBuffer, _isLoopingEnabled = false, _startStrokeIndex = 0) {}

  getDrawArrayTryanglesCount(bufferSize: int): int {
    return bufferSize / this.getVertexUnitSize()
  }
}

/**
 * ベジエ曲線距離場ベースのストローク描画シェーダー共通基底クラス
 * 30 floats の頂点属性バインディングや共通 Uniform 設定を担当する
 */
export class BezierDistanceStrokeShaderBase extends GPUStrokeShader {
  protected uSmudgeRadius: WebGLUniformLocation | null = null
  protected uTextureScale: WebGLUniformLocation | null = null
  protected uSurfaceTexture_strength: WebGLUniformLocation | null = null
  protected uViewScalePixelRate: WebGLUniformLocation | null = null
  protected uGlobalAlpha: WebGLUniformLocation | null = null

  protected uTexture0: WebGLUniformLocation | null = null
  protected uTexture1: WebGLUniformLocation | null = null

  protected aPosition = -1
  protected aNormal = -1
  protected aLocalPosition = -1
  protected aLocalNormal = -1
  protected aPointParams = -1

  protected aLinePoint1 = -1
  protected aControlPoint1 = -1
  protected aLinePoint2 = -1
  protected aControlPoint2 = -1

  protected aWidth = -1
  protected aSmudgeRadius = -1
  protected aColor = -1

  protected aSeedLocation = -1

  protected shaderModeText: StrokeShaderMode = 'General2025'

  override getVertexUnitSize(): int {
    return (
      2 + // 頂点位置 vec2
      2 + // 太らせる用の法線 vec2
      3 + // ローカル座標 vec3 (x, y, t) (0.0 <= t <= 1.0)
      2 + // 太らせた分をセグメントローカル座標に反映するためのローカル法線 vec2
      4 + // ストローク中の全長位置 vec4(from, to, maxRadius, 0)
      2 + // ベジエ頂点１ vec2
      2 + // ベジエ制御点１ vec2
      2 + // ベジエ制御点２ vec2
      2 + // ベジエ頂点２ vec2
      2 + // 太さ vec2 (from, to)
      2 + // ぼかし vec2 (from, to)
      4 + // 色 vec4
      1 // 乱数シード float
    )
  }

  override getVertexCount(pointCount: int, strokeCount: int): int {
    if (pointCount <= 1) {
      return 0
    }

    // 辺の数 * (左側４ポリゴン＋右側４ポリゴン) * 3頂点 + (線端用２ポリゴン＊２)* 3頂点
    return (pointCount - 1) * (4 + 4) * 3 + strokeCount * (2 + 2) * 3
  }

  protected override initializeVertexSourceCode() {
    this.vertexShaderSourceCode = `
${this.floatPrecisionDefinitionCode}
${BEZIER_DISTANCE_VERTEX_SHADER_BODY}
`
  }

  override initializeAttributes() {
    this.initializeAttributes_RenderShader()
    this.initializeAttributes_BezierDistanceStrokeShader()
  }

  initializeAttributes_BezierDistanceStrokeShader() {
    this.uSmudgeRadius = this.getUniformLocation('uSmudgeRadius')
    this.uTextureScale = this.getUniformLocation('uTextureScale')
    this.uSurfaceTexture_strength = this.getUniformLocation('uSurfaceTexture_strength')
    this.uViewScalePixelRate = this.getUniformLocation('uViewScalePixelRate')
    this.uGlobalAlpha = this.getUniformLocation('uGlobalAlpha')

    this.uTexture0 = this.getUniformLocation('uTexture0')
    this.uTexture1 = this.getUniformLocation('uTexture1')

    this.aPosition = this.getAttribLocation('aPosition')
    this.aNormal = this.getAttribLocation('aNormal')
    this.aLocalPosition = this.getAttribLocation('aLocalPosition')
    this.aLocalNormal = this.getAttribLocation('aLocalNormal')
    this.aPointParams = this.getAttribLocation('aPointParams')

    this.aLinePoint1 = this.getAttribLocation('aLinePoint1')
    this.aControlPoint1 = this.getAttribLocation('aControlPoint1')
    this.aControlPoint2 = this.getAttribLocation('aControlPoint2')
    this.aLinePoint2 = this.getAttribLocation('aLinePoint2')

    this.aWidth = this.getAttribLocation('aWidth')
    this.aSmudgeRadius = this.getAttribLocation('aSmudgeRadius')
    this.aColor = this.getAttribLocation('aColor')

    this.aSeedLocation = this.getAttribLocation('aSeedLocation')
  }

  setBuffers(vertexBuffer: GPULineStrokeVertexBuffer) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    const gl = this.gl

    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer.vertexBufferHolder.glBuffer)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, vertexBuffer.indexBufferHolder.glBuffer)

    this.enableVertexAttributes()
    this.resetVertexAttribPointerOffset()

    const vertexDataStride = 4 * this.getVertexUnitSize()

    this.vertexAttribPointer(this.aPosition, 2, gl.FLOAT, vertexDataStride)
    this.vertexAttribPointer(this.aNormal, 2, gl.FLOAT, vertexDataStride)
    this.vertexAttribPointer(this.aLocalPosition, 3, gl.FLOAT, vertexDataStride)
    this.vertexAttribPointer(this.aLocalNormal, 2, gl.FLOAT, vertexDataStride)
    this.vertexAttribPointer(this.aPointParams, 4, gl.FLOAT, vertexDataStride)

    this.vertexAttribPointer(this.aLinePoint1, 2, gl.FLOAT, vertexDataStride)
    this.vertexAttribPointer(this.aControlPoint1, 2, gl.FLOAT, vertexDataStride)
    this.vertexAttribPointer(this.aControlPoint2, 2, gl.FLOAT, vertexDataStride)
    this.vertexAttribPointer(this.aLinePoint2, 2, gl.FLOAT, vertexDataStride)

    this.vertexAttribPointer(this.aWidth, 2, gl.FLOAT, vertexDataStride)
    this.vertexAttribPointer(this.aSmudgeRadius, 2, gl.FLOAT, vertexDataStride)
    this.vertexAttribPointer(this.aColor, 4, gl.FLOAT, vertexDataStride)

    this.vertexAttribPointer(this.aSeedLocation, 1, gl.FLOAT, vertexDataStride)
  }

  override setTextures(images: RenderImage[]) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    const gl = this.gl

    if (images[0]) {
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, images[0].texture)
    }

    if (images[1]) {
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, images[1].texture)
    }

    gl.uniform1i(this.uTexture0, 0)
    gl.uniform1i(this.uTexture1, 1)
  }

  setStrokeParameters(
    smudgeRadius: float,
    textureScale: float,
    surfaceTexture_strength: float,
    viewScalePixelRate: float,
    globalAlpha: float
  ) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    const gl = this.gl

    gl.uniform1f(this.uSmudgeRadius, smudgeRadius)
    gl.uniform1f(this.uTextureScale, textureScale)
    gl.uniform1f(this.uSurfaceTexture_strength, surfaceTexture_strength)
    gl.uniform1f(this.uViewScalePixelRate, viewScalePixelRate)
    gl.uniform1f(this.uGlobalAlpha, globalAlpha)
  }

  override calculateBufferData(buffer: GPUGeometryBuffer, isLoopingEnabled = false, startStrokeIndex = 0) {
    GPULineStrokeLogic.calculatePolyLineControlPoints(buffer, isLoopingEnabled, startStrokeIndex)
    GPULineStrokeLogic.calculateBezierStrokeControlPoints(buffer, isLoopingEnabled, startStrokeIndex)
    GPULineStrokeLogic.calculateControlPointVertexLocations(buffer, isLoopingEnabled, startStrokeIndex)

    GPULineStrokeLogic.calculateBufferData_BezierLine(
      <GPULineStrokeVertexBuffer>buffer,
      isLoopingEnabled,
      startStrokeIndex
    )
  }
}
