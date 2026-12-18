import React, { useEffect, useRef } from 'react'

/**
 * キャンバス全面にグリッド線（20px / 100px）および 100px 単位の目盛り数字を描画する
 */
export function drawCanvasGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  const gridSize = 20
  const majorGridSize = 100

  ctx.save()

  // マイナーグリッド線
  ctx.strokeStyle = '#f1f5f9'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = gridSize; x < width; x += gridSize) {
    ctx.moveTo(x + 0.5, 0)
    ctx.lineTo(x + 0.5, height)
  }
  for (let y = gridSize; y < height; y += gridSize) {
    ctx.moveTo(0, y + 0.5)
    ctx.lineTo(width, y + 0.5)
  }
  ctx.stroke()

  // メジャーグリッド線
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = majorGridSize; x < width; x += majorGridSize) {
    ctx.moveTo(x + 0.5, 0)
    ctx.lineTo(x + 0.5, height)
  }
  for (let y = majorGridSize; y < height; y += majorGridSize) {
    ctx.moveTo(0, y + 0.5)
    ctx.lineTo(width, y + 0.5)
  }
  ctx.stroke()

  // 目盛りテキスト
  ctx.font = '9px monospace'
  ctx.fillStyle = '#94a3b8'
  for (let x = majorGridSize; x < width; x += majorGridSize) {
    ctx.fillText(`${x}`, x + 3, 11)
  }
  for (let y = majorGridSize; y < height; y += majorGridSize) {
    ctx.fillText(`${y}`, 3, y - 2)
  }

  ctx.restore()
}

export interface ViewportTransform {
  panX: number
  panY: number
  scale: number
  rotation: number
}

export interface CanvasGridBackgroundProps {
  width: number
  height: number
  viewport?: ViewportTransform
}

/**
 * ビューポート変換が適用された状態で無限グリッドを描画する
 */
function drawTransformedGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  vp: ViewportTransform
): void {
  const gridSize = 20
  const majorGridSize = 100
  const { panX, panY, scale, rotation } = vp
  const cos = Math.cos(-rotation)
  const sin = Math.sin(-rotation)
  const invScale = 1 / Math.max(scale, 0.05)

  // スクリーン4隅をワールド座標に逆変換して描画範囲を求める
  const corners = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ]
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity

  for (const [sx, sy] of corners) {
    const dx = sx - panX
    const dy = sy - panY
    const wx = (dx * cos - dy * sin) * invScale
    const wy = (dx * sin + dy * cos) * invScale
    if (wx < minX) minX = wx
    if (wx > maxX) maxX = wx
    if (wy < minY) minY = wy
    if (wy > maxY) maxY = wy
  }

  const startX = Math.floor(minX / gridSize) * gridSize
  const endX = Math.ceil(maxX / gridSize) * gridSize
  const startY = Math.floor(minY / gridSize) * gridSize
  const endY = Math.ceil(maxY / gridSize) * gridSize

  ctx.save()
  ctx.translate(panX, panY)
  ctx.rotate(rotation)
  ctx.scale(scale, scale)

  // マイナーグリッド線
  ctx.strokeStyle = '#f1f5f9'
  ctx.lineWidth = invScale
  ctx.beginPath()
  for (let x = startX; x <= endX; x += gridSize) {
    ctx.moveTo(x, startY)
    ctx.lineTo(x, endY)
  }
  for (let y = startY; y <= endY; y += gridSize) {
    ctx.moveTo(startX, y)
    ctx.lineTo(endX, y)
  }
  ctx.stroke()

  // メジャーグリッド線
  const majorStartX = Math.floor(minX / majorGridSize) * majorGridSize
  const majorStartY = Math.floor(minY / majorGridSize) * majorGridSize
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = invScale
  ctx.beginPath()
  for (let x = majorStartX; x <= endX; x += majorGridSize) {
    ctx.moveTo(x, startY)
    ctx.lineTo(x, endY)
  }
  for (let y = majorStartY; y <= endY; y += majorGridSize) {
    ctx.moveTo(startX, y)
    ctx.lineTo(endX, y)
  }
  ctx.stroke()

  // 原点軸の強調
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = 1.5 * invScale
  ctx.beginPath()
  ctx.moveTo(0, startY)
  ctx.lineTo(0, endY)
  ctx.moveTo(startX, 0)
  ctx.lineTo(endX, 0)
  ctx.stroke()

  ctx.restore()
}

/**
 * WebGL キャンバスの背面に配置するグリッド・目盛り背景コンポーネント
 */
export const CanvasGridBackground: React.FC<CanvasGridBackgroundProps> = ({
  width,
  height,
  viewport,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr
      canvas.height = height * dpr
    }

    ctx.save()
    ctx.scale(dpr, dpr)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    if (viewport) {
      drawTransformedGrid(ctx, width, height, viewport)
    } else {
      drawCanvasGrid(ctx, width, height)
    }
    ctx.restore()
  }, [width, height, viewport])

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    />
  )
}
