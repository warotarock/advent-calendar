import { useMemo } from 'react';
import {
  MACHINES,
  customRecordToMachineSpec,
  getMachineById,
} from '../../entities/machines';
import { CustomMachineRecord } from '../../storage/CustomModelDB';
import { GameUiActions } from '../../game/GameUiBridge';

interface MachineSelectScreenProps {
  selectedMachineId: string;
  customRecords: CustomMachineRecord[];
  actions: GameUiActions;
}

export function MachineSelectScreen({
  selectedMachineId,
  customRecords,
  actions,
}: MachineSelectScreenProps) {
  const { customMap, allMachines } = useMemo(() => {
    const map = new Map(customRecords.map((r) => [r.id, r]));
    const list = [
      ...MACHINES,
      ...customRecords.map((r) => customRecordToMachineSpec(r)),
    ];
    return { customMap: map, allMachines: list };
  }, [customRecords]);

  const current = getMachineById(selectedMachineId, customRecords);

  return (
    <div
      className="screen-overlay screen-with-top-header"
      style={{
        justifyContent: 'space-between',
        background:
          'linear-gradient(to bottom, rgba(6,10,24,0.18) 0%, rgba(6,10,24,0.12) 34%, rgba(6,10,24,0.88) 100%)',
      }}
    >
      <div className="screen-top-header">MACHINE SELECT</div>

      <div className="retro-panel fixed-panel machine-select-panel">
        <div className="machine-select-body">
          <div className="scroll-list-area machine-grid-3col">
            {allMachines.map((m) => {
              const selected = m.id === selectedMachineId;
              const customRec = customMap.get(m.id);

              return (
                <div
                  key={m.id}
                  className={`select-card machine-thumb-card ${selected ? 'selected' : ''}`}
                  data-machine-id={m.id}
                  onClick={() => {
                    actions.unlockSound();
                    actions.playUiClick();
                    actions.setSelectedMachine(m.id);
                  }}
                >
                  <div className="machine-thumb-frame">
                    {m.isCustom && customRec ? (
                      <div
                        className="machine-thumb-atlas-crop"
                        style={{
                          backgroundImage: `url("${customRec.modelData.atlasDataUrl}")`,
                        }}
                      />
                    ) : m.thumbnailUrl ? (
                      <img
                        className="machine-thumb-img"
                        src={m.thumbnailUrl}
                        alt={m.name}
                        loading="lazy"
                      />
                    ) : (
                      <div
                        className="card-swatch"
                        style={{
                          background: `linear-gradient(90deg, ${m.primaryColor} 70%, ${m.accentColor} 70%)`,
                        }}
                      />
                    )}
                  </div>
                  <div className="machine-thumb-name">
                    {m.name}
                    {m.isCustom && <span className="custom-badge">CUSTOM</span>}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="machine-spec-pane">
            <div className="spec-head-row">
              <div className="spec-title">{current.name}</div>
              <div className="spec-code">
                {current.code}
                {current.isCustom ? ' // CUSTOM' : ''}
              </div>
            </div>
            <div className="spec-stats">
              <div className="stat-row">
                <span>SPEED</span>
                <strong>{current.maxSpeedKmh}</strong>
              </div>
              <div className="stat-row">
                <span>ACCEL</span>
                <strong>{current.acceleration}</strong>
              </div>
              <div className="stat-row">
                <span>HANDLE</span>
                <strong>{Math.round(current.handling * 100)}</strong>
              </div>
              <div className="stat-row">
                <span>MASS</span>
                <strong>{current.mass.toFixed(2)}</strong>
              </div>
            </div>
            <div className="spec-desc">{current.description}</div>
          </div>
        </div>

        <div className="btn-row fixed-footer single-row-mobile">
          <button
            id="btn-back"
            className="retro-btn"
            type="button"
            onClick={() => {
              actions.playUiClick();
              actions.transitionTo('TITLE');
            }}
          >
            BACK
          </button>
          <button
            id="btn-studio"
            className="retro-btn"
            type="button"
            onClick={() => {
              actions.unlockSound();
              actions.playUiConfirm();
              actions.transitionTo('MODEL_STUDIO');
            }}
          >
            3D CUSTOM GARAGE
          </button>
          <button
            id="btn-next"
            className="retro-btn primary"
            type="button"
            onClick={() => {
              actions.playUiConfirm();
              actions.transitionTo('COURSE_SELECT');
            }}
          >
            NEXT
          </button>
        </div>
      </div>
    </div>
  );
}
