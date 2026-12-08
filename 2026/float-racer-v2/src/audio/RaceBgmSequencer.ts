import { getSongData } from './BgmTracks';
import { midiToFreq } from './MusicTheory';
import { BakedAudioBank } from './SfxBaker';
import { SfcWaveSet } from './SfcWavetables';
import { ExpandedSong, expandSong, PlayableEvent } from './SongExpander';
import { BgmTrackId, SongData } from './SongTypes';

/**
 * Clean 4-Channel SNES-style Sequencer powered directly by SongData + SongExpander.
 *
 * Strictly shares the exact expanded event timeline evaluated by MusicLinter:
 * - Ch1: Monophonic Lead / Melody (sustained envelope, natural release, refined BEND_UP & VIBRATO)
 * - Ch2: Sub / Arpeggio / Pad (single-voice harmonic support)
 * - Ch3: Bass (electricBass / slapBass / acidBass + sub-octave weight)
 * - Ch4: Pre-baked 16-bit PCM Drums (KICK, SNARE, HIHAT, OPEN_HAT, CLAP, TOM_HI, TOM_LO, CRASH)
 * - Seamless INTRO -> loopStartSectionId looping with sample-accurate lookahead scheduling.
 */

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.14;

export class RaceBgmSequencer {
  private timerId: number | null = null;
  private isPlaying = false;
  private expanded: ExpandedSong | null = null;
  private secPerBeat = 60 / 158;

  private cycleStartTime = 0;
  private nextEventIdx = 0;
  private loopStartEventIdx = 0;
  private lastCh1Freq = 0;
  private activeCh1CutGain: GainNode | null = null;
  private activeCh1EndTime = 0;

  private ctx: AudioContext | null = null;
  private dryOut: AudioNode | null = null;
  private echoSend: AudioNode | null = null;
  private leadDriveIn: AudioNode | null = null;
  private waves: SfcWaveSet | null = null;
  private bank: BakedAudioBank | null = null;

  public getCurrentTrackId(): BgmTrackId | null {
    return this.isPlaying && this.expanded ? this.expanded.song.id : null;
  }

  public setBakedBank(bank: BakedAudioBank): void {
    this.bank = bank;
  }

  public start(
    trackId: BgmTrackId,
    ctx: AudioContext,
    dryOut: AudioNode,
    echoSend: AudioNode,
    leadDriveIn: AudioNode,
    waves: SfcWaveSet,
    bank: BakedAudioBank | null
  ): void {
    if (this.isPlaying && this.expanded?.song.id === trackId) {
      return;
    }

    this.stop();
    const song = getSongData(trackId);
    const expanded = expandSong(song);

    this.expanded = expanded;
    this.secPerBeat = 60 / song.bpm;
    this.ctx = ctx;
    this.dryOut = dryOut;
    this.echoSend = echoSend;
    this.leadDriveIn = leadDriveIn;
    this.waves = waves;
    this.bank = bank;
    this.isPlaying = true;
    this.lastCh1Freq = 0;
    this.activeCh1CutGain = null;
    this.activeCh1EndTime = 0;

    this.cycleStartTime = ctx.currentTime + 0.04;
    this.nextEventIdx = 0;
    this.loopStartEventIdx = expanded.events.findIndex(
      (ev) => ev.songBeat >= expanded.loopStartBeat - 0.0001
    );
    if (this.loopStartEventIdx < 0) this.loopStartEventIdx = 0;

    this.scheduleLoop();
    this.timerId = window.setInterval(() => this.scheduleLoop(), LOOKAHEAD_MS);
  }

