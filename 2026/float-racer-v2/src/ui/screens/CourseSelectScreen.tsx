import { COURSES, getCourseById } from '../../track/courses';
import { GameUiActions } from '../../game/GameUiBridge';

interface CourseSelectScreenProps {
  selectedCourseId: string;
  racerCount: number;
  actions: GameUiActions;
}

export function CourseSelectScreen({
  selectedCourseId,
  racerCount,
  actions,
}: CourseSelectScreenProps) {
  const current = getCourseById(selectedCourseId);

  return (
    <div
      className="screen-overlay screen-with-top-header"
      style={{ justifyContent: 'space-between', background: 'transparent' }}
    >
      <div className="screen-top-header">COURSE SELECT</div>

      <div className="retro-panel fixed-panel course-select-panel">
        <div className="scroll-list-area course-grid-3col">
          {COURSES.map((c) => {
            const selected = c.id === selectedCourseId;
            return (
              <div
                key={c.id}
                className={`select-card ${selected ? 'selected' : ''}`}
                data-course-id={c.id}
                onClick={() => {
                  actions.playUiClick();
                  actions.setSelectedCourse(c.id);
                }}
              >
                <div
                  className="card-swatch"
                  style={{
                    background: `linear-gradient(90deg, ${c.skyColor}, ${c.cloudColor})`,
                  }}
                />
                <div className="card-title">{c.name}</div>
                <div className="card-meta">{c.subtitle}</div>
                <div className="stat-row">
                  <span>CLASS</span>
                  <span>{c.difficulty}</span>
                </div>
                <div className="stat-row">
                  <span>LAPS</span>
                  <span>{c.laps}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="fixed-footer-stack">
          <div className="racer-count-bar" style={{ marginBottom: 8 }}>
            <span>参加台数:</span>
            <input
              id="racer-count-slider"
              type="range"
              min={30}
              max={50}
              step={1}
              value={racerCount}
              onChange={(e) => actions.setRacerCount(Number(e.target.value))}
            />
            <strong id="racer-count-val">{racerCount} 台</strong>
          </div>
          <div className="confirm-box course-desc-box">{current.description}</div>
          <div className="btn-row single-row-mobile" style={{ marginTop: 10 }}>
            <button
              id="btn-back"
              className="retro-btn"
              type="button"
              onClick={() => {
                actions.playUiClick();
                actions.transitionTo('MACHINE_SELECT');
              }}
            >
              BACK
            </button>
            <button
              id="btn-next"
              className="retro-btn primary"
              type="button"
              onClick={() => {
                actions.playUiConfirm();
                actions.transitionTo('RACE_CONFIRM');
              }}
            >
              NEXT
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
