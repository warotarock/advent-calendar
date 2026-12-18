import React, { useEffect, useRef } from 'react'
import { EditableStrokePoint } from './stroke-json'

export interface WireframeOverlayData {
  /** 三角形リスト [x0, y0, x1, y1, x2, y2, ...] */
  triangles: number[]
  /** 内側ピボット頂点座標リスト */
  innerPivots?: { x: number; y: number }[]
  /** 分割されたストローク数 */
  strokeCount?: number
}

export interface CanvasRulerOverlayProps {
  /** キャンバスの横幅 (px) */
  width: number
  /** キャンバスの縦幅 (px) */
  height: number
  /** ストロークの頂点配列 */
  points: EditableStrokePoint[]
  /** 現在選択されている頂点のインデックス */
  selectedPointIndex: number
  /** 頂点マーカーおよびガイドラインを表示するかどうか */
  showHandles?: boolean
  /** GPUメッシュのワイヤーフレーム表示データ */
  wireframeData?: WireframeOverlayData | null
  /** 頂点が選択されたときのコールバック */
  onSelectPoint: (index: number) => void
  /** 頂点がドラッグ移動されたときのコールバック */
  onMovePoint: (index: number, x: number, y: number) => void
}

const HIT_RADIUS = 14

/**
 * WebGLキャンバスの上に重ねて表示する Canvas 2D オーバーレイ。
 * ワイヤーフレーム描画およびポインタイベントによる頂点選択・ドラッグ移動を担当する。
 */
export const CanvasRulerOverlay: React.FC<CanvasRulerOverlayProps> = ({
  width,
  height,
  points,
  selectedPointIndex,
  showHandles = true,
  wireframeData = null,
  onSelectPoint,
  onMovePoint,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const draggingIndexRef = useRef<number | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, width, height)

    // 0. ワイヤーフレーム（GPU三角形メッシュ）の描画
    if (wireframeData && wireframeData.triangles.length >= 6) {
      ctx.save()
      const tris = wireframeData.triangles
      ctx.fillStyle = 'rgba(14, 165, 233, 0.08)'
      ctx.strokeStyle = 'rgba(2, 132, 199, 0.65)'
      ctx.lineWidth = 1.0

      for (let i = 0; i <= tris.length - 6; i += 6) {
        const x0 = tris[i]
        const y0 = tris[i + 1]
        const x1 = tris[i + 2]
        const y1 = tris[i + 3]
        const x2 = tris[i + 4]
        const y2 = tris[i + 5]

        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }

      if (wireframeData.innerPivots && wireframeData.innerPivots.length > 0) {
        for (const piv of wireframeData.innerPivots) {
          ctx.beginPath()
          ctx.arc(piv.x, piv.y, 4.5, 0, Math.PI * 2)
          ctx.fillStyle = '#f59e0b'
          ctx.fill()
          ctx.lineWidth = 1.5
          ctx.strokeStyle = '#ffffff'
          ctx.stroke()
        }
      }
      ctx.restore()
    }

    // 1. 頂点間の補助ポリラインと頂点マーカーの描画（ルーラーの下になるよう先に描画）
    if (showHandles && points.length > 0) {
      ctx.save()

      // 制御ポリライン（破線）
      ctx.beginPath()
      ctx.setLineDash([4, 4])
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.55)'
      ctx.lineWidth = 1.25
      ctx.moveTo(points[0].x, points[0].y)
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y)
      }
      ctx.stroke()
      ctx.setLineDash([])

      // 各頂点のハンドル
      points.forEach((pt, idx) => {
        const isSelected = idx === selectedPointIndex

        // 選択中の頂点には半径プレビュー円を薄く表示
        if (isSelected) {
          ctx.beginPath()
          ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2)
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)'
          ctx.lineWidth = 1.25
          ctx.stroke()
        }

        // 外枠リング
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, isSelected ? 7.5 : 5.5, 0, Math.PI * 2)
        ctx.fillStyle = isSelected ? '#ef4444' : '#ffffff'
        ctx.fill()
        ctx.lineWidth = 2
        ctx.strokeStyle = isSelected ? '#ffffff' : '#2563eb'
        ctx.stroke()

        // 選択時はさらに外側にフォーカスリングを描画
        if (isSelected) {
          ctx.beginPath()
          ctx.arc(pt.x, pt.y, 11, 0, Math.PI * 2)
          ctx.strokeStyle = '#ef4444'
          ctx.lineWidth = 1.5
          ctx.stroke()
        }

        // 頂点番号ラベル
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'bottom'
        const label = `P${idx}`
        const labelX = pt.x + 10
        const labelY = pt.y - 8

        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
        ctx.fillRect(labelX - 2, labelY - 12, 20, 14)
        ctx.fillStyle = isSelected ? '#dc2626' : '#1e3a8a'
        ctx.fillText(label, labelX, labelY)
      })

      ctx.restore()
    }
  }, [width, height, points, selectedPointIndex, showHandles, wireframeData])

  const getPointerLocalCoords = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect()
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = getPointerLocalCoords(e)

    // 最も近い頂点を探す
    let closestIdx = -1
    let minDist = HIT_RADIUS

    for (let i = 0; i < points.length; i++) {
      const dist = Math.hypot(points[i].x - x, points[i].y - y)
      if (dist <= minDist) {
        minDist = dist
        closestIdx = i
      }
    }

    if (closestIdx !== -1) {
      onSelectPoint(closestIdx)
      draggingIndexRef.current = closestIdx
      e.currentTarget.setPointerCapture(e.pointerId)
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const draggingIdx = draggingIndexRef.current
    if (draggingIdx === null) return

    const { x, y } = getPointerLocalCoords(e)
    const clampedX = Math.max(0, Math.min(width, Math.round(x)))
    const clampedY = Math.max(0, Math.min(height, Math.round(y)))

    onMovePoint(draggingIdx, clampedX, clampedY)
  }

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingIndexRef.current !== null) {
      draggingIndexRef.current = null
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    }
  }

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="canvas-ruler-overlay"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
    />
  )
}
