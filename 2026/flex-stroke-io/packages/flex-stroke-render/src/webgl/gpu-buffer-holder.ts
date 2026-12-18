import { int } from '../math'
import { WebGLRender } from './gl-context'

/** GPUバッファホルダー種類 */
export enum GPUBufferHolderType {
  none,
  vertexBuffer,
  indexBuffer,
}

/**
 * GPUバッファホルダー
 * GPUバッファのホルダーオブジェクト。
 * バッファを利用する処理ではバッファを直接保持せず、このホルダーオブジェクトを保持する。
 * バッファが更新されてもバッファを利用する側の参照を更新する必要はない。
 */
export class GPUBufferHolder {
  type = GPUBufferHolderType.none
  glBuffer: WebGLBuffer | null = null
  floatArray: Float32Array = new Float32Array(0)
  uintArray: Uint16Array = new Uint16Array(0)
  bufferSize = 0
  lastStored_bufferSize = 0
  vertexBufferUnitPageSize = 256 * 128
  currentOffet = 0
  currentIndex = 0

  constructor(type: GPUBufferHolderType) {
    this.type = type
  }

  isInitialized(): boolean {
    return this.glBuffer != null
  }

  allocateBuffer(elementCount: int, unitSize: int, render: WebGLRender, preserveData = false) {
    const actualBufferSize = elementCount * unitSize
    const bufferSize = (Math.floor(actualBufferSize / this.vertexBufferUnitPageSize) + 1) * this.vertexBufferUnitPageSize

    const needsCreateBuffer = !this.isInitialized()
    const needsCreateDataArray = needsCreateBuffer || bufferSize > this.bufferSize

    if (needsCreateBuffer) {
      this.glBuffer = render.createBuffer()
      this.lastStored_bufferSize = 0
    }

    if (needsCreateDataArray) {
      if (this.type == GPUBufferHolderType.vertexBuffer) {
        const nextArray = new Float32Array(bufferSize)
        if (preserveData && this.floatArray.length > 0) {
          const copyLen = Math.min(this.floatArray.length, nextArray.length)
          nextArray.set(this.floatArray.subarray(0, copyLen))
        }
        this.floatArray = nextArray
      } else if (this.type == GPUBufferHolderType.indexBuffer) {
        const nextArray = new Uint16Array(bufferSize)
        if (preserveData && this.uintArray.length > 0) {
          const copyLen = Math.min(this.uintArray.length, nextArray.length)
          nextArray.set(this.uintArray.subarray(0, copyLen))
        }
        this.uintArray = nextArray
      }
      this.bufferSize = bufferSize
    }
  }

  freeBuffer(render: WebGLRender) {
    if (this.glBuffer == null) {
      return
    }

    render.deleteBuffer(this.glBuffer)
    this.glBuffer = null
  }

  bufferData(render: WebGLRender) {
    if (this.glBuffer == null) {
      return
    }

    if (this.bufferSize != this.lastStored_bufferSize) {
      if (this.type == GPUBufferHolderType.vertexBuffer) {
        render.setVertexBufferDataDynamic(this.glBuffer, this.floatArray)
      } else if (this.type == GPUBufferHolderType.indexBuffer) {
        render.setIndexBufferDataDynamic(this.glBuffer, this.uintArray)
      }
      this.lastStored_bufferSize = this.bufferSize
    } else {
      if (this.type == GPUBufferHolderType.vertexBuffer) {
        render.setVertexBufferSubData(this.glBuffer, this.floatArray)
      } else if (this.type == GPUBufferHolderType.indexBuffer) {
        render.setIndexBufferSubData(this.glBuffer, this.uintArray)
      }
    }
  }

  writeIndex(index: int) {
    this.uintArray[this.currentOffet] = index
    this.currentOffet++
  }
}

/**
 * GPUジオメトリバッファ
 * WebGLの頂点バッファおよびインデックスバッファを統一した方法で扱うためのベースクラス。
 */
export class GPUGeometryBuffer {
  vertexBufferHolder = new GPUBufferHolder(GPUBufferHolderType.vertexBuffer)
  indexBufferHolder = new GPUBufferHolder(GPUBufferHolderType.indexBuffer)
  isContentDataStored = false
  isBufferDataStored = false
  isRegistered = false

  /** バッファが空である場合trueを返す。 */
  get isNull(): boolean {
    return false
  }

  /** バッファが初期化されている場合trueを返す。 */
  isInitialized(): boolean {
    return this.vertexBufferHolder.isInitialized()
  }

  /** バッファがバッファストアに登録されていることを示すフラグをOnにする。 */
  setRegistered() {
    this.isRegistered = true
  }

  /** GPU頂点などのデータが収集済みであることを示すフラグをOnにする。 */
  setContentDataStored() {
    this.isContentDataStored = true
  }

  /** 頂点データなどのデータがバッファに書き込み済みであることを示すフラグをOnにする。 */
  setBufferDataStored() {
    this.isBufferDataStored = true
  }

  /** 頂点データなどのデータがバッファに書き込み済みであることを示すフラグをOFFにする。 */
  unsetStored() {
    this.isContentDataStored = false
    this.isBufferDataStored = false
  }

  /** 頂点バッファとインデックスバッファの確保を行う。 */
  allocateBuffer(
    vertexElementCount: int,
    vertexUnitSize: int,
    indexElementCount: int,
    render: WebGLRender,
    preserveData = false
  ) {
    this.allocateVertexBuffer(vertexElementCount, vertexUnitSize, render, preserveData)
    this.allocateIndexBuffer(indexElementCount, render, preserveData)
  }

  /** 頂点バッファの確保を行う。 */
  allocateVertexBuffer(vertexElementCount: int, vertexUnitSize: int, render: WebGLRender, preserveData = false) {
    this.vertexBufferHolder.allocateBuffer(vertexElementCount, vertexUnitSize, render, preserveData)
  }

  /** インデックスバッファの確保を行う。 */
  allocateIndexBuffer(indexElementCount: int, render: WebGLRender, preserveData = false) {
    this.indexBufferHolder.allocateBuffer(indexElementCount, 2, render, preserveData)
  }

  /** WebGLバッファの開放を行う。 */
  freeBuffer(render: WebGLRender) {
    this.vertexBufferHolder.freeBuffer(render)
    this.indexBufferHolder.freeBuffer(render)

    this.unsetStored()
  }

  /** 確保済みのWebGLバッファに現在の頂点バッファとインデックスバッファの内容を書き込む。 */
  bufferData(render: WebGLRender) {
    if (this.vertexBufferHolder.isInitialized()) {
      this.vertexBufferHolder.bufferData(render)
    }

    if (this.indexBufferHolder.isInitialized()) {
      this.indexBufferHolder.bufferData(render)
    }

    this.setBufferDataStored()
  }
}

/** GPUジオメトリバッファが空であることを意味するNullオブジェクト用クラス */
export class GPUGeometryBufferOfNull extends GPUGeometryBuffer {
  override get isNull(): boolean {
    return true
  }

  override isInitialized(): boolean {
    return false
  }

  override setBufferDataStored() {}

  override unsetStored() {}
}
