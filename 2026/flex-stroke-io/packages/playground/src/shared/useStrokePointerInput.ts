import React, { useCallback, useEffect, useRef, useState } from 'react'
import { PointerRawPoint } from 'flex-stroke-input'
import { ViewportTransform } from './canvas-grid'

const MIN_VIEWPORT_SCALE = 0.2
const MAX_VIEWPORT_SCALE = 50.0

const DEFAULT_VIEWPORT: ViewportTransform = {
  panX: 0,
  panY: 0,
  scale: 1,
  rotation: 0,
}

export function screenToWorldPoint(
  sx: number,
  sy: number,
  vp: ViewportTransform
): { x: number; y: number } {
  const dx = sx - vp.panX
  const dy = sy - vp.panY
  const cos = Math.cos(-vp.rotation)
  const sin = Math.sin(-vp.rotation)
  const invScale = 1 / Math.max(vp.scale, 0.05)
  return {
    x: (dx * cos - dy * sin) * invScale,
    y: (dx * sin + dy * cos) * invScale,
  }
}

export function worldToScreenPoint(
  wx: number,
  wy: number,
  vp: ViewportTransform
): { x: number; y: number } {
  const cos = Math.cos(vp.rotation) * vp.scale
  const sin = Math.sin(vp.rotation) * vp.scale
  return {
    x: wx * cos - wy * sin + vp.panX,
    y: wx * sin + wy * cos + vp.panY,
  }
}

export interface UseStrokePointerInputOptions {
  canvasWidth: number
  canvasHeight: number
  viewport?: ViewportTransform
  enableViewportGestures?: boolean
  onViewportChange?: React.Dispatch<React.SetStateAction<ViewportTransform>>
  moveThreshold?: number
  nonPenPressure?: number
  onHoverPoint?: (point: PointerRawPoint) => void
  onStrokeStart: (initialPoints: PointerRawPoint[]) => void
  onStrokeMove: (newPoints: PointerRawPoint[]) => void
  onStrokeEnd: () => void
  onStrokeCancel?: () => void
}

/**
 * キャンバスのポインタ入力（描画）とオプションのビューポート操作（パン・ズーム・回転）を一元管理する共通フック。
 * - pointerId の排他追跡により、マルチポインタ／パーム混入を防止
 * - e.buttons チェックおよび lostpointercapture 監視により、ストローク終了漏れ（線繋ぎバグ）を防止
 * - getCoalescedEvents() による高解像度ポインタ点列の取得に対応
 */
