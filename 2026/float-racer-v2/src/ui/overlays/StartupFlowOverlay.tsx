import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TITLE_SONG } from '../../audio/songs/title';
import { StartupBridge, StartupPhase, StartupState } from '../../game/GameUiBridge';

const MODAL_CLOSE_MS = 280;
const READY_FLASH_MS = 240;
const LOADER_SEGMENTS = 20;

const SEC_PER_BEAT = 60 / TITLE_SONG.bpm;
const SEC_PER_BAR = SEC_PER_BEAT * 4;
const TITLE_FADE_START_SEC = SEC_PER_BAR * 3;
const TITLE_FADE_END_SEC = SEC_PER_BAR * 5;
const BG_FADE_START_SEC = SEC_PER_BAR * 4;
const BG_FADE_END_SEC = SEC_PER_BAR * 5;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeInQuad(t: number): number {
  const x = clamp01(t);
  return x * x;
}

function singlePulseOpacity(
  pos: number,
  peakBeat: number,
  endBeat: number,
  peakOpacity = 0.9
): number {
  if (pos <= 0 || pos >= endBeat) return 0;
  if (pos < peakBeat) {
    const t = pos / peakBeat;
    return peakOpacity * (1 - (1 - t) * (1 - t));
  }
  const t = (pos - peakBeat) / Math.max(0.01, endBeat - peakBeat);
  return peakOpacity * Math.pow(1 - clamp01(t), 2.0);
}

interface StartupFlowOverlayProps {
  startupState: Readonly<StartupState>;
  startup: StartupBridge;
}

/**
 * Manages the startup black screen, BGM ON/OFF modal, and the title reveal animation
 * synced to TITLE_SONG's `sec_intro`.
 */
