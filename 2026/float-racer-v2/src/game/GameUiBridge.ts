import { GameStateSnapshot } from './GameState';
import { GameScreen } from './types';
import { CustomMachineRecord, CustomModelDB } from '../storage/CustomModelDB';
import { SerializedVoxelModel, ThrusterConfig } from '../voxel/types';

export type CameraViewMode = 'NORMAL' | 'HIGH' | 'LOW';

export interface RaceHudUpdate {
  speedKmh: number;
  rank: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  progressRatio: number;
  steerValue: number;
  isAirborne: boolean;
  isTackling: boolean;
  isBoosting: boolean;
  hardLanding: boolean;
  boostCharges: number;
  maxBoostCharges: number;
  bannerText: string;
  muted: boolean;
  cameraMode: CameraViewMode;
}

export interface RaceHudHandle {
  setVisible: (visible: boolean) => void;
  update: (data: RaceHudUpdate) => void;
  flashTackleZone: (dir: -1 | 1) => void;
  getAnalogPadElement: () => HTMLElement | null;
}

export type StartupPhase =
  | 'LOADING'
  | 'AUDIO_PROMPT'
  | 'MODAL_CLOSING'
  | 'TITLE_INTRO_ANIM'
  | 'TITLE_READY';

export interface StartupState {
  loadRatio: number;
  loadStatus: string;
  loadComplete: boolean;
}

export interface RaceLoadProgress {
  visible: boolean;
  loaded: number;
  total: number;
}

export interface GameUiSnapshot {
  gameState: Readonly<GameStateSnapshot>;
  customRecords: CustomMachineRecord[];
  raceLoad: Readonly<RaceLoadProgress>;
  startup: Readonly<StartupState>;
}

export interface GameUiActions {
  transitionTo: (screen: GameScreen) => void;
  setSelectedMachine: (machineId: string) => void;
  setSelectedCourse: (courseId: string) => void;
  setRacerCount: (count: number) => void;
  toggleMute: () => void;
  unlockSound: () => void;
  playUiClick: () => void;
  playUiConfirm: () => void;
}

export interface StudioBridge {
  db: CustomModelDB;
  previewModel: (model: SerializedVoxelModel | null, selectedThrusterIdx: number) => void;
  updateThrusters: (thrusters: ThrusterConfig[], selectedThrusterIdx: number) => void;
  pickSurfacePoint: (clientX: number, clientY: number) => { x: number; y: number; z: number } | null;
  orbitDrag: (dx: number, dy: number) => void;
  orbitZoom: (deltaY: number) => void;
  toggleAutoRotate: (enabled: boolean) => void;
  notifyRecordsChanged: (records: CustomMachineRecord[]) => void;
  selectForRace: (machineId: string) => void;
  back: () => void;
}

export interface RaceHudBridge {
  registerHandle: (handle: RaceHudHandle | null) => void;
  quitRace: () => void;
  toggleMute: () => void;
  triggerBoost: () => void;
  cycleCamera: () => void;
}

export interface StartupBridge {
  uiRoot: HTMLElement;
  curtainMount: HTMLElement;
  onPhaseChange: (phase: StartupPhase) => void;
  onAudioChoice: (bgmEnabled: boolean) => void;
  onModalClosed: (bgmEnabled: boolean) => void;
  onIntroComplete: () => void;
}

export interface GameUiBridge {
  getSnapshot: () => GameUiSnapshot;
  subscribe: (listener: () => void) => () => void;
  actions: GameUiActions;
  studio: StudioBridge;
  hud: RaceHudBridge;
  startup: StartupBridge;
}
