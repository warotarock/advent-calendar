import { int, Mat4 } from '../math'

/**
 * レンダーシェーダー
 * 3D描画のシェーダーを実装するベースクラス。
 * このクラスを継承して、頂点シェーダーとフラグメントシェーダーのソースコードを実装する。
 */
export class RenderShader {
  gl: WebGLRenderingContext | null = null

  floatPrecisionDefinitionCode = ''
  vertexShaderSourceCode = ''
  fragmentShaderSourceCode = ''

  vertexShader: WebGLShader | null = null
  fragmentShader: WebGLShader | null = null
  program: WebGLProgram | null = null

  attribLocationList: int[] = []
  vertexAttribPointerOffset = 0

  uPMatrix: WebGLUniformLocation | null = null
  uModelMatrix: WebGLUniformLocation | null = null

  isInitialized(): boolean {
    return this.gl != null
  }

  isDisabled(): boolean {
    return this.gl == null
  }

  initializeSourceCode(precisionText: string) {
    this.floatPrecisionDefinitionCode = '#ifdef GL_ES\n precision ' + precisionText + ' float;\n #endif\n'

    this.initializeVertexSourceCode()
    this.initializeFragmentSourceCode()
  }

  protected initializeVertexSourceCode() {
    // Override method
  }

  protected initializeFragmentSourceCode() {
    // Override method
  }

  initializeAttributes() {
    if (this.isDisabled()) {
      return
    }

    this.initializeAttributes_RenderShader()
  }

  initializeAttributes_RenderShader() {
    this.uPMatrix = this.getUniformLocation('uPMatrix')
    this.uModelMatrix = this.getUniformLocation('uModelMatrix')
  }

  protected getAttribLocation(name: string): int {
    if (this.isDisabled() || !this.gl || !this.program) {
      return -1
    }

    const attribLocation = this.gl.getAttribLocation(this.program, name)
    this.attribLocationList.push(attribLocation)

    return attribLocation
  }

  protected getUniformLocation(name: string): WebGLUniformLocation | null {
    if (this.isDisabled() || !this.gl || !this.program) {
      return null
    }

    return this.gl.getUniformLocation(this.program, name)
  }

  enableVertexAttributes() {
    if (this.isDisabled() || !this.gl) {
      return
    }

    for (const attribLocation of this.attribLocationList) {
      if (attribLocation >= 0) {
        this.gl.enableVertexAttribArray(attribLocation)
      }
    }
  }

  disableVertexAttributes() {
    if (this.isDisabled() || !this.gl) {
      return
    }

    for (const attribLocation of this.attribLocationList) {
      if (attribLocation >= 0) {
        this.gl.disableVertexAttribArray(attribLocation)
      }
    }
  }

  resetVertexAttribPointerOffset() {
    this.vertexAttribPointerOffset = 0
  }

  vertexAttribPointer(indx: number, size: number, type: number, stride: number) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    const gl = this.gl

    if (type == gl.FLOAT || type == gl.INT) {
      if (indx >= 0) {
        gl.vertexAttribPointer(indx, size, type, false, stride, this.vertexAttribPointerOffset)
      }
      this.vertexAttribPointerOffset += 4 * size
    }
  }

  skipVertexAttribPointer(type: number, size: number) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    const gl = this.gl

    if (type == gl.FLOAT || type == gl.INT) {
      this.vertexAttribPointerOffset += 4 * size
    }
  }

  setProjectionMatrix(matrix: Mat4) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    this.gl.uniformMatrix4fv(this.uPMatrix, false, matrix)
  }

  setModelMatrix(matrix: Mat4) {
    if (this.isDisabled() || !this.gl) {
      return
    }

    this.gl.uniformMatrix4fv(this.uModelMatrix, false, matrix)
  }
}
