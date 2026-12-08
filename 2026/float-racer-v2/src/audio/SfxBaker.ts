import {
  createOverdriveCurve,
  createPinkNoiseBuffer,
  createSfcWaveSet,
  createWhiteNoiseBuffer,
  SfcWaveSet,
} from './SfcWavetables';

/**
 * Pre-rendered stereo/mono AudioBuffers baked asynchronously via OfflineAudioContext.
 *
 * Benefits:
 * - Zero real-time ConvolverNode CPU overhead: all ~2.0-2.4s lush stereo hall reverbs
 *   for UI / Countdown / Lap / Finish SFX are baked straight into memory (~5-6 MB total).
 * - Realistic physical SFX (modal metallic impacts, aerodynamic air blasts, pneumatic landing,
 *   afterburner roar) and 16-bit PCM-style drums are pre-baked so playback is just a
 *   single ultra-lightweight AudioBufferSourceNode.
 */
export interface BakedAudioBank {
  // Non-physical SFX (crisp attack + multi-voice SFC harmonics + ~2s lush stereo hall reverb)
  uiClick: AudioBuffer;
  uiConfirm: AudioBuffer;
  countdownBeep: AudioBuffer;
  countdownGo: AudioBuffer;
  lapChime: AudioBuffer;
  finalLapChime: AudioBuffer;
  finishFanfare: AudioBuffer;
  firstPlaceJingle: AudioBuffer;

  // 16-bit PCM-style Drums for BGM
  drumKick: AudioBuffer;
  drumSnare: AudioBuffer;
  drumHatClosed: AudioBuffer;
  drumHatOpen: AudioBuffer;
  drumCrash: AudioBuffer;
  drumClap: AudioBuffer;
  drumTomHigh: AudioBuffer;
  drumTomLow: AudioBuffer;

  // Realistic Physical SFX (modal resonances + shaped air/impact noise + soft saturation)
  tackleBlast: AudioBuffer;
  wallImpact: AudioBuffer;
  machineImpact: AudioBuffer;
  hardLanding: AudioBuffer;
  boostIgnition: AudioBuffer;
  padBoost: AudioBuffer;
  rivalBoost: AudioBuffer;
}

const BAKE_SAMPLE_RATE = 44100;

function createHallImpulse(ctx: BaseAudioContext, durationSec: number, decayPower: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * durationSec);
  const buffer = ctx.createBuffer(2, length, rate);
  const preDelay = Math.floor(rate * 0.014); // 14ms pre-delay keeps attack razor-sharp

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    // Subtle early reflections (SFC/arcade hall spaciousness)
    const earlyTaps = ch === 0 ? [0.022, 0.041, 0.068] : [0.026, 0.049, 0.075];
    for (const tapSec of earlyTaps) {
      const idx = Math.floor(rate * tapSec);
      if (idx < length) {
        data[idx] += (ch === 0 ? 0.35 : -0.35);
      }
    }
    for (let i = preDelay; i < length; i++) {
      const t = (i - preDelay) / (length - preDelay);
      const env = Math.pow(1 - t, decayPower);
      data[i] += (Math.random() * 2 - 1) * env * 0.65;
    }
  }
  return buffer;
}

/**
 * Helper to render a non-physical SFX through a lush 2.2s stereo hall reverb + subtle stereo delay.
 */
async function renderReverbSfx(
  totalDurationSec: number,
  reverbDurSec: number,
  reverbWet: number,
  buildVoices: (
    ctx: OfflineAudioContext,
    waves: SfcWaveSet,
    whiteNoise: AudioBuffer,
    dryBus: AudioNode,
    wetSend: AudioNode
  ) => void
): Promise<AudioBuffer> {
  const frames = Math.ceil(totalDurationSec * BAKE_SAMPLE_RATE);
  const ctx = new OfflineAudioContext(2, frames, BAKE_SAMPLE_RATE);
  const waves = createSfcWaveSet(ctx);
  const whiteNoise = createWhiteNoiseBuffer(ctx, 0.1);

  const dryBus = ctx.createGain();
  dryBus.gain.value = 1.0;
  dryBus.connect(ctx.destination);

  const wetSend = ctx.createGain();
  wetSend.gain.value = reverbWet;

  const convolver = ctx.createConvolver();
  convolver.buffer = createHallImpulse(ctx, reverbDurSec, 2.15);

  const wetFilter = ctx.createBiquadFilter();
  wetFilter.type = 'lowpass';
  wetFilter.frequency.value = 6200;

  wetSend.connect(convolver);
  convolver.connect(wetFilter);
  wetFilter.connect(ctx.destination);

  buildVoices(ctx, waves, whiteNoise, dryBus, wetSend);
  return ctx.startRendering();
}

/**
 * Plays a razor-crisp multi-voice SFC tone into dry + reverb buses (1.5ms attack + micro-click).
 */
function scheduleCrispSfcChord(
  ctx: OfflineAudioContext,
  whiteNoise: AudioBuffer,
  dryBus: AudioNode,
  wetSend: AudioNode,
  startTime: number,
  durationSec: number,
  voices: Array<{ freq: number; wave: PeriodicWave; gain: number; detune?: number; pan?: number }>,
  reverbSendLevel = 0.85,
  addClick = true
): void {
  const sum = ctx.createGain();
  sum.gain.setValueAtTime(0.0001, startTime);
  sum.gain.linearRampToValueAtTime(1.0, startTime + 0.0015);
  sum.gain.setValueAtTime(0.92, startTime + Math.min(0.025, durationSec * 0.35));
  sum.gain.exponentialRampToValueAtTime(0.0008, startTime + durationSec);

  sum.connect(dryBus);

  const rev = ctx.createGain();
  rev.gain.value = reverbSendLevel;
  sum.connect(rev);
  rev.connect(wetSend);

  for (const v of voices) {
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(v.wave);
    osc.frequency.setValueAtTime(v.freq, startTime);
    if (v.detune) osc.detune.setValueAtTime(v.detune, startTime);

    const g = ctx.createGain();
    g.gain.value = v.gain;

    if (v.pan !== undefined && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = v.pan;
      osc.connect(g);
      g.connect(panner);
      panner.connect(sum);
    } else {
      osc.connect(g);
      g.connect(sum);
    }

    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  }

  if (addClick) {
    const click = ctx.createBufferSource();
    click.buffer = whiteNoise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(4800, startTime);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.14, startTime);
    cg.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.01);
    click.connect(hp);
    hp.connect(cg);
    cg.connect(dryBus);
    click.start(startTime);
    click.stop(startTime + 0.014);
  }
}

