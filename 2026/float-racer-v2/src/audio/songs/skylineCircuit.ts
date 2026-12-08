import { SongData } from '../SongTypes';

/**
 * Course 1 (SKYLINE CIRCUIT) BGM: "METROPOLIS VELOCITY"
 *
 * === 作曲方針 & 骨格音（キー音）設計 ===
 * - テーマ: 晴天未来都市のクール＆爽快アーバンフュージョン（牧歌的さを排除した都会的グルーヴ＋爽やかなブラス開放感）
 * - BPM: 164 (secPerBeat=0.366s) / Key: D major（Bm7起点・Cmaj7借用和音で都会的クールさを演出）
 * - 先取音（アンティシペーション）方針: 【導入する（スパイス運用）】
 *   要所の小節跨ぎに beat: 3.5 先取音を使って164 BPMのスピード感を出しつつ、大着地（終止）は安定トライアド（1・3・5度）へ下降着地させる。
 * - 骨格音＆役割構成:
 *   - INTRO (2小節): テンポ組だけのクールな前奏（ch1 REST / スラップベース＋16ビート＋透明パッド）。
 *   - A_MELO (8小節, REPEAT_4X2): ch1=HYBRID / ch2=SUSTAIN(PAD_HOLD) / ch3=DRIVE(SLAP_FUNK_16TH) / ch4=DRIVE(SIXTEEN_GROOVE)。
 *     完全5度跳躍(B4->F#5 / D5->A5)から一方向下降する明快な都会的アーク(B4..A5、唯一ピークA5はBar 4)。終止はA7安定トライアド(E5 / C#5)へ解決。
 *   - B_MELO (8小節, REPEAT_2X2_2X2): ch1=HYBRID / ch2=DRIVE(ARP16_UP) / ch3=SUSTAIN(PEDAL_WHOLE) / ch4=DRIVE(SIXTEEN_GROOVE)。
 *     2小節周期の上昇骨格(B4..B5、唯一ピークB5はBar 6)。全4回の着地をすべてコードの安定5度(E5 / F#5 / F#5 / E5)へ下降着地。
 *   - CHORUS (8小節, REPEAT_4X2): ch1=SUSTAIN / ch2=DRIVE(ARP16_UPDOWN) / ch3=DRIVE(OCTAVE_8TH) / ch4=DRIVE(FAST_ROCK)。
 *     開放型・1拍目高音キー(B5、唯一ピークD6はBar 6)＋A6トライアド上昇跳躍(E5->A5->C#6->D6)＋強拍安定着地(Bm7: D5 / A7: E5)。
 */
