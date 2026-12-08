# Music Linter（BGM自動評価エンジン）設計・実装仕様書

本資料は、8bit/SNES風レースゲームBGMの自動評価エンジン（[`src/audio/MusicLinter.ts`](../src/audio/MusicLinter.ts)）のアーキテクチャ、評価ルールと数値閾値、実装骨格、および自動修正ループの運用仕様をまとめた技術設計ドキュメントです。

楽曲データ形式や作曲手順（5段階フロー・骨格音設計・音楽的アンチパターン）については、作曲ガイド [`docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md`](./BGM_COMPOSITION_AND_LINTER_GUIDE.md) を参照してください。

---

## 1. 全体アーキテクチャ（4層構成）

Music Linter は `SongData` を入力として受け取り、「プリセット展開 → 音楽理論・数値指標によるルール検査 → AI／開発者向け診断レポート生成」を行うモジュールです。

1. **Normalizer / Expander（展開層：`src/audio/SongExpander.ts`）**
   - `ARP16_UP` や `OCTAVE_8TH` などのプリセットを実際の `NoteEvent[]` に展開し、小節を跨ぐ音符（`beat + duration > 4.0`）をセクション通し時刻（`absStart`, `absEnd`）へ正規化します。
   - 音高文字列（`"E5"` 等）を MIDI ノート番号（`76` 等）とピッチクラス（`0〜11`）へ変換します。
2. **Theory Helper（音楽理論補助層：`src/audio/MusicTheory.ts`）**
   - コード文字列（`"Fmaj7"`, `"Am7"` 等）を解析し、`rootPc`, `chordTones`（トライアド＋7th）, `tensions`（9th・11th・13th 等）を返すユーティリティ。
   - トライアド（1度・3度・5度）とカラーノート（3度・7度・9度等）の判別も提供します。
3. **Rule Evaluators（ルール検査群：`src/audio/MusicLinter.ts`）**
   - 独立した評価関数群として実装し、`Diagnostic[]` を返します。
4. **Reporter & Scorer（集計・フィードバック層：`src/audio/MusicLinter.ts` / `src/tools/bgmLinterCli.ts`）**
   - `ERROR`（-15点）、`WARN`（-5点）を減点方式で集計（100点満点）。`errorCount === 0` かつ `score >= 80` で `passed: true` と判定します。

---

## 2. 評価ルールと数値閾値一覧

### A. 役割・駆動・帯域・構造ルール

| **ルールID** | **重要度** | **検証ロジックと合格基準** |
| --- | --- | --- |
| `BPM_RANGE` | WARN | `profile !== "RESULT"` の曲で BPM が **145〜185** の範囲内であること。 |
| `ROLE_COVERAGE` | ERROR | 通常セクション（`A_MELO` / `B_MELO` / `CHORUS` / `SOLO_SHOWCASE`）で、Ch1〜Ch3 に `SUSTAIN` または `HYBRID` が1つ以上、かつ Ch1〜Ch4 に `DRIVE` が2つ以上（うち音程楽器1つ以上）存在すること。 |
| `ROLE_VARIETY` | WARN | 曲全体（通常セクションが2つ以上ある場合）で `roleMap` のパターンが2種類以上使われていること（Aメロとサビのマンネリ防止）。 |
| `SUSTAIN_REALITY` | ERROR | `SUSTAIN` 宣言された Ch で、`duration` が **1.5拍以上** の音符の合計時間 ÷ セクション総拍数が **35%以上** あること（サビの Ch1 は **40%以上**、`RESULT` 曲は 25% 以上）。 |
| `DRIVE_REALITY` | ERROR | `DRIVE` 宣言された Ch で、平均音価が **0.55拍以下** かつ1小節あたり平均発音数が **6音以上** であること。 |
| `STAB_REALITY` | WARN | `STAB` 宣言された Ch で、音符の **75%以上** が `duration <= 0.5`（または `fx: "STACCATO"`）であり、合いの手として機能していること。 |
| `SPEED_CONTRAST` | WARN | `SUSTAIN` 宣言 Ch と `DRIVE` 宣言 Ch の1小節あたり発音数比（`DRIVE ÷ SUSTAIN`）が **2.0以上**（サビは **2.5以上**）であること。 |
| `REGISTER_OVERLAP` | ERROR | 0.25拍（16分音符）ごとのスナップショットで、同時発音中の音高が `Ch2 >= Ch1`（主旋律被り）や `Ch3 >= Ch2` になる割合がセクション全体の **15%未満** であること。 |
| `VELOCITY_HIERARCHY` | WARN | Ch1 と Ch2 がともに稼働しているセクションで、Ch2 の平均 `velocity` が Ch1 の平均 `velocity + 0.05` を上回っていないこと。 |
| `LOOP_CONTINUITY` | WARN | 最終セクション最終小節のコードがループ先頭小節と同一トニックで終止し、かつ4拍目が完全無音になっていないこと。 |

