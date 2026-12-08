import { ThrusterConfig } from '../../voxel/types';

const FLAME_COLOR_PRESETS: Array<{ label: string; outer: string; inner: string }> = [
  { label: 'ORANGE', outer: '#ff6b1a', inner: '#fff59d' },
  { label: 'CYAN', outer: '#00c8ff', inner: '#e0ffff' },
  { label: 'MAGENTA', outer: '#ff2a85', inner: '#ffd1eb' },
  { label: 'EMERALD', outer: '#18e08a', inner: '#d9ffea' },
  { label: 'GOLD', outer: '#ffb800', inner: '#ffffff' },
];

interface ThrusterEditorProps {
  thrusters: ThrusterConfig[];
  selectedIdx: number;
  mirrorX: boolean;
  onSelectThruster: (idx: number) => void;
  onAddThruster: (asPair: boolean) => void;
  onRemoveSelected: () => void;
  onToggleMirrorX: (enabled: boolean) => void;
  onScaleChange: (scale: number) => void;
  onColorChange: (outer: string, inner: string, applyAll: boolean) => void;
  onPresetClick: (outer: string, inner: string) => void;
}

export function ThrusterEditor({
  thrusters,
  selectedIdx,
  mirrorX,
  onSelectThruster,
  onAddThruster,
  onRemoveSelected,
  onToggleMirrorX,
  onScaleChange,
  onColorChange,
  onPresetClick,
}: ThrusterEditorProps) {
  const selThruster = thrusters[selectedIdx] ?? null;
  if (!selThruster) return null;

  return (
    <div className="thruster-editor-box">
      <div className="thruster-header">
        <span>THRUSTER EDITOR ({thrusters.length}/8)</span>
        <span style={{ color: '#ffe44d' }}>表面クリック配置</span>
      </div>

      <div className="thruster-chip-row">
        {thrusters.map((t, i) => (
          <button
            key={i}
            type="button"
            className={`thruster-chip ${i === selectedIdx ? 'active' : ''}`}
            onClick={() => onSelectThruster(i)}
          >
            <span className="chip-dot" style={{ background: t.outerColor }} />#{i + 1}
          </button>
        ))}
      </div>

      <div className="thruster-btn-row">
        <button
          id="btn-add-single"
          type="button"
          className="retro-btn small"
          onClick={() => onAddThruster(false)}
        >
          + 1基追加
        </button>
        <button
          id="btn-add-pair"
          type="button"
          className="retro-btn small"
          onClick={() => onAddThruster(true)}
        >
          + 対称ペア
        </button>
        <button
          id="btn-del-thruster"
          type="button"
          className="retro-btn small danger"
          onClick={onRemoveSelected}
        >
          削除
        </button>
      </div>

      <div className="studio-field checkbox">
        <label>
          <input
            id="chk-mirror"
            type="checkbox"
            checked={mirrorX}
            onChange={(e) => onToggleMirrorX(e.target.checked)}
          />
          左右対称ミラー移動 (Mirror X)
        </label>
      </div>

      <div className="studio-field">
        <label>
          炎サイズ (#{selectedIdx + 1}):{' '}
          <strong id="tscale-val">{selThruster.scale.toFixed(2)}x</strong>
        </label>
        <input
          id="input-tscale"
          type="range"
          min={0.4}
          max={2.0}
          step={0.05}
          value={selThruster.scale}
          onChange={(e) => onScaleChange(Number(e.target.value))}
        />
      </div>

      <div className="studio-field">
        <label>炎カラープリセット</label>
        <div className="color-preset-row">
          {FLAME_COLOR_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="color-preset-btn"
              title={p.label}
              style={{ background: `linear-gradient(135deg, ${p.outer} 55%, ${p.inner} 55%)` }}
              onClick={() => onPresetClick(p.outer, p.inner)}
            />
          ))}
        </div>
      </div>

      <div className="color-picker-row">
        <label>
          外炎{' '}
          <input
            id="input-outer-color"
            type="color"
            value={selThruster.outerColor}
            onChange={(e) => onColorChange(e.target.value, selThruster.innerColor, false)}
          />
        </label>
        <label>
          芯炎{' '}
          <input
            id="input-inner-color"
            type="color"
            value={selThruster.innerColor}
            onChange={(e) => onColorChange(selThruster.outerColor, e.target.value, false)}
          />
        </label>
        <button
          id="btn-color-all"
          type="button"
          className="retro-btn small"
          onClick={() => onColorChange(selThruster.outerColor, selThruster.innerColor, true)}
        >
          全基へ適用
        </button>
      </div>
    </div>
  );
}