// =========================================================================
// 1. Non-Physical SFX Bakers (~2.0s - 2.6s lush stereo hall reverb tails)
// =========================================================================

async function bakeUiClick(): Promise<AudioBuffer> {
  return renderReverbSfx(1.9, 1.8, 0.58, (ctx, waves, noise, dry, wet) => {
    scheduleCrispSfcChord(ctx, noise, dry, wet, 0.002, 0.075, [
      { freq: 1046.5, wave: waves.crystalBell, gain: 0.22, pan: -0.25 },
      { freq: 1567.98, wave: waves.synthBrass, gain: 0.16, detune: 5, pan: 0.25 },
      { freq: 2093.0, wave: waves.crystalBell, gain: 0.1, detune: -4 },
    ], 0.9, true);
  });
}

async function bakeUiConfirm(): Promise<AudioBuffer> {
  return renderReverbSfx(2.2, 2.1, 0.68, (ctx, waves, noise, dry, wet) => {
    // Step 1: Bright C6 + G6
    scheduleCrispSfcChord(ctx, noise, dry, wet, 0.002, 0.085, [
      { freq: 1046.5, wave: waves.synthBrass, gain: 0.19, pan: -0.3 },
      { freq: 1567.98, wave: waves.crystalBell, gain: 0.18, pan: 0.3 },
    ], 0.75, true);
    // Step 2: Shimmery E6 + B6 + C7 resolve
    scheduleCrispSfcChord(ctx, noise, dry, wet, 0.062, 0.24, [
      { freq: 1318.51, wave: waves.synthBrass, gain: 0.18, detune: -6, pan: -0.35 },
      { freq: 1975.53, wave: waves.crystalBell, gain: 0.16, detune: 6, pan: 0.35 },
      { freq: 2093.0, wave: waves.crystalBell, gain: 0.14 },
    ], 1.0, true);
  });
}

async function bakeCountdownBeep(): Promise<AudioBuffer> {
  return renderReverbSfx(2.1, 2.0, 0.65, (ctx, waves, noise, dry, wet) => {
    scheduleCrispSfcChord(ctx, noise, dry, wet, 0.002, 0.17, [
      { freq: 440, wave: waves.synthBrass, gain: 0.22, detune: -5, pan: -0.2 },
      { freq: 659.25, wave: waves.crystalBell, gain: 0.17, pan: 0.2 },
      { freq: 880, wave: waves.synthBrass, gain: 0.15, detune: 6 },
    ], 0.95, true);
  });
}

async function bakeCountdownGo(): Promise<AudioBuffer> {
  return renderReverbSfx(2.5, 2.3, 0.76, (ctx, waves, noise, dry, wet) => {
    scheduleCrispSfcChord(ctx, noise, dry, wet, 0.002, 0.44, [
      { freq: 440, wave: waves.synthBrass, gain: 0.18, detune: -6, pan: -0.35 },
      { freq: 880, wave: waves.synthBrass, gain: 0.21, detune: 6, pan: 0.35 },
      { freq: 1108.73, wave: waves.crystalBell, gain: 0.19, pan: -0.2 },
      { freq: 1318.51, wave: waves.crystalBell, gain: 0.18, pan: 0.2 },
      { freq: 1760, wave: waves.crystalBell, gain: 0.11 },
    ], 1.0, true);
  });
}

async function bakeLapChime(): Promise<AudioBuffer> {
  return renderReverbSfx(2.3, 2.1, 0.7, (ctx, waves, noise, dry, wet) => {
    const freqs = [659.25, 830.61, 987.77]; // E5 -> G#5 -> B5
    freqs.forEach((f, idx) => {
      const isLast = idx === freqs.length - 1;
      scheduleCrispSfcChord(ctx, noise, dry, wet, 0.002 + idx * 0.07, isLast ? 0.3 : 0.09, [
        { freq: f, wave: waves.synthBrass, gain: 0.18, detune: -5, pan: -0.25 },
        { freq: f * 2, wave: waves.crystalBell, gain: 0.14, detune: 5, pan: 0.25 },
      ], isLast ? 1.0 : 0.65, true);
    });
  });
}

async function bakeFinalLapChime(): Promise<AudioBuffer> {
  return renderReverbSfx(2.5, 2.2, 0.74, (ctx, waves, noise, dry, wet) => {
    const freqs = [659.25, 880, 987.77, 1318.51]; // E5 -> A5 -> B5 -> E6
    freqs.forEach((f, idx) => {
      const isLast = idx === freqs.length - 1;
      scheduleCrispSfcChord(ctx, noise, dry, wet, 0.002 + idx * 0.065, isLast ? 0.38 : 0.085, [
        { freq: f, wave: waves.synthBrass, gain: 0.19, detune: -6, pan: -0.3 },
        { freq: f * 1.5, wave: waves.crystalBell, gain: 0.11, pan: 0.3 },
        { freq: f * 2, wave: waves.crystalBell, gain: 0.13 },
      ], isLast ? 1.0 : 0.65, true);
    });
  });
}

async function bakeFinishFanfare(): Promise<AudioBuffer> {
  return renderReverbSfx(2.9, 2.4, 0.78, (ctx, waves, noise, dry, wet) => {
    const steps: Array<{ t: number; freqs: number[]; dur: number }> = [
      { t: 0.002, freqs: [587.33, 880], dur: 0.095 },
      { t: 0.095, freqs: [659.25, 987.77], dur: 0.095 },
      { t: 0.188, freqs: [783.99, 1174.66], dur: 0.095 },
      { t: 0.28, freqs: [880, 1108.73, 1318.51, 1760], dur: 0.65 },
    ];
    for (const s of steps) {
      const isChord = s.freqs.length > 2;
      scheduleCrispSfcChord(
        ctx,
        noise,
        dry,
        wet,
        s.t,
        s.dur,
        s.freqs.map((f, i) => ({
          freq: f,
          wave: i % 2 === 0 ? waves.synthBrass : waves.crystalBell,
          gain: isChord ? 0.15 : 0.18,
          detune: i % 2 === 0 ? -5 : 5,
          pan: i % 2 === 0 ? -0.3 : 0.3,
        })),
        isChord ? 1.0 : 0.65,
        true
      );
    }
  });
}

