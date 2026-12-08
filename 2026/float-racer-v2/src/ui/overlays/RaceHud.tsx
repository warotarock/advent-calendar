import { MouseEvent, useEffect, useRef } from 'react';
import { RaceHudBridge, RaceHudUpdate } from '../../game/GameUiBridge';

interface RaceHudProps {
  hud: RaceHudBridge;
}

const preventFocus = (e: MouseEvent): void => {
  e.preventDefault();
};

/**
 * In-race HUD overlay. DOM structure is rendered by React, while 60fps telemetry
 * updates are applied imperatively via refs to avoid per-frame React re-renders.
 */
export function RaceHud({ hud }: RaceHudProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const speedNumRef = useRef<HTMLSpanElement | null>(null);
  const rankRef = useRef<HTMLDivElement | null>(null);
  const lapRef = useRef<HTMLDivElement | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const statusRef = useRef<HTMLDivElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const leftZoneRef = useRef<HTMLDivElement | null>(null);
  const rightZoneRef = useRef<HTMLDivElement | null>(null);
  const analogPadRef = useRef<HTMLDivElement | null>(null);
  const boostBtnRef = useRef<HTMLButtonElement | null>(null);
  const boostPipsRef = useRef<HTMLDivElement | null>(null);
  const camBtnRef = useRef<HTMLButtonElement | null>(null);
  const muteBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    hud.registerHandle({
      setVisible(visible: boolean) {
        if (rootRef.current) {
          rootRef.current.style.display = visible ? 'block' : 'none';
        }
      },
      flashTackleZone(dir: -1 | 1) {
        const el = dir === -1 ? leftZoneRef.current : rightZoneRef.current;
        if (!el) return;
        el.classList.add('flash');
        window.setTimeout(() => el.classList.remove('flash'), 240);
      },
      getAnalogPadElement() {
        return analogPadRef.current;
      },
      update(data: RaceHudUpdate) {
        if (speedNumRef.current) {
          speedNumRef.current.textContent = String(Math.round(data.speedKmh));
        }
        if (rankRef.current) {
          rankRef.current.textContent = `${data.rank} / ${data.totalRacers}`;
        }
        if (lapRef.current) {
          lapRef.current.textContent = `${Math.min(data.lap, data.totalLaps)} / ${data.totalLaps}`;
        }
        if (bannerRef.current) {
          bannerRef.current.textContent = data.bannerText;
        }
        if (progressFillRef.current) {
          progressFillRef.current.style.width = `${Math.max(0, Math.min(100, data.progressRatio * 100))}%`;
        }
        if (muteBtnRef.current) {
          muteBtnRef.current.textContent = data.muted ? 'SFX: OFF' : 'SFX: ON';
        }
        if (camBtnRef.current) {
          camBtnRef.current.textContent =
            data.cameraMode === 'HIGH'
              ? 'CAM: HIGH'
              : data.cameraMode === 'LOW'
                ? 'CAM: LOW'
                : 'CAM: STD';
        }

        if (boostPipsRef.current) {
          let pips = '';
          for (let i = 0; i < data.maxBoostCharges; i++) {
            pips += i < data.boostCharges ? '◆ ' : '◇ ';
          }
          boostPipsRef.current.textContent = pips.trim();
        }
        if (boostBtnRef.current) {
          boostBtnRef.current.disabled = data.boostCharges <= 0 || data.isAirborne;
          boostBtnRef.current.classList.toggle('active', data.isBoosting);
        }

        if (knobRef.current) {
          const pct = 50 + data.steerValue * 44;
          knobRef.current.style.left = `${pct}%`;
        }

        if (statusRef.current) {
          if (data.hardLanding) {
            statusRef.current.textContent = 'HARD LANDING // SPEED LOSS';
            statusRef.current.classList.add('visible');
          } else if (data.isBoosting) {
            statusRef.current.textContent = 'HYPER BOOST ACTIVE!';
            statusRef.current.classList.add('visible');
          } else if (data.isTackling) {
            statusRef.current.textContent = 'TACKLE ACTIVE // IMPACT GUARD';
            statusRef.current.classList.add('visible');
          } else if (data.isAirborne) {
            statusRef.current.textContent = 'AIRBORNE // PITCH LEVEL TO LAND SMOOTHLY';
            statusRef.current.classList.add('visible');
          } else {
            statusRef.current.classList.remove('visible');
          }
        }
      },
    });

    return () => {
      hud.registerHandle(null);
    };
  }, [hud]);

  return (
    <div ref={rootRef} className="race-hud" style={{ display: 'none' }}>
      <div className="hud-top">
        <div className="hud-box">
          <div className="hud-label">SPEED</div>
          <div id="hud-speed" className="hud-value speed">
            <span ref={speedNumRef}>0</span> <span style={{ fontSize: 12 }}>km/h</span>
          </div>
        </div>
        <div className="hud-box">
          <div className="hud-label">RANK</div>
          <div id="hud-rank" ref={rankRef} className="hud-value">
            1 / 40
          </div>
        </div>
        <div className="hud-box">
          <div className="hud-label">LAP</div>
          <div id="hud-lap" ref={lapRef} className="hud-value">
            1 / 3
          </div>
        </div>
        <div className="hud-box">
          <div className="hud-label">BOOST (LAP)</div>
          <div id="hud-boost-pips" ref={boostPipsRef} className="boost-pips">
            ⚡ ⚡ ⚡
          </div>
        </div>
        <div className="hud-actions">
          <button
            id="hud-cam"
            ref={camBtnRef}
            className="retro-btn small"
            type="button"
            tabIndex={-1}
            onMouseDown={preventFocus}
            onClick={(e) => {
              e.currentTarget.blur();
              hud.cycleCamera();
            }}
          >
            CAM: STD
          </button>
          <button
            id="hud-mute"
            ref={muteBtnRef}
            className="retro-btn small"
            type="button"
            tabIndex={-1}
            onMouseDown={preventFocus}
            onClick={(e) => {
              e.currentTarget.blur();
              hud.toggleMute();
            }}
          >
            SFX: ON
          </button>
          <button
            id="hud-quit"
            className="retro-btn small"
            type="button"
            tabIndex={-1}
            onMouseDown={preventFocus}
            onClick={(e) => {
              e.currentTarget.blur();
              hud.quitRace();
            }}
          >
            EXIT
          </button>
        </div>
      </div>

      <div id="hud-status" ref={statusRef} className="hud-status-pill">
        AIRBORNE
      </div>
      <div id="hud-banner" ref={bannerRef} className="hud-banner" />

      <div className="progress-bar-wrap">
        <div id="hud-progress" ref={progressFillRef} className="progress-bar-fill" />
      </div>

      <div className="touch-pad-wrap">
        <div className="touch-controls-row">
          <div id="analog-pad" ref={analogPadRef} className="analog-pad">
            <div id="zone-left" ref={leftZoneRef} className="tackle-zone">
              ≪
            </div>
            <div className="analog-center-line" />
            <div id="analog-knob" ref={knobRef} className="analog-knob" />
            <div id="zone-right" ref={rightZoneRef} className="tackle-zone right">
              ≫
            </div>
          </div>
          <button
            id="hud-boost-btn"
            ref={boostBtnRef}
            className="touch-boost-btn"
            type="button"
            tabIndex={-1}
            onMouseDown={preventFocus}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.blur();
              hud.triggerBoost();
            }}
          >
            BOOST
            <br />
            <span style={{ fontSize: 10 }}>[SPACE]</span>
          </button>
        </div>
        <div className="touch-pad-hint">
          DRAG: STEER / AIR PITCH &nbsp;|&nbsp; FLICK L/R: TACKLE &nbsp;|&nbsp; SPACE: BOOST
          &nbsp;|&nbsp; C: CAM
        </div>
      </div>
    </div>
  );
}
