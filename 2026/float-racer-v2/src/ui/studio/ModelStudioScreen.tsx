import { useCallback, useEffect, useRef, useState } from 'react';
import { BASE_PERFORMANCE_MACHINES } from '../../entities/machines';
import { GameUiActions, StudioBridge } from '../../game/GameUiBridge';
import { CustomMachineRecord } from '../../storage/CustomModelDB';
import {
  DEFAULT_VOXEL_BUILD_PARAMS,
  SerializedVoxelModel,
  ThrusterConfig,
  VoxelBuildParams,
  getDefaultThrustersForBounds,
} from '../../voxel/types';
import { buildSerializedVoxelModelFromImageUrl } from '../../voxel/VoxelMeshLoader';
import { MachineListPanel } from './MachineListPanel';
import { StudioImporterPanel } from './StudioImporterPanel';
import { StudioViewport } from './StudioViewport';
import { ThrusterEditor } from './ThrusterEditor';

const INITIAL_MACHINE_NAME = 'MY CUSTOM RACER';
const INITIAL_STATUS_TEXT =
  '6面図画像（PNG / JPG）を読み込むと自動で64×64×64の3Dモデルを生成します。';

interface ModelStudioScreenProps {
  visible: boolean;
  records: CustomMachineRecord[];
  actions: GameUiActions;
  studio: StudioBridge;
}