export function StartupFlowOverlay({ startupState, startup }: StartupFlowOverlayProps) {
  const [phase, setPhase] = useState<StartupPhase>('LOADING');
  const [isReadyFlash, setIsReadyFlash] = useState(false);

  const curtainRef = useRef<HTMLDivElement | null>(null);
  const introWordRef = useRef<HTMLDivElement | null>(null);
  const bgmOnBtnRef = useRef<HTMLButtonElement | null>(null);
  const chosenBgmRef = useRef(true);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  // Sync phase to GameApp and manage #ui-root classes
  useEffect(() => {
    startup.onPhaseChange(phase);
    const { uiRoot } = startup;
    if (phase === 'LOADING' || phase === 'AUDIO_PROMPT' || phase === 'MODAL_CLOSING') {
      uiRoot.classList.add('startup-title-hidden');
      uiRoot.classList.remove('startup-title-animating');
    } else if (phase === 'TITLE_INTRO_ANIM') {
      uiRoot.classList.remove('startup-title-hidden');
      uiRoot.classList.add('startup-title-animating');
    } else {
      uiRoot.classList.remove('startup-title-hidden', 'startup-title-animating');
    }
  }, [phase, startup]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Flash 100% SYSTEM READY briefly once initial loading finishes, then show BGM prompt
  useEffect(() => {
    if (phase !== 'LOADING' || !startupState.loadComplete || isReadyFlash) return;
    setIsReadyFlash(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setPhase('AUDIO_PROMPT');
    }, READY_FLASH_MS);
  }, [phase, startupState.loadComplete, isReadyFlash]);

  // Auto-focus BGM ON button when modal appears
  useEffect(() => {
    if (phase === 'AUDIO_PROMPT') {
      bgmOnBtnRef.current?.focus();
    }
  }, [phase]);

  const finishTitleReveal = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const { uiRoot } = startup;
    const titleOverlay = uiRoot.querySelector<HTMLElement>('.title-screen-overlay');
    if (titleOverlay) titleOverlay.style.background = '';
    const titlePanel = uiRoot.querySelector<HTMLElement>('.title-screen-panel');
    if (titlePanel) {
      titlePanel.style.opacity = '';
      titlePanel.style.transform = '';
    }
    if (curtainRef.current) {
      curtainRef.current.style.opacity = '0';
      curtainRef.current.style.display = 'none';
    }

    uiRoot.classList.remove('startup-title-hidden', 'startup-title-animating');
    setPhase('TITLE_READY');
    startup.onIntroComplete();
  }, [startup]);

  const handleAudioChoice = useCallback(
    (bgmEnabled: boolean) => {
      if (phase !== 'AUDIO_PROMPT') return;
      chosenBgmRef.current = bgmEnabled;
      setPhase('MODAL_CLOSING');

      // Immediately unlock AudioContext / apply mute state inside the user click gesture
      startup.onAudioChoice(bgmEnabled);

      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        startup.onModalClosed(chosenBgmRef.current);
        setPhase('TITLE_INTRO_ANIM');
      }, MODAL_CLOSE_MS);
    },
    [phase, startup]
  );

  // Run rAF title reveal animation during TITLE_INTRO_ANIM
  useEffect(() => {
    if (phase !== 'TITLE_INTRO_ANIM') return;

    const applyAnimationProgress = (elapsedSec: number): void => {
      let wordText = '';
      let wordOpacity = 0;
      let wordScale = 1;
      let titleOpacity = 0;
      let liftPx = 0;

      if (elapsedSec < SEC_PER_BAR) {
        const beatInBar = elapsedSec / SEC_PER_BEAT;
        wordText = 'HYPER';
        wordOpacity = singlePulseOpacity(beatInBar, 1.0, 3.2, 0.92);
        wordScale = 0.94 + 0.08 * clamp01(beatInBar / 3.2);
      } else if (elapsedSec < SEC_PER_BAR * 2) {
        const beatInBar = (elapsedSec - SEC_PER_BAR) / SEC_PER_BEAT;
        wordText = 'FLOAT';
        wordOpacity = singlePulseOpacity(beatInBar, 1.0, 3.2, 0.92);
        wordScale = 0.94 + 0.08 * clamp01(beatInBar / 3.2);
      } else if (elapsedSec < TITLE_FADE_START_SEC) {
        const beatInBar = (elapsedSec - SEC_PER_BAR * 2) / SEC_PER_BEAT;
        const isSecondHalf = beatInBar >= 2.0;
        const beatInHalf = isSecondHalf ? beatInBar - 2.0 : beatInBar;
        wordText = isSecondHalf ? 'P' : 'G';
        wordOpacity = singlePulseOpacity(beatInHalf, 0.8, 1.9, 0.95);
        wordScale = 0.96 + 0.1 * clamp01(beatInHalf / 1.9);
      } else {
        const titleSpan = Math.max(0.01, TITLE_FADE_END_SEC - TITLE_FADE_START_SEC);
        const titleRaw = (elapsedSec - TITLE_FADE_START_SEC) / titleSpan;
        titleOpacity = easeInQuad(titleRaw);
        liftPx = (1 - titleOpacity) * 8;
      }

      const introWord = introWordRef.current;
      if (introWord) {
        if (introWord.textContent !== wordText) {
          introWord.textContent = wordText;
        }
        introWord.style.opacity = wordOpacity.toFixed(3);
        introWord.style.transform = `scale(${wordScale.toFixed(3)})`;
      }

      const bgSpan = Math.max(0.01, BG_FADE_END_SEC - BG_FADE_START_SEC);
      const bgRaw = (elapsedSec - BG_FADE_START_SEC) / bgSpan;
      const bgReveal = easeInQuad(bgRaw);

      if (curtainRef.current) {
        curtainRef.current.style.opacity = String(clamp01(1 - bgReveal));
      }

      const titlePanel = startup.uiRoot.querySelector<HTMLElement>('.title-screen-panel');
      if (titlePanel) {
        titlePanel.style.opacity = titleOpacity.toFixed(3);
        titlePanel.style.transform = liftPx > 0.01 ? `translateY(${liftPx.toFixed(2)}px)` : '';
      }
    };

    applyAnimationProgress(0);
    const startMs = performance.now();

    const tick = (nowMs: number): void => {
      const elapsedSec = (nowMs - startMs) / 1000;
      applyAnimationProgress(elapsedSec);
      if (elapsedSec >= BG_FADE_END_SEC) {
        finishTitleReveal();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    const handleSkipKeydown = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();
      finishTitleReveal();
    };

    window.addEventListener('keydown', handleSkipKeydown);
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('keydown', handleSkipKeydown);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [phase, startup, finishTitleReveal]);

  const effectiveRatio = isReadyFlash ? 1 : clamp01(startupState.loadRatio);
  const pct = Math.round(effectiveRatio * 100);
  const activeCount = Math.round(effectiveRatio * LOADER_SEGMENTS);
  const statusLabel = isReadyFlash ? 'SYSTEM READY' : startupState.loadStatus;

  const rootClass =
    phase === 'LOADING'
      ? 'startup-overlay-root is-loading'
      : phase === 'AUDIO_PROMPT' || phase === 'MODAL_CLOSING'
        ? 'startup-overlay-root is-prompt'
        : phase === 'TITLE_INTRO_ANIM'
          ? 'startup-overlay-root is-skip-capture'
          : 'startup-overlay-root is-done';

  const curtain = createPortal(
    <div
      ref={curtainRef}
      className="startup-bg-curtain"
      style={phase === 'TITLE_READY' ? { opacity: 0, display: 'none' } : undefined}
    />,
    startup.curtainMount
  );

  return (
    <>
      {curtain}
      <div className={rootClass}>
        {phase === 'LOADING' && (
          <div
            className={`startup-loader ${isReadyFlash ? 'is-ready' : ''}`}
            role="status"
            aria-live="polite"
          >
            <div className="startup-loader-head">
              <span className="startup-loader-kicker">
                {isReadyFlash ? 'SYSTEM READY' : 'INITIALIZING FLOAT SYSTEM...'}
              </span>
              <span className="startup-loader-pct">{String(pct).padStart(2, '0')}%</span>
            </div>
            <div className="startup-loader-track">
              {Array.from({ length: LOADER_SEGMENTS }, (_, idx) => {
                const isActive = idx < activeCount;
                const isHead = idx === activeCount - 1 && activeCount < LOADER_SEGMENTS;
                return (
                  <span
                    key={idx}
                    className={`startup-seg ${isActive ? 'is-active' : ''} ${isHead ? 'is-head' : ''}`}
                  />
                );
              })}
            </div>
            <div className="startup-loader-foot">
              <span className="startup-loader-status">{statusLabel}</span>
              <span className="startup-loader-tag">64³ VOXEL // WEB AUDIO</span>
            </div>
          </div>
        )}

        {(phase === 'AUDIO_PROMPT' || phase === 'MODAL_CLOSING') && (
          <div
            className={`startup-modal retro-panel ${phase === 'MODAL_CLOSING' ? 'is-closing' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label="BGM Setting"
          >
            <div className="startup-modal-kicker">SYSTEM INITIALIZED</div>
            <div className="startup-modal-title">SOUND / BGM SETTING</div>
            <div className="startup-modal-desc">
              ゲーム開始時の BGM・効果音再生を選択してください。
              <br />
              タイトル画面の SOUND ボタンからいつでも切り替えできます。
            </div>
            <div className="btn-row startup-modal-btns">
              <button
                id="btn-startup-bgm-on"
                ref={bgmOnBtnRef}
                type="button"
                className="retro-btn primary"
                disabled={phase === 'MODAL_CLOSING'}
                onClick={() => handleAudioChoice(true)}
              >
                BGM ON
              </button>
              <button
                id="btn-startup-bgm-off"
                type="button"
                className="retro-btn"
                disabled={phase === 'MODAL_CLOSING'}
                onClick={() => handleAudioChoice(false)}
              >
                BGM OFF
              </button>
            </div>
          </div>
        )}

        {phase === 'TITLE_INTRO_ANIM' && (
          <>
            <div
              className="startup-skip-layer"
              aria-label="Skip intro animation"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                finishTitleReveal();
              }}
            />
            <div ref={introWordRef} className="startup-intro-word" aria-hidden="true" />
          </>
        )}
      </div>
    </>
  );
}
