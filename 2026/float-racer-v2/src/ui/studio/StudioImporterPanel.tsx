import { ReactNode, useState } from 'react';
import { BASE_PERFORMANCE_MACHINES } from '../../entities/machines';
import { SerializedVoxelModel, VoxelBuildParams } from '../../voxel/types';

interface StudioImporterPanelProps {
  activeName: string;
  activePresetId: string;
  buildParams: VoxelBuildParams;
  activeSourceDataUrl: string | null;
  activeModel: SerializedVoxelModel | null;
  statusText: string;
  isBusy: boolean;
  onFileSelected: (file: File) => void;
  onNameChange: (name: string) => void;
  onPresetChange: (presetId: string) => void;
  onToleranceChange: (tolerance: number) => void;
  onAutoSkipChange: (autoSkip: boolean) => void;
  onRebuild: () => void;
  onOpenGuide: () => void;
  thrusterEditor: ReactNode;
}

export function StudioImporterPanel({
  activeName,
  activePresetId,
  buildParams,
  activeSourceDataUrl,
  activeModel,
  statusText,
  isBusy,
  onFileSelected,
  onNameChange,
  onPresetChange,
  onToleranceChange,
  onAutoSkipChange,
  onRebuild,
  onOpenGuide,
  thrusterEditor,
}: StudioImporterPanelProps) {
  const [dragover, setDragover] = useState(false);

  return (
    <div className="studio-panel left">
      <div className="section-header" style={{ marginBottom: 8 }}>
        <span>6-VIEW IMPORTER</span>
        <span>64³</span>
      </div>

      <label
        id="drop-zone"
        className={`studio-dropzone ${dragover ? 'dragover' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragover(true);
        }}
        onDragLeave={() => setDragover(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragover(false);
          const f = e.dataTransfer?.files?.[0];
          if (f) onFileSelected(f);
        }}
      >
        <input
          id="file-input"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) onFileSelected(f);
            e.currentTarget.value = '';
          }}
        />
        <strong>ローカルから6面図画像を選択</strong>
        <span>PNG / JPG をクリックまたはドロップ</span>
      </label>

      <button type="button" className="studio-guide-link" onClick={onOpenGuide}>
        六面図画像の作成について
      </button>

      <div className="studio-field">
        <label>マシン名</label>
        <input
          id="input-name"
          type="text"
          maxLength={24}
          value={activeName}
          onChange={(e) => onNameChange(e.target.value)}
        />
      </div>

      <div className="studio-field">
        <label>性能ベース</label>
        <select
          id="select-preset"
          value={activePresetId}
          onChange={(e) => onPresetChange(e.target.value)}
        >
          {BASE_PERFORMANCE_MACHINES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({m.maxSpeedKmh}km/h)
            </option>
          ))}
        </select>
      </div>

      <div className="studio-field">
        <label>
          背景透過 許容値: <strong id="tol-val">{buildParams.tolerance}</strong>
        </label>
        <input
          id="input-tol"
          type="range"
          min={0}
          max={100}
          step={1}
          value={buildParams.tolerance}
          onChange={(e) => onToleranceChange(Number(e.target.value))}
        />
      </div>

      <div className="studio-field checkbox">
        <label>
          <input
            id="chk-autoskip"
            type="checkbox"
            checked={buildParams.autoSkipTransparent}
            onChange={(e) => onAutoSkipChange(e.target.checked)}
          />
          透過済みPNGは透過処理をスキップ
        </label>
      </div>

      <div className="studio-btn-stack">
        <button
          id="btn-rebuild"
          type="button"
          className="retro-btn small"
          disabled={!activeSourceDataUrl || isBusy}
          onClick={onRebuild}
        >
          設定を反映して再生成
        </button>
      </div>

      {thrusterEditor}

      {activeModel && (
        <div className="studio-atlas-box">
          <div className="hud-label" style={{ marginBottom: 4 }}>
            ATLAS ({activeModel.atlasWidth}×{activeModel.atlasHeight})
          </div>
          <img className="studio-atlas-img" src={activeModel.atlasDataUrl} alt="Atlas" />
        </div>
      )}

      <div className="studio-status">{statusText}</div>
    </div>
  );
}