export const SKYLINE_CIRCUIT_SONG: SongData = {
  id: 'skyline-circuit',
  title: 'METROPOLIS VELOCITY',
  courseTheme: 'SKYLINE CIRCUIT（晴天未来都市・クール＆爽快アーバンフュージョン）',
  profile: 'RACE',
  bpm: 164,
  key: 'D',
  scale: ['D', 'E', 'F#', 'G', 'A', 'B', 'C#'],
  loopStartSectionId: 'sec_a_melo',
  instruments: {
    ch1: 'synthBrass',
    ch2: 'crystalBell',
    ch3: 'slapBass',
  },
  sections: [
    {
      id: 'sec_intro',
      type: 'INTRO',
      roleMap: { ch1: 'REST', ch2: 'SUSTAIN', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: '2小節のテンポ組だけのクールな前奏（スラップベース＋16ビート＋透明パッド）で都会的に走り出す',
      bars: [
        {
          barIndex: 0,
          chord: 'Bm7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'SLAP_FUNK_16TH', velocity: 0.88 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.86, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'A7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.6 },
          ch3: { preset: 'SLAP_FUNK_16TH', velocity: 0.9 },
          ch4: { preset: 'FILL_IN', velocity: 0.88 },
        },
      ],
    },
    {
      id: 'sec_a_melo',
      type: 'A_MELO',
      phraseForm: 'REPEAT_4X2',
      roleMap: { ch1: 'HYBRID', ch2: 'SUSTAIN', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: '4小節×2回(REPEAT_4X2)。完全5度跳躍(B4->F#5 / D5->A5)＋一方向下降アークでジグザグを解消し、A7安定トライアド(E5 / C#5)へ着地',
      bars: [
        // --- 前半4小節 (Bar 0..3): Bm7 -> Em7 -> Gmaj7 -> A7 ---
        {
          barIndex: 0,
          chord: 'Bm7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'B4', velocity: 0.92, fx: 'STACCATO' }, // 都会的アタック(Bm7 ルート)
            { beat: 0.5, duration: 1.5, pitch: 'F#5', velocity: 0.96, fx: 'VIBRATO' }, // +7半音(完全5度跳躍! Bm7 5度)
            { beat: 2.0, duration: 0.5, pitch: 'E5', velocity: 0.92 }, // ギャップ・フィル一方向下降
            { beat: 2.5, duration: 1.0, pitch: 'D5', velocity: 0.94 },
            { beat: 3.5, duration: 1.5, pitch: 'E5', velocity: 0.96, fx: 'VIBRATO' }, // beat 3.5先取音(Bm7 11th -> Em7 ルート)
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'SLAP_FUNK_16TH', velocity: 0.88 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.86, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Em7',
          ch1: [
            // beat 0.0..1.0 は前小節の E5 跨ぎ
            { beat: 1.0, duration: 0.5, pitch: 'D5', velocity: 0.92 }, // 一方向下降
            { beat: 1.5, duration: 1.5, pitch: 'B4', velocity: 0.94, fx: 'VIBRATO' }, // Em7 5度(抑圧低音キー)
            { beat: 3.0, duration: 0.5, pitch: 'D5', velocity: 0.92 }, // Bar 2 へリードイン上昇
            { beat: 3.5, duration: 0.5, pitch: 'E5', velocity: 0.94 },
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'SLAP_FUNK_16TH', velocity: 0.88 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.86 },
        },
        {
          barIndex: 2,
          chord: 'Gmaj7',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'F#5', velocity: 0.97, fx: 'BEND_UP' }, // Gmaj7 長7度カラーノート
            { beat: 1.5, duration: 1.0, pitch: 'G5', velocity: 0.95 }, // 頂点へ一瞬持ち上げ
            { beat: 2.5, duration: 1.0, pitch: 'F#5', velocity: 0.94 }, // 下降して着地へ
            { beat: 3.5, duration: 3.5, pitch: 'E5', velocity: 0.96, fx: 'VIBRATO' }, // beat 3.5先取音(Gmaj7 13th -> A7 5度) 下降3.5拍大着地!
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.6 },
          ch3: { preset: 'SLAP_FUNK_16TH', velocity: 0.88 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.86 },
        },
        {
          barIndex: 3,
          chord: 'A7',
          ch1: [
            // beat 0.0..3.0 は前小節の E5(A7 5度)が伸び切り、beat 3.0..3.5 の0.5拍ブレス -> ピックアップで後半へ!
            { beat: 3.5, duration: 0.5, pitch: 'E5', velocity: 0.94 },
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.6 },
          ch3: { preset: 'SLAP_FUNK_16TH', velocity: 0.88 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.86 },
        },
        // --- 後半4小節 (Bar 4..7): Bm7 -> Em7 -> Cmaj7(クール借用和音) -> A7 ---
        {
          barIndex: 4,
          chord: 'Bm7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'D5', velocity: 0.94, fx: 'STACCATO' }, // 同一リズムで一段高く!
            { beat: 0.5, duration: 1.5, pitch: 'A5', velocity: 1.0, fx: 'VIBRATO' }, // +7半音(完全5度跳躍! Aメロ唯一ピーク A5, Bm7 短7度)
            { beat: 2.0, duration: 0.5, pitch: 'G5', velocity: 0.94 }, // 迷いのない一方向下降
            { beat: 2.5, duration: 1.0, pitch: 'F#5', velocity: 0.95 },
            { beat: 3.5, duration: 1.5, pitch: 'E5', velocity: 0.96, fx: 'VIBRATO' }, // beat 3.5先取音(Bm7 11th -> Em7 ルート)
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.6 },
          ch3: { preset: 'SLAP_FUNK_16TH', velocity: 0.88 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.86 },
        },
        {
          barIndex: 5,
          chord: 'Em7',
          ch1: [
            // beat 0.0..1.0 は前小節の E5 跨ぎ
            { beat: 1.0, duration: 0.5, pitch: 'D5', velocity: 0.93 }, // そのまま一方向下降
            { beat: 1.5, duration: 1.5, pitch: 'B4', velocity: 0.94, fx: 'VIBRATO' }, // Em7 5度で低く構える
            { beat: 3.0, duration: 0.5, pitch: 'D5', velocity: 0.93 }, // Cmaj7 へ上昇リードイン
            { beat: 3.5, duration: 0.5, pitch: 'E5', velocity: 0.95 },
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.6 },
          ch3: { preset: 'SLAP_FUNK_16TH', velocity: 0.88 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.86 },
        },
        {
          barIndex: 6,
          chord: 'Cmaj7',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'G5', velocity: 0.98, fx: 'BEND_UP' }, // Cmaj7 5度で都会的色彩
            { beat: 1.5, duration: 1.0, pitch: 'F#5', velocity: 0.95 }, // 一方向下降
            { beat: 2.5, duration: 1.5, pitch: 'E5', velocity: 0.94 }, // Cmaj7 3度 -> Bar 7 強拍着地へ
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.62 },
          ch3: { preset: 'SLAP_FUNK_16TH', velocity: 0.88 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.86 },
        },
        {
          barIndex: 7,
          chord: 'A7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'C#5', velocity: 0.96, fx: 'VIBRATO' }, // A7 長3度(安定トライアド, 1.28s)へ下降強拍着地 -> 次Bメロ頭 D5 へ半音解決!
            // beat 3.5..4.0 は0.5拍ブレス＆FILL_IN!
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'FILL_IN', velocity: 0.88 },
        },
      ],
    },
    {
      id: 'sec_b_melo',
      type: 'B_MELO',
      phraseForm: 'REPEAT_2X2_2X2',
      roleMap: { ch1: 'HYBRID', ch2: 'DRIVE', ch3: 'SUSTAIN', ch4: 'DRIVE' },
      intent: '2小節×4(REPEAT_2X2_2X2)。付点シンコペ＋完全4度・5度跳躍の上昇Bメロ(B4〜B5、唯一ピークBar 6)。全着地を安定5度トライアドへ下降解決',
      bars: [
        // --- 1回目 (Bar 0..1): Gmaj7 -> A6 ---
        {
          barIndex: 0,
          chord: 'Gmaj7',
          ch1: [
            { beat: 0.0, duration: 0.75, pitch: 'D5', velocity: 0.92, fx: 'STACCATO' }, // A7 C#5 から半音上行解決!
            { beat: 0.75, duration: 0.75, pitch: 'B4', velocity: 0.9 },
            { beat: 1.5, duration: 2.0, pitch: 'F#5', velocity: 0.96, fx: 'VIBRATO' }, // +7半音(完全5度跳躍! Gmaj7 長7度)
            { beat: 3.5, duration: 3.5, pitch: 'E5', velocity: 0.96, fx: 'VIBRATO' }, // ギャップ・フィル下降着地(Gmaj7 13th -> A6 5度トライアド!)
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.84, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'A6',
          ch1: [
            // beat 0.0..3.0 は前小節の E5(A6 5度)伸び切り -> beat 3.0..4.0 は1.0拍ブレス
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.84 },
        },
        // --- 2回目 (Bar 2..3): F#m7 -> Bm7 ---
        {
          barIndex: 2,
          chord: 'F#m7',
          ch1: [
            { beat: 0.0, duration: 0.75, pitch: 'F#5', velocity: 0.94, fx: 'STACCATO' },
            { beat: 0.75, duration: 0.75, pitch: 'E5', velocity: 0.92 },
            { beat: 1.5, duration: 2.0, pitch: 'A5', velocity: 0.98, fx: 'BEND_UP' }, // +5半音跳躍(F#m7 短3度)
            { beat: 3.5, duration: 3.5, pitch: 'F#5', velocity: 0.96, fx: 'VIBRATO' }, // 下降着地(Bm7 5度トライアド!)
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.84 },
        },
        {
          barIndex: 3,
          chord: 'Bm7',
          ch1: [
            // beat 0.0..3.0 は前小節の F#5 伸び切り -> beat 3.0..4.0 は1.0拍ブレス
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.84 },
        },
        // --- 3回目 (Bar 4..5): Cmaj7(クールな浮遊感!) -> Bm7 ---
        {
          barIndex: 4,
          chord: 'Cmaj7',
          ch1: [
            { beat: 0.0, duration: 0.75, pitch: 'G5', velocity: 0.95, fx: 'STACCATO' },
            { beat: 0.75, duration: 0.75, pitch: 'E5', velocity: 0.92 },
            { beat: 1.5, duration: 2.0, pitch: 'A5', velocity: 0.98, fx: 'VIBRATO' }, // +5半音跳躍(Cmaj7 13th)
            { beat: 3.5, duration: 3.5, pitch: 'F#5', velocity: 0.96, fx: 'VIBRATO' }, // 下降着地(Cmaj7 #11 -> Bm7 5度トライアド!)
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.7 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.84 },
        },
        {
          barIndex: 5,
          chord: 'Bm7',
          ch1: [
            // beat 0.0..3.0 は前小節の F#5 伸び切り -> beat 3.0..4.0 は1.0拍ブレス
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.7 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'SIXTEEN_GROOVE', velocity: 0.84 },
        },
        // --- 4回目・サビ前ピーク (Bar 6..7): Em7 -> A7 ---
        {
          barIndex: 6,
          chord: 'Em7',
          ch1: [
            { beat: 0.0, duration: 0.75, pitch: 'A5', velocity: 0.96, fx: 'STACCATO' },
            { beat: 0.75, duration: 0.75, pitch: 'G5', velocity: 0.94 },
            { beat: 1.5, duration: 2.0, pitch: 'B5', velocity: 1.0, fx: 'BEND_UP' }, // Bメロ唯一の最高音 B5!
            { beat: 3.5, duration: 3.5, pitch: 'E5', velocity: 0.98, fx: 'VIBRATO' }, // -7半音(完全5度下降)で Em7 ルート -> A7 5度トライアドへドシッと着地!
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.72 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.88 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
        },
        {
          barIndex: 7,
          chord: 'A7',
          ch1: [
            // beat 0.0..3.0 は前小節の E5(A7 5度)伸び切り -> beat 3.0..4.0 は1.0拍ブレス＆FILL_INでサビ爆発!
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.72 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.88 },
          ch4: { preset: 'FILL_IN', velocity: 0.9 },
        },
      ],
    },
    {
      id: 'sec_chorus',
      type: 'CHORUS',
      phraseForm: 'REPEAT_4X2',
      roleMap: { ch1: 'SUSTAIN', ch2: 'DRIVE', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: '開放型クール＆爽快サビ(REPEAT_4X2)！1拍目高音キー(B5、唯一ピークD6)＋A6トライアド跳躍(E5->A5->C#6->D6)＋強拍安定着地(Bm7: D5 / A7: E5)',
      bars: [
        // --- サビ1回目 (Bar 0..3): Gmaj7 -> A6 -> F#m7 -> Bm7 ---
        {
          barIndex: 0,
          chord: 'Gmaj7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'B5', velocity: 0.98, fx: 'BEND_UP' }, // 開放型1拍目高音キー(Gmaj7 3度)
            { beat: 2.0, duration: 0.5, pitch: 'A5', velocity: 0.94 }, // 一方向下降
            { beat: 2.5, duration: 1.0, pitch: 'G5', velocity: 0.93 },
            { beat: 3.5, duration: 1.5, pitch: 'F#5', velocity: 0.96, fx: 'VIBRATO' }, // beat 3.5先取音(Gmaj7 長7度 -> A6 6度)
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'A6',
          ch1: [
            // beat 0.0..1.0 は前小節の F#5 跨ぎ
            { beat: 1.0, duration: 1.5, pitch: 'E5', velocity: 0.94, fx: 'VIBRATO' }, // A6 5度
            { beat: 2.5, duration: 1.0, pitch: 'B5', velocity: 0.97 }, // +7半音(完全5度跳躍! A6 9th)
            { beat: 3.5, duration: 0.5, pitch: 'A5', velocity: 0.96 }, // ギャップ・フィル下降で Bar 2 へ
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
        },
        {
          barIndex: 2,
          chord: 'F#m7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'A5', velocity: 0.98, fx: 'VIBRATO' }, // 1拍目キー音(F#m7 短3度)
            { beat: 2.0, duration: 1.0, pitch: 'G5', velocity: 0.94 }, // 滑らか下降
            { beat: 3.0, duration: 1.0, pitch: 'F#5', velocity: 0.94 }, // Bm7 D5 へ3度下降着地準備
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
        },
        {
          barIndex: 3,
          chord: 'Bm7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'D5', velocity: 0.96, fx: 'VIBRATO' }, // Bm7 短3度(安定トライアド, 1.28s)へ強拍下降大着地!
            // beat 3.5..4.0 は0.5拍キレよいブレスでサビ2回目へ!
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.7 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
        },
        // --- サビ2回目 (Bar 4..7): Gmaj7 -> A6 -> Dmaj7 -> A7 (Bar 6 唯一ピーク D6 -> 安定下降着地 E5!) ---
        {
          barIndex: 4,
          chord: 'Gmaj7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'B5', velocity: 0.98, fx: 'BEND_UP' }, // 同一フック反復!
            { beat: 2.0, duration: 0.5, pitch: 'A5', velocity: 0.95 },
            { beat: 2.5, duration: 1.0, pitch: 'G5', velocity: 0.94 },
            { beat: 3.5, duration: 1.5, pitch: 'F#5', velocity: 0.97, fx: 'VIBRATO' }, // beat 3.5先取音
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.7 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86, crashOnBeat0: true },
        },
        {
          barIndex: 5,
          chord: 'A6',
          ch1: [
            // beat 0.0..1.0 は前小節の F#5 跨ぎ
            { beat: 1.0, duration: 1.5, pitch: 'E5', velocity: 0.95, fx: 'VIBRATO' }, // A6 5度
            { beat: 2.5, duration: 1.0, pitch: 'A5', velocity: 0.97 }, // +5半音(完全4度) A6ルート
            { beat: 3.5, duration: 0.5, pitch: 'C#6', velocity: 0.98 }, // +4半音 A6長3度(E5->A5->C#6 トライアド上昇でD6へ!)
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.7 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
        },
        {
          barIndex: 6,
          chord: 'Dmaj7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'D6', velocity: 1.0, fx: 'BEND_UP' }, // サビ唯一の最高音 D6(トニック主音)!
            { beat: 2.0, duration: 1.0, pitch: 'B5', velocity: 0.96 }, // 一方向下降
            { beat: 3.0, duration: 1.0, pitch: 'A5', velocity: 0.95 }, // Dmaj7 5度 -> Bar 7 E5 へ完全4度下降準備
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.7 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
        },
        {
          barIndex: 7,
          chord: 'A7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'E5', velocity: 0.98, fx: 'VIBRATO' }, // -5半音(完全4度下降, 1.28s)で A7 5度トライアドへ堂々強拍着地!
            // beat 3.5..4.0 は0.5拍ブレス＆FILL_INでAメロへ!
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.72 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.88 },
          ch4: { preset: 'FILL_IN', velocity: 0.9 },
        },
      ],
    },
  ],
};
