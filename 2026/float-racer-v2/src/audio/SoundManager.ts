import { BgmTrackId, resolveCourseBgmId } from './BgmTracks';
import { RaceBgmSequencer } from './RaceBgmSequencer';
import { bakeAllAudioBuffers, BakedAudioBank } from './SfxBaker';
import {
  createOverdriveCurve,
  createPinkNoiseBuffer,
  createSfcWaveSet,
  SfcWaveSet,
} from './SfcWavetables';

/**
 * SNES-style pure Web Audio API sound & BGM engine for HYPER FLOAT GP.
 *
 * Ultra-low-CPU architecture (ZERO real-time ConvolverNodes!):
 * - Master volume calibrated to 0.32 (2/3 of initial level) for comfortable listening.
 * - All fixed non-physical SFX (UI, Countdown, Lap, Final Lap, Finish, 1st-Place Champion Jingle)
 *   are pre-baked asynchronously via OfflineAudioContext with ~2.0-2.5s lush stereo hall reverb.
 * - All 16-bit PCM rock drums and weighty modal/noise physical SFX (tackle air-blast,
 *   wall/machine impact, hard landing, afterburner boost) are pre-baked into memory.
 * - Supports 8 distinct SNES BGM tracks (Title/Menu, Calm Result, and all 6 unique courses)
 *   routed through a lightweight SNES-style stereo feedback delay echo (2 DelayNodes).
 * - Continuous Engine combines a smooth anti-gravity jet turbine with a dual-band
 *   speed/boost-reactive wind & slipstream noise layer.
 */
const MASTER_VOLUME = 0.32;

export interface RaceAudioExtras {
  /** Player steering magnitude |steer| (0..1) */
  steerAmount: number;
  /** Stereo pan (-1 left .. +1 right) for player bank/steering wind */
  steerPan?: number;
  /** Combined proximity & motion intensity of nearby CPU machines (0..1) */
  nearbyWindIntensity: number;
  /** Dominant relative motion speed of nearby CPU machines (0..1) */
  nearbyRelSpeed: number;
  /** Stereo pan (-1 left .. +1 right) for nearby CPU machines wind */
  nearbyPan?: number;
  /** Proximity to left/right track walls (0 = far, 1 = right against wall) */
  wallProximity: number;
  /** Whether the nearest wall is a tall ('high') wall rather than a low guardrail */
  wallIsHigh?: boolean;
  /** Stereo pan (-1 left .. +1 right) for nearest wall wind */
  wallPan?: number;
}

export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private bgmDryBus: GainNode | null = null;
  private bgmEchoSend: GainNode | null = null;
  private leadDriveIn: GainNode | null = null;

  private waves: SfcWaveSet | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private bank: BakedAudioBank | null = null;
  private bakingStarted = false;
  private bakePromise: Promise<void> | null = null;
  private pendingBgmTrack: BgmTrackId | null = null;
  private bgmDelayTimer: number | null = null;

  // Continuous Wind + Anti-Grav Jet Turbine nodes
  private windSource: AudioBufferSourceNode | null = null;
  private windLowFilter: BiquadFilterNode | null = null;
  private windCutFilter: BiquadFilterNode | null = null;
  private windLowGain: GainNode | null = null;
  private windCutGain: GainNode | null = null;

  // Dynamic race wind layers (steering wind + high-band SF LFO flutter, nearby-machine slipstream, wall-proximity low wind)
  private steerWindFilter: BiquadFilterNode | null = null;
  private steerWindGain: GainNode | null = null;
  private steerFlutterFilter: BiquadFilterNode | null = null;
  private steerFlutterGain: GainNode | null = null;
  private steerWindPanner: StereoPannerNode | null = null;
  private steerLfo: OscillatorNode | null = null;
  private steerLfoDepth: GainNode | null = null;
  private nearbyWindFilter: BiquadFilterNode | null = null;
  private nearbyWindGain: GainNode | null = null;
  private nearbyWindPanner: StereoPannerNode | null = null;
