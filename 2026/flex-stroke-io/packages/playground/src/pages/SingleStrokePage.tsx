import React, { useEffect, useRef, useState } from 'react'
import {
  GPULineStrokeVertexBuffer,
  mat4,
  StrokeRenderer,
  StrokeShaderMode,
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
} from '../shared'

const CANVAS_WIDTH = 720
const CANVAS_HEIGHT = 540
const EXPECTED_POINT_COUNT = 4
const SHADER_MODE: StrokeShaderMode = 'General2024'

const INITIAL_POINTS: EditableStrokePoint[] = [
  { x: 140, y: 380, radius: 14, smudgeRadius: 5.0, alpha: 0.5 },
  { x: 270, y: 235, radius: 28, smudgeRadius: 0.0, alpha: 1.0 },
  { x: 490, y: 360, radius: 22, smudgeRadius: 0.0, alpha: 0.5 },
  { x: 610, y: 180, radius: 10, smudgeRadius: 10.0, alpha: 0.2 },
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
 * 頂点数4のストローク1本をWebGLで描画し、頂点選択・ドラッグ移動・パラメータ変更・JSON入出力を行う手動テストページ
 */
export const SingleStrokePage: React.FC = () => {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const rendererRef = useRef<StrokeRenderer | null>(null)
  const vertexBufferRef = useRef<GPULineStrokeVertexBuffer | null>(null)
  const texturesRef = useRef<StrokeSolidTexturePair | null>(null)

  const [points, setPoints] = useState<EditableStrokePoint[]>(INITIAL_POINTS)
  const [selectedPointIndex, setSelectedPointIndex] = useState<number>(1)
  const [strokeHexColor, setStrokeHexColor] = useState<string>('#1e293b')
  const [globalSmudgeRadius, setGlobalSmudgeRadius] = useState<number>(0.0)
  const [showHandles, setShowHandles] = useState<boolean>(true)

  const [jsonText, setJsonText] = useState<string>(() =>
    serializeStrokePointsToJson(INITIAL_POINTS)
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

    // 登録済みのシェーダーをコンパイル・初期化
    renderer.attachGL(renderer.render.context)

    // Canvas APIで単色画像を生成してWebGLテクスチャに転送（ペン先はシェーダー基準値0.5に合わせて50%グレー）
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

  // 頂点またはスタイル変更時にWebGLで再描画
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
      undefined,
      SHADER_MODE
    )

    const pMatrix = mat4.create()
    mat4.ortho(pMatrix, 0, CANVAS_WIDTH, CANVAS_HEIGHT, 0, -1, 1)
    const mMatrix = mat4.create()
    mat4.identity(mMatrix)

    renderer.drawBuffer(
      vertexBuffer,
      pMatrix,
      mMatrix,
      {
        smudgeRadius: globalSmudgeRadius,
        textureScale: 1.0,
        surfaceTextureStrength: 0.0,
        viewScalePixelRate: 1.0,
        globalAlpha: 1.0,
        nibTexture: textures.nibTexture,
        surfaceTexture: textures.surfaceTexture,
      },
      SHADER_MODE
    )

    render.flush()
  }, [points, strokeHexColor, globalSmudgeRadius])

  // UI操作やドラッグで points が更新されたとき、textarea 編集中でなければ JSON 表示を同期
  useEffect(() => {
    if (!isEditingTextareaRef.current) {
      setJsonText(serializeStrokePointsToJson(points))
      setJsonError(null)
    }
  }, [points])

  const selectedPoint = points[selectedPointIndex] ?? points[0]

  const updateSelectedPointField = (field: keyof EditableStrokePoint, value: number) => {
    isEditingTextareaRef.current = false
    setPoints((prev) =>
      prev.map((pt, idx) => (idx === selectedPointIndex ? { ...pt, [field]: value } : pt))
    )
  }

  const handleMovePoint = (index: number, x: number, y: number) => {
    isEditingTextareaRef.current = false
    setPoints((prev) =>
      prev.map((pt, idx) => (idx === index ? { ...pt, x, y } : pt))
    )
  }

  const handleJsonChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextText = e.target.value
    isEditingTextareaRef.current = true
    setJsonText(nextText)

    const result = parseAndValidateStrokePointsJson(nextText, {
      expectedLength: EXPECTED_POINT_COUNT,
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

  const handleResetDefault = () => {
    isEditingTextareaRef.current = false
    setPoints(INITIAL_POINTS)
    setJsonError(null)
  }

  return (
    <div className="page-split-layout">
      {/* 左側：入力UIパネル */}
      <aside className="control-panel">
        <div className="panel-section">
          <div className="section-header-row">
            <h2 className="section-title">頂点選択 (4 Points)</h2>
            <button type="button" className="btn-secondary" onClick={handleResetDefault}>
              初期値に戻す
            </button>
          </div>
          <div className="point-selector-grid">
            {points.map((pt, idx) => (
              <button
                key={idx}
                type="button"
                className={`point-tab-btn ${idx === selectedPointIndex ? 'active' : ''}`}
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
          <h2 className="section-title">
            選択頂点のパラメータ <span className="badge">Point #{selectedPointIndex}</span>
          </h2>

          <div className="coord-readout">
            <span>X: <strong>{selectedPoint.x.toFixed(1)}</strong> px</span>
            <span>Y: <strong>{selectedPoint.y.toFixed(1)}</strong> px</span>
          </div>

          <div className="form-control">
            <div className="form-label-row">
              <label htmlFor="point-radius">半径 (radius)</label>
              <input
                id="point-radius-num"
                type="number"
                min={0.5}
                max={100}
                step={0.5}
                value={selectedPoint.radius}
                onChange={(e) => {
                  const v = parseFloat(e.target.value)
                  if (!Number.isNaN(v) && v > 0) updateSelectedPointField('radius', v)
                }}
              />
            </div>
            <input
              id="point-radius"
              type="range"
              min={1}
              max={60}
              step={0.5}
              value={selectedPoint.radius}
              onChange={(e) => updateSelectedPointField('radius', parseFloat(e.target.value))}
            />
          </div>

          <div className="form-control">
            <div className="form-label-row">
              <label htmlFor="point-smudge">ぼかし量 (smudgeRadius)</label>
              <input
                id="point-smudge-num"
                type="number"
                min={0}
                max={50}
                step={0.5}
                value={selectedPoint.smudgeRadius}
                onChange={(e) => {
                  const v = parseFloat(e.target.value)
                  if (!Number.isNaN(v) && v >= 0) updateSelectedPointField('smudgeRadius', v)
                }}
              />
            </div>
            <input
              id="point-smudge"
              type="range"
              min={0}
              max={30}
              step={0.5}
              value={selectedPoint.smudgeRadius}
              onChange={(e) => updateSelectedPointField('smudgeRadius', parseFloat(e.target.value))}
            />
          </div>

          <div className="form-control">
            <div className="form-label-row">
              <label htmlFor="point-alpha">不透明度 (alpha)</label>
              <input
                id="point-alpha-num"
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
              id="point-alpha"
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
              <label htmlFor="global-smudge">全体ぼかし (uSmudgeRadius)</label>
              <span className="value-text">{globalSmudgeRadius.toFixed(1)}</span>
            </div>
            <input
              id="global-smudge"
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
            <h2 className="section-title">頂点データ JSON (貼り付けで復元)</h2>
          </div>
          <textarea
            className={`json-textarea ${jsonError ? 'has-error' : ''}`}
            value={jsonText}
            onChange={handleJsonChange}
            onBlur={handleJsonBlur}
            spellCheck={false}
            rows={10}
          />
          {jsonError && <div className="json-error-msg">{jsonError}</div>}
        </div>
      </aside>

      {/* 右側：WebGLキャンバス + ルーラー・操作用Canvas2Dオーバーレイ */}
      <section className="canvas-workspace">
        <div className="canvas-stage-header">
          <span className="stage-hint">
            キャンバス上の頂点（P0～P3）をクリックで選択、ドラッグで移動できます。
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
            selectedPointIndex={selectedPointIndex}
            showHandles={showHandles}
            onSelectPoint={setSelectedPointIndex}
            onMovePoint={handleMovePoint}
          />
        </div>
      </section>
    </div>
  )
}