/**
 * Sparkling celebratory 1st-Place Champion Jingle (~3.2s with lush stereo hall reverb).
 * Bright ascending brass + crystal bell fanfare resolving in a radiant C-major9 chord.
 */
async function bakeFirstPlaceJingle(): Promise<AudioBuffer> {
  return renderReverbSfx(3.3, 2.5, 0.82, (ctx, waves, noise, dry, wet) => {
    const seq: Array<{ t: number; freqs: number[]; dur: number }> = [
      { t: 0.002, freqs: [523.25, 783.99], dur: 0.1 },                // C5 + G5
      { t: 0.105, freqs: [659.25, 1046.5], dur: 0.1 },                // E5 + C6
      { t: 0.21, freqs: [783.99, 1318.51], dur: 0.1 },                // G5 + E6
      { t: 0.315, freqs: [1046.5, 1567.98], dur: 0.13 },              // C6 + G6
      { t: 0.45, freqs: [987.77, 1479.98], dur: 0.11 },               // B5 + F#6 (bright lift!)
      { t: 0.56, freqs: [1046.5, 1318.51, 1567.98, 2093.0, 2349.32], dur: 0.92 }, // Radiant Cmaj9!
    ];
    for (const s of seq) {
      const isFinal = s.freqs.length >= 4;
      scheduleCrispSfcChord(
        ctx,
        noise,
        dry,
        wet,
        s.t,
        s.dur,
        s.freqs.map((f, i) => ({
          freq: f,
          wave: i % 2 === 0 ? waves.crystalBell : waves.synthBrass,
          gain: isFinal ? 0.14 : 0.16,
          detune: i % 2 === 0 ? -5 : 5,
          pan: ((i % 3) - 1) * 0.35,
        })),
        isFinal ? 1.0 : 0.72,
        true
      );
    }
  });
}

// =========================================================================
// 2. 16-bit PCM-Style Drums (Pre-baked for near-zero runtime BGM CPU)
// =========================================================================

async function bakeDrumKick(): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.ceil(0.22 * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const noise = createWhiteNoiseBuffer(ctx, 0.03);

  const shaper = ctx.createWaveShaper();
  shaper.curve = createOverdriveCurve(1.8);
  shaper.connect(ctx.destination);

  // Punchy sub sweep
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(165, 0);
  osc.frequency.exponentialRampToValueAtTime(48, 0.065);
  osc.frequency.exponentialRampToValueAtTime(36, 0.18);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.95, 0);
  gain.gain.exponentialRampToValueAtTime(0.001, 0.19);
  osc.connect(gain);
  gain.connect(shaper);
  osc.start(0);
  osc.stop(0.2);

  // Beater click transient (authentic 16-bit rock kick attack)
  const click = ctx.createBufferSource();
  click.buffer = noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2800;
  bp.Q.value = 1.2;
  const cg = ctx.createGain();
  cg.gain.setValueAtTime(0.38, 0);
  cg.gain.exponentialRampToValueAtTime(0.001, 0.016);
  click.connect(bp);
  bp.connect(cg);
  cg.connect(shaper);
  click.start(0);
  click.stop(0.02);

  return ctx.startRendering();
}

