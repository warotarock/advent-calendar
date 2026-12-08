import { SongData } from '../SongTypes';

/**
 * Course 2 (HYPER HELIX LOOP) BGM: "CYBERNETIC OVERDRIVE 303"
 *
 * 作曲設計メモ（docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md 準拠）:
 * - コンセプト: 夜のネオン都市・縦ループを駆け抜ける 172 BPM サイバーユーロビート＆303アシッドベース
 * - キー・転調: Fm（Aメロ・サビ1）→ 4小節無重力ブレイク（Em→D#7）→ G#m（短3度上転調サビ2）→ 4小節ターンアラウンド（E→F#→Db→C7）で Fm へシームレス復帰
 * - 音域設計: Ch1(euroSynth) を C5〜E6（ローパス4600Hz帯域でノコギリ倍音が太く鳴るスイートスポット）に配置し、
 *   Ch2(icePad) は octaveOffset: 0（C4〜B4帯）、Ch3(acidBass) は ACID_16TH（F2〜G#3帯）で帯域分離を徹底。
 * - 先取音（Anticipation）方針: Aメロの Bar 1→2・Bar 4→5 のみ beat 3.5 の食い込みをドライブのスパイスとして配置し、
 *   4小節・8小節の大着地（終止）は原則 beat 0.0 の強拍着地＋3.5拍ロングトーン（1.22秒）で芯と納得感を確保する。
 */