export function useStrokePointerInput(options: UseStrokePointerInputOptions) {
  const {
    canvasWidth,
    canvasHeight,
    viewport = DEFAULT_VIEWPORT,
    enableViewportGestures = false,
    onViewportChange,
    moveThreshold = 0,
    nonPenPressure = 0.8,
    onHoverPoint,
    onStrokeStart,
    onStrokeMove,
    onStrokeEnd,
    onStrokeCancel,
  } = options

  const viewportRef = useRef<ViewportTransform>(viewport)
  useEffect(() => {
    viewportRef.current = viewport
  }, [viewport])

  const moveThresholdRef = useRef<number>(moveThreshold)
  useEffect(() => {
    moveThresholdRef.current = moveThreshold
  }, [moveThreshold])

  const callbacksRef = useRef({
    onHoverPoint,
    onStrokeStart,
    onStrokeMove,
    onStrokeEnd,
    onStrokeCancel,
    onViewportChange,
  })
  useEffect(() => {
    callbacksRef.current = {
      onHoverPoint,
      onStrokeStart,
      onStrokeMove,
      onStrokeEnd,
      onStrokeCancel,
      onViewportChange,
    }
  }, [onHoverPoint, onStrokeStart, onStrokeMove, onStrokeEnd, onStrokeCancel, onViewportChange])

  const [isSpacePressed, setIsSpacePressed] = useState(false)
  const isSpacePressedRef = useRef(false)

  const drawingPointerIdRef = useRef<number | null>(null)
  const lastRecordedWorldRef = useRef<{ x: number; y: number } | null>(null)
  const mousePanModeRef = useRef<'none' | 'pan' | 'rotate'>('none')
  const mousePanPointerIdRef = useRef<number | null>(null)
  const lastMousePosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const activeTouchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())

  useEffect(() => {
    if (!enableViewportGestures) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        isSpacePressedRef.current = true
        setIsSpacePressed(true)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpacePressedRef.current = false
        setIsSpacePressed(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [enableViewportGestures])

  const getLocalCoords = useCallback(
    (clientX: number, clientY: number, el: HTMLCanvasElement) => {
      const rect = el.getBoundingClientRect()
      return {
        x: ((clientX - rect.left) / rect.width) * canvasWidth,
        y: ((clientY - rect.top) / rect.height) * canvasHeight,
      }
    },
    [canvasWidth, canvasHeight]
  )

  const toRawPoint = useCallback(
    (
      clientX: number,
      clientY: number,
      pressure: number,
      buttons: number,
      timeStamp: number,
      tiltX: number,
      tiltY: number,
      pointerType: string,
      el: HTMLCanvasElement
    ): PointerRawPoint => {
      const local = getLocalCoords(clientX, clientY, el)
      const world = screenToWorldPoint(local.x, local.y, viewportRef.current)
      const resolvedPressure =
        pointerType === 'pen'
          ? Math.max(0.05, pressure)
          : buttons
            ? nonPenPressure
            : 0
      return {
        x: world.x,
        y: world.y,
        pressure: resolvedPressure,
        timestamp: timeStamp,
        tiltX,
        tiltY,
        pointerType: (pointerType as 'mouse' | 'pen' | 'touch') || 'mouse',
      }
    },
    [getLocalCoords, nonPenPressure]
  )

  const extractCoalescedPoints = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>): PointerRawPoint[] => {
      const el = e.currentTarget
      const nativeEvent = e.nativeEvent
      const pts: PointerRawPoint[] = []
      if (nativeEvent.getCoalescedEvents) {
        const events = nativeEvent.getCoalescedEvents()
        for (const cev of events) {
          pts.push(
            toRawPoint(
              cev.clientX,
              cev.clientY,
              cev.pressure,
              cev.buttons,
              cev.timeStamp,
              cev.tiltX,
              cev.tiltY,
              cev.pointerType,
              el
            )
          )
        }
      }
      if (pts.length === 0) {
        pts.push(
          toRawPoint(
            e.clientX,
            e.clientY,
            e.pressure,
            e.buttons,
            e.timeStamp,
            e.tiltX,
            e.tiltY,
            e.pointerType,
            el
          )
        )
      }
      return pts
    },
    [toRawPoint]
  )

  const finishDrawing = useCallback((isCancel = false) => {
    if (drawingPointerIdRef.current === null) return
    drawingPointerIdRef.current = null
    lastRecordedWorldRef.current = null
    if (isCancel && callbacksRef.current.onStrokeCancel) {
      callbacksRef.current.onStrokeCancel()
    } else {
      callbacksRef.current.onStrokeEnd()
    }
  }, [])

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const el = e.currentTarget
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        // ignore capture errors
      }

      const pos = getLocalCoords(e.clientX, e.clientY, el)

      if (enableViewportGestures && e.pointerType === 'touch') {
        activeTouchPointersRef.current.set(e.pointerId, pos)
        if (activeTouchPointersRef.current.size >= 2) {
          finishDrawing(true)
          return
        }
      }

      if (e.pointerType === 'mouse') {
        if (enableViewportGestures) {
          if (e.button === 1 || (e.button === 0 && isSpacePressedRef.current)) {
            mousePanModeRef.current = 'pan'
            mousePanPointerIdRef.current = e.pointerId
            lastMousePosRef.current = pos
            return
          }
          if (e.button === 2) {
            mousePanModeRef.current = 'rotate'
            mousePanPointerIdRef.current = e.pointerId
            lastMousePosRef.current = pos
            return
          }
        }
        if (e.button !== 0) return
      }

      // 既に別ポインタが描画中だった場合は先に確定してから新規開始する
      if (drawingPointerIdRef.current !== null) {
        finishDrawing(false)
      }

      const initialPoints = extractCoalescedPoints(e)
      if (initialPoints.length === 0) return

      drawingPointerIdRef.current = e.pointerId
      const last = initialPoints[initialPoints.length - 1]
      lastRecordedWorldRef.current = { x: last.x, y: last.y }
      callbacksRef.current.onHoverPoint?.(last)
      callbacksRef.current.onStrokeStart(initialPoints)
    },
    [enableViewportGestures, extractCoalescedPoints, finishDrawing, getLocalCoords]
  )

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const el = e.currentTarget
      const pos = getLocalCoords(e.clientX, e.clientY, el)

      // ビューポート操作（タッチ2本指ジェスチャー）
      if (enableViewportGestures && e.pointerType === 'touch') {
        const prevPos = activeTouchPointersRef.current.get(e.pointerId)
        if (activeTouchPointersRef.current.has(e.pointerId)) {
          activeTouchPointersRef.current.set(e.pointerId, pos)
        }
        if (activeTouchPointersRef.current.size === 2 && prevPos) {
          const entries = Array.from(activeTouchPointersRef.current.entries())
          const other = entries.find(([id]) => id !== e.pointerId)?.[1]
          if (other && callbacksRef.current.onViewportChange) {
            const prevCenterX = (prevPos.x + other.x) * 0.5
            const prevCenterY = (prevPos.y + other.y) * 0.5
            const currCenterX = (pos.x + other.x) * 0.5
            const currCenterY = (pos.y + other.y) * 0.5

            const prevDist = Math.hypot(prevPos.x - other.x, prevPos.y - other.y)
            const currDist = Math.hypot(pos.x - other.x, pos.y - other.y)
            const prevAngle = Math.atan2(prevPos.y - other.y, prevPos.x - other.x)
            const currAngle = Math.atan2(pos.y - other.y, pos.x - other.x)

            const scaleFactor = prevDist > 1 ? currDist / prevDist : 1
            let dAngle = currAngle - prevAngle
            if (dAngle > Math.PI) dAngle -= Math.PI * 2
            if (dAngle < -Math.PI) dAngle += Math.PI * 2

            callbacksRef.current.onViewportChange((vp) => {
              const nextScale = Math.min(MAX_VIEWPORT_SCALE, Math.max(MIN_VIEWPORT_SCALE, vp.scale * scaleFactor))
              const actualFactor = nextScale / vp.scale
              const cos = Math.cos(dAngle)
              const sin = Math.sin(dAngle)
              const dx = vp.panX - prevCenterX
              const dy = vp.panY - prevCenterY
              return {
                panX: currCenterX + (dx * cos - dy * sin) * actualFactor,
                panY: currCenterY + (dx * sin + dy * cos) * actualFactor,
                scale: nextScale,
                rotation: vp.rotation + dAngle,
              }
            })
          }
          return
        }
      }

      // ビューポート操作（マウスパン・回転）
      if (
        enableViewportGestures &&
        mousePanModeRef.current !== 'none' &&
        mousePanPointerIdRef.current === e.pointerId
      ) {
        const dx = pos.x - lastMousePosRef.current.x
        const dy = pos.y - lastMousePosRef.current.y
        lastMousePosRef.current = pos

        if (mousePanModeRef.current === 'pan') {
          callbacksRef.current.onViewportChange?.((vp) => ({
            ...vp,
            panX: vp.panX + dx,
            panY: vp.panY + dy,
          }))
        } else if (mousePanModeRef.current === 'rotate') {
          const cx = canvasWidth * 0.5
          const cy = canvasHeight * 0.5
          const prevA = Math.atan2(pos.y - dy - cy, pos.x - dx - cx)
          const currA = Math.atan2(pos.y - cy, pos.x - cx)
          let dAngle = currA - prevA
          if (dAngle > Math.PI) dAngle -= Math.PI * 2
          if (dAngle < -Math.PI) dAngle += Math.PI * 2

          callbacksRef.current.onViewportChange?.((vp) => {
            const cos = Math.cos(dAngle)
            const sin = Math.sin(dAngle)
            const rx = vp.panX - cx
            const ry = vp.panY - cy
            return {
              ...vp,
              panX: cx + rx * cos - ry * sin,
              panY: cy + rx * sin + ry * cos,
              rotation: vp.rotation + dAngle,
            }
          })
        }
        return
      }

      // ホバー座標通知
      if (callbacksRef.current.onHoverPoint) {
        callbacksRef.current.onHoverPoint(
          toRawPoint(
            e.clientX,
            e.clientY,
            e.pressure,
            e.buttons,
            e.timeStamp,
            e.tiltX,
            e.tiltY,
            e.pointerType,
            el
          )
        )
      }

      // 描画中のポインタIDと一致しない場合は無視（別ポインタ・パーム混入防止）
      if (drawingPointerIdRef.current !== e.pointerId) return

      // ボタン押下漏れ防止ガード：非タッチで主ボタン(1)が離れていたら即座に確定終了
      if (e.pointerType !== 'touch' && (e.buttons & 1) === 0) {
        finishDrawing(false)
        return
      }

      const rawCandidates = extractCoalescedPoints(e)
      const threshold = moveThresholdRef.current
      const accepted: PointerRawPoint[] = []

      for (const pt of rawCandidates) {
        const last = lastRecordedWorldRef.current
        if (!last || threshold <= 0 || Math.hypot(pt.x - last.x, pt.y - last.y) >= threshold) {
          accepted.push(pt)
          lastRecordedWorldRef.current = { x: pt.x, y: pt.y }
        }
      }

      if (accepted.length > 0) {
        callbacksRef.current.onStrokeMove(accepted)
      }
    },
    [
      canvasWidth,
      canvasHeight,
      enableViewportGestures,
      extractCoalescedPoints,
      finishDrawing,
      getLocalCoords,
      toRawPoint,
    ]
  )

  const handlePointerEnd = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>, isCancel: boolean) => {
      activeTouchPointersRef.current.delete(e.pointerId)

      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        try {
          e.currentTarget.releasePointerCapture(e.pointerId)
        } catch {
          // ignore
        }
      }

      if (mousePanPointerIdRef.current === e.pointerId) {
        mousePanModeRef.current = 'none'
        mousePanPointerIdRef.current = null
        return
      }

      if (drawingPointerIdRef.current === e.pointerId) {
        finishDrawing(isCancel)
      }
    },
    [finishDrawing]
  )

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      handlePointerEnd(e, false)
    },
    [handlePointerEnd]
  )

  const onPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      handlePointerEnd(e, true)
    },
    [handlePointerEnd]
  )

  const onLostPointerCapture = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      activeTouchPointersRef.current.delete(e.pointerId)
      if (mousePanPointerIdRef.current === e.pointerId) {
        mousePanModeRef.current = 'none'
        mousePanPointerIdRef.current = null
      }
      if (drawingPointerIdRef.current === e.pointerId) {
        finishDrawing(false)
      }
    },
    [finishDrawing]
  )

  const onWheel = useCallback(
    (e: React.WheelEvent<HTMLCanvasElement>) => {
      if (!enableViewportGestures || !callbacksRef.current.onViewportChange) return
      e.preventDefault()
      const pos = getLocalCoords(e.clientX, e.clientY, e.currentTarget)

      if (e.altKey) {
        const dAngle = e.deltaY * 0.0025
        callbacksRef.current.onViewportChange((vp) => {
          const cos = Math.cos(dAngle)
          const sin = Math.sin(dAngle)
          const dx = vp.panX - pos.x
          const dy = vp.panY - pos.y
          return {
            ...vp,
            panX: pos.x + dx * cos - dy * sin,
            panY: pos.y + dx * sin + dy * cos,
            rotation: vp.rotation + dAngle,
          }
        })
        return
      }

      const factor = e.deltaY < 0 ? 1.1 : 0.9
      callbacksRef.current.onViewportChange((vp) => {
        const nextScale = Math.min(MAX_VIEWPORT_SCALE, Math.max(MIN_VIEWPORT_SCALE, vp.scale * factor))
        const actualFactor = nextScale / vp.scale
        return {
          ...vp,
          panX: pos.x + (vp.panX - pos.x) * actualFactor,
          panY: pos.y + (vp.panY - pos.y) * actualFactor,
          scale: nextScale,
        }
      })
    },
    [enableViewportGestures, getLocalCoords]
  )

  return {
    isSpacePressed,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onLostPointerCapture,
      ...(enableViewportGestures ? { onWheel } : {}),
    },
  }
}