async function bakeDrumSnare(): Promise<AudioBuffer> {
  // 16-bit gated-reverb rock snare
  const ctx = new OfflineAudioContext(2, Math.ceil(0.26 * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const noise = createWhiteNoiseBuffer(ctx, 0.24);

  const dry = ctx.createGain();
  dry.gain.value = 0.85;
  dry.connect(ctx.destination);

  // Short dense gated plate room
  const conv = ctx.createConvolver();
  conv.buffer = createHallImpulse(ctx, 0.22, 1.4);
  const wetGain = ctx.createGain();
  wetGain.gain.setValueAtTime(0.42, 0);
  wetGain.gain.setValueAtTime(0.36, 0.11);
  wetGain.gain.exponentialRampToValueAtTime(0.001, 0.22); // Gated cut!
  conv.connect(wetGain);
  wetGain.connect(ctx.destination);

  // Snare shell body
  const body = ctx.createOscillator();
  body.type = 'triangle';
  body.frequency.setValueAtTime(225, 0);
  body.frequency.exponentialRampToValueAtTime(125, 0.07);
  const bg = ctx.createGain();
  bg.gain.setValueAtTime(0.52, 0);
  bg.gain.exponentialRampToValueAtTime(0.001, 0.095);
  body.connect(bg);
  bg.connect(dry);
  bg.connect(conv);
  body.start(0);
  body.stop(0.11);

  // Crisp snare wire noise
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2600;
  bp.Q.value = 0.75;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.55, 0);
  ng.gain.exponentialRampToValueAtTime(0.001, 0.15);
  src.connect(bp);
  bp.connect(ng);
  ng.connect(dry);
  ng.connect(conv);
  src.start(0);
  src.stop(0.17);

  return ctx.startRendering();
}

async function bakeDrumHat(open: boolean): Promise<AudioBuffer> {
  const dur = open ? 0.24 : 0.055;
  const ctx = new OfflineAudioContext(1, Math.ceil((dur + 0.02) * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const noise = createWhiteNoiseBuffer(ctx, dur + 0.01);

  const src = ctx.createBufferSource();
  src.buffer = noise;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 7200;

  const ng = ctx.createGain();
  ng.gain.setValueAtTime(open ? 0.36 : 0.32, 0);
  ng.gain.exponentialRampToValueAtTime(0.001, dur);
  src.connect(hp);
  hp.connect(ng);
  ng.connect(ctx.destination);
  src.start(0);
  src.stop(dur + 0.01);

  // Subtle metallic FM ring (16-bit cymbal sheen)
  const metalFreqs = [3220, 4870, 6410];
  for (const f of metalFreqs) {
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = f;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(0.045, 0);
    mg.gain.exponentialRampToValueAtTime(0.0005, dur * 0.8);
    osc.connect(mg);
    mg.connect(hp);
    osc.start(0);
    osc.stop(dur);
  }

  return ctx.startRendering();
}

async function bakeDrumCrash(): Promise<AudioBuffer> {
  const dur = 1.45;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const noise = createPinkNoiseBuffer(ctx, dur, true);

  const src = ctx.createBufferSource();
  src.buffer = noise;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 3800;

  const peak = ctx.createBiquadFilter();
  peak.type = 'peaking';
  peak.frequency.value = 8200;
  peak.gain.value = 6;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, 0);
  gain.gain.linearRampToValueAtTime(0.45, 0.006);
  gain.gain.exponentialRampToValueAtTime(0.001, dur - 0.02);

  src.connect(hp);
  hp.connect(peak);
  peak.connect(gain);
  gain.connect(ctx.destination);
  src.start(0);
  src.stop(dur);

  // Metallic shimmer harmonics
  const freqs = [1480, 2190, 3110, 4420, 5890];
  for (const f of freqs) {
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = f;
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.032, 0);
    og.gain.exponentialRampToValueAtTime(0.0004, dur * 0.75);
    osc.connect(og);
    og.connect(hp);
    osc.start(0);
    osc.stop(dur * 0.8);
  }

  return ctx.startRendering();
}

async function bakeDrumClap(): Promise<AudioBuffer> {
  const dur = 0.22;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const white = createWhiteNoiseBuffer(ctx, dur);

  // Classic 3-burst staggered 909/arcade handclap + short hall tail
  const offsets = [0.0, 0.011, 0.022];
  for (let i = 0; i < offsets.length; i++) {
    const src = ctx.createBufferSource();
    src.buffer = white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1450;
    bp.Q.value = 1.4;

    const g = ctx.createGain();
    const t = offsets[i];
    const tail = i === offsets.length - 1 ? 0.16 : 0.022;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(i === 2 ? 0.58 : 0.42, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, t + tail);

    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(t);
    src.stop(t + tail + 0.01);
  }

  return ctx.startRendering();
}

async function bakeDrumTom(high: boolean): Promise<AudioBuffer> {
  const dur = high ? 0.24 : 0.34;
  const ctx = new OfflineAudioContext(1, Math.ceil(dur * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const noise = createWhiteNoiseBuffer(ctx, 0.04);

  const shaper = ctx.createWaveShaper();
  shaper.curve = createOverdriveCurve(1.6);
  shaper.connect(ctx.destination);

  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  const fStart = high ? 255 : 152;
  const fEnd = high ? 132 : 76;
  osc.frequency.setValueAtTime(fStart, 0);
  osc.frequency.exponentialRampToValueAtTime(fEnd, dur * 0.72);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, 0);
  gain.gain.linearRampToValueAtTime(0.88, 0.002);
  gain.gain.exponentialRampToValueAtTime(0.001, dur - 0.01);

  osc.connect(gain);
  gain.connect(shaper);
  osc.start(0);
  osc.stop(dur);

  // Skin slap transient
  const slap = ctx.createBufferSource();
  slap.buffer = noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = high ? 1600 : 950;
  bp.Q.value = 1.2;
  const sg = ctx.createGain();
  sg.gain.setValueAtTime(0.32, 0);
  sg.gain.exponentialRampToValueAtTime(0.001, 0.025);
  slap.connect(bp);
  bp.connect(sg);
  sg.connect(shaper);
  slap.start(0);
  slap.stop(0.03);

  return ctx.startRendering();
}

// =========================================================================
// 3. Realistic Physical SFX (Modal Resonances + Shaped Noise + Saturation)
// =========================================================================

/**
 * Lateral flick-tackle: weighty aerodynamic air-blast & deep compressed thruster burst.
 */
async function bakeTackleBlast(): Promise<AudioBuffer> {
  const dur = 0.44;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const pink = createPinkNoiseBuffer(ctx, dur, true);
  const shaper = ctx.createWaveShaper();
  shaper.curve = createOverdriveCurve(2.2);
  shaper.connect(ctx.destination);

  // 1. Heavy aerodynamic air-cut whoosh (fuller, longer Doppler sweep)
  const air = ctx.createBufferSource();
  air.buffer = pink;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(1450, 0);
  bp.frequency.exponentialRampToValueAtTime(210, 0.36);

  const ag = ctx.createGain();
  ag.gain.setValueAtTime(0.001, 0);
  ag.gain.linearRampToValueAtTime(1.15, 0.009);
  ag.gain.setValueAtTime(0.95, 0.09);
  ag.gain.exponentialRampToValueAtTime(0.001, 0.41);

  air.connect(bp);
  bp.connect(ag);
  ag.connect(shaper);
  air.start(0);
  air.stop(dur);

  // 2. Deep low-end compressed thruster blast
  const lowAir = ctx.createBufferSource();
  lowAir.buffer = pink;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(380, 0);
  lp.frequency.exponentialRampToValueAtTime(75, 0.28);

  const lg = ctx.createGain();
  lg.gain.setValueAtTime(1.15, 0);
  lg.gain.exponentialRampToValueAtTime(0.001, 0.3);

  lowAir.connect(lp);
  lp.connect(lg);
  lg.connect(shaper);
  lowAir.start(0);
  lowAir.stop(0.32);

  // 3. Sub-bass side-thruster kick punch
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(118, 0);
  sub.frequency.exponentialRampToValueAtTime(38, 0.16);
  const sg = ctx.createGain();
  sg.gain.setValueAtTime(0.55, 0);
  sg.gain.exponentialRampToValueAtTime(0.001, 0.19);
  sub.connect(sg);
  sg.connect(shaper);
  sub.start(0);
  sub.stop(0.21);

  return ctx.startRendering();
}

/**
 * Wall scrape / metallic guardrail impact: lower-pitched heavy body thud & long exponentially decaying grind (~0.92s).
 */
async function bakeWallImpact(): Promise<AudioBuffer> {
  const dur = 0.92;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const white = createWhiteNoiseBuffer(ctx, dur);
  const pink = createPinkNoiseBuffer(ctx, dur, true);

  const shaper = ctx.createWaveShaper();
  shaper.curve = createOverdriveCurve(2.8);
  shaper.connect(ctx.destination);

  // 1. Lower-pitched heavy guardrail structural modal resonances (appropriately deeper than before)
  const modalFreqs = [88, 172, 335, 590, 980];
  for (let i = 0; i < modalFreqs.length; i++) {
    const exciter = ctx.createBufferSource();
    exciter.buffer = white;

    const eg = ctx.createGain();
    eg.gain.setValueAtTime(0.88, 0);
    eg.gain.exponentialRampToValueAtTime(0.001, 0.095);

    const res = ctx.createBiquadFilter();
    res.type = 'bandpass';
    res.frequency.value = modalFreqs[i];
    res.Q.value = 14 + i * 3;

    const outG = ctx.createGain();
    outG.gain.value = 1.0 - i * 0.13;

    exciter.connect(eg);
    eg.connect(res);
    res.connect(outG);
    outG.connect(shaper);

    exciter.start(0);
    exciter.stop(0.11);
  }

  // 2. Long lower-mid metallic guardrail scrape with smooth exponential volume decay
  const scrape = ctx.createBufferSource();
  scrape.buffer = pink;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.85;
  bp.frequency.setValueAtTime(920, 0);
  bp.frequency.exponentialRampToValueAtTime(240, 0.86);

  const sg = ctx.createGain();
  sg.gain.setValueAtTime(0.001, 0);
  sg.gain.linearRampToValueAtTime(0.82, 0.008);
  sg.gain.exponentialRampToValueAtTime(0.001, 0.88);

  scrape.connect(bp);
  bp.connect(sg);
  sg.connect(shaper);
  scrape.start(0);
  scrape.stop(0.9);

  // 3. Heavy guardrail structural body thud (deep lowpass sweep with long decay)
  const thud = ctx.createBufferSource();
  thud.buffer = pink;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(240, 0);
  lp.frequency.exponentialRampToValueAtTime(50, 0.56);

  const tg = ctx.createGain();
  tg.gain.setValueAtTime(1.22, 0);
  tg.gain.exponentialRampToValueAtTime(0.001, 0.62);

  thud.connect(lp);
  lp.connect(tg);
  tg.connect(shaper);
  thud.start(0);
  thud.stop(0.65);

  // 4. Deep sub-bass impact weight
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(90, 0);
  sub.frequency.exponentialRampToValueAtTime(36, 0.36);
  const subG = ctx.createGain();
  subG.gain.setValueAtTime(0.62, 0);
  subG.gain.exponentialRampToValueAtTime(0.001, 0.42);
  sub.connect(subG);
  subG.connect(shaper);
  sub.start(0);
  sub.stop(0.45);

  return ctx.startRendering();
}

/**
 * Heavy machine-to-machine chassis collision (deep sub-slam + long damped metal crunch).
 */
async function bakeMachineImpact(): Promise<AudioBuffer> {
  const dur = 0.5;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const white = createWhiteNoiseBuffer(ctx, dur);
  const pink = createPinkNoiseBuffer(ctx, dur, true);

  const shaper = ctx.createWaveShaper();
  shaper.curve = createOverdriveCurve(3.4);
  shaper.connect(ctx.destination);

  // Deep chassis body slam
  const body = ctx.createBufferSource();
  body.buffer = pink;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(380, 0);
  lp.frequency.exponentialRampToValueAtTime(62, 0.28);
  const bg = ctx.createGain();
  bg.gain.setValueAtTime(1.3, 0);
  bg.gain.exponentialRampToValueAtTime(0.001, 0.34);
  body.connect(lp);
  lp.connect(bg);
  bg.connect(shaper);
  body.start(0);
  body.stop(0.36);

  // Sub impact punch
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(112, 0);
  sub.frequency.exponentialRampToValueAtTime(34, 0.2);
  const subG = ctx.createGain();
  subG.gain.setValueAtTime(0.72, 0);
  subG.gain.exponentialRampToValueAtTime(0.001, 0.24);
  sub.connect(subG);
  subG.connect(shaper);
  sub.start(0);
  sub.stop(0.26);

  // Lower-pitched heavy alloy modal resonances
  const modalFreqs = [138, 312, 685, 1380];
  for (let i = 0; i < modalFreqs.length; i++) {
    const exc = ctx.createBufferSource();
    exc.buffer = white;
    const eg = ctx.createGain();
    eg.gain.setValueAtTime(0.95, 0);
    eg.gain.exponentialRampToValueAtTime(0.001, 0.06);

    const res = ctx.createBiquadFilter();
    res.type = 'bandpass';
    res.frequency.value = modalFreqs[i];
    res.Q.value = 13 + i * 3;

    exc.connect(eg);
    eg.connect(res);
    res.connect(shaper);
    exc.start(0);
    exc.stop(0.075);
  }

  // Heavy metallic crunch tail
  const crunch = ctx.createBufferSource();
  crunch.buffer = pink;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1650, 0);
  bp.frequency.exponentialRampToValueAtTime(720, 0.38);
  bp.Q.value = 0.75;
  const cg = ctx.createGain();
  cg.gain.setValueAtTime(0.75, 0);
  cg.gain.exponentialRampToValueAtTime(0.001, 0.42);
  crunch.connect(bp);
  bp.connect(cg);
  cg.connect(shaper);
  crunch.start(0);
  crunch.stop(0.45);

  return ctx.startRendering();
}

/**
 * Hard landing: deep ground-impact shockwave + long pneumatic anti-grav damper release.
 */
async function bakeHardLanding(): Promise<AudioBuffer> {
  const dur = 0.56;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const pink = createPinkNoiseBuffer(ctx, dur, true);

  const shaper = ctx.createWaveShaper();
  shaper.curve = createOverdriveCurve(2.5);
  shaper.connect(ctx.destination);

  // Heavy sub-bass ground shockwave
  const thump = ctx.createBufferSource();
  thump.buffer = pink;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(240, 0);
  lp.frequency.exponentialRampToValueAtTime(48, 0.34);
  const tg = ctx.createGain();
  tg.gain.setValueAtTime(1.35, 0);
  tg.gain.exponentialRampToValueAtTime(0.001, 0.4);
  thump.connect(lp);
  lp.connect(tg);
  tg.connect(shaper);
  thump.start(0);
  thump.stop(0.42);

  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(98, 0);
  sub.frequency.exponentialRampToValueAtTime(28, 0.26);
  const sg = ctx.createGain();
  sg.gain.setValueAtTime(0.85, 0);
  sg.gain.exponentialRampToValueAtTime(0.001, 0.3);
  sub.connect(sg);
  sg.connect(shaper);
  sub.start(0);
  sub.stop(0.32);

  // Longer pneumatic damper compression release ("psshhhhh!")
  const hiss = ctx.createBufferSource();
  hiss.buffer = pink;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1750, 0.015);
  bp.frequency.exponentialRampToValueAtTime(520, 0.46);
  bp.Q.value = 0.95;
  const hg = ctx.createGain();
  hg.gain.setValueAtTime(0.001, 0);
  hg.gain.linearRampToValueAtTime(0.56, 0.025);
  hg.gain.exponentialRampToValueAtTime(0.001, 0.5);
  hiss.connect(bp);
  bp.connect(hg);
  hg.connect(ctx.destination);
  hiss.start(0);
  hiss.stop(0.53);

  return ctx.startRendering();
}