export const HYPER_HELIX_LOOP_SONG: SongData = {
  id: 'hyper-helix-loop',
  title: 'CYBERNETIC OVERDRIVE 303',
  courseTheme: 'HYPER HELIX LOOP（夜のネオン都市・サイバーユーロビート）',
  profile: 'RACE',
  bpm: 172,
  key: 'Fm',
  scale: ['F', 'G', 'Ab', 'Bb', 'C', 'Db', 'Eb'],
  loopStartSectionId: 'sec_a_melo',
  instruments: {
    ch1: 'euroSynth',
    ch2: 'icePad',
    ch3: 'acidBass',
  },
  sections: [
    // =========================================================================
    // A_MELO (8 bars, Fm): REPEAT_4X2
    // 輪郭: 鋭いユーロビート刻み(F5-Eb5-F5-Ab5)＋beat 3.5先取音 → Bar 3(Eb) G5 3.5拍着地
    //       後半は Bar 6(Eb) で単一最高音 Bb5 へ到達後、一方向下降で Bar 7(C7) 導音 E5 へ着地しサビ頭 F5 へ解決
    // =========================================================================
    {
      id: 'sec_a_melo',
      type: 'A_MELO',
      phraseForm: 'REPEAT_4X2',
      roleMap: {
        ch1: 'HYBRID',
        ch2: 'SUSTAIN',
        ch3: 'DRIVE',
        ch4: 'DRIVE',
      },
      intent: '172 BPM 303アシッドベース＆鋭いユーロビートリフ（Fm本来のダイアトニック和声へ整理）',
      bars: [
        {
          barIndex: 0,
          chord: 'Fm',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'F5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 0.75, duration: 0.25, pitch: 'Eb5', velocity: 0.92, fx: 'STACCATO' },
            { beat: 1.0, duration: 0.5, pitch: 'F5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 1.5, duration: 2.0, pitch: 'Ab5', velocity: 0.98, fx: 'BEND_UP' }, // 裏拍1.5ロングトーン(Fm 3度)
            { beat: 3.5, duration: 0.5, pitch: 'G5', velocity: 0.93 },
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.82, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Fm',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'F5', velocity: 0.96, fx: 'STACCATO' },
            { beat: 0.5, duration: 0.5, pitch: 'Eb5', velocity: 0.92, fx: 'STACCATO' },
            { beat: 1.0, duration: 0.5, pitch: 'C5', velocity: 0.93, fx: 'STACCATO' },
            { beat: 1.5, duration: 1.0, pitch: 'F5', velocity: 0.96 }, // +5半音(完全4度跳躍!)
            { beat: 2.5, duration: 0.5, pitch: 'Eb5', velocity: 0.93 }, // 反対方向ギャップ・フィル
            { beat: 3.0, duration: 0.5, pitch: 'F5', velocity: 0.95 },
            { beat: 3.5, duration: 1.5, pitch: 'Ab5', velocity: 0.97, fx: 'VIBRATO' }, // beat 3.5先取音(Db 5度)
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.82 },
        },
        {
          barIndex: 2,
          chord: 'Db',
          ch1: [
            { beat: 1.0, duration: 0.5, pitch: 'F5', velocity: 0.93 },
            { beat: 1.5, duration: 0.5, pitch: 'Eb5', velocity: 0.92 },
            { beat: 2.0, duration: 0.5, pitch: 'F5', velocity: 0.95 },
            { beat: 2.5, duration: 1.5, pitch: 'Ab5', velocity: 0.98, fx: 'BEND_UP' },
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.82 },
        },
        {
          barIndex: 3,
          chord: 'Eb',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'G5', velocity: 0.96, fx: 'VIBRATO' }, // 下降着地(Eb 3度) 3.5拍=1.22秒 + 0.5拍ブレス
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.82 },
        },
        {
          barIndex: 4,
          chord: 'Fm',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'F5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 0.75, duration: 0.25, pitch: 'Eb5', velocity: 0.92, fx: 'STACCATO' },
            { beat: 1.0, duration: 0.5, pitch: 'F5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 1.5, duration: 2.0, pitch: 'Ab5', velocity: 0.98, fx: 'BEND_UP' },
            { beat: 3.5, duration: 0.5, pitch: 'G5', velocity: 0.94 },
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.82 },
        },
        {
          barIndex: 5,
          chord: 'Db',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'F5', velocity: 0.96, fx: 'STACCATO' },
            { beat: 0.5, duration: 0.5, pitch: 'Eb5', velocity: 0.92, fx: 'STACCATO' },
            { beat: 1.0, duration: 0.5, pitch: 'Db5', velocity: 0.93, fx: 'STACCATO' },
            { beat: 1.5, duration: 1.0, pitch: 'Ab5', velocity: 0.98 }, // +7半音(完全5度跳躍!)
            { beat: 2.5, duration: 0.5, pitch: 'F5', velocity: 0.94 }, // 反対方向ギャップ・フィル(Db 3度)
            { beat: 3.0, duration: 0.5, pitch: 'Ab5', velocity: 0.96 },
            { beat: 3.5, duration: 1.5, pitch: 'Bb5', velocity: 1.0, fx: 'BEND_UP' }, // Aメロ単一最高音(beat 3.5先取音 Eb 5度!)
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.82 },
        },
        {
          barIndex: 6,
          chord: 'Eb',
          ch1: [
            { beat: 1.0, duration: 0.5, pitch: 'Ab5', velocity: 0.95 }, // 一方向下降アーク(Bb5→Ab5→G5→F5→E5)
            { beat: 1.5, duration: 0.5, pitch: 'G5', velocity: 0.94 },
            { beat: 2.0, duration: 0.5, pitch: 'F5', velocity: 0.93 },
            { beat: 2.5, duration: 1.5, pitch: 'F5', velocity: 0.94, fx: 'VIBRATO' },
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.82 },
        },
        {
          barIndex: 7,
          chord: 'C7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'E5', velocity: 0.97, fx: 'VIBRATO' }, // C7 3度(導音) 3.5拍着地 → サビ頭 F5 へ半音解決!
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'FILL_IN', velocity: 0.86 },
        },
      ],
    },

    // =========================================================================
    // CHORUS 1 (8 bars, Fm): REPEAT_4X2
    // 輪郭: Fmトライアド急上昇(F5-Ab5-C6) → 一方向下降で Bar 3(Cm) Eb5 3.5拍着地
    //       後半は Db6(単一最高音) へ突き抜け、Bar 6(Fm) C6 から下降して Bar 7(C7) G5 3.5拍着地
    // =========================================================================
    {
      id: 'sec_chorus',
      type: 'CHORUS',
      phraseForm: 'REPEAT_4X2',
      roleMap: {
        ch1: 'SUSTAIN',
        ch2: 'DRIVE',
        ch3: 'DRIVE',
        ch4: 'DRIVE',
      },
      intent: 'ネオンの縦ループを駆け上がる熱いサビ（Ch2 16分アルペジオ解禁）',
      bars: [
        {
          barIndex: 0,
          chord: 'Fm',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'F5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 0.5, duration: 0.5, pitch: 'Ab5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 1.0, duration: 2.0, pitch: 'C6', velocity: 1.0, fx: 'BEND_UP' }, // Fmトライアド分散和音(1→3→5)
            { beat: 3.0, duration: 0.5, pitch: 'Ab5', velocity: 0.94 },
            { beat: 3.5, duration: 0.5, pitch: 'G5', velocity: 0.94 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Db',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'F5', velocity: 0.96, fx: 'VIBRATO' }, // Db 3度
            { beat: 1.5, duration: 0.5, pitch: 'Eb5', velocity: 0.92 },
            { beat: 2.0, duration: 1.0, pitch: 'F5', velocity: 0.94 },
            { beat: 3.0, duration: 1.0, pitch: 'Ab5', velocity: 0.96 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 2,
          chord: 'Eb',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'Bb5', velocity: 0.98, fx: 'BEND_UP' }, // Eb 5度頂点から一方向下降
            { beat: 1.5, duration: 0.5, pitch: 'Ab5', velocity: 0.94 },
            { beat: 2.0, duration: 1.0, pitch: 'G5', velocity: 0.94 },
            { beat: 3.0, duration: 1.0, pitch: 'F5', velocity: 0.93 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 3,
          chord: 'Cm',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'Eb5', velocity: 0.96, fx: 'VIBRATO' }, // 下降大着地(Cm 3度) 3.5拍 + 0.5拍ブレス
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 4,
          chord: 'Db',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'F5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 0.5, duration: 0.5, pitch: 'Ab5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 1.0, duration: 2.0, pitch: 'Db6', velocity: 1.0, fx: 'BEND_UP' }, // サビ1単一最高音(+5完全4度跳躍!)
            { beat: 3.0, duration: 0.5, pitch: 'Bb5', velocity: 0.95 },
            { beat: 3.5, duration: 0.5, pitch: 'Ab5', velocity: 0.94 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 5,
          chord: 'Eb',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'Bb5', velocity: 0.98, fx: 'BEND_UP' },
            { beat: 1.5, duration: 0.5, pitch: 'Ab5', velocity: 0.94 },
            { beat: 2.0, duration: 1.0, pitch: 'G5', velocity: 0.94 },
            { beat: 3.0, duration: 1.0, pitch: 'F5', velocity: 0.93 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 6,
          chord: 'Fm',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'Ab5', velocity: 0.96, fx: 'VIBRATO' },
            { beat: 1.5, duration: 1.5, pitch: 'C6', velocity: 0.98, fx: 'BEND_UP' }, // 裏拍1.5ロングトーン(Fm 5度)
            { beat: 3.0, duration: 0.5, pitch: 'Bb5', velocity: 0.94 }, // 宙吊りにせず下降して C7 へ繋ぐ
            { beat: 3.5, duration: 0.5, pitch: 'Ab5', velocity: 0.94 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 7,
          chord: 'C7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'G5', velocity: 0.97, fx: 'VIBRATO' }, // 下降大着地(C7 5度) 3.5拍 + 0.5拍ブレス
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'FILL_IN', velocity: 0.86 },
        },
      ],
    },

    // =========================================================================
    // BRIDGE (4 bars, Em -> D#7): TENSION_BREAK
    // 4小節の無重力ブレイクダウン＆ビルドアップ（後半から303ベース復帰＋FILL_INで G#m 転調サビへ突入）
    // =========================================================================
    {
      id: 'sec_bridge',
      type: 'BRIDGE',
      interludeStyle: 'TENSION_BREAK',
      roleMap: {
        ch1: 'REST',
        ch2: 'SUSTAIN',
        ch3: 'DRIVE',
        ch4: 'DRIVE',
      },
      intent: '4小節の無重力ブレイクダウン＆後半ビルドアップ（Em→D#7 で G#m へ加速接続）',
      bars: [
        {
          barIndex: 0,
          chord: 'Em',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.60, tieSameChord: true },
          ch3: [],
          ch4: { preset: 'BREAKDOWN_HAT', velocity: 0.66 },
        },
        {
          barIndex: 1,
          chord: 'Em',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.63, tieSameChord: true },
          ch3: [],
          ch4: { preset: 'BREAKDOWN_HAT', velocity: 0.72 },
        },
        {
          barIndex: 2,
          chord: 'D#m7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.66, tieSameChord: true },
          ch3: { preset: 'ACID_16TH', velocity: 0.78 }, // 後半から303アシッドベース復帰!
          ch4: { preset: 'BREAKDOWN_HAT', velocity: 0.80 },
        },
        {
          barIndex: 3,
          chord: 'D#7',
          ch1: [
            { beat: 2.0, duration: 0.5, pitch: 'D#5', velocity: 0.92, fx: 'STACCATO' },
            { beat: 2.5, duration: 0.5, pitch: 'E5', velocity: 0.94, fx: 'STACCATO' },
            { beat: 3.0, duration: 0.5, pitch: 'F#5', velocity: 0.96, fx: 'STACCATO' },
            { beat: 3.5, duration: 0.5, pitch: 'G5', velocity: 0.98 }, // 半音上 G#5 へ突き上げるピックアップ
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.68, tieSameChord: true },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'FILL_IN', velocity: 0.86 },
        },
      ],
    },

    // =========================================================================
    // CHORUS 2 (12 bars, G#m -> Fm turnaround): REPEAT_4X2
    // 輪郭: 短3度上(G#m)転調で G#5-B5-D#6 トライアド急上昇 → Bar 4(Emaj7) 単一最高音 E6 へ到達
    //       Bar 8-11(E→F#→Db→C7) は迷いのない下降アークで Fm ループ頭へ堂々帰還
    // =========================================================================
    {
      id: 'sec_chorus2',
      type: 'CHORUS',
      phraseForm: 'REPEAT_4X2',
      roleMap: {
        ch1: 'SUSTAIN',
        ch2: 'DRIVE',
        ch3: 'DRIVE',
        ch4: 'DRIVE',
      },
      intent: 'G#m転調によるフルスロットル・クライマックス＋Fmへの滑らかな4小節ターンアラウンド',
      bars: [
        {
          barIndex: 0,
          chord: 'G#m',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'G#5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 0.5, duration: 0.5, pitch: 'B5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 1.0, duration: 2.0, pitch: 'D#6', velocity: 1.0, fx: 'BEND_UP' }, // G#mトライアド(1→3→5)
            { beat: 3.0, duration: 0.5, pitch: 'B5', velocity: 0.95 },
            { beat: 3.5, duration: 0.5, pitch: 'A#5', velocity: 0.94 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'E',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'G#5', velocity: 0.96, fx: 'VIBRATO' },
            { beat: 1.5, duration: 0.5, pitch: 'F#5', velocity: 0.92 },
            { beat: 2.0, duration: 1.0, pitch: 'G#5', velocity: 0.94 },
            { beat: 3.0, duration: 1.0, pitch: 'B5', velocity: 0.96 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 2,
          chord: 'F#',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'C#6', velocity: 0.98, fx: 'BEND_UP' },
            { beat: 1.5, duration: 0.5, pitch: 'B5', velocity: 0.94 },
            { beat: 2.0, duration: 1.0, pitch: 'A#5', velocity: 0.94 },
            { beat: 3.0, duration: 1.0, pitch: 'G#5', velocity: 0.93 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 3,
          chord: 'D#m',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'F#5', velocity: 0.96, fx: 'VIBRATO' }, // 下降大着地(D#m 3度) 3.5拍
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 4,
          chord: 'Emaj7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'G#5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 0.5, duration: 0.5, pitch: 'B5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 1.0, duration: 2.0, pitch: 'E6', velocity: 1.0, fx: 'BEND_UP' }, // 楽曲全体単一クライマックス最高音(+5完全4度跳躍!)
            { beat: 3.0, duration: 0.5, pitch: 'C#6', velocity: 0.95 },
            { beat: 3.5, duration: 0.5, pitch: 'B5', velocity: 0.94 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 5,
          chord: 'F#',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'C#6', velocity: 0.98, fx: 'BEND_UP' },
            { beat: 1.5, duration: 0.5, pitch: 'B5', velocity: 0.94 },
            { beat: 2.0, duration: 1.0, pitch: 'A#5', velocity: 0.94 },
            { beat: 3.0, duration: 1.0, pitch: 'G#5', velocity: 0.93 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 6,
          chord: 'G#m',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'B5', velocity: 0.96, fx: 'VIBRATO' },
            { beat: 1.5, duration: 1.5, pitch: 'D#6', velocity: 0.98, fx: 'BEND_UP' }, // 裏拍1.5ロングトーン(G#m 5度)
            { beat: 3.0, duration: 0.5, pitch: 'C#6', velocity: 0.94 },
            { beat: 3.5, duration: 0.5, pitch: 'B5', velocity: 0.94 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 7,
          chord: 'D#7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'A#5', velocity: 0.97, fx: 'VIBRATO' }, // 下降大着地(D#7 5度) 3.5拍
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        // --- 4-bar turnaround (E -> F# -> Db -> C7) back to Fm ---
        {
          barIndex: 8,
          chord: 'E',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'G#5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 0.5, duration: 0.5, pitch: 'B5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 1.0, duration: 2.0, pitch: 'C#6', velocity: 0.98, fx: 'BEND_UP' }, // E 6thカラーノート
            { beat: 3.0, duration: 1.0, pitch: 'B5', velocity: 0.94 }, // 一方向下降アーク開始
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84, crashOnBeat0: true },
        },
        {
          barIndex: 9,
          chord: 'F#',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'A#5', velocity: 0.96, fx: 'VIBRATO' }, // F# 3度
            { beat: 1.5, duration: 0.5, pitch: 'G#5', velocity: 0.94 },
            { beat: 2.0, duration: 2.0, pitch: 'F#5', velocity: 0.95, fx: 'VIBRATO' }, // F# ルートへ一方向下降
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 10,
          chord: 'Db',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'F5', velocity: 0.98, fx: 'STACCATO' }, // Fm調へピボット帰還!
            { beat: 0.5, duration: 0.5, pitch: 'Ab5', velocity: 0.98, fx: 'STACCATO' },
            { beat: 1.0, duration: 2.0, pitch: 'Bb5', velocity: 0.98, fx: 'BEND_UP' }, // Db 6thカラーノート
            { beat: 3.0, duration: 1.0, pitch: 'Ab5', velocity: 0.95 },
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'EUROBEAT', velocity: 0.84 },
        },
        {
          barIndex: 11,
          chord: 'C7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'G5', velocity: 0.98, fx: 'VIBRATO' }, // 下降大着地(C7 5度) 3.5拍 → ループ頭 F5 へ
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'FILL_IN', velocity: 0.86 },
        },
      ],
    },
  ],
};