### B. フレーズ単位評価ルール（Ch1主旋律：0.5拍以上の隙間で `MelodicPhrase` に分割）

| **ルールID** | **重要度** | **検証ロジックと合格基準** |
| --- | --- | --- |
| `MAX_PHRASE_SPAN` | ERROR | ブレス（`0.5拍` 以上の休符）なしで連続する1フレーズの長さが **4小節（16拍）または実時間 6.2秒以内** であること。 |
| `BREATH_SIZE` | WARN | 通常メロディセクション内で、フレーズ間の単発休符が **2.0拍を超えない** こと（※最終小節にドラムフィルインがある場合の末尾休符は免除）。 |
| `DENSE_ATTACK_RUN` | ERROR | 音符開始間隔（IOI）が `0.5拍` 以下の細かいアタックが、`1.5拍` 以上のロングトーンも `0.5拍` 以上の休符も挟まずに **1.5小節（6拍）または 2.5秒超** 連続しないこと（`SOLO_SHOWCASE` では 2.0小節／3.3秒まで緩和）。 |
| `PHRASE_ENDING_RATIO` | WARN | 各フレーズ末尾音（`fx: "STACCATO"` を除く）について、①実時間が **0.75秒以上**（4小節区切りの大フレーズ末尾＝終了小節が4の倍数かつ8拍以上は **1.15秒以上**）あること、② **「末尾音の長さ ＜ 直後の休符の長さ」** になっていないこと。 |
| `PHRASE_CADENCE_QUALITY` | WARN | 通常メロディセクションの4小節区切り大フレーズ末尾またはセクション最終着地音（`STACCATO` 除く、`duration >= 1.5`）について、①着地先コード（小節跨ぎで0.5拍以上伸びる場合は跨ぎ先コード）の **トライアド構成音（1度・3度・5度）以外** の不安定音（7度・9度・6度等）で終わっていないこと、②直前音から **上昇してフレーズ音域上位（最高音〜最高音-2半音）の高音で宙吊り終止** していないこと（曲の主音・トニック到達や、直後フレーズ頭で半音〜全音上の主音へ解決する導音は許容）。 |

### C. 旋律・和声・グルーヴ品質ルール