/**
 * Manual boost: heavy jet afterburner ignition boom + sustained SF plasma-compressor roar (~1.75s, matching 1.6s boost).
 */
async function bakeBoostIgnition(): Promise<AudioBuffer> {
  const dur = 1.75;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const pink = createPinkNoiseBuffer(ctx, dur, true);
  const white = createWhiteNoiseBuffer(ctx, dur);

  const shaper = ctx.createWaveShaper();
  shaper.curve = createOverdriveCurve(2.4);
  shaper.connect(ctx.destination);

  // 1. Heavy afterburner ignition boom & sustained low-end jet roar (second half decays 100% -> 30%)
  const boom = ctx.createBufferSource();
  boom.buffer = pink;
  const blp = ctx.createBiquadFilter();
  blp.type = 'lowpass';
  blp.Q.value = 1.05;
  blp.frequency.setValueAtTime(420, 0);
  blp.frequency.exponentialRampToValueAtTime(190, 0.75);
  blp.frequency.exponentialRampToValueAtTime(85, 1.68);
  const bg = ctx.createGain();
  bg.gain.setValueAtTime(0.001, 0);
  bg.gain.linearRampToValueAtTime(1.25, 0.025);
  bg.gain.setValueAtTime(1.2, 0.75);
  bg.gain.linearRampToValueAtTime(0.188, 1.58);
  bg.gain.exponentialRampToValueAtTime(0.001, 1.73);
  boom.connect(blp);
  blp.connect(bg);
  bg.connect(shaper);
  boom.start(0);
  boom.stop(dur);

  // 2. Deep fuselage ignition thump
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(96, 0);
  sub.frequency.exponentialRampToValueAtTime(42, 0.48);
  const subG = ctx.createGain();
  subG.gain.setValueAtTime(0.001, 0);
  subG.gain.linearRampToValueAtTime(0.46, 0.015);
  subG.gain.exponentialRampToValueAtTime(0.001, 0.56);
  sub.connect(subG);
  subG.connect(shaper);
  sub.start(0);
  sub.stop(0.6);

  // 3. Wide-band noisy jet afterburner thrust (first half full, second half 100% -> 30%)
  const jet = ctx.createBufferSource();
  jet.buffer = pink;
  const jbp = ctx.createBiquadFilter();
  jbp.type = 'bandpass';
  jbp.Q.value = 0.68;
  jbp.frequency.setValueAtTime(480, 0);
  jbp.frequency.exponentialRampToValueAtTime(2200, 0.35);
  jbp.frequency.exponentialRampToValueAtTime(1450, 1.15);
  jbp.frequency.exponentialRampToValueAtTime(820, 1.7);

  const jg = ctx.createGain();
  jg.gain.setValueAtTime(0.001, 0);
  jg.gain.linearRampToValueAtTime(1.05, 0.03);
  jg.gain.setValueAtTime(1.02, 0.75);
  jg.gain.linearRampToValueAtTime(0.158, 1.58);
  jg.gain.exponentialRampToValueAtTime(0.001, 1.73);

  jet.connect(jbp);
  jbp.connect(jg);
  jg.connect(shaper);
  jet.start(0);
  jet.stop(dur);

  // Subtle high-RPM SF plasma-compressor (rises low -> high in first half, holds pitch while second-half volume decays)
  const compCarrier = ctx.createOscillator();
  compCarrier.type = 'sawtooth';
  compCarrier.frequency.setValueAtTime(3600, 0);
  compCarrier.frequency.exponentialRampToValueAtTime(5200, 0.75);

  const compMod = ctx.createOscillator();
  compMod.type = 'sine';
  compMod.frequency.setValueAtTime(185, 0);
  compMod.frequency.exponentialRampToValueAtTime(275, 0.75);
  const compModDepth = ctx.createGain();
  compModDepth.gain.setValueAtTime(280, 0);
  compModDepth.gain.exponentialRampToValueAtTime(420, 0.75);
  compMod.connect(compModDepth);
  compModDepth.connect(compCarrier.frequency);

  const compBp = ctx.createBiquadFilter();
  compBp.type = 'bandpass';
  compBp.Q.value = 3.2;
  compBp.frequency.setValueAtTime(3800, 0);
  compBp.frequency.exponentialRampToValueAtTime(5400, 0.75);

  const compGain = ctx.createGain();
  compGain.gain.setValueAtTime(0.001, 0);
  compGain.gain.linearRampToValueAtTime(0.14, 0.03);
  compGain.gain.setValueAtTime(0.135, 0.75);
  compGain.gain.linearRampToValueAtTime(0.021, 1.58);
  compGain.gain.exponentialRampToValueAtTime(0.001, 1.73);

  compCarrier.connect(compBp);
  compBp.connect(compGain);
  compGain.connect(ctx.destination);
  compCarrier.start(0);
  compMod.start(0);
  compCarrier.stop(dur);
  compMod.stop(dur);

  // Pressurized high-RPM air-bearing hiss (rises in first half, holds pitch while second-half volume decays)
  const nozzle = ctx.createBufferSource();
  nozzle.buffer = white;
  const nbp = ctx.createBiquadFilter();
  nbp.type = 'bandpass';
  nbp.Q.value = 10;
  nbp.frequency.setValueAtTime(4000, 0);
  nbp.frequency.exponentialRampToValueAtTime(5800, 0.75);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.001, 0);
  ng.gain.linearRampToValueAtTime(0.42, 0.025);
  ng.gain.setValueAtTime(0.4, 0.75);
  ng.gain.linearRampToValueAtTime(0.063, 1.58);
  ng.gain.exponentialRampToValueAtTime(0.001, 1.73);
  nozzle.connect(nbp);
  nbp.connect(ng);
  ng.connect(ctx.destination);
  nozzle.start(0);
  nozzle.stop(dur);

  // 4. Crisp turbulent air-tear exhaust edge (second half 100% -> 30%)
  const tear = ctx.createBufferSource();
  tear.buffer = white;
  const tbp = ctx.createBiquadFilter();
  tbp.type = 'bandpass';
  tbp.Q.value = 0.85;
  tbp.frequency.setValueAtTime(900, 0);
  tbp.frequency.exponentialRampToValueAtTime(2400, 0.3);
  tbp.frequency.exponentialRampToValueAtTime(1100, 1.65);
  const tg = ctx.createGain();
  tg.gain.setValueAtTime(0.001, 0);
  tg.gain.linearRampToValueAtTime(0.28, 0.025);
  tg.gain.setValueAtTime(0.27, 0.75);
  tg.gain.linearRampToValueAtTime(0.042, 1.58);
  tg.gain.exponentialRampToValueAtTime(0.001, 1.73);
  tear.connect(tbp);
  tbp.connect(tg);
  tg.connect(ctx.destination);
  tear.start(0);
  tear.stop(dur);

  return ctx.startRendering();
}

