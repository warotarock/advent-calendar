import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  GPULineStrokeLogic,
  GPULineStrokeVertexBuffer,
  mat4,
  StrokeBufferSnapshot,
  StrokeCollectOptions,
  StrokeGroupInput,
  StrokeInput,
  StrokeRenderer,
  StrokeShaderMode,
} from 'flex-stroke-render'
import {
  BezierTaperPreset,
  createStrokePipelineState,
  DEFAULT_INTERPOLATION_STEP_LENGTH,
  finishStrokePipeline,
  PointerRawPoint,
  pushStrokePipeline,
  resetStrokePipelineState,
  runStrokePipeline,
  scaleViewDistance,
  StrokeInterpolationSpacingMode,
  StrokePipelineOptions,
  StrokePipelineState,
  StrokeProfileMode,
  StrokeStyledPoint,
} from 'flex-stroke-input'
import {
  buildSharedStrokePipelineOptions,
  CanvasGridBackground,
  createProceduralTextures,
  DEFAULT_ENDPOINT_COLLAPSE_STEP_MULTIPLIER,
  DEFAULT_PIPELINE_PARAMS,
  FormControlWithHelp,
  parseAndValidateRawStrokesJson,
  RawStrokeEntry,
  serializeRawStrokesToJson,
  STROKE_TEXTURE_PRESETS,
  StrokeTexturePair,
  StrokeTexturePreset,
  usePipelineSettings,
  useStrokePointerInput,
  ViewportTransform,
  worldToScreenPoint,
} from '../shared'

const CANVAS_WIDTH = 720
const CANVAS_HEIGHT = 540

const INITIAL_VIEWPORT: ViewportTransform = {
  panX: 0,
  panY: 0,
  scale: 1,
  rotation: 0,
}

const MIN_POINTER_MOVE_THRESHOLD_WORLD = 0.01
const MIN_WIDTH_ADAPTIVE_STEP_WORLD = 0.05
const DEFAULT_SMUDGE_RATIO = 0.5
const DEFAULT_SURFACE_TEXTURE_STRENGTH = 0.35
const DEFAULT_TEXTURE_PRESET: StrokeTexturePreset = 'solid'
const SMUDGE_RADIUS_TO_WIDTH_HALF = 0.5

interface ViewScaledStrokeContext {
  /** ワールド座標空間へ換算済みのパイプラインオプション */
  pipelineOptions: StrokePipelineOptions
  /** ワールド座標空間でのポインタ移動判定しきい値 (px) */
  pointerMoveThreshold: number
  /** ワールド座標空間での端点隣接頂点吸収の最大距離 (px) */
  endpointCollapseMaxDistance: number
}

function hexToRgba01(hex: string, alpha = 1.0): [number, number, number, number] {
  const clean = hex.replace('#', '')
  const num = parseInt(clean, 16)
  if (Number.isNaN(num)) {
    return [0.12, 0.16, 0.23, alpha]
  }
  return [
    ((num >> 16) & 255) / 255,
    ((num >> 8) & 255) / 255,
    (num & 255) / 255,
    alpha,
  ]
}

/**
 * ストローク入力パイプライン（flex-stroke-input）と GPU 描画エンジン（flex-stroke-render）を統合し、
 * 全体 1 バッファへの差分追記とパン・ズーム・回転操作を備えたページ
 */
