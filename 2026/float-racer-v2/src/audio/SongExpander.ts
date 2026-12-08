import { midiToPitch, parseChord, pitchToMidi } from './MusicTheory';
import {
  Bar,
  BassPreset,
  DrumPreset,
  NoteEvent,
  Section,
  SongData,
  SubPreset,
} from './SongTypes';

/**
 * Normalizer & Preset Expander — Single Source of Truth shared by
 * MusicLinter (analysis) and RaceBgmSequencer (Web Audio playback).
 *
 * Guarantees that the exact notes evaluated by MusicLinter are the exact notes
 * played in-game.
 */

export type NormalizedNote = NoteEvent & {
  /** Absolute beat offset from the start of the section (4 beats per bar). */
  absStart: number;
  absEnd: number;
  /** MIDI note number (0..127), or -1 for Ch4 drum hits. */
  midi: number;
  barIndex: number;
  chord: string;
  isFromPreset: boolean;
};

export interface ExpandedSectionTracks {
  ch1: NormalizedNote[];
  ch2: NormalizedNote[];
  ch3: NormalizedNote[];
  ch4: NormalizedNote[];
  totalBeats: number;
}

export interface PlayableEvent extends NormalizedNote {
  channel: 'ch1' | 'ch2' | 'ch3' | 'ch4';
  songBeat: number;
}

export interface ExpandedSong {
  song: SongData;
  totalBeats: number;
  loopStartBeat: number;
  /** All events sorted ascending by songBeat for lookahead scheduling. */
  events: PlayableEvent[];
}

function bassRootMidi(bassPc: number): number {
  // Keep bass comfortably in C2..B2 (MIDI 36..47), shifting very low roots if needed
  return 36 + ((bassPc % 12) + 12) % 12;
}

function subBaseMidi(rootPc: number, octaveOffset = 0): number {
  // Standard Ch2 register: C3..B3 base (MIDI 48..59) so chord arps/pads sit cleanly below Ch1 (C4..C6)
  return 48 + (((rootPc % 12) + 12) % 12) + octaveOffset * 12;
}

function expandSubPreset(
  bar: Bar,
  preset: SubPreset,
  octaveOffset = 0,
  velocity = 0.65
): NoteEvent[] {
  const parsed = parseChord(bar.chord);
  const base = subBaseMidi(parsed.rootPc, octaveOffset);
  const maxCeiling = 67 + octaveOffset * 12; // G4 at default octaveOffset=0
  const tones = parsed.arpIntervals.map((iv) => {
    let m = base + iv;
    if (m > maxCeiling && m - 12 >= 50 + octaveOffset * 12) {
      m -= 12;
    }
    return m;
  });
  const out: NoteEvent[] = [];

  if (preset === 'PAD_HOLD') {
    // Warm single-voice sustained guide tone (gapless 4.0 beats; optional tieSameChord merges consecutive bars)
    const guideMidi = base + (parsed.arpIntervals[1] ?? 7);
    out.push({
      beat: 0.0,
      duration: 4.0,
      pitch: midiToPitch(guideMidi),
      velocity,
    });
    return out;
  }

  if (preset === 'HARMONY_3RD') {
    // Follows Ch1 rhythm a diatonic/chordal 3rd or 4th below (keeps Ch2 cleanly under Ch1!)
    const allowedPcs = new Set([...parsed.chordTones, ...parsed.tensions]);
    for (const n of bar.ch1) {
      const m = pitchToMidi(n.pitch);
      if (m < 0) continue;
      let target = m - 4;
      for (const delta of [3, 4, 5, 7]) {
        const cand = m - delta;
        if (allowedPcs.has(((cand % 12) + 12) % 12)) {
          target = cand;
          break;
        }
      }
      out.push({
        beat: n.beat,
        duration: n.duration,
        pitch: midiToPitch(Math.max(48, target)),
        velocity: Math.min(velocity, n.velocity * 0.78),
        fx: n.fx,
      });
    }
    return out;
  }

  // 16th-note arpeggios (ARP16_UP, ARP16_DOWN, ARP16_UPDOWN)
  let pattern: number[];
  if (preset === 'ARP16_DOWN') {
    pattern = [...tones].reverse();
  } else if (preset === 'ARP16_UPDOWN') {
    const rev = tones.length > 2 ? tones.slice(1, -1).reverse() : [];
    pattern = [...tones, ...rev];
  } else {
    pattern = tones;
  }

  for (let i = 0; i < 16; i++) {
    const midi = pattern[i % pattern.length];
    out.push({
      beat: i * 0.25,
      duration: 0.22,
      pitch: midiToPitch(midi),
      velocity: i % 4 === 0 ? Math.min(1, velocity * 1.08) : velocity * 0.9,
    });
  }
  return out;
}