/**
 * Track boost pad: weighty sustained high-pressure air-surge + subtle SF compressor (~1.38s, second half 100% -> 30%).
 */
async function bakePadBoost(): Promise<AudioBuffer> {
  const dur = 1.38;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const pink = createPinkNoiseBuffer(ctx, dur, true);

  const shaper = ctx.createWaveShaper();
  shaper.curve = createOverdriveCurve(2.1);
  shaper.connect(ctx.destination);

  // 1. Low-mid compressed air kick & sustained thrust (second half 100% -> 30%)
  const low = ctx.createBufferSource();
  low.buffer = pink;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(460, 0);
  lp.frequency.exponentialRampToValueAtTime(200, 0.58);
  lp.frequency.exponentialRampToValueAtTime(100, 1.32);
  const lg = ctx.createGain();
  lg.gain.setValueAtTime(0.001, 0);
  lg.gain.linearRampToValueAtTime(0.95, 0.02);
  lg.gain.setValueAtTime(0.92, 0.58);
  lg.gain.linearRampToValueAtTime(0.143, 1.24);
  lg.gain.exponentialRampToValueAtTime(0.001, 1.36);
  low.connect(lp);
  lp.connect(lg);
  lg.connect(shaper);
  low.start(0);
  low.stop(dur);

  // 2. Wide high-velocity slipstream surge (second half 100% -> 30%)
  const air = ctx.createBufferSource();
  air.buffer = pink;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.78;
  bp.frequency.setValueAtTime(750, 0);
  bp.frequency.exponentialRampToValueAtTime(2900, 0.26);
  bp.frequency.exponentialRampToValueAtTime(1750, 0.85);
  bp.frequency.exponentialRampToValueAtTime(1050, 1.34);

  const ag = ctx.createGain();
  ag.gain.setValueAtTime(0.001, 0);
  ag.gain.linearRampToValueAtTime(0.88, 0.018);
  ag.gain.setValueAtTime(0.85, 0.58);
  ag.gain.linearRampToValueAtTime(0.132, 1.24);
  ag.gain.exponentialRampToValueAtTime(0.001, 1.36);

  air.connect(bp);
  bp.connect(ag);
  ag.connect(shaper);
  air.start(0);
  air.stop(dur);

  // Subtle high-RPM SF plasma-compressor for boost pad (rises low -> high in first half, holds pitch in second half)
  const padComp = ctx.createOscillator();
  padComp.type = 'sawtooth';
  padComp.frequency.setValueAtTime(4000, 0);
  padComp.frequency.exponentialRampToValueAtTime(5700, 0.58);

  const padMod = ctx.createOscillator();
  padMod.type = 'sine';
  padMod.frequency.setValueAtTime(220, 0);
  padMod.frequency.exponentialRampToValueAtTime(320, 0.58);
  const padModDepth = ctx.createGain();
  padModDepth.gain.setValueAtTime(300, 0);
  padModDepth.gain.exponentialRampToValueAtTime(460, 0.58);
  padMod.connect(padModDepth);
  padModDepth.connect(padComp.frequency);

  const padBp = ctx.createBiquadFilter();
  padBp.type = 'bandpass';
  padBp.Q.value = 3.2;
  padBp.frequency.setValueAtTime(4200, 0);
  padBp.frequency.exponentialRampToValueAtTime(5900, 0.58);

  const padCompGain = ctx.createGain();
  padCompGain.gain.setValueAtTime(0.001, 0);
  padCompGain.gain.linearRampToValueAtTime(0.13, 0.02);
  padCompGain.gain.setValueAtTime(0.125, 0.58);
  padCompGain.gain.linearRampToValueAtTime(0.02, 1.24);
  padCompGain.gain.exponentialRampToValueAtTime(0.001, 1.36);

  padComp.connect(padBp);
  padBp.connect(padCompGain);
  padCompGain.connect(ctx.destination);
  padComp.start(0);
  padMod.start(0);
  padComp.stop(dur);
  padMod.stop(dur);

  // Pressurized air-bearing hiss (rises in first half, holds pitch while second-half volume decays)
  const padNozzle = ctx.createBufferSource();
  padNozzle.buffer = pink;
  const pnbp = ctx.createBiquadFilter();
  pnbp.type = 'bandpass';
  pnbp.Q.value = 10;
  pnbp.frequency.setValueAtTime(4400, 0);
  pnbp.frequency.exponentialRampToValueAtTime(6200, 0.58);
  const png = ctx.createGain();
  png.gain.setValueAtTime(0.001, 0);
  png.gain.linearRampToValueAtTime(0.4, 0.018);
  png.gain.setValueAtTime(0.38, 0.58);
  png.gain.linearRampToValueAtTime(0.06, 1.24);
  png.gain.exponentialRampToValueAtTime(0.001, 1.36);
  padNozzle.connect(pnbp);
  pnbp.connect(png);
  png.connect(ctx.destination);
  padNozzle.start(0);
  padNozzle.stop(dur);

  return ctx.startRendering();
}

