import { SongData } from '../SongTypes';

/**
 * Course 6 (ARCTIC AURORA) BGM: "AURORA MACH FLIGHT"
 *
 * 作曲設計メモ（docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md 準拠）:
 * - コンセプト: 極夜の雪原＆オーロラを駆け抜ける、透明感と切なさのある 160 BPM クリスタル・リキッドDnB
 * - キー: Cm（Cナチュラルマイナー） / 音色: frostBell（透明グロッケン） + icePad + electricBass
 * - 構成（前奏・Aメロ帰還パートを各8小節へ拡張し、壮大な余韻と高揚感を強化）:
 *   1. INTRO (8 bars): 氷の16分アルペジオ＋ペダルベースから徐々にビートが立ち上がる8小節前奏
 *   2. A_MELO (8 bars, REPEAT_4X2, HYBRID/SUSTAIN): アイスパッド上でグロッケン主旋律が完全4度跳躍＋先取音で切なく歌う（単一最高音 G5）
 *   3. CHORUS (16 bars, 4回構成, SUSTAIN/DRIVE): Ch2 16分アルペジオ解禁！2回目末尾に16分2音アウフタクト着地、4回目(Bar 14)で単一最高音 Bb5 へ飛翔し G5 着地
 *   4. BRIDGE_A (4 bars, RHYTHM_ATTACK): アイスパッド＋16分シンコペベース＋DnBブレイクビート
 *   5. BRIDGE_B (8 bars, RHYTHM_ATTACK): 氷アルペジオ全開＋ペダルベース溜めから後半オクターブベース加速＋FILL_INでAメロへ帰還
 * - 先取音（Anticipation）方針: Aメロ・サビの Bar 0→1 / Bar 4→5 のみ beat 3.5 食い込みを疾走のスパイスとして配置し、
 *   4小節・8小節の大着地（Bar 3 / Bar 7）は beat 0.0 強拍着地＋3.5拍ロングトーン（1.31秒）＋0.5拍ブレスで統一する。
 */
