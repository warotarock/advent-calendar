/**
 * SNES-style harmonic wavetables (PeriodicWave) and waveshaper curves.
 * Creating PeriodicWaves once at startup has zero extra runtime CPU cost compared
 * to basic OscillatorNode waveforms while delivering a rich, varied 16-bit instrument palette.
 */

export interface SfcWaveSet {
  overdriveLead: PeriodicWave;
  synthBrass: PeriodicWave;
  electricBass: PeriodicWave;
  crystalBell: PeriodicWave;
  frostBell: PeriodicWave;
  turbineCore: PeriodicWave;
  // Additional genre-defining 16-bit timbres
  euroSynth: PeriodicWave;
  acidBass: PeriodicWave;
  slapBass: PeriodicWave;
  fluteWind: PeriodicWave;
  icePad: PeriodicWave;
  canyonGuitar: PeriodicWave;
  electroHorn: PeriodicWave;
}

function makeWave(ctx: BaseAudioContext, imagHarmonics: number[], realHarmonics?: number[]): PeriodicWave {
  const len = Math.max(imagHarmonics.length, realHarmonics?.length ?? 0);
  const real = new Float32Array(len);
  const imag = new Float32Array(len);
  for (let i = 1; i < imagHarmonics.length; i++) {
    imag[i] = imagHarmonics[i];
  }
  if (realHarmonics) {
    for (let i = 1; i < realHarmonics.length; i++) {
      real[i] = realHarmonics[i];
    }
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

export function createSfcWaveSet(ctx: BaseAudioContext): SfcWaveSet {
  return {
    // 1. Overdrive Guitar / Sci-Fi Singing Lead
    overdriveLead: makeWave(ctx, [
      0, 1.0, 0.72, 0.68, 0.42, 0.48, 0.28, 0.34, 0.18, 0.22,
      0.14, 0.16, 0.10, 0.11, 0.08, 0.07, 0.05, 0.04, 0.03, 0.025,
    ]),

    // 2. Warm 16-bit Synth Brass
    synthBrass: makeWave(ctx, [
      0, 1.0, 0.85, 0.72, 0.56, 0.44, 0.34, 0.25, 0.19, 0.14,
      0.10, 0.07, 0.05, 0.035, 0.025, 0.018, 0.012,
    ]),

    // 3. Pick / Rock Electric Bass
    electricBass: makeWave(ctx, [
      0, 1.0, 0.78, 0.52, 0.28, 0.34, 0.18, 0.22, 0.12, 0.14,
      0.08, 0.07, 0.05, 0.04, 0.025,
    ]),

    // 4. Shimmery SFC Crystal Bell
    crystalBell: makeWave(ctx, [
      0, 1.0, 0.48, 0.36, 0.28, 0.0, 0.22, 0.0, 0.14, 0.0, 0.08, 0.0, 0.05,
    ]),

    // 4b. Resonating Polar Wine-Glass / Frost Bell (pure fundamental + crystalline 2nd/3rd/4th harmonics)
    frostBell: makeWave(ctx, [
      0, 1.0, 0.38, 0.28, 0.22, 0.0, 0.14, 0.0, 0.08, 0.0, 0.04,
    ]),

    // 5. Smooth Anti-Gravity Turbine Core
    turbineCore: makeWave(ctx, [0, 1.0, 0.55, 0.32, 0.18, 0.10, 0.06]),

    // 6. Glossy Eurobeat / Arcade Supersaw Synth (Title & Skyline & Cyber Rave)
    euroSynth: makeWave(
      ctx,
      [0, 1.0, 0.92, 0.84, 0.76, 0.66, 0.58, 0.5, 0.42, 0.35, 0.28, 0.22, 0.18, 0.14, 0.1, 0.08],
      [0, 0.0, 0.15, 0.0, -0.12, 0.0, 0.1, 0.0, -0.08]
    ),

    // 7. Squelchy 303 Acid Cyberpunk Bass (Hyper Helix Loop)
    acidBass: makeWave(ctx, [
      0, 0.85, 1.0, 0.88, 0.75, 0.62, 0.52, 0.45, 0.38, 0.3, 0.24, 0.2, 0.16, 0.12, 0.09,
    ]),

    // 8. Funky Twangy Slap Bass (Title & Skyline City-Pop Fusion)
    slapBass: makeWave(ctx, [
      0, 1.0, 0.55, 0.82, 0.35, 0.64, 0.25, 0.48, 0.2, 0.36, 0.16, 0.28, 0.12, 0.18, 0.09,
    ]),

    // 9. Breathy Ethnic Flute / Ocarina (Tempest Jungle Ancient Ruins)
    fluteWind: makeWave(ctx, [
      0, 1.0, 0.36, 0.14, 0.05, 0.08, 0.02, 0.03,
    ]),

    // 10. Glassy Shimmering Polar Ice Pad / Choir (Arctic Aurora & Cyber Breakdown)
    icePad: makeWave(ctx, [
      0, 1.0, 0.25, 0.42, 0.12, 0.28, 0.06, 0.16, 0.04, 0.1, 0.02, 0.06,
    ]),

    // 11. Gritty Twangy Desert Rock Guitar (Solar Canyon)
    canyonGuitar: makeWave(ctx, [
      0, 0.9, 0.45, 1.0, 0.38, 0.72, 0.26, 0.52, 0.18, 0.34, 0.14, 0.22, 0.1, 0.15, 0.08,
    ]),

    // 12. Electronic Horn / Futuristic Brass Trumpet (Tempest Jungle)
    electroHorn: makeWave(
      ctx,
      [0, 0.88, 0.96, 1.0, 0.78, 0.92, 0.56, 0.68, 0.38, 0.44, 0.24, 0.26, 0.15, 0.16, 0.09],
      [0, 0.0, 0.18, -0.14, 0.12, -0.09, 0.06]
    ),
  };
}

/**
 * Generates a warm soft-clipping overdrive curve for WaveShaperNode.
 */
export function createOverdriveCurve(drive = 2.4): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(samples);
  const k = Math.max(0.5, drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

/**
 * Generates a pink-ish noise AudioBuffer (warmer, fuller air/wind texture than harsh white noise).
 */
export function createPinkNoiseBuffer(ctx: BaseAudioContext, durationSec: number, stereo = false): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const channels = stereo ? 2 : 1;
  const buffer = ctx.createBuffer(channels, length, ctx.sampleRate);

  for (let ch = 0; ch < channels; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink));
    }
  }
  return buffer;
}

export function createWhiteNoiseBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}