export const GpuStrokeInputPage: React.FC = () => {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const rendererRef = useRef<StrokeRenderer | null>(null)
  const committedBufferRef = useRef<GPULineStrokeVertexBuffer | null>(null)
  const activeBufferRef = useRef<GPULineStrokeVertexBuffer | null>(null)
  const texturesRef = useRef<StrokeTexturePair | null>(null)
  const historyRef = useRef<StrokeBufferSnapshot[]>([])

  // 描画スタイル（次に入力するストロークに対する設定）
  const [shaderMode, setShaderMode] = useState<'General2024' | 'General2025'>('General2024')
  const shaderModeRef = useRef<StrokeShaderMode>('General2024')
  const [texturePreset, setTexturePreset] = useState<StrokeTexturePreset>(DEFAULT_TEXTURE_PRESET)
  const [surfaceTextureStrength, setSurfaceTextureStrength] = useState<number>(
    DEFAULT_SURFACE_TEXTURE_STRENGTH
  )
  const surfaceTextureStrengthRef = useRef<number>(DEFAULT_SURFACE_TEXTURE_STRENGTH)
  const [strokeColorHex, setStrokeColorHex] = useState<string>('#1e293b')
  const [baseLineWidth, setBaseLineWidth] = useState<number>(3.0)
  const [applyToWidth, setApplyToWidth] = useState<boolean>(false)
  const [smudgeRatio, setSmudgeRatio] = useState<number>(DEFAULT_SMUDGE_RATIO)
  const [opacity, setOpacity] = useState<number>(1.0)
  const [applyToOpacity, setApplyToOpacity] = useState<boolean>(false)

  // 操作・表示状態
  const [singleStrokeMode, setSingleStrokeMode] = useState<boolean>(false)
  const [showVertexMarkers, setShowVertexMarkers] = useState<boolean>(false)
  const showVertexMarkersRef = useRef<boolean>(false)
  useEffect(() => {
    showVertexMarkersRef.current = showVertexMarkers
  }, [showVertexMarkers])
  const [showRawOverlay, setShowRawOverlay] = useState<boolean>(false)
  const showRawOverlayRef = useRef<boolean>(false)
  useEffect(() => {
    showRawOverlayRef.current = showRawOverlay
  }, [showRawOverlay])
  const [strokeCount, setStrokeCount] = useState<number>(0)

  // ページ間で共有する入力パイプライン設定
  const { settings, updateSetting, resetSettings } = usePipelineSettings()
  const pipelineStateRef = useRef<StrokePipelineState>(createStrokePipelineState())
  const lastAnchorPointRef = useRef<PointerRawPoint | null>(null)
  const isDrawingRef = useRef<boolean>(false)

  // ビューポート変換（パン・ズーム・回転）
  const [viewport, setViewport] = useState<ViewportTransform>(INITIAL_VIEWPORT)
  const viewportRef = useRef<ViewportTransform>(INITIAL_VIEWPORT)
  useEffect(() => {
    viewportRef.current = viewport
  }, [viewport])

  // 統合ストロークパイプライン設定および付随パラメータを指定ズーム倍率向けに生成
  const buildScaledStrokeContext = useCallback(
    (targetScale: number): ViewScaledStrokeContext => {
      const pipelineOptions = buildSharedStrokePipelineOptions(settings, targetScale, {
        taperEnabled: applyToWidth || applyToOpacity,
        width: {
          enabled: applyToWidth,
          baseLineWidth,
          useProfileFactor: false,
        },
        opacity: {
          enabled: applyToOpacity,
          baseOpacity: opacity,
          useProfileFactor: false,
        },
        minAdaptiveStepWorld: MIN_WIDTH_ADAPTIVE_STEP_WORLD,
      })

      // 太さ連動モードではスタンプ半径と最小間隔をズーム倍率非依存のキャンバス座標で扱う
      const unscaledMinStepLength = Math.max(MIN_WIDTH_ADAPTIVE_STEP_WORLD, settings.minStepLength)
      const referenceEndpointStep =
        settings.spacingMode === 'width-adaptive'
          ? Math.max(unscaledMinStepLength, baseLineWidth * settings.widthStepRatio)
          : (pipelineOptions.interpolate?.stepLength ?? DEFAULT_INTERPOLATION_STEP_LENGTH)

      return {
        pipelineOptions,
        pointerMoveThreshold: scaleViewDistance(
          DEFAULT_PIPELINE_PARAMS.input.baseMoveThreshold,
          targetScale,
          MIN_POINTER_MOVE_THRESHOLD_WORLD
        ),
        endpointCollapseMaxDistance: Math.max(
          GPULineStrokeLogic.DEFAULT_ENDPOINT_COLLAPSE_MAX_DISTANCE,
          referenceEndpointStep * DEFAULT_ENDPOINT_COLLAPSE_STEP_MULTIPLIER
        ),
      }
    },
    [settings, applyToWidth, baseLineWidth, applyToOpacity, opacity]
  )

  // スクリーン基準からワールド座標空間への変換済みコンテキストを一箇所で集約算出
  const viewScaledContext = useMemo(
    () => buildScaledStrokeContext(viewport.scale),
    [buildScaledStrokeContext, viewport.scale]
  )
  const viewScaledContextRef = useRef<ViewScaledStrokeContext>(viewScaledContext)
  useEffect(() => {
    viewScaledContextRef.current = viewScaledContext
  }, [viewScaledContext])

  // 確定済み生入力ストローク点列と JSON 入出力状態
  const [rawStrokes, setRawStrokes] = useState<RawStrokeEntry[]>([])
  const rawStrokesRef = useRef<RawStrokeEntry[]>([])
  useEffect(() => {
    rawStrokesRef.current = rawStrokes
  }, [rawStrokes])
  const [jsonText, setJsonText] = useState<string>('[]')
  const [jsonError, setJsonError] = useState<string | null>(null)
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null)
  const [isJsonCollapsed, setIsJsonCollapsed] = useState<boolean>(true)
  const [applyJsonWithCurrentZoom, setApplyJsonWithCurrentZoom] = useState<boolean>(false)
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({
    style: false,
    actions: false,
    display: false,
    pipeline: true,
  })
  const toggleSection = (key: string) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  useEffect(() => {
    setJsonText(serializeRawStrokesToJson(rawStrokes))
    setJsonError(null)
  }, [rawStrokes])

  // WebGL レンダラーとバッファの初期化
  useEffect(() => {
    const canvas = glCanvasRef.current
    if (!canvas) return

    const renderer = new StrokeRenderer()
    const failed = renderer.render.initializeWebGL(canvas, true)
    if (failed || !renderer.render.context) {
      console.error('Failed to initialize WebGL context')
      return
    }

    renderer.attachGL(renderer.render.context)

    const committedBuffer = renderer.createVertexBuffer()
    const activeBuffer = renderer.createVertexBuffer()

    rendererRef.current = renderer
    committedBufferRef.current = committedBuffer
    activeBufferRef.current = activeBuffer

    return () => {
      committedBuffer.freeBuffer(renderer.render)
      activeBuffer.freeBuffer(renderer.render)
      texturesRef.current?.dispose()
      renderer.dispose()
      rendererRef.current = null
      texturesRef.current = null
      committedBufferRef.current = null
      activeBufferRef.current = null
    }
  }, [])

  // WebGL 描画実行
  const renderScene = useCallback(() => {
    const renderer = rendererRef.current
    const committedBuffer = committedBufferRef.current
    const activeBuffer = activeBufferRef.current
    const textures = texturesRef.current
    if (!renderer || !committedBuffer || !activeBuffer || !textures) return

    const gl = renderer.render.context
    if (!gl) return

    const vp = viewportRef.current
    renderer.render.setViewport(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)

    const projectionMatrix = mat4.create()
    mat4.ortho(projectionMatrix, 0, CANVAS_WIDTH, CANVAS_HEIGHT, 0, -1, 1)

    const modelMatrix = mat4.create()
    const c = Math.cos(vp.rotation) * vp.scale
    const s = Math.sin(vp.rotation) * vp.scale
    modelMatrix[0] = c
    modelMatrix[1] = s
    modelMatrix[4] = -s
    modelMatrix[5] = c
    modelMatrix[12] = vp.panX
    modelMatrix[13] = vp.panY

    const activeShaderMode = shaderModeRef.current
    const shader = renderer.getShader(activeShaderMode)
    shader.setTextures([textures.nibTexture, textures.surfaceTexture])

    const drawParams = {
      strokeColor: [0, 0, 0, 1] as [number, number, number, number],
      smudgeRadius: 0.0,
      textureScale: 1.0,
      surfaceTextureStrength: surfaceTextureStrengthRef.current,
      viewScalePixelRate: 1.0 / Math.max(vp.scale, 0.05),
      globalAlpha: 1.0,
    }

    if (committedBuffer.indexBufferHolder.currentOffet > 0) {
      renderer.drawBuffer(committedBuffer, projectionMatrix, modelMatrix, drawParams, activeShaderMode)
    }
    if (activeBuffer.indexBufferHolder.currentOffet > 0) {
      renderer.drawBuffer(activeBuffer, projectionMatrix, modelMatrix, drawParams, activeShaderMode)
    }

    // オーバーレイ 2D Canvas に一定サイズの頂点マーカーを描画
    const overlayCanvas = overlayCanvasRef.current
    if (overlayCanvas) {
      const dpr = window.devicePixelRatio || 1
      if (overlayCanvas.width !== CANVAS_WIDTH * dpr || overlayCanvas.height !== CANVAS_HEIGHT * dpr) {
        overlayCanvas.width = CANVAS_WIDTH * dpr
        overlayCanvas.height = CANVAS_HEIGHT * dpr
      }
      const ctx = overlayCanvas.getContext('2d')
      if (ctx) {
        ctx.save()
        ctx.scale(dpr, dpr)
        ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

        if (showRawOverlayRef.current) {
          const drawRawPolyline = (points: readonly PointerRawPoint[]) => {
            if (points.length < 2) return
            ctx.beginPath()
            const p0 = worldToScreenPoint(points[0].x, points[0].y, vp)
            ctx.moveTo(p0.x, p0.y)
            for (let i = 1; i < points.length; i++) {
              const pi = worldToScreenPoint(points[i].x, points[i].y, vp)
              ctx.lineTo(pi.x, pi.y)
            }
            ctx.stroke()
          }

          ctx.save()
          ctx.strokeStyle = '#94a3b8'
          ctx.lineWidth = 1.25
          ctx.setLineDash([3, 3])
          for (const entry of rawStrokesRef.current) {
            drawRawPolyline(entry.points)
          }
          if (isDrawingRef.current && pipelineStateRef.current.rawPoints.length >= 2) {
            drawRawPolyline(pipelineStateRef.current.rawPoints)
          }
          ctx.restore()
        }

        if (showVertexMarkersRef.current) {
          const drawPointMarker = (
            pt: { location: ArrayLike<number> },
            fillStyle: string
          ) => {
            const sp = worldToScreenPoint(pt.location[0], pt.location[1], vp)
            ctx.fillStyle = fillStyle
            ctx.strokeStyle = '#ffffff'
            ctx.lineWidth = 1.25
            ctx.beginPath()
            ctx.arc(sp.x, sp.y, 3.0, 0, Math.PI * 2)
            ctx.fill()
            ctx.stroke()
          }

          // 過去に確定済みのストロークは青色 (#2563eb)
          for (const stroke of committedBuffer.strokes) {
            for (const pt of stroke.points) {
              drawPointMarker(pt, '#2563eb')
            }
          }

          // 現在入力中のアクティブストロークの色分け：
          // インクリメンタル確定アンカー（anchor）以前の頂点は青色（確定）、
          // アンカー以降の手元先端側の頂点はオレンジ色（未確定アクティブ: #f97316）
          const anchor = lastAnchorPointRef.current

          let anchorGlobalIdx = -1
          if (anchor) {
            let globalCount = 0
            let minDistSq = Infinity
            for (const stroke of activeBuffer.strokes) {
              for (const pt of stroke.points) {
                const dx = pt.location[0] - anchor.x
                const dy = pt.location[1] - anchor.y
                const distSq = dx * dx + dy * dy
                if (distSq < minDistSq) {
                  minDistSq = distSq
                  anchorGlobalIdx = globalCount
                }
                globalCount++
              }
            }
          }

          let currentGlobalIdx = 0
          for (const stroke of activeBuffer.strokes) {
            for (const pt of stroke.points) {
              const isCommitted = anchorGlobalIdx >= 0 && currentGlobalIdx <= anchorGlobalIdx
              const color = isCommitted ? '#2563eb' : '#f97316'
              drawPointMarker(pt, color)
              currentGlobalIdx++
            }
          }
        }

        ctx.restore()
      }
    }
  }, [])

  // テクスチャプリセット変更時にシームレステクスチャを再生成・再描画
  useEffect(() => {
    const renderer = rendererRef.current
    if (!renderer) return

    texturesRef.current?.dispose()
    texturesRef.current = createProceduralTextures(renderer.render, { preset: texturePreset })
    renderScene()
  }, [texturePreset, renderScene])

  useEffect(() => {
    shaderModeRef.current = shaderMode
    surfaceTextureStrengthRef.current = surfaceTextureStrength
    renderScene()
  }, [viewport, showVertexMarkers, showRawOverlay, shaderMode, surfaceTextureStrength, renderScene])

  const toStrokeGroupInput = useCallback(
    (styledSegments: StrokeStyledPoint[][]): StrokeGroupInput | null => {
      const color = hexToRgba01(strokeColorHex, 1.0)
      const lines: StrokeInput[] = []

      for (const seg of styledSegments) {
        if (seg.length < 2) continue
        lines.push({
          color,
          points: seg.map((p) => {
            const width = p.lineWidth ?? baseLineWidth
            return {
              location: [p.x, p.y],
              lineWidth: width,
              smudgeRadius: width * SMUDGE_RADIUS_TO_WIDTH_HALF * smudgeRatio,
              alpha: p.opacity ?? opacity,
            }
          }),
        })
      }

      if (lines.length === 0) return null
      return { lines }
    },
    [strokeColorHex, baseLineWidth, smudgeRatio, opacity]
  )

  const updateActiveBuffer = useCallback(
    (styledSegments: StrokeStyledPoint[][], endpointCollapseMaxDistance?: number) => {
      const renderer = rendererRef.current
      const activeBuffer = activeBufferRef.current
      if (!renderer || !activeBuffer) return

      const group = toStrokeGroupInput(styledSegments)
      if (!group) {
        activeBuffer.clear()
      } else {
        const collectOptions: StrokeCollectOptions = {
          endpointCollapseMaxDistance:
            endpointCollapseMaxDistance ?? viewScaledContextRef.current.endpointCollapseMaxDistance,
        }
        renderer.updateVertexBuffer(activeBuffer, group, collectOptions, 'General2025')
      }
      renderScene()
    },
    [toStrokeGroupInput, renderScene]
  )

  const commitStyledStrokes = useCallback(
    (
      styledSegments: StrokeStyledPoint[][],
      renderer: StrokeRenderer,
      committedBuffer: GPULineStrokeVertexBuffer,
      endpointCollapseMaxDistance?: number
    ): boolean => {
      const group = toStrokeGroupInput(styledSegments)
      if (!group) return false

      if (singleStrokeMode) {
        committedBuffer.clear()
        historyRef.current = []
      }
      historyRef.current.push(committedBuffer.createSnapshot())
      const collectOptions: StrokeCollectOptions = {
        endpointCollapseMaxDistance:
          endpointCollapseMaxDistance ?? viewScaledContextRef.current.endpointCollapseMaxDistance,
      }
      renderer.appendToVertexBuffer(committedBuffer, group, collectOptions, 'General2025')
      return true
    },
    [toStrokeGroupInput, singleStrokeMode]
  )

  const commitActiveStroke = useCallback(() => {
    if (!isDrawingRef.current) return
    isDrawingRef.current = false

    const rawPoints = [...pipelineStateRef.current.rawPoints]
    const renderer = rendererRef.current
    const committedBuffer = committedBufferRef.current
    const activeBuffer = activeBufferRef.current
    if (!renderer || !committedBuffer || !activeBuffer) {
      resetStrokePipelineState(pipelineStateRef.current)
      lastAnchorPointRef.current = null
      return
    }

    activeBuffer.clear()
    lastAnchorPointRef.current = null

    const scaledContext = viewScaledContextRef.current
    const finalRes = finishStrokePipeline(
      pipelineStateRef.current,
      scaledContext.pipelineOptions
    )

    if (
      rawPoints.length >= 2 &&
      commitStyledStrokes(
        finalRes.strokes,
        renderer,
        committedBuffer,
        scaledContext.endpointCollapseMaxDistance
      )
    ) {
      const entry: RawStrokeEntry = {
        points: rawPoints,
        viewScale: viewportRef.current.scale,
      }
      setStrokeCount(historyRef.current.length)
      setRawStrokes((prev) => (singleStrokeMode ? [entry] : [...prev, entry]))
    }

    renderScene()
  }, [commitStyledStrokes, singleStrokeMode, renderScene])

  const cancelActiveStroke = useCallback(() => {
    isDrawingRef.current = false
    resetStrokePipelineState(pipelineStateRef.current)
    lastAnchorPointRef.current = null
    activeBufferRef.current?.clear()
    renderScene()
  }, [renderScene])

  const { isSpacePressed, handlers: pointerHandlers } = useStrokePointerInput({
    canvasWidth: CANVAS_WIDTH,
    canvasHeight: CANVAS_HEIGHT,
    viewport,
    enableViewportGestures: true,
    onViewportChange: setViewport,
    moveThreshold: viewScaledContext.pointerMoveThreshold,
    onStrokeStart: (initialPoints) => {
      resetStrokePipelineState(pipelineStateRef.current)
      isDrawingRef.current = true
      const scaledContext = viewScaledContextRef.current
      const res = pushStrokePipeline(
        pipelineStateRef.current,
        initialPoints,
        scaledContext.pipelineOptions
      )
      lastAnchorPointRef.current = res.lastAnchorPoint
      updateActiveBuffer(res.strokes, scaledContext.endpointCollapseMaxDistance)
    },
    onStrokeMove: (newPoints) => {
      if (!isDrawingRef.current) return
      const scaledContext = viewScaledContextRef.current
      const res = pushStrokePipeline(
        pipelineStateRef.current,
        newPoints,
        scaledContext.pipelineOptions
      )
      lastAnchorPointRef.current = res.lastAnchorPoint
      updateActiveBuffer(res.strokes, scaledContext.endpointCollapseMaxDistance)
    },
    onStrokeEnd: commitActiveStroke,
    onStrokeCancel: cancelActiveStroke,
  })

  const handleUndo = () => {
    const committedBuffer = committedBufferRef.current
    if (!committedBuffer || historyRef.current.length === 0) return

    const prevSnapshot = historyRef.current.pop()!
    committedBuffer.restoreSnapshot(prevSnapshot)
    setStrokeCount(historyRef.current.length)
    setRawStrokes((prev) => prev.slice(0, prev.length - 1))
    renderScene()
  }

  const handleClear = () => {
    committedBufferRef.current?.clear()
    activeBufferRef.current?.clear()
    historyRef.current = []
    setStrokeCount(0)
    setRawStrokes([])
    renderScene()
  }

  const handleResetViewport = () => {
    setViewport(INITIAL_VIEWPORT)
  }

  const handleCopyJson = () => {
    navigator.clipboard.writeText(jsonText).then(() => {
      setCopyFeedback('コピーしました')
      setTimeout(() => setCopyFeedback(null), 2000)
    })
  }

  const handleApplyJson = () => {
    const res = parseAndValidateRawStrokesJson(jsonText)
    if (!res.ok) {
      setJsonError(res.error)
      return
    }
    setJsonError(null)

    const renderer = rendererRef.current
    const committedBuffer = committedBufferRef.current
    const activeBuffer = activeBufferRef.current
    if (!renderer || !committedBuffer || !activeBuffer) return

    // 既に入力済みのストロークを全て破棄し、手入力と同じ流れで再現する
    isDrawingRef.current = false
    resetStrokePipelineState(pipelineStateRef.current)
    lastAnchorPointRef.current = null
    activeBuffer.clear()
    committedBuffer.clear()
    historyRef.current = []

    const currentScale = viewportRef.current.scale
    let appliedEntries: RawStrokeEntry[] = []
    for (const entry of res.strokes) {
      const targetScale = applyJsonWithCurrentZoom ? currentScale : (entry.viewScale ?? 1.0)
      const scaledContext = buildScaledStrokeContext(targetScale)

      const pipelineRes = runStrokePipeline(entry.points, {
        ...scaledContext.pipelineOptions,
        simulateIncremental: settings.enableIncrementalCommit,
      })

      if (
        commitStyledStrokes(
          pipelineRes.strokes,
          renderer,
          committedBuffer,
          scaledContext.endpointCollapseMaxDistance
        )
      ) {
        const appliedEntry: RawStrokeEntry = {
          points: entry.points,
          viewScale: targetScale,
        }
        appliedEntries = singleStrokeMode ? [appliedEntry] : [...appliedEntries, appliedEntry]
      }
    }

    setStrokeCount(historyRef.current.length)
    setRawStrokes(appliedEntries)
    renderScene()
  }

  return (
    <div className="page-split-layout">
      <aside className="control-panel">
        {/* 1. 描画スタイル */}
        <div className="panel-section">
          <button
            type="button"
            className="collapsible-header"
            onClick={() => toggleSection('style')}
            aria-expanded={!collapsedSections.style}
          >
            <h2 className="section-title" style={{ margin: 0 }}>
              描画スタイル
            </h2>
            <span className={`collapsible-chevron ${collapsedSections.style ? 'collapsed' : ''}`}>
              ▼
            </span>
          </button>

          {!collapsedSections.style && (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <FormControlWithHelp
              label="シェーダーモード"
              helpText="2024 は4点サブピクセルサンプリングによりぼかし量 0 時もクッキリした輪郭を描画します。2025 はペン先エッジ質感用の固定減衰を含みます。"
            >
              <div className="pipeline-btn-group">
                <button
                  type="button"
                  className={`pipeline-algo-btn ${shaderMode === 'General2024' ? 'active' : ''}`}
                  onClick={() => setShaderMode('General2024')}
                >
                  G2024 単純減衰エッジ
                </button>
                <button
                  type="button"
                  className={`pipeline-algo-btn ${shaderMode === 'General2025' ? 'active' : ''}`}
                  onClick={() => setShaderMode('General2025')}
                >
                  G2025 テクスチャエッジ
                </button>
              </div>
            </FormControlWithHelp>

            <FormControlWithHelp
              label="テクスチャ質感"
              helpText="ペン先と紙質に使用するシームレステクスチャのプリセットを切り替えます。2025 モードでは輪郭やぼかし際の質感が変化します。"
            >
              <div className="pipeline-btn-group">
                {STROKE_TEXTURE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`pipeline-algo-btn ${texturePreset === preset.id ? 'active' : ''}`}
                    title={preset.description}
                    onClick={() => setTexturePreset(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </FormControlWithHelp>

            {texturePreset !== 'solid' && (
              <FormControlWithHelp
                label="紙質テクスチャ強度"
                htmlFor="gpu-surface-strength"
                rightValue={`${(surfaceTextureStrength * 100).toFixed(0)}%`}
                helpText="紙質（Surface）テクスチャによるインクの削れ（紙目）の強さを指定します。"
              >
                <input
                  id="gpu-surface-strength"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={surfaceTextureStrength}
                  onChange={(e) => setSurfaceTextureStrength(parseFloat(e.target.value))}
                />
              </FormControlWithHelp>
            )}

            <FormControlWithHelp
              label="色"
              htmlFor="gpu-stroke-color"
              rightValue={strokeColorHex}
              helpText="次に入力するストロークの描画色を指定します。確定済みのストロークには影響しません。"
            >
              <input
                id="gpu-stroke-color"
                type="color"
                value={strokeColorHex}
                onChange={(e) => setStrokeColorHex(e.target.value)}
                style={{ width: '100%', height: 32, padding: 2, cursor: 'pointer' }}
              />
            </FormControlWithHelp>

            <FormControlWithHelp
              label="太さ（直径）"
              htmlFor="gpu-stroke-width"
              rightValue={`${baseLineWidth.toFixed(1)} px`}
              helpText="基準となるストロークの線幅（直径 px）です。"
            >
              <input
                id="gpu-stroke-width"
                type="range"
                min={1}
                max={80}
                step={1}
                value={baseLineWidth}
                onChange={(e) => setBaseLineWidth(parseFloat(e.target.value))}
              />
            </FormControlWithHelp>

            <div>
              <label className="checkbox-label" style={{ color: '#334155' }}>
                <input
                  id="gpu-apply-width"
                  type="checkbox"
                  checked={applyToWidth}
                  onChange={(e) => setApplyToWidth(e.target.checked)}
                />
                <span>筆圧・入り抜きを太さに反映</span>
              </label>
            </div>

            <FormControlWithHelp
              label="ぼかし量"
              htmlFor="gpu-stroke-smudge"
              rightValue={`${(smudgeRatio * 100).toFixed(0)}%`}
              helpText="太さ（半径 = 太さ ÷ 2）に対するぼかし幅の割合（%）を指定します。0% で輪郭くっきり、100% で中心から外縁まで全体にぼかしがかかります。"
            >
              <input
                id="gpu-stroke-smudge"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={smudgeRatio}
                onChange={(e) => setSmudgeRatio(parseFloat(e.target.value))}
              />
            </FormControlWithHelp>

            <FormControlWithHelp
              label="不透明度"
              htmlFor="gpu-stroke-opacity"
              rightValue={`${(opacity * 100).toFixed(0)}%`}
              helpText="次に入力するストロークの基準不透明度（alpha）を指定します。"
            >
              <input
                id="gpu-stroke-opacity"
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={opacity}
                onChange={(e) => setOpacity(parseFloat(e.target.value))}
              />
            </FormControlWithHelp>

            <div>
              <label className="checkbox-label" style={{ color: '#334155' }}>
                <input
                  id="gpu-apply-opacity"
                  type="checkbox"
                  checked={applyToOpacity}
                  onChange={(e) => setApplyToOpacity(e.target.checked)}
                />
                <span>筆圧・入り抜きを不透明度に反映</span>
              </label>
            </div>
          </div>
          )}
        </div>

        {/* 2. 操作 */}
        <div className="panel-section">
          <button
            type="button"
            className="collapsible-header"
            onClick={() => toggleSection('actions')}
            aria-expanded={!collapsedSections.actions}
          >
            <h2 className="section-title" style={{ margin: 0 }}>
              操作
            </h2>
            <span className={`collapsible-chevron ${collapsedSections.actions ? 'collapsed' : ''}`}>
              ▼
            </span>
          </button>

          {!collapsedSections.actions && (
            <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleUndo}
              disabled={strokeCount === 0}
              style={{ flex: 1 }}
            >
              一つ戻す ({strokeCount})
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleClear}
              disabled={strokeCount === 0}
              style={{ flex: 1 }}
            >
              全て消去
            </button>
          </div>

          <div style={{ marginBottom: 10 }}>
            <label className="checkbox-label" style={{ fontSize: 13 }}>
              <input
                id="gpu-single-stroke-mode"
                type="checkbox"
                checked={singleStrokeMode}
                onChange={(e) => setSingleStrokeMode(e.target.checked)}
              />
              <span>単一ストロークモード</span>
            </label>
          </div>

          <button
            type="button"
            className="btn-secondary"
            onClick={handleResetViewport}
            style={{ width: '100%' }}
          >
            表示リセット（パン・ズーム・回転）
          </button>
            </div>
          )}
        </div>

        {/* 3. 表示 */}
        <div className="panel-section">
          <button
            type="button"
            className="collapsible-header"
            onClick={() => toggleSection('display')}
            aria-expanded={!collapsedSections.display}
          >
            <h2 className="section-title" style={{ margin: 0 }}>
              表示
            </h2>
            <span className={`collapsible-chevron ${collapsedSections.display ? 'collapsed' : ''}`}>
              ▼
            </span>
          </button>

          {!collapsedSections.display && (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label className="checkbox-label" style={{ fontSize: 13 }}>
              <input
                id="gpu-show-vertex-markers"
                type="checkbox"
                checked={showVertexMarkers}
                onChange={(e) => setShowVertexMarkers(e.target.checked)}
              />
              <span>頂点マーカーを表示</span>
            </label>

            <label className="checkbox-label" style={{ fontSize: 13 }}>
              <input
                id="gpu-show-raw-overlay"
                type="checkbox"
                checked={showRawOverlay}
                onChange={(e) => setShowRawOverlay(e.target.checked)}
              />
              <span>生のポインタ入力を表示</span>
            </label>
          </div>
          )}
        </div>

        {/* 4. 入力パイプライン設定 */}
        <div className="panel-section">
          <button
            type="button"
            className="collapsible-header"
            onClick={() => toggleSection('pipeline')}
            aria-expanded={!collapsedSections.pipeline}
          >
            <h2 className="section-title" style={{ margin: 0 }}>
              入力パイプライン設定
            </h2>
            <span className={`collapsible-chevron ${collapsedSections.pipeline ? 'collapsed' : ''}`}>
              ▼
            </span>
          </button>

          {!collapsedSections.pipeline && (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <FormControlWithHelp
            label="インクリメンタル確定"
            htmlFor="gpu-enable-incremental"
            leftControl={
              <input
                id="gpu-enable-incremental"
                type="checkbox"
                checked={settings.enableIncrementalCommit}
                onChange={(e) => updateSetting('enableIncrementalCommit', e.target.checked)}
              />
            }
            helpText="入力済みの角や線分を順次確定し、手元の近くに追加した点による影響（フラッピング）を防止します。無効時は従来のストローク全体の一括処理になります。"
          />

          <FormControlWithHelp
            label="角で分割する"
            htmlFor="gpu-enable-corner-split"
            leftControl={
              <input
                id="gpu-enable-corner-split"
                type="checkbox"
                checked={settings.enableCornerSplit}
                onChange={(e) => updateSetting('enableCornerSplit', e.target.checked)}
              />
            }
            helpText="閾値以上の急な角を検出してストロークを分割し、角部分でのポリゴンや曲線の破綻を防ぎます。"
          />

          <FormControlWithHelp
            label="サンプリング方式"
            helpText="「固定間隔 (fixed)」は一定距離ごとにサンプリングします。「太さ連動 (width-adaptive)」は入り抜き後のスタンプ直径に応じた比率間隔で等位相再配分します。"
          >
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${settings.spacingMode === 'fixed' ? 'active' : ''}`}
                onClick={() => updateSetting('spacingMode', 'fixed')}
              >
                固定間隔
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${settings.spacingMode === 'width-adaptive' ? 'active' : ''}`}
                onClick={() => updateSetting('spacingMode', 'width-adaptive')}
              >
                太さ連動
              </button>
            </div>
          </FormControlWithHelp>

          {settings.spacingMode === 'fixed' ? (
            <FormControlWithHelp
              label="補間サンプリング間隔"
              htmlFor="gpu-interp-step"
              rightValue={`${settings.interpolationStepLength.toFixed(0)} px`}
              helpText="Catmull-Rom スプライン補間後の等間隔リサンプリング距離（px）です。"
            >
              <input
                id="gpu-interp-step"
                type="range"
                min={4}
                max={40}
                step={1}
                value={settings.interpolationStepLength}
                onChange={(e) => updateSetting('interpolationStepLength', parseFloat(e.target.value))}
              />
            </FormControlWithHelp>
          ) : (
            <>
              <FormControlWithHelp
                label="太さに対する間隔比率"
                htmlFor="gpu-width-step-ratio"
                rightValue={`${(settings.widthStepRatio * 100).toFixed(0)}%`}
                helpText="各地点の推定太さ（直径）に対するサンプリング間隔の比率です。"
              >
                <input
                  id="gpu-width-step-ratio"
                  type="range"
                  min={0.05}
                  max={0.5}
                  step={0.01}
                  value={settings.widthStepRatio}
                  onChange={(e) => updateSetting('widthStepRatio', parseFloat(e.target.value))}
                />
              </FormControlWithHelp>

              <FormControlWithHelp
                label="最小サンプリング間隔"
                htmlFor="gpu-min-step-length"
                rightValue={`${settings.minStepLength.toFixed(1)} px`}
                helpText="入り抜きで細くなった箇所でも、頂点が過密にならないよう保証する最小間隔（px）です。"
              >
                <input
                  id="gpu-min-step-length"
                  type="range"
                  min={0.2}
                  max={10.0}
                  step={0.1}
                  value={settings.minStepLength}
                  onChange={(e) => updateSetting('minStepLength', parseFloat(e.target.value))}
                />
              </FormControlWithHelp>
            </>
          )}

          <FormControlWithHelp
            label="サンプリング後平滑化"
            helpText="Catmull-Rom 補間曲線の均等弧長点列に対して Savitzky-Golay 平滑化を適用するかを切り替えます。詳細パラメータは「ストローク入力パイプライン」ページで調整できます。"
          >
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${!settings.sgEnabled ? 'active' : ''}`}
                onClick={() => updateSetting('sgEnabled', false)}
              >
                なし
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${settings.sgEnabled ? 'active' : ''}`}
                onClick={() => updateSetting('sgEnabled', true)}
              >
                Savitzky-Golay
              </button>
            </div>
          </FormControlWithHelp>

          <FormControlWithHelp
            label="入り抜き方式"
            helpText="「比率・距離 (taper)」は入り・抜き区間を個別に指定します。「ベジエ曲線 (bezier)」は3次ベジエカーブのプリセットで全体の太さデザインを決定します。"
          >
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${settings.profileMode === 'bezier' ? 'active' : ''}`}
                onClick={() => updateSetting('profileMode', 'bezier')}
              >
                ベジエ曲線 (bezier)
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${settings.profileMode === 'taper' ? 'active' : ''}`}
                onClick={() => updateSetting('profileMode', 'taper')}
              >
                比率・距離 (taper)
              </button>
            </div>
          </FormControlWithHelp>

          {settings.profileMode === 'bezier' ? (
            <FormControlWithHelp
              label="ベジエプリセット"
              htmlFor="gpu-bezier-preset"
              helpText="3次ベジエ曲線による入り抜きの形状プリセットを選択します。"
            >
              <select
                id="gpu-bezier-preset"
                value={settings.bezierPreset}
                onChange={(e) => updateSetting('bezierPreset', e.target.value as BezierTaperPreset)}
                style={{ width: '100%', padding: '4px 6px', fontSize: 12, borderRadius: 4, border: '1px solid #cbd5e1' }}
              >
                <option value="fatten_middle">fatten_middle（中太り・両端抜き）</option>
                <option value="fatten_head">fatten_head（頭太り）</option>
                <option value="fatten_tail">fatten_tail（尾太り）</option>
                <option value="thick_needle">thick_needle（入り太・抜き細）</option>
                <option value="flat">flat（均一）</option>
              </select>
            </FormControlWithHelp>
          ) : (
            <>
              <FormControlWithHelp
                label="入り比率"
                htmlFor="gpu-taper-in-ratio"
                rightValue={`${(settings.taperInRatio * 100).toFixed(0)}%`}
                helpText="ストローク全長に対する入り区間の割合（%）です。"
              >
                <input
                  id="gpu-taper-in-ratio"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.taperInRatio}
                  onChange={(e) => updateSetting('taperInRatio', parseFloat(e.target.value))}
                />
              </FormControlWithHelp>

          <FormControlWithHelp
            label="入り開始筆圧"
            htmlFor="gpu-taper-in-start"
            rightValue={`${settings.taperInStartPressure.toFixed(2)}`}
            helpText="ストローク書き始め（始端）の筆圧値です。"
          >
            <input
              id="gpu-taper-in-start"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.taperInStartPressure}
              onChange={(e) => updateSetting('taperInStartPressure', parseFloat(e.target.value))}
            />
          </FormControlWithHelp>

          <FormControlWithHelp
            label="抜き比率"
            htmlFor="gpu-taper-out-ratio"
            rightValue={`${(settings.taperOutRatio * 100).toFixed(0)}%`}
            helpText="ストローク全長に対する抜き区間の割合（%）です。"
          >
            <input
              id="gpu-taper-out-ratio"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.taperOutRatio}
              onChange={(e) => updateSetting('taperOutRatio', parseFloat(e.target.value))}
            />
          </FormControlWithHelp>

              <FormControlWithHelp
                label="抜き終了筆圧"
                htmlFor="gpu-taper-out-end"
                rightValue={`${settings.taperOutEndPressure.toFixed(2)}`}
                helpText="ストローク書き終わり（終端）の筆圧値です。"
              >
                <input
                  id="gpu-taper-out-end"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.taperOutEndPressure}
                  onChange={(e) => updateSetting('taperOutEndPressure', parseFloat(e.target.value))}
                />
              </FormControlWithHelp>
            </>
          )}

          <button
            type="button"
            className="btn-secondary"
            onClick={resetSettings}
            style={{ width: '100%', fontSize: 12 }}
          >
            パイプライン設定を既定値に戻す
          </button>
          </div>
          )}
        </div>

        {/* 4. 生入力データ JSON エディタ */}
        <div
          className={`panel-section json-section ${isJsonCollapsed ? 'collapsed' : ''}`}
        >
          <div className="section-header-row">
            <button
              type="button"
              className="collapsible-header"
              style={{ flex: 1 }}
              onClick={() => setIsJsonCollapsed((prev) => !prev)}
              aria-expanded={!isJsonCollapsed}
            >
              <h2 className="section-title" style={{ margin: 0 }}>
                ストローク入力 JSON
              </h2>
              <span
                className={`collapsible-chevron ${isJsonCollapsed ? 'collapsed' : ''}`}
              >
                ▼
              </span>
            </button>
            {!isJsonCollapsed && (
              <div style={{ display: 'flex', gap: '4px', marginLeft: '8px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: '12px', padding: '2px 8px' }}
                  onClick={handleApplyJson}
                >
                  適用
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: '12px', padding: '2px 8px' }}
                  onClick={handleCopyJson}
                >
                  {copyFeedback ?? 'コピー'}
                </button>
              </div>
            )}
          </div>
          {!isJsonCollapsed && (
            <>
              <div style={{ marginBottom: 8 }}>
                <label className="checkbox-label" style={{ color: '#334155' }}>
                  <input
                    id="gpu-apply-current-zoom"
                    type="checkbox"
                    checked={applyJsonWithCurrentZoom}
                    onChange={(e) => setApplyJsonWithCurrentZoom(e.target.checked)}
                  />
                  <span>現在のズーム倍率で適用</span>
                </label>
              </div>
              <textarea
                className={`json-textarea ${jsonError ? 'has-error' : ''}`}
                value={jsonText}
                onChange={(e) => {
                  setJsonText(e.target.value)
                  if (jsonError) setJsonError(null)
                }}
                spellCheck={false}
                rows={8}
              />
              {jsonError && <div className="json-error-msg">{jsonError}</div>}
            </>
          )}
        </div>
      </aside>

      <section className="canvas-workspace">
        <div className="canvas-stage-header">
          <span className="stage-hint">
            マウス、ペン、またはタッチでドストロークを入力してください。90度以上の角で自動分割されます。
          </span>
          <span className="stage-dimensions">
            {CANVAS_WIDTH} × {CANVAS_HEIGHT} px / {(viewport.scale * 100).toFixed(0)}%
          </span>
        </div>

        <div
          className="canvas-stack-container"
          style={{
            width: CANVAS_WIDTH,
            height: CANVAS_HEIGHT,
            position: 'relative',
            overflow: 'hidden',
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <CanvasGridBackground width={CANVAS_WIDTH} height={CANVAS_HEIGHT} viewport={viewport} />
          <canvas
            ref={glCanvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            style={{
              position: 'relative',
              zIndex: 1,
              width: '100%',
              height: '100%',
              display: 'block',
              touchAction: 'none',
              cursor: isSpacePressed ? 'grab' : 'crosshair',
            }}
            {...pointerHandlers}
          />
          <canvas
            ref={overlayCanvasRef}
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 2,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
            }}
          />
        </div>
        <p style={{ marginTop: 8, fontSize: 12, color: '#64748b' }}>
          左ドラッグ: 描画 ／ 中ドラッグ・Space+左ドラッグ: パン ／ ホイール: ズーム ／ 右ドラッグ・Alt+ホイール: 回転 ／ タッチ2本指: パン・ズーム・回転
        </p>
      </section>
    </div>
  )
}
