import React, { useEffect, useRef, useState } from 'react'
import {
  GPULineStrokeVertexBuffer,
  mat4,
  StrokeRenderer,
} from 'flex-stroke-render'
import {
  CanvasGridBackground,
  CanvasRulerOverlay,
  createDefaultSolidTextures,
  EditableStrokePoint,
  parseAndValidateStrokePointsJson,
  serializeStrokePointsToJson,
  StrokeSolidTexturePair,
  toStrokeInput,
  WireframeOverlayData,
} from '../shared'

const CANVAS_WIDTH = 720
const CANVAS_HEIGHT = 540
const VERTEX_STRIDE = 30

interface StrokePreset {
  id: string
  label: string
  description: string
  points: EditableStrokePoint[]
}

/**
 * 急カーブ・鋭角折り返しを含む検証用プリセット
 * ポリゴンの重なりを視覚的に確認できるよう、すべての頂点で smudgeRadius = radius に初期設定
 */
const PRESETS: StrokePreset[] = [
  {
    id: 'sharp-s-hook',
    label: '急カーブ＋鋭角折り返し (6pt)',
    description: '中程度の急カーブ（ピボット縮退）と鋭角の折り返し（丸キャップ分割）の両方を含むストローク',
    points: [
      { x: 95, y: 310, radius: 26, smudgeRadius: 26, alpha: 1.0 },
      { x: 215, y: 280, radius: 30, smudgeRadius: 30, alpha: 1.0 },
      { x: 350, y: 305, radius: 28, smudgeRadius: 28, alpha: 1.0 },
      { x: 455, y: 140, radius: 26, smudgeRadius: 26, alpha: 1.0 },
      { x: 485, y: 425, radius: 24, smudgeRadius: 24, alpha: 1.0 },
      { x: 635, y: 215, radius: 22, smudgeRadius: 22, alpha: 1.0 },
    ],
  },
  {
    id: 'moderate-zigzag',
    label: '中程度のジグザグ (5pt・ピボット縮退)',
    description: '分割閾値未満の急カーブで内側頂点が1点ピボットへインデックス縮退するケース',
    points: [
      { x: 100, y: 380, radius: 28, smudgeRadius: 28, alpha: 1.0 },
      { x: 240, y: 150, radius: 30, smudgeRadius: 30, alpha: 1.0 },
      { x: 380, y: 380, radius: 30, smudgeRadius: 30, alpha: 1.0 },
      { x: 520, y: 150, radius: 28, smudgeRadius: 28, alpha: 1.0 },
      { x: 640, y: 360, radius: 24, smudgeRadius: 24, alpha: 1.0 },
    ],
  },
  {
    id: 'short-segment-overshoot',
    label: '短セグメント急角 (4pt・頂点統合)',
    description: '太い半径に対してセグメントが短く、重なりセグメントの頂点が統合されるケース',
    points: [
      { x: 140, y: 390, radius: 34, smudgeRadius: 34, alpha: 1.0 },
      { x: 340, y: 160, radius: 36, smudgeRadius: 36, alpha: 1.0 },
      { x: 385, y: 215, radius: 36, smudgeRadius: 36, alpha: 1.0 },
      { x: 600, y: 400, radius: 30, smudgeRadius: 30, alpha: 1.0 },
    ],
  },
  {
    id: 'dense-curve-arch',
    label: '密な頂点のアーチ (6pt・複数頂点統合)',
    description: '1つずつの角度は緩やかだが半径に対して頂点間距離が近く、内側ポリゴンの重なりを頂点統合で解消するケース',
    points: [
      { x: 180, y: 360, radius: 55, smudgeRadius: 55, alpha: 1.0 },
      { x: 255, y: 295, radius: 58, smudgeRadius: 58, alpha: 1.0 },
      { x: 320, y: 255, radius: 60, smudgeRadius: 60, alpha: 1.0 },
      { x: 350, y: 248, radius: 60, smudgeRadius: 60, alpha: 1.0 },
      { x: 405, y: 265, radius: 60, smudgeRadius: 60, alpha: 1.0 },
      { x: 495, y: 325, radius: 65, smudgeRadius: 65, alpha: 1.0 },
    ],
  },
  {
    id: 'fat-width-arch',
    label: '太く密な頂点のアーチ (6pt・複数頂点統合)',
    description: '非常に太い線で頂点が密集しているケース',
    points: [
      { "x": 327, "y": 284, "radius": 100, "smudgeRadius": 100, "alpha": 1 },
      { "x": 349, "y": 269, "radius": 100, "smudgeRadius": 100, "alpha": 1 },
      { "x": 383, "y": 259, "radius": 100, "smudgeRadius": 100, "alpha": 1 },
      { "x": 411, "y": 259, "radius": 100, "smudgeRadius": 100, "alpha": 1 },
      { "x": 436, "y": 268, "radius": 100, "smudgeRadius": 100, "alpha": 1 },
      { "x": 457, "y": 283, "radius": 108, "smudgeRadius": 108, "alpha": 1 }
    ],
  },
]

