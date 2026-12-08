import { SongData } from '../SongTypes';

/**
 * Course 5 (TEMPEST JUNGLE) BGM: "APEX JUNGLE BREAKS"
 * 5-Step Composition Plan:
 * - Theme: Stormy ancient ruins — eerie dark SF Jungle / DnB with Tribal Toms & Electronic Horn Lead!
 * - BPM: 168 / Key: C Phrygian (C, Db, Eb, F, G, Ab, Bb) -> modulates +2 to D Phrygian in CHORUS
 * - Timbre: electroHorn (Electronic Brass Trumpet!) + synthBrass (Sub) + acidBass (Squelchy 303)
 * - Melody Redesign: Completely removes the old "two 8ths + sustain" template; uses eerie Phrygian
 *   semitone weaving, downbeat horn blasts, and tribal percussion breaks!
 */
export const TEMPEST_JUNGLE_SONG: SongData = {
  id: 'tempest-jungle',
  title: 'APEX JUNGLE BREAKS',
  courseTheme: 'TEMPEST JUNGLE（嵐の古代遺跡・ダークSFジャングル＆電子ラッパ）',
  profile: 'RACE',
  bpm: 168,
  key: 'Cm',
  scale: ['C', 'Db', 'Eb', 'F', 'G', 'Ab', 'Bb'],
  loopStartSectionId: 'sec_a_melo',
  instruments: {
    ch1: 'electroHorn',
    ch2: 'synthBrass',
    ch3: 'acidBass',
  },
  sections: [
    {
      id: 'sec_intro',
      type: 'INTRO',
      roleMap: { ch1: 'REST', ch2: 'SUSTAIN', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: '怪しげなトライバルタム＆303アシッドベース＋不穏な白玉パッドの4小節導入',
      bars: [
        {
          barIndex: 0,
          chord: 'Cm7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.56, tieSameChord: true },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'TRIBAL_BREAK', velocity: 0.86, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Cm7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.58, tieSameChord: true },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'TRIBAL_BREAK', velocity: 0.86 },
        },
        {
          barIndex: 2,
          chord: 'Dbmaj7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.6 },
          ch3: { preset: 'ACID_16TH', velocity: 0.86 },
          ch4: { preset: 'TRIBAL_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 3,
          chord: 'G7b9',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'SYNCOPATED_16TH', velocity: 0.88 },
          ch4: { preset: 'FILL_IN', velocity: 0.9 },
        },
      ],
    },
    {
      id: 'sec_a_melo',
      type: 'A_MELO',
      phraseForm: 'REPEAT_4X2',
      roleMap: { ch1: 'HYBRID', ch2: 'SUSTAIN', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: '4小節×2回(REPEAT_4X2)。電子ラッパによるフリジアン半音蛇行メロディ(G4〜G5、唯一ピークG5はBar 6)＋直接休み小節',
      bars: [
        // --- 前半4小節 (Bar 0..3): Cm7 -> Dbmaj7 -> Cm7 -> Gm7 ---
        {
          barIndex: 0,
          chord: 'Cm7',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'C5', velocity: 0.96, fx: 'BEND_UP' }, // 頭から怪しいラッパ長音!
            { beat: 1.5, duration: 0.5, pitch: 'Db5', velocity: 0.94, fx: 'STACCATO' }, // フリジアンb2半音!
            { beat: 2.0, duration: 0.5, pitch: 'C5', velocity: 0.92 },
            { beat: 2.5, duration: 0.5, pitch: 'Bb4', velocity: 0.9 }, // 交互上下でうねる
            { beat: 3.0, duration: 2.5, pitch: 'C5', velocity: 0.96, fx: 'VIBRATO' }, // 小節跨ぎ→Dbmaj7 長7度!
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.58 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'TRIBAL_BREAK', velocity: 0.86, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Dbmaj7',
          ch1: [
            // beat 0.0..1.5 は前小節の C5 跨ぎ
            { beat: 1.5, duration: 1.0, pitch: 'Db5', velocity: 0.94 },
            { beat: 2.5, duration: 0.5, pitch: 'C5', velocity: 0.91 },
            { beat: 3.0, duration: 0.5, pitch: 'Bb4', velocity: 0.9 },
            { beat: 3.5, duration: 0.5, pitch: 'C5', velocity: 0.94 }, // Bar 2 へ滑らか接続
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.6 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'TRIBAL_BREAK', velocity: 0.86 },
        },
        {
          barIndex: 2,
          chord: 'Cm7',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'Eb5', velocity: 0.98, fx: 'VIBRATO' }, // Cm7 短3度
            { beat: 1.5, duration: 0.5, pitch: 'Db5', velocity: 0.93, fx: 'STACCATO' },
            { beat: 2.0, duration: 1.0, pitch: 'C5', velocity: 0.94 },
            { beat: 3.0, duration: 2.5, pitch: 'Bb4', velocity: 0.95, fx: 'VIBRATO' }, // 小節跨ぎ→Gm7 短3度!
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.6 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'TRIBAL_BREAK', velocity: 0.86 },
        },
        {
          barIndex: 3,
          chord: 'Gm7',
          ch1: [
            // beat 0.0..1.5 は前小節の Bb4 伸び切り→そのまま休符でジャングルドラム＆303を聴かせる!
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.6 },
          ch3: { preset: 'ACID_16TH', velocity: 0.84 },
          ch4: { preset: 'TRIBAL_BREAK', velocity: 0.86 },
        },
        // --- 後半4小節 (Bar 4..7): Cm7 -> Dbmaj7 -> Abmaj7 -> A7 (Bar 6 唯一の最高音 G5、A7でDmへ転調!) ---
        {
          barIndex: 4,
          chord: 'Cm7',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'Eb5', velocity: 0.96, fx: 'BEND_UP' }, // 同一リズムで一段高く!
            { beat: 1.5, duration: 0.5, pitch: 'F5', velocity: 0.95, fx: 'STACCATO' },
            { beat: 2.0, duration: 0.5, pitch: 'Eb5', velocity: 0.93 },
            { beat: 2.5, duration: 0.5, pitch: 'Db5', velocity: 0.92 },
            { beat: 3.0, duration: 2.5, pitch: 'F5', velocity: 0.98, fx: 'VIBRATO' }, // 小節跨ぎ→Dbmaj7 長3度!
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.6 },
          ch3: { preset: 'ACID_16TH', velocity: 0.86 },
          ch4: { preset: 'TRIBAL_BREAK', velocity: 0.86 },
        },
        {
          barIndex: 5,
          chord: 'Dbmaj7',
          ch1: [
            // beat 0.0..1.5 は前小節の F5 跨ぎ
            { beat: 1.5, duration: 1.0, pitch: 'Eb5', velocity: 0.94 },
            { beat: 2.5, duration: 0.5, pitch: 'Db5', velocity: 0.92 },
            { beat: 3.0, duration: 0.5, pitch: 'Eb5', velocity: 0.95 },
            { beat: 3.5, duration: 0.5, pitch: 'F5', velocity: 0.97 }, // 最高音 G5 へ滑らか接続
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.62 },
          ch3: { preset: 'ACID_16TH', velocity: 0.86 },
          ch4: { preset: 'TRIBAL_BREAK', velocity: 0.86 },
        },
        {
          barIndex: 6,
          chord: 'Abmaj7',
          ch1: [
            { beat: 0.0, duration: 1.5, pitch: 'G5', velocity: 1.0, fx: 'BEND_UP' }, // Aメロ唯一の最高音 G5(Abmaj7 長7度)!
            { beat: 1.5, duration: 0.5, pitch: 'F5', velocity: 0.95, fx: 'STACCATO' },
            { beat: 2.0, duration: 1.0, pitch: 'Eb5', velocity: 0.94 },
            { beat: 3.0, duration: 2.5, pitch: 'G5', velocity: 0.98, fx: 'VIBRATO' }, // Abmaj7 長7度 -> A7 短7度跨ぎ転調!
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'ACID_16TH', velocity: 0.86 },
          ch4: { preset: 'TRIBAL_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 7,
          chord: 'A7',
          ch1: [
            // beat 0.0..1.5 は前小節の E5 伸び切り→休符＆フィルインで Dフリジアン・サビへ!
          ],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'SYNCOPATED_16TH', velocity: 0.88 },
          ch4: { preset: 'FILL_IN', velocity: 0.9 },
        },
      ],
    },
    {
      id: 'sec_chorus',
      type: 'CHORUS',
      phraseForm: 'REPEAT_4X2',
      roleMap: { ch1: 'SUSTAIN', ch2: 'DRIVE', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: '+2半音転調(Dフリジアン)の電子ラッパ・サビ(REPEAT_4X2)。裏拍入り＆妖艶な長音で疾走し、Bar 6で唯一の最高音Bb5へ',
      bars: [
        // --- サビ1回目 (Bar 0..3): Dm7 -> Ebmaj7 -> Dm7 -> Am7 ---
        {
          barIndex: 0,
          chord: 'Dm7',
          ch1: [
            { beat: 0.5, duration: 1.5, pitch: 'F5', velocity: 0.98, fx: 'BEND_UP' }, // 裏拍開始の鋭いラッパ長音!
            { beat: 2.0, duration: 0.5, pitch: 'Eb5', velocity: 0.93, fx: 'STACCATO' }, // フリジアンb2
            { beat: 2.5, duration: 0.5, pitch: 'F5', velocity: 0.95 }, // 交互上下
            { beat: 3.0, duration: 2.5, pitch: 'G5', velocity: 0.98, fx: 'VIBRATO' }, // Dm7 11th -> 小節跨ぎ Ebmaj7 3度!
          ],
          ch2: { preset: 'ARP16_DOWN', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'ACID_16TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Ebmaj7',
          ch1: [
            // beat 0.0..1.5 は前小節の G5 跨ぎ
            { beat: 1.5, duration: 1.5, pitch: 'F5', velocity: 0.96, fx: 'VIBRATO' }, // Ebmaj7 9度
            { beat: 3.0, duration: 1.0, pitch: 'D5', velocity: 0.92 }, // Bar 2 へ滑らか接続
          ],
          ch2: { preset: 'ARP16_DOWN', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'ACID_16TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 2,
          chord: 'Dm7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'F5', velocity: 0.98, fx: 'VIBRATO' },
            { beat: 2.0, duration: 1.0, pitch: 'E5', velocity: 0.94 },
            { beat: 3.0, duration: 2.5, pitch: 'E5', velocity: 0.95, fx: 'VIBRATO' }, // Dm7 9度 -> 小節跨ぎ Am7 5度!
          ],
          ch2: { preset: 'ARP16_DOWN', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'ACID_16TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 3,
          chord: 'Am7',
          ch1: [
            // beat 0.0..1.5 は前小節の E5 伸び切り→直接休符!
          ],
          ch2: { preset: 'ARP16_DOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'ACID_16TH', velocity: 0.86 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        // --- サビ2回目 (Bar 4..7): Dm7 -> Ebmaj7 -> Bbmaj7 -> G7 ---
        {
          barIndex: 4,
          chord: 'Dm7',
          ch1: [
            { beat: 0.5, duration: 1.5, pitch: 'A5', velocity: 0.98, fx: 'BEND_UP' }, // 同一リズムで一段高く!
            { beat: 2.0, duration: 0.5, pitch: 'G5', velocity: 0.94, fx: 'STACCATO' },
            { beat: 2.5, duration: 0.5, pitch: 'A5', velocity: 0.96 },
            { beat: 3.0, duration: 2.5, pitch: 'G5', velocity: 0.98, fx: 'VIBRATO' }, // 小節跨ぎ→Ebmaj7 3度!
          ],
          ch2: { preset: 'ARP16_DOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'ACID_16TH', velocity: 0.88 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88, crashOnBeat0: true },
        },
        {
          barIndex: 5,
          chord: 'Ebmaj7',
          ch1: [
            // beat 0.0..1.5 は前小節の G5 跨ぎ
            { beat: 1.5, duration: 1.5, pitch: 'A5', velocity: 0.98, fx: 'VIBRATO' }, // Ebmaj7 #11 妖艶テンション!
            { beat: 3.0, duration: 1.0, pitch: 'A5', velocity: 0.98 },
          ],
          ch2: { preset: 'ARP16_DOWN', octaveOffset: 0, velocity: 0.66 },
          ch3: { preset: 'ACID_16TH', velocity: 0.88 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 6,
          chord: 'Bbmaj7',
          ch1: [
            { beat: 0.0, duration: 2.0, pitch: 'Bb5', velocity: 1.0, fx: 'BEND_UP' }, // サビ唯一の最高音 Bb5!
            { beat: 2.0, duration: 1.0, pitch: 'A5', velocity: 0.96 },
            { beat: 3.0, duration: 2.5, pitch: 'F5', velocity: 0.96, fx: 'VIBRATO' }, // Bbmaj7 5度 -> 小節跨ぎ G7 短7度!
          ],
          ch2: { preset: 'ARP16_DOWN', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'ACID_16TH', velocity: 0.88 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.88 },
        },
        {
          barIndex: 7,
          chord: 'G7',
          ch1: [
            // beat 0.0..1.5 は前小節の F5 伸び切り→休符＆フィルインでブリッジへ!
          ],
          ch2: { preset: 'ARP16_UP', octaveOffset: 0, velocity: 0.7 },
          ch3: { preset: 'SYNCOPATED_16TH', velocity: 0.88 },
          ch4: { preset: 'FILL_IN', velocity: 0.9 },
        },
      ],
    },
    {
      id: 'sec_bridge',
      type: 'BRIDGE',
      roleMap: { ch1: 'REST', ch2: 'SUSTAIN', ch3: 'DRIVE', ch4: 'DRIVE' },
      intent: '嵐のジャングル・トライバル打楽器＆303ベースで攻め切る4小節間奏→G7b9からAメロへ帰還',
      bars: [
        {
          barIndex: 0,
          chord: 'Cm7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.6 },
          ch3: { preset: 'ACID_16TH', velocity: 0.88 },
          ch4: { preset: 'TRIBAL_BREAK', velocity: 0.9, crashOnBeat0: true },
        },
        {
          barIndex: 1,
          chord: 'Dbmaj7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.62 },
          ch3: { preset: 'ACID_16TH', velocity: 0.88 },
          ch4: { preset: 'TRIBAL_BREAK', velocity: 0.9 },
        },
        {
          barIndex: 2,
          chord: 'Abmaj7',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.64 },
          ch3: { preset: 'ACID_16TH', velocity: 0.88 },
          ch4: { preset: 'DNB_BREAK', velocity: 0.9 },
        },
        {
          barIndex: 3,
          chord: 'G7b9',
          ch1: [],
          ch2: { preset: 'PAD_HOLD', octaveOffset: 0, velocity: 0.68 },
          ch3: { preset: 'SYNCOPATED_16TH', velocity: 0.9 },
          ch4: { preset: 'FILL_IN', velocity: 0.92 },
        },
      ],
    },
  ],
};
