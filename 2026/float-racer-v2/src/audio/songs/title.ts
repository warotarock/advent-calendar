import { SongData } from '../SongTypes';

/**
 * Title / Menu BGM: "IRON IGNITION" (Hard-Boiled Grand Prix Theme)
 *
 * === 作曲方針 & 骨格音（キー音）設計 ===
 * - テーマ: ハードボイルドで力強い中低音ディストーションギターGPオープニング（ユーザー口笛・ハミングモチーフ反映版）
 * - BPM: 154 (secPerBeat=0.390s) / Key: Dm -> +3半音転調 Fm -> 下降クリシェ・ブリッジ(Fm->Dm) -> 静の休みパート -> Dm Aメロへ帰還
 * - 先取音（アンティシペーション）方針: 【導入する（スパイス運用）】
 *   要所の小節跨ぎに beat: 3.5 先取音を使って疾走感を出し、4小節・8小節の大着地は原則小節頭(beat: 0.0)の安定トライアド強拍着地とする。
 * - 役割の動的切り替え & ハミングモチーフ配置:
 *   - INTRO (5小節): ハードボイルド・低音キメリフ×2回（Bar 0〜1）→ 伸ばしを削った半小節版キメリフ×2回（Bar 2）→ 半拍1音の2小節連続上昇（Bar 3〜4: A3→A5）＋Bar 4スネア＆タムフィルイン（ベースなし）で本編へ爆発突入。
 *   - A_MELO (8小節, REPEAT_4X2): ch1=SUSTAIN / ch2=SUSTAIN(PAD_HOLD) / ch3=DRIVE(ROOT_8TH_DRIVE) / ch4=DRIVE(FAST_ROCK)。
 *     ハミング前半モチーフ（1.5拍長音->細かく動いて着地）＋中盤リフ（1.5+0.5+0.5+1.5）をDm7->Bbmaj7->Gm7->A7で展開。
 *   - B_MELO (8小節, REPEAT_2X2_2X2): ch1=HYBRID / ch2=DRIVE(ARP16_UP) / ch3=SUSTAIN(PEDAL_WHOLE) / ch4=DRIVE(FAST_ROCK)。
 *     ハミング4回繰り返しモチーフ（1・2音目隙間＋3・4音目1.0拍＋5音目1.25拍＋3.25拍休符）を2小節×4回(頂点F5->G5->F5->A5)で展開し、C7導音E5からFmサビへ爆発接続。
 *   - CHORUS (8小節, REPEAT_4X2): +3半音転調(Fm)。ch1=SUSTAIN / ch2=DRIVE(ARP16_UPDOWN) / ch3=DRIVE(OCTAVE_8TH) / ch4=DRIVE(FAST_ROCK)。
 *     ハミング後半クライマックス（2.0+1.0+0.5+2.5拍跨ぎ大伸び）を軸に完全5度跳躍(C5->G5)＋一方向下降アーク＋Fm7安定着地(C5)。
 *   - BRIDGE (4小節, SOLO_SHOWCASE): サビ冒頭と同じ4音構成(2.0+1.0+0.5+0.5)でDbmaj7->Eb6->Fm7->Gm7と4小節連続で上がり調子に駆け上がり失速を完全解消。
 *   - BRIDGE_SOLO (4小節, SOLO_SHOWCASE): 4小節かけて雄大な長音でフィニッシュ（Bbmaj7->C->Dm7->A7）。最終A5(6拍)が休止パートへ溶け込む。
 *   - INTERLUDE (4小節, TENSION_BREAK): Bar 0でA5の余韻が消える直前(beat 2.0)までドラムを休ませ、そこから段階的にビルドアップしてAメロへ爆発帰還。
 */