  public stop(): void {
    this.isPlaying = false;
    this.expanded = null;
    if (this.activeCh1CutGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.activeCh1CutGain.gain.cancelScheduledValues(now);
      this.activeCh1CutGain.gain.setValueAtTime(this.activeCh1CutGain.gain.value, now);
      this.activeCh1CutGain.gain.linearRampToValueAtTime(0.0001, now + 0.015);
    }
    this.activeCh1CutGain = null;
    this.activeCh1EndTime = 0;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private scheduleLoop(): void {
    if (!this.isPlaying || !this.ctx || !this.expanded || this.ctx.state !== 'running') return;

    const horizon = this.ctx.currentTime + SCHEDULE_AHEAD_SEC;
    const { events, totalBeats, loopStartBeat, song } = this.expanded;
    if (events.length === 0) return;

    // Exact cycle-anchor scheduler:
    // cycleStartTime always represents the AudioContext time of songBeat === 0 in the current pass.
    // When wrapping from totalBeats -> loopStartBeat, we advance cycleStartTime by (totalBeats - loopStartBeat) * secPerBeat
    // so that loopStartBeat in the new pass occurs at the exact time totalBeats ended in the previous pass!
    let scheduled = 0;
    while (scheduled++ < 256) {
      if (this.nextEventIdx >= events.length) {
        const loopLengthSec = Math.max(0.5, (totalBeats - loopStartBeat) * this.secPerBeat);
        this.cycleStartTime += loopLengthSec;
        this.nextEventIdx = this.loopStartEventIdx;
      }

      const ev = events[this.nextEventIdx];
      const t = this.cycleStartTime + ev.songBeat * this.secPerBeat;
      if (t > horizon) break;

      if (t >= this.ctx.currentTime - 0.02) {
        this.scheduleEvent(ev, Math.max(this.ctx.currentTime, t), song);
      }
      this.nextEventIdx++;
    }
  }

  private scheduleEvent(ev: PlayableEvent, time: number, song: SongData): void {
    if (!this.ctx || !this.dryOut || !this.echoSend || !this.leadDriveIn || !this.waves) return;
    const durSec = Math.max(0.035, ev.duration * this.secPerBeat);

    switch (ev.channel) {
      case 'ch1':
        if (ev.midi >= 0) this.playCh1Lead(time, ev, durSec, song);
        break;
      case 'ch2':
        if (ev.midi >= 0) this.playCh2Sub(time, ev, durSec, song);
        break;
      case 'ch3':
        if (ev.midi >= 0) this.playCh3Bass(time, ev, durSec, song);
        break;
      case 'ch4':
        this.playCh4Drum(time, ev);
        break;
    }
  }

  private playCh1Lead(time: number, ev: PlayableEvent, durSec: number, song: SongData): void {
    const ctx = this.ctx!;
    const freq = midiToFreq(ev.midi);
    const timbre = song.instruments.ch1;
    const isChill = song.profile === 'RESULT';
    const isBell = timbre === 'crystalBell';
    const isFrostBell = timbre === 'frostBell';
    const isFlute = timbre === 'fluteWind';
    const isEuro = timbre === 'euroSynth';
    const isHorn = timbre === 'electroHorn';
    const isClean = isBell || isFrostBell || isFlute || isChill;
    const isStaccato = ev.fx === 'STACCATO';
    const isSustained = !isStaccato && ev.duration >= 1.5;

    // Monophonic voice stealing: smoothly fade previous note right at new note attack
    // so consecutive notes stay crisp through overdrive while phrase endings ring out naturally.
    if (this.activeCh1CutGain && time < this.activeCh1EndTime) {
      const cutStart = Math.max(ctx.currentTime, time - 0.004);
      const cutEnd = Math.max(cutStart + 0.006, time + 0.006);
      this.activeCh1CutGain.gain.cancelScheduledValues(cutStart);
      this.activeCh1CutGain.gain.setValueAtTime(1.0, cutStart);
      this.activeCh1CutGain.gain.linearRampToValueAtTime(0.0001, cutEnd);
    }

    const wave = this.waves![timbre];
    const detuneSpread = isFrostBell ? 7.5 : isEuro ? 9 : isHorn ? 4.5 : isFlute || isChill ? 3 : 6;

    const oscA = ctx.createOscillator();
    oscA.setPeriodicWave(wave);
    oscA.detune.setValueAtTime(-detuneSpread, time);

    const oscB = ctx.createOscillator();
    oscB.setPeriodicWave(wave);
    oscB.detune.setValueAtTime(detuneSpread, time);

    if (ev.fx === 'BEND_UP') {
      // Crisp 1-semitone guitar pick-bend instead of comical 2-semitone scoop
      const startFreq = midiToFreq(ev.midi - 1);
      const bendSec = Math.min(0.024, durSec * 0.18);
      oscA.frequency.setValueAtTime(startFreq, time);
      oscA.frequency.exponentialRampToValueAtTime(freq, time + bendSec);
      oscB.frequency.setValueAtTime(startFreq, time);
      oscB.frequency.exponentialRampToValueAtTime(freq, time + bendSec);
    } else if (ev.fx === 'PORTAMENTO' && this.lastCh1Freq > 0) {
      const glideSec = Math.min(0.065, durSec * 0.35);
      oscA.frequency.setValueAtTime(this.lastCh1Freq, time);
      oscA.frequency.exponentialRampToValueAtTime(freq, time + glideSec);
      oscB.frequency.setValueAtTime(this.lastCh1Freq, time);
      oscB.frequency.exponentialRampToValueAtTime(freq, time + glideSec);
    } else {
      oscA.frequency.setValueAtTime(freq, time);
      oscB.frequency.setValueAtTime(freq, time);
    }
    this.lastCh1Freq = freq;

    const gate = isStaccato ? Math.max(0.036, durSec * 0.48) : Math.max(0.05, durSec * 0.96);
    const release = isStaccato ? 0.04 : isFrostBell ? 0.30 : isClean ? 0.16 : 0.13;
    const stopTime = time + gate + release + 0.02;

    // Delayed, subtle vibrato only on true long tones (>= 2.0 beats or explicit VIBRATO with enough duration)
    const allowVib = !isStaccato && !isChill && (ev.fx === 'VIBRATO' || ev.duration >= 2.0);
    if (allowVib && durSec >= 0.45) {
      const vibDelay = Math.min(0.24, durSec * 0.38);
      const vibRampEnd = Math.min(durSec * 0.72, vibDelay + 0.24);
      const vib = ctx.createOscillator();
      vib.type = 'sine';
      vib.frequency.setValueAtTime(isFlute ? 5.8 : isFrostBell ? 4.8 : 5.4, time);
      const vibGain = ctx.createGain();
      vibGain.gain.setValueAtTime(0, time);
      vibGain.gain.setValueAtTime(0, time + vibDelay);
      vibGain.gain.linearRampToValueAtTime(
        freq * (isFrostBell ? 0.0042 : isBell ? 0.005 : 0.0075),
        time + Math.max(vibDelay + 0.04, vibRampEnd)
      );
      vib.connect(vibGain);
      vibGain.connect(oscA.frequency);
      vibGain.connect(oscB.frequency);
      vib.start(time);
      vib.stop(stopTime);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const baseCutoff = isChill
      ? 2800
      : isFrostBell
        ? 7800
        : isBell
          ? 5400
          : isHorn
            ? 5200
            : isEuro
              ? 4600
              : 4800;
    filter.Q.setValueAtTime(isChill ? 0.7 : isFrostBell ? 0.85 : isHorn ? 2.6 : isStaccato ? 1.8 : 1.25, time);
    if (isHorn) {
      filter.frequency.setValueAtTime(1400, time);
      filter.frequency.exponentialRampToValueAtTime(baseCutoff, time + Math.min(0.036, durSec * 0.35));
      if (isSustained) {
        filter.frequency.exponentialRampToValueAtTime(baseCutoff * 0.65, time + gate);
      } else if (isStaccato) {
        filter.frequency.exponentialRampToValueAtTime(1600, time + Math.min(0.08, durSec * 0.7));
      }
    } else if (isFrostBell) {
      filter.frequency.setValueAtTime(7200, time);
      filter.frequency.exponentialRampToValueAtTime(4800, time + Math.max(0.14, gate));
    } else {
      filter.frequency.setValueAtTime(baseCutoff, time);
      if (isStaccato) {
        filter.frequency.exponentialRampToValueAtTime(baseCutoff * 0.42, time + Math.min(0.07, durSec * 0.6));
      } else if (isSustained) {
        filter.frequency.exponentialRampToValueAtTime(baseCutoff * 0.68, time + gate);
      }
    }

    const env = ctx.createGain();
    // Gentle equal-loudness trim for high registers (above E5 / MIDI 76) so high leads never pierce over backing
    const highRegTrim = ev.midi > 76 ? Math.max(0.76, 1 - (ev.midi - 76) * 0.015) : 1.0;
    const peak = (isChill ? 0.082 : isFrostBell ? 0.142 : 0.122) * ev.velocity * highRegTrim;
    const attack = isFrostBell ? 0.006 : isFlute ? 0.02 : isChill ? 0.018 : isHorn ? 0.012 : 0.004;

    // Hold full singing energy all the way to `gate`, then release smoothly afterwards
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + attack);
    if (isFrostBell) {
      // Natural two-stage exponential decay (like real struck crystal wine glasses):
      // crisp initial drop followed by a smooth logarithmic fade proportional to elapsed time
      const decayDur = Math.max(0.02, gate - attack);
      if (decayDur > 0.22) {
        const valAtEarly = Math.max(0.0008, peak * Math.exp(-0.22 / 0.44));
        env.gain.exponentialRampToValueAtTime(valAtEarly, time + attack + 0.22);
      }
      const valAtGate = Math.max(0.0008, peak * Math.exp(-decayDur / 0.56));
      env.gain.exponentialRampToValueAtTime(valAtGate, time + gate);
    } else if (isSustained) {
      const settleTime = Math.min(time + gate * 0.4, time + attack + 0.06);
      env.gain.linearRampToValueAtTime(peak * 0.88, settleTime);
      env.gain.linearRampToValueAtTime(peak * 0.78, time + gate);
    } else {
      env.gain.linearRampToValueAtTime(peak * 0.82, time + gate);
    }
    env.gain.exponentialRampToValueAtTime(0.0008, time + gate + release);

    const cutGain = ctx.createGain();
    cutGain.gain.setValueAtTime(1.0, time);
    this.activeCh1CutGain = cutGain;
    this.activeCh1EndTime = stopTime;

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(env);
    env.connect(cutGain);

    // Multi-pitch resonating crystal wine glasses (+1 oct, +1 oct+5th, +2 oct) with staggered bloom & natural exponential decay
    if (isFrostBell) {
      const glassVoices: Array<{
        mult: number;
        detune: number;
        delay: number;
        bloom: number;
        level: number;
        tau: number;
        maxDur?: number;
      }> = [
        // Glass 2: +1 octave pure crystalline ring (decays slightly faster than root)
        { mult: 2.0, detune: 5.5, delay: 0.004, bloom: 0.010, level: 0.34, tau: 0.44 },
        // Glass 3: +1 octave + perfect 5th harmonic glass (lush chord-safe harmonization)
        { mult: 3.0, detune: -6.5, delay: 0.009, bloom: 0.014, level: 0.18, tau: 0.34 },
        // Glass 4: +2 octaves delicate ice sparkle glass (fastest natural high-frequency damping)
        { mult: 4.0, detune: 9.0, delay: 0.014, bloom: 0.008, level: 0.11, tau: 0.18, maxDur: 0.55 },
      ];

      for (const gv of glassVoices) {
        const gStart = time + gv.delay;
        const gGate = gv.maxDur ? Math.min(gate, gv.maxDur) : gate;
        const gEnd = Math.min(stopTime, gStart + gGate + release);
        if (gEnd <= gStart + 0.02) continue;

        const gOsc = ctx.createOscillator();
        gOsc.type = 'sine';
        gOsc.frequency.setValueAtTime(freq * gv.mult, gStart);
        gOsc.detune.setValueAtTime(gv.detune, gStart);

        const gGain = ctx.createGain();
        const gPeak = peak * gv.level;
        const gDecayDur = Math.max(0.01, gGate - gv.bloom);
        const gValAtGate = Math.max(0.0002, gPeak * Math.exp(-gDecayDur / gv.tau));
        gGain.gain.setValueAtTime(0.0001, gStart);
        gGain.gain.linearRampToValueAtTime(gPeak, gStart + gv.bloom);
        gGain.gain.exponentialRampToValueAtTime(gValAtGate, gStart + Math.max(gv.bloom + 0.01, gGate));
        gGain.gain.exponentialRampToValueAtTime(0.0001, gEnd);

        gOsc.connect(gGain);
        gGain.connect(cutGain);
        gOsc.start(gStart);
        gOsc.stop(gEnd + 0.01);
      }
    }

    if (isClean) {
      cutGain.connect(this.dryOut!);
      const echoTap = ctx.createGain();
      echoTap.gain.value = isFrostBell ? 0.62 : isChill ? 0.52 : 0.44;
      cutGain.connect(echoTap);
      echoTap.connect(this.echoSend!);
    } else {
      cutGain.connect(this.leadDriveIn!);
    }

    oscA.start(time);
    oscB.start(time);
    oscA.stop(stopTime);
    oscB.stop(stopTime);
  }

  private playCh2Sub(time: number, ev: PlayableEvent, durSec: number, song: SongData): void {
    const ctx = this.ctx!;
    const freq = midiToFreq(ev.midi);
    const timbre = song.instruments.ch2;
    const isPad = ev.duration >= 1.5;
    const isIce = timbre === 'icePad';

    const osc = ctx.createOscillator();
    osc.setPeriodicWave(this.waves![timbre]);
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(isPad ? 0.8 : 1.4, time);
    if (isPad) {
      filter.frequency.setValueAtTime(isIce ? 2200 : 1650, time);
      filter.frequency.linearRampToValueAtTime(isIce ? 3000 : 2100, time + durSec * 0.45);
      filter.frequency.exponentialRampToValueAtTime(1200, time + durSec + 0.08);
    } else {
      filter.frequency.setValueAtTime(4400, time);
      filter.frequency.exponentialRampToValueAtTime(1750, time + Math.min(0.12, durSec));
    }

    const env = ctx.createGain();
    const peak = (isPad ? 0.148 : 0.138) * ev.velocity;
    const gate = Math.max(0.036, durSec * (ev.fx === 'STACCATO' ? 0.5 : isPad ? 0.99 : 0.92));
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + (isPad ? 0.045 : 0.003));
    env.gain.setValueAtTime(peak * 0.84, time + gate * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0008, time + gate + (isPad ? 0.12 : 0.025));

    const echoTap = ctx.createGain();
    echoTap.gain.value = isPad ? 0.5 : 0.36;

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.dryOut!);
    env.connect(echoTap);
    echoTap.connect(this.echoSend!);