| **ルールID** | **重要度** | **検証ロジックと合格基準** |
| --- | --- | --- |
| `LONG_TONE_HARMONY` | ERROR / WARN | `1.5拍` 以上の音符が、発音時の `chord`（および小節を跨いで0.5拍以上伸びる場合は跨ぎ先の `chord`）の構成音またはテンションであること（外れれば ERROR）。さらに曲全体の**途中ロングトーン**（大着地終止以外を含む全体）でルート音が **70%超**、またはルート・5度が **80%超**（3度・7度・9度のカラーノート不足）なら WARN。 |
| `SYNCOPATION_CHECK` | WARN | 稼働中の各通常メロディセクション（`A_MELO` / `CHORUS`）ごとに、裏拍開始のロングトーンまたは裏拍からの小節跨ぎ食い音符が **1回以上** 存在すること。また、曲全体の小節跨ぎ音符（3箇所以上）の **70%以上が `beat: 3.0`（3拍目表）開始** に偏っていないこと。 |
| `PHRASE_FLOW` | WARN | 4小節以上の Ch1 稼働セクションで、内部の小節境界を音で跨いで連結している割合が **40%以上** であること（1小節単位のぶつ切り防止）。 |
| `MOTIF_REPETITION` | WARN | 8小節セクションの Ch1 において、`phraseForm` 指定時はそのブロック単位（`REPEAT_4X2` なら Bar 0〜2 vs Bar 4〜6、`REPEAT_2X2_2X2` なら2小節ペア間）でリズム一致率 **60%以上** を満たすこと（未指定／`THROUGH_8` 時は小節ペア1組以上で 60% 以上）。 |
| `MELODY_STEP_RATIO` | WARN | 同一フレーズ内における Ch1 の隣接音程差が **4半音以下** の割合が **65%以上** であること（跳躍過多の防止）。 |
| `MELODY_LEAP_PRESENCE` | WARN | 8小節以上の通常メロディセクションにおいて、① **5半音以上（完全4度以上）の印象的な跳躍が1回以上** 存在すること、かつ ② **1〜2半音（隣の音）だけの移動割合が 75%以下** であること（1つ隣ばかり動く野暮ったさ・跳躍ゼロの防止）。 |
| `MELODY_GAP_FILL` | WARN | 同一フレーズ内で **5半音以上の跳躍** を2回連続で行ったり、大跳躍の直後に反対方向へ戻らず同方向へさらに進んだりしていないこと。ただし、**3音ともコード構成音（トライアド分散和音・アルペジオ）かつ累計12半音以内の同方向進行**（例：`E5 → G5 → B5`、`G5 → B5 → E6`、`E5 → A5 → C6`）はロック／SFレースの王道語彙として許容する。 |
| `MELODY_CONTOUR_CLARITY` | WARN | 音高移動が5回以上（同音反復除く）ある1つのフレーズ内で、上下の方向転換（極値・折り返し）の割合が **55%未満** であること（2音も続かず毎音ジグザグに上下するランダム感・迷走の防止）。 |
| `MELODY_PINGPONG` | WARN | 同一フレーズ内で隣り合う2音間を4音以上連続で交互往復（例：`F5→Eb5→F5→Eb5`）するパターンがセクション内で **2回以上** 出現していないこと。 |
| `MELODY_CONSECUTIVE_SAME` | WARN | 同一フレーズ内で Ch1 の同一 MIDI ノート番号が **4音以上**（`DRIVE` リフ時は5音以上）連続していないこと。 |
| `MELODY_AMBITUS` | WARN | Ch1 稼働セクション内の音域幅（`maxMidi - minMidi`）が **7〜15半音** の範囲に収まっていること（6半音以下＝単調、16半音以上＝散漫）。 |
| `MELODY_SINGLE_APEX` | WARN | 8小節以上のセクション内 Ch1 の最高音（`maxMidi`）が異なる小節に **3回以上** 出現していないこと（クライマックス一点集中）。 |

### D. 間奏・ブレイク専用ルール（`BRIDGE` / `INTERLUDE` の `interludeStyle` に応じて適用）

| **ルールID** | **重要度** | **検証ロジックと合格基準** |
| --- | --- | --- |
| `MAX_RHYTHM_ONLY_BARS` | WARN | `RHYTHM_ATTACK` で Ch1〜Ch3 がすべて `REST`（ドラム単体）の場合は **4小節以内**、ドラム＋ベース（または `STAB` 併用）は **8小節以内** に収めること。`TENSION_BREAK` は **4小節以内** を推奨。 |
| `RHYTHM_VARIATION` | ERROR | `RHYTHM_ATTACK` の全小節が同一のドラム／ベースプリセットの単純反復になっていないこと（最低2種類以上のパターン変化または手書きキメが存在すること）。 |
| `RHYTHM_BUILDUP` | WARN | `RHYTHM_ATTACK` / `TENSION_BREAK` において、セクション前半より後半に向けて「Ch4打点数」「平均 `velocity`」「稼働チャンネル数」のいずれかが増加・展開していること。また、`TENSION_BREAK` で Ch4 が完全無音のまま停滞していないこと（エンスト防止）。 |
| `TRANSITION_LEAD_IN` | WARN | 間奏・ブレイク・イントロ最終小節の後半（`beat 2.0〜4.0`）に、次セクションへ繋ぐ「ドラムのフィルイン（`FILL_IN` または連打）」「意図的ブレイク（全員キメ）」「主旋律ピックアップ」のいずれかが存在すること。 |