export function ModelStudioScreen({
  visible,
  records,
  actions,
  studio,
}: ModelStudioScreenProps) {
  const [activeSourceDataUrl, setActiveSourceDataUrl] = useState<string | null>(null);
  const [activeModel, setActiveModel] = useState<SerializedVoxelModel | null>(null);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [activeThrusters, setActiveThrusters] = useState<ThrusterConfig[]>([]);
  const [selectedThrusterIdx, setSelectedThrusterIdx] = useState(0);
  const [mirrorX, setMirrorX] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [mobileTab, setMobileTab] = useState<'edit' | 'saved'>('edit');
  const [showGuideDialog, setShowGuideDialog] = useState(false);

  const [activeName, setActiveName] = useState(INITIAL_MACHINE_NAME);
  const [activePresetId, setActivePresetId] = useState(BASE_PERFORMANCE_MACHINES[0].id);
  const [buildParams, setBuildParams] = useState<VoxelBuildParams>({
    ...DEFAULT_VOXEL_BUILD_PARAMS,
  });
  const [statusText, setStatusText] = useState(INITIAL_STATUS_TEXT);
  const [isBusy, setIsBusy] = useState(false);

  const prevVisibleRef = useRef(false);

  const syncModelThrusters = useCallback(
    (nextThrusters: ThrusterConfig[], nextSelectedIdx: number) => {
      setActiveThrusters(nextThrusters);
      setSelectedThrusterIdx(nextSelectedIdx);
      setActiveModel((prev) =>
        prev
          ? {
              ...prev,
              thrusters: nextThrusters.map((t) => ({ ...t })),
            }
          : null
      );
      studio.updateThrusters(nextThrusters, nextSelectedIdx);
    },
    [studio]
  );

  const loadRecordIntoPreview = useCallback(
    (rec: CustomMachineRecord) => {
      const thrusters =
        rec.modelData.thrusters && rec.modelData.thrusters.length > 0
          ? rec.modelData.thrusters.map((t) => ({ ...t }))
          : getDefaultThrustersForBounds(rec.modelData.bounds);
      const model: SerializedVoxelModel = {
        ...rec.modelData,
        thrusters: thrusters.map((t) => ({ ...t })),
      };

      setEditingRecordId(rec.id);
      setActiveSourceDataUrl(rec.sourceImageDataUrl);
      setActiveThrusters(thrusters);
      setSelectedThrusterIdx(0);
      setActiveModel(model);
      setActiveName(rec.name);
      setActivePresetId(rec.basePresetId);
      setBuildParams({ ...DEFAULT_VOXEL_BUILD_PARAMS, ...rec.buildParams });
      setStatusText(`保存済みモデル「${rec.name}」を表示中（スラスター ${thrusters.length}基）`);
      studio.previewModel(model, 0);
    },
    [studio]
  );

  // Run entry initialization whenever the screen transitions from hidden -> visible
  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = visible;
    if (!visible || wasVisible) return;

    studio.toggleAutoRotate(autoRotate);
    if (activeModel) {
      studio.previewModel(activeModel, selectedThrusterIdx);
    } else if (records.length > 0) {
      loadRecordIntoPreview(records[0]);
    } else {
      studio.previewModel(null, -1);
    }
  }, [
    visible,
    autoRotate,
    activeModel,
    selectedThrusterIdx,
    records,
    studio,
    loadRecordIntoPreview,
  ]);

  const handleNewMachine = useCallback(() => {
    if (isBusy) return;
    setEditingRecordId(null);
    setActiveSourceDataUrl(null);
    setActiveModel(null);
    setActiveThrusters([]);
    setSelectedThrusterIdx(0);
    setActiveName(INITIAL_MACHINE_NAME);
    setActivePresetId(BASE_PERFORMANCE_MACHINES[0].id);
    setBuildParams({ ...DEFAULT_VOXEL_BUILD_PARAMS });
    setStatusText(INITIAL_STATUS_TEXT);
    actions.playUiClick();
    studio.previewModel(null, -1);
  }, [isBusy, actions, studio]);

  const rebuildActiveModel = useCallback(
    async (
      sourceDataUrl: string | null,
      params: VoxelBuildParams,
      currentThrusters: ThrusterConfig[],
      currentSelectedIdx: number,
      resetThrusters = false
    ) => {
      if (!sourceDataUrl) return;
      setIsBusy(true);
      setStatusText('64×64×64 3Dモデルを削り出し中...');

      try {
        const t0 = performance.now();
        const model = await buildSerializedVoxelModelFromImageUrl(sourceDataUrl, params);
        const ms = Math.round(performance.now() - t0);

        const nextThrusters =
          resetThrusters || currentThrusters.length === 0
            ? getDefaultThrustersForBounds(model.bounds)
            : currentThrusters;
        const nextIdx = resetThrusters || currentThrusters.length === 0 ? 0 : currentSelectedIdx;

        model.thrusters = nextThrusters.map((t) => ({ ...t }));
        setActiveThrusters(nextThrusters);
        setSelectedThrusterIdx(nextIdx);
        setActiveModel(model);
        setStatusText(
          `生成完了 (${ms}ms): ${model.voxelCount} vox / ${model.faceCount} tris — モデル表面クリックでスラスター配置可能`
        );
        studio.previewModel(model, nextIdx);
        actions.playUiConfirm();
      } catch (err) {
        setStatusText(`生成エラー: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setIsBusy(false);
      }
    },
    [studio, actions]
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        setStatusText('エラー: PNG または JPG 画像ファイルを選択してください。');
        return;
      }

      const baseName = file.name.replace(/\.[^.]+$/, '').slice(0, 22).toUpperCase();
      setActiveName(baseName || 'CUSTOM RACER');

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('ファイル読み込みに失敗しました'));
        reader.readAsDataURL(file);
      });

      setEditingRecordId(null);
      setActiveSourceDataUrl(dataUrl);
      await rebuildActiveModel(dataUrl, buildParams, [], 0, true);
    },
    [buildParams, rebuildActiveModel]
  );

  const handleSurfaceClick = useCallback(
    (clientX: number, clientY: number) => {
      if (!activeModel || activeThrusters.length === 0) return;
      const hit = studio.pickSurfacePoint(clientX, clientY);
      if (!hit) return;

      const idx = Math.max(0, Math.min(activeThrusters.length - 1, selectedThrusterIdx));
      const prev = activeThrusters[idx];
      const nextPos = {
        x: Number(hit.x.toFixed(3)),
        y: Number(hit.y.toFixed(3)),
        z: Number(hit.z.toFixed(3)),
      };

      const nextList = activeThrusters.map((t) => ({ ...t }));

      if (mirrorX && nextList.length >= 2) {
        let mirrorIdx = -1;
        let bestDist = 0.65;
        for (let i = 0; i < nextList.length; i++) {
          if (i === idx) continue;
          const t = nextList[i];
          const d = Math.hypot(t.x + prev.x, t.y - prev.y, t.z - prev.z);
          if (d < bestDist) {
            bestDist = d;
            mirrorIdx = i;
          }
        }
        if (mirrorIdx >= 0) {
          nextList[mirrorIdx] = {
            ...nextList[mirrorIdx],
            x: Number((-nextPos.x).toFixed(3)),
            y: nextPos.y,
            z: nextPos.z,
          };
        }
      }

      nextList[idx] = { ...prev, ...nextPos };

      actions.playUiClick();
      setStatusText(
        `スラスター #${idx + 1} を表面座標 (${nextPos.x}, ${nextPos.y}, ${nextPos.z}) へ配置しました。`
      );
      syncModelThrusters(nextList, idx);
    },
    [activeModel, activeThrusters, selectedThrusterIdx, mirrorX, studio, actions, syncModelThrusters]
  );

  const handleAddThruster = useCallback(
    (asPair: boolean) => {
      if (!activeModel) return;
      const maxThrusters = 8;
      const curr = activeThrusters[selectedThrusterIdx];
      const outerColor = curr?.outerColor ?? '#ff6b1a';
      const innerColor = curr?.innerColor ?? '#fff59d';
      const scale = curr?.scale ?? 0.9;
      const { rearZ, thrusterY, thrusterHalfSpacing } = activeModel.bounds;

      const nextList = activeThrusters.map((t) => ({ ...t }));
      let nextIdx = selectedThrusterIdx;

      if (asPair) {
        if (nextList.length + 2 > maxThrusters) {
          setStatusText(`スラスターは最大 ${maxThrusters} 基まで設定できます。`);
          return;
        }
        const xOff = Number(Math.min(1.8, thrusterHalfSpacing + 0.45).toFixed(3));
        nextList.push(
          {
            x: -xOff,
            y: thrusterY,
            z: Number((rearZ - 0.12).toFixed(3)),
            scale,
            outerColor,
            innerColor,
          },
          {
            x: xOff,
            y: thrusterY,
            z: Number((rearZ - 0.12).toFixed(3)),
            scale,
            outerColor,
            innerColor,
          }
        );
        nextIdx = nextList.length - 2;
      } else {
        if (nextList.length >= maxThrusters) {
          setStatusText(`スラスターは最大 ${maxThrusters} 基まで設定できます。`);
          return;
        }
        nextList.push({
          x: 0,
          y: thrusterY,
          z: Number((rearZ - 0.12).toFixed(3)),
          scale,
          outerColor,
          innerColor,
        });
        nextIdx = nextList.length - 1;
      }

      actions.playUiClick();
      syncModelThrusters(nextList, nextIdx);
    },
    [activeModel, activeThrusters, selectedThrusterIdx, actions, syncModelThrusters]
  );

  const handleRemoveSelectedThruster = useCallback(() => {
    if (activeThrusters.length <= 1) {
      setStatusText('スラスターは最低1基必要です。');
      return;
    }
    const nextList = activeThrusters.filter((_, i) => i !== selectedThrusterIdx);
    const nextIdx = Math.min(selectedThrusterIdx, nextList.length - 1);
    actions.playUiClick();
    syncModelThrusters(nextList, nextIdx);
  }, [activeThrusters, selectedThrusterIdx, actions, syncModelThrusters]);

  const applyColorsToSelected = useCallback(
    (outer: string, inner: string, applyAll: boolean) => {
      if (activeThrusters.length === 0) return;
      const nextList = applyAll
        ? activeThrusters.map((t) => ({ ...t, outerColor: outer, innerColor: inner }))
        : activeThrusters.map((t, i) =>
            i === selectedThrusterIdx ? { ...t, outerColor: outer, innerColor: inner } : t
          );
      syncModelThrusters(nextList, selectedThrusterIdx);
    },
    [activeThrusters, selectedThrusterIdx, syncModelThrusters]
  );

  const handleSaveToDB = useCallback(
    async (saveAsCopy = false): Promise<string | null> => {
      if (!activeModel || !activeSourceDataUrl) {
        setStatusText('先に6面図画像を読み込んで3Dモデルを生成してください。');
        return null;
      }

      const existing =
        !saveAsCopy && editingRecordId
          ? (records.find((r) => r.id === editingRecordId) ?? null)
          : null;
      const isOverwrite = Boolean(existing);
      const id = existing
        ? existing.id
        : `custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const cleanName = activeName.trim() || 'CUSTOM RACER';
      const modelToSave: SerializedVoxelModel = {
        ...activeModel,
        thrusters: activeThrusters.map((t) => ({ ...t })),
      };

      const record: CustomMachineRecord = {
        id,
        name: cleanName,
        code: existing ? existing.code : 'USR-' + String(records.length + 1).padStart(2, '0'),
        basePresetId: activePresetId,
        createdAt: existing ? existing.createdAt : Date.now(),
        sourceImageDataUrl: activeSourceDataUrl,
        modelData: modelToSave,
        buildParams: { ...buildParams },
      };

      try {
        await studio.db.saveCustomModel(record);
        setEditingRecordId(record.id);
        const updated = await studio.db.listCustomModels();
        studio.notifyRecordsChanged(updated);
        actions.playUiConfirm();
        setStatusText(
          isOverwrite
            ? `「${cleanName}」（スラスター ${activeThrusters.length}基）を上書き保存しました！`
            : saveAsCopy
              ? `「${cleanName}」をコピーとして新規保存しました！`
              : `「${cleanName}」（スラスター ${activeThrusters.length}基）を新規保存しました！`
        );
        return record.id;
      } catch (err) {
        setStatusText(`保存エラー: ${err instanceof Error ? err.message : String(err)}`);
        return null;
      }
    },
    [
      activeModel,
      activeSourceDataUrl,
      editingRecordId,
      records,
      activeName,
      activeThrusters,
      activePresetId,
      buildParams,
      studio,
      actions,
    ]
  );

  const handleCopyRecord = useCallback(
    async (id: string) => {
      const src = records.find((r) => r.id === id);
      if (!src) return;
      const copyId = `custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const copyName = `${src.name.slice(0, 19)} COPY`;
      const copyRec: CustomMachineRecord = {
        ...src,
        id: copyId,
        name: copyName,
        code: 'USR-' + String(records.length + 1).padStart(2, '0'),
        createdAt: Date.now(),
        modelData: {
          ...src.modelData,
          thrusters: src.modelData.thrusters?.map((t) => ({ ...t })),
        },
        buildParams: { ...src.buildParams },
      };
      try {
        await studio.db.saveCustomModel(copyRec);
        const updated = await studio.db.listCustomModels();
        studio.notifyRecordsChanged(updated);
        actions.playUiConfirm();
        setStatusText(`「${src.name}」のコピー「${copyName}」を作成しました。`);
      } catch (err) {
        setStatusText(`コピー作成エラー: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [records, studio, actions]
  );

  const handleSortieCurrent = useCallback(async () => {
    if (!activeModel || !activeSourceDataUrl) return;
    let targetId = editingRecordId;
    if (!targetId || !records.some((r) => r.id === targetId)) {
      targetId = await handleSaveToDB(false);
    }
    if (targetId) {
      actions.playUiConfirm();
      studio.selectForRace(targetId);
    }
  }, [activeModel, activeSourceDataUrl, editingRecordId, records, handleSaveToDB, actions, studio]);

  const handleDeleteOne = useCallback(
    async (id: string) => {
      await studio.db.deleteCustomModel(id);
      if (editingRecordId === id) {
        setEditingRecordId(null);
      }
      const updated = await studio.db.listCustomModels();
      studio.notifyRecordsChanged(updated);
      actions.playUiClick();
      setStatusText('モデルを削除しました。');
    },
    [editingRecordId, studio, actions]
  );

  const handleClearAll = useCallback(async () => {
    const ok = window.confirm(
      'IndexedDBに保存されているすべてのカスタム画像と3Dモデルを削除します。よろしいですか？'
    );
    if (!ok) return;

    await studio.db.clearAllCustomModels();
    setEditingRecordId(null);
    studio.notifyRecordsChanged([]);
    actions.playUiClick();
    setStatusText('IndexedDB のデータをすべて削除しました。');
  }, [studio, actions]);

  return (
    <div
      className="studio-overlay"
      data-mobile-tab={mobileTab}
      style={{ display: visible ? undefined : 'none' }}
    >
      <div className="studio-mobile-tabs">
        <button
          className={`studio-mobile-tab ${mobileTab === 'edit' ? 'active' : ''}`}
          type="button"
          onClick={() => {
            if (mobileTab !== 'edit') {
              setMobileTab('edit');
              actions.playUiClick();
            }
          }}
        >
          編集 / 読込
        </button>
        <button
          className={`studio-mobile-tab ${mobileTab === 'saved' ? 'active' : ''}`}
          type="button"
          onClick={() => {
            if (mobileTab !== 'saved') {
              setMobileTab('saved');
              actions.playUiClick();
            }
          }}
        >
          保存済み ({records.length})
        </button>
      </div>

      <StudioImporterPanel
        activeName={activeName}
        activePresetId={activePresetId}
        buildParams={buildParams}
        activeSourceDataUrl={activeSourceDataUrl}
        activeModel={activeModel}
        statusText={statusText}
        isBusy={isBusy}
        onFileSelected={(file) => {
          void handleFileSelected(file);
        }}
        onNameChange={setActiveName}
        onPresetChange={setActivePresetId}
        onToleranceChange={(tolerance) => setBuildParams((prev) => ({ ...prev, tolerance }))}
        onAutoSkipChange={(autoSkipTransparent) =>
          setBuildParams((prev) => ({ ...prev, autoSkipTransparent }))
        }
        onRebuild={() => {
          void rebuildActiveModel(
            activeSourceDataUrl,
            buildParams,
            activeThrusters,
            selectedThrusterIdx,
            false
          );
        }}
        onOpenGuide={() => {
          actions.playUiClick();
          setShowGuideDialog(true);
        }}
        thrusterEditor={
          activeModel ? (
            <ThrusterEditor
              thrusters={activeThrusters}
              selectedIdx={selectedThrusterIdx}
              mirrorX={mirrorX}
              onSelectThruster={(idx) => {
                actions.playUiClick();
                syncModelThrusters(activeThrusters, idx);
              }}
              onAddThruster={handleAddThruster}
              onRemoveSelected={handleRemoveSelectedThruster}
              onToggleMirrorX={setMirrorX}
              onScaleChange={(scale) => {
                const nextList = activeThrusters.map((t, i) =>
                  i === selectedThrusterIdx ? { ...t, scale } : t
                );
                syncModelThrusters(nextList, selectedThrusterIdx);
              }}
              onColorChange={(outer, inner, applyAll) => {
                applyColorsToSelected(outer, inner, applyAll);
                if (applyAll) actions.playUiClick();
              }}
              onPresetClick={(outer, inner) => {
                applyColorsToSelected(outer, inner, false);
                actions.playUiClick();
              }}
            />
          ) : null
        }
      />

      <StudioViewport
        autoRotate={autoRotate}
        canSave={Boolean(activeModel) && !isBusy}
        onToggleRotate={() => {
          const next = !autoRotate;
          setAutoRotate(next);
          studio.toggleAutoRotate(next);
        }}
        onBack={() => {
          actions.playUiClick();
          studio.back();
        }}
        onSave={() => {
          void handleSaveToDB(false);
        }}
        onSortie={() => {
          void handleSortieCurrent();
        }}
        onOrbitDrag={studio.orbitDrag}
        onOrbitZoom={studio.orbitZoom}
        onSurfaceClick={handleSurfaceClick}
      />

      <MachineListPanel
        records={records}
        editingRecordId={editingRecordId}
        isBusy={isBusy}
        onNewMachine={handleNewMachine}
        onSelectRecord={(rec) => {
          actions.playUiClick();
          loadRecordIntoPreview(rec);
        }}
        onCopyRecord={(id) => {
          void handleCopyRecord(id);
        }}
        onDeleteRecord={(id) => {
          void handleDeleteOne(id);
        }}
        onClearAll={() => {
          void handleClearAll();
        }}
      />

      {showGuideDialog && (
        <div
          className="studio-guide-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="studio-guide-title"
          onClick={() => {
            actions.playUiClick();
            setShowGuideDialog(false);
          }}
        >
          <div className="studio-guide-dialog" onClick={(e) => e.stopPropagation()}>
            <h3 id="studio-guide-title" className="studio-guide-title">
              六面図画像の作成について
            </h3>
            <p className="studio-guide-desc">
              Google Flowツールでマシンの六面図を作成できます。ツールの利用にはGoogleのアカウントでログインしGoogle Flowが利用可能になっている必要があります。<br/>ログインしていないと「このツールは見つかりませんでした」と表示されることがあります。
            </p>
            <div className="studio-guide-actions">
              <a
                className="retro-btn small primary"
                href="https://flow.google.com/shared/tool/dacd865d-7aeb-4460-9ff7-5f5b99cc032e"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => actions.playUiConfirm()}
              >
                Google Flowで六面図を作成
              </a>
              <button
                type="button"
                className="retro-btn small"
                onClick={() => {
                  actions.playUiClick();
                  setShowGuideDialog(false);
                }}
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