    osc.start(time);
    osc.stop(time + gate + (isPad ? 0.14 : 0.035));
  }

  private playCh3Bass(time: number, ev: PlayableEvent, durSec: number, song: SongData): void {
    const ctx = this.ctx!;
    const freq = midiToFreq(ev.midi);
    const timbre = song.instruments.ch3;
    const isChill = song.profile === 'RESULT';
    const isAcid = timbre === 'acidBass';
    const isSlap = timbre === 'slapBass';

    const osc = ctx.createOscillator();
    osc.setPeriodicWave(this.waves![timbre]);
    osc.frequency.setValueAtTime(freq, time);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq * 0.5, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    if (isAcid) {
      const sweep = 1.0 + 0.45 * Math.sin((ev.songBeat / 8) * Math.PI);
      filter.Q.setValueAtTime(6.5, time);
      filter.frequency.setValueAtTime(Math.min(4600, freq * 18 * sweep), time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 2.2), time + Math.min(0.095, durSec * 0.9));
    } else if (isSlap) {
      filter.Q.setValueAtTime(3.6, time);
      filter.frequency.setValueAtTime(Math.min(4400, freq * 20), time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(250, freq * 3.2), time + Math.min(0.085, durSec * 0.8));
    } else if (isChill) {
      filter.Q.setValueAtTime(1.0, time);
      filter.frequency.setValueAtTime(Math.min(1100, freq * 5), time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 2.1), time + durSec * 0.8);
    } else {
      filter.Q.setValueAtTime(2.8, time);
      filter.frequency.setValueAtTime(Math.min(3400, freq * 15), time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 3.0), time + Math.min(0.11, durSec * 0.85));
    }

    const gain = ctx.createGain();
    const peak = (isChill ? 0.2 : 0.28) * ev.velocity;
    const gate = Math.max(0.036, durSec * (ev.fx === 'STACCATO' ? 0.52 : 0.88));
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + (isChill ? 0.012 : 0.002));
    gain.gain.setValueAtTime(peak * 0.84, time + Math.min(0.035, gate * 0.5));
    gain.gain.exponentialRampToValueAtTime(0.0008, time + gate + 0.025);

    const subGain = ctx.createGain();
    subGain.gain.value = isAcid ? 0.38 : isSlap ? 0.42 : 0.5;

    osc.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryOut!);

    osc.start(time);
    sub.start(time);
    osc.stop(time + gate + 0.035);
    sub.stop(time + gate + 0.035);
  }

  private playCh4Drum(time: number, ev: PlayableEvent): void {
    const bank = this.bank;
    if (!bank || !this.ctx || !this.dryOut) return;

    let buf: AudioBuffer | null = null;
    let baseVol = 0.5;

    switch (ev.pitch) {
      case 'KICK':
        buf = bank.drumKick;
        baseVol = 0.62;
        break;
      case 'SNARE':
        buf = bank.drumSnare;
        baseVol = 0.48;
        break;
      case 'HIHAT':
        buf = bank.drumHatClosed;
        baseVol = 0.22;
        break;
      case 'OPEN_HAT':
        buf = bank.drumHatOpen;
        baseVol = 0.26;
        break;
      case 'CLAP':
        buf = bank.drumClap;
        baseVol = 0.46;
        break;
      case 'TOM_HI':
        buf = bank.drumTomHigh;
        baseVol = 0.52;
        break;
      case 'TOM_LO':
        buf = bank.drumTomLow;
        baseVol = 0.56;
        break;
      case 'CRASH':
        buf = bank.drumCrash;
        baseVol = 0.36;
        break;
      default:
        return;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = baseVol * ev.velocity;
    src.connect(gain);
    gain.connect(this.dryOut);
    src.start(time);
  }
}