function expandBassPreset(
  bar: Bar,
  preset: BassPreset,
  velocity = 0.85
): NoteEvent[] {
  const parsed = parseChord(bar.chord);
  const r = bassRootMidi(parsed.bassPc);
  const f = r + 7 <= 52 ? r + 7 : r - 5;
  const oct = r + 12;
  const out: NoteEvent[] = [];

  if (preset === 'PEDAL_WHOLE') {
    out.push({ beat: 0.0, duration: 4.0, pitch: midiToPitch(r), velocity });
    return out;
  }

  if (preset === 'CHILL_LOUNGE') {
    const seq: Array<[number, number, number, number]> = [
      [0.0, 1.5, r, 0.86],
      [1.5, 1.0, f, 0.76],
      [2.5, 1.0, oct, 0.78],
      [3.5, 0.5, f, 0.74],
    ];
    for (const [beat, dur, midi, v] of seq) {
      out.push({ beat, duration: dur, pitch: midiToPitch(midi), velocity: velocity * v });
    }
    return out;
  }

  if (preset === 'ROOT_8TH_DRIVE') {
    for (let i = 0; i < 8; i++) {
      out.push({
        beat: i * 0.5,
        duration: 0.44,
        pitch: midiToPitch(i === 7 ? f : r),
        velocity: i % 2 === 0 ? velocity : velocity * 0.88,
      });
    }
    return out;
  }

  if (preset === 'OCTAVE_8TH') {
    for (let i = 0; i < 8; i++) {
      const midi = i % 2 === 1 ? oct : r;
      out.push({
        beat: i * 0.5,
        duration: 0.44,
        pitch: midiToPitch(midi),
        velocity: i % 2 === 0 ? velocity : velocity * 0.88,
      });
    }
    return out;
  }

  if (preset === 'SLAP_FUNK_16TH') {
    const third = r + (parsed.quality === 'minor' ? 3 : 4);
    const seq: Array<[number, number, number, number, boolean?]> = [
      [0.0, 0.5, r, 1.0],
      [0.75, 0.25, r, 0.82, true],
      [1.0, 0.25, oct, 0.96, true],
      [1.5, 0.5, f, 0.9],
      [2.25, 0.25, r, 0.86, true],
      [2.5, 0.5, third, 0.92],
      [3.0, 0.25, oct, 0.98, true],
      [3.5, 0.25, f, 0.88, true],
      [3.75, 0.25, f + 2, 0.92, true],
    ];
    for (const [beat, dur, midi, v, st] of seq) {
      out.push({
        beat,
        duration: dur,
        pitch: midiToPitch(midi),
        velocity: velocity * v,
        fx: st ? 'STACCATO' : undefined,
      });
    }
    return out;
  }

  if (preset === 'ACID_16TH') {
    const acc = r + (parsed.quality === 'minor' ? 3 : 4);
    const notes = [r, oct, r, oct, r, acc, oct, r, r, oct, r, acc, r, oct, acc, f];
    for (let i = 0; i < 16; i++) {
      out.push({
        beat: i * 0.25,
        duration: 0.22,
        pitch: midiToPitch(notes[i]),
        velocity: velocity * (i % 4 === 0 ? 1.0 : i % 2 === 1 ? 0.92 : 0.78),
      });
    }
    return out;
  }

  // SYNCOPATED_16TH
  const seq: Array<[number, number, number, number, boolean?]> = [
    [0.0, 0.5, r, 1.0],
    [0.5, 0.25, oct, 0.9, true],
    [0.75, 0.25, r, 0.85, true],
    [1.0, 0.5, r, 0.96],
    [1.5, 0.5, oct, 0.92],
    [2.0, 0.25, r, 0.96, true],
    [2.25, 0.25, r, 0.8, true],
    [2.5, 0.5, f, 0.92],
    [3.0, 0.5, oct, 0.92],
    [3.5, 0.5, f, 0.88],
  ];
  for (const [beat, dur, midi, v, st] of seq) {
    out.push({
      beat,
      duration: dur,
      pitch: midiToPitch(midi),
      velocity: velocity * v,
      fx: st ? 'STACCATO' : undefined,
    });
  }
  return out;
}

