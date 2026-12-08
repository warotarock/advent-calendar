import { useEffect } from 'react';
import { RaceResultSummary } from '../../game/types';
import { GameUiActions } from '../../game/GameUiBridge';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '--:--.--';
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  const whole = Math.floor(rem);
  const hundredths = Math.floor((rem - whole) * 100);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

interface RaceResultScreenProps {
  result: RaceResultSummary | null;
  actions: GameUiActions;
}

export function RaceResultScreen({ result, actions }: RaceResultScreenProps) {
  useEffect(() => {
    if (!result) {
      actions.transitionTo('COURSE_SELECT');
    }
  }, [result, actions]);

  if (!result) return null;

  const topRows = result.standings.slice(0, 8);
  const playerEntry = result.standings.find((s) => s.isPlayer);
  const displayRows = [...topRows];
  if (playerEntry && playerEntry.rank > 8) {
    displayRows.push(playerEntry);
  }

  const isChampion = result.playerRank === 1;

  return (
    <div className="screen-overlay">
      <div className="retro-panel">
        <div className="section-header">
          <span>RACE RESULT // {result.courseName}</span>
          <span className={isChampion ? 'rainbow-champion-text' : ''}>
            RANK {result.playerRank} / {result.totalRacers}
          </span>
        </div>
        <div
          className={`confirm-box ${isChampion ? 'rainbow-champion-box' : ''}`}
          style={{ marginBottom: 14, textAlign: 'center' }}
        >
          {isChampion && (
            <div className="champion-badge rainbow-champion-text">
              ★ 1ST PLACE CHAMPION! ★
            </div>
          )}
          <div className={`result-rank-heading ${isChampion ? 'rainbow-champion-text' : ''}`}>
            FINISH RANK: #{result.playerRank} / {result.totalRacers}
          </div>
          <div>
            MACHINE: {result.machineName} &nbsp;|&nbsp; TIME: {formatTime(result.playerTimeSec)}
          </div>
        </div>
        <table className="results-table">
          <thead>
            <tr>
              <th>RANK</th>
              <th>PILOT</th>
              <th>MACHINE</th>
              <th>TIME</th>
            </tr>
          </thead>
          <tbody>
            {displayRows.map((r) => (
              <tr
                key={`${r.rank}-${r.machineCode}-${r.isPlayer ? 'p' : 'c'}`}
                className={
                  r.isPlayer ? (isChampion ? 'player-row champion-row' : 'player-row') : ''
                }
              >
                <td>#{r.rank}</td>
                <td>
                  {r.name} {r.isPlayer ? '(YOU)' : ''}
                </td>
                <td>{r.machineCode}</td>
                <td>{r.finished ? formatTime(r.finishTimeSec) : 'RACING'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="btn-row">
          <button
            id="btn-course"
            className="retro-btn primary"
            type="button"
            onClick={() => {
              actions.playUiConfirm();
              actions.transitionTo('COURSE_SELECT');
            }}
          >
            RETURN TO COURSE SELECT
          </button>
        </div>
      </div>
    </div>
  );
}
