import { GPUGeometryBuffer } from '../webgl'
import { GPULineStroke, GPUStrokePoint } from './gpu-stroke-data'

/**
 * Undo 用の頂点バッファ状態スナップショット
 */
export interface StrokeBufferSnapshot {
  strokeCount: number
  pointCount: number
  totalLength: number
  usedDataArraySize: number
  vertexOffset: number
  indexOffset: number
  indexCurrent: number
}

/**
 * ストローク描画用の頂点・インデックスバッファ管理クラス
 */
export class GPULineStrokeVertexBuffer extends GPUGeometryBuffer {
  pointCount = 0
  recyclePoints: GPUStrokePoint[] = []
  usedDataArraySize = 0

  strokes: GPULineStroke[] = []
  totalLength = 0.0
  enableSharpCornerMitigation = true

  resetStrokes() {
    this.strokes = []
    this.totalLength = 0.0
  }

  /**
   * 現在のバッファ状態（オフセット・ストローク数等）のスナップショットを取得する
   */
  createSnapshot(): StrokeBufferSnapshot {
    return {
      strokeCount: this.strokes.length,
      pointCount: this.pointCount,
      totalLength: this.totalLength,
      usedDataArraySize: this.usedDataArraySize,
      vertexOffset: this.vertexBufferHolder.currentOffet,
      indexOffset: this.indexBufferHolder.currentOffet,
      indexCurrent: this.indexBufferHolder.currentIndex,
    }
  }

  /**
   * スナップショット時点までバッファの有効描画範囲を巻き戻す（再計算なし）
   */
  restoreSnapshot(snapshot: StrokeBufferSnapshot) {
    this.strokes.length = snapshot.strokeCount
    this.pointCount = snapshot.pointCount
    this.totalLength = snapshot.totalLength
    this.usedDataArraySize = snapshot.usedDataArraySize
    this.vertexBufferHolder.currentOffet = snapshot.vertexOffset
    this.indexBufferHolder.currentOffet = snapshot.indexOffset
    this.indexBufferHolder.currentIndex = snapshot.indexCurrent
  }

  /**
   * バッファ内容をすべてクリアする（GPU バッファ自体は再利用のために保持）
   */
  clear() {
    this.resetStrokes()
    this.pointCount = 0
    this.usedDataArraySize = 0
    this.vertexBufferHolder.currentOffet = 0
    this.indexBufferHolder.currentOffet = 0
    this.indexBufferHolder.currentIndex = 0
  }
}