function expandDrumPreset(
  preset: DrumPreset,
  velocity = 0.8,
  crashOnBeat0 = false
): NoteEvent[] {
  const out: NoteEvent[] = [];
  const push = (beat: number, pitch: string, v = 1.0, dur = 0.25): void => {
    out.push({ beat, duration: dur, pitch, velocity: Math.min(1, velocity * v) });
  };

  if (crashOnBeat0) {
    push(0.0, 'CRASH', 0.85, 1.5);
  }

  if (preset === 'BREAKDOWN_HAT') {
    for (let i = 0; i < 8; i++) {
      push(i * 0.5 + 0.25, 'HIHAT', 0.45);
    }
    return out;
  }

  if (preset === 'CHILL_LOUNGE') {
    push(0.0, 'KICK', 0.65);
    push(0.5, 'HIHAT', 0.4);
    push(1.5, 'HIHAT', 0.4);
    push(2.5, 'KICK', 0.55);
    push(3.0, 'SNARE', 0.42);
    push(3.5, 'HIHAT', 0.4);
    return out;
  }

  if (preset === 'HALF_TIME') {
    push(0.0, 'KICK', 1.0);
    push(0.5, 'HIHAT', 0.55);
    push(1.0, 'HIHAT', 0.55);
    push(1.5, 'KICK', 0.8);
    push(2.0, 'SNARE', 0.95);
    push(2.5, 'HIHAT', 0.55);
    push(3.0, 'HIHAT', 0.6);
    push(3.5, 'OPEN_HAT', 0.65);
    return out;
  }

  if (preset === 'FILL_IN') {
    push(0.0, 'KICK', 1.0);
    push(0.5, 'HIHAT', 0.55);
    push(1.0, 'SNARE', 0.95);
    push(1.5, 'KICK', 0.85);
    push(2.0, 'KICK', 0.95);
    push(2.5, 'TOM_HI', 0.88);
    push(2.75, 'TOM_HI', 0.84);
    push(3.0, 'SNARE', 0.95);
    push(3.25, 'SNARE', 0.88);
    push(3.5, 'TOM_LO', 0.96);
    push(3.75, 'TOM_LO', 1.0);
    return out;
  }

  if (preset === 'EUROBEAT') {
    for (let b = 0; b < 4; b++) {
      push(b, 'KICK', 1.0);
      push(b + 0.5, 'OPEN_HAT', 0.62);
      push(b + 0.25, 'HIHAT', 0.36);
      push(b + 0.75, 'HIHAT', 0.36);
    }
    push(1.0, 'CLAP', 0.92);
    push(3.0, 'CLAP', 0.92);
    return out;
  }

  if (preset === 'DNB_BREAK') {
    push(0.0, 'KICK', 1.0);
    push(0.5, 'OPEN_HAT', 0.52);
    push(1.0, 'SNARE', 0.94);
    push(1.75, 'SNARE', 0.42);
    push(2.25, 'SNARE', 0.42);
    push(2.5, 'KICK', 0.96);
    push(3.0, 'SNARE', 0.94);
    push(3.5, 'OPEN_HAT', 0.52);
    push(3.75, 'SNARE', 0.45);
    for (let i = 0; i < 8; i++) {
      if (i !== 1 && i !== 7) push(i * 0.5, 'HIHAT', 0.42);
    }
    return out;
  }

  if (preset === 'TRIBAL_BREAK') {
    push(0.0, 'KICK', 1.0);
    push(0.75, 'TOM_LO', 0.9);
    push(1.0, 'SNARE', 0.86);
    push(1.5, 'TOM_HI', 0.86);
    push(2.0, 'KICK', 0.94);
    push(2.5, 'KICK', 0.88);
    push(2.75, 'TOM_LO', 0.86);
    push(3.0, 'SNARE', 0.88);
    push(3.5, 'TOM_HI', 0.9);
    for (let i = 0; i < 8; i++) push(i * 0.5, 'HIHAT', 0.42);
    return out;
  }

  if (preset === 'SIXTEEN_GROOVE') {
    push(0.0, 'KICK', 1.0);
    push(1.0, 'SNARE', 0.92);
    push(1.0, 'CLAP', 0.58);
    push(1.5, 'KICK', 0.84);
    push(2.25, 'SNARE', 0.42);
    push(2.5, 'KICK', 0.9);
    push(3.0, 'SNARE', 0.92);
    push(3.0, 'CLAP', 0.58);
    push(3.75, 'SNARE', 0.42);
    for (let i = 0; i < 8; i++) {
      push(i * 0.5, i === 7 ? 'OPEN_HAT' : 'HIHAT', i === 7 ? 0.58 : 0.45);
    }
    return out;
  }

  // FAST_ROCK (default)
  push(0.0, 'KICK', 1.0);
  push(1.0, 'KICK', 0.82);
  push(1.0, 'SNARE', 0.94);
  push(2.0, 'KICK', 1.0);
  push(2.5, 'KICK', 0.86);
  push(3.0, 'KICK', 0.82);
  push(3.0, 'SNARE', 0.94);
  for (let i = 0; i < 8; i++) {
    const open = i === 1 || i === 5;
    push(i * 0.5, open ? 'OPEN_HAT' : 'HIHAT', open ? 0.58 : 0.44);
  }
  return out;
}

