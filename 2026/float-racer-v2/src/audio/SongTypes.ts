/**
 * Canonical SongData schema for HYPER FLOAT GP (SNES 4-channel BGM & Music Linter).
 * Based on docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md.
 *
 * Shared directly by:
 * - Song definitions (src/audio/songs/*.ts)
 * - Preset expander & normalizer (src/audio/SongExpander.ts)
 * - 12-rule Music Linter (src/audio/MusicLinter.ts)
 * - 4-channel SNES Sequencer (src/audio/RaceBgmSequencer.ts)
 */

export type BgmTrackId =
  | 'title'
  | 'result'
  | 'skyline-circuit'
  | 'hyper-helix-loop'
  | 'solar-canyon'
  | 'orbital-ring'
  | 'tempest-jungle'
  | 'arctic-aurora';

/** 音高文字列（例: "C4", "F#5", "Bb3"）または Ch4 ドラム名 */
export type Pitch = string;

/** 各チャンネルがセクション内で担う役割 */
export type ChannelRole =
  | 'SUSTAIN' // 伸び役（ロングトーン中心。助走の短い音符は許容）
  | 'DRIVE'   // テンポ役（8分・16分音符の刻みで疾走感を維持）
  | 'HYBRID'  // 伸びと刻みの両方を含む（掛け合い・コール＆レスポンス用）
  | 'STAB'    // リズム攻め間奏での短い合いの手・キメ（0.25〜0.5拍中心）
  | 'REST';   // 休止（ブレイク用）

/** 単一の音符イベント（4/4拍子、小節頭を 0.0 拍とする） */
export type NoteEvent = {
  /** 小節内の開始拍（0.0 以上 4.0 未満。例: 3.5 = 4拍目裏） */
  beat: number;
  /** 音の長さ（拍単位。0.25=16分, 0.5=8分, 1.0=4分, 2.0=2分。4.0超や小節跨ぎ可） */
  duration: number;
  /** 音高（Ch4ドラムの場合は "KICK" | "SNARE" | "HIHAT" | "OPEN_HAT" | "CLAP" | "TOM_HI" | "TOM_LO" | "CRASH"） */
  pitch: Pitch;
  /** 音量（0.1 〜 1.0） */
  velocity: number;
  /** 表現オプション（任意。SNES音源のビブラート・ポルタメント・スタッカート・しゃくり上げに対応） */
  fx?: 'VIBRATO' | 'PORTAMENTO' | 'STACCATO' | 'BEND_UP';
};

/** バッキング自動生成用プリセット（手書き配列との併用可） */
export type SubPreset =
  | 'ARP16_UP'
  | 'ARP16_DOWN'
  | 'ARP16_UPDOWN'
  | 'PAD_HOLD'
  | 'HARMONY_3RD';

export type BassPreset =
  | 'OCTAVE_8TH'
  | 'ROOT_8TH_DRIVE'
  | 'SYNCOPATED_16TH'
  | 'PEDAL_WHOLE'
  | 'SLAP_FUNK_16TH'
  | 'ACID_16TH'
  | 'CHILL_LOUNGE';

export type DrumPreset =
  | 'FAST_ROCK'
  | 'SIXTEEN_GROOVE'
  | 'FILL_IN'
  | 'HALF_TIME'
  | 'EUROBEAT'
  | 'DNB_BREAK'
  | 'TRIBAL_BREAK'
  | 'CHILL_LOUNGE'
  | 'BREAKDOWN_HAT';

export type SubTrack =
  | NoteEvent[]
  | { preset: SubPreset; octaveOffset?: number; velocity?: number; tieSameChord?: boolean };

export type BassTrack =
  | NoteEvent[]
  | { preset: BassPreset; velocity?: number; tieSameChord?: boolean };

export type DrumTrack =
  | NoteEvent[]
  | { preset: DrumPreset; velocity?: number; crashOnBeat0?: boolean };

export type Bar = {
  /** セクション内の小節番号（0始まり） */
  barIndex: number;
  /** 小節のコード（例: "Am7", "Fmaj7", "G", "Em7", "G/B"） */
  chord: string;
  /** Ch1: リード / メロディ（標準音域: C4〜C6, velocity目安: 0.85〜1.0） */
  ch1: NoteEvent[];
  /** Ch2: サブ / アルペジオ / 白玉パッド（標準音域: C3〜C5, velocity目安: 0.55〜0.75） */
  ch2: SubTrack;
  /** Ch3: ベース（標準音域: C2〜C3, velocity目安: 0.75〜0.9） */
  ch3: BassTrack;
  /** Ch4: ドラム / パーカッション（単音切り替え前提, velocity目安: 0.7〜0.9） */
  ch4: DrumTrack;
};

export type SectionType = 'INTRO' | 'A_MELO' | 'B_MELO' | 'CHORUS' | 'BRIDGE' | 'INTERLUDE';

export type InterludeStyle =
  | 'RHYTHM_ATTACK' // ドラム／ベース主役のリズム攻め（Ch1はRESTまたはSTAB）
  | 'TENSION_BREAK' // 静のブレイク・溜め区間（裏打ちハット等で脈動維持）
  | 'SOLO_SHOWCASE'; // ギター・シンセ等のソロ見せ場

export type PhraseForm = 'REPEAT_4X2' | 'REPEAT_2X2_2X2' | 'THROUGH_8';

export type Section = {
  id: string;
  type: SectionType;
  /** BRIDGE / INTERLUDE 時の評価プロファイル切替 */
  interludeStyle?: InterludeStyle;
  /** Step 4 で選択するセクション内フレーズ反復パターン */
  phraseForm?: PhraseForm;
  /** AIがセクション開始前に決定する役割分担 */
  roleMap: {
    ch1: ChannelRole;
    ch2: ChannelRole;
    ch3: ChannelRole;
    ch4: 'DRIVE' | 'REST';
  };
  /** 狙い（人間およびAIの自己検証用メモ） */
  intent: string;
  bars: Bar[];
};

export type LeadInstrument =
  | 'overdriveLead'
  | 'synthBrass'
  | 'crystalBell'
  | 'frostBell'
  | 'euroSynth'
  | 'fluteWind'
  | 'canyonGuitar'
  | 'electroHorn';

export type SubInstrument =
  | 'synthBrass'
  | 'crystalBell'
  | 'icePad'
  | 'euroSynth';

export type BassInstrument = 'electricBass' | 'slapBass' | 'acidBass';

export type SongProfile = 'RACE' | 'TITLE' | 'RESULT';

export type SongData = {
  id: BgmTrackId;
  title: string;
  courseTheme: string;
  profile: SongProfile;
  bpm: number;
  key: string;
  scale: string[];
  loopStartSectionId: string;
  instruments: {
    ch1: LeadInstrument;
    ch2: SubInstrument;
    ch3: BassInstrument;
  };
  sections: Section[];
};
