/**
 * Music theory helper layer shared by SongExpander and MusicLinter.
 * Handles Pitch <-> MIDI conversion and chord symbol parsing (root, chord tones,
 * tensions, avoid notes, and slash-chord bass notes).
 */

const NOTE_TO_PC: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  'E#': 5,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
  Cb: 11,
  'B#': 0,
};

const PC_TO_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function noteNameToPc(name: string): number {
  const clean = name.trim();
  const pc = NOTE_TO_PC[clean];
  if (pc === undefined) {
    throw new Error(`Invalid note name: "${name}"`);
  }
  return pc;
}

/**
 * Converts pitch string (e.g. "C4", "F#5", "Bb3") to MIDI note number (C4 = 60).
 * Returns -1 for non-pitched drum names.
 */
export function pitchToMidi(pitch: string): number {
  const m = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(pitch.trim());
  if (!m) return -1;
  const noteName = m[1].toUpperCase() + m[2];
  const octave = parseInt(m[3], 10);
  const pc = NOTE_TO_PC[noteName];
  if (pc === undefined) return -1;
  return (octave + 1) * 12 + pc;
}

/**
 * Converts MIDI note number (C4 = 60) to canonical sharp pitch string.
 */
export function midiToPitch(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const pc = ((clamped % 12) + 12) % 12;
  const octave = Math.floor(clamped / 12) - 1;
  return `${PC_TO_SHARP[pc]}${octave}`;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export interface ParsedChord {
  symbol: string;
  rootPc: number;
  bassPc: number;
  quality: 'major' | 'minor' | 'dominant' | 'diminished' | 'sus4' | 'power';
  /** Pitch classes (0..11) of core triad tones (root, 3rd/sus4, 5th). */
  triadTones: number[];
  /** Pitch classes (0..11) of core chord tones (root, 3rd, 5th, 7th/6th). */
  chordTones: number[];
  /** Pitch classes (0..11) of acceptable color tensions (9th, 11th, 13th, etc.). */
  tensions: number[];
  /** Pitch classes (0..11) that clash strongly as long tones. */
  avoidNotes: number[];
  /** Triad + 7th intervals (semitones from root) ordered ascending for arpeggio generation. */
  arpIntervals: number[];
}

const CHORD_CACHE = new Map<string, ParsedChord>();

export function parseChord(chordSymbol: string): ParsedChord {
  const key = chordSymbol.trim();
  const cached = CHORD_CACHE.get(key);
  if (cached) return cached;

  const [mainPart, slashPart] = key.split('/');
  const match = /^([A-Ga-g])([#b]?)(.*)$/.exec(mainPart.trim());
  if (!match) {
    // Fallback to C major
    const fallback: ParsedChord = {
      symbol: key,
      rootPc: 0,
      bassPc: 0,
      quality: 'major',
      triadTones: [0, 4, 7],
      chordTones: [0, 4, 7],
      tensions: [2, 9, 11],
      avoidNotes: [5],
      arpIntervals: [0, 4, 7, 12],
    };
    CHORD_CACHE.set(key, fallback);
    return fallback;
  }

  const rootName = match[1].toUpperCase() + match[2];
  const suffix = match[3].trim();
  const rootPc = NOTE_TO_PC[rootName] ?? 0;
  const bassPc = slashPart ? (NOTE_TO_PC[slashPart.trim()] ?? rootPc) : rootPc;

  const mod = (n: number): number => ((rootPc + n) % 12 + 12) % 12;

  let quality: ParsedChord['quality'] = 'major';
  let triadInts: number[] = [0, 4, 7];
  let toneInts: number[] = [0, 4, 7];
  let tensionInts: number[] = [2, 9, 11];
  let avoidInts: number[] = [5];
  let arpInts: number[] = [0, 4, 7, 12];

  const s = suffix.toLowerCase();

  if (s === '5') {
    quality = 'power';
    triadInts = [0, 7];
    toneInts = [0, 7];
    tensionInts = [2, 3, 4, 5, 10];
    avoidInts = [1];
    arpInts = [0, 7, 12, 19];
  } else if (s.startsWith('dim')) {
    quality = 'diminished';
    triadInts = [0, 3, 6];
    toneInts = [0, 3, 6, 9];
    tensionInts = [2, 5, 8, 11];
    avoidInts = [1];
    arpInts = [0, 3, 6, 9];
  } else if (s.includes('m7b5')) {
    quality = 'diminished';
    triadInts = [0, 3, 6];
    toneInts = [0, 3, 6, 10];
    tensionInts = [2, 5, 8];
    avoidInts = [1];
    arpInts = [0, 3, 6, 10];
  } else if (s.includes('sus4')) {
    quality = 'sus4';
    triadInts = [0, 5, 7];
    toneInts = [0, 5, 7, 10];
    tensionInts = [2, 9];
    avoidInts = [4];
    arpInts = [0, 5, 7, 10];
  } else if (s.startsWith('m') && !s.startsWith('maj')) {
    // Minor family: m, m7, m9, m6, m11
    quality = 'minor';
    triadInts = [0, 3, 7];
    toneInts = [0, 3, 7];
    if (s.includes('7') || s.includes('9') || s.includes('11')) toneInts.push(10);
    if (s.includes('6')) toneInts.push(9);
    tensionInts = [2, 5, 9, 10]; // 9th, 11th, 13th, b7
    avoidInts = [1, 4];
    arpInts = s.includes('9') ? [0, 3, 7, 10, 14] : s.includes('7') ? [0, 3, 7, 10] : [0, 3, 7, 12];
  } else if (s.includes('maj7') || s.includes('maj9')) {
    quality = 'major';
    triadInts = [0, 4, 7];
    toneInts = [0, 4, 7, 11];
    if (s.includes('#11')) toneInts.push(6);
    tensionInts = [2, 6, 9]; // 9th, #11th, 13th
    avoidInts = [5];
    arpInts = s.includes('#11') ? [0, 4, 6, 7, 11] : [0, 4, 7, 11];
  } else if (s.includes('7') || s.includes('9')) {
    // Dominant family: 7, 9, 7#9, 7b9
    quality = 'dominant';
    triadInts = [0, 4, 7];
    toneInts = [0, 4, 7, 10];
    if (s.includes('#9')) toneInts.push(3);
    if (s.includes('b9')) toneInts.push(1);
    tensionInts = [2, 3, 6, 9];
    avoidInts = [5];
    arpInts = [0, 4, 7, 10];
  } else {
    // Plain major triad / 6 / add9
    quality = 'major';
    triadInts = [0, 4, 7];
    toneInts = [0, 4, 7];
    if (s.includes('6')) toneInts.push(9);
    tensionInts = [2, 6, 9, 11]; // 9th, #11, 6th/13th, maj7
    avoidInts = [5];
    arpInts = s.includes('6') ? [0, 4, 7, 9] : [0, 4, 7, 12];
  }

  const parsed: ParsedChord = {
    symbol: key,
    rootPc,
    bassPc,
    quality,
    triadTones: Array.from(new Set(triadInts.map(mod))),
    chordTones: Array.from(new Set(toneInts.map(mod))),
    tensions: Array.from(new Set(tensionInts.map(mod))),
    avoidNotes: Array.from(new Set(avoidInts.map(mod))),
    arpIntervals: arpInts,
  };

  CHORD_CACHE.set(key, parsed);
  return parsed;
}

/**
 * Parses a key signature string like "Am", "F#m", "Eb", "G" into its tonic pitch class (0..11) and minor flag.
 */
export function parseKey(keyStr: string): { tonicPc: number; isMinor: boolean } {
  const m = /^([A-Ga-g])([#b]?)(m?)/.exec(keyStr.trim());
  if (!m) return { tonicPc: 0, isMinor: false };
  const name = m[1].toUpperCase() + m[2];
  return {
    tonicPc: NOTE_TO_PC[name] ?? 0,
    isMinor: m[3] === 'm',
  };
}
