import { float, int } from '../math'
import { RenderImage } from './render-image'
import { RenderShader } from './render-shader'

/** WebGLレンダーの合成モードの種別 */
export enum WebGLRenderBlendMode {
  /** 通常合成（非乗算済みアルファの標準ブレンド） */
  blend = 1,
}

/**
 * WebGLレンダー
 * WebGLのラッパーであり、バッファ操作・シェーダー初期化・ブレンド設定などの共通処理を提供する。
 */
export class WebGLRender {
  private gl: WebGLRenderingContext | null = null
  private floatPrecisionText = ''
  private currentShader: RenderShader | null = null

  get context(): WebGLRenderingContext | null {
    return this.gl
  }

  isAvailable(): boolean {
    return this.gl != null
  }

  isDisabled(): boolean {
    return this.gl == null
  }

  initializeWebGL(canvas: HTMLCanvasElement, antialias: boolean): boolean {
    try {
      const option = { preserveDrawingBuffer: true, antialias: antialias }

      const gl = <WebGLRenderingContext | null>(
        canvas.getContext('webgl', option) || canvas.getContext('experimental-webgl', option)
      )

      if (gl != null) {
        this.attach(gl)
      } else {
        throw new Error('ERROR-0701:Failed to initialize WebGL.')
      }
    } catch {
      return true
    }

    return false
  }

  attach(gl: WebGLRenderingContext) {
    this.gl = gl

    const format = this.gl.getShaderPrecisionFormat(this.gl.FRAGMENT_SHADER, this.gl.HIGH_FLOAT)
    this.floatPrecisionText = format && format.precision != 0 ? 'highp' : 'mediump'

    this.resetBasicParameters()
  }

  flush() {
    this.gl?.flush()
  }

  createBuffer(): WebGLBuffer | null {
    if (this.isDisabled() || !this.gl) {
      return null
    }

    return this.gl.createBuffer()
  }

  cancelBoundingBuffer(buffer: WebGLBuffer) {
    if (!this.gl) {
      return
    }
    const gl = this.gl

    if (gl.getParameter(gl.ARRAY_BUFFER_BINDING) === buffer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, null)
    }