/**
 * Nearby CPU rival boost: weighty, longer jet-aircraft fly-by roar (~1.25s)
 * with deep low-end jet thrust and wide noisy Doppler sweep.
 */
async function bakeRivalBoost(): Promise<AudioBuffer> {
  const dur = 1.25;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * BAKE_SAMPLE_RATE), BAKE_SAMPLE_RATE);
  const pink = createPinkNoiseBuffer(ctx, dur, true);
  const white = createWhiteNoiseBuffer(ctx, dur);

  const shaper = ctx.createWaveShaper();
  shaper.curve = createOverdriveCurve(2.5);
  shaper.connect(ctx.destination);

  // 1. Heavy jet-aircraft low-end thrust roar (weighty swell + long deep trail)
  const roar = ctx.createBufferSource();
  roar.buffer = pink;
  const rlp = ctx.createBiquadFilter();
  rlp.type = 'lowpass';
  rlp.Q.value = 1.1;
  rlp.frequency.setValueAtTime(340, 0);
  rlp.frequency.exponentialRampToValueAtTime(72, 1.15);

  const rg = ctx.createGain();
  rg.gain.setValueAtTime(0.001, 0);
  rg.gain.linearRampToValueAtTime(1.28, 0.1);
  rg.gain.exponentialRampToValueAtTime(0.001, 1.2);

  roar.connect(rlp);
  rlp.connect(rg);
  rg.connect(shaper);
  roar.start(0);
  roar.stop(dur);

  // 2. Deep sub-bass fuselage pressure wave
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(78, 0);
  sub.frequency.exponentialRampToValueAtTime(36, 0.72);
  const subG = ctx.createGain();
  subG.gain.setValueAtTime(0.001, 0);
  subG.gain.linearRampToValueAtTime(0.4, 0.08);
  subG.gain.exponentialRampToValueAtTime(0.001, 0.78);
  sub.connect(subG);
  subG.connect(shaper);
  sub.start(0);
  sub.stop(0.8);

  // 3. Long passing jet-wash Doppler sweep ("BA-HYUUUUU...")
  const air = ctx.createBufferSource();
  air.buffer = pink;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.65;
  bp.frequency.setValueAtTime(1150, 0);
  bp.frequency.exponentialRampToValueAtTime(220, 1.18);

  const ag = ctx.createGain();
  ag.gain.setValueAtTime(0.001, 0);
  ag.gain.linearRampToValueAtTime(1.05, 0.12);
  ag.gain.exponentialRampToValueAtTime(0.001, 1.22);

  air.connect(bp);
  bp.connect(ag);
  ag.connect(shaper);
  air.start(0);
  air.stop(dur);

  // 4. Turbulent jet exhaust rush
  const shear = ctx.createBufferSource();
  shear.buffer = white;
  const sbp = ctx.createBiquadFilter();
  sbp.type = 'bandpass';
  sbp.Q.value = 0.85;
  sbp.frequency.setValueAtTime(1300, 0);
  sbp.frequency.exponentialRampToValueAtTime(340, 1.02);
  const sg = ctx.createGain();
  sg.gain.setValueAtTime(0.001, 0);
  sg.gain.linearRampToValueAtTime(0.26, 0.08);
  sg.gain.exponentialRampToValueAtTime(0.001, 1.06);
  shear.connect(sbp);
  sbp.connect(sg);
  sg.connect(ctx.destination);
  shear.start(0);
  shear.stop(1.08);

  return ctx.startRendering();
}