function hexToRgba01(hex: string, alpha = 1.0): [number, number, number, number] {
  const clean = hex.replace('#', '')
  const num = parseInt(clean, 16)
  if (Number.isNaN(num)) {
    return [0.15, 0.23, 0.35, alpha]
  }
  return [
    ((num >> 16) & 255) / 255,
    ((num >> 8) & 255) / 255,
    (num & 255) / 255,
    alpha,
  ]
}

/**
 * GPULineStrokeVertexBuffer の VBO / IBO から非縮退の三角形座標リストとピボット位置を抽出する
 */
function extractWireframeFromBuffer(
  vertexBuffer: GPULineStrokeVertexBuffer,
  includeExpandedNormal: boolean
): WireframeOverlayData {
  const vbo = vertexBuffer.vertexBufferHolder.floatArray
  const ibo = vertexBuffer.indexBufferHolder.uintArray
  const indexCount = vertexBuffer.indexBufferHolder.currentOffet
  const triangles: number[] = []

  const getVertexXY = (idx: number): [number, number] => {
    const base = idx * VERTEX_STRIDE
    const px = vbo[base]
    const py = vbo[base + 1]
    if (!includeExpandedNormal) {
      return [px, py]
    }
    const nx = vbo[base + 2]
    const ny = vbo[base + 3]
    return [px + nx, py + ny]
  }

  for (let i = 0; i <= indexCount - 3; i += 3) {
    const i0 = ibo[i]
    const i1 = ibo[i + 1]
    const i2 = ibo[i + 2]

    // インデックス縮退された面積ゼロの三角形はスキップ
    if (i0 === i1 || i1 === i2 || i2 === i0) {
      continue
    }

    const [x0, y0] = getVertexXY(i0)
    const [x1, y1] = getVertexXY(i1)
    const [x2, y2] = getVertexXY(i2)

    // 面積が極小の三角形も除外
    const area2 = Math.abs((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0))
    if (area2 < 1e-3) {
      continue
    }

    triangles.push(x0, y0, x1, y1, x2, y2)
  }

  const innerPivots: { x: number; y: number }[] = []
  for (const stroke of vertexBuffer.strokes) {
    for (const pt of stroke.points) {
      if (pt.isLeftInnerPivot) {
        innerPivots.push({ x: pt.edgePointL.loc[0], y: pt.edgePointL.loc[1] })
      }
      if (pt.isRightInnerPivot) {
        innerPivots.push({ x: pt.edgePointR.loc[0], y: pt.edgePointR.loc[1] })
      }
    }
  }

  return {
    triangles,
    innerPivots,
    strokeCount: vertexBuffer.strokes.length,
  }
}

/**
 * 急カーブ・鋭角折り返しを含むストロークのポリゴン重なり抑制とワイヤーフレームを確認するテストページ
 */