    if (gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING) === buffer) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null)
    }
  }

  deleteBuffer(buffer: WebGLBuffer) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    this.cancelBoundingBuffer(buffer)
    this.gl.deleteBuffer(buffer)
  }

  private setBufferData(buffer: WebGLBuffer, target: int, dataArray: Float32Array | Uint16Array, usage: GLenum) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    const gl = this.gl
    gl.bindBuffer(target, buffer)
    gl.bufferData(target, dataArray, usage)
    gl.bindBuffer(target, null)
  }

  setVertexBufferDataStatic(buffer: WebGLBuffer, dataArray: Float32Array | Uint16Array) {
    if (!this.gl) return
    this.setBufferData(buffer, this.gl.ARRAY_BUFFER, dataArray, this.gl.STATIC_DRAW)
  }

  setVertexBufferDataDynamic(buffer: WebGLBuffer, dataArray: Float32Array | Uint16Array) {
    if (!this.gl) return
    this.setBufferData(buffer, this.gl.ARRAY_BUFFER, dataArray, this.gl.DYNAMIC_DRAW)
  }

  setIndexBufferDataDynamic(buffer: WebGLBuffer, dataArray: Float32Array | Uint16Array) {
    if (!this.gl) return
    this.setBufferData(buffer, this.gl.ELEMENT_ARRAY_BUFFER, dataArray, this.gl.DYNAMIC_DRAW)
  }

  private setBufferSubData(buffer: WebGLBuffer, target: int, dataArray: Float32Array | Uint16Array) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    const gl = this.gl
    gl.bindBuffer(target, buffer)
    gl.bufferSubData(target, 0, dataArray)
    gl.bindBuffer(target, null)
  }

  setVertexBufferSubData(buffer: WebGLBuffer, dataArray: Float32Array | Uint16Array) {
    if (!this.gl) return
    this.setBufferSubData(buffer, this.gl.ARRAY_BUFFER, dataArray)
  }

  setIndexBufferSubData(buffer: WebGLBuffer, dataArray: Float32Array | Uint16Array) {
    if (!this.gl) return
    this.setBufferSubData(buffer, this.gl.ELEMENT_ARRAY_BUFFER, dataArray)
  }

  initializeTexture(image: RenderImage, width: int, height: int) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    const gl = this.gl
    const glTexture = gl.createTexture()

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.bindTexture(gl.TEXTURE_2D, glTexture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)

    gl.generateMipmap(gl.TEXTURE_2D)

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)

    gl.bindTexture(gl.TEXTURE_2D, null)

    image.texture = glTexture
    image.width = width
    image.height = height
  }

  initializeImageTexture(image: RenderImage, generateMipmap = true, premultipliedAlpha = false) {
    if (this.isDisabled() || !this.gl || !image.imageData) {
      return
    }

    if (image.isInitializedForGPU()) {
      this.releaseImageTexture(image)
    }

    const gl = this.gl
    const textureWidth = WebGLRender.getGLTextureMetricsSize(image.imageData.width)
    const textureHeight = WebGLRender.getGLTextureMetricsSize(image.imageData.height)

    const glTexture = gl.createTexture()

    gl.bindTexture(gl.TEXTURE_2D, glTexture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, textureWidth, textureHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultipliedAlpha)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image.imageData)

    if (generateMipmap) {
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    }

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)

    gl.bindTexture(gl.TEXTURE_2D, null)

    image.texture = glTexture
    image.width = image.imageData.width
    image.height = image.imageData.height
    image.textureWidth = textureWidth
    image.textureHeight = textureHeight
  }

  initializeCanvasTexture(image: RenderImage, canvas: HTMLCanvasElement, generateMipmap = true, premultipliedAlpha = false) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    if (image.isInitializedForGPU()) {
      this.releaseImageTexture(image)
    }

    const gl = this.gl
    const textureWidth = WebGLRender.getGLTextureMetricsSize(canvas.width)
    const textureHeight = WebGLRender.getGLTextureMetricsSize(canvas.height)

    const glTexture = gl.createTexture()

    gl.bindTexture(gl.TEXTURE_2D, glTexture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, textureWidth, textureHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultipliedAlpha)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas)

    if (generateMipmap) {
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    }

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)

    gl.bindTexture(gl.TEXTURE_2D, null)

    image.texture = glTexture
    image.width = canvas.width
    image.height = canvas.height
    image.textureWidth = textureWidth
    image.textureHeight = textureHeight
  }

  releaseImageTexture(image: RenderImage) {
    if (this.isDisabled() || !this.gl || image.texture == null) {
      return
    }

    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.deleteTexture(image.texture)
    image.texture = null
  }

  initializeShader(shader: RenderShader) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    const gl = this.gl
    shader.gl = gl
    shader.initializeSourceCode(this.floatPrecisionText)

    const program = gl.createProgram()
    if (!program) {
      throw new Error(`ERROR-0702:Failed to create shader program. (${shader.constructor.name})`)
    }

    const [vertexShader, vertexShaderInfo] = this.createShader(String(shader.vertexShaderSourceCode), true, gl)
    if (vertexShaderInfo != '' || !vertexShader) {
      console.error(`ERROR-0702:Shader error. (${shader.constructor.name})\n ${vertexShaderInfo}`)
      throw new Error(`ERROR-0702:Failed to create vertex shader. (${shader.constructor.name})`)
    }

    const [fragmentShader, fragmentShaderInfo] = this.createShader(shader.fragmentShaderSourceCode, false, gl)
    if (fragmentShaderInfo != '' || !fragmentShader) {
      console.error(`ERROR-0702:Shader error. (${shader.constructor.name})\n ${fragmentShaderInfo}`)
      throw new Error(`ERROR-0702:Failed to create fragment shader. (${shader.constructor.name})`)
    }

    gl.attachShader(program, vertexShader)
    gl.attachShader(program, fragmentShader)
    gl.linkProgram(program)

    if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
      shader.program = program
      shader.vertexShader = vertexShader
      shader.fragmentShader = fragmentShader

      shader.initializeAttributes()
    } else {
      throw new Error('ERROR-0702:' + gl.getProgramInfoLog(program))
    }
  }

  private createShader(glslSourceCode: string, isVertexShader: boolean, gl: WebGLRenderingContext): [WebGLShader | null, string] {
    const shader = gl.createShader(isVertexShader ? gl.VERTEX_SHADER : gl.FRAGMENT_SHADER)
    if (!shader) {
      return [null, 'Failed to allocate WebGLShader']
    }

    gl.shaderSource(shader, glslSourceCode)
    gl.compileShader(shader)

    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      return [shader, '']
    } else {
      return [shader, gl.getShaderInfoLog(shader) ?? 'Unknown compile error']
    }
  }

  releaseShader(shader: RenderShader) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    const gl = this.gl

    if (shader.program != null) {
      gl.useProgram(null)

      if (shader.vertexShader) {
        gl.detachShader(shader.program, shader.vertexShader)
        gl.deleteShader(shader.vertexShader)
        shader.vertexShader = null
      }

      if (shader.fragmentShader) {
        gl.detachShader(shader.program, shader.fragmentShader)
        gl.deleteShader(shader.fragmentShader)
        shader.fragmentShader = null
      }

      gl.deleteProgram(shader.program)
      shader.program = null
    }
  }

  setShader(shader: RenderShader) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    const gl = this.gl
    const lastShader = this.currentShader

    gl.useProgram(shader.program)
    this.currentShader = shader

    if (lastShader != null && lastShader.attribLocationList.length != this.currentShader.attribLocationList.length) {
      lastShader.disableVertexAttributes()
    }
  }

  resetBasicParameters() {
    this.setDepthTest(false)
    this.setDepthMask(false)
    this.setCulling(false)
    this.setBlendMode(WebGLRenderBlendMode.blend)
  }

  clearColorBuffer(r: float, g: float, b: float, a: float) {
    if (this.isDisabled() || !this.gl) {
      return
    }
    this.gl.clearColor(r, g, b, a)
    this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT)
  }

  setViewport(x: float, y: float, width: float, height: float) {
    if (this.isDisabled() || !this.gl) {
      return
    }
    this.gl.viewport(x, y, width, height)
  }

  setDepthTest(enable: boolean): WebGLRender {
    if (this.isDisabled() || !this.gl) {
      return this
    }
    if (enable) {
      this.gl.enable(this.gl.DEPTH_TEST)
    } else {
      this.gl.disable(this.gl.DEPTH_TEST)
    }
    return this
  }

  setDepthMask(enable: boolean) {
    if (this.isDisabled() || !this.gl) {
      return
    }
    this.gl.depthMask(enable)
  }

  setCulling(enable: boolean) {
    if (this.isDisabled() || !this.gl) {
      return
    }
    if (enable) {
      this.gl.enable(this.gl.CULL_FACE)
    } else {
      this.gl.disable(this.gl.CULL_FACE)
    }
  }

  setBlendMode(blendType: WebGLRenderBlendMode) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    const gl = this.gl
    gl.enable(gl.BLEND)

    switch (blendType) {
      case WebGLRenderBlendMode.blend:
      default:
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
        gl.blendEquation(gl.FUNC_ADD)
        break
    }
  }

  drawTriangles(triangleCount: int) {
    if (this.isDisabled() || !this.gl) {
      return
    }
    this.gl.drawArrays(this.gl.TRIANGLES, 0, triangleCount)
  }

  drawElements(indexCount: int) {
    if (this.isDisabled() || !this.gl) {
      return
    }
    this.gl.drawElements(this.gl.TRIANGLES, indexCount, this.gl.UNSIGNED_SHORT, 0)
  }

  static getGLTextureMetricsSize(originalSize: int): int {
    let textureSize = 2
    while (textureSize < originalSize) {
      textureSize *= 2
    }
    return textureSize
  }
}
