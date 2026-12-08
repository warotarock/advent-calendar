import * as THREE from 'three';
import { GameStateManager, GameStateSnapshot } from './GameState';
import { GameScreen, RaceResultSummary, RacerResultEntry } from './types';
import { PixelTextureGenerator } from '../assets/PixelTextureGenerator';
import { EnvironmentBuilder } from '../world/EnvironmentBuilder';
import { TrackFrame, TrackSpline } from '../track/TrackSpline';
import { TrackBuilder } from '../track/TrackBuilder';
import { COURSES, getCourseById } from '../track/courses';
import {
  MACHINES,
  CPU_COLOR_PALETTE,
  customRecordToMachineSpec,
  getMachineById,
  computeCpuSkill,
} from '../entities/machines';
import { MachineModel } from '../entities/MachineModel';
import { MachineEntity } from '../entities/MachineEntity';
import { CpuController } from '../entities/CpuController';
import { MachinePhysics } from '../physics/MachinePhysics';
import { CollisionSystem } from '../physics/CollisionSystem';
import { InputManager } from '../input/InputManager';
import { SoundManager } from '../audio/SoundManager';
import {
  CameraViewMode,
  GameUiBridge,
  GameUiSnapshot,
  RaceHudHandle,
  RaceLoadProgress,
  StartupPhase,
  StartupState,
} from './GameUiBridge';
import { CustomMachineRecord, CustomModelDB } from '../storage/CustomModelDB';
import { SerializedVoxelModel, getDefaultThrustersForBounds } from '../voxel/types';
import { fetchPrebuiltVoxelModel } from '../voxel/VoxelMeshLoader';

const FIXED_DT = 1 / 60;

/**
 * Top-level game coordinator integrating Three.js rendering, fixed-timestep simulation,
 * 64x64x64 voxel machine models (built-in & IndexedDB custom), Model Studio, audio, input, and HUD.
 */
export class GameApp {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly texGen = new PixelTextureGenerator();
  private readonly stateManager: GameStateManager;
  private readonly sound = new SoundManager();
  private readonly input = new InputManager();
  private readonly customDB = new CustomModelDB();
  private readonly physics = new MachinePhysics();
  private readonly collisions = new CollisionSystem();
  private readonly cpu = new CpuController();

  // Loaded 64x64x64 voxel models (built-in prebuilt + IndexedDB custom)
  private readonly prebuiltModels = new Map<string, SerializedVoxelModel>();
  private readonly prebuiltModelPromises = new Map<string, Promise<SerializedVoxelModel | null>>();
  private customRecords: CustomMachineRecord[] = [];
  private studioReturnScreen: GameScreen = 'TITLE';
  private turntableLoadToken = 0;
  private raceStartToken = 0;
  private raceLoading = false;
  private raceLoad: RaceLoadProgress = { visible: false, loaded: 0, total: 0 };
  private startupState: StartupState = {
    loadRatio: 0,
    loadStatus: 'BOOTING ANTI-GRAV CORE...',
    loadComplete: false,
  };
  private startupPhase: StartupPhase = 'LOADING';
  private raceHudHandle: RaceHudHandle | null = null;
  private uiSnapshot: GameUiSnapshot;
  private readonly uiListeners = new Set<() => void>();
  public readonly uiBridge: GameUiBridge;

  // Active world / race / turntable state
  private worldGroup = new THREE.Group();
  private turntableMachine: MachineModel | null = null;
  private turntableYaw = 0.6;
  private turntablePitch = 0.28;
  private turntableDist = 9.2;
  private turntableAutoRotate = true;
  private readonly raycaster = new THREE.Raycaster();
  private readonly rayNdc = new THREE.Vector2();
  private currentSpline: TrackSpline | null = null;
  private machines: MachineEntity[] = [];
  private playerMachine: MachineEntity | null = null;

  private raceCountdownSec = 0;
  private lastCountdownInt = 4;
  private raceActive = false;
  private raceElapsedSec = 0;
  private finishDelaySec = 0;
  private raceFinishedTriggered = false;
  private lastPlayerLap = 1;
  private finishFanfarePlayed = false;

  // Main loop state
  private rafId = 0;
  private lastFrameMs = 0;
  private accumulator = 0;
  private totalTimeSec = 0;
  private showcaseAngle = 0;