private nearbyHighOsc: OscillatorNode | null = null;  
private nearbyHighFilter: BiquadFilterNode | null = null;
private nearbyHighGain: GainNode | null = null;
  private wallWindFilter: BiquadFilterNode | null = null;
  private wallWindGain: GainNode | null = null;
  private wallHighGritFilter: BiquadFilterNode | null = null;
  private wallHighGritGain: GainNode | null = null;
  private wallWindPanner: StereoPannerNode | null = null;

  private engineCoreOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private engineLfo: OscillatorNode | null = null;
  private engineLfoGain: GainNode | null = null;

  private readonly bgm = new RaceBgmSequencer();
  private muted = false;
  private backgroundSuspended = false;
  private lastCollisionTime = 0;
  private lastRivalBoostTime = 0;
  private steerWindEnv = 0;
  private lastEngineUpdateTime = 0;

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.suspendForBackground();
    } else {
      this.resumeFromBackground();
    }
  };

  private readonly handlePageHide = (): void => {
    this.suspendForBackground();
  };

  private readonly handlePageShow = (): void => {
    if (!document.hidden) {
      this.resumeFromBackground();
    }
  };

  private readonly handleResumeGesture = (): void => {
    if (!document.hidden && this.ctx && (this.backgroundSuspended || this.ctx.state !== 'running')) {
      this.resumeFromBackground();
    }
  };

  constructor() {
    this.startBakingIfNeeded();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', this.handlePageHide);
      window.addEventListener('pageshow', this.handlePageShow);
      window.addEventListener('pointerdown', this.handleResumeGesture, { passive: true });
    }
  }

  private suspendForBackground(): void {
    this.backgroundSuspended = true;
    if (!this.ctx) return;
    if (this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(0, now);
    }
    if (this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  private resumeFromBackground(): void {
    if (typeof document !== 'undefined' && document.hidden) return;
    this.backgroundSuspended = false;
    if (!this.ctx) return;

    const restoreGain = (): void => {
      if (!this.ctx || !this.masterGain || this.backgroundSuspended) return;
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : MASTER_VOLUME, now, 0.025);
      this.flushPendingBgm();
    };

    if (this.ctx.state !== 'running') {
      void this.ctx.resume().then(restoreGain).catch(() => {});
    } else {
      restoreGain();
    }
  }

  private startBakingIfNeeded(): void {
    if (this.bakingStarted || typeof OfflineAudioContext === 'undefined') return;
    this.bakingStarted = true;
    this.bakePromise = bakeAllAudioBuffers()
      .then((bank) => {
        this.bank = bank;
        this.bgm.setBakedBank(bank);
      })
      .catch(() => {
        this.bakingStarted = false;
      });
  }

  public whenReady(): Promise<void> {
    this.startBakingIfNeeded();
    return this.bakePromise ?? Promise.resolve();
  }

  public unlock(): void {
    this.startBakingIfNeeded();

    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().then(() => this.flushPendingBgm());
      } else {
        this.flushPendingBgm();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-9, ctx.currentTime);
      compressor.knee.setValueAtTime(10, ctx.currentTime);
      compressor.ratio.setValueAtTime(3.8, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.11, ctx.currentTime);
      compressor.connect(ctx.destination);

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : MASTER_VOLUME;
      this.masterGain.connect(compressor);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 1.0;
      this.sfxBus.connect(this.masterGain);

      this.bgmDryBus = ctx.createGain();
      this.bgmDryBus.gain.value = 0.68;
      this.bgmDryBus.connect(this.masterGain);

      // Lightweight SNES-style stereo feedback echo bus (ZERO ConvolverNode!)
      this.bgmEchoSend = ctx.createGain();
      this.bgmEchoSend.gain.value = 1.0;

      const delayL = ctx.createDelay(0.5);
      delayL.delayTime.value = 0.189;
      const delayR = ctx.createDelay(0.5);
      delayR.delayTime.value = 0.285;

      const echoFilterL = ctx.createBiquadFilter();
      echoFilterL.type = 'lowpass';
      echoFilterL.frequency.value = 2600;
      const echoFilterR = ctx.createBiquadFilter();
      echoFilterR.type = 'lowpass';
      echoFilterR.frequency.value = 2400;

      const fbL = ctx.createGain();
      fbL.gain.value = 0.26;
      const fbR = ctx.createGain();
      fbR.gain.value = 0.26;

      const echoReturn = ctx.createGain();
      echoReturn.gain.value = 0.32;

      const merger = ctx.createChannelMerger(2);

      this.bgmEchoSend.connect(delayL);
      this.bgmEchoSend.connect(delayR);

      delayL.connect(echoFilterL);
      echoFilterL.connect(fbL);
      fbL.connect(delayR);
      echoFilterL.connect(merger, 0, 0);

      delayR.connect(echoFilterR);
      echoFilterR.connect(fbR);
      fbR.connect(delayL);
      echoFilterR.connect(merger, 0, 1);

      merger.connect(echoReturn);
      echoReturn.connect(this.bgmDryBus);

      // Shared warm overdrive bus for BGM lead guitar/synth
      // Compensate tanh(1.65x)/tanh(1.65) small-signal +5dB gain boost with 0.60 makeup trim
      this.leadDriveIn = ctx.createGain();
      this.leadDriveIn.gain.value = 1.0;

      const leadShaper = ctx.createWaveShaper();
      leadShaper.curve = createOverdriveCurve(1.65);

      const leadPostTrim = ctx.createGain();
      leadPostTrim.gain.value = 0.6;

      const leadToEcho = ctx.createGain();
      leadToEcho.gain.value = 0.36;

      this.leadDriveIn.connect(leadShaper);
      leadShaper.connect(leadPostTrim);
      leadPostTrim.connect(this.bgmDryBus);
      leadPostTrim.connect(leadToEcho);
      leadToEcho.connect(this.bgmEchoSend);

      this.waves = createSfcWaveSet(ctx);
      this.pinkNoiseBuffer = createPinkNoiseBuffer(ctx, 2.5, true);

      this.flushPendingBgm();
    } catch {
      this.ctx = null;
    }
  }

  private flushPendingBgm(): void {
    if (this.pendingBgmTrack && this.ctx && this.ctx.state === 'running') {
      const target = this.pendingBgmTrack;
      this.pendingBgmTrack = null;
      this.playBgm(target);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx && !this.backgroundSuspended) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, this.ctx.currentTime, 0.02);
    }
  }

  // =========================================================================
  // Non-Physical SFX (Pre-baked ~2.0-3.2s lush stereo hall reverb AudioBuffers)
  // =========================================================================

  public playUiClick(): void {
    if (!this.canPlay()) return;
    if (this.bank) {
      this.playBuffer(this.bank.uiClick, 0.85, 1.0);
    } else {
      this.playInstantFallbackBeep(1046.5, 0.06, 0.14);
    }
  }

  public playUiConfirm(): void {
    if (!this.canPlay()) return;
    if (this.bank) {
      this.playBuffer(this.bank.uiConfirm, 0.92, 1.0);
    } else {
      this.playInstantFallbackBeep(1318.5, 0.14, 0.16);
    }
  }

  public playCountdownBeep(isGo: boolean): void {
    if (!this.canPlay()) return;
    if (this.bank) {
      this.playBuffer(isGo ? this.bank.countdownGo : this.bank.countdownBeep, isGo ? 1.05 : 0.96, 1.0);
    } else {
      this.playInstantFallbackBeep(isGo ? 880 : 440, isGo ? 0.3 : 0.14, 0.22);
    }
  }

  public playLapChime(isFinalLap: boolean): void {
    if (!this.canPlay()) return;
    if (this.bank) {
      this.playBuffer(isFinalLap ? this.bank.finalLapChime : this.bank.lapChime, 0.95, 1.0);
    }
  }

  public playFinishFanfare(): void {
    if (!this.canPlay()) return;
    if (this.bank) {
      this.playBuffer(this.bank.finishFanfare, 1.0, 1.0);
    }
  }

  /**
   * Joyful sparkling 1st-place celebration jingle!
   */
  public playFirstPlaceJingle(): void {
    if (!this.canPlay()) return;
    if (this.bank) {
      this.playBuffer(this.bank.firstPlaceJingle, 1.08, 1.0);
    }
  }

  // =========================================================================
  // Realistic Physical SFX (Weighty, longer modal/noise buffers + pitch jitter)
  // =========================================================================

  public playTackle(): void {
    if (!this.canPlay() || !this.bank) return;
    const rate = 0.94 + Math.random() * 0.09;
    this.playBuffer(this.bank.tackleBlast, 0.96, rate);
  }

  public playCollision(isMachine = false, pan = 0): void {
    if (!this.canPlay() || !this.bank) return;
    const now = this.ctx!.currentTime;
    if (now - this.lastCollisionTime < 0.08) return;
    this.lastCollisionTime = now;

    const rate = 0.9 + Math.random() * 0.15;
    this.playBuffer(
      isMachine ? this.bank.machineImpact : this.bank.wallImpact,
      isMachine ? 0.98 : 0.88,
      rate,
      pan
    );
  }

  public playBoost(isStacked = false): void {
    if (!this.canPlay() || !this.bank) return;
    const rate = 0.97 + Math.random() * 0.06;
    this.playBuffer(
      isStacked ? this.bank.boostIgnition : this.bank.padBoost,
      isStacked ? 0.96 : 0.84,
      rate
    );
  }

  /**
   * Plays a distinct Doppler fly-by boost sound for nearby CPU machines.
   * Volume scales smoothly with proximity (0..1), capped around engine-level loudness.
   */
  public playRivalBoost(proximity: number, pan = 0): void {
    if (!this.canPlay() || !this.bank || !this.ctx) return;
    const p = Math.max(0, Math.min(1, proximity));
    if (p < 0.06) return;

    const now = this.ctx.currentTime;
    if (now - this.lastRivalBoostTime < 0.12) return;
    this.lastRivalBoostTime = now;

    const vol = Math.pow(p, 1.15) * 0.95;
    const rate = 0.94 + Math.random() * 0.12;
    this.playBuffer(this.bank.rivalBoost, vol, rate, pan);
  }

  public playHardLanding(): void {
    if (!this.canPlay() || !this.bank) return;
    const rate = 0.92 + Math.random() * 0.1;
    this.playBuffer(this.bank.hardLanding, 1.04, rate);
  }

  // =========================================================================
  // Continuous Wind Slipstream + Anti-Gravity Jet Turbine
  // =========================================================================

  public updateEngine(
    speedRatio: number,
    active: boolean,
    isBoosting = false,
    isAirborne = false,
    extras?: RaceAudioExtras
  ): void {
    if (!this.ctx || !this.sfxBus || !this.waves || !this.pinkNoiseBuffer) return;
    const now = this.ctx.currentTime;

    if (!active) {
      this.steerWindEnv = 0;
      this.lastEngineUpdateTime = now;
      if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, now, 0.06);
      if (this.windLowGain) this.windLowGain.gain.setTargetAtTime(0, now, 0.06);
      if (this.windCutGain) this.windCutGain.gain.setTargetAtTime(0, now, 0.06);
      if (this.steerWindGain) this.steerWindGain.gain.setTargetAtTime(0, now, 0.06);
      if (this.steerFlutterGain) this.steerFlutterGain.gain.setTargetAtTime(0, now, 0.06);
      if (this.nearbyWindGain) this.nearbyWindGain.gain.setTargetAtTime(0, now, 0.06);
      if (this.nearbyHighGain) this.nearbyHighGain.gain.setTargetAtTime(0, now, 0.06);
      if (this.wallWindGain) this.wallWindGain.gain.setTargetAtTime(0, now, 0.06);
      if (this.wallHighGritGain) this.wallHighGritGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    if (!this.engineCoreOsc || !this.windSource) {
      this.windSource = this.ctx.createBufferSource();
      this.windSource.buffer = this.pinkNoiseBuffer;
      this.windSource.loop = true;

      this.windLowFilter = this.ctx.createBiquadFilter();
      this.windLowFilter.type = 'lowpass';
      this.windLowFilter.Q.value = 0.7;

      this.windLowGain = this.ctx.createGain();
      this.windLowGain.gain.value = 0;

      this.windCutFilter = this.ctx.createBiquadFilter();
      this.windCutFilter.type = 'bandpass';
      this.windCutFilter.Q.value = 1.15;

      this.windCutGain = this.ctx.createGain();
      this.windCutGain.gain.value = 0;

      // Steering aerodynamic wind rush (pure filtered pink noise, slightly above engine pitch)
      this.steerWindFilter = this.ctx.createBiquadFilter();
      this.steerWindFilter.type = 'bandpass';
      this.steerWindFilter.Q.value = 1.2;

      this.steerWindGain = this.ctx.createGain();
      this.steerWindGain.gain.value = 0;

      // Nearby machine slipstream / passing air rush
      this.nearbyWindFilter = this.ctx.createBiquadFilter();
      this.nearbyWindFilter.type = 'bandpass';
      this.nearbyWindFilter.Q.value = 1.05;

      this.nearbyWindGain = this.ctx.createGain();
      this.nearbyWindGain.gain.value = 0;

      // Wall proximity muffled low turbulent air cushion rumble + stereo panner
      this.wallWindFilter = this.ctx.createBiquadFilter();
      this.wallWindFilter.type = 'lowpass';
      this.wallWindFilter.Q.value = 1.6;

      this.wallWindGain = this.ctx.createGain();
      this.wallWindGain.gain.value = 0;

      const hasPanner = typeof this.ctx.createStereoPanner === 'function';
      if (hasPanner) {
        this.steerWindPanner = this.ctx.createStereoPanner();
        this.steerWindPanner.pan.value = 0;
        this.steerWindPanner.connect(this.sfxBus);

        this.wallWindPanner = this.ctx.createStereoPanner();
        this.wallWindPanner.pan.value = 0;
        this.wallWindPanner.connect(this.sfxBus);

        this.nearbyWindPanner = this.ctx.createStereoPanner();
        this.nearbyWindPanner.pan.value = 0;
        this.nearbyWindPanner.connect(this.sfxBus);
      }

      const steerDest: AudioNode = this.steerWindPanner ?? this.sfxBus;
      const wallDest: AudioNode = this.wallWindPanner ?? this.sfxBus;
      const nearbyDest: AudioNode = this.nearbyWindPanner ?? this.sfxBus;

      // High-wall extra gritty/rough turbulent noise layer (soft-clipped saturation)
      this.wallHighGritFilter = this.ctx.createBiquadFilter();
      this.wallHighGritFilter.type = 'bandpass';
      this.wallHighGritFilter.Q.value = 0.75;

      const wallGritShaper = this.ctx.createWaveShaper();
      wallGritShaper.curve = createOverdriveCurve(3.6);

      this.wallHighGritGain = this.ctx.createGain();
      this.wallHighGritGain.gain.value = 0;

      this.windSource.connect(this.wallHighGritFilter);
      this.wallHighGritFilter.connect(wallGritShaper);
      wallGritShaper.connect(this.wallHighGritGain);
      this.wallHighGritGain.connect(wallDest);

      this.windSource.connect(this.windLowFilter);
      this.windLowFilter.connect(this.windLowGain);
      this.windLowGain.connect(this.sfxBus);

      this.windSource.connect(this.windCutFilter);
      this.windCutFilter.connect(this.windCutGain);
      this.windCutGain.connect(this.sfxBus);

      this.windSource.connect(this.steerWindFilter);
      this.steerWindFilter.connect(this.steerWindGain);
      this.steerWindGain.connect(steerDest);

      // Dedicated higher-band SF anti-gravity flutter layer (keeps base wind untouched while lifting LFO effect higher)
      this.steerFlutterFilter = this.ctx.createBiquadFilter();
      this.steerFlutterFilter.type = 'bandpass';
      this.steerFlutterFilter.Q.value = 2.0;

      this.steerFlutterGain = this.ctx.createGain();
      this.steerFlutterGain.gain.value = 0;

      this.windSource.connect(this.steerFlutterFilter);
      this.steerFlutterFilter.connect(this.steerFlutterGain);
      this.steerFlutterGain.connect(steerDest);

      this.steerLfo = this.ctx.createOscillator();
      this.steerLfo.type = 'sine';
      this.steerLfo.frequency.value = 18;
      this.steerLfoDepth = this.ctx.createGain();
      this.steerLfoDepth.gain.value = 0;
      this.steerLfo.connect(this.steerLfoDepth);
      this.steerLfoDepth.connect(this.steerFlutterFilter.frequency);
      this.steerLfo.start();

      this.windSource.connect(this.nearbyWindFilter);
      this.nearbyWindFilter.connect(this.nearbyWindGain);
      this.nearbyWindGain.connect(nearbyDest);

      this.nearbyHighOsc = this.ctx.createOscillator();
      this.nearbyHighOsc.setPeriodicWave(this.waves.turbineCore);
      this.nearbyHighOsc.frequency.value = 180;

      this.nearbyHighFilter = this.ctx.createBiquadFilter();
      this.nearbyHighFilter.type = 'bandpass'; // 角を取りたい場合は 'lowpass' もおすすめ
      this.nearbyHighFilter.Q.value = 1.8;

      this.nearbyHighGain = this.ctx.createGain();
      this.nearbyHighGain.gain.value = 0;

      this.nearbyHighOsc.connect(this.nearbyHighFilter);
      this.nearbyHighFilter.connect(this.nearbyHighGain);
      this.nearbyHighGain.connect(nearbyDest);
      this.nearbyHighOsc.start();    

      this.windSource.connect(this.wallWindFilter);
      this.wallWindFilter.connect(this.wallWindGain);
      this.wallWindGain.connect(wallDest);

      this.windSource.start();

      this.engineCoreOsc = this.ctx.createOscillator();
      this.engineCoreOsc.setPeriodicWave(this.waves.turbineCore);

      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'sine';

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.Q.value = 1.4;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineLfo = this.ctx.createOscillator();
      this.engineLfo.type = 'sine';
      this.engineLfo.frequency.value = 12;
      this.engineLfoGain = this.ctx.createGain();
      this.engineLfoGain.gain.value = 0.008;
      this.engineLfo.connect(this.engineLfoGain);
      this.engineLfoGain.connect(this.engineGain.gain);

      const subMix = this.ctx.createGain();
      subMix.gain.value = 0.65;

      this.engineCoreOsc.connect(this.engineFilter);
      this.engineSubOsc.connect(subMix);
      subMix.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.sfxBus);

      this.engineCoreOsc.start();
      this.engineSubOsc.start();
      this.engineLfo.start();
    }

    const clamped = Math.max(0, Math.min(1.5, speedRatio));
    const speedSq = Math.min(1.8, clamped * clamped);
    const boostMul = isBoosting ? 1.2 : 1.0;
    const airMul = isAirborne ? 1.08 : 1.0;

    const windLowFreq = (180 + clamped * 680) * (isBoosting ? 1.55 : 1.0);
    const windCutFreq = (650 + clamped * 2100) * (isBoosting ? 1.45 : 1.0) * (isAirborne ? 1.15 : 1.0);
    const windLowVol = (0.04 + speedSq * 0.14) * (isBoosting ? 1.45 : 1.0);
    const windCutVol = (0.015 + speedSq * 0.13) * (isBoosting ? 1.75 : 1.0) * (isAirborne ? 1.2 : 1.0);

    this.windLowFilter!.frequency.setTargetAtTime(windLowFreq, now, 0.05);
    this.windCutFilter!.frequency.setTargetAtTime(windCutFreq, now, 0.05);
    this.windLowGain!.gain.setTargetAtTime(windLowVol, now, 0.06);
    this.windCutGain!.gain.setTargetAtTime(windCutVol, now, 0.06);

    const baseFreq = (62 + clamped * 112) * boostMul * airMul;
    this.engineCoreOsc!.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineSubOsc!.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.04);
    this.engineLfo!.frequency.setTargetAtTime(10 + clamped * 16, now, 0.08);
    this.engineFilter!.frequency.setTargetAtTime((200 + clamped * 520) * (isBoosting ? 1.5 : 1.0), now, 0.05);
    this.engineGain!.gain.setTargetAtTime(0.036 + clamped * 0.022 + (isBoosting ? 0.018 : 0), now, 0.06);

    // Dynamic aerodynamic & proximity wind layers (max levels boosted to match wall-impact presence)
    const dt =
      this.lastEngineUpdateTime > 0
        ? Math.max(0.001, Math.min(0.1, now - this.lastEngineUpdateTime))
        : 1 / 60;
    this.lastEngineUpdateTime = now;

    const speedGate = Math.max(0, Math.min(1, clamped * 1.15));
    const steerTarget = Math.max(0, Math.min(1, extras?.steerAmount ?? 0));
    // Asymmetric follower: smooth ~1.0s rise (tau=0.36s -> ~94% in 1s), swift release (tau=0.075s)
    const steerTau = steerTarget > this.steerWindEnv ? 0.36 : 0.075;
    this.steerWindEnv += (steerTarget - this.steerWindEnv) * (1 - Math.exp(-dt / steerTau));
    const steerCurve = Math.pow(Math.max(0, Math.min(1, this.steerWindEnv)), 1.05);
    const steerFreq = (180 + clamped * 220) + steerCurve * 2400;
    const steerVol = steerCurve * speedGate * 0.46;
    const flutterFreq = (1450 + clamped * 750) + steerCurve * 3500; // Higher-band SF flutter layer (~2.2..4.3 kHz)
    const flutterVol = steerCurve * speedGate * 0.34;
    const steerLfoHz = 18 + steerCurve * 12; // 18..30 Hz anti-gravity flutter
    const steerLfoMod = steerCurve * 440; // +/-440 Hz high-band filter flutter at full bank
    const steerPan = Math.max(-0.75, Math.min(0.75, extras?.steerPan ?? 0));
    this.steerWindFilter!.frequency.setTargetAtTime(steerFreq, now, 0.025);
    this.steerWindGain!.gain.setTargetAtTime(steerVol, now, 0.03);
    this.steerFlutterFilter?.frequency.setTargetAtTime(flutterFreq, now, 0.025);
    this.steerFlutterGain?.gain.setTargetAtTime(flutterVol, now, 0.03);
    this.steerLfo?.frequency.setTargetAtTime(steerLfoHz, now, 0.04);
    this.steerLfoDepth?.gain.setTargetAtTime(steerLfoMod, now, 0.04);
    this.steerWindPanner?.pan.setTargetAtTime(steerPan, now, 0.04);

    const nearbyInt = Math.max(0, Math.min(1, extras?.nearbyWindIntensity ?? 0));
    const nearbyRel = Math.max(0, Math.min(1, extras?.nearbyRelSpeed ?? 0));
    const nearbyPan = Math.max(-1, Math.min(1, extras?.nearbyPan ?? 0));
    const nearbyFreq = 260 + nearbyRel * 640;
    const nearbyVol = nearbyInt * 1.25; // 低〜中域の音量
    const nearbyHighFreq = 1200 + nearbyRel * 1400; // 高域の高さ（1200〜2600Hz）
    const nearbyHighVol = nearbyInt * 0.85;         // 高域の混ざり具合
    const nearbyOscFreq = 110 + nearbyRel * 100;    // 音程（110〜210Hz）
    this.nearbyWindFilter!.frequency.setTargetAtTime(nearbyFreq, now, 0.05);
    this.nearbyWindGain!.gain.setTargetAtTime(nearbyVol, now, 0.06);
    this.nearbyHighFilter?.frequency.setTargetAtTime(nearbyHighFreq, now, 0.04);
    this.nearbyHighGain?.gain.setTargetAtTime(nearbyHighVol, now, 0.05);
    this.nearbyWindPanner?.pan.setTargetAtTime(nearbyPan, now, 0.045);
    this.nearbyHighOsc?.frequency.setTargetAtTime(nearbyOscFreq, now, 0.04);
    this.nearbyHighFilter?.frequency.setTargetAtTime(nearbyHighFreq, now, 0.04);
    this.nearbyHighGain?.gain.setTargetAtTime(nearbyHighVol, now, 0.05);

    const wallProx = Math.max(0, Math.min(1, extras?.wallProximity ?? 0));
    const wallIsHigh = Boolean(extras?.wallIsHigh);
    const wallPan = Math.max(-1, Math.min(1, extras?.wallPan ?? 0));
    // High wall: deeper muffled resonance + slightly louder volume + rough gritty turbulence
    // Low wall: lighter, slightly higher band with more restrained volume
    const wallFreq = wallIsHigh ? 120 + wallProx * 105 : 220 + wallProx * 170;
    const wallQ = wallIsHigh ? 2.3 : 1.0;
    const wallVol = wallProx * speedGate * (wallIsHigh ? 1.25 : 0.56);
    const gritFreq = 340 + wallProx * 300;
    const gritVol = wallIsHigh ? wallProx * speedGate * 0.34 : 0;

    this.wallWindFilter!.frequency.setTargetAtTime(wallFreq, now, 0.055);
    this.wallWindFilter!.Q.setTargetAtTime(wallQ, now, 0.06);
    this.wallWindGain!.gain.setTargetAtTime(wallVol, now, 0.085);
    this.wallHighGritFilter?.frequency.setTargetAtTime(gritFreq, now, 0.055);
    this.wallHighGritGain?.gain.setTargetAtTime(gritVol, now, 0.085);
    this.wallWindPanner?.pan.setTargetAtTime(wallPan, now, 0.05);
  }

  // =========================================================================
  // Multi-Track BGM Control (Title, Result, and All 6 Courses)
  // =========================================================================

  public playBgm(trackId: BgmTrackId, delayMs = 0): void {
    this.clearBgmDelay();
    if (delayMs > 0) {
      this.bgm.stop();
      this.bgmDelayTimer = window.setTimeout(() => {
        this.bgmDelayTimer = null;
        this.playBgm(trackId, 0);
      }, delayMs);
      return;
    }

    if (!this.ctx || !this.bgmDryBus || !this.bgmEchoSend || !this.leadDriveIn || !this.waves || this.ctx.state !== 'running') {
      this.pendingBgmTrack = trackId;
      return;
    }

    this.pendingBgmTrack = null;
    this.bgm.start(
      trackId,
      this.ctx,
      this.bgmDryBus,
      this.bgmEchoSend,
      this.leadDriveIn,
      this.waves,
      this.bank
    );
  }

  public startRaceBgm(courseId?: string): void {
    this.playBgm(resolveCourseBgmId(courseId ?? 'orbital-ring'));
  }

  public stopBgm(): void {
    this.clearBgmDelay();
    this.pendingBgmTrack = null;
    this.bgm.stop();
  }

  public stopRaceBgm(): void {
    this.stopBgm();
    this.updateEngine(0, false);
  }

  private clearBgmDelay(): void {
    if (this.bgmDelayTimer !== null) {
      window.clearTimeout(this.bgmDelayTimer);
      this.bgmDelayTimer = null;
    }
  }

  // =========================================================================
  // Internal Playback Helpers
  // =========================================================================

  private canPlay(): boolean {
    return Boolean(this.ctx && this.sfxBus && !this.muted);
  }

  private playBuffer(
    buffer: AudioBuffer,
    volume: number,
    playbackRate: number,
    pan = 0
  ): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = playbackRate;

    const gain = ctx.createGain();
    gain.gain.value = volume;

    src.connect(gain);
    if (Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      gain.connect(panner);
      panner.connect(this.sfxBus!);
    } else {
      gain.connect(this.sfxBus!);
    }
    src.start(ctx.currentTime);
  }

  private playInstantFallbackBeep(freq: number, dur: number, vol: number): void {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }
}