export const ARCTIC_AURORA_SONG: SongData = {
  id: 'arctic-aurora',
  title: 'AURORA MACH FLIGHT',
  courseTheme: 'ARCTIC AURORA（極夜の雪原＆オーロラ・切ないクリスタルリキッドDnB）',
  profile: 'RACE',
  bpm: 160,
  key: 'Cm',
  scale: ['C', 'D', 'Eb', 'F', 'G', 'Ab', 'Bb'],
  loopStartSectionId: 'sec_a_melo',
  instruments: {
    ch1: 'frostBell',
    ch2: 'icePad',
    ch3: 'electricBass',
  },
  sections: [
    // =========================================================================
    // INTRO (8 bars): 6小節→8小節へ拡張。冷気と透明感から徐々にDnBビートへ加速
    // =========================================================================
    {
      id: 'sec_intro',
      type: 'INTRO',
      roleMap: { ch1: 'REST', ch2: 'DRIVE', ch3: 'SUSTAIN', ch4: 'DRIVE' },
      intent: '雪原の冷気と透明感を広げる8小節の氷アルペジオ＆段階的ビルドアップ前奏',
      bars: [
        {
          barIndex: 0,
          chord: 'Cm7',
          ch1: [],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.74 },
          ch4: { preset: 'BREAKDOWN_HAT', velocity: 0.68, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Abmaj7',
          ch1: [],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.60 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.76 },
          ch4: { preset: 'BREAKDOWN_HAT', velocity: 0.70 },
        },
        {
          barIndex: 2,
          chord: 'Fm7',
          ch1: [],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.62 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.78 },
          ch4: { preset: 'BREAKDOWN_HAT', velocity: 0.72 },
        },
        {
          barIndex: 3,
          chord: 'Gm7',
          ch1: [],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.80 },
          ch4: { preset: 'HALF_TIME', velocity: 0.76 },
        },
        {
          barIndex: 4,
          chord: 'Cm7',
          ch1: [],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.82 },
          ch4: { preset: 'HALF_TIME', velocity: 0.78, crashOnBeat0: true },
        },
        {
          barIndex: 5,
          chord: 'Abmaj7',
          ch1: [],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.84 },
          ch4: { preset: 'HALF_TIME', velocity: 0.80 },
        },
        {
          barIndex: 6,
          chord: 'Fm7',
          ch1: [],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.70 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.84, crashOnBeat0: true },
        },
        {
          barIndex: 7,
          chord: 'G7',
          ch1: [],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.72 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'FILL_IN', velocity: 0.86 },
        },
      ],
    },

    // =========================================================================
    // A_MELO (8 bars, Cm): REPEAT_4X2 (ch1=HYBRID, ch2=SUSTAIN/PAD_HOLD)
    // 輪郭: G4→C5→Eb5(+5完全4度跳躍)＋beat 3.5先取音 → Bar 3(Gm7) D5 3.5拍着地
    //       後半は Bar 6(Ebmaj7) 単一最高音 G5 から一方向下降で Bar 7(Bb) D5 3.5拍着地
    // =========================================================================
    {
      id: 'sec_a_melo',
      type: 'A_MELO',
      phraseForm: 'REPEAT_4X2',
      roleMap: { ch1: 'HYBRID', ch2: 'SUSTAIN', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: 'アイスパッド上で切なく歌うクリスタル主旋律(G4〜G5、唯一ピークG5はBar 6)。サビでのアルペジオ解禁に向けた静謐な対比',
      bars: [
        // --- 前半4小節 (Bar 0..3): Cm7 -> Abmaj7 -> Fm7 -> Gm7 ---
        {
          barIndex: 0,
          chord: 'Cm7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'G4', velocity: 0.88 },
            { beat: 0.5, duration: 0.5, pitch: 'C5', velocity: 0.92 }, // +5半音(完全4度跳躍!)
            { beat: 1.0, duration: 2.0, pitch: 'Eb5', velocity: 0.94, fx: 'VIBRATO' }, // Cm7 3度
            { beat: 3.0, duration: 0.5, pitch: 'D5', velocity: 0.88 },
            { beat: 3.5, duration: 1.5, pitch: 'C5', velocity: 0.92, fx: 'VIBRATO' }, // beat 3.5先取音→Abmaj7 長3度!
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.84 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.84, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Abmaj7',
          ch1: [
            // beat 0.0..1.0 は前小節の C5 跨ぎ
            { beat: 1.0, duration: 1.5, pitch: 'Bb4', velocity: 0.88, fx: 'VIBRATO' }, // Abmaj7 9度(切ないカラーノート)
            { beat: 2.5, duration: 0.5, pitch: 'C5', velocity: 0.88 },
            { beat: 3.0, duration: 1.0, pitch: 'Eb5', velocity: 0.92 },
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.84 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.84 },
        },
        {
          barIndex: 2,
          chord: 'Fm7',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'F5', velocity: 0.94, fx: 'VIBRATO' }, // Fm7 ルート
            { beat: 1.5, duration: 0.5, pitch: 'Eb5', velocity: 0.90 },
            { beat: 2.0, duration: 1.0, pitch: 'C5', velocity: 0.88 },
            { beat: 3.0, duration: 1.0, pitch: 'Eb5', velocity: 0.90 }, // D5 へ下降着地する導線
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.84 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.84 },
        },
        {
          barIndex: 3,
          chord: 'Gm7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'D5', velocity: 0.92, fx: 'VIBRATO' }, // 下降大着地(Gm7 5度) 3.5拍=1.31秒 + 0.5拍ブレス
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.58, tieSameChord: true },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.84 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.84 },
        },
        // --- 後半4小節 (Bar 4..7): Cm7 -> Abmaj7 -> Ebmaj7 -> Bb (Bar 6 で唯一の最高音 G5) ---
        {
          barIndex: 4,
          chord: 'Cm7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'G4', velocity: 0.90 },
            { beat: 0.5, duration: 0.5, pitch: 'C5', velocity: 0.94 }, // 同一フック反復(+5完全4度跳躍)
            { beat: 1.0, duration: 2.0, pitch: 'Eb5', velocity: 0.95, fx: 'VIBRATO' },
            { beat: 3.0, duration: 0.5, pitch: 'D5', velocity: 0.90 },
            { beat: 3.5, duration: 1.5, pitch: 'C5', velocity: 0.94, fx: 'VIBRATO' }, // beat 3.5先取音→Abmaj7 長3度
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.58, tieSameChord: true },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.84 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.84 },
        },
        {
          barIndex: 5,
          chord: 'Abmaj7',
          ch1: [
            // beat 0.0..1.0 は前小節の C5 跨ぎ
            { beat: 1.0, duration: 1.5, pitch: 'Eb5', velocity: 0.92, fx: 'VIBRATO' }, // Abmaj7 5度
            { beat: 2.5, duration: 0.5, pitch: 'F5', velocity: 0.94 },
            { beat: 3.0, duration: 1.0, pitch: 'F5', velocity: 0.95 }, // 最高点 G5 へ導く
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.58, tieSameChord: true },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.84 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.84 },
        },
        {
          barIndex: 6,
          chord: 'Ebmaj7',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'F5', velocity: 0.94, fx: 'VIBRATO' }, // Ebmaj7 9度(Bar 2と開始リズム一致)
            { beat: 1.5, duration: 2.0, pitch: 'G5', velocity: 0.98, fx: 'VIBRATO' }, // Aメロ唯一の最高音 G5(Ebmaj7 3度)!
            { beat: 3.5, duration: 0.25, pitch: 'F5', velocity: 0.94 }, // Bar 7 beat 0.0 着地前の16分2音階段装飾(F5→Eb5→D5)
            { beat: 3.75, duration: 0.25, pitch: 'Eb5', velocity: 0.93 },
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.60, tieSameChord: true },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.84 },
        },
        {
          barIndex: 7,
          chord: 'Bb',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'D5', velocity: 0.94, fx: 'VIBRATO' }, // 階段装飾から beat 0.0 低音着地(Bb 3度) 3.5拍 + 0.5拍ブレス→サビへ!
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.62, tieSameChord: true },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.86 },
          ch4: { preset: 'FILL_IN', velocity: 0.86 },
        },
      ],
    },

    // =========================================================================
    // CHORUS (16 bars = サビ4回, Cm): REPEAT_4X2 (ch1=SUSTAIN, ch2=DRIVE/ARP16_UPDOWN)
    // 輪郭: 1回目(Bar 0..3) D5着地 → 2回目(Bar 4..7) 16分2音アウフタクト(F5→Eb5)からD5着地
    //       → 3回目(Bar 8..11) 再点火D5着地 → 4回目(Bar 12..15) 単一最高音 Bb5 から G5 着地
    // =========================================================================
    {
      id: 'sec_chorus',
      type: 'CHORUS',
      phraseForm: 'REPEAT_4X2',
      roleMap: { ch1: 'SUSTAIN', ch2: 'DRIVE', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: 'オーロラの切ない飛翔サビ4回構成(16小節)。2回目末尾に16分2音アウフタクト、4回目Bar 14で単一最高音Bb5へ到達',
      bars: [
        // --- サビ1回目 (Bar 0..3): Abmaj7 -> Bb -> Cm7 -> Gm7 ---
        {
          barIndex: 0,
          chord: 'Abmaj7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'C5', velocity: 0.92 },
            { beat: 0.5, duration: 2.0, pitch: 'G5', velocity: 0.98, fx: 'VIBRATO' }, // +7半音(完全5度跳躍!) Abmaj7 長7度
            { beat: 2.5, duration: 1.0, pitch: 'F5', velocity: 0.93 }, // ギャップ・フィル下降
            { beat: 3.5, duration: 1.5, pitch: 'D5', velocity: 0.94, fx: 'VIBRATO' }, // beat 3.5先取音→Bb 3度!
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.86, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Bb',
          ch1: [
            // beat 0.0..1.0 は前小節の D5 跨ぎ
            { beat: 1.0, duration: 0.5, pitch: 'Eb5', velocity: 0.91 }, // 一方向上昇アーク(D5→Eb5→F5→G5)
            { beat: 1.5, duration: 2.5, pitch: 'F5', velocity: 0.94, fx: 'VIBRATO' }, // Bb 5度
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.86 },
        },
        {
          barIndex: 2,
          chord: 'Cm7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'G5', velocity: 0.96, fx: 'VIBRATO' }, // Cm7 5度
            { beat: 2.0, duration: 2.0, pitch: 'Eb5', velocity: 0.92, fx: 'VIBRATO' }, // Cm7 3度へ一方向下降3度跳躍
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.86 },
        },
        {
          barIndex: 3,
          chord: 'Gm7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'D5', velocity: 0.93, fx: 'VIBRATO' }, // 下降大着地(Gm7 5度) 3.5拍 + 0.5拍ブレス
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.86 },
        },
        // --- サビ2回目 (Bar 4..7): Abmaj7 -> Bb -> Ebmaj7 -> G7 (末尾に16分2音アウフタクト!) ---
        {
          barIndex: 4,
          chord: 'Abmaj7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'C5', velocity: 0.93 },
            { beat: 0.5, duration: 2.0, pitch: 'G5', velocity: 0.98, fx: 'VIBRATO' }, // 同一フック反復(+7完全5度跳躍)
            { beat: 2.5, duration: 1.0, pitch: 'F5', velocity: 0.93 },
            { beat: 3.5, duration: 1.5, pitch: 'D5', velocity: 0.94, fx: 'VIBRATO' }, // beat 3.5先取音→Bb 3度
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.86 },
        },
        {
          barIndex: 5,
          chord: 'Bb',
          ch1: [
            // beat 0.0..1.0 は前小節の D5 跨ぎ
            { beat: 1.0, duration: 0.5, pitch: 'Eb5', velocity: 0.92 },
            { beat: 1.5, duration: 2.5, pitch: 'F5', velocity: 0.95, fx: 'VIBRATO' }, // Bar 6 G5 へ滑らか接続
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.86 },
        },
        {
          barIndex: 6,
          chord: 'Ebmaj7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'F5', velocity: 0.95, fx: 'VIBRATO' }, // Ebmaj7 9度(Bar 2と0.0/2.0リズム一致)
            { beat: 2.0, duration: 1.5, pitch: 'G5', velocity: 0.98, fx: 'VIBRATO' }, // Ebmaj7 3度へ上昇
            { beat: 3.5, duration: 0.25, pitch: 'F5', velocity: 0.94 }, // Aメロ後半と同じ16分2音アウフタクト(F5→Eb5→D5)!
            { beat: 3.75, duration: 0.25, pitch: 'Eb5', velocity: 0.93 },
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.67 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.86 },
        },
        {
          barIndex: 7,
          chord: 'G7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'D5', velocity: 0.94, fx: 'VIBRATO' }, // アウフタクトから低音着地(G7 5度) 3.5拍
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.67 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.87 },
          ch4: { preset: 'FILL_IN', velocity: 0.86 },
        },
        // --- サビ3回目 (Bar 8..11): Abmaj7 -> Bb -> Cm7 -> Gm7 (エネルギー一段引き上げ) ---
        {
          barIndex: 8,
          chord: 'Abmaj7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'C5', velocity: 0.94 },
            { beat: 0.5, duration: 2.0, pitch: 'G5', velocity: 0.98, fx: 'VIBRATO' },
            { beat: 2.5, duration: 1.0, pitch: 'F5', velocity: 0.94 },
            { beat: 3.5, duration: 1.5, pitch: 'D5', velocity: 0.95, fx: 'VIBRATO' },
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88, crashOnBeat0: true },
        },
        {
          barIndex: 9,
          chord: 'Bb',
          ch1: [
            { beat: 1.0, duration: 0.5, pitch: 'Eb5', velocity: 0.92 },
            { beat: 1.5, duration: 2.5, pitch: 'F5', velocity: 0.95, fx: 'VIBRATO' },
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 10,
          chord: 'Cm7',
          ch1: [
            { beat: 0.0, duration: 3.0, pitch: 'G5', velocity: 0.97, fx: 'VIBRATO' },
            { beat: 3.0, duration: 1.0, pitch: 'F5', velocity: 0.95 }, // 低めの F5 から Bar 11 高音 G5 へ持ち上げて着地
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 11,
          chord: 'Gm7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'G5', velocity: 0.98, fx: 'VIBRATO' }, // サビ3回目：高音ロングトーン(Gm7 ルート G5) 3.5拍!
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        // --- サビ4回目 (Bar 12..15): Abmaj7 -> Bb7 -> Ebmaj7 -> G7 (Bar 14 単一最高音 Bb5!) ---
        {
          barIndex: 12,
          chord: 'Abmaj7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'C5', velocity: 0.95 },
            { beat: 0.5, duration: 2.0, pitch: 'G5', velocity: 0.99, fx: 'VIBRATO' },
            { beat: 2.5, duration: 1.0, pitch: 'F5', velocity: 0.94 },
            { beat: 3.5, duration: 1.5, pitch: 'D5', velocity: 0.95, fx: 'VIBRATO' },
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.70 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.89 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88, crashOnBeat0: true },
        },
        {
          barIndex: 13,
          chord: 'Bb7',
          ch1: [
            { beat: 1.0, duration: 0.5, pitch: 'F5', velocity: 0.95 }, // 最高点 Bb5 へ上昇!
            { beat: 1.5, duration: 2.5, pitch: 'Ab5', velocity: 0.98, fx: 'VIBRATO' }, // Bb7 短7度カラーノート
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.70 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.89 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 14,
          chord: 'Ebmaj7',
          ch1: [
            { beat: 0.0, duration: 3.0, pitch: 'Bb5', velocity: 1.0, fx: 'VIBRATO' }, // サビ唯一の最高音 Bb5(Ebmaj7 5度) 3拍!
            { beat: 3.0, duration: 1.0, pitch: 'Ab5', velocity: 0.95 }, // 経過音で滑らかに下降(Bb5→Ab5→G5)
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.70 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.89 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 15,
          chord: 'G7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'G5', velocity: 0.97, fx: 'VIBRATO' }, // 中高音 G5(G7 ルート) 3.5拍で堂々と開いて締める!
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.70 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.89 },
          ch4: { preset: 'FILL_IN', velocity: 0.90 },
        },
      ],
    },

    // =========================================================================
    // BRIDGE_A (4 bars, RHYTHM_ATTACK): アイスパッド＋16分シンコペベース＋DnB
    // =========================================================================
    {
      id: 'sec_bridge_a',
      type: 'BRIDGE',
      interludeStyle: 'RHYTHM_ATTACK',
      roleMap: { ch1: 'REST', ch2: 'SUSTAIN', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: '主旋律以外のチャンネルで攻める長めパート前半(4小節)：アイスパッド＋疾走シンコペベース＋リキッドDnB',
      bars: [
        {
          barIndex: 0,
          chord: 'Cm7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'SYNCOPATED_16TH', velocity: 0.88 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Abmaj7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'SYNCOPATED_16TH', velocity: 0.88 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 2,
          chord: 'Fm7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'SYNCOPATED_16TH', velocity: 0.88 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 3,
          chord: 'Gm7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.90 },
          ch4: { preset: 'FILL_IN', velocity: 0.90 },
        },
      ],
    },

    // =========================================================================
    // BRIDGE_B (8 bars, RHYTHM_ATTACK): 6小節→8小節へ拡張。氷アルペジオ全開からAメロへ帰還
    // =========================================================================
    {
      id: 'sec_bridge_b',
      type: 'BRIDGE',
      interludeStyle: 'RHYTHM_ATTACK',
      roleMap: { ch1: 'REST', ch2: 'DRIVE', ch3: 'SUSTAIN', ch4: 'DRIVE' },
      intent: 'Aメロ帰還パート(8小節へ拡張)：氷アルペジオ全開＋ペダルベース溜めから後半オクターブベース加速でAメロへ帰還',
      bars: [
        {
          barIndex: 0,
          chord: 'Abmaj7',
          ch1: [],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.82 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.84, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Bb',
          ch1: [],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.82 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.84 },
        },
        {
          barIndex: 2,
          chord: 'Cm7',
          ch1: [],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.70 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.84 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.86 },
        },
        {
          barIndex: 3,
          chord: 'Gm7',
          ch1: [],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.70 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.84 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.86 },
        },
        {
          barIndex: 4,
          chord: 'Abmaj7',
          ch1: [],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.72 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88, crashOnBeat0: true },
        },
        {
          barIndex: 5,
          chord: 'Bb',
          ch1: [],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.73 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 6,
          chord: 'Fm7',
          ch1: [],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.75 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 }, // 終盤2小節でベース駆動を解禁して加速!
          ch4: { preset: 'DNB_BREAK', velocity: 0.90 },
        },
        {
          barIndex: 7,
          chord: 'G7',
          ch1: [],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.77 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.90 },
          ch4: { preset: 'FILL_IN', velocity: 0.92 },
        },
      ],
    },
  ],
};