  // Camera smoothing state (anchored to player's interpolated render position; only orientation & offset smooth)
  private readonly camPos = new THREE.Vector3(0, 12, 24);
  private readonly camBack = new THREE.Vector3(0, 0, 1);
  private readonly camLookDir = new THREE.Vector3(0, 0, -1);
  private readonly camUp = new THREE.Vector3(0, 1, 0);
  private readonly camLookAt = new THREE.Vector3();
  private camFollowDist = 7.65;
  private camFollowHeight = 3.1;
  private camLookAhead = 18;
  private camLookUp = 1.35;
  private camLookAheadBlend = 1.0;
  private readonly tmpBack = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpAheadPos = new THREE.Vector3();
  private readonly tmpAheadDir = new THREE.Vector3();
  private readonly tmpTargetBack = new THREE.Vector3();
  private readonly tmpTargetLookDir = new THREE.Vector3();
  private readonly tmpAheadFrame: TrackFrame = {
    distance: 0,
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    right: new THREE.Vector3(),
    crestCurvature: 0,
    lateralCurvature: 0,
    totalCurvature: 0,
    rollRate: 0,
    halfWidth: 20,
    walls: { left: 'low', right: 'low' },
  };
  private readonly tmpTargetPos = new THREE.Vector3();
  private readonly tmpLookTarget = new THREE.Vector3();
  private readonly tmpShadowPos = new THREE.Vector3();
  private readonly tmpShadowNegFwd = new THREE.Vector3();
  private readonly tmpShadowMat = new THREE.Matrix4();
  private readonly tmpShadowFrame: TrackFrame = {
    distance: 0,
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    right: new THREE.Vector3(),
    crestCurvature: 0,
    lateralCurvature: 0,
    totalCurvature: 0,
    rollRate: 0,
    halfWidth: 20,
    walls: { left: 'low', right: 'low' },
  };
  private cameraViewMode: CameraViewMode = 'NORMAL';
  private playerModelHeight = 1.6;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, curtainMount: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false, // Crisp retro pixel look
      powerPreference: 'high-performance',
    });
    const maxDpr = window.innerWidth <= 860 ? 1.0 : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      66,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.5,
      4200
    );

    const hemi = new THREE.HemisphereLight(0xcceeff, 0x1b2240, 1.25);
    const dir = new THREE.DirectionalLight(0xffffff, 1.15);
    dir.position.set(180, 320, 140);
    const rim = new THREE.DirectionalLight(0x44ccff, 0.45);
    rim.position.set(-140, 90, -160);
    this.scene.add(hemi, dir, rim, this.worldGroup);

    this.stateManager = new GameStateManager(MACHINES[0].id, COURSES[0].id, 40);
    this.uiSnapshot = {
      gameState: this.stateManager.getState(),
      customRecords: this.customRecords,
      raceLoad: this.raceLoad,
      startup: this.startupState,
    };
    this.uiBridge = {
      getSnapshot: () => this.uiSnapshot,
      subscribe: (listener: () => void) => {
        this.uiListeners.add(listener);
        return () => {
          this.uiListeners.delete(listener);
        };
      },
      actions: {
        transitionTo: (screen) => this.stateManager.transitionTo(screen),
        setSelectedMachine: (machineId) => this.stateManager.setSelectedMachine(machineId),
        setSelectedCourse: (courseId) => this.stateManager.setSelectedCourse(courseId),
        setRacerCount: (count) => this.stateManager.setRacerCount(count),
        toggleMute: () => {
          const next = this.stateManager.toggleMute();
          this.sound.setMuted(next);
        },
        unlockSound: () => this.sound.unlock(),
        playUiClick: () => this.sound.playUiClick(),
        playUiConfirm: () => this.sound.playUiConfirm(),
      },
      studio: {
        db: this.customDB,
        previewModel: (model, selectedThrusterIdx) => {
          this.buildTurntableScene(model, '#29e3ff', '#ffe44d', selectedThrusterIdx);
        },
        updateThrusters: (thrusters, selectedThrusterIdx) => {
          if (this.turntableMachine) {
            this.turntableMachine.setThrusters(thrusters, selectedThrusterIdx);
          }
        },
        pickSurfacePoint: (clientX, clientY) => this.pickTurntableSurfacePoint(clientX, clientY),
        orbitDrag: (dx, dy) => {
          this.turntableYaw -= dx * 0.012;
          this.turntablePitch = THREE.MathUtils.clamp(
            this.turntablePitch + dy * 0.01,
            -0.35,
            1.15
          );
        },
        orbitZoom: (deltaY) => {
          this.turntableDist = THREE.MathUtils.clamp(
            this.turntableDist + deltaY * 0.008,
            5.2,
            16.0
          );
        },
        toggleAutoRotate: (enabled) => {
          this.turntableAutoRotate = enabled;
        },
        notifyRecordsChanged: (records) => {
          this.customRecords = records;
          // If currently selected machine was deleted, fall back to default built-in
          const curr = this.stateManager.getState().selectedMachineId;
          const stillExists =
            MACHINES.some((m) => m.id === curr) || records.some((r) => r.id === curr);
          if (!stillExists) {
            this.stateManager.setSelectedMachine(MACHINES[0].id);
          }
          this.emitUiSnapshot();
        },
        selectForRace: (machineId) => {
          this.stateManager.setSelectedMachine(machineId);
          this.stateManager.transitionTo('COURSE_SELECT');
        },
        back: () => {
          this.stateManager.transitionTo(this.studioReturnScreen);
        },
      },
      hud: {
        registerHandle: (handle) => {
          this.raceHudHandle = handle;
        },
        quitRace: () => {
          this.sound.playUiClick();
          this.endRaceAndReturnToCourseSelect();
        },
        toggleMute: () => {
          this.sound.unlock();
          const muted = this.stateManager.toggleMute();
          this.sound.setMuted(muted);
        },
        triggerBoost: () => {
          this.sound.unlock();
          this.input.triggerBoost();
        },
        cycleCamera: () => {
          this.cycleCameraViewMode();
        },
      },
      startup: {
        uiRoot,
        curtainMount,
        onPhaseChange: (phase) => {
          this.startupPhase = phase;
        },
        onAudioChoice: (bgmEnabled) => {
          if (bgmEnabled) {
            this.sound.unlock();
            this.sound.setMuted(false);
            this.stateManager.setMuted(false);
          } else {
            this.sound.setMuted(true);
            this.stateManager.setMuted(true);
          }
        },
        onModalClosed: () => {
          this.sound.playBgm('title');
        },
        onIntroComplete: () => {
          this.emitUiSnapshot();
        },
      },
    };

    this.stateManager.subscribe((state, prevScreen) => {
      this.onStateChange(state, prevScreen);
    });

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleGlobalKeyDown);

    // Prepare background course preview behind the startup black screen
    const initState = this.stateManager.getState();
    this.buildPreviewScene(initState.selectedCourseId);

    // Run initial asset/audio loading behind the black screen, then show BGM ON/OFF modal
    void this.runStartupSequence();

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private async runStartupSequence(): Promise<void> {
    const initialMachineId = this.stateManager.getState().selectedMachineId;
    const totalSteps = 3; // initial prebuilt model + custom DB + audio baking
    let completed = 0;

    const advance = (statusText: string): void => {
      completed += 1;
      this.setStartupLoadProgress(completed / totalSteps, statusText);
    };

    this.setStartupLoadProgress(0, 'LOADING INITIAL VOXEL CHASSIS...');

    const modelsTask = this.loadInitialMachineAssets(
      initialMachineId,
      () => {
        advance('INITIAL VOXEL CHASSIS READY');
      },
      () => {
        advance('CUSTOM GARAGE MOUNTED');
      }
    );

    const audioTask = this.sound.whenReady().then(() => {
      advance('AUDIO SYNTH CORE READY');
    });

    await Promise.all([modelsTask, audioTask]);
    this.startupState = {
      loadRatio: 1,
      loadStatus: 'SYSTEM READY',
      loadComplete: true,
    };
    this.emitUiSnapshot();
  }

  private async loadInitialMachineAssets(
    initialMachineId: string,
    onInitialModelDone?: () => void,
    onCustomDone?: () => void
  ): Promise<void> {
    await this.ensurePrebuiltModelLoaded(initialMachineId);
    onInitialModelDone?.();

    try {
      this.customRecords = await this.customDB.listCustomModels();
    } catch {
      this.customRecords = [];
    }
    onCustomDone?.();

    // Refresh current UI / turntable now that models are loaded
    const st = this.stateManager.getState();
    this.emitUiSnapshot();
    if (st.screen === 'MACHINE_SELECT') {
      this.showMachineSelectTurntable(st.selectedMachineId);
    }
  }

  private async ensurePrebuiltModelLoaded(
    machineId: string
  ): Promise<SerializedVoxelModel | null> {
    const cached = this.prebuiltModels.get(machineId);
    if (cached) return cached;

    const spec = MACHINES.find((m) => m.id === machineId);
    if (!spec?.modelUrl) return null;

    const inFlight = this.prebuiltModelPromises.get(machineId);
    if (inFlight) return inFlight;

    const promise = fetchPrebuiltVoxelModel(spec.modelUrl)
      .then((data) => {
        if (data) {
          this.prebuiltModels.set(machineId, data);
        }
        return data;
      })
      .finally(() => {
        this.prebuiltModelPromises.delete(machineId);
      });

    this.prebuiltModelPromises.set(machineId, promise);
    return promise;
  }

  private async loadPrebuiltModelsBatch(
    machineIds: string[],
    onProgress?: (loaded: number, total: number) => void,
    concurrency = 6
  ): Promise<void> {
    const uniqueMissing = Array.from(new Set(machineIds)).filter((id) => {
      if (this.prebuiltModels.has(id)) return false;
      const spec = MACHINES.find((m) => m.id === id);
      return Boolean(spec?.modelUrl);
    });

    const total = uniqueMissing.length;
    if (total === 0) return;

    let completed = 0;
    let cursor = 0;
    onProgress?.(0, total);

    const worker = async (): Promise<void> => {
      while (cursor < total) {
        const idx = cursor++;
        const id = uniqueMissing[idx];
        await this.ensurePrebuiltModelLoaded(id);
        completed += 1;
        onProgress?.(completed, total);
      }
    };

    const workerCount = Math.min(concurrency, total);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  }

  private emitUiSnapshot(): void {
    this.uiSnapshot = {
      gameState: this.stateManager.getState(),
      customRecords: this.customRecords,
      raceLoad: this.raceLoad,
      startup: this.startupState,
    };
    for (const listener of this.uiListeners) {
      listener();
    }
  }

  private setStartupLoadProgress(ratio: number, statusText: string): void {
    this.startupState = {
      ...this.startupState,
      loadRatio: ratio,
      loadStatus: statusText,
    };
    this.emitUiSnapshot();
  }

  private setRaceLoadOverlayVisible(visible: boolean, loaded = 0, total = 0): void {
    this.raceLoad = { visible, loaded, total };
    this.emitUiSnapshot();
  }

  private getVoxelModelForMachine(machineId: string): SerializedVoxelModel | null {
    const prebuilt = this.prebuiltModels.get(machineId);
    if (prebuilt) return prebuilt;
    const custom = this.customRecords.find((r) => r.id === machineId);
    if (custom) return custom.modelData;
    return null;
  }

  private readonly handleGlobalKeyDown = (e: KeyboardEvent): void => {
    const isRace = this.stateManager.getState().screen === 'RACE';
    if (isRace && e.code === 'Space') {
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    if (e.code === 'KeyC' && isRace && !this.raceLoading) {
      this.cycleCameraViewMode();
    }
  };

  private cycleCameraViewMode(): void {
    this.cameraViewMode =
      this.cameraViewMode === 'NORMAL'
        ? 'HIGH'
        : this.cameraViewMode === 'HIGH'
          ? 'LOW'
          : 'NORMAL';
    this.sound.playUiClick();
  }

  private getPlayerCameraRig(): {
    baseFollowDist: number;
    baseFollowHeight: number;
    lookAheadDist: number;
    lookUpOffset: number;
  } {
    const portraitScale = this.getPortraitCameraScale();
    const extraHeight = Math.max(0, this.playerModelHeight - 1.6);

    // Auto-lift and gently pull back for tall machines (e.g. Golden Haniwa 3.7m, Gyro Halo 4.4m)
    let dist = (7.65 + extraHeight * 0.55) * portraitScale;
    let height = (3.1 + extraHeight * 0.95) * (1 + (portraitScale - 1) * 0.65);
    let lookUp = 1.35 + extraHeight * 0.45;
    const lookAhead = 18 + extraHeight * 2.5;

    if (this.cameraViewMode === 'HIGH') {
      dist *= 1.18;
      height += 1.85;
      lookUp += 0.25;
    } else if (this.cameraViewMode === 'LOW') {
      dist *= 0.88;
      height = Math.max(Math.max(2.35, this.playerModelHeight + 0.55), height - 0.55);
      lookUp = Math.max(0.95, lookUp - 0.15);
    }

    return {
      baseFollowDist: dist,
      baseFollowHeight: height,
      lookAheadDist: lookAhead,
      lookUpOffset: lookUp,
    };
  }

  private readonly handleResize = (): void => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const maxDpr = w <= 860 ? 1.0 : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onStateChange(state: GameStateSnapshot, prevScreen: GameScreen): void {
    this.emitUiSnapshot();

    if (
      (state.screen === 'TITLE' ||
        state.screen === 'MACHINE_SELECT' ||
        state.screen === 'COURSE_SELECT' ||
        state.screen === 'RACE_CONFIRM' ||
        state.screen === 'MODEL_STUDIO') &&
      (this.startupPhase === 'TITLE_INTRO_ANIM' || this.startupPhase === 'TITLE_READY')
    ) {
      this.sound.playBgm('title');
    }

    if (state.screen === 'MODEL_STUDIO') {
      if (prevScreen !== 'MODEL_STUDIO') {
        this.studioReturnScreen = prevScreen === 'MACHINE_SELECT' ? 'MACHINE_SELECT' : 'TITLE';
        this.turntableYaw = 0.65;
        this.turntablePitch = 0.3;
        this.turntableDist = 8.8;
      }
      return;
    }

    if (state.screen === 'MACHINE_SELECT') {
      if (prevScreen === 'RACE') {
        this.teardownRace();
      }
      this.turntablePitch = 0.28;
      this.turntableDist = 9.4;
      this.showMachineSelectTurntable(state.selectedMachineId);
      return;
    }

    if (state.screen === 'RACE' && prevScreen !== 'RACE') {
      void this.startRace(state);
    } else if (state.screen !== 'RACE' && prevScreen === 'RACE') {
      this.teardownRace();
      this.buildPreviewScene(state.selectedCourseId);
    } else if (
      state.screen === 'TITLE' ||
      state.screen === 'COURSE_SELECT' ||
      state.screen === 'RACE_CONFIRM'
    ) {
      if (
        prevScreen === 'MACHINE_SELECT' ||
        prevScreen === 'MODEL_STUDIO' ||
        !this.currentSpline ||
        this.currentSpline.course.id !== state.selectedCourseId
      ) {
        this.buildPreviewScene(state.selectedCourseId);
      }
    }
  }

  private showMachineSelectTurntable(machineId: string): void {
    const token = ++this.turntableLoadToken;
    const spec = getMachineById(machineId, this.customRecords);
    const cachedModel = this.getVoxelModelForMachine(machineId);
    if (cachedModel || !spec.modelUrl) {
      this.buildTurntableScene(cachedModel, spec.primaryColor, spec.accentColor);
      return;
    }

    // Show translucent placeholder while lazy-fetching the selected built-in voxel model
    this.buildTurntableScene(null, spec.primaryColor, spec.accentColor, -1, true);
    void this.ensurePrebuiltModelLoaded(machineId).then((loadedModel) => {
      if (token !== this.turntableLoadToken) return;
      const curr = this.stateManager.getState();
      if (curr.screen !== 'MACHINE_SELECT' || curr.selectedMachineId !== machineId) return;
      if (loadedModel) {
        this.buildTurntableScene(loadedModel, spec.primaryColor, spec.accentColor);
      }
    });
  }

  private clearWorld(): void {
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      this.worldGroup.remove(child);
    }
    this.machines = [];
    this.playerMachine = null;
    this.turntableMachine = null;
  }

  private buildTurntableScene(
    voxelModel: SerializedVoxelModel | null,
    primaryColor: string,
    accentColor: string,
    selectedThrusterIdx = -1,
    translucentPlaceholder = false
  ): void {
    this.clearWorld();
    this.currentSpline = null;
    this.scene.background = new THREE.Color('#081024');
    this.scene.fog = new THREE.Fog('#081024', 30, 140);

    // Retro-SF hangar grid floor & glowing pedestal ring
    const grid = new THREE.GridHelper(60, 30, 0x29e3ff, 0x162b4d);
    grid.position.y = -0.05;
    this.worldGroup.add(grid);

    const ringGeo = new THREE.RingGeometry(3.2, 3.6, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x29e3ff,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    this.worldGroup.add(ring);

    const model = new MachineModel(
      primaryColor,
      accentColor,
      this.texGen,
      true,
      1,
      voxelModel,
      translucentPlaceholder
    );
    if (voxelModel && selectedThrusterIdx >= 0) {
      const thrusters =
        voxelModel.thrusters && voxelModel.thrusters.length > 0
          ? voxelModel.thrusters
          : getDefaultThrustersForBounds(voxelModel.bounds);
      model.setThrusters(thrusters, selectedThrusterIdx);
    }
    model.root.position.set(0, 0.35, 0);
    this.worldGroup.add(model.root);
    this.turntableMachine = model;

    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();
  }

  private pickTurntableSurfacePoint(
    clientX: number,
    clientY: number
  ): { x: number; y: number; z: number } | null {
    if (!this.turntableMachine) return null;
    const hull = this.turntableMachine.getVoxelHullMesh();
    if (!hull) return null;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.rayNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.rayNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

    this.raycaster.setFromCamera(this.rayNdc, this.camera);
    const hits = this.raycaster.intersectObject(hull, false);
    if (hits.length === 0) return null;

    const localPt = this.turntableMachine.visualBody.worldToLocal(hits[0].point.clone());
    return { x: localPt.x, y: localPt.y, z: localPt.z };
  }

  private buildPreviewScene(courseId: string): void {
    this.clearWorld();
    const course = getCourseById(courseId);
    const spline = new TrackSpline(course);
    this.currentSpline = spline;

    const skyRadius = Math.max(2800, spline.boundsRadius * 2.4 + 1200);
    this.camera.far = Math.max(4200, skyRadius * 2.2);
    this.camera.fov = 66;
    this.camera.updateProjectionMatrix();

    this.scene.background = new THREE.Color(course.skyColor);
    const fogFar = Math.max(2400, spline.boundsRadius * 1.9 + 900);
    this.scene.fog = new THREE.Fog(course.fogColor, 420, fogFar);

    this.worldGroup.add(EnvironmentBuilder.build(course, spline, this.texGen));
    this.worldGroup.add(TrackBuilder.build(spline, this.texGen));
  }

  private async startRace(state: GameStateSnapshot): Promise<void> {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const token = ++this.raceStartToken;
    this.raceLoading = true;
    this.raceActive = false;
    this.sound.stopBgm();
    this.raceHudHandle?.setVisible(false);

    const course = getCourseById(state.selectedCourseId);
    const playerSpec = getMachineById(state.selectedMachineId, this.customRecords);
    const totalRacers = state.racerCount;
    const playerGridIndex = Math.min(totalRacers - 1, Math.floor(totalRacers * 0.42));

    // Decide grid composition:
    // - Player always uses their selected machine (voxel or custom)
    // - 20% of total racers use classic procedural CPU models with CPU_COLOR_PALETTE variations
    // - Remaining ~80% CPUs use diverse 64^3 voxel models shuffled from the 42 built-in machines
    const proceduralTargetCount = Math.min(totalRacers - 1, Math.round(totalRacers * 0.2));
    const cpuIndices: number[] = [];
    for (let i = 0; i < totalRacers; i++) {
      if (i !== playerGridIndex) cpuIndices.push(i);
    }

    const proceduralSet = new Set<number>();
    if (proceduralTargetCount > 0 && cpuIndices.length > 0) {
      const step = cpuIndices.length / proceduralTargetCount;
      for (let k = 0; k < proceduralTargetCount; k++) {
        const pickIdx = Math.min(cpuIndices.length - 1, Math.floor((k + 0.5) * step));
        proceduralSet.add(cpuIndices[pickIdx]);
      }
    }

    // Shuffle built-in + user custom machines (non-player first) for diverse voxel CPU silhouettes
    const allVoxelSpecs = [
      ...MACHINES,
      ...this.customRecords.map((r) => customRecordToMachineSpec(r)),
    ];
    const voxelPool = allVoxelSpecs.filter((m) => m.id !== playerSpec.id);
    for (let i = voxelPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = voxelPool[i];
      voxelPool[i] = voxelPool[j];
      voxelPool[j] = tmp;
    }
    if (allVoxelSpecs.some((m) => m.id === playerSpec.id)) {
      voxelPool.push(playerSpec);
    }

    const gridPlan: Array<{
      isPlayer: boolean;
      useProceduralCpu: boolean;
      spec: (typeof MACHINES)[number];
      palette: { primary: string; accent: string };
    }> = [];

    let voxelCpuCursor = 0;
    let proceduralCpuCursor = 0;
    for (let i = 0; i < totalRacers; i++) {
      const isPlayer = i === playerGridIndex;
      if (isPlayer) {
        gridPlan.push({
          isPlayer: true,
          useProceduralCpu: false,
          spec: playerSpec,
          palette: { primary: playerSpec.primaryColor, accent: playerSpec.accentColor },
        });
      } else if (proceduralSet.has(i)) {
        const pIdx = proceduralCpuCursor++;
        gridPlan.push({
          isPlayer: false,
          useProceduralCpu: true,
          spec: MACHINES[i % MACHINES.length],
          palette: CPU_COLOR_PALETTE[pIdx % CPU_COLOR_PALETTE.length],
        });
      } else {
        const cpuSpec = voxelPool[voxelCpuCursor++ % voxelPool.length];
        gridPlan.push({
          isPlayer: false,
          useProceduralCpu: false,
          spec: cpuSpec,
          palette: { primary: cpuSpec.primaryColor, accent: cpuSpec.accentColor },
        });
      }
    }

    // Preload any uncached voxel models needed for this race with a lightweight progress overlay
    const requiredModelIds: string[] = [];
    for (const slot of gridPlan) {
      if (!slot.useProceduralCpu && slot.spec.modelUrl && !this.prebuiltModels.has(slot.spec.id)) {
        requiredModelIds.push(slot.spec.id);
      }
    }

    if (requiredModelIds.length > 0) {
      const uniqueCount = new Set(requiredModelIds).size;
      this.setRaceLoadOverlayVisible(true, 0, uniqueCount);
      await this.loadPrebuiltModelsBatch(
        requiredModelIds,
        (loaded, total) => {
          if (token === this.raceStartToken) {
            this.setRaceLoadOverlayVisible(true, loaded, total);
          }
        },
        6
      );
      if (token !== this.raceStartToken || this.stateManager.getState().screen !== 'RACE') {
        this.setRaceLoadOverlayVisible(false);
        this.raceLoading = false;
        return;
      }
      this.setRaceLoadOverlayVisible(false);
    }

    this.raceLoading = false;
    this.clearWorld();

    const spline = new TrackSpline(course);
    this.currentSpline = spline;

    const skyRadius = Math.max(2800, spline.boundsRadius * 2.4 + 1200);
    this.camera.far = Math.max(4200, skyRadius * 2.2);
    this.camera.updateProjectionMatrix();

    this.scene.background = new THREE.Color(course.skyColor);
    const fogFar = Math.max(2400, spline.boundsRadius * 1.9 + 900);
    this.scene.fog = new THREE.Fog(course.fogColor, 420, fogFar);

    this.worldGroup.add(EnvironmentBuilder.build(course, spline, this.texGen));
    this.worldGroup.add(TrackBuilder.build(spline, this.texGen));

    // Spawn 30-50 machines in a diagonal staggered lattice behind the start line:
    // - Longitudinal clear gap in same column >= 3 machine lengths (~6.2m * 3 = 18.6m -> 26m pitch)
    // - Lateral edge margin from wall to outermost machine edge >= 2 machine widths (~3.8m * 2 = 7.6m -> 10m center margin)
    const cols = 3;
    const machineLength = 6.2;
    const machineWidth = 3.8;
    const rowSpacing = machineLength * 4.2;
    const edgeCenterMargin = machineWidth * 2.65;
    const laneHalfSpan = Math.max(4, spline.halfWidth - edgeCenterMargin);

    for (let i = 0; i < totalRacers; i++) {
      const slot = gridPlan[i];
      const { isPlayer, useProceduralCpu, spec, palette } = slot;
      const voxelModel = useProceduralCpu ? null : this.getVoxelModelForMachine(spec.id);

      const model = new MachineModel(
        palette.primary,
        palette.accent,
        this.texGen,
        isPlayer,
        i + 1,
        voxelModel
      );
      this.worldGroup.add(model.root);
      this.worldGroup.add(model.shadowMesh);

      const entity = new MachineEntity({
        id: i + 1,
        name: isPlayer ? 'PLAYER' : `CPU-${String(i + 1).padStart(2, '0')}`,
        isPlayer,
        spec,
        primaryColor: palette.primary,
        accentColor: palette.accent,
        model,
      });

      const row = Math.floor(i / cols);
      const col = i % cols;
      const lateral = -laneHalfSpan + (col / (cols - 1)) * (laneHalfSpan * 2);
      const diagonalStagger = (col / cols) * rowSpacing;
      const startOffset = 16 + row * rowSpacing + diagonalStagger;
      entity.distance = spline.wrapDistance(spline.totalLength - startOffset);
      entity.lateral = lateral;
      entity.preferredLane = lateral * 0.85;
      entity.cpuSkill = computeCpuSkill(i, spec);
      entity.cpuAggressive = !isPlayer && i % 4 === 0;
      entity.lap = 0;
      entity.totalProgress = -startOffset;
      entity.rank = i + 1;

      this.physics.step(entity, { steer: 0, pitch: 0, tackleTrigger: 0 }, spline, FIXED_DT, false, 0, course.laps);
      entity.syncPrevToCurrent();
      entity.model.root.position.copy(entity.renderWorldPos);
      entity.model.root.quaternion.copy(entity.renderWorldQuat);
      this.updateMachineGroundShadow(entity, spline, 1.0);
      entity.model.updateVisuals(0, 0, 0, false, false, false, false, 0);

      this.machines.push(entity);
      if (isPlayer) {
        this.playerMachine = entity;
        this.playerModelHeight = voxelModel?.bounds.height ?? 1.6;
      }
    }

    this.cpu.reset();
    if (this.playerMachine) {
      this.snapCameraToPlayer(this.playerMachine);
    }

    this.accumulator = 0;
    this.raceCountdownSec = 3.2;
    this.lastCountdownInt = 4;
    this.raceActive = false;
    this.raceElapsedSec = 0;
    this.finishDelaySec = 0;
    this.raceFinishedTriggered = false;
    this.lastPlayerLap = 1;
    this.finishFanfarePlayed = false;

    this.sound.stopBgm();
    this.raceHudHandle?.setVisible(true);
    const analogPadEl = this.raceHudHandle?.getAnalogPadElement();
    if (analogPadEl) {
      this.input.attachTouchPad(analogPadEl, (dir) => {
        this.raceHudHandle?.flashTackleZone(dir);
      });
    }
  }

  private teardownRace(): void {
    this.raceStartToken += 1;
    this.raceLoading = false;
    this.setRaceLoadOverlayVisible(false);
    this.input.detachTouchPad();
    this.raceHudHandle?.setVisible(false);
    this.sound.stopRaceBgm();
    this.raceActive = false;
  }

  private endRaceAndReturnToCourseSelect(): void {
    this.teardownRace();
    this.stateManager.transitionTo('COURSE_SELECT');
  }

  private readonly loop = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    // Allow up to 0.15s per frame (~6.7 FPS) before clamping so low-FPS mobile devices keep real-time game speed
    const frameDt = Math.min(0.15, Math.max(0, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.totalTimeSec += frameDt;

    const screen = this.stateManager.getState().screen;
    if (screen === 'RACE' && !this.raceLoading) {
      this.accumulator += frameDt;
      while (this.accumulator >= FIXED_DT) {
        this.stepRace(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
      const interpAlpha = Math.max(0, Math.min(1, this.accumulator / FIXED_DT));
      this.updateRaceFrameTelemetry();
      this.updateRaceVisuals(frameDt, interpAlpha);
    } else if (screen === 'MACHINE_SELECT' || screen === 'MODEL_STUDIO') {
      this.updateTurntableCamera(frameDt, screen === 'MACHINE_SELECT');
    } else {
      this.updateShowcaseCamera(frameDt);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private updateTurntableCamera(dt: number, offsetForBottomPanel: boolean): void {
    if (offsetForBottomPanel || this.turntableAutoRotate) {
      this.turntableYaw += dt * 0.1125; // 25% of original 0.45 rad/s for calm inspection
    }
    if (this.turntableMachine) {
      this.turntableMachine.updateVisuals(
        this.totalTimeSec,
        0.35,
        0,
        false,
        false,
        !offsetForBottomPanel,
        false
      );
    }

    const isMobile = window.innerWidth <= 860;
    const isMobileStudio = !offsetForBottomPanel && isMobile;
    const isMobileSelect = offsetForBottomPanel && isMobile;
    const portraitScale = this.getPortraitCameraScale();
    const r =
      this.turntableDist *
      (isMobileSelect
        ? portraitScale * 1.15
        : isMobileStudio
          ? portraitScale * 1.12
          : offsetForBottomPanel
            ? portraitScale
            : 1.0);
    const cosP = Math.cos(this.turntablePitch);
    const x = Math.sin(this.turntableYaw) * cosP * r;
    const y = Math.sin(this.turntablePitch) * r + 1.1;
    const z = Math.cos(this.turntableYaw) * cosP * r;

    this.camera.position.set(x, y, z);
    this.camera.up.set(0, 1, 0);
    // Look below model center when a bottom panel covers the lower portion of the full-screen canvas
    const lookY = isMobileSelect ? -2.9 : isMobileStudio ? -2.2 : offsetForBottomPanel ? -0.6 : 0.75;
    this.camera.lookAt(0, lookY, 0);
  }

  private stepRace(dt: number): void {
    const spline = this.currentSpline;
    const player = this.playerMachine;
    if (!spline || !player) return;

    const totalLaps = spline.course.laps;

    if (!this.raceActive) {
      this.raceCountdownSec -= dt;
      const currentInt = Math.ceil(this.raceCountdownSec);
      if (currentInt < this.lastCountdownInt && currentInt >= 1 && currentInt <= 3) {
        this.lastCountdownInt = currentInt;
        this.sound.playCountdownBeep(false);
      }
      if (this.raceCountdownSec <= 0) {
        this.raceActive = true;
        this.sound.playCountdownBeep(true);
        this.sound.startRaceBgm(spline.course.id);
      }
    } else {
      this.raceElapsedSec += dt;
    }

    const playerInput = this.input.sampleControlInput();
    if (playerInput.tackleTrigger !== 0 && this.raceActive && player.tackleCooldown <= 0 && !player.isAirborne) {
      this.sound.playTackle();
    }

    const wasPlayerBoosting = player.isBoosting;

    for (let i = 0; i < this.machines.length; i++) {
      const m = this.machines[i];
      m.prevWorldPos.copy(m.worldPos);
      m.prevWorldQuat.copy(m.worldQuat);
      m.prevDistance = m.distance;
      m.prevLateral = m.lateral;
      const ctrl = m.isPlayer
        ? playerInput
        : this.cpu.computeInput(m, this.machines, spline, this.raceElapsedSec, totalLaps);
      this.physics.step(m, ctrl, spline, dt, this.raceActive, this.raceElapsedSec, totalLaps);
      if (m.respawnedOffCourse) {
        m.syncPrevToCurrent();
      }
    }

    if (this.raceActive) {
      this.collisions.resolve(this.machines, spline);
    }

    if (player.triggeredManualBoost || player.triggeredPadBoost) {
      const isStackedBoost =
        wasPlayerBoosting || (player.triggeredManualBoost && player.triggeredPadBoost);
      this.sound.playBoost(isStackedBoost);
    }
    if (player.hadHardLanding) {
      this.sound.playHardLanding();
    }
    if (player.collidedWall || player.collidedMachine) {
      let colPan = 0;
      if (player.collidedWall && !player.collidedMachine) {
        colPan = player.lateral < 0 ? -0.78 : 0.78;
      }
      this.sound.playCollision(player.collidedMachine, colPan);
    }
    if (!player.finished && player.lap > this.lastPlayerLap) {
      this.lastPlayerLap = player.lap;
      this.sound.playLapChime(player.lap >= totalLaps);
    }

    // One-shot rival boost fly-by SFX (checked per physics step so boost triggers aren't missed)
    const raceRunning = this.raceActive && !player.finished;
    if (raceRunning) {
      let maxRivalBoostProx = 0;
      let rivalBoostPan = 0;
      for (let i = 0; i < this.machines.length; i++) {
        const m = this.machines[i];
        if (m.isPlayer || (!m.triggeredManualBoost && !m.triggeredPadBoost)) continue;
        const distSq = m.worldPos.distanceToSquared(player.worldPos);
        if (distSq > 65 * 65) continue;
        const dist = Math.sqrt(distSq);
        const boostProx = 1 - dist / 65;
        if (boostProx > maxRivalBoostProx) {
          maxRivalBoostProx = boostProx;
          rivalBoostPan = Math.max(-0.95, Math.min(0.95, (m.lateral - player.lateral) / 4));
        }
      }
      if (maxRivalBoostProx > 0) {
        this.sound.playRivalBoost(maxRivalBoostProx, rivalBoostPan);
      }
    }

    if (player.finished && !this.finishFanfarePlayed) {
      this.finishFanfarePlayed = true;
      this.sound.playFinishFanfare();
    }

    if (player.finished && !this.raceFinishedTriggered) {
      this.finishDelaySec += dt;
      if (this.finishDelaySec >= 1.6) {
        this.raceFinishedTriggered = true;
        this.completeRace();
      }
    }
  }

  /**
   * Runs once per rendered frame (instead of per 60Hz physics sub-step) to avoid
   * multiplying CPU sorting & audio telemetry work on lower-FPS mobile devices.
   */
  private updateRaceFrameTelemetry(): void {
    const spline = this.currentSpline;
    const player = this.playerMachine;
    if (!spline || !player) return;

    const raceRunning = this.raceActive && !player.finished;
    let nearbyWindIntensity = 0;
    let nearbyRelSpeed = 0;
    let nearbyPanWeighted = 0;
    let nearbyWeightSum = 0;
    let maxNearbyContrib = 0;

    if (raceRunning) {
      for (let i = 0; i < this.machines.length; i++) {
        const m = this.machines[i];
        if (m.isPlayer) continue;
        const distSq = m.worldPos.distanceToSquared(player.worldPos);
        if (distSq > 45 * 45) continue;

        const dist = Math.sqrt(distSq);
        const relLatPan = Math.max(-0.95, Math.min(0.95, (m.lateral - player.lateral) / 4));
        const prox = 1 - dist / 45;
        const relSpeed = Math.min(
          1,
          (Math.abs(m.speedKmh - player.speedKmh) * 1.35 + m.speedKmh * 0.45) / 1400
        );
        const contrib = prox * prox * (0.35 + 0.65 * relSpeed);
        nearbyWindIntensity = Math.min(1, 0.1 + nearbyWindIntensity + contrib); // 0.1は常に少し風があるようにするためのベース値
        nearbyPanWeighted += relLatPan * contrib;
        nearbyWeightSum += contrib;
        if (contrib > maxNearbyContrib) {
          maxNearbyContrib = contrib;
          nearbyRelSpeed = maxNearbyContrib; // 平均をとると音がはっきりしないため、最も近くて速いマシンの相対速度を使用する
        }
      }
    }

    const nearbyPan = nearbyWeightSum > 0.001 ? nearbyPanWeighted / nearbyWeightSum : 0;

    let wallProximity = 0;
    let wallIsHigh = false;
    let wallPan = 0;
    if (raceRunning && !player.isAirborne) {
      const halfWidth = spline.getHalfWidthAtDistance(player.distance);
      const wallClearance = Math.max(0, halfWidth - Math.abs(player.lateral) - 2.1);
      wallProximity = Math.max(0, Math.min(1, 1 - wallClearance / 14));
      if (wallProximity > 0) {
        const nearestSide = player.lateral < 0 ? 'left' : 'right';
        wallIsHigh = spline.getWallAtDistance(player.distance, nearestSide) === 'high';
        wallPan = nearestSide === 'left' ? -1.0 : 1.0;
      }
    }

    this.sound.updateEngine(
      player.speedKmh / 1500,
      raceRunning,
      player.isBoosting,
      player.isAirborne,
      {
        steerAmount: player.model.getBankRatio(),
        steerPan: -player.model.getSignedBankRatio() * 0.42,
        nearbyWindIntensity,
        nearbyRelSpeed,
        nearbyPan,
        wallProximity,
        wallIsHigh,
        wallPan,
      }
    );

    this.updateRankings();
  }

  private updateRankings(): void {
    const sorted = [...this.machines].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTimeSec - b.finishTimeSec;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    for (let i = 0; i < sorted.length; i++) {
      sorted[i].rank = i + 1;
    }
  }

  private completeRace(): void {
    const spline = this.currentSpline;
    const player = this.playerMachine;
    if (!spline || !player) return;

    this.updateRankings();
    const standings: RacerResultEntry[] = [...this.machines]
      .sort((a, b) => a.rank - b.rank)
      .map((m) => ({
        id: m.id,
        name: m.name,
        machineCode: m.spec.code,
        isPlayer: m.isPlayer,
        rank: m.rank,
        finished: m.finished,
        finishTimeSec: m.finishTimeSec,
        bestLapSec: m.bestLapSec,
        color: m.primaryColor,
      }));

    const summary: RaceResultSummary = {
      courseId: spline.course.id,
      courseName: spline.course.name,
      machineId: player.spec.id,
      machineName: player.spec.name,
      playerRank: player.rank,
      totalRacers: this.machines.length,
      playerTimeSec: player.finishTimeSec,
      standings,
    };

    this.teardownRace();
    this.stateManager.setRaceResult(summary);

    if (summary.playerRank === 1) {
      this.sound.playFirstPlaceJingle();
      this.sound.playBgm('result', 1600);
    } else {
      this.sound.playBgm('result');
    }
  }

  private updateRaceVisuals(dt: number, interpAlpha: number): void {
    const spline = this.currentSpline;
    const player = this.playerMachine;
    if (!spline || !player) return;

    // Countdown thruster ignition: off until 1.0s remaining, then ramps 0 -> 1 smoothly into GO!
    const thrusterIgnition = this.raceActive
      ? 1.0
      : this.raceCountdownSec <= 1.0
        ? Math.max(0, Math.min(1, 1.0 - this.raceCountdownSec))
        : 0;

    for (let i = 0; i < this.machines.length; i++) {
      const m = this.machines[i];
      m.renderWorldPos.copy(m.prevWorldPos).lerp(m.worldPos, interpAlpha);
      m.renderWorldQuat.copy(m.prevWorldQuat).slerp(m.worldQuat, interpAlpha);
      m.model.root.position.copy(m.renderWorldPos);
      m.model.root.quaternion.copy(m.renderWorldQuat);
      this.updateMachineGroundShadow(m, spline, interpAlpha);
      m.model.updateVisuals(
        this.totalTimeSec,
        Math.min(1.0, m.speedKmh / 1400),
        m.lastSteer,
        m.isTackling,
        m.isAirborne,
        false,
        m.isBoosting,
        thrusterIgnition,
        dt
      );
    }

    // Apparent-size-preserving chase camera formula (1.5x larger machine view on desktop;
    // aspect-compensated pullback on portrait mobile so horizontal FOV stays comfortable)
    const rig = this.getPlayerCameraRig();
    const baseFovDeg = 66;
    const baseFollowDist = rig.baseFollowDist;
    const baseFollowHeight = rig.baseFollowHeight;
    const minApparentSizeRatio = 0.80;

    const speedNorm = Math.min(1, Math.max(0, player.speedKmh / 1500));
    const targetFovDeg = baseFovDeg + speedNorm * 10;
    if (Math.abs(this.camera.fov - targetFovDeg) > 0.05) {
      this.camera.fov += (targetFovDeg - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }

    const apparentSizeRatio = Math.max(
      minApparentSizeRatio,
      1.0 - speedNorm * (1.0 - minApparentSizeRatio)
    );
    const tanBase = Math.tan(THREE.MathUtils.degToRad(baseFovDeg * 0.5));
    const tanCurr = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const targetFollowDist = (baseFollowDist * tanBase) / (apparentSizeRatio * tanCurr);
    const targetFollowHeight = baseFollowHeight * (targetFollowDist / baseFollowDist);

    // Anchor camera directly to player's interpolated position and smooth only orientation & rig offsets.
    // Blend toward upcoming track spline direction when grounded (FPS-independent smooth fade-out while airborne).
    this.tmpBack.set(0, 0, 1).applyQuaternion(player.renderWorldQuat).normalize();
    this.tmpUp.set(0, 1, 0).applyQuaternion(player.renderWorldQuat).normalize();
    this.tmpForward.copy(this.tmpBack).negate();

    const targetBlend = player.isAirborne ? 0.0 : 1.0;
    const blendAlpha = 1 - Math.exp(-6 * dt);
    this.camLookAheadBlend += (targetBlend - this.camLookAheadBlend) * blendAlpha;

    this.tmpTargetBack.copy(this.tmpBack);
    this.tmpTargetLookDir.copy(this.tmpForward);

    if (this.camLookAheadBlend > 0.005) {
      let deltaS = player.distance - player.prevDistance;
      const halfLen = spline.totalLength * 0.5;
      if (deltaS < -halfLen) deltaS += spline.totalLength;
      else if (deltaS > halfLen) deltaS -= spline.totalLength;
      const interpDist = spline.wrapDistance(player.prevDistance + deltaS * interpAlpha);
      const interpLat = player.prevLateral + (player.lateral - player.prevLateral) * interpAlpha;

      const lookAheadArc = 32 + speedNorm * 38;
      const aheadFrame = spline.evaluateAtDistance(interpDist + lookAheadArc, this.tmpAheadFrame);
      this.tmpAheadPos
        .copy(aheadFrame.position)
        .addScaledVector(aheadFrame.right, interpLat * 0.45)
        .addScaledVector(aheadFrame.normal, player.hoverHeight);
      this.tmpAheadDir.subVectors(this.tmpAheadPos, player.renderWorldPos);
      if (this.tmpAheadDir.lengthSq() > 1e-4) {
        this.tmpAheadDir.normalize();
        if (this.tmpAheadDir.dot(this.tmpForward) > 0.25) {
          const backWeight = 0.32 * this.camLookAheadBlend;
          const gazeWeight = 0.58 * this.camLookAheadBlend;
          this.tmpTargetBack
            .set(
              this.tmpBack.x + (-this.tmpAheadDir.x - this.tmpBack.x) * backWeight,
              this.tmpBack.y + (-this.tmpAheadDir.y - this.tmpBack.y) * backWeight,
              this.tmpBack.z + (-this.tmpAheadDir.z - this.tmpBack.z) * backWeight
            )
            .normalize();
          this.tmpTargetLookDir
            .lerp(this.tmpAheadDir, gazeWeight)
            .normalize();
        }
      }
    }

    const dirLerp = 1 - Math.exp(-12 * dt);
    const upLerp = 1 - Math.exp(-9 * dt);
    const offsetLerp = 1 - Math.exp(-12 * dt);

    this.camBack.lerp(this.tmpTargetBack, dirLerp).normalize();
    this.camLookDir.lerp(this.tmpTargetLookDir, dirLerp).normalize();
    this.camUp.lerp(this.tmpUp, upLerp).normalize();
    this.camFollowDist += (targetFollowDist - this.camFollowDist) * offsetLerp;
    this.camFollowHeight += (targetFollowHeight - this.camFollowHeight) * offsetLerp;
    this.camLookAhead += (rig.lookAheadDist - this.camLookAhead) * offsetLerp;
    this.camLookUp += (rig.lookUpOffset - this.camLookUp) * offsetLerp;

    this.camPos
      .copy(player.renderWorldPos)
      .addScaledVector(this.camBack, this.camFollowDist)
      .addScaledVector(this.camUp, this.camFollowHeight);

    this.camLookAt
      .copy(player.renderWorldPos)
      .addScaledVector(this.camLookDir, this.camLookAhead)
      .addScaledVector(this.camUp, this.camLookUp);

    this.camera.position.copy(this.camPos);
    this.camera.up.copy(this.camUp);
    this.camera.lookAt(this.camLookAt);

    let bannerText = '';
    if (!this.raceActive) {
      const c = Math.ceil(this.raceCountdownSec);
      bannerText = c > 0 ? String(c) : 'GO!';
    } else if (this.raceElapsedSec < 0.85) {
      bannerText = 'GO!';
    } else if (player.finished) {
      bannerText = `FINISH! #${player.rank}`;
    }

    const totalRaceLen = spline.totalLength * spline.course.laps;
    const progressRatio = Math.max(0, player.totalProgress) / Math.max(1, totalRaceLen);

    this.raceHudHandle?.update({
      speedKmh: player.speedKmh,
      rank: player.rank,
      totalRacers: this.machines.length,
      lap: Math.max(1, player.lap),
      totalLaps: spline.course.laps,
      progressRatio,
      steerValue: player.lastSteer,
      isAirborne: player.isAirborne,
      isTackling: player.isTackling,
      isBoosting: player.isBoosting,
      hardLanding: player.hardLandingTimer > 0,
      boostCharges: player.boostCharges,
      maxBoostCharges: player.maxBoostCharges,
      bannerText,
      muted: this.stateManager.getState().muted,
      cameraMode: this.cameraViewMode,
    });
  }

  private updateMachineGroundShadow(
    m: MachineEntity,
    spline: TrackSpline,
    interpAlpha = 1.0
  ): void {
    const shadow = m.model.shadowMesh;
    const mat = m.model.shadowMaterial;

    if (!m.isAirborne) {
      let deltaS = m.distance - m.prevDistance;
      const halfLen = spline.totalLength * 0.5;
      if (deltaS < -halfLen) deltaS += spline.totalLength;
      else if (deltaS > halfLen) deltaS -= spline.totalLength;
      const interpDist = spline.wrapDistance(m.prevDistance + deltaS * interpAlpha);
      const interpLat = m.prevLateral + (m.lateral - m.prevLateral) * interpAlpha;

      spline.surfaceToWorld(interpDist, interpLat, 0.06, this.tmpShadowPos, this.tmpShadowFrame);
      this.tmpShadowNegFwd.copy(this.tmpShadowFrame.tangent).negate();
      this.tmpShadowMat.makeBasis(
        this.tmpShadowFrame.right,
        this.tmpShadowFrame.normal,
        this.tmpShadowNegFwd
      );
      shadow.visible = true;
      shadow.position.copy(this.tmpShadowPos);
      shadow.quaternion.setFromRotationMatrix(this.tmpShadowMat);
      shadow.scale.set(m.model.shadowWidth, 1, m.model.shadowLength);
      mat.opacity = 0.62;
      return;
    }

    // Airborne: project shadow onto closest track surface underneath, fading & softening with altitude
    const closest = spline.findClosestDistance(m.renderWorldPos, m.distance, 260);
    const frame = spline.evaluateAtDistance(closest.distance, this.tmpShadowFrame);
    const overTrack =
      Math.abs(closest.lateral) <= frame.halfWidth + 2.5 &&
      closest.height >= -1.0 &&
      closest.height <= 45;

    if (!overTrack) {
      shadow.visible = false;
      return;
    }

    const extraAlt = Math.max(0, closest.height - m.hoverHeight);
    const fade = Math.max(0, 1 - extraAlt / 28);
    if (fade <= 0.02) {
      shadow.visible = false;
      return;
    }

    this.tmpShadowPos
      .copy(frame.position)
      .addScaledVector(frame.right, closest.lateral)
      .addScaledVector(frame.normal, 0.06);
    this.tmpShadowNegFwd.copy(frame.tangent).negate();
    this.tmpShadowMat.makeBasis(frame.right, frame.normal, this.tmpShadowNegFwd);

    const spread = 1 + Math.min(0.45, extraAlt * 0.025);
    shadow.visible = true;
    shadow.position.copy(this.tmpShadowPos);
    shadow.quaternion.setFromRotationMatrix(this.tmpShadowMat);
    shadow.scale.set(m.model.shadowWidth * spread, 1, m.model.shadowLength * spread);
    mat.opacity = 0.62 * fade * fade;
  }

  private getPortraitCameraScale(): number {
    const aspect = this.camera.aspect || 1;
    // Three.js FOV is vertical; on narrow portrait phones (aspect < 1) pull camera back so machine fits comfortably
    return aspect < 1.0 ? Math.min(1.9, 1.0 / Math.pow(Math.max(0.42, aspect), 0.72)) : 1.0;
  }

  private snapCameraToPlayer(player: MachineEntity): void {
    const rig = this.getPlayerCameraRig();

    this.camera.fov = 66;
    this.camera.updateProjectionMatrix();
    this.camBack.set(0, 0, 1).applyQuaternion(player.renderWorldQuat).normalize();
    this.camLookDir.copy(this.camBack).negate();
    this.camUp.set(0, 1, 0).applyQuaternion(player.renderWorldQuat).normalize();
    this.camLookAheadBlend = player.isAirborne ? 0.0 : 1.0;
    this.camFollowDist = rig.baseFollowDist;
    this.camFollowHeight = rig.baseFollowHeight;
    this.camLookAhead = rig.lookAheadDist;
    this.camLookUp = rig.lookUpOffset;

    this.camPos
      .copy(player.renderWorldPos)
      .addScaledVector(this.camBack, this.camFollowDist)
      .addScaledVector(this.camUp, this.camFollowHeight);
    this.camLookAt
      .copy(player.renderWorldPos)
      .addScaledVector(this.camLookDir, this.camLookAhead)
      .addScaledVector(this.camUp, this.camLookUp);
    this.camera.position.copy(this.camPos);
    this.camera.up.copy(this.camUp);
    this.camera.lookAt(this.camLookAt);
  }

  private updateShowcaseCamera(dt: number): void {
    const spline = this.currentSpline;
    if (!spline) return;
    this.showcaseAngle += dt * 0.16;
    const dist = (this.showcaseAngle * 220) % spline.totalLength;
    const frame = spline.evaluateAtDistance(dist);
    const ahead = spline.evaluateAtDistance(dist + 90);

    this.camera.position
      .copy(frame.position)
      .addScaledVector(frame.normal, 26)
      .addScaledVector(frame.right, Math.sin(this.showcaseAngle * 2) * 18);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(ahead.position);
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.input.dispose();
    this.sound.stopRaceBgm();
    this.texGen.disposeAll();
    this.renderer.dispose();
  }
}