### E. セクション種別・間奏スタイル別 Linter 適用マトリクス

| **ルール群** | **通常** (`A/B/CHORUS`) | **`INTRO`** | **`SOLO_SHOWCASE`** | **`RHYTHM_ATTACK`** | **`TENSION_BREAK`** |
| --- | :---: | :---: | :---: | :---: | :---: |
| `ROLE_COVERAGE`（伸び役＋テンポ役） | **ON** | 緩和（駆動確保） | **ON** | OFF | OFF |
| フレーズ単位評価（`MAX_PHRASE_SPAN` 等4種） | **ON** | **ON**（Ch1稼働時） | **ON**（密度緩和） | OFF | OFF |
| `PHRASE_CADENCE_QUALITY`（終止品質） | **ON** | OFF | OFF | OFF | OFF |
| 旋律品質（`MELODY_*` / `LONG_TONE_HARMONY`） | **ON** | **ON**（跳躍下限は8小節〜） | **ON** | OFF（`STAB_REALITY` 適用） | OFF |
| `REGISTER_OVERLAP`（帯域衝突） | **ON** | **ON** | **ON** | **ON**（発音Ch間） | **ON** |
| `RHYTHM_VARIATION` / `MAX_RHYTHM_ONLY_BARS` | OFF | OFF | OFF | **ON** | `MAX_*` のみON |
| `RHYTHM_BUILDUP` / `TRANSITION_LEAD_IN` | OFF | `TRANSITION_*` ON | `TRANSITION_*` ON | **ON** | **ON** |

> **補足（`profile: "RESULT"` の扱い）:** 落ち着いたリザルト曲では、レース向けの高速・高密度ルール（`BPM_RANGE` / `ROLE_COVERAGE` / `ROLE_VARIETY` / `DRIVE_REALITY` / `SPEED_CONTRAST` / フレーズ単位ルール / `SYNCOPATION_CHECK` / `MELODY_*` / 間奏ルール）を免除し、`LONG_TONE_HARMONY`・`REGISTER_OVERLAP`・`VELOCITY_HIERARCHY`・緩和版 `SUSTAIN_REALITY`（25%以上）のみ適用します。

---

## 3. Music Linter 実装骨格（TypeScript）

以下は [`src/audio/MusicLinter.ts`](../src/audio/MusicLinter.ts) の主要データ構造と処理フローの骨格です。

```typescript
export type Severity = "ERROR" | "WARN";

export type Diagnostic = {
  severity: Severity;
  rule: string;
  location: string; // 例: "sec_chorus / bar 2 / ch1"
  message: string;
  fixHint: string;  // AIがそのまま実行できる具体的な修正指示
};

export type LintReport = {
  songId: SongData["id"];
  title: string;
  bpm: number;
  score: number;
  passed: boolean;
  errorCount: number;
  warnCount: number;
  diagnostics: Diagnostic[];
  metrics: SectionMetrics[];
};

/** 展開済みの正規化音符 */
export type NormalizedNote = NoteEvent & {
  absStart: number; // セクション頭からの絶対拍
  absEnd: number;
  midi: number;     // 0〜127（ドラムは -1）
  barIndex: number;
  chord: string;
  isFromPreset: boolean;
};

/** 0.5拍以上の隙間（ブレス）で区切られたメロディのフレーズ単位 */
export type MelodicPhrase = {
  notes: NormalizedNote[];
  startBeat: number;
  endBeat: number;
  followingRestBeats: number;
};
```

