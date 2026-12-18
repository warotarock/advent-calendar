import { GPULineStrokeLogic, GPULineStrokeVertexBuffer } from './geometry'
import { Mat4 } from './math'
import {
  BezierDistanceStrokeShaderBase,
  General2024StrokeShader,
  General2025StrokeShader,
} from './shaders'
import { StrokeCollectOptions, StrokeGroupInput, StrokeRenderParams, StrokeShaderMode } from './types'
import { WebGLRender } from './webgl'

/**
 * ストローク描画エンジンを統括する高レベルレンダラークラス。
 * シェーダーのバリエーション登録・切り替え、ストロークバッファの構築・更新、描画実行を提供する。
 */
export class StrokeRenderer {
  readonly render: WebGLRender
  private shaders = new Map<StrokeShaderMode, BezierDistanceStrokeShaderBase>()
  private defaultShaderMode: StrokeShaderMode = 'General2025'

  constructor(render?: WebGLRender) {
    this.render = render ?? new WebGLRender()
    this.registerShader('General2024', new General2024StrokeShader())
    this.registerShader('General2025', new General2025StrokeShader())
  }

  /**
   * WebGLRenderingContext をアタッチし、登録済みのシェーダーを初期化する
   */
  attachGL(gl: WebGLRenderingContext) {
    this.render.attach(gl)
    for (const shader of this.shaders.values()) {
      this.render.initializeShader(shader)
    }
  }

  /**
   * シェーダーのバリエーションを追加登録する
   */
  registerShader(mode: StrokeShaderMode, shader: BezierDistanceStrokeShaderBase) {
    this.shaders.set(mode, shader)
    if (this.render.isAvailable() && !shader.isInitialized()) {
      this.render.initializeShader(shader)
    }
  }

  /**
   * 指定モードのシェーダーを取得する
   */
  getShader(mode: StrokeShaderMode = this.defaultShaderMode): BezierDistanceStrokeShaderBase {
    const shader = this.shaders.get(mode)
    if (!shader) {
      throw new Error(`Shader mode '${mode}' is not registered.`)
    }
    return shader
  }

  /**
   * 新しいストローク頂点バッファインスタンスを生成する
   */
  createVertexBuffer(): GPULineStrokeVertexBuffer {
    return new GPULineStrokeVertexBuffer()
  }

  /**
   * ストロークグループの頂点データを収集し、GPUバッファ（VBO / IBO）を構築・転送する
   */
  updateVertexBuffer(
    vertexBuffer: GPULineStrokeVertexBuffer,
    group: StrokeGroupInput,
    options?: StrokeCollectOptions,
    shaderMode: StrokeShaderMode = this.defaultShaderMode
  ) {
    const shader = this.getShader(shaderMode)
    const isLoopingEnabled = options?.isLoopingEnabled ?? false

    GPULineStrokeLogic.collectGroupPointDataToBuffer(vertexBuffer, group, options)

    const vertexCount = shader.getVertexCount(vertexBuffer.pointCount, vertexBuffer.strokes.length)
    if (vertexCount <= 0) {
      vertexBuffer.usedDataArraySize = 0
      return
    }

    vertexBuffer.allocateBuffer(vertexCount, shader.getVertexUnitSize(), vertexCount, this.render)
    shader.calculateBufferData(vertexBuffer, isLoopingEnabled)
    vertexBuffer.setContentDataStored()

    if (this.render.isAvailable()) {
      vertexBuffer.bufferData(this.render)
    }
  }

  /**
   * 既存のストローク頂点バッファの末尾に新しいストロークグループを差分追記する。
   * 既存ストロークの再計算は行わず、追加されたストローク分のみを計算して GPU バッファを更新する。
   */
  appendToVertexBuffer(
    vertexBuffer: GPULineStrokeVertexBuffer,
    group: StrokeGroupInput,
    options?: StrokeCollectOptions,
    shaderMode: StrokeShaderMode = this.defaultShaderMode
  ) {
    const shader = this.getShader(shaderMode)
    const isLoopingEnabled = options?.isLoopingEnabled ?? false

    const startStrokeIndex = GPULineStrokeLogic.collectGroupPointDataToBuffer(
      vertexBuffer,
      group,
      options,
      true
    )

    if (startStrokeIndex >= vertexBuffer.strokes.length) {
      return
    }

    const vertexCount = shader.getVertexCount(vertexBuffer.pointCount, vertexBuffer.strokes.length)
    if (vertexCount <= 0) {
      return
    }

    vertexBuffer.allocateBuffer(vertexCount, shader.getVertexUnitSize(), vertexCount, this.render, true)
    shader.calculateBufferData(vertexBuffer, isLoopingEnabled, startStrokeIndex)
    vertexBuffer.setContentDataStored()

    if (this.render.isAvailable()) {
      vertexBuffer.bufferData(this.render)
    }
  }

  /**
   * 構築済みのストローク頂点バッファを描画する
   */
  drawBuffer(
    vertexBuffer: GPULineStrokeVertexBuffer,
    projectionMatrix: Mat4,
    modelMatrix: Mat4,
    params: StrokeRenderParams,
    shaderMode: StrokeShaderMode = this.defaultShaderMode
  ) {
    if (vertexBuffer.isNull || vertexBuffer.indexBufferHolder.currentOffet <= 0) {
      return
    }

    const shader = this.getShader(shaderMode)

    if (!vertexBuffer.isBufferDataStored && this.render.isAvailable()) {
      vertexBuffer.bufferData(this.render)
    }

    this.render.setShader(shader)
    shader.setProjectionMatrix(projectionMatrix)
    shader.setModelMatrix(modelMatrix)

    if (params.nibTexture && params.surfaceTexture) {
      shader.setTextures([params.nibTexture, params.surfaceTexture])
    }

    shader.setStrokeParameters(
      params.smudgeRadius,
      params.textureScale,
      params.surfaceTextureStrength,
      params.viewScalePixelRate,
      params.globalAlpha
    )

    shader.setBuffers(vertexBuffer)
    this.render.drawElements(vertexBuffer.indexBufferHolder.currentOffet)
  }

  /**
   * 登録済みシェーダーのリソースを解放する
   */
  dispose() {
    for (const shader of this.shaders.values()) {
      this.render.releaseShader(shader)
    }
  }
}