export const SharpCornerStrokePage: React.FC = () => {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const rendererRef = useRef<StrokeRenderer | null>(null)
  const vertexBufferRef = useRef<GPULineStrokeVertexBuffer | null>(null)
  const texturesRef = useRef<StrokeSolidTexturePair | null>(null)

  const [activePresetId, setActivePresetId] = useState<string>(PRESETS[0].id)
  const [points, setPoints] = useState<EditableStrokePoint[]>(PRESETS[0].points)
  const [selectedPointIndex, setSelectedPointIndex] = useState<number>(1)

  const [enableMitigation, setEnableMitigation] = useState<boolean>(true)
  const [enablePointMerge, setEnablePointMerge] = useState<boolean>(true)
  const [splitAngleDeg, setSplitAngleDeg] = useState<number>(120)
  const [lockSmudgeToRadius, setLockSmudgeToRadius] = useState<boolean>(true)

  const [strokeHexColor, setStrokeHexColor] = useState<string>('#1e293b')
  const [globalSmudgeRadius, setGlobalSmudgeRadius] = useState<number>(0.0)
  const [showHandles, setShowHandles] = useState<boolean>(true)
  const [showWireframe, setShowWireframe] = useState<boolean>(true)
  const [wireframeExpanded, setWireframeExpanded] = useState<boolean>(false)
  const [wireframeData, setWireframeData] = useState<WireframeOverlayData | null>(null)

  const [jsonText, setJsonText] = useState<string>(() =>
    serializeStrokePointsToJson(PRESETS[0].points)
  )
  const [jsonError, setJsonError] = useState<string | null>(null)
  const isEditingTextareaRef = useRef<boolean>(false)

  // WebGLレンダラーと単色テクスチャの初期化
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

    const textures = createDefaultSolidTextures(renderer.render, {
      nibColor: 'rgb(128, 128, 128)',
      surfaceColor: '#000000',
      size: 64,
    })

    const vertexBuffer = renderer.createVertexBuffer()

    rendererRef.current = renderer
    texturesRef.current = textures
    vertexBufferRef.current = vertexBuffer

    return () => {
      if (vertexBufferRef.current) {
        vertexBufferRef.current.freeBuffer(renderer.render)
      }
      textures.dispose()
      renderer.dispose()
      rendererRef.current = null
      texturesRef.current = null
      vertexBufferRef.current = null
    }
  }, [])

  // 頂点または設定変更時にWebGLで再描画＆ワイヤーフレーム抽出
  useEffect(() => {
    const renderer = rendererRef.current
    const vertexBuffer = vertexBufferRef.current
    const textures = texturesRef.current
    if (!renderer || !vertexBuffer || !textures) return

    const render = renderer.render
    render.setViewport(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
    render.clearColorBuffer(0.0, 0.0, 0.0, 0.0)

    const rgbaColor = hexToRgba01(strokeHexColor, 1.0)
    const strokeInput = toStrokeInput(points, rgbaColor, 0.0)

    renderer.updateVertexBuffer(
      vertexBuffer,
      { lines: [strokeInput] },
      {
        enableSharpCornerMitigation: enableMitigation,
        enablePointMerge,
        sharpCornerSplitAngleDeg: splitAngleDeg,
      }
    )

    const pMatrix = mat4.create()
    mat4.ortho(pMatrix, 0, CANVAS_WIDTH, CANVAS_HEIGHT, 0, -1, 1)
    const mMatrix = mat4.create()
    mat4.identity(mMatrix)

    renderer.drawBuffer(vertexBuffer, pMatrix, mMatrix, {
      smudgeRadius: globalSmudgeRadius,
      textureScale: 1.0,
      surfaceTextureStrength: 0.0,
      viewScalePixelRate: 1.0,
      globalAlpha: 1.0,
      nibTexture: textures.nibTexture,
      surfaceTexture: textures.surfaceTexture,
    })

    render.flush()

    if (showWireframe) {
      setWireframeData(extractWireframeFromBuffer(vertexBuffer, wireframeExpanded))
    } else {
      setWireframeData(null)
    }
  }, [
    points,
    strokeHexColor,
    globalSmudgeRadius,
    enableMitigation,
    enablePointMerge,
    splitAngleDeg,
    showWireframe,
    wireframeExpanded,
  ])

  useEffect(() => {
    if (!isEditingTextareaRef.current) {
      setJsonText(serializeStrokePointsToJson(points))
      setJsonError(null)
    }
  }, [points])

  const safeSelectedIndex = Math.min(selectedPointIndex, points.length - 1)
  const selectedPoint = points[safeSelectedIndex] ?? points[0]

  const updateSelectedPointField = (field: keyof EditableStrokePoint, value: number) => {
    isEditingTextareaRef.current = false
    setPoints((prev) =>
      prev.map((pt, idx) => {
        if (idx !== safeSelectedIndex) return pt
        if (field === 'radius' && lockSmudgeToRadius) {
          return { ...pt, radius: value, smudgeRadius: value }
        }
        return { ...pt, [field]: value }
      })
    )
  }

  const handleMovePoint = (index: number, x: number, y: number) => {
    isEditingTextareaRef.current = false
    setPoints((prev) =>
      prev.map((pt, idx) => (idx === index ? { ...pt, x, y } : pt))
    )
  }

  const handleSelectPreset = (presetId: string) => {
    const found = PRESETS.find((p) => p.id === presetId)
    if (!found) return
    isEditingTextareaRef.current = false
    setActivePresetId(found.id)
    setPoints(found.points)
    setSelectedPointIndex(1)
    setJsonError(null)
  }

  const handleSyncAllSmudgeToRadius = () => {
    isEditingTextareaRef.current = false
    setPoints((prev) => prev.map((pt) => ({ ...pt, smudgeRadius: pt.radius })))
  }

  const handleJsonChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextText = e.target.value
    isEditingTextareaRef.current = true
    setJsonText(nextText)

    const result = parseAndValidateStrokePointsJson(nextText, {
      minLength: 2,
    })

    if (result.ok) {
      setJsonError(null)
      setPoints(result.points)
    } else {
      setJsonError(result.error)
    }
  }

  const handleJsonBlur = () => {
    isEditingTextareaRef.current = false
    if (!jsonError) {
      setJsonText(serializeStrokePointsToJson(points))
    }
  }

  const activeTriangleCount = wireframeData ? wireframeData.triangles.length / 6 : 0
  const activeStrokeCount = wireframeData?.strokeCount ?? 1
  const activePivotCount = wireframeData?.innerPivots?.length ?? 0

  return (
    <div className="page-split-layout">
      {/* 左側：入力UIパネル */}
      <aside className="control-panel">
        {/* 急カーブ対策・ワイヤーフレーム検証設定 */}
        <div className="panel-section">
          <div className="section-header-row">
            <h2 className="section-title">急カーブ重なり抑制・メッシュ確認</h2>
          </div>

          <div className="inline-settings-row" style={{ marginBottom: '8px' }}>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={enablePointMerge}
                disabled={!enableMitigation}
                onChange={(e) => setEnablePointMerge(e.target.checked)}
              />
              <span>
                <strong>頂点マージを有効化</strong>
              </span>
            </label>
          </div>

          <div className="inline-settings-row" style={{ marginBottom: '8px' }}>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={enableMitigation}
                onChange={(e) => setEnableMitigation(e.target.checked)}
              />
              <span>
                <strong>急カーブ抑制を有効化</strong>
              </span>
            </label>
          </div>

          <div className="form-control">
            <div className="form-label-row">
              <label htmlFor="split-angle">丸キャップ分割角度閾値 (deg)</label>
              <span className="value-text">{splitAngleDeg}°</span>
            </div>
            <input
              id="split-angle"
              type="range"
              min={45}
              max={175}
              step={5}
              disabled={!enableMitigation}
              value={splitAngleDeg}
              onChange={(e) => setSplitAngleDeg(parseFloat(e.target.value))}
            />
          </div>

          <div className="inline-settings-row" style={{ marginTop: '6px' }}>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={showWireframe}
                onChange={(e) => setShowWireframe(e.target.checked)}
              />
              <span>ワイヤーフレーム表示</span>
            </label>

            {showWireframe && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={wireframeExpanded}
                  onChange={(e) => setWireframeExpanded(e.target.checked)}
                />
                <span>法線膨張後(aNormal)を表示</span>
              </label>
            )}
          </div>

          {showWireframe && (
            <div className="coord-readout" style={{ marginTop: '8px', fontSize: '12px' }}>
              <span>有効三角形: <strong>{activeTriangleCount}</strong></span>
              <span>分割ストローク数: <strong>{activeStrokeCount}</strong></span>
              <span>内側ピボット数: <strong>{activePivotCount}</strong></span>
            </div>
          )}
        </div>

        {/* プリセット＆頂点選択 */}
        <div className="panel-section">
          <div className="section-header-row">
            <h2 className="section-title">プリセット & 頂点選択 ({points.length} Points)</h2>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => handleSelectPreset(activePresetId)}
            >
              リセット
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '10px' }}>
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`btn-secondary ${preset.id === activePresetId ? 'active' : ''}`}
                style={{
                  textAlign: 'left',
                  borderColor: preset.id === activePresetId ? '#2563eb' : undefined,
                  backgroundColor: preset.id === activePresetId ? '#eff6ff' : undefined,
                }}
                onClick={() => handleSelectPreset(preset.id)}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="point-selector-grid">
            {points.map((pt, idx) => (
              <button
                key={idx}
                type="button"
                className={`point-tab-btn ${idx === safeSelectedIndex ? 'active' : ''}`}
                onClick={() => setSelectedPointIndex(idx)}
              >
                <span className="point-tab-name">Point #{idx}</span>
                <span className="point-tab-coords">
                  ({Math.round(pt.x)}, {Math.round(pt.y)})
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* 選択中の頂点パラメータ */}
        <div className="panel-section">
          <div className="section-header-row">
            <h2 className="section-title">
              選択頂点 <span className="badge">Point #{safeSelectedIndex}</span>
            </h2>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleSyncAllSmudgeToRadius}
              title="全頂点の smudgeRadius を radius と同じ値に揃えます"
            >
              全点 ぼかし=半径
            </button>
          </div>

          <div className="inline-settings-row" style={{ marginBottom: '8px' }}>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={lockSmudgeToRadius}
                onChange={(e) => setLockSmudgeToRadius(e.target.checked)}
              />
              <span>半径変更時にぼかし量 (smudgeRadius) を連動</span>
            </label>
          </div>

          <div className="coord-readout">
            <span>X: <strong>{selectedPoint.x.toFixed(1)}</strong> px</span>
            <span>Y: <strong>{selectedPoint.y.toFixed(1)}</strong> px</span>
          </div>

          <div className="form-control">
            <div className="form-label-row">
              <label htmlFor="sc-point-radius">半径 (radius)</label>
              <input
                id="sc-point-radius-num"
                type="number"
                min={0.5}
                max={200}
                step={0.5}
                value={selectedPoint.radius}
                onChange={(e) => {
                  const v = parseFloat(e.target.value)
                  if (!Number.isNaN(v) && v > 0) updateSelectedPointField('radius', v)
                }}
              />
            </div>
            <input
              id="sc-point-radius"
              type="range"
              min={1}
              max={200}
              step={0.5}
              value={selectedPoint.radius}
              onChange={(e) => updateSelectedPointField('radius', parseFloat(e.target.value))}
            />
          </div>

          <div className="form-control">
            <div className="form-label-row">
              <label htmlFor="sc-point-smudge">ぼかし量 (smudgeRadius)</label>
              <input
                id="sc-point-smudge-num"
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={selectedPoint.smudgeRadius}
                onChange={(e) => {
                  const v = parseFloat(e.target.value)
                  if (!Number.isNaN(v) && v >= 0) updateSelectedPointField('smudgeRadius', v)
                }}
              />
            </div>
            <input
              id="sc-point-smudge"
              type="range"
              min={0}
              max={60}
              step={0.5}
              value={selectedPoint.smudgeRadius}
              onChange={(e) => updateSelectedPointField('smudgeRadius', parseFloat(e.target.value))}
            />
          </div>

          <div className="form-control">
            <div className="form-label-row">
              <label htmlFor="sc-point-alpha">不透明度 (alpha)</label>
              <input
                id="sc-point-alpha-num"
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={selectedPoint.alpha}
                onChange={(e) => {
                  const v = parseFloat(e.target.value)
                  if (!Number.isNaN(v) && v >= 0 && v <= 1) updateSelectedPointField('alpha', v)
                }}
              />
            </div>
            <input
              id="sc-point-alpha"
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={selectedPoint.alpha}
              onChange={(e) => updateSelectedPointField('alpha', parseFloat(e.target.value))}
            />
          </div>
        </div>

        {/* ストローク全体表示設定 */}
        <div className="panel-section">
          <h2 className="section-title">描画・ガイド設定</h2>
          <div className="inline-settings-row">
            <label className="color-picker-label">
              <span>描画色</span>
              <input
                type="color"
                value={strokeHexColor}
                onChange={(e) => setStrokeHexColor(e.target.value)}
              />
            </label>

            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={showHandles}
                onChange={(e) => setShowHandles(e.target.checked)}
              />
              <span>頂点マーカーを表示</span>
            </label>
          </div>

          <div className="form-control" style={{ marginTop: '8px' }}>
            <div className="form-label-row">
              <label htmlFor="sc-global-smudge">全体追加ぼかし (uSmudgeRadius)</label>
              <span className="value-text">{globalSmudgeRadius.toFixed(1)}</span>
            </div>
            <input
              id="sc-global-smudge"
              type="range"
              min={0}
              max={15}
              step={0.5}
              value={globalSmudgeRadius}
              onChange={(e) => setGlobalSmudgeRadius(parseFloat(e.target.value))}
            />
          </div>
        </div>

        {/* 最下部：JSON テキストエリア */}
        <div className="panel-section json-section">
          <div className="section-header-row">
            <h2 className="section-title">頂点データ JSON (自由頂点数)</h2>
          </div>
          <textarea
            className={`json-textarea ${jsonError ? 'has-error' : ''}`}
            value={jsonText}
            onChange={handleJsonChange}
            onBlur={handleJsonBlur}
            spellCheck={false}
            rows={8}
          />
          {jsonError && <div className="json-error-msg">{jsonError}</div>}
        </div>
      </aside>

      {/* 右側：WebGLキャンバス + ルーラー・ワイヤーフレーム・操作用Canvas2Dオーバーレイ */}
      <section className="canvas-workspace">
        <div className="canvas-stage-header">
          <span className="stage-hint">
            各頂点のぼかし量 (smudgeRadius) を半径 (radius) と同じに設定しています。オレンジの丸は内側縮退ピボット頂点です。
          </span>
          <span className="stage-dimensions">
            {CANVAS_WIDTH} × {CANVAS_HEIGHT} px
          </span>
        </div>

        <div
          className="canvas-stack-container"
          style={{ width: CANVAS_WIDTH, height: CANVAS_HEIGHT }}
        >
          <CanvasGridBackground width={CANVAS_WIDTH} height={CANVAS_HEIGHT} />
          <canvas
            ref={glCanvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            className="webgl-stroke-canvas"
          />
          <CanvasRulerOverlay
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            points={points}
            selectedPointIndex={safeSelectedIndex}
            showHandles={showHandles}
            wireframeData={wireframeData}
            onSelectPoint={setSelectedPointIndex}
            onMovePoint={handleMovePoint}
          />
        </div>
      </section>
    </div>
  )
}