### メインエントリポイントの流れ

```typescript
export function lintSong(song: SongData): LintReport {
  const diagnostics: Diagnostic[] = [];
  const secPerBeat = 60 / song.bpm;

  // 1. 曲全体ルール（BPM、役割バリエーション、シンコペーション、ロングトーン色彩比率、ループ接続）
  diagnostics.push(...checkGlobalRules(song, expandedMap, isResult));

  // 2. セクション別ルール（プロファイル分岐）
  for (const section of song.sections) {
    const expanded = expandedMap.get(section.id)!;
    const isInterlude = section.type === "BRIDGE" || section.type === "INTERLUDE";
    const style = isInterlude ? (section.interludeStyle ?? "TENSION_BREAK") : null;

    // 2-1. 帯域衝突・音量序列
    diagnostics.push(...checkRegisterOverlap(section, expanded).diags);
    diagnostics.push(...checkVelocityHierarchy(section, expanded));

    // 2-2. 宣言(roleMap)と実測値の一致（SUSTAIN / DRIVE / STAB / SPEED_CONTRAST）
    diagnostics.push(...checkRoleRealityAndContrast(section, expanded, isResult, style).diags);

    // 2-3. 各ロングトーンの和声適合チェック（小節跨ぎ先コード含む）
    diagnostics.push(...checkLongToneHarmonyPerNote(section, expanded));

    // 2-4. 間奏・ブレイク分岐
    if (!isResult && (style === "RHYTHM_ATTACK" || style === "TENSION_BREAK")) {
      diagnostics.push(...checkInterludeSection(section, expanded, style));
      continue;
    }

    // 2-5. 通常セクション / SOLO_SHOWCASE / INTRO
    if (!isResult && section.type !== "INTRO") {
      diagnostics.push(...checkRoleCoverage(section));
    }

    if (!isResult && section.roleMap.ch1 !== "REST" && section.roleMap.ch1 !== "STAB") {
      const phrases = extractPhrases(expanded.ch1, expanded.totalBeats, 0.5);
      diagnostics.push(
        ...checkPhraseMetrics(section, expanded, phrases, secPerBeat, style === "SOLO_SHOWCASE", song)
      );
      diagnostics.push(...checkMelodyQuality(section, expanded, phrases));
    }

    if (!isResult && (section.type === "INTRO" || style === "SOLO_SHOWCASE")) {
      diagnostics.push(...checkTransitionLeadIn(section, expanded));
    }
  }

  const errorCount = diagnostics.filter((d) => d.severity === "ERROR").length;
  const warnCount = diagnostics.filter((d) => d.severity === "WARN").length;
  const score = Math.max(0, 100 - errorCount * 15 - warnCount * 5);

  return {
    songId: song.id,
    title: song.title,
    bpm: song.bpm,
    score,
    passed: errorCount === 0 && score >= 80,
    errorCount,
    warnCount,
    diagnostics,
    metrics,
  };
}
```

### 新規・改訂ルールの判定仕様詳細

1. **`PHRASE_CADENCE_QUALITY`（大フレーズ終止の安定性・解決感）**
   - 対象：`isNormalMelodySection(section)`（`A_MELO` / `B_MELO` / `CHORUS`）において、4小節区切りの大フレーズ末尾（`(endBar + 1) % 4 === 0 && spanBeats >= 8.0`）またはセクション最終フレーズの着地音（`endNote.fx !== "STACCATO"` かつ `endNote.duration >= 1.5`）。
   - **判定①（着地先トライアド検証）**: 着地音が鳴るコード（小節跨ぎで `0.5拍` 以上伸びる場合は跨ぎ先コード）を `parseChord` で解析し、そのピッチクラスが **トライアド（1度・3度・5度）** に含まれない場合（7度・9度・6度・11度等の不安定音）に WARN。
   - **判定②（高音宙吊り終止検証）**: `ph.notes.length >= 2` で、直前音から上昇して着地し（`endNote.midi > prevNote.midi`）、かつ着地音がフレーズ最高音から2半音以内（`endNote.midi >= phraseMaxMidi - 2`）の高音域にある場合、以下いずれかの正当な解決に該当しなければ WARN：
     - 着地音が曲の主音（`parseChord(song.key).rootPc`）である（堂々たるトニック高音到達）。
     - 着地音が直後フレーズ頭（または次セクション頭）の音へ半音〜全音上行解決している（ドミナント導音 → トニック主音への正当な解決）。

