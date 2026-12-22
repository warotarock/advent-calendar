import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildSharedStrokePipelineOptions,
  CanvasGridBackground,
  DEFAULT_PIPELINE_PARAMS,
  DEFAULT_STAMP_PREVIEW_LINE_WIDTH,
  FormControlWithHelp,
  parseAndValidateRawStrokesJson,
  RawStrokeEntry,
  serializeRawStrokesToJson,
  usePipelineSettings,
  useStrokePointerInput,
  ViewportTransform,
  worldToScreenPoint,
} from '../shared'
import {
  applySmoothTaperedPressure,
  BezierTaperPreset,
  CatmullRomCurveType,
  createRealtimePressureEmulator,
  createStrokePipelineState,
  DEFAULT_ACCENT_PERIOD,
  finishStrokePipeline,
  PointerRawPoint,
  PressureEmulationOptions,
  PressureEmulationPattern,
  pushStrokePipeline,
  resetStrokePipelineState,
  runStrokePipeline,
  SavitzkyGolayAutoTuneMode,
  scaleViewDistance,
  StrokeInterpolationSpacingMode,
  StrokePipelineOptions,
  StrokePipelineResult,
  StrokePipelineState,
  StrokeProfileMode,
} from 'flex-stroke-input'

const EMULATION_SEED_STROKE_OFFSET = 97
const MIN_POINTER_MOVE_THRESHOLD_WORLD = 0.01
const MIN_ACCENT_PERIOD_WORLD = 1.0

const CANVAS_WIDTH = 720
const CANVAS_HEIGHT = 540

const INITIAL_VIEWPORT: ViewportTransform = {
  panX: 0,
  panY: 0,
  scale: 1,
  rotation: 0,
}

const STROKE_PALETTE = [
  { stroke: '#2563eb', point: '#1d4ed8' }, // 青
  { stroke: '#ea580c', point: '#c2410c' }, // オレンジ
  { stroke: '#16a34a', point: '#15803d' }, // 緑
  { stroke: '#9333ea', point: '#7e22ce' }, // 紫
  { stroke: '#db2777', point: '#be185d' }, // ピンク
  { stroke: '#0891b2', point: '#0e7490' }, // シアン
]

interface ProcessSectionProps {
  sectionKey: string
  title: string
  hasDetails: boolean
  isCollapsed: boolean
  onToggle: (key: string) => void
  primaryControl: React.ReactNode
  children?: React.ReactNode
}

const ProcessSection: React.FC<ProcessSectionProps> = ({
  sectionKey,
  title,
  hasDetails,
  isCollapsed,
  onToggle,
  primaryControl,
  children,
}) => (
  <div className="panel-section">
    <button
      type="button"
      className="collapsible-header"
      onClick={() => onToggle(sectionKey)}
      aria-expanded={hasDetails ? !isCollapsed : true}
    >
      <span className="pipeline-section-label">{title}</span>
      {hasDetails && (
        <span className={`collapsible-chevron ${isCollapsed ? 'collapsed' : ''}`}>▼</span>
      )}
    </button>

    <div style={{ marginTop: 6 }}>{primaryControl}</div>

    {hasDetails && !isCollapsed && children && (
      <div className="process-detail-box">{children}</div>
    )}
  </div>
)

interface DisplayOptions {
  showPoints: boolean
  showLines: boolean
  showPressureRadius: boolean
  showPointIndices: boolean
  showGrid: boolean
  showRawOverlay: boolean
  showSmoothedOverlay: boolean
  showCornerProtectionRanges: boolean
  showCornerMarkers: boolean
  showCornerAngles: boolean
  showLinearGuides: boolean
  colorCodeStrokes: boolean
}

/**
 * ポインタ入力を受け取り、各ステージのアルゴリズムおよび角分割を適用して結果を Canvas API で可視化・検証するページ
 */