export const TITLE_SONG: SongData = {
  id: 'title',
  title: 'IRON IGNITION',
  courseTheme: 'タイトル／ハードボイルドGPオープニング（重厚ディストーションギター＆高速ビート）',
  profile: 'TITLE',
  bpm: 154,
  key: 'Dm',
  scale: ['D', 'E', 'F', 'G', 'A', 'Bb', 'C'],
  loopStartSectionId: 'sec_a_melo',
  instruments: {
    ch1: 'overdriveLead',
    ch2: 'synthBrass',
    ch3: 'electricBass',
  },
  sections: [
    {
      id: 'sec_intro',
      type: 'INTRO',
      roleMap: { ch1: 'HYBRID', ch2: 'REST', ch3: 'REST', ch4: 'REST' },
      intent: '4小節のハードボイルド導入。Bar 0〜1は重厚な低音キメリフ×2回(D4-D4-F4 / D4-D4-A4＋1拍の間合い)で構え、Bar 2〜3の半拍1音・2小節連続上昇(A3->A5)＋Bar 3スネア＆タムフィルイン(ベースなし)で本編へ爆発突入',
      bars: [
        {
          barIndex: 0,
          chord: 'Dm',
          ch1: [
            // ハードボイルド低音キメリフ1回目: 「ダッ・ダッ・ダーーーーン！（1拍の間合い）」
            { beat: 0.0, duration: 0.5, pitch: 'D4', velocity: 0.96, fx: 'STACCATO' },
            { beat: 0.5, duration: 0.5, pitch: 'D4', velocity: 0.96, fx: 'STACCATO' },
            { beat: 1.0, duration: 2.0, pitch: 'F4', velocity: 1.0, fx: 'BEND_UP' }, // Dm 短3度で低く太く唸る
            // beat 3.0..4.0 は1拍の硬派な無音の間合い
          ],
          ch2: [],
          ch3: [],
          ch4: [],
        },
        {
          barIndex: 1,
          chord: 'Bbmaj7',
          ch1: [
            // ハードボイルド低音キメリフ2回目: 「ダッ・ダッ・ダーーーーン！（5度A4へ引き上げ＋1拍の間合い）」
            { beat: 0.0, duration: 0.5, pitch: 'D4', velocity: 0.98, fx: 'STACCATO' },
            { beat: 0.5, duration: 0.5, pitch: 'D4', velocity: 0.98, fx: 'STACCATO' },
            { beat: 1.0, duration: 2.0, pitch: 'A4', velocity: 1.0, fx: 'BEND_UP' }, // パワー感あるA4(Bbmaj7 長7度)
            // beat 3.0..4.0 は1拍の溜めの間合い -> Bar 2 の倍速リフへ!
          ],
          ch2: [],
          ch3: [],
          ch4: [],
        },
        {
          barIndex: 2,
          chord: 'Dm',
          ch1: [
            // 冒頭2音は同じ速さ(0.5拍ずつ)のまま、伸ばしを削って半小節(2.0拍)×2回に凝縮!
            { beat: 0.0, duration: 0.5, pitch: 'D4', velocity: 0.96, fx: 'STACCATO' }, // 短縮1回目
            { beat: 0.5, duration: 0.5, pitch: 'D4', velocity: 0.96, fx: 'STACCATO' },
            { beat: 1.0, duration: 0.75, pitch: 'F4', velocity: 1.0, fx: 'BEND_UP' }, // 伸ばしを0.75拍へ短縮(+0.25拍のキレ目)
            { beat: 2.0, duration: 0.5, pitch: 'D4', velocity: 0.98, fx: 'STACCATO' }, // 短縮2回目
            { beat: 2.5, duration: 0.5, pitch: 'D4', velocity: 0.98, fx: 'STACCATO' },
            { beat: 3.0, duration: 0.75, pitch: 'A4', velocity: 1.0, fx: 'BEND_UP' }, // 伸ばしを0.75拍へ短縮 -> Bar 3 の連続上昇へ!
          ],
          ch2: [],
          ch3: [],
          ch4: [],
        },
        {
          barIndex: 3,
          chord: 'Gm7',
          ch1: [
            // 2小節連続上昇・1小節目（半拍に1音＝8分音符で A3 -> A4 へ1オクターブ上昇）
            { beat: 0.0, duration: 0.5, pitch: 'A3', velocity: 0.84 },
            { beat: 0.5, duration: 0.5, pitch: 'Bb3', velocity: 0.85 },
            { beat: 1.0, duration: 0.5, pitch: 'C4', velocity: 0.86 },
            { beat: 1.5, duration: 0.5, pitch: 'D4', velocity: 0.87 },
            { beat: 2.0, duration: 0.5, pitch: 'E4', velocity: 0.88 },
            { beat: 2.5, duration: 0.5, pitch: 'F4', velocity: 0.89 },
            { beat: 3.0, duration: 0.5, pitch: 'G4', velocity: 0.9 },
            { beat: 3.5, duration: 0.5, pitch: 'A4', velocity: 0.91 },
          ],
          ch2: [],
          ch3: [],
          ch4: [],
        },
        {
          barIndex: 4,
          chord: 'A7',
          ch1: [
            // 2小節連続上昇・2小節目（半拍に1音で Bb4 -> G5 -> G#5 -> A5 とクロマチック押し込み上昇!）
            { beat: 0.0, duration: 0.5, pitch: 'Bb4', velocity: 0.92 },
            { beat: 0.5, duration: 0.5, pitch: 'C5', velocity: 0.93 },
            { beat: 1.0, duration: 0.5, pitch: 'D5', velocity: 0.94 },
            { beat: 1.5, duration: 0.5, pitch: 'E5', velocity: 0.95 },
            { beat: 2.0, duration: 0.5, pitch: 'F5', velocity: 0.96 },
            { beat: 2.5, duration: 0.5, pitch: 'G5', velocity: 0.98 },
            { beat: 3.0, duration: 0.5, pitch: 'G#5', velocity: 0.99 },
            { beat: 3.5, duration: 0.5, pitch: 'A5', velocity: 1.0 },
          ],
          ch2: [],
          ch3: [], // ベースは使わずギター＋ドラムフィルだけで押し切る!
          ch4: [
            // 2小節目頭からスネア＆タムフィルインがクレッシェンドで入って本編へ爆発突入!
            { beat: 0.0, duration: 0.25, pitch: 'SNARE', velocity: 0.64 },
            { beat: 0.5, duration: 0.25, pitch: 'TOM_LO', velocity: 0.68 },
            { beat: 1.0, duration: 0.25, pitch: 'SNARE', velocity: 0.72 },
            { beat: 1.5, duration: 0.25, pitch: 'TOM_HI', velocity: 0.76 },
            { beat: 2.0, duration: 0.25, pitch: 'SNARE', velocity: 0.8 },
            { beat: 2.25, duration: 0.25, pitch: 'SNARE', velocity: 0.84 },
            { beat: 2.5, duration: 0.25, pitch: 'TOM_HI', velocity: 0.88 },
            { beat: 2.75, duration: 0.25, pitch: 'TOM_HI', velocity: 0.9 },
            { beat: 3.0, duration: 0.25, pitch: 'SNARE', velocity: 0.94 },
            { beat: 3.25, duration: 0.25, pitch: 'TOM_LO', velocity: 0.96 },
            { beat: 3.5, duration: 0.25, pitch: 'SNARE', velocity: 0.98 },
            { beat: 3.75, duration: 0.25, pitch: 'SNARE', velocity: 1.0 },
          ],
        },
      ],
    },
    {
      id: 'sec_a_melo',
      type: 'A_MELO',
      phraseForm: 'REPEAT_4X2',
      roleMap: { ch1: 'SUSTAIN', ch2: 'SUSTAIN', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: 'ハミング前半モチーフ(長音->細かく動いてトニックD5着地)＋中盤リフ(1.5+0.5+0.5+1.5)をDm7->Bbmaj7->Gm7->A7で展開',
      bars: [
        // --- 前半4小節 (Bar 0..3): Dm7 -> Bbmaj7 -> Gm7 -> A7 ---
        {
          barIndex: 0,
          chord: 'Dm7',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'A4', velocity: 0.96, fx: 'VIBRATO' }, // ハミング前半モチーフ: 1拍目長音
            { beat: 1.5, duration: 0.5, pitch: 'G4', velocity: 0.9 }, // 谷型に降りて戻る
            { beat: 2.0, duration: 0.5, pitch: 'F4', velocity: 0.9 },
            { beat: 2.5, duration: 0.5, pitch: 'G4', velocity: 0.92 },
            { beat: 3.0, duration: 0.5, pitch: 'A4', velocity: 0.94 },
            { beat: 3.5, duration: 1.5, pitch: 'C5', velocity: 0.98, fx: 'VIBRATO' }, // beat 3.5先取音(Dm7 短7度 -> Bbmaj7 9度)
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.54 },
          ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.92 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Bbmaj7',
          ch1: [
            // beat 0.0..1.0 は前小節の C5 跨ぎ
            { beat: 1.0, duration: 2.5, pitch: 'D5', velocity: 0.98, fx: 'VIBRATO' }, // トニック主音D5(Bbmaj7 3度)で着地(0.97s)
            // beat 3.5..4.0 は0.5拍のキレよいブレス
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.54 },
          ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.92 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
        },
        {
          barIndex: 2,
          chord: 'Gm7',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'D5', velocity: 0.98, fx: 'BEND_UP' }, // ハミング中盤リフ: 「トゥー・トゥ・ティ・トゥー」
            { beat: 1.5, duration: 0.5, pitch: 'C5', velocity: 0.92 },
            { beat: 2.0, duration: 0.5, pitch: 'Bb4', velocity: 0.92 },
            { beat: 2.5, duration: 1.5, pitch: 'D5', velocity: 0.96, fx: 'VIBRATO' },
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56 },
          ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.92 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
        },
        {
          barIndex: 3,
          chord: 'A7',
          ch1: [
            { beat: 0.0, duration: 3.0, pitch: 'A4', velocity: 0.98, fx: 'VIBRATO' }, // -5半音(完全4度下降)でA7ルートへ強拍大着地(1.17s)
            // beat 3.0..4.0 は1.0拍のキレよいブレス
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.92 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
        },
        // --- 後半4小節 (Bar 4..7): Dm7 -> Bbmaj7 -> Gm7 -> A7 (Bar 6 唯一ピーク F5 -> A7 ルート A4 着地でBメロへ!) ---
        {
          barIndex: 4,
          chord: 'Dm7',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'A4', velocity: 0.96, fx: 'VIBRATO' }, // 同一前半モチーフ反復
            { beat: 1.5, duration: 0.5, pitch: 'G4', velocity: 0.9 },
            { beat: 2.0, duration: 0.5, pitch: 'F4', velocity: 0.9 },
            { beat: 2.5, duration: 0.5, pitch: 'G4', velocity: 0.92 },
            { beat: 3.0, duration: 0.5, pitch: 'A4', velocity: 0.94 },
            { beat: 3.5, duration: 1.5, pitch: 'C5', velocity: 0.98, fx: 'VIBRATO' }, // beat 3.5先取音
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56 },
          ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.92 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88, crashOnBeat0: true },
        },
        {
          barIndex: 5,
          chord: 'Bbmaj7',
          ch1: [
            // beat 0.0..1.0 は前小節の C5 跨ぎ
            { beat: 1.0, duration: 2.5, pitch: 'D5', velocity: 0.98, fx: 'VIBRATO' }, // トニック主音D5で着地(0.97s)
            // beat 3.5..4.0 は0.5拍ブレス
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.92 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
        },
        {
          barIndex: 6,
          chord: 'Gm7',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'F5', velocity: 1.0, fx: 'BEND_UP' }, // Aメロ唯一の最高音 F5(Gm7 短7度)!
            { beat: 1.5, duration: 0.5, pitch: 'D5', velocity: 0.95 }, // 同じ中盤リフで展開
            { beat: 2.0, duration: 0.5, pitch: 'C5', velocity: 0.94 },
            { beat: 2.5, duration: 1.5, pitch: 'D5', velocity: 0.96, fx: 'VIBRATO' },
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.6 },
          ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.94 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
        },
        {
          barIndex: 7,
          chord: 'A7',
          ch1: [
            { beat: 0.0, duration: 3.5, pitch: 'A4', velocity: 0.98, fx: 'VIBRATO' }, // -5半音(完全4度下降)でA7ルートへ着地 -> Bメロへ!
            // beat 3.5..4.0 は0.5拍ブレス＆ドラムFILL_IN
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.96 },
          ch4: { preset: 'FILL_IN', velocity: 0.92 },
        },
      ],
    },
    {
      id: 'sec_b_melo',
      type: 'B_MELO',
      phraseForm: 'REPEAT_2X2_2X2',
      roleMap: { ch1: 'HYBRID', ch2: 'DRIVE', ch3: 'SUSTAIN', ch4: 'DRIVE' },
      intent: 'ハミング4回繰り返しモチーフ（1音目→隙間→低い2音目→隙間→3・4音目1.0拍で4音目を上げ、5音目1.25拍＋3.25拍休符で2小節に収める）を4回展開(頂点F5->G5->F5->A5)',
      bars: [
        // --- 1回目 (Bar 0..1): Bbmaj7 -> C ---
        {
          barIndex: 0,
          chord: 'Bbmaj7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'D5', velocity: 0.93, fx: 'STACCATO' }, // 1音目（後に0.25拍隙間）
            { beat: 0.75, duration: 0.5, pitch: 'Bb4', velocity: 0.9, fx: 'STACCATO' }, // 低い2音目（後に0.25拍隙間）
            { beat: 1.5, duration: 1.0, pitch: 'D5', velocity: 0.95, fx: 'BEND_UP' }, // 3音目(1.0拍)
            { beat: 2.5, duration: 1.0, pitch: 'F5', velocity: 0.99 }, // 4音目(1.0拍・上げる!)
            { beat: 3.5, duration: 1.25, pitch: 'C5', velocity: 0.96 }, // 5音目(1.25拍・次小節0.75まで、Cルート)
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.62 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'C',
          ch1: [
            // beat 0.0..0.75 は前小節の5音目(C5)、beat 0.75..4.0 は3.25拍の休符
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.62 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
        },
        // --- 2回目 (Bar 2..3): Dm7 -> Am7 ---
        {
          barIndex: 2,
          chord: 'Dm7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'C5', velocity: 0.93, fx: 'STACCATO' }, // 1音目（隙間）
            { beat: 0.75, duration: 0.5, pitch: 'A4', velocity: 0.9, fx: 'STACCATO' }, // 低い2音目（隙間）
            { beat: 1.5, duration: 1.0, pitch: 'D5', velocity: 0.96, fx: 'BEND_UP' }, // 3音目(1.0拍)
            { beat: 2.5, duration: 1.0, pitch: 'G5', velocity: 0.99 }, // 4音目(1.0拍・上げる!)
            { beat: 3.5, duration: 1.25, pitch: 'E5', velocity: 0.96 }, // 5音目(1.25拍・次小節0.75まで、Am7 5度)
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
        },
        {
          barIndex: 3,
          chord: 'Am7',
          ch1: [
            // beat 0.0..0.75 は前小節の5音目(E5)、beat 0.75..4.0 は3.25拍の休符
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
        },
        // --- 3回目 (Bar 4..5): Bbmaj7 -> C ---
        {
          barIndex: 4,
          chord: 'Bbmaj7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'D5', velocity: 0.93, fx: 'STACCATO' }, // 1音目（後に0.25拍隙間）
            { beat: 0.75, duration: 0.5, pitch: 'Bb4', velocity: 0.9, fx: 'STACCATO' }, // 低い2音目（後に0.25拍隙間）
            { beat: 1.5, duration: 1.0, pitch: 'D5', velocity: 0.95, fx: 'BEND_UP'  }, // 3音目(1.0拍)
            { beat: 2.5, duration: 1.0, pitch: 'F5', velocity: 0.99 }, // 4音目(1.0拍・上げる!)
            { beat: 3.5, duration: 1.25, pitch: 'C5', velocity: 0.96 }, // 5音目(1.25拍・次小節0.75まで、Cルート)
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.62 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86, crashOnBeat0: true },
        },
        {
          barIndex: 5,
          chord: 'C',
          ch1: [
            // beat 0.0..0.75 は前小節の5音目(C5)、beat 0.75..4.0 は3.25拍の休符
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.62 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.86 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.86 },
        },
        // --- 4回目・サビ前ピーク (Bar 6..7): Bbmaj7 -> C7 ---
        {
          barIndex: 6,
          chord: 'Bbmaj7',
          ch1: [
            { beat: 0.0, duration: 0.5, pitch: 'F5', velocity: 0.97, fx: 'STACCATO' }, // 1音目（隙間）
            { beat: 0.75, duration: 0.5, pitch: 'D5', velocity: 0.94, fx: 'STACCATO' }, // 低い2音目（隙間）
            { beat: 1.5, duration: 1.0, pitch: 'F5', velocity: 0.97 }, // 3音目(1.0拍)
            { beat: 2.5, duration: 1.0, pitch: 'A5', velocity: 1.0, fx: 'BEND_UP' }, // 4音目(1.0拍・最高音A5へ上げる!)
            { beat: 3.5, duration: 1.25, pitch: 'E5', velocity: 0.99 }, // 5音目(1.25拍・次小節0.75まで、C7導音3度 -> 次サビ頭F5へ半音解決!)
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.9 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.9 },
        },
        {
          barIndex: 7,
          chord: 'C7',
          ch1: [
            // beat 0.0..0.75 は前小節の5音目(E5)、beat 0.75..4.0 は3.25拍の休符＆FILL_INでFmサビへ爆発!
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.7 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.92 },
          ch4: { preset: 'FILL_IN', velocity: 0.94 },
        },
      ],
    },
    {
      id: 'sec_chorus',
      type: 'CHORUS',
      phraseForm: 'REPEAT_4X2',
      roleMap: { ch1: 'SUSTAIN', ch2: 'DRIVE', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: '+3半音転調(Fm)の開放型サビ(REPEAT_4X2)。ハミング後半クライマックス(2.0+1.0+0.5+2.5拍跨ぎ大伸び)＋完全5度跳躍(C5->G5)＋Fm7安定着地(C5)',
      bars: [
        // --- 転調サビ1回目 (Bar 0..3): Dbmaj7 -> Eb6 -> Cm7 -> Fm7 ---
        {
          barIndex: 0,
          chord: 'Dbmaj7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'F5', velocity: 0.98, fx: 'VIBRATO' }, // ハミング後半クライマックス: 「トゥーーー」
            { beat: 2.0, duration: 1.0, pitch: 'Eb5', velocity: 0.94 }, // 「トゥー」
            { beat: 3.0, duration: 0.5, pitch: 'C5', velocity: 0.92 }, // 「ティ」
            { beat: 3.5, duration: 2.5, pitch: 'G5', velocity: 1.0, fx: 'BEND_UP' }, // +7半音(完全5度跳躍!) 「トゥーーー」跨ぎ大伸び(Dbmaj7 #11 -> Eb6 3度)
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.64 }, // サビで16分アルペジオ解禁!
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.9 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Eb6',
          ch1: [
            // beat 0.0..2.0 は前小節の G5 が雄大に伸び切る
            { beat: 2.0, duration: 1.0, pitch: 'F5', velocity: 0.96 }, // ギャップ・フィル下降
            { beat: 3.0, duration: 1.0, pitch: 'Eb5', velocity: 0.94 }, // 一方向下降
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.9 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
        },
        {
          barIndex: 2,
          chord: 'Cm7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'Eb5', velocity: 0.96, fx: 'VIBRATO' }, // 1拍目キー音(Cm7 短3度)
            { beat: 2.0, duration: 1.0, pitch: 'D5', velocity: 0.93 },
            { beat: 3.0, duration: 1.0, pitch: 'C5', velocity: 0.95 }, // 一方向下降で着地へ
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.9 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
        },
        {
          barIndex: 3,
          chord: 'Fm7',
          ch1: [
            { beat: 0.0, duration: 3.0, pitch: 'C5', velocity: 0.96, fx: 'VIBRATO' }, // 強拍大着地(Fm7 5度, 1.17s)
            // beat 3.0..4.0 は1.0拍ブレスでサビ2回目へドーンと突入!
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.9 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
        },
        // --- 転調サビ2回目 (Bar 4..7): Dbmaj7 -> Eb6 -> Fm7 -> Fm7 (Bar 6 唯一ピーク Ab5 -> 安定トニック解決!) ---
        {
          barIndex: 4,
          chord: 'Dbmaj7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'F5', velocity: 0.98, fx: 'VIBRATO' }, // 同一フック反復!
            { beat: 2.0, duration: 1.0, pitch: 'Eb5', velocity: 0.94 },
            { beat: 3.0, duration: 0.5, pitch: 'C5', velocity: 0.93 },
            { beat: 3.5, duration: 2.5, pitch: 'G5', velocity: 1.0, fx: 'BEND_UP' }, // +7半音(完全5度跳躍!) 跨ぎ大伸び
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.92 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.9, crashOnBeat0: true },
        },
        {
          barIndex: 5,
          chord: 'Eb6',
          ch1: [
            // beat 0.0..2.0 は前小節の G5 伸び切り
            { beat: 2.0, duration: 1.0, pitch: 'F5', velocity: 0.96 }, // ギャップ・フィル下降
            { beat: 3.0, duration: 1.0, pitch: 'G5', velocity: 0.98 }, // 最高音 Ab5 へ滑らかリードイン上昇
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.92 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.9 },
        },
        {
          barIndex: 6,
          chord: 'Fm7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'Ab5', velocity: 1.0, fx: 'BEND_UP' }, // サビ唯一の最高音 Ab5(Fm7 短3度)!
            { beat: 2.0, duration: 1.0, pitch: 'G5', velocity: 0.96 },
            { beat: 3.0, duration: 1.0, pitch: 'F5', velocity: 0.96 }, // 迷いのない一方向下降
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.92 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.9 },
        },
        {
          barIndex: 7,
          chord: 'Fm7',
          ch1: [
            { beat: 0.0, duration: 3.0, pitch: 'C5', velocity: 0.98, fx: 'VIBRATO' }, // -5半音(完全4度下降)でFm7 5度へ堂々解決!
            // beat 3.0..4.0 は1.0拍の余韻ブレスでブリッジへ!
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.9 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
        },
      ],
    },
    {
      id: 'sec_bridge',
      type: 'BRIDGE',
      interludeStyle: 'SOLO_SHOWCASE',
      roleMap: { ch1: 'SUSTAIN', ch2: 'DRIVE', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: 'サビ冒頭と同じ小節跨ぎ4音構成(2.0+1.0+0.5+2.5拍跨ぎ)でDbmaj7->Fm7/Eb->Fm7->Gm7(骨格F5->G5->Ab5->Bb5)と4小節途切れず上がり調子で駆け上がる',
      bars: [
        {
          barIndex: 0,
          chord: 'Dbmaj7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'F5', velocity: 0.98, fx: 'VIBRATO' }, // サビ冒頭と同一4音構成(1段目: F5)
            { beat: 2.0, duration: 1.0, pitch: 'Eb5', velocity: 0.94 },
            { beat: 3.0, duration: 0.5, pitch: 'C5', velocity: 0.92 },
            { beat: 3.5, duration: 2.5, pitch: 'G5', velocity: 0.99, fx: 'BEND_UP' }, // +7半音跳躍! Bar 1 の beat 2.0 まで1本で伸びる(Dbmaj7 #11 -> Fm7/Eb 9度)
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.9 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Fm7/Eb',
          ch1: [
            // beat 0.0..2.0 は前小節の G5 が途切れず伸び切る(ベースは Eb で上昇維持!)
            { beat: 2.0, duration: 1.0, pitch: 'F5', velocity: 0.95 },
            { beat: 3.0, duration: 0.5, pitch: 'Eb5', velocity: 0.93 },
            { beat: 3.5, duration: 2.5, pitch: 'Ab5', velocity: 0.99, fx: 'BEND_UP' }, // +5半音跳躍! Bar 2 の beat 2.0 まで1本で伸びる(Fm7/Eb 短3度 -> Fm7 短3度)
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.9 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
        },
        {
          barIndex: 2,
          chord: 'Fm7',
          ch1: [
            // beat 0.0..2.0 は前小節の Ab5 が途切れず伸び切る
            { beat: 2.0, duration: 1.0, pitch: 'G5', velocity: 0.95 },
            { beat: 3.0, duration: 0.5, pitch: 'F5', velocity: 0.94 },
            { beat: 3.5, duration: 2.5, pitch: 'Bb5', velocity: 1.0, fx: 'BEND_UP' }, // +5半音跳躍! Bar 3 の beat 2.0 まで1本で伸びる(Fm7 11th -> Gm7 短3度)
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.92 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.9 },
        },
        {
          barIndex: 3,
          chord: 'Gm7',
          ch1: [
            // beat 0.0..2.0 は前小節の Bb5 が途切れず伸び切る(Dm側Gm7へ滑らかに転調!)
            { beat: 2.0, duration: 1.0, pitch: 'A5', velocity: 0.97 },
            { beat: 3.0, duration: 1.0, pitch: 'G5', velocity: 0.95 },
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.7 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.94 },
          ch4: { preset: 'FILL_IN', velocity: 0.92 },
        },
      ],
    },
    {
      id: 'sec_bridge_solo',
      type: 'BRIDGE',
      interludeStyle: 'SOLO_SHOWCASE',
      roleMap: { ch1: 'SUSTAIN', ch2: 'DRIVE', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: '4小節かけて雄大な長音でフィニッシュ(Bbmaj7->C->Dm7->A7)。前半A5->F5->G5で受け止め、後半D5->F5->A5(6拍)のトライアド長音開放で休止パートへ溶け込む',
      bars: [
        {
          barIndex: 0,
          chord: 'Bbmaj7',
          ch1: [
            { beat: 0.0, duration: 3.0, pitch: 'A5', velocity: 1.0, fx: 'BEND_UP' }, // 長音フィニッシュ1: Bbmaj7 長7度で3拍雄大に伸ばす
            { beat: 3.0, duration: 1.0, pitch: 'F5', velocity: 0.96 }, // 次小節 G5 へ同音途切れなく滑らか接続
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.92 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.9, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'C',
          ch1: [
            { beat: 0.0, duration: 4.0, pitch: 'G5', velocity: 0.98, fx: 'VIBRATO' }, // 長音フィニッシュ2: C 5度で3拍伸ばし
          ],
          ch2: { preset: 'ARP16_UPDOWN', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.9 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
        },
        {
          barIndex: 2,
          chord: 'Dm7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'D5', velocity: 0.96, fx: 'VIBRATO' }, // 長音フィニッシュ3: トニック主音D5(2拍)
            { beat: 2.0, duration: 2.0, pitch: 'F5', velocity: 0.98, fx: 'VIBRATO' }, // Dm7 短3度(2拍) -> A5へトライアド上昇!
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.9 },
          ch4: { preset: 'FAST_ROCK', velocity: 0.88 },
        },
        {
          barIndex: 3,
          chord: 'A7',
          ch1: [
            { beat: 0.0, duration: 6.0, pitch: 'A5', velocity: 1.0, fx: 'BEND_UP' }, // 最終開放ロングトーン(A5・6拍)! 次の休止パートBar 0(beat 2.0)まで余韻を被せる
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'OCTAVE_8TH', velocity: 0.92 },
          ch4: { preset: 'FILL_IN', velocity: 0.92 },
        },
      ],
    },
    {
      id: 'sec_interlude',
      type: 'INTERLUDE',
      interludeStyle: 'TENSION_BREAK',
      roleMap: { ch1: 'REST', ch2: 'SUSTAIN', ch3: 'SUSTAIN', ch4: 'DRIVE' },
      intent: '4小節のハードボイルド休止＆ビルドアップ。Bar 0はA5の余韻が消える直前(beat 2.0)までドラム休止し、ハイハット始動->Bar 1キック脈動->Bar 2ベース8分＆スネア連打->Bar 3 FILL_INでAメロへ帰還',
      bars: [
        {
          barIndex: 0,
          chord: 'Bbmaj7',
          ch1: [], // 前セクションの A5(6拍)が beat 2.0 まで伸びて消える
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.5 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.74 },
          ch4: [
            // beat 0.0 のクラッシュ余韻のあと beat 2.0 まで休止し、A5 が消える直前からハイハットで静かに始動!
            { beat: 0.0, duration: 0.5, pitch: 'CRASH', velocity: 0.76 },
            { beat: 2.0, duration: 0.25, pitch: 'HIHAT', velocity: 0.54 },
            { beat: 2.5, duration: 0.25, pitch: 'HIHAT', velocity: 0.6 },
            { beat: 3.0, duration: 0.25, pitch: 'HIHAT', velocity: 0.66 },
            { beat: 3.5, duration: 0.5, pitch: 'OPEN_HAT', velocity: 0.72 },
          ],
        },
        {
          barIndex: 1,
          chord: 'Gm7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56 },
          ch3: { preset: 'PEDAL_WHOLE', velocity: 0.8 },
          ch4: [
            // 第1段階: 4つ打ちキック＋裏打ちハイハット＋2・4拍スネアでグルーヴを立ち上げ
            { beat: 0.0, duration: 0.25, pitch: 'KICK', velocity: 0.78 },
            { beat: 0.5, duration: 0.25, pitch: 'HIHAT', velocity: 0.66 },
            { beat: 1.0, duration: 0.25, pitch: 'SNARE', velocity: 0.72 },
            { beat: 1.5, duration: 0.25, pitch: 'HIHAT', velocity: 0.68 },
            { beat: 2.0, duration: 0.25, pitch: 'KICK', velocity: 0.82 },
            { beat: 2.5, duration: 0.25, pitch: 'HIHAT', velocity: 0.72 },
            { beat: 3.0, duration: 0.25, pitch: 'SNARE', velocity: 0.78 },
            { beat: 3.5, duration: 0.25, pitch: 'OPEN_HAT', velocity: 0.76 },
          ],
        },
        {
          barIndex: 2,
          chord: 'A7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.64, tieSameChord: true },
          ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.9 }, // 第2段階: ベース8分駆動解禁!
          ch4: [
            // 4つ打ちキック＋8分スネア連打クレッシェンドでテンション急上昇!
            { beat: 0.0, duration: 0.25, pitch: 'KICK', velocity: 0.88 },
            { beat: 0.5, duration: 0.25, pitch: 'SNARE', velocity: 0.68 },
            { beat: 1.0, duration: 0.25, pitch: 'KICK', velocity: 0.9 },
            { beat: 1.5, duration: 0.25, pitch: 'SNARE', velocity: 0.76 },
            { beat: 2.0, duration: 0.25, pitch: 'KICK', velocity: 0.92 },
            { beat: 2.5, duration: 0.25, pitch: 'SNARE', velocity: 0.84 },
            { beat: 3.0, duration: 0.25, pitch: 'KICK', velocity: 0.95 },
            { beat: 3.5, duration: 0.25, pitch: 'SNARE', velocity: 0.9 },
          ],
        },
        {
          barIndex: 3,
          chord: 'A7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.7, tieSameChord: true },
          ch3: { preset: 'ROOT_8TH_DRIVE', velocity: 0.96 },
          ch4: { preset: 'FILL_IN', velocity: 0.96 }, // 第3段階: フィルインでAメロ頭 Dm7 へ爆発帰還!
        },
      ],
    },
  ],
};