2. **`MELODY_LEAP_PRESENCE`（跳躍の存在と隣移動偏重の防止）**
   - 対象：`section.bars.length >= 8` の通常メロディセクション（`A_MELO` / `B_MELO` / `CHORUS`）で、同一フレーズ内の非ゼロ音程移動（`diff !== 0`）が 8 回以上ある場合。
   - 計測：`largeLeapCount`（`|diff| >= 5` 半音）と `adjacentStepCount`（`1 <= |diff| <= 2` 半音）。
   - 条件：`largeLeapCount === 0`（完全4度以上の跳躍がゼロ）または `adjacentStepCount / nonZeroIntervals > 0.75`（1つ隣移動が 75% 超）の場合に WARN。

3. **`MELODY_GAP_FILL`（トライアド分散和音の許容）**
   - `|prevDiff| >= 5` の直後に同方向進行または連続跳躍が起きた場合、`prev2`, `prev`, `curr` の3音が発音コードの `chordTones`（コード構成音）に含まれ、かつ `Math.abs(curr.midi - prev2.midi) <= 12`（1オクターブ以内の分散和音上昇／下降）であれば正当なアルペジオ語彙として違反免除とする。

4. **`MELODY_CONTOUR_CLARITY`（ジグザグ迷走の防止）**
   - 対象：各フレーズ内で同音反復を除いた音高移動ステップ列 `dirs`（`+1` または `-1`）が 5 ステップ以上（つまり方向転換の機会が 4 回以上）ある場合。
   - 計測：`turns = dirs[i] !== dirs[i - 1]` の回数、`turnRatio = turns / (dirs.length - 1)`。
   - 条件：`turnRatio >= 0.55`（平均2音も続かず毎音上下に折り返している）場合に WARN。

---

## 4. CLI 実行・セルフテスト・自動修正ループ

### CLI コマンド（[`scripts/lint-bgm.mjs`](../scripts/lint-bgm.mjs) / [`src/tools/bgmLinterCli.ts`](../src/tools/bgmLinterCli.ts)）
- 全曲検査：`npm run lint-bgm`
- 特定曲検査：`npm run lint-bgm -- --song title` / `npm run lint-bgm -- --song skyline-circuit`
- JSON 出力：`npm run lint-bgm -- --json`
- セルフテスト：`npm run lint-bgm -- --self-test`
  - ガイドのアンチパターン（BadExample1: 過密連打＋帯域衝突、BadExample2: 着地削り＋3拍目表跨ぎ、BadExample3: 跳躍ゼロ隣移動＋高音不安定終止＋ジグザグ迷走）を確実に検出し、GoodExample が `100/100 PASS` することを自動検証します。

### AI への自動修正ループ運用ルール
1. **初回生成**: AI が作曲ガイドの Step 1〜Step 5 に従って `SongData` を出力。
2. **Lint 実行**: `lintSong(songData)` を実行。`passed === true`（かつ理想は `score === 100`）なら完了。
3. **局所修正**: `passed === false` または WARN が残る場合、診断結果（`diagnostics`）に基づき以下を守って修正：
   - **`diagnostics` に記載された `location` のみ局所修正し、問題のない小節を無用に書き換えないこと**。
   - **`ERROR` の解消を最優先し、次に `WARN` を解消すること**。
4. **収束条件**: 最大リトライ回数は **3回** とする。3回で収束しない場合は最高スコア版を採用し、残存診断をログ出力する。