function normalizeBarEvents(
  events: NoteEvent[],
  barIndex: number,
  chord: string,
  isFromPreset: boolean,
  isDrum = false
): NormalizedNote[] {
  const barOffset = barIndex * 4;
  return events.map((ev) => ({
    ...ev,
    absStart: barOffset + ev.beat,
    absEnd: barOffset + ev.beat + ev.duration,
    midi: isDrum ? -1 : pitchToMidi(ev.pitch),
    barIndex,
    chord,
    isFromPreset,
  }));
}

/**
 * Expands all presets in a Section into normalized timelines (absStart / absEnd / midi).
 */
export function expandSectionTracks(section: Section): ExpandedSectionTracks {
  const ch1: NormalizedNote[] = [];
  const ch2: NormalizedNote[] = [];
  const ch3: NormalizedNote[] = [];
  const ch4: NormalizedNote[] = [];

  for (let idx = 0; idx < section.bars.length; idx++) {
    const bar = section.bars[idx];
    const barIdx = bar.barIndex ?? idx;

    ch1.push(...normalizeBarEvents(bar.ch1, barIdx, bar.chord, false, false));

    if (Array.isArray(bar.ch2)) {
      ch2.push(...normalizeBarEvents(bar.ch2, barIdx, bar.chord, false, false));
    } else {
      const expanded = expandSubPreset(bar, bar.ch2.preset, bar.ch2.octaveOffset ?? 0, bar.ch2.velocity ?? 0.65);
      const norm = normalizeBarEvents(expanded, barIdx, bar.chord, true, false);
      const prev = ch2[ch2.length - 1];
      if (
        bar.ch2.tieSameChord &&
        bar.ch2.preset === 'PAD_HOLD' &&
        norm.length === 1 &&
        prev &&
        prev.isFromPreset &&
        prev.midi === norm[0].midi &&
        Math.abs(prev.absEnd - norm[0].absStart) < 0.01
      ) {
        prev.duration += norm[0].duration;
        prev.absEnd = norm[0].absEnd;
      } else {
        ch2.push(...norm);
      }
    }

    if (Array.isArray(bar.ch3)) {
      ch3.push(...normalizeBarEvents(bar.ch3, barIdx, bar.chord, false, false));
    } else {
      const expanded = expandBassPreset(bar, bar.ch3.preset, bar.ch3.velocity ?? 0.85);
      const norm = normalizeBarEvents(expanded, barIdx, bar.chord, true, false);
      const prev = ch3[ch3.length - 1];
      if (
        bar.ch3.tieSameChord &&
        bar.ch3.preset === 'PEDAL_WHOLE' &&
        norm.length === 1 &&
        prev &&
        prev.isFromPreset &&
        prev.midi === norm[0].midi &&
        Math.abs(prev.absEnd - norm[0].absStart) < 0.01
      ) {
        prev.duration += norm[0].duration;
        prev.absEnd = norm[0].absEnd;
      } else {
        ch3.push(...norm);
      }
    }

    if (Array.isArray(bar.ch4)) {
      ch4.push(...normalizeBarEvents(bar.ch4, barIdx, bar.chord, false, true));
    } else {
      const expanded = expandDrumPreset(bar.ch4.preset, bar.ch4.velocity ?? 0.8, Boolean(bar.ch4.crashOnBeat0));
      ch4.push(...normalizeBarEvents(expanded, barIdx, bar.chord, true, true));
    }
  }

  return {
    ch1,
    ch2,
    ch3,
    ch4,
    totalBeats: section.bars.length * 4,
  };
}

/**
 * Expands an entire SongData into a single sorted PlayableEvent timeline with
 * exact loopStartBeat (corresponding to song.loopStartSectionId).
 */
export function expandSong(song: SongData): ExpandedSong {
  const events: PlayableEvent[] = [];
  let cursorBeat = 0;
  let loopStartBeat = 0;

  for (const section of song.sections) {
    if (section.id === song.loopStartSectionId) {
      loopStartBeat = cursorBeat;
    }

    const tracks = expandSectionTracks(section);
    const channels: Array<'ch1' | 'ch2' | 'ch3' | 'ch4'> = ['ch1', 'ch2', 'ch3', 'ch4'];
    for (const ch of channels) {
      for (const n of tracks[ch]) {
        events.push({
          ...n,
          channel: ch,
          songBeat: cursorBeat + n.absStart,
        });
      }
    }

    cursorBeat += tracks.totalBeats;
  }

  events.sort((a, b) => a.songBeat - b.songBeat);

  return {
    song,
    totalBeats: Math.max(4, cursorBeat),
    loopStartBeat,
    events,
  };
}
