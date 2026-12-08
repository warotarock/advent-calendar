import { getMachineById } from '../../entities/machines';
import { getCourseById } from '../../track/courses';
import { CustomMachineRecord } from '../../storage/CustomModelDB';
import { GameUiActions } from '../../game/GameUiBridge';

interface RaceConfirmScreenProps {
  selectedMachineId: string;
  selectedCourseId: string;
  racerCount: number;
  customRecords: CustomMachineRecord[];
  actions: GameUiActions;
}

export function RaceConfirmScreen({
  selectedMachineId,
  selectedCourseId,
  racerCount,
  customRecords,
  actions,
}: RaceConfirmScreenProps) {
  const machine = getMachineById(selectedMachineId, customRecords);
  const course = getCourseById(selectedCourseId);

  return (
    <div
      className="screen-overlay screen-with-top-header"
      style={{ justifyContent: 'space-between' }}
    >
      <div className="screen-top-header">RACE CONFIRM</div>

      <div className="retro-panel" style={{ marginBottom: 'auto', marginTop: 'auto' }}>
        <div className="confirm-box" style={{ marginBottom: 12 }}>
          <div>
            <strong>MACHINE:</strong> {machine.name} ({machine.code}) / MAX {machine.maxSpeedKmh}{' '}
            km/h
          </div>
          <div>
            <strong>COURSE:</strong> {course.name} ({course.laps} LAPS)
          </div>
          <div>
            <strong>GRID:</strong> {racerCount} MACHINES (PLAYER + {racerCount - 1} CPU)
          </div>
        </div>
        <div className="confirm-box">
          <strong>操作ガイド（自動加速 ON / ブースト初期1・1周+1回復）</strong>
          <br />
          ・タッチ：下部パッドで左右ステア＆空中上下ピッチ / 左右フリックでタックル / 右の{' '}
          <code>BOOST</code> ボタンで加速
          <br />
          ・キーボード：<code>A/D</code>・<code>←/→</code> ステア / <code>Q/E</code>・左右2回押し
          タックル / <code>Space</code>・<code>Shift</code> ブースト / <code>W/S</code>・
          <code>↑/↓</code> 空中ピッチ / <code>C</code> カメラ切替
        </div>
        <div className="btn-row single-row-mobile">
          <button
            id="btn-back"
            className="retro-btn"
            type="button"
            onClick={() => {
              actions.playUiClick();
              actions.transitionTo('COURSE_SELECT');
            }}
          >
            BACK
          </button>
          <button
            id="btn-go"
            className="retro-btn primary"
            type="button"
            onClick={() => {
              actions.unlockSound();
              actions.playUiConfirm();
              actions.transitionTo('RACE');
            }}
          >
            START RACE
          </button>
        </div>
      </div>
    </div>
  );
}
