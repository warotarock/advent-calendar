import { GameUiActions } from '../../game/GameUiBridge';

interface TitleScreenProps {
  customCount: number;
  muted: boolean;
  actions: GameUiActions;
}

export function TitleScreen({ customCount, muted, actions }: TitleScreenProps) {
  return (
    <div className="screen-overlay title-screen-overlay">
      <div className="retro-panel title-screen-panel">
        <div className="retro-title">HYPER FLOAT GP</div>
        <div className="retro-subtitle">
          RETRO-SF ANTI-GRAVITY RACING // 6 COURSES &amp; 64³ VOXEL
        </div>
        <div className="confirm-box" style={{ textAlign: 'center', marginBottom: 18 }}>
          上空の立体レーンを時速 1000〜1500 km/h で駆け抜ける
          <br />
          30〜50台同時参戦のフロートマシンレース
        </div>
        <div className="btn-row">
          <button
            id="btn-start"
            className="retro-btn primary"
            type="button"
            onClick={() => {
              actions.unlockSound();
              actions.playUiConfirm();
              actions.transitionTo('MACHINE_SELECT');
            }}
          >
            PRESS START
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
            CUSTOM GARAGE ({customCount})
          </button>
          <button
            id="btn-mute"
            className="retro-btn small"
            type="button"
            onClick={() => {
              actions.unlockSound();
              actions.toggleMute();
            }}
          >
            SOUND: {muted ? 'OFF' : 'ON'}
          </button>
        </div>
      </div>
    </div>
  );
}
