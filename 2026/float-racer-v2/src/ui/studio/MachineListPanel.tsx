import { CustomMachineRecord } from '../../storage/CustomModelDB';

interface MachineListPanelProps {
  records: CustomMachineRecord[];
  editingRecordId: string | null;
  isBusy: boolean;
  onNewMachine: () => void;
  onSelectRecord: (rec: CustomMachineRecord) => void;
  onCopyRecord: (id: string) => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
}

export function MachineListPanel({
  records,
  editingRecordId,
  isBusy,
  onNewMachine,
  onSelectRecord,
  onCopyRecord,
  onDeleteRecord,
  onClearAll,
}: MachineListPanelProps) {
  return (
    <div className="studio-panel right">
      <div className="section-header" style={{ marginBottom: 8 }}>
        <span>MACHINE LIST</span>
        <button
          id="btn-new-machine"
          className="retro-btn small studio-new-btn"
          type="button"
          disabled={isBusy}
          onClick={onNewMachine}
        >
          新規作成
        </button>
      </div>

      <div className="studio-saved-list">
        {records.length === 0 ? (
          <div className="studio-empty">保存されたカスタムモデルはまだありません。</div>
        ) : (
          records.map((rec) => (
            <div
              key={rec.id}
              className={`studio-saved-item ${rec.id === editingRecordId ? 'selected' : ''}`}
              data-load-id={rec.id}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                onSelectRecord(rec);
              }}
            >
              <img className="studio-thumb" src={rec.modelData.atlasDataUrl} alt={rec.name} />
              <div className="studio-saved-info">
                <div className="studio-saved-name">{rec.name}</div>
                <div className="studio-saved-meta">
                  {rec.modelData.voxelCount} vox / スラスター {rec.modelData.thrusters?.length ?? 2}
                  基
                </div>
                <div className="studio-saved-actions">
                  <button
                    type="button"
                    className="retro-btn small"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCopyRecord(rec.id);
                    }}
                  >
                    コピー作成
                  </button>
                  <button
                    type="button"
                    className="retro-btn small danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteRecord(rec.id);
                    }}
                  >
                    削除
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="studio-danger-footer">
        <button
          id="btn-clear-db"
          type="button"
          className="retro-btn small danger"
          style={{ width: '100%' }}
          onClick={onClearAll}
        >
          IndexedDB データを全削除
        </button>
      </div>
    </div>
  );
}