export const StrokeInputPipelinePage: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  // 生のストロークデータ
  const [rawStrokeEntries, setRawStrokeEntries] = useState<RawStrokeEntry[]>([])
  const rawStrokes = useMemo(() => rawStrokeEntries.map((e) => e.points), [rawStrokeEntries])
  const [activeRawStroke, setActiveRawStroke] = useState<PointerRawPoint[] | null>(null)
  const activeRawStrokeRef = useRef<PointerRawPoint[] | null>(null)
  const pipelineStateRef = useRef<StrokePipelineState>(createStrokePipelineState())
  const activeStrokeOptionsRef = useRef<StrokePipelineOptions | null>(null)
  const activeEmulationOptionsRef = useRef<PressureEmulationOptions | null>(null)
  const activePressureEmulatorRef = useRef<
    ((points: readonly PointerRawPoint[]) => PointerRawPoint[]) | null
  >(null)
  const [activePipelineResult, setActivePipelineResult] = useState<StrokePipelineResult | null>(
    null
  )

  // 単一ストロークモード（新しい描画で過去のストロークを上書き）
  const [singleStrokeMode, setSingleStrokeMode] = useState<boolean>(false)

  // ビューポート変換（パン・ズーム・回転）
  const [viewport, setViewport] = useState<ViewportTransform>(INITIAL_VIEWPORT)

  // リアルタイム入力情報
  const [latestPoint, setLatestPoint] = useState<PointerRawPoint | null>(null)

  // 表示設定
  const [displayOptions, setDisplayOptions] = useState<DisplayOptions>({
    showPoints: true,
    showLines: true,
    showPressureRadius: true,
    showPointIndices: false,
    showGrid: true,
    showRawOverlay: true,
    showSmoothedOverlay: false,
    showCornerProtectionRanges: false,
    showCornerMarkers: true,
    showCornerAngles: true,
    showLinearGuides: false,
    colorCodeStrokes: true,
  })

  // ページ間で共有するパイプライン設定
  const { settings, updateSetting, resetSettings } = usePipelineSettings()
  const {
    smoothingEnabled,
    smoothingSpatialSigma,
    smoothingMaxDisplacement,
    smoothingIterations,
    smoothingCornerProtectionEnabled,
    smoothingBlockAcrossBarriers,
    smoothingProtectStartAngleDeg,
    smoothingProtectFullAngleDeg,
    rdpEnabled,
    rdpEpsilon,
    bilateralEnabled,
    spatialSigma,
    rangeSigma,
    interpolateEnabled,
    taperEnabled,
    profileMode,
    bezierPreset,
    taperApplyUnit,
    taperLengthUnit,
    taperInLength,
    taperInRatio,
    taperInStartPressure,
    taperOutLength,
    taperOutRatio,
    taperOutEndPressure,
    plateauStrength,
    plateauPercentile,
    enableCornerSplit,
    cornerDetectionMode,
    minCornerAngleDeg,
    maxCornerVertexCount,
    minTurnAngleForAccumulationDeg,
    arcFivePointSampleDistance,
    arcFivePointLocalCentroidRadius,
    arcFivePointMaxLinearDeviationDeg,
    arcFivePointEnableShortScale,
    arcFivePointEnableIntersectionFitting,
    interpolationStepLength,
    maxAnglePerStepDeg,
    enableMinSteps,
    curveType,
    subdivisionsPerSegment,
    spacingMode,
    widthStepRatio,
    minStepLength,
    sgEnabled,
    sgWindowRadius,
    sgPolyOrder,
    sgIterations,
    sgMaxDisplacement,
    sgEnableTurnGuard,
    sgFullApplyMaxTurnDeg,
    sgSkipMinTurnDeg,
    sgMinArcLengthWindowRatio,
    sgAutoTuneMode,
    sgAutoTuneMaxWindowRadius,
    sgAutoTuneMaxIterations,
    sgAutoTuneCurvatureRadiusRatio,
    enableIncrementalCommit,
    commitWindowLength,
    enableCornerCommit,
    enableWindowCommit,
  } = settings
  const isTaperEnabled = taperEnabled

  // UI 折りたたみ状態管理
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({
    emulation: true,
    smoothing: true,
    simplify: true,
    incremental: true,
    split: true,
    bilateral: true,
    interpolate: true,
    savitzkyGolay: true,
    taper: true,
    status: true,
    display: false,
    actions: false,
    json: true,
  })
  const [showAdvancedEmulation, setShowAdvancedEmulation] = useState<boolean>(false)

  const toggleSection = (key: string) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  // 筆圧エミュレーション（本ページ固有のテスト用設定）
  const [pressureEmulationPattern, setPressureEmulationPattern] =
    useState<PressureEmulationPattern>(DEFAULT_PIPELINE_PARAMS.pressureEmulation.pattern)
  const [emulationSeed, setEmulationSeed] = useState<number>(
    DEFAULT_PIPELINE_PARAMS.pressureEmulation.seed
  )
  const [constantPressure, setConstantPressure] = useState<number>(
    DEFAULT_PIPELINE_PARAMS.pressureEmulation.constantPressure
  )
  const [emulationNoiseLevel, setEmulationNoiseLevel] = useState<number | undefined>(
    DEFAULT_PIPELINE_PARAMS.pressureEmulation.noiseLevel
  )
  const [spikeProbability, setSpikeProbability] = useState<number>(
    DEFAULT_PIPELINE_PARAMS.pressureEmulation.spikeProbability
  )

  // 共有設定セッター
  const setSmoothingSpatialSigma = (v: number) => updateSetting('smoothingSpatialSigma', v)
  const setSmoothingMaxDisplacement = (v: number) => updateSetting('smoothingMaxDisplacement', v)
  const setSmoothingIterations = (v: number) => updateSetting('smoothingIterations', v)
  const setSmoothingCornerProtectionEnabled = (v: boolean) =>
    updateSetting('smoothingCornerProtectionEnabled', v)
  const setSmoothingBlockAcrossBarriers = (v: boolean) =>
    updateSetting('smoothingBlockAcrossBarriers', v)
  const setSmoothingProtectStartAngleDeg = (v: number) =>
    updateSetting('smoothingProtectStartAngleDeg', v)
  const setSmoothingProtectFullAngleDeg = (v: number) =>
    updateSetting('smoothingProtectFullAngleDeg', v)
  const setRdpEpsilon = (v: number) => updateSetting('rdpEpsilon', v)
  const setSpatialSigma = (v: number) => updateSetting('spatialSigma', v)
  const setRangeSigma = (v: number) => updateSetting('rangeSigma', v)
  const setProfileMode = (v: StrokeProfileMode) => updateSetting('profileMode', v)
  const setBezierPreset = (v: BezierTaperPreset) => updateSetting('bezierPreset', v)
  const setTaperApplyUnit = (v: 'group' | 'segment') => updateSetting('taperApplyUnit', v)
  const setTaperLengthUnit = (v: 'px' | 'ratio') => updateSetting('taperLengthUnit', v)
  const setTaperInLength = (v: number) => updateSetting('taperInLength', v)
  const setTaperInRatio = (v: number) => updateSetting('taperInRatio', v)
  const setTaperInStartPressure = (v: number) => updateSetting('taperInStartPressure', v)
  const setTaperOutLength = (v: number) => updateSetting('taperOutLength', v)
  const setTaperOutRatio = (v: number) => updateSetting('taperOutRatio', v)
  const setTaperOutEndPressure = (v: number) => updateSetting('taperOutEndPressure', v)
  const setPlateauStrength = (v: number) => updateSetting('plateauStrength', v)
  const setPlateauPercentile = (v: number) => updateSetting('plateauPercentile', v)
  const setEnableCornerSplit = (v: boolean) => updateSetting('enableCornerSplit', v)
  const setCornerDetectionMode = (v: typeof cornerDetectionMode) =>
    updateSetting('cornerDetectionMode', v)
  const setMinCornerAngleDeg = (v: number) => updateSetting('minCornerAngleDeg', v)
  const setMaxCornerVertexCount = (v: number) => updateSetting('maxCornerVertexCount', v)
  const setMinTurnAngleForAccumulationDeg = (v: number) =>
    updateSetting('minTurnAngleForAccumulationDeg', v)
  const setArcFivePointSampleDistance = (v: number) =>
    updateSetting('arcFivePointSampleDistance', v)
  const setArcFivePointLocalCentroidRadius = (v: number) =>
    updateSetting('arcFivePointLocalCentroidRadius', v)
  const setArcFivePointMaxLinearDeviationDeg = (v: number) =>
    updateSetting('arcFivePointMaxLinearDeviationDeg', v)
  const setArcFivePointEnableShortScale = (v: boolean) =>
    updateSetting('arcFivePointEnableShortScale', v)
  const setArcFivePointEnableIntersectionFitting = (v: boolean) =>
    updateSetting('arcFivePointEnableIntersectionFitting', v)
  const setInterpolationStepLength = (v: number) => updateSetting('interpolationStepLength', v)
  const setMaxAnglePerStepDeg = (v: number) => updateSetting('maxAnglePerStepDeg', v)
  const setEnableMinSteps = (v: boolean) => updateSetting('enableMinSteps', v)
  const setCurveType = (v: CatmullRomCurveType) => updateSetting('curveType', v)
  const setSubdivisionsPerSegment = (v: number) => updateSetting('subdivisionsPerSegment', v)
  const setSpacingMode = (v: StrokeInterpolationSpacingMode) => updateSetting('spacingMode', v)
  const setWidthStepRatio = (v: number) => updateSetting('widthStepRatio', v)
  const setMinStepLength = (v: number) => updateSetting('minStepLength', v)
  const setSgEnabled = (v: boolean) => updateSetting('sgEnabled', v)
  const setSgWindowRadius = (v: number) => updateSetting('sgWindowRadius', v)
  const setSgPolyOrder = (v: number) => updateSetting('sgPolyOrder', v)
  const setSgIterations = (v: number) => updateSetting('sgIterations', v)
  const setSgMaxDisplacement = (v: number) => updateSetting('sgMaxDisplacement', v)
  const setSgEnableTurnGuard = (v: boolean) => updateSetting('sgEnableTurnGuard', v)
  const setSgFullApplyMaxTurnDeg = (v: number) => updateSetting('sgFullApplyMaxTurnDeg', v)
  const setSgSkipMinTurnDeg = (v: number) => updateSetting('sgSkipMinTurnDeg', v)
  const setSgMinArcLengthWindowRatio = (v: number) => updateSetting('sgMinArcLengthWindowRatio', v)
  const setSgAutoTuneMode = (v: SavitzkyGolayAutoTuneMode) => updateSetting('sgAutoTuneMode', v)
  const setSgAutoTuneMaxWindowRadius = (v: number) =>
    updateSetting('sgAutoTuneMaxWindowRadius', v)
  const setSgAutoTuneMaxIterations = (v: number) => updateSetting('sgAutoTuneMaxIterations', v)
  const setSgAutoTuneCurvatureRadiusRatio = (v: number) =>
    updateSetting('sgAutoTuneCurvatureRadiusRatio', v)
  const [stampBaseLineWidth, setStampBaseLineWidth] = useState<number>(
    DEFAULT_STAMP_PREVIEW_LINE_WIDTH
  )
  const setEnableIncrementalCommit = (v: boolean) => updateSetting('enableIncrementalCommit', v)
  const setCommitWindowLength = (v: number) => updateSetting('commitWindowLength', v)
  const setEnableCornerCommit = (v: boolean) => updateSetting('enableCornerCommit', v)
  const setEnableWindowCommit = (v: boolean) => updateSetting('enableWindowCommit', v)

  // 全ステージ統合パイプラインに渡す設定オブジェクトを入力時ズーム倍率ごとに生成
  const buildStrokePipelineOptions = useCallback(
    (strokeViewScale = 1.0): StrokePipelineOptions =>
      buildSharedStrokePipelineOptions(settings, strokeViewScale, {
        width:
          spacingMode === 'width-adaptive'
            ? {
                enabled: true,
                baseLineWidth: stampBaseLineWidth,
                useProfileFactor: false,
              }
            : undefined,
      }),
    [settings, spacingMode, stampBaseLineWidth]
  )

  const pipelineResults = useMemo(
    () =>
      rawStrokeEntries.map((entry) =>
        runStrokePipeline(entry.points, {
          ...buildStrokePipelineOptions(entry.viewScale ?? 1.0),
          simulateIncremental: enableIncrementalCommit,
        })
      ),
    [rawStrokeEntries, buildStrokePipelineOptions, enableIncrementalCommit]
  )

  const preprocessedStrokes = useMemo(
    () => pipelineResults.map((r) => r.simplifiedPoints),
    [pipelineResults]
  )
  const preprocessedActiveStroke = activePipelineResult
    ? activePipelineResult.simplifiedPoints
    : null

  const detectedCorners = useMemo(
    () => pipelineResults.flatMap((r) => r.corners),
    [pipelineResults]
  )
  const activeSplitResult = useMemo(
    () =>
      activePipelineResult
        ? { strokes: activePipelineResult.splitStrokes, corners: activePipelineResult.corners }
        : null,
    [activePipelineResult]
  )

  const finalStrokes = useMemo(
    () => pipelineResults.flatMap((r) => r.strokes),
    [pipelineResults]
  )
  const activeFinalStrokes = activePipelineResult ? activePipelineResult.strokes : null

  // 点数集計
  const totalRawPoints =
    rawStrokes.reduce((acc, s) => acc + s.length, 0) + (activeRawStroke?.length ?? 0)
  const totalPreprocessedPoints =
    preprocessedStrokes.reduce((acc, s) => acc + s.length, 0) +
    (preprocessedActiveStroke?.length ?? 0)
  const totalFinalPoints =
    finalStrokes.reduce((acc, s) => acc + s.length, 0) +
    (activeSplitResult?.strokes.reduce((acc, s) => acc + s.length, 0) ?? 0)

  const reductionPercentage =
    totalRawPoints > 0
      ? (((totalRawPoints - totalPreprocessedPoints) / totalRawPoints) * 100).toFixed(1)
      : '0.0'

  // JSON表示・入力用テキスト（生ポインタ入力ストロークデータ）
  const [jsonText, setJsonText] = useState<string>('[]')
  const [jsonError, setJsonError] = useState<string | null>(null)
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null)
  const [applyJsonWithCurrentZoom, setApplyJsonWithCurrentZoom] = useState<boolean>(false)

  useEffect(() => {
    setJsonText(serializeRawStrokesToJson(rawStrokeEntries))
    setJsonError(null)
  }, [rawStrokeEntries])

  // Canvas 2D 描画処理
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const width = CANVAS_WIDTH
    const height = CANVAS_HEIGHT

    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr
      canvas.height = height * dpr
    }

    ctx.save()
    ctx.scale(dpr, dpr)

    // 背景クリア（背面グリッドを表示するため透過）
    ctx.clearRect(0, 0, width, height)

    const isRdpActive = rdpEnabled

    // 生データ（間引き前）のオーバーレイ表示
    if (displayOptions.showRawOverlay && (isRdpActive || enableCornerSplit)) {
      const allRawStrokes = [...rawStrokes]
      if (activeRawStroke && activeRawStroke.length > 0) {
        allRawStrokes.push(activeRawStroke)
      }

      ctx.save()
      allRawStrokes.forEach((stroke) => {
        if (stroke.length === 0) return

        if (stroke.length > 1) {
          ctx.beginPath()
          const p0 = worldToScreenPoint(stroke[0].x, stroke[0].y, viewport)
          ctx.moveTo(p0.x, p0.y)
          for (let i = 1; i < stroke.length; i++) {
            const pi = worldToScreenPoint(stroke[i].x, stroke[i].y, viewport)
            ctx.lineTo(pi.x, pi.y)
          }
          ctx.strokeStyle = '#e2e8f0'
          ctx.lineWidth = 1
          ctx.setLineDash([2, 2])
          ctx.stroke()
          ctx.setLineDash([])
        }

        ctx.fillStyle = '#cbd5e1'
        stroke.forEach((pt) => {
          const sp = worldToScreenPoint(pt.x, pt.y, viewport)
          ctx.beginPath()
          ctx.arc(sp.x, sp.y, 1.8, 0, Math.PI * 2)
          ctx.fill()
        })
      })
      ctx.restore()
    }

    // 座標スムージング後の点列オーバーレイ表示
    if (displayOptions.showSmoothedOverlay) {
      const smoothedList = pipelineResults.map((r) => r.smoothedPoints)
      if (activePipelineResult?.smoothedPoints) {
        smoothedList.push(activePipelineResult.smoothedPoints)
      }

      ctx.save()
      smoothedList.forEach((stroke) => {
        if (stroke.length === 0) return
        if (stroke.length > 1) {
          ctx.beginPath()
          const p0 = worldToScreenPoint(stroke[0].x, stroke[0].y, viewport)
          ctx.moveTo(p0.x, p0.y)
          for (let i = 1; i < stroke.length; i++) {
            const pi = worldToScreenPoint(stroke[i].x, stroke[i].y, viewport)
            ctx.lineTo(pi.x, pi.y)
          }
          ctx.strokeStyle = '#06b6d4'
          ctx.lineWidth = 1.4
          ctx.stroke()
        }
        ctx.fillStyle = '#0891b2'
        stroke.forEach((pt) => {
          const sp = worldToScreenPoint(pt.x, pt.y, viewport)
          ctx.beginPath()
          ctx.arc(sp.x, sp.y, 2.0, 0, Math.PI * 2)
          ctx.fill()
        })
      })
      ctx.restore()
    }

    // 5点幾何モデルによる角保護候補範囲 [a, b] の可視化
    if (displayOptions.showCornerProtectionRanges) {
      const resultEntries = [...pipelineResults]
      if (activePipelineResult) {
        resultEntries.push(activePipelineResult)
      }
      ctx.save()
      resultEntries.forEach((res) => {
        const pts = res.smoothedPoints
        res.cornerProtectionClusters.forEach((cluster) => {
          for (let k = cluster.startIndex; k <= cluster.endIndex && k < pts.length; k++) {
            const sp = worldToScreenPoint(pts[k].x, pts[k].y, viewport)
            const isPeak = k === cluster.peakIndex
            ctx.beginPath()
            ctx.arc(sp.x, sp.y, isPeak ? 6.0 : 4.0, 0, Math.PI * 2)
            ctx.fillStyle = isPeak
              ? 'rgba(239, 68, 68, 0.35)'
              : 'rgba(245, 158, 11, 0.28)'
            ctx.fill()
            if (isPeak) {
              ctx.strokeStyle = '#dc2626'
              ctx.lineWidth = 1.2
              ctx.stroke()
            }
          }
        })
      })
      ctx.restore()
    }

    // 確定済みストロークと描画中ストロークのリスト
    const renderedStrokes = [...finalStrokes]
    if (activeFinalStrokes && activeFinalStrokes.length > 0) {
      renderedStrokes.push(...activeFinalStrokes)
    }

    // 各ストロークの描画
    renderedStrokes.forEach((stroke, strokeIdx) => {
      if (stroke.length === 0) return

      const colorIdx = displayOptions.colorCodeStrokes
        ? strokeIdx % STROKE_PALETTE.length
        : 0
      const strokeColor = STROKE_PALETTE[colorIdx].stroke
      const pointColor = STROKE_PALETTE[colorIdx].point

      // 折れ線描画
      if (displayOptions.showLines && stroke.length > 1) {
        ctx.beginPath()
        const p0 = worldToScreenPoint(stroke[0].x, stroke[0].y, viewport)
        ctx.moveTo(p0.x, p0.y)
        for (let i = 1; i < stroke.length; i++) {
          const pi = worldToScreenPoint(stroke[i].x, stroke[i].y, viewport)
          ctx.lineTo(pi.x, pi.y)
        }
        ctx.strokeStyle = strokeColor
        ctx.lineWidth = 2.2
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.stroke()
      }

      // 太さ連動モード時は各出力頂点のスタンプ外径円を背景に描画して重なりを可視化
      if (spacingMode === 'width-adaptive') {
        stroke.forEach((pt) => {
          if (pt.lineWidth === undefined) return
          const sp = worldToScreenPoint(pt.x, pt.y, viewport)
          const stampRadius = (pt.lineWidth * 0.5) * viewport.scale
          ctx.beginPath()
          ctx.arc(sp.x, sp.y, stampRadius, 0, Math.PI * 2)
          ctx.strokeStyle = `${strokeColor}33`
          ctx.lineWidth = 1
          ctx.stroke()
        })
      }

      // 入力点ドット描画
      if (displayOptions.showPoints) {
        stroke.forEach((pt, ptIdx) => {
          const sp = worldToScreenPoint(pt.x, pt.y, viewport)
          const radius = displayOptions.showPressureRadius
            ? Math.max(1.5, pt.pressure * 12)
            : 3.5

          ctx.beginPath()
          ctx.arc(sp.x, sp.y, radius, 0, Math.PI * 2)
          ctx.fillStyle = pointColor
          ctx.fill()

          if (displayOptions.showPointIndices) {
            ctx.font = '10px monospace'
            ctx.fillStyle = '#64748b'
            ctx.fillText(String(ptIdx), sp.x + radius + 2, sp.y - radius - 2)
          }
        })
      }
    })

    // 推定された角マーカー（緑丸・ひし形）および角度ラベルの描画
    if (
      enableCornerSplit &&
      (displayOptions.showCornerMarkers ||
        displayOptions.showCornerAngles ||
        displayOptions.showLinearGuides)
    ) {
      const cornersToDraw = [...detectedCorners]
      if (activeSplitResult && activeSplitResult.corners.length > 0) {
        cornersToDraw.push(...activeSplitResult.corners)
      }

      cornersToDraw.forEach((corner) => {
        const sp = worldToScreenPoint(corner.cornerPoint.x, corner.cornerPoint.y, viewport)
        const x = sp.x
        const y = sp.y
        const size = 3.5

        ctx.save()
        if (displayOptions.showCornerMarkers) {
          if (corner.cornerType === 'single-vertex') {
            // 単一頂点角: 丸マーカー（エメラルドグリーン）
            ctx.beginPath()
            ctx.arc(x, y, 2.5, 0, Math.PI * 2)
            ctx.fillStyle = '#10b981'
            ctx.fill()
          } else {
            // 複数頂点角: ひし形マーカー（交点推定成功はスカイブルー、フォールバックはアンバー）
            ctx.beginPath()
            ctx.moveTo(x, y - size)
            ctx.lineTo(x + size, y)
            ctx.lineTo(x, y + size)
            ctx.lineTo(x - size, y)
            ctx.closePath()

            ctx.fillStyle = corner.isIntersectionFitted
              ? '#0284c7' // 交点推定成功: スカイブルー
              : '#f59e0b' // フォールバック点: アンバー
            ctx.fill()
          }
        }

        // 角度ラベル
        if (displayOptions.showCornerAngles) {
          ctx.font = 'bold 10px monospace'
          ctx.fillStyle = '#0f172a'
          const label = `${Math.abs(corner.turnAngleDeg).toFixed(0)}°`
          ctx.fillText(label, x + size + 3, y + 3)
        }

        // 直線ガイド線の描画（複数頂点の交点推定時のみ）
        if (displayOptions.showLinearGuides && corner.cornerType === 'multi-vertex') {
          ctx.strokeStyle = 'rgba(2, 132, 199, 0.4)'
          ctx.lineWidth = 1
          ctx.setLineDash([3, 3])

          // 進入直線
          ctx.beginPath()
          const inStart = worldToScreenPoint(
            corner.incomingLine.origin[0],
            corner.incomingLine.origin[1],
            viewport
          )
          ctx.moveTo(inStart.x, inStart.y)
          ctx.lineTo(x, y)
          ctx.stroke()

          // 脱出直線
          ctx.beginPath()
          ctx.moveTo(x, y)
          const outEnd = worldToScreenPoint(
            corner.outgoingLine.origin[0],
            corner.outgoingLine.origin[1],
            viewport
          )
          ctx.lineTo(outEnd.x, outEnd.y)
          ctx.stroke()

          ctx.setLineDash([])
        }
        ctx.restore()
      })
    }

    ctx.restore()
  }, [
    finalStrokes,
    detectedCorners,
    activeSplitResult,
    activeFinalStrokes,
    pipelineResults,
    activePipelineResult,
    rawStrokes,
    activeRawStroke,
    displayOptions,
    rdpEnabled,
    enableCornerSplit,
    spacingMode,
    viewport,
  ])

  // アニメーションフレームでの描画トリガー
  useEffect(() => {
    let animId: number
    const draw = () => {
      renderCanvas()
      animId = requestAnimationFrame(draw)
    }
    animId = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(animId)
  }, [renderCanvas])

  const { isSpacePressed, handlers: pointerHandlers } = useStrokePointerInput({
    canvasWidth: CANVAS_WIDTH,
    canvasHeight: CANVAS_HEIGHT,
    viewport,
    enableViewportGestures: true,
    onViewportChange: setViewport,
    moveThreshold: scaleViewDistance(
      DEFAULT_PIPELINE_PARAMS.input.baseMoveThreshold,
      viewport.scale,
      MIN_POINTER_MOVE_THRESHOLD_WORLD
    ),
    nonPenPressure: 0.5,
    onHoverPoint: setLatestPoint,
    onStrokeStart: (initialPoints) => {
      const nextStrokeIndex = singleStrokeMode ? 0 : rawStrokeEntries.length
      if (singleStrokeMode) {
        setRawStrokeEntries([])
      }
      resetStrokePipelineState(pipelineStateRef.current)
      const options = buildStrokePipelineOptions(viewport.scale)
      activeStrokeOptionsRef.current = options

      const emulationOptions: PressureEmulationOptions = {
        pattern: pressureEmulationPattern,
        seed: emulationSeed + nextStrokeIndex * EMULATION_SEED_STROKE_OFFSET,
        constantPressure,
        noiseLevel: emulationNoiseLevel,
        spikeProbability,
        accentPeriod: scaleViewDistance(
          DEFAULT_ACCENT_PERIOD,
          viewport.scale,
          MIN_ACCENT_PERIOD_WORLD
        ),
      }
      activeEmulationOptionsRef.current = emulationOptions
      const realtimeEmulator =
        pressureEmulationPattern !== 'raw' && pressureEmulationPattern !== 'smooth-tapered'
          ? createRealtimePressureEmulator(emulationOptions)
          : null
      activePressureEmulatorRef.current = realtimeEmulator

      const preparedInitialPoints = realtimeEmulator
        ? realtimeEmulator(initialPoints)
        : [...initialPoints]
      const res = pushStrokePipeline(pipelineStateRef.current, preparedInitialPoints, options)
      activeRawStrokeRef.current = preparedInitialPoints
      setActiveRawStroke(activeRawStrokeRef.current)
      setActivePipelineResult(res)
    },
    onStrokeMove: (newPoints) => {
      const realtimeEmulator = activePressureEmulatorRef.current
      const preparedPoints = realtimeEmulator ? realtimeEmulator(newPoints) : newPoints
      const next = activeRawStrokeRef.current
        ? [...activeRawStrokeRef.current, ...preparedPoints]
        : [...preparedPoints]
      activeRawStrokeRef.current = next
      setActiveRawStroke(next)
      const options = activeStrokeOptionsRef.current ?? buildStrokePipelineOptions(viewport.scale)
      const res = pushStrokePipeline(pipelineStateRef.current, preparedPoints, options)
      setActivePipelineResult(res)
    },
    onStrokeEnd: () => {
      const finished = activeRawStrokeRef.current
      const options = activeStrokeOptionsRef.current
      const emulationOptions = activeEmulationOptionsRef.current
      activeRawStrokeRef.current = null
      activeStrokeOptionsRef.current = null
      activeEmulationOptionsRef.current = null
      activePressureEmulatorRef.current = null
      if (options) {
        finishStrokePipeline(pipelineStateRef.current, options)
      } else {
        resetStrokePipelineState(pipelineStateRef.current)
      }
      setActiveRawStroke(null)
      setActivePipelineResult(null)
      if (finished && finished.length > 0) {
        const finalizedPoints =
          emulationOptions?.pattern === 'smooth-tapered'
            ? applySmoothTaperedPressure(finished, emulationOptions)
            : finished
        setRawStrokeEntries((prev) => [
          ...prev,
          { points: finalizedPoints, viewScale: viewport.scale },
        ])
      }
    },
  })

  // ビューポートリセット
  const handleResetViewport = () => {
    setViewport(INITIAL_VIEWPORT)
  }

  // キャンバスクリア
  const handleClear = () => {
    activeRawStrokeRef.current = null
    activeStrokeOptionsRef.current = null
    activeEmulationOptionsRef.current = null
    activePressureEmulatorRef.current = null
    resetStrokePipelineState(pipelineStateRef.current)
    setRawStrokeEntries([])
    setActiveRawStroke(null)
    setActivePipelineResult(null)
    setLatestPoint(null)
  }

  // 直前ストロークのUndo
  const handleUndo = () => {
    setRawStrokeEntries((prev) => prev.slice(0, prev.length - 1))
  }

  // JSONコピー
  const handleCopyJson = () => {
    navigator.clipboard.writeText(jsonText).then(() => {
      setCopyFeedback('コピーしました')
      setTimeout(() => setCopyFeedback(null), 2000)
    })
  }

  // JSON適用（既に入力済みのストロークを全て破棄し、生入力データとして再現）
  const handleApplyJson = () => {
    const res = parseAndValidateRawStrokesJson(jsonText)
    if (!res.ok) {
      setJsonError(res.error)
      return
    }
    setJsonError(null)
    activeRawStrokeRef.current = null
    activeStrokeOptionsRef.current = null
    activeEmulationOptionsRef.current = null
    activePressureEmulatorRef.current = null
    resetStrokePipelineState(pipelineStateRef.current)
    setActiveRawStroke(null)
    setActivePipelineResult(null)
    const appliedEntries: RawStrokeEntry[] = res.strokes.map((entry) => ({
      points: entry.points,
      viewScale: applyJsonWithCurrentZoom ? viewport.scale : (entry.viewScale ?? 1.0),
    }))
    setRawStrokeEntries(appliedEntries)
    const lastEntry = appliedEntries[appliedEntries.length - 1]
    const lastPt =
      lastEntry && lastEntry.points.length > 0
        ? lastEntry.points[lastEntry.points.length - 1]
        : null
    setLatestPoint(lastPt)
  }

  return (
    <div className="page-split-layout">
      {/* 左ペイン：設定・ステータスパネル */}
      <aside className="control-panel">
        {/* パイプライン設定ラベル */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            margin: '0 2px -4px',
            paddingLeft: '2px',
          }}
        >
          <div className="section-title" style={{ margin: 0 }}>
            パイプライン設定
          </div>
          <button
            type="button"
            className="btn-secondary"
            style={{ fontSize: '11px', padding: '2px 8px' }}
            onClick={resetSettings}
          >
            既定値に戻す
          </button>
        </div>

        {/* 各処理単位を独立したセクション枠として表示 */}

        {/* 筆圧エミュレーション */}
        <ProcessSection
          sectionKey="emulation"
          title="筆圧エミュレーション"
          hasDetails={pressureEmulationPattern !== 'raw'}
          isCollapsed={!!collapsedSections.emulation}
          onToggle={toggleSection}
          primaryControl={
            <select
              id="pressure-emulation-select"
              value={pressureEmulationPattern}
              onChange={(e) =>
                setPressureEmulationPattern(e.target.value as PressureEmulationPattern)
              }
              style={{
                width: '100%',
                padding: '4px 6px',
                borderRadius: '4px',
                border: '1px solid #cbd5e1',
                fontSize: '12px',
                backgroundColor: '#ffffff',
              }}
            >
              <option value="raw">実デバイス入力 (無効)</option>
              <option value="smooth-tapered">エミュレート: 滑らかな入り抜き</option>
              <option value="mild-jitter">エミュレート: 軽度ジッター付き</option>
              <option value="severe-noise">エミュレート: 重度ノイズ・スパイク</option>
              <option value="mid-accent">エミュレート: 中盤アクセント付き</option>
              <option value="constant">エミュレート: 固定筆圧</option>
            </select>
          }
        >
          <div className="form-control" style={{ margin: 0 }}>
            <div style={{ fontSize: '10px', color: '#64748b', marginBottom: '4px' }}>
              新規入力にのみ適用されます（「滑らかな入り抜き」は入力完了時に適用）。
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '11px',
                color: '#64748b',
              }}
            >
              <span>乱数シード: {emulationSeed}</span>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '2px 6px', fontSize: '11px' }}
                  onClick={() => setEmulationSeed((s) => (s + 101) % 100000)}
                >
                  シード変更
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '2px 6px', fontSize: '11px' }}
                  onClick={() => setShowAdvancedEmulation((v) => !v)}
                >
                  {showAdvancedEmulation ? '詳細を閉じる' : '詳細設定'}
                </button>
              </div>
            </div>

            {showAdvancedEmulation && (
              <div
                style={{
                  marginTop: '6px',
                  paddingTop: '6px',
                  borderTop: '1px dashed #cbd5e1',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                {pressureEmulationPattern === 'constant' && (
                  <div className="form-control" style={{ margin: 0 }}>
                    <div className="form-label-row">
                      <label htmlFor="emu-constant">固定筆圧値</label>
                      <span className="value-text">{constantPressure.toFixed(2)}</span>
                    </div>
                    <input
                      id="emu-constant"
                      type="range"
                      min={0.05}
                      max={1.0}
                      step={0.05}
                      value={constantPressure}
                      onChange={(e) => setConstantPressure(parseFloat(e.target.value))}
                    />
                  </div>
                )}

                {(pressureEmulationPattern === 'mild-jitter' ||
                  pressureEmulationPattern === 'severe-noise' ||
                  pressureEmulationPattern === 'mid-accent') && (
                  <div className="form-control" style={{ margin: 0 }}>
                    <div className="form-label-row">
                      <label htmlFor="emu-noise">ノイズ標準偏差</label>
                      <span className="value-text">
                        {emulationNoiseLevel !== undefined
                          ? emulationNoiseLevel.toFixed(3)
                          : 'デフォルト'}
                      </span>
                    </div>
                    <input
                      id="emu-noise"
                      type="range"
                      min={0}
                      max={0.3}
                      step={0.01}
                      value={emulationNoiseLevel ?? 0.06}
                      onChange={(e) => setEmulationNoiseLevel(parseFloat(e.target.value))}
                    />
                  </div>
                )}

                {pressureEmulationPattern === 'severe-noise' && (
                  <div className="form-control" style={{ margin: 0 }}>
                    <div className="form-label-row">
                      <label htmlFor="emu-spike">スパイク発生確率</label>
                      <span className="value-text">{(spikeProbability * 100).toFixed(0)}%</span>
                    </div>
                    <input
                      id="emu-spike"
                      type="range"
                      min={0}
                      max={0.5}
                      step={0.02}
                      value={spikeProbability}
                      onChange={(e) => setSpikeProbability(parseFloat(e.target.value))}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </ProcessSection>

        {/* 座標スムージング */}
        <ProcessSection
          sectionKey="smoothing"
          title="座標スムージング"
          hasDetails={smoothingEnabled}
          isCollapsed={!!collapsedSections.smoothing}
          onToggle={toggleSection}
          primaryControl={
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${!smoothingEnabled ? 'active' : ''}`}
                onClick={() => updateSetting('smoothingEnabled', false)}
              >
                OFF
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${smoothingEnabled ? 'active' : ''}`}
                onClick={() => updateSetting('smoothingEnabled', true)}
              >
                Taubin 平滑化
              </button>
            </div>
          }
        >
          <FormControlWithHelp
            label="空間影響半径 σ_s"
            htmlFor="smooth-spatial-sigma"
            rightValue={`${smoothingSpatialSigma.toFixed(1)} px`}
            helpText="平滑化時に周辺点を参照する弧長距離の標準偏差です。ズーム倍率に応じてワールド座標へ換算されます。"
          >
            <input
              id="smooth-spatial-sigma"
              type="range"
              min={1.0}
              max={20.0}
              step={0.5}
              value={smoothingSpatialSigma}
              onChange={(e) => setSmoothingSpatialSigma(parseFloat(e.target.value))}
            />
          </FormControlWithHelp>

          <FormControlWithHelp
            label="最大変位クランプ"
            htmlFor="smooth-max-disp"
            rightValue={`${smoothingMaxDisplacement.toFixed(1)} px`}
            helpText="元の入力点から座標を動かす最大許容距離です。ズーム倍率に応じてワールド座標へ換算されます。"
          >
            <input
              id="smooth-max-disp"
              type="range"
              min={0.5}
              max={8.0}
              step={0.25}
              value={smoothingMaxDisplacement}
              onChange={(e) => setSmoothingMaxDisplacement(parseFloat(e.target.value))}
            />
          </FormControlWithHelp>

          <div className="form-control" style={{ margin: 0 }}>
            <div className="form-label-row">
              <label htmlFor="smooth-iterations">Taubin 反復回数</label>
              <span className="value-text">{smoothingIterations} 回</span>
            </div>
            <input
              id="smooth-iterations"
              type="range"
              min={1}
              max={5}
              step={1}
              value={smoothingIterations}
              onChange={(e) => setSmoothingIterations(parseInt(e.target.value, 10))}
            />
          </div>

          <div style={{ borderTop: '1px dashed #cbd5e1', paddingTop: '6px' }}>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={smoothingCornerProtectionEnabled}
                onChange={(e) => setSmoothingCornerProtectionEnabled(e.target.checked)}
              />
              <span>5点幾何モデルで角を保護</span>
            </label>
          </div>

          {smoothingCornerProtectionEnabled && (
            <>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={smoothingBlockAcrossBarriers}
                  onChange={(e) => setSmoothingBlockAcrossBarriers(e.target.checked)}
                />
                <span>角を跨ぐ点混合を遮断</span>
              </label>

              <FormControlWithHelp
                label="保護開始角"
                htmlFor="smooth-protect-start"
                rightValue={`${smoothingProtectStartAngleDeg.toFixed(0)}°`}
                helpText="この角度以上の折れからスムージング強度を段階的に減衰させます。"
              >
                <input
                  id="smooth-protect-start"
                  type="range"
                  min={15}
                  max={65}
                  step={5}
                  value={smoothingProtectStartAngleDeg}
                  onChange={(e) => setSmoothingProtectStartAngleDeg(parseFloat(e.target.value))}
                />
              </FormControlWithHelp>

              <FormControlWithHelp
                label="完全保護角"
                htmlFor="smooth-protect-full"
                rightValue={`${smoothingProtectFullAngleDeg.toFixed(0)}°`}
                helpText="この角度以上の角では頂点位置を完全固定します（分割閾値以下へ自動連動制限されます）。"
              >
                <input
                  id="smooth-protect-full"
                  type="range"
                  min={25}
                  max={95}
                  step={5}
                  value={smoothingProtectFullAngleDeg}
                  onChange={(e) => setSmoothingProtectFullAngleDeg(parseFloat(e.target.value))}
                />
              </FormControlWithHelp>

              {!(enableCornerSplit && cornerDetectionMode === 'arc-five-point') && (
                <FormControlWithHelp
                  label="5点サンプル距離 d"
                  htmlFor="smooth-five-point-sample-dist"
                  rightValue={`${arcFivePointSampleDistance.toFixed(1)} px`}
                  helpText="5点幾何モデルで評価点から前後2点ずつサンプルする弧長間隔です（ストローク分割設定と共通）。"
                >
                  <input
                    id="smooth-five-point-sample-dist"
                    type="range"
                    min={4.0}
                    max={32.0}
                    step={1.0}
                    value={arcFivePointSampleDistance}
                    onChange={(e) => setArcFivePointSampleDistance(parseFloat(e.target.value))}
                  />
                </FormControlWithHelp>
              )}
            </>
          )}
        </ProcessSection>

        {/* 頂点間引き */}
        <ProcessSection
          sectionKey="simplify"
          title="頂点間引き"
          hasDetails={rdpEnabled}
          isCollapsed={!!collapsedSections.simplify}
          onToggle={toggleSection}
          primaryControl={
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${!rdpEnabled ? 'active' : ''}`}
                onClick={() => updateSetting('rdpEnabled', false)}
              >
                OFF
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${rdpEnabled ? 'active' : ''}`}
                onClick={() => updateSetting('rdpEnabled', true)}
              >
                Ramer–Douglas–Peucker
              </button>
            </div>
          }
        >
          <div className="form-control" style={{ margin: 0 }}>
            <div className="form-label-row">
              <label htmlFor="rdp-epsilon">許容誤差 ε (epsilon)</label>
              <span className="value-text">{rdpEpsilon.toFixed(1)} px</span>
            </div>
            <input
              id="rdp-epsilon"
              type="range"
              min={0.5}
              max={20.0}
              step={0.5}
              value={rdpEpsilon}
              onChange={(e) => setRdpEpsilon(parseFloat(e.target.value))}
            />
          </div>
        </ProcessSection>

        {/* インクリメンタル確定 */}
        <ProcessSection
          sectionKey="incremental"
          title="インクリメンタル確定"
          hasDetails={enableIncrementalCommit}
          isCollapsed={!!collapsedSections.incremental}
          onToggle={toggleSection}
          primaryControl={
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${!enableIncrementalCommit ? 'active' : ''}`}
                onClick={() => setEnableIncrementalCommit(false)}
              >
                無効
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${enableIncrementalCommit ? 'active' : ''}`}
                onClick={() => setEnableIncrementalCommit(true)}
              >
                順次確定
              </button>
            </div>
          }
        >
          <FormControlWithHelp
            label="確定ウィンドウ長"
            htmlFor="pipeline-commit-window"
            rightValue={`${commitWindowLength.toFixed(0)} px`}
            helpText="ペン先からこのアーク長以上手前にある安定キーポイントを順次確定します。"
          >
            <input
              id="pipeline-commit-window"
              type="range"
              min={40}
              max={250}
              step={10}
              value={commitWindowLength}
              onChange={(e) => setCommitWindowLength(parseFloat(e.target.value))}
            />
          </FormControlWithHelp>

          <label className="checkbox-label" style={{ fontSize: 12, color: '#475569' }}>
            <input
              type="checkbox"
              checked={enableCornerCommit}
              onChange={(e) => setEnableCornerCommit(e.target.checked)}
            />
            <span>角（90°以上）の検出で即時確定</span>
          </label>

          <label className="checkbox-label" style={{ fontSize: 12, color: '#475569' }}>
            <input
              type="checkbox"
              checked={enableWindowCommit}
              onChange={(e) => setEnableWindowCommit(e.target.checked)}
            />
            <span>ウィンドウ長超過で順次確定</span>
          </label>
        </ProcessSection>

        {/* ストローク分割 */}
        <ProcessSection
          sectionKey="split"
          title="ストローク分割"
          hasDetails={enableCornerSplit}
          isCollapsed={!!collapsedSections.split}
          onToggle={toggleSection}
          primaryControl={
            <div className="pipeline-btn-group stroke-split-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${!enableCornerSplit ? 'active' : ''}`}
                onClick={() => setEnableCornerSplit(false)}
              >
                OFF
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${
                  enableCornerSplit && cornerDetectionMode === 'arc-five-point' ? 'active' : ''
                }`}
                onClick={() => {
                  setEnableCornerSplit(true)
                  setCornerDetectionMode('arc-five-point')
                }}
              >
                arc-five-point
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${
                  enableCornerSplit && cornerDetectionMode === 'adjacent-turn' ? 'active' : ''
                }`}
                onClick={() => {
                  setEnableCornerSplit(true)
                  setCornerDetectionMode('adjacent-turn')
                }}
              >
                adjacent-turn
              </button>
            </div>
          }
        >
          <div className="form-control" style={{ margin: 0 }}>
            <div className="form-label-row">
              <label htmlFor="min-corner-angle">角度の閾値</label>
              <span className="value-text">{minCornerAngleDeg.toFixed(0)}°</span>
            </div>
            <input
              id="min-corner-angle"
              type="range"
              min={60}
              max={120}
              step={5}
              value={minCornerAngleDeg}
              onChange={(e) => setMinCornerAngleDeg(parseFloat(e.target.value))}
            />
          </div>

          {cornerDetectionMode === 'adjacent-turn' ? (
            <>
              <div className="form-control" style={{ margin: 0 }}>
                <div className="form-label-row">
                  <label htmlFor="max-corner-vertex-count">角度の累積をとる頂点数</label>
                  <span className="value-text">{maxCornerVertexCount} 頂点</span>
                </div>
                <input
                  id="max-corner-vertex-count"
                  type="range"
                  min={1}
                  max={6}
                  step={1}
                  value={maxCornerVertexCount}
                  onChange={(e) => setMaxCornerVertexCount(parseInt(e.target.value, 10))}
                />
                <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                  {maxCornerVertexCount === 1 && '単一頂点角のみ分割（交点推定なし）'}
                  {maxCornerVertexCount === 2 &&
                    '最大2頂点の面取り角まで許容（推奨・円弧を排除）'}
                  {maxCornerVertexCount >= 3 &&
                    `${maxCornerVertexCount}頂点にまたがる緩やかな曲がりも角として許容`}
                </div>
              </div>

              <FormControlWithHelp
                label="累積開始最小偏向角"
                htmlFor="min-turn-accum-deg"
                rightValue={`${minTurnAngleForAccumulationDeg.toFixed(1)}°`}
                helpText="複数頂点による面取り角を検出する際、各頂点の偏向角がこの角度以上である場合に曲がり区間の累積を開始します。値が小さいほど緩やかな曲がりから累積を開始し、大きいほど急な屈曲のみを対象とします。"
              >
                <input
                  id="min-turn-accum-deg"
                  type="range"
                  min={0.5}
                  max={15.0}
                  step={0.5}
                  value={minTurnAngleForAccumulationDeg}
                  onChange={(e) => setMinTurnAngleForAccumulationDeg(parseFloat(e.target.value))}
                />
              </FormControlWithHelp>
            </>
          ) : (
            <>
              <FormControlWithHelp
                label="5点サンプル距離 d"
                htmlFor="five-point-sample-dist"
                rightValue={`${arcFivePointSampleDistance.toFixed(1)} px`}
                helpText="評価点から前後2点ずつサンプルする弧長間隔です。ズーム倍率に応じてワールド座標へ換算されます。"
              >
                <input
                  id="five-point-sample-dist"
                  type="range"
                  min={4.0}
                  max={32.0}
                  step={1.0}
                  value={arcFivePointSampleDistance}
                  onChange={(e) => setArcFivePointSampleDistance(parseFloat(e.target.value))}
                />
              </FormControlWithHelp>

              <FormControlWithHelp
                label="局所重心半径"
                htmlFor="five-point-centroid-radius"
                rightValue={`${arcFivePointLocalCentroidRadius.toFixed(1)} px`}
                helpText="各サンプル位置のマイクロジッター吸収用平均半径です。ズーム倍率に応じて換算されます。"
              >
                <input
                  id="five-point-centroid-radius"
                  type="range"
                  min={0.0}
                  max={4.0}
                  step={0.5}
                  value={arcFivePointLocalCentroidRadius}
                  onChange={(e) => setArcFivePointLocalCentroidRadius(parseFloat(e.target.value))}
                />
              </FormControlWithHelp>

              <FormControlWithHelp
                label="前後直線許容角"
                htmlFor="five-point-max-linear-deg"
                rightValue={`${arcFivePointMaxLinearDeviationDeg.toFixed(0)}°`}
                helpText="前後レッグの直線性条件（②）で許容する最大折れ角です。小さいほど円弧を厳しく除外します。"
              >
                <input
                  id="five-point-max-linear-deg"
                  type="range"
                  min={5}
                  max={40}
                  step={1}
                  value={arcFivePointMaxLinearDeviationDeg}
                  onChange={(e) => setArcFivePointMaxLinearDeviationDeg(parseFloat(e.target.value))}
                />
              </FormControlWithHelp>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={arcFivePointEnableShortScale}
                  onChange={(e) => setArcFivePointEnableShortScale(e.target.checked)}
                />
                <span>短辺・連続角の縮小スケール補完</span>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={arcFivePointEnableIntersectionFitting}
                  onChange={(e) => setArcFivePointEnableIntersectionFitting(e.target.checked)}
                />
                <span>面取り角で直線交点推定を併用</span>
              </label>
            </>
          )}

          <div
            style={{
              borderTop: '1px dashed #cbd5e1',
              paddingTop: '6px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            <div className="inline-settings-row">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={displayOptions.colorCodeStrokes}
                  onChange={(e) =>
                    setDisplayOptions((prev) => ({
                      ...prev,
                      colorCodeStrokes: e.target.checked,
                    }))
                  }
                />
                <span>分割ストロークを色分け</span>
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={displayOptions.showCornerMarkers}
                  onChange={(e) =>
                    setDisplayOptions((prev) => ({
                      ...prev,
                      showCornerMarkers: e.target.checked,
                    }))
                  }
                />
                <span>角マーカー (◆)</span>
              </label>
            </div>

            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={displayOptions.showLinearGuides}
                onChange={(e) =>
                  setDisplayOptions((prev) => ({
                    ...prev,
                    showLinearGuides: e.target.checked,
                  }))
                }
              />
              <span>複数頂点による角のガイド線を表示</span>
            </label>
          </div>
        </ProcessSection>

        {/* 筆圧平滑化 */}
        <ProcessSection
          sectionKey="bilateral"
          title="筆圧平滑化"
          hasDetails={bilateralEnabled}
          isCollapsed={!!collapsedSections.bilateral}
          onToggle={toggleSection}
          primaryControl={
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${!bilateralEnabled ? 'active' : ''}`}
                onClick={() => updateSetting('bilateralEnabled', false)}
              >
                OFF
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${bilateralEnabled ? 'active' : ''}`}
                onClick={() => updateSetting('bilateralEnabled', true)}
              >
                バイラテラル平滑化
              </button>
            </div>
          }
        >
          <div className="form-control" style={{ margin: 0 }}>
            <div className="form-label-row">
              <label htmlFor="spatial-sigma">空間半径 σ_s</label>
              <span className="value-text">{spatialSigma.toFixed(0)} px</span>
            </div>
            <input
              id="spatial-sigma"
              type="range"
              min={1}
              max={50}
              step={1}
              value={spatialSigma}
              onChange={(e) => setSpatialSigma(parseFloat(e.target.value))}
            />
          </div>

          <div className="form-control" style={{ margin: 0 }}>
            <div className="form-label-row">
              <label htmlFor="range-sigma">筆圧差許容 σ_r</label>
              <span className="value-text">{rangeSigma.toFixed(2)}</span>
            </div>
            <input
              id="range-sigma"
              type="range"
              min={0.02}
              max={0.5}
              step={0.01}
              value={rangeSigma}
              onChange={(e) => setRangeSigma(parseFloat(e.target.value))}
            />
          </div>
        </ProcessSection>

        {/* 曲線補間・リサンプリング */}
        <ProcessSection
          sectionKey="interpolate"
          title="曲線補間・リサンプリング"
          hasDetails={interpolateEnabled}
          isCollapsed={!!collapsedSections.interpolate}
          onToggle={toggleSection}
          primaryControl={
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${!interpolateEnabled ? 'active' : ''}`}
                onClick={() => updateSetting('interpolateEnabled', false)}
              >
                OFF
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${interpolateEnabled ? 'active' : ''}`}
                onClick={() => updateSetting('interpolateEnabled', true)}
              >
                Catmull-Rom
              </button>
            </div>
          }
        >
          <FormControlWithHelp
            label="サンプリング方式"
            helpText="「固定間隔 (fixed)」は一定距離＋偏向角で分割します。「太さ連動 (width-adaptive)」は入り抜き後のスタンプ直径に応じた比率間隔で等位相再配分します。"
          >
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${spacingMode === 'fixed' ? 'active' : ''}`}
                onClick={() => setSpacingMode('fixed')}
              >
                固定間隔
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${spacingMode === 'width-adaptive' ? 'active' : ''}`}
                onClick={() => setSpacingMode('width-adaptive')}
              >
                太さ連動
              </button>
            </div>
          </FormControlWithHelp>

          {spacingMode === 'fixed' ? (
            <>
              <div className="form-control" style={{ margin: 0 }}>
                <div className="form-label-row">
                  <label htmlFor="interp-step-length">サンプリング間隔 Δs</label>
                  <span className="value-text">{interpolationStepLength.toFixed(1)} px</span>
                </div>
                <input
                  id="interp-step-length"
                  type="range"
                  min={1.0}
                  max={40.0}
                  step={0.5}
                  value={interpolationStepLength}
                  onChange={(e) => setInterpolationStepLength(parseFloat(e.target.value))}
                />
              </div>

              <div className="form-control" style={{ margin: 0 }}>
                <div className="form-label-row">
                  <label htmlFor="interp-max-angle">最大偏向角制限（円弧維持）</label>
                  <span className="value-text">
                    {maxAnglePerStepDeg > 0 ? `${maxAnglePerStepDeg.toFixed(0)}°` : '無効'}
                  </span>
                </div>
                <input
                  id="interp-max-angle"
                  type="range"
                  min={0}
                  max={45}
                  step={5}
                  value={maxAnglePerStepDeg}
                  onChange={(e) => setMaxAnglePerStepDeg(parseFloat(e.target.value))}
                />
              </div>
            </>
          ) : (
            <>
              <div className="form-control" style={{ margin: 0 }}>
                <div className="form-label-row">
                  <label htmlFor="interp-width-step-ratio">太さに対する間隔比率</label>
                  <span className="value-text">{(widthStepRatio * 100).toFixed(0)}%</span>
                </div>
                <input
                  id="interp-width-step-ratio"
                  type="range"
                  min={0.05}
                  max={0.5}
                  step={0.01}
                  value={widthStepRatio}
                  onChange={(e) => setWidthStepRatio(parseFloat(e.target.value))}
                />
              </div>

              <div className="form-control" style={{ margin: 0 }}>
                <div className="form-label-row">
                  <label htmlFor="interp-min-step-length">最小サンプリング間隔</label>
                  <span className="value-text">{minStepLength.toFixed(1)} px</span>
                </div>
                <input
                  id="interp-min-step-length"
                  type="range"
                  min={0.2}
                  max={10.0}
                  step={0.1}
                  value={minStepLength}
                  onChange={(e) => setMinStepLength(parseFloat(e.target.value))}
                />
              </div>

              <div className="form-control" style={{ margin: 0 }}>
                <div className="form-label-row">
                  <label htmlFor="interp-stamp-width">基準線幅（スタンプ直径）</label>
                  <span className="value-text">{stampBaseLineWidth.toFixed(0)} px</span>
                </div>
                <input
                  id="interp-stamp-width"
                  type="range"
                  min={4}
                  max={80}
                  step={1}
                  value={stampBaseLineWidth}
                  onChange={(e) => setStampBaseLineWidth(parseFloat(e.target.value))}
                />
              </div>
            </>
          )}

          <div className="form-control" style={{ margin: 0 }}>
            <div className="form-label-row">
              <span>スプライン種別</span>
            </div>
            <div className="pipeline-btn-group">
              {(
                [
                  { id: 'centripetal', label: '求心 (Centripetal)' },
                  { id: 'uniform', label: '均一 (Uniform)' },
                  { id: 'chordal', label: '弦長 (Chordal)' },
                ] as const
              ).map((ct) => (
                <button
                  key={ct.id}
                  type="button"
                  className={`pipeline-algo-btn ${curveType === ct.id ? 'active' : ''}`}
                  onClick={() => setCurveType(ct.id)}
                >
                  {ct.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-control" style={{ margin: 0 }}>
            <div className="form-label-row">
              <label htmlFor="interp-subdiv">
                {spacingMode === 'width-adaptive'
                  ? '最小弧長分割数（適応分割下限）'
                  : '弧長計算分割数'}
              </label>
              <span className="value-text">{subdivisionsPerSegment} 分割</span>
            </div>
            <input
              id="interp-subdiv"
              type="range"
              min={4}
              max={24}
              step={2}
              value={subdivisionsPerSegment}
              onChange={(e) => setSubdivisionsPerSegment(parseInt(e.target.value, 10))}
            />
          </div>

          <FormControlWithHelp
            label="短い線の適応分割（入り抜き保護）"
            htmlFor="interp-min-steps"
            leftControl={
              <input
                id="interp-min-steps"
                type="checkbox"
                checked={enableMinSteps}
                onChange={(e) => setEnableMinSteps(e.target.checked)}
              />
            }
            helpText="補間ステップ長より短いストロークでも、長さに応じて最低限の頂点数（1倍以下で3点、1倍超で5点以上）を確保し、入り抜き処理がスキップされるのを防ぎます。"
          />
        </ProcessSection>

        {/* サンプリング後平滑化 (Savitzky-Golay) */}
        <ProcessSection
          sectionKey="savitzkyGolay"
          title="サンプリング後平滑化 (Savitzky-Golay)"
          hasDetails={sgEnabled && interpolateEnabled}
          isCollapsed={!!collapsedSections.savitzkyGolay}
          onToggle={toggleSection}
          primaryControl={
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${!sgEnabled ? 'active' : ''}`}
                onClick={() => setSgEnabled(false)}
              >
                なし
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${sgEnabled ? 'active' : ''}`}
                onClick={() => setSgEnabled(true)}
              >
                Savitzky-Golay
              </button>
            </div>
          }
        >
          <div className="form-control" style={{ margin: 0 }}>
            <div className="form-label-row">
              <label htmlFor="interp-sg-window-radius">
                {sgAutoTuneMode === 'off' ? 'SG 半窓長（窓半径）' : 'SG 半窓長（基準 / 下限）'}
              </label>
              <span className="value-text">{sgWindowRadius.toFixed(0)} px</span>
            </div>
            <input
              id="interp-sg-window-radius"
              type="range"
              min={8}
              max={100}
              step={2}
              value={sgWindowRadius}
              onChange={(e) => setSgWindowRadius(parseFloat(e.target.value))}
            />
          </div>

          <div className="form-control" style={{ margin: 0 }}>
            <div className="form-label-row">
              <label>SG 多項式次数</label>
            </div>
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${sgPolyOrder === 2 ? 'active' : ''}`}
                onClick={() => setSgPolyOrder(2)}
              >
                2次
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${sgPolyOrder === 3 ? 'active' : ''}`}
                onClick={() => setSgPolyOrder(3)}
              >
                3次
              </button>
            </div>
          </div>

          <div className="form-control" style={{ margin: 0 }}>
            <div className="form-label-row">
              <label htmlFor="interp-sg-iterations">
                {sgAutoTuneMode === 'off' ? 'SG 反復回数' : 'SG 反復回数（基準 / 下限）'}
              </label>
              <span className="value-text">{sgIterations} 回</span>
            </div>
            <input
              id="interp-sg-iterations"
              type="range"
              min={1}
              max={4}
              step={1}
              value={sgIterations}
              onChange={(e) => setSgIterations(parseInt(e.target.value, 10))}
            />
          </div>

          <div className="form-control" style={{ margin: 0 }}>
            <div className="form-label-row">
              <label htmlFor="interp-sg-max-disp">SG 最大許容変位</label>
              <span className="value-text">
                {sgMaxDisplacement <= 0 ? '無制限' : `${sgMaxDisplacement.toFixed(1)} px`}
              </span>
            </div>
            <input
              id="interp-sg-max-disp"
              type="range"
              min={0}
              max={12}
              step={0.5}
              value={sgMaxDisplacement}
              onChange={(e) => setSgMaxDisplacement(parseFloat(e.target.value))}
            />
          </div>

          <FormControlWithHelp
            label="形状に応じた自動調整"
            helpText="代表曲率半径に応じて半窓長と反復回数を自動調整します。「確定時のみ」は描画中を基準値で安定描画して完了時に最適化、「描画中も連動」は離散ステップで逐次反映します。"
          >
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${sgAutoTuneMode === 'off' ? 'active' : ''}`}
                onClick={() => setSgAutoTuneMode('off')}
              >
                OFF
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${sgAutoTuneMode === 'on-finish' ? 'active' : ''}`}
                onClick={() => setSgAutoTuneMode('on-finish')}
              >
                確定時のみ
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${sgAutoTuneMode === 'realtime' ? 'active' : ''}`}
                onClick={() => setSgAutoTuneMode('realtime')}
              >
                描画中も連動
              </button>
            </div>
          </FormControlWithHelp>

          {sgAutoTuneMode !== 'off' && (
            <>
              <div className="form-control" style={{ margin: 0 }}>
                <div className="form-label-row">
                  <label htmlFor="interp-sg-auto-max-window">自動調整 最大半窓長</label>
                  <span className="value-text">{sgAutoTuneMaxWindowRadius.toFixed(0)} px</span>
                </div>
                <input
                  id="interp-sg-auto-max-window"
                  type="range"
                  min={24}
                  max={120}
                  step={2}
                  value={sgAutoTuneMaxWindowRadius}
                  onChange={(e) => setSgAutoTuneMaxWindowRadius(parseFloat(e.target.value))}
                />
              </div>

              <div className="form-control" style={{ margin: 0 }}>
                <div className="form-label-row">
                  <label htmlFor="interp-sg-auto-max-iter">自動調整 最大反復回数</label>
                  <span className="value-text">{sgAutoTuneMaxIterations} 回</span>
                </div>
                <input
                  id="interp-sg-auto-max-iter"
                  type="range"
                  min={1}
                  max={4}
                  step={1}
                  value={sgAutoTuneMaxIterations}
                  onChange={(e) => setSgAutoTuneMaxIterations(parseInt(e.target.value, 10))}
                />
              </div>

              <div className="form-control" style={{ margin: 0 }}>
                <div className="form-label-row">
                  <label htmlFor="interp-sg-auto-ratio">曲率半径係数</label>
                  <span className="value-text">{sgAutoTuneCurvatureRadiusRatio.toFixed(2)}</span>
                </div>
                <input
                  id="interp-sg-auto-ratio"
                  type="range"
                  min={0.15}
                  max={0.8}
                  step={0.05}
                  value={sgAutoTuneCurvatureRadiusRatio}
                  onChange={(e) => setSgAutoTuneCurvatureRadiusRatio(parseFloat(e.target.value))}
                />
              </div>
            </>
          )}

          <FormControlWithHelp
            label="角度ガードブレンド"
            helpText="窓内の接線方向変化角が大きい小円弧やループ部分では SG 適用率を smoothstep で 0 へ落とし、元形状を保護します。"
          >
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${!sgEnableTurnGuard ? 'active' : ''}`}
                onClick={() => setSgEnableTurnGuard(false)}
              >
                OFF
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${sgEnableTurnGuard ? 'active' : ''}`}
                onClick={() => setSgEnableTurnGuard(true)}
              >
                ON
              </button>
            </div>
          </FormControlWithHelp>

          {sgEnableTurnGuard && (
            <>
              <div className="form-control" style={{ margin: 0 }}>
                <div className="form-label-row">
                  <label htmlFor="interp-sg-full-turn">SG フル適用の上限角</label>
                  <span className="value-text">{sgFullApplyMaxTurnDeg.toFixed(0)}°</span>
                </div>
                <input
                  id="interp-sg-full-turn"
                  type="range"
                  min={15}
                  max={120}
                  step={5}
                  value={sgFullApplyMaxTurnDeg}
                  onChange={(e) => {
                    const next = parseFloat(e.target.value)
                    setSgFullApplyMaxTurnDeg(next)
                    if (next > sgSkipMinTurnDeg) {
                      setSgSkipMinTurnDeg(next)
                    }
                  }}
                />
              </div>

              <div className="form-control" style={{ margin: 0 }}>
                <div className="form-label-row">
                  <label htmlFor="interp-sg-skip-turn">SG 完全保護の開始角</label>
                  <span className="value-text">{sgSkipMinTurnDeg.toFixed(0)}°</span>
                </div>
                <input
                  id="interp-sg-skip-turn"
                  type="range"
                  min={30}
                  max={180}
                  step={5}
                  value={sgSkipMinTurnDeg}
                  onChange={(e) => {
                    const next = parseFloat(e.target.value)
                    setSgSkipMinTurnDeg(Math.max(next, sgFullApplyMaxTurnDeg))
                  }}
                />
              </div>
            </>
          )}

          <div className="form-control" style={{ margin: 0 }}>
            <div className="form-label-row">
              <label htmlFor="interp-sg-min-arc-ratio">SG 短線スキップ倍率</label>
              <span className="value-text">
                {sgMinArcLengthWindowRatio <= 0
                  ? '無効'
                  : `${sgMinArcLengthWindowRatio.toFixed(1)}×`}
              </span>
            </div>
            <input
              id="interp-sg-min-arc-ratio"
              type="range"
              min={0}
              max={4}
              step={0.5}
              value={sgMinArcLengthWindowRatio}
              onChange={(e) => setSgMinArcLengthWindowRatio(parseFloat(e.target.value))}
            />
          </div>
        </ProcessSection>

        {/* 入り抜きプロファイル */}
        <ProcessSection
          sectionKey="taper"
          title="入り抜きプロファイル"
          hasDetails={taperEnabled}
          isCollapsed={!!collapsedSections.taper}
          onToggle={toggleSection}
          primaryControl={
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${!taperEnabled ? 'active' : ''}`}
                onClick={() => updateSetting('taperEnabled', false)}
              >
                OFF
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${taperEnabled ? 'active' : ''}`}
                onClick={() => updateSetting('taperEnabled', true)}
              >
                適用
              </button>
            </div>
          }
        >
          <FormControlWithHelp
            label="入り抜き方式"
            helpText="「比率・距離 (taper)」は入り・抜き区間を個別に指定します。「ベジエ曲線 (bezier)」は3次ベジエカーブのプリセットで全体の太さデザインを決定します。"
          >
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${profileMode === 'taper' ? 'active' : ''}`}
                onClick={() => setProfileMode('taper')}
              >
                比率・距離 (taper)
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${profileMode === 'bezier' ? 'active' : ''}`}
                onClick={() => setProfileMode('bezier')}
              >
                ベジエ曲線 (bezier)
              </button>
            </div>
          </FormControlWithHelp>

          {profileMode === 'bezier' && (
            <FormControlWithHelp
              label="ベジエプリセット"
              htmlFor="pipeline-bezier-preset"
              helpText="3次ベジエ曲線による入り抜きの形状プリセットを選択します。"
            >
              <select
                id="pipeline-bezier-preset"
                value={bezierPreset}
                onChange={(e) => setBezierPreset(e.target.value as BezierTaperPreset)}
                style={{
                  width: '100%',
                  padding: '4px 6px',
                  fontSize: 12,
                  borderRadius: 4,
                  border: '1px solid #cbd5e1',
                }}
              >
                <option value="fatten_middle">fatten_middle（中太り・両端抜き）</option>
                <option value="fatten_head">fatten_head（頭太り）</option>
                <option value="fatten_tail">fatten_tail（尾太り）</option>
                <option value="thick_needle">thick_needle（入り太・抜き細）</option>
                <option value="flat">flat（均一）</option>
              </select>
            </FormControlWithHelp>
          )}

          <FormControlWithHelp
            label="適用単位"
            helpText="「元ストローク単位」では角で分割されたセグメントをまたいで全体の先頭と末尾にのみ入り抜きを適用し、角の接続部でのくびれを防ぎます。「分割後ストローク単位」では分割後の各線ごとに個別適用します。"
          >
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${taperApplyUnit === 'group' ? 'active' : ''}`}
                onClick={() => setTaperApplyUnit('group')}
              >
                元ストローク単位 
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${taperApplyUnit === 'segment' ? 'active' : ''}`}
                onClick={() => setTaperApplyUnit('segment')}
              >
                分割後ストローク単位
              </button>
            </div>
          </FormControlWithHelp>

          <FormControlWithHelp
            label="長さ指定単位"
            helpText="入り長・抜き長を固定のピクセル数で指定するか、ストローク全長に対する割合（%）で指定するかを切り替えます。"
          >
            <div className="pipeline-btn-group">
              <button
                type="button"
                className={`pipeline-algo-btn ${taperLengthUnit === 'ratio' ? 'active' : ''}`}
                onClick={() => setTaperLengthUnit('ratio')}
              >
                全長比率 (%)
              </button>
              <button
                type="button"
                className={`pipeline-algo-btn ${taperLengthUnit === 'px' ? 'active' : ''}`}
                onClick={() => setTaperLengthUnit('px')}
              >
                ピクセル (px)
              </button>
            </div>
          </FormControlWithHelp>

          {taperLengthUnit === 'px' ? (
            <FormControlWithHelp
              label="入り長 (L_in)"
              htmlFor="taper-in"
              rightValue={`${taperInLength.toFixed(0)} px`}
              helpText="ストロークの始端からこの距離（px）にかけて、開始筆圧から中盤の太さへ滑らかに立ち上げます。全長が短い場合は比率を保って自動縮小されます。"
            >
              <input
                id="taper-in"
                type="range"
                min={0}
                max={120}
                step={5}
                value={taperInLength}
                onChange={(e) => setTaperInLength(parseFloat(e.target.value))}
              />
            </FormControlWithHelp>
          ) : (
            <FormControlWithHelp
              label="入り比率"
              htmlFor="taper-in-ratio"
              rightValue={`${(taperInRatio * 100).toFixed(0)}%`}
              helpText="ストローク全長に対する入り区間の割合（%）です。入りと抜きの合計が 100% を超える場合は比率を保って自動縮小されます。"
            >
              <input
                id="taper-in-ratio"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={taperInRatio}
                onChange={(e) => setTaperInRatio(parseFloat(e.target.value))}
              />
            </FormControlWithHelp>
          )}

          <FormControlWithHelp
            label="入り開始筆圧"
            htmlFor="taper-in-start-p"
            rightValue={`${taperInStartPressure.toFixed(2)}`}
            helpText="ストローク書き始め（始端）の筆圧値です。この値から中盤の目標太さへと滑らかに遷移します。"
          >
            <input
              id="taper-in-start-p"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={taperInStartPressure}
              onChange={(e) => setTaperInStartPressure(parseFloat(e.target.value))}
            />
          </FormControlWithHelp>

          {taperLengthUnit === 'px' ? (
            <FormControlWithHelp
              label="抜き長 (L_out)"
              htmlFor="taper-out"
              rightValue={`${taperOutLength.toFixed(0)} px`}
              helpText="ストロークの終端に向けてこの距離（px）をかけて、中盤の太さから終了筆圧へ滑らかに減衰させます。"
            >
              <input
                id="taper-out"
                type="range"
                min={0}
                max={120}
                step={5}
                value={taperOutLength}
                onChange={(e) => setTaperOutLength(parseFloat(e.target.value))}
              />
            </FormControlWithHelp>
          ) : (
            <FormControlWithHelp
              label="抜き比率"
              htmlFor="taper-out-ratio"
              rightValue={`${(taperOutRatio * 100).toFixed(0)}%`}
              helpText="ストローク全長に対する抜き区間の割合（%）です。入りと抜きの合計が 100% を超える場合は比率を保って自動縮小されます。"
            >
              <input
                id="taper-out-ratio"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={taperOutRatio}
                onChange={(e) => setTaperOutRatio(parseFloat(e.target.value))}
              />
            </FormControlWithHelp>
          )}

          <FormControlWithHelp
            label="抜き終了筆圧"
            htmlFor="taper-out-end-p"
            rightValue={`${taperOutEndPressure.toFixed(2)}`}
            helpText="ストローク書き終わり（終端）の筆圧値です。中盤の目標太さからこの値へと滑らかに減衰します。"
          >
            <input
              id="taper-out-end-p"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={taperOutEndPressure}
              onChange={(e) => setTaperOutEndPressure(parseFloat(e.target.value))}
            />
          </FormControlWithHelp>

          <FormControlWithHelp
            label="代表値パーセンタイル"
            htmlFor="plateau-percentile"
            rightValue={`${(plateauPercentile * 100).toFixed(0)}%`}
            helpText="中盤の目標太さとする基準値を、ストローク全体の筆圧分布のどの位置（下からの%）から選ぶかを指定します。85% 前後では突発的なスパイクや入り抜きの細い点を避けつつ自然な太さを拾えます。"
          >
            <input
              id="plateau-percentile"
              type="range"
              min={0.1}
              max={1.0}
              step={0.05}
              value={plateauPercentile}
              onChange={(e) => setPlateauPercentile(parseFloat(e.target.value))}
            />
          </FormControlWithHelp>

          <FormControlWithHelp
            label="中盤平坦化強度"
            htmlFor="plateau-strength"
            rightValue={`${(plateauStrength * 100).toFixed(0)}%`}
            helpText="元の入力筆圧と「代表値パーセンタイル」で決まった目標筆圧を混ぜる強さです。100% で中盤を完全に均一な太さに揃え、0% で元の強弱をそのまま残して入り抜きのみ適用します。"
          >
            <input
              id="plateau-strength"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={plateauStrength}
              onChange={(e) => setPlateauStrength(parseFloat(e.target.value))}
            />
          </FormControlWithHelp>
        </ProcessSection>

        {/* 表示設定 */}
        <div className="panel-section">
          <button
            type="button"
            className="collapsible-header"
            onClick={() => toggleSection('display')}
            aria-expanded={!collapsedSections.display}
          >
            <h2 className="section-title" style={{ margin: 0 }}>
              表示設定
            </h2>
            <span
              className={`collapsible-chevron ${collapsedSections.display ? 'collapsed' : ''}`}
            >
              ▼
            </span>
          </button>

          {!collapsedSections.display && (
            <div style={{ marginTop: '10px' }}>
              <div className="inline-settings-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={displayOptions.showPoints}
                    onChange={(e) =>
                      setDisplayOptions((prev) => ({ ...prev, showPoints: e.target.checked }))
                    }
                  />
                  <span>入力点ドット</span>
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={displayOptions.showLines}
                    onChange={(e) =>
                      setDisplayOptions((prev) => ({ ...prev, showLines: e.target.checked }))
                    }
                  />
                  <span>折れ線</span>
                </label>
              </div>

              <div className="inline-settings-row" style={{ marginTop: '8px' }}>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={displayOptions.showPressureRadius}
                    onChange={(e) =>
                      setDisplayOptions((prev) => ({
                        ...prev,
                        showPressureRadius: e.target.checked,
                      }))
                    }
                  />
                  <span>筆圧をドット径に反映</span>
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={displayOptions.showPointIndices}
                    onChange={(e) =>
                      setDisplayOptions((prev) => ({ ...prev, showPointIndices: e.target.checked }))
                    }
                  />
                  <span>点番号</span>
                </label>
              </div>

              <div className="inline-settings-row" style={{ marginTop: '8px' }}>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={displayOptions.showGrid}
                    onChange={(e) =>
                      setDisplayOptions((prev) => ({ ...prev, showGrid: e.target.checked }))
                    }
                  />
                  <span>グリッド・目盛り</span>
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={displayOptions.showRawOverlay}
                    onChange={(e) =>
                      setDisplayOptions((prev) => ({ ...prev, showRawOverlay: e.target.checked }))
                    }
                  />
                  <span>元の生点列を表示</span>
                </label>
              </div>

              <div className="inline-settings-row" style={{ marginTop: '8px' }}>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={displayOptions.showSmoothedOverlay}
                    onChange={(e) =>
                      setDisplayOptions((prev) => ({
                        ...prev,
                        showSmoothedOverlay: e.target.checked,
                      }))
                    }
                  />
                  <span>スムージング後点列</span>
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={displayOptions.showCornerProtectionRanges}
                    onChange={(e) =>
                      setDisplayOptions((prev) => ({
                        ...prev,
                        showCornerProtectionRanges: e.target.checked,
                      }))
                    }
                  />
                  <span>角保護候補範囲</span>
                </label>
              </div>

              <div className="inline-settings-row" style={{ marginTop: '8px' }}>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={displayOptions.showCornerMarkers}
                    onChange={(e) =>
                      setDisplayOptions((prev) => ({
                        ...prev,
                        showCornerMarkers: e.target.checked,
                      }))
                    }
                  />
                  <span>角マーカー (緑丸等)</span>
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={displayOptions.showCornerAngles}
                    onChange={(e) =>
                      setDisplayOptions((prev) => ({
                        ...prev,
                        showCornerAngles: e.target.checked,
                      }))
                    }
                  />
                  <span>角の角度</span>
                </label>
              </div>
            </div>
          )}
        </div>

        {/* 操作 */}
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
            <span
              className={`collapsible-chevron ${collapsedSections.actions ? 'collapsed' : ''}`}
            >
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
                  disabled={rawStrokes.length === 0}
                  style={{ flex: 1 }}
                >
                  一つ戻す ({rawStrokes.length})
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleClear}
                  disabled={rawStrokes.length === 0 && !activeRawStroke}
                  style={{ flex: 1 }}
                >
                  全て消去
                </button>
              </div>

              <div style={{ marginBottom: 10 }}>
                <label className="checkbox-label" style={{ fontSize: 13 }}>
                  <input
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

        {/* リアルタイム入力・分割ステータス */}
        <div className="panel-section">
          <button
            type="button"
            className="collapsible-header"
            onClick={() => toggleSection('status')}
            aria-expanded={!collapsedSections.status}
          >
            <h2 className="section-title" style={{ margin: 0 }}>
              ポインタ・ストロークステータス
            </h2>
            <span
              className={`collapsible-chevron ${collapsedSections.status ? 'collapsed' : ''}`}
            >
              ▼
            </span>
          </button>

          {!collapsedSections.status && (
            <div style={{ marginTop: '10px' }}>
          <div className="coord-readout">
            <span>X: <strong>{latestPoint ? latestPoint.x.toFixed(1) : '-'}</strong> px</span>
            <span>Y: <strong>{latestPoint ? latestPoint.y.toFixed(1) : '-'}</strong> px</span>
          </div>
          <div className="coord-readout" style={{ marginTop: '6px' }}>
            <span>筆圧: <strong>{latestPoint ? (latestPoint.pressure * 100).toFixed(0) : '-'}%</strong></span>
            <span>種別: <strong>{latestPoint?.pointerType ?? '-'}</strong></span>
          </div>

          <div
            style={{
              marginTop: '10px',
              paddingTop: '8px',
              borderTop: '1px solid #e2e8f0',
            }}
          >
            <div className="coord-readout">
              <span>生入力点数: <strong>{totalRawPoints}</strong></span>
              <span>処理後点数: <strong>{totalFinalPoints}</strong></span>
            </div>
            <div className="coord-readout" style={{ marginTop: '6px' }}>
              <span>入力ストローク数: <strong>{rawStrokes.length + (activeRawStroke ? 1 : 0)}</strong></span>
              <span>
                分割後ストローク数:{' '}
                <strong style={{ color: '#2563eb' }}>
                  {finalStrokes.length + (activeSplitResult?.strokes.length ?? 0)}
                </strong>
              </span>
            </div>
            {detectedCorners.length > 0 && (
              <>
                <div className="coord-readout" style={{ marginTop: '6px' }}>
                  <span>検出角数: <strong>{detectedCorners.length} 個</strong></span>
                  <span>
                    交点推定:{' '}
                    <strong>
                      {detectedCorners.filter((c) => c.isIntersectionFitted).length} 個
                    </strong>
                  </span>
                </div>
                <div className="coord-readout" style={{ marginTop: '6px', fontSize: '11px', color: '#64748b' }}>
                  <span>
                    単一頂点角: {detectedCorners.filter((c) => c.cornerType === 'single-vertex').length}
                  </span>
                  <span>
                    複数頂点角: {detectedCorners.filter((c) => c.cornerType === 'multi-vertex').length}
                  </span>
                </div>
              </>
            )}
            {(() => {
              const targetRes =
                activePipelineResult ??
                (pipelineResults.length > 0 ? pipelineResults[pipelineResults.length - 1] : null)
              const targetViewScale = activePipelineResult
                ? viewport.scale
                : rawStrokeEntries.length > 0
                  ? (rawStrokeEntries[rawStrokeEntries.length - 1].viewScale ?? 1.0)
                  : 1.0
              const metrics = targetRes?.savitzkyGolayMetrics
              if (!metrics || metrics.length === 0) return null
              return (
                <div style={{ marginTop: '6px', fontSize: '11px', color: '#475569' }}>
                  <div>SG 適用値（直近ストローク）:</div>
                  {metrics.map((m, i) => (
                    <div key={i} style={{ marginTop: '2px' }}>
                      #{i + 1}:{' '}
                      {m.applied
                        ? `半窓 ${(m.windowRadius * targetViewScale).toFixed(1)} px / ${m.iterations} 回${m.autoTuned ? ' (自動)' : ''}`
                        : 'スキップ'}
                    </div>
                  ))}
                </div>
              )
            })()}
          </div>
            </div>
          )}
        </div>

        {/* 生入力データ JSON エディタ */}
        <div
          className={`panel-section json-section ${collapsedSections.json ? 'collapsed' : ''}`}
        >
          <div className="section-header-row">
            <button
              type="button"
              className="collapsible-header"
              style={{ flex: 1 }}
              onClick={() => toggleSection('json')}
              aria-expanded={!collapsedSections.json}
            >
              <h2 className="section-title" style={{ margin: 0 }}>
                ストローク入力 JSON
              </h2>
              <span
                className={`collapsible-chevron ${collapsedSections.json ? 'collapsed' : ''}`}
              >
                ▼
              </span>
            </button>
            {!collapsedSections.json && (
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
          {!collapsedSections.json && (
            <>
              <div style={{ marginBottom: 8 }}>
                <label className="checkbox-label" style={{ color: '#334155' }}>
                  <input
                    id="pipeline-apply-current-zoom"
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

      {/* 右ペイン：Canvas ワークスペース */}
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
            backgroundColor: '#ffffff',
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {displayOptions.showGrid && (
            <CanvasGridBackground width={CANVAS_WIDTH} height={CANVAS_HEIGHT} viewport={viewport} />
          )}
          <canvas
            ref={canvasRef}
            style={{
              position: 'relative',
              zIndex: 1,
              width: CANVAS_WIDTH,
              height: CANVAS_HEIGHT,
              touchAction: 'none',
              cursor: isSpacePressed ? 'grab' : 'crosshair',
              display: 'block',
              backgroundColor: 'transparent',
            }}
            {...pointerHandlers}
          />
        </div>
        <p style={{ marginTop: 8, fontSize: 12, color: '#64748b' }}>
          左ドラッグ: 描画 ／ 中ドラッグ・Space+左ドラッグ: パン ／ ホイール: ズーム ／ 右ドラッグ・Alt+ホイール: 回転 ／ タッチ2本指: パン・ズーム・回転
        </p>
      </section>
    </div>
  )
}
