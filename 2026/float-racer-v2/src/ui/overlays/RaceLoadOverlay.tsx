import { RaceLoadProgress } from '../../game/GameUiBridge';

interface RaceLoadOverlayProps {
  raceLoad: Readonly<RaceLoadProgress>;
}

export function RaceLoadOverlay({ raceLoad }: RaceLoadOverlayProps) {
  if (!raceLoad.visible) return null;

  const pct = raceLoad.total > 0 ? Math.round((raceLoad.loaded / raceLoad.total) * 100) : 0;

  return (
    <div className="race-load-overlay" style={{ display: 'flex' }}>
      <div className="race-load-box retro-panel">
        <div className="race-load-title">LOADING RACE MODELS...</div>
        <div className="race-load-bar-track">
          <div className="race-load-bar-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="race-load-status">
          {raceLoad.loaded} / {raceLoad.total} ({pct}%)
        </div>
      </div>
    </div>
  );
}