/**
 * Asynchronously bakes all AudioBuffers in parallel (~50-100ms total, non-blocking).
 */
export async function bakeAllAudioBuffers(): Promise<BakedAudioBank> {
  const [
    uiClick,
    uiConfirm,
    countdownBeep,
    countdownGo,
    lapChime,
    finalLapChime,
    finishFanfare,
    firstPlaceJingle,
    drumKick,
    drumSnare,
    drumHatClosed,
    drumHatOpen,
    drumCrash,
    drumClap,
    drumTomHigh,
    drumTomLow,
    tackleBlast,
    wallImpact,
    machineImpact,
    hardLanding,
    boostIgnition,
    padBoost,
    rivalBoost,
  ] = await Promise.all([
    bakeUiClick(),
    bakeUiConfirm(),
    bakeCountdownBeep(),
    bakeCountdownGo(),
    bakeLapChime(),
    bakeFinalLapChime(),
    bakeFinishFanfare(),
    bakeFirstPlaceJingle(),
    bakeDrumKick(),
    bakeDrumSnare(),
    bakeDrumHat(false),
    bakeDrumHat(true),
    bakeDrumCrash(),
    bakeDrumClap(),
    bakeDrumTom(true),
    bakeDrumTom(false),
    bakeTackleBlast(),
    bakeWallImpact(),
    bakeMachineImpact(),
    bakeHardLanding(),
    bakeBoostIgnition(),
    bakePadBoost(),
    bakeRivalBoost(),
  ]);

  return {
    uiClick,
    uiConfirm,
    countdownBeep,
    countdownGo,
    lapChime,
    finalLapChime,
    finishFanfare,
    firstPlaceJingle,
    drumKick,
    drumSnare,
    drumHatClosed,
    drumHatOpen,
    drumCrash,
    drumClap,
    drumTomHigh,
    drumTomLow,
    tackleBlast,
    wallImpact,
    machineImpact,
    hardLanding,
    boostIgnition,
    padBoost,
    rivalBoost,
  };
}
