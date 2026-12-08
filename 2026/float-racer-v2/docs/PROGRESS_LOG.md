# 開発進捗ログ (Progress Log)

本ファイルはセッションをまたいだ開発の引き継ぎ用ログです。各マイルストーン完了時・セッション終了時に更新します。

---

## Session 1
### 実施内容
- プロジェクトを永続ワークスペース `/home/antigravity/float-racer` に構築。
- コンセプト・仕様・マルチセッション運用方針を `docs/CONCEPT_AND_SPEC.md` に整理（壁の高さ2バリエーション仕様および「連続数学曲面ベースの物理計算＋適応ポリゴン描画メッシュ分離」設計を反映）。
- **Phase 1（Step 1〜9）を全完了**:
  - **Step 1**: Vite + TypeScript + Three.js 基盤、固定タイムステップ（60Hz）メインループ、全状態遷移（`TITLE` → `MACHINE_SELECT` → `COURSE_SELECT` → `RACE_CONFIRM` → `RACE` → `RACE_RESULT` → `COURSE_SELECT`）を実装。
  - **Step 2**: JSONカラーパレット＋ピクセル配列から `NearestFilter` の `CanvasTexture` を生成する `PixelTextureGenerator` と仮ドット絵データ（`pixelArtData.ts`）、一枚絵を使わない3D雲海・遠景都市・空間ドットパターン背景（`EnvironmentBuilder`）を実装。
  - **Step 3**: 閉ループ3Dスプライン＋Parallel Transport Frame（RMF）＋連続ロール補間による数学曲面モデル（`TrackSpline`）、曲率に応じた適応ポリゴン描画＆壁高さ2バリエーション（`low` / `high`）対応の `TrackBuilder`、仮コース2種（`SKYLINE CIRCUIT`, `HYPER HELIX LOOP`）を実装。
  - **Step 4**: 共有ジオメトリによる仮ボックスマシン＋常時揺らめき操作連動するスラスター炎（`MachineModel`）と仮マシン4種（`machines.ts`）を実装。
  - **Step 5**: 連続数学曲面座標 `(distance, lateral)` 上の引力ホバー物理（表示時速1000〜1500km/h自動加速、低い壁でも絶対に突き抜けない厳密拘束＆跳ね返り、曲率＋空気抵抗による空中離脱、空中スラスター姿勢制御、再着地＆安全リスポーン）を実装（`MachinePhysics`）。
  - **Step 6**: 30〜50台（デフォルト40台、コース選択画面で変更可能）同時参戦、軽量CPU AI（`CpuController`）、区間バケット空間分割による高速衝突判定＆タックル被弾軽減（`CollisionSystem`）を実装。
  - **Step 7**: Pointer Events API マルチタッチ（水平アナログステアリング、左右端22%領域の連続タップによるタックル、空中ピッチ操作）およびキーボード操作（`InputManager`）とレースHUD（`RaceHud`）を実装。
  - **Step 8**: Web Audio API による差し替え前提の仮サウンド管理（`SoundManager`）を実装。
  - **Step 9**: `GameApp` 統合および `npm run build`（`tsc --noEmit && vite build`）の成功を確認。
  - **追加調整**: スターティンググリッドを3列の斜め格子状配置に変更（同列マシン間隔：マシン3台分以上、最外列〜壁の余白：マシン2台分以上）し、グリッド画面および時速約1000km/hのコース序盤走行シーンのスクリーンショット検証を完了。
  - **プレイテスト改善（4項目）**:
    1. **背景建物のレーン干渉解消**: `src/world/CityLayout.ts` を新設し、コーススプライン（6m間隔サンプリング）に対する水平・垂直クリアランス判定を導入。全コースで重複違反 0 件を達成。
    2. **コース設計検証用補助ツール作成**: `src/tools/courseAnalyzer.ts` / `scripts/analyze-course.mjs`（`npm run analyze-course`）を実装。建物干渉監査＋実物理エンジンによる区間別シミュレーション（無操作コースアウト評価＋左右・中央からの空中ステア復帰評価）をレポート出力可能に。
    3. **空中制御性の向上 & コース調整**: `MachinePhysics.ts` にスラスターベクタリング旋回・サイドスラスター・ピッチ降下/滑空・ホバー重力場を導入し、補助ツールの診断結果をもとに `courses.ts` の急曲率クレストを調整。両コースとも全ジャンプ区間で空中復帰率 100%（`ActiveRecovery CourseOuts=0`, `[PASS]`）を達成。
    4. **カメラ距離の見た目サイズ保証式**: `GameApp.ts` にて透視投影式 `d(v) = (d0 * tan(fov0/2)) / (r(v) * tan(fov(v)/2))`（`r(v) >= 0.80`）を導入し、どれだけ高速になってもマシンの画面上の見た目サイズが停止時の 80% 未満にならないよう改善。
  - **6面図 64×64×64 3Dボクセルモデル生成パイプライン & CUSTOM GARAGE（IndexedDB）実装**:
    - `piexel-hover-racer-google-flow.zip` を解析し、純TS共有コア `src/voxel/SixViewVoxelEngine.ts`（自動透過判定＋セル外周フラッドフィル透過、64×64×64削り出し、各面64×64＝192×128アトラス、水平ポリゴン結合、ゲーム座標系・スケール正規化）および `src/voxel/VoxelMeshLoader.ts` を実装。
    - CLI補助ツール `scripts/generate-machine-model.mjs`（`npm run generate-model`）を作成し、サンプル画像4点（`assets/samples/`）から組み込みプレイヤー機4種（`public/models/*.vmodel.json`）を生成・統合。
    - IndexedDB管理 `src/storage/CustomModelDB.ts` とゲーム内3Dスタジオ `src/ui/ModelStudioUI.ts`（ローカル画像取り込み・リアルタイム3D回転プレビュー・保存・一覧・レース参戦・IndexedDB全削除ボタン）を実装。
    - **スラスター炎エディタ（数・位置・サイズ・色）**: `ThrusterConfig` を `SerializedVoxelModel` に統合し、`ModelStudioUI` に1〜8基の追加／対称ペア追加／削除、3Dモデル表面クリック（レイキャスト）による直接位置指定＋Mirror X、炎サイズ・外炎／芯炎カラー編集を実装。組み込み4機にも外観に合わせたスラスター構成を適用。
    - **埋め込みアトラスの黒背景不透明合成**: `SixViewVoxelEngine.ts` で削り出し用シルエットの透過は維持しつつ、3Dモデル埋め込み用アトラスを黒背景（`#000000`, `alpha=255`）へ合成し、`VoxelMeshLoader.ts` の `alphaTest` を除去してモデルの隙間・穴あきを解消。組み込み4機の `.vmodel.json` を再生成し全ピクセル `alpha=255` を検証済み。
  - **Phase 2（レース駆け引き・バランス調整・高度シミュレータ）実装完了**:
    - `TrackSpline.ts` に水平曲率 `lateralCurvature` を追加し、`MachinePhysics.ts` に真のイン／アウト弧長進行・遠心力・壁衝突/擦り減速・着地角度ペナルティ（`> 14°`）・任意ブースト（1周3回補充）・コース上ブーストパッド加速を実装。
    - `TrackBuilder.ts` / `courses.ts` / `pixelArtData.ts` に各コース5箇所の3Dネオンダッシュプレートを配置し、マイクロホップ箇所（`HYPER HELIX LOOP` CP#4）を解消。
    - `InputManager.ts` / `RaceHud.ts` / `SoundManager.ts` に `Space`/`Shift` およびマルチタッチ用 `BOOST` ボタン、残りチャージ表示、ブースト／ハード着地SE・HUD警告を追加。
    - `courseAnalyzer.ts` を拡張し、マイクロホップ検出＋4挙動プロファイル比較＋40台フルレース勝敗バランス自動評価を実装。両コースで `[PASS]` を達成。
  - **Phase 2.5（CPUブースト＆タックル・全6コース展開・サムネイルUI＆カメラ改修）実装完了**:
    - 1ストック開始・1周+1回復（最大3）の共通ブースト仕様へ変更し、CPUブースト（同時発動上限付き）＆CPUタックル（好戦的CPU約25%限定・クールダウン付き）を `CpuController.ts` に実装。
    - `MachineModel.ts` のブースト炎強調（長さ1.3倍上限＋太さ1.28倍＋白熱プラズマ変色＋小型衝撃波リング）、`GameApp.ts` のカメラ1.5倍接近（`7.65m`）＆ターンテーブル自動回転25%減速（`0.1125 rad/s`）を実装。
    - 昼の晴天ガラスビル街へ刷新した `SKYLINE CIRCUIT` を含む全6コース（`SKYLINE CIRCUIT`, `HYPER HELIX LOOP`, `SOLAR CANYON`, `ORBITAL RING`, `TEMPEST JUNGLE`, `ARCTIC AURORA`）と各専用3D背景を構築。
    - CLIツールで軽量64×64左側面サムネイル（`*_thumb.png`）を自動出力し、マシン選択・コース選択を「ヘッダ＆フッタ固定＋リスト専用スクロール」「3列サムネイル一覧＋右側スペック欄」へ刷新。

### 現在のステータス
- **Phase 2.5 完了**: 全6コースビルド・シミュレータ検証・スクリーンショット検証済み。

### 既知の課題・次フェーズ（Phase 2 / Phase 3）への引き継ぎメモ
- 縦ループや急曲率ジャンプ区間のスピード感・離脱閾値・空中制御の操作感は、実機プレイ感を見ながらパラメータ調整予定。
- CPU AI のライン取りや追い抜き・タックル挙動は Phase 2 で強化予定。
- マシン3Dモデル、ドット絵JSONテクスチャ、フォント・UI表現、BGM/SEデータ本体は Phase 3 で本格制作・差し替え予定。

### Phase 2.6（コース刷新・3コース専用スカイドーム・衝撃波リング細線化・カスタムサムネイル修正）
- **カスタムマシンサムネイル不具合修正**: `src/entities/machines.ts` の `customRecordToMachineSpec` に `thumbnailUrl: undefined` を明示設定し、`src/ui/ScreenUI.ts` でカスタム機は自身の 6 面図アトラス（上段中央の左側面セル）を最優先描画するよう修正。
- **ブースト中ローポリ衝撃波リング調整**: `src/entities/MachineModel.ts` のリングを細線化（`RingGeometry(0.47, 0.52, 10)`, `opacity: 0.62`）し、広がりスケールを `0.75 → 2.25` へ拡大。スラスター本体とプラズマ炎を遮らずに軽快な衝撃波を演出。
- **可変コース幅・ねじれ連動高分割・最大サイズ制限撤廃**:
  - `CourseControlPoint.widthScale`、`TrackFrame.halfWidth` / `rollRate`、`TrackSpline.boundsCenter` / `boundsRadius`、動的サンプル解像度を追加。
  - `TrackBuilder.buildAdaptiveRings` が `rollRate` を監視し、コークスクリュー区間のみ最小 `4.5m` 間隔で自動細分化。
  - `EnvironmentBuilder` / `CityLayout` / `GameApp` がコース半径に応じてスカイドーム・雲海・ランドマーク配置範囲・カメラ `far`・フォグを動的スケーリング。
- **コース刷新**:
  - `ORBITAL RING`（4,609m）：スタート周辺を完全フラット直線化し、最短角ロール補間によりスタート地点のねじれ重複を解消。中盤バックストレートに幅 1.5 倍・約 1,200m の滑らかな 360° コークスクリューを移設。
  - `ARCTIC AURORA`（7,352m）：開放的な氷河コーナー導入、正面 400m ストレート着地付きの大ジャンプ（CP#5）、中盤・終盤の特大 2 連縦ループを備えた雄大な超ロングコースへ刷新。
- **3コース専用 64×64 ディザリング・スカイドーム追加**: `SOLAR CANYON`（夕焼けグラデーション＆沈む太陽）、`ORBITAL RING`（深宇宙の星々＆天の川星雲）、`ARCTIC AURORA`（極夜の星空＆エメラルド／シアン／バイオレットのオーロラカーテン）を追加（`HYPER HELIX LOOP` は既存空を維持）。
- **検証**: `npm run build` 0エラー、`npm run analyze-course` 全 6 コースで建造物干渉 0 件・微小浮き 0 件・復帰不能コースアウト 0 件を確認。Chromium + WebGL にてカスタムサムネイル・ブーストリング・新スカイドーム 3 種・新コース形状を目視確認（コンソールエラー 0 件）。

### Phase 2.7（最終ポリッシュ：縦ループ11点化・45°逆バンク・逆回転スクリュー・128×64空・モバイル縦長UI最適化・tolerance:10再抽出）
- **縦ループ高密度化**: `createVerticalLoopPoints` を導入し、`HYPER HELIX LOOP`（1基）と `ARCTIC AURORA`（2基）の全縦ループを 11 点等角（36°刻み＋弦長一致の進入／脱出直線点）で構成。
- **コース個性強化**:
  - `SOLAR CANYON`: 4 か所のコーナーで外側へ最大 45°（`±0.78 rad`）傾くオフキャンバー逆バンクを強調（微小浮き 0 件確認）。
  - `ORBITAL RING`（7,023m）: 既存の正回転スクリューと十分な距離を空けた直線区間に逆回転 360° スクリュー（幅 1.5 倍・高分割）を追加。
  - `TEMPEST JUNGLE`: カーブ外側の高壁を約半分 `low` に切り替え、古代遺跡と密林の景観を開放。
- **空・路面・モーション・モデル改善**:
  - `SKYLINE CIRCUIT` と `TEMPEST JUNGLE`（より灰色寄りの嵐空＋くすんだ黄色の隙間）の空を 128×64 パノラマ・ディザ仕様へ刷新。
  - `track_road` テクスチャを指定の 16×16 パターンへ更新し、高速走行時の視認性を向上。
  - ホバー上下揺れ角速度を半減（`timeSec * 9 → 4.5`）。
  - `scripts/generate-machine-model.mjs` の背景透過 `tolerance` を `10` に変更して組み込み 4 機を再生成し、`CYBER TWIN-POD` の左右ポッドを完全抽出。
  - ステアリング横加速度基礎係数を `74 → 92` へ引き上げ、`TEMPEST JUNGLE` での旋回性を改善しつつ全 6 コースのバランスを維持。
- **モバイル縦長 UI 最適化**: 画面上部へ独立ヘッダー（`MACHINE SELECT` 等）を分離、ボタン文言を `3D CUSTOM GARAGE` / `NEXT` へ短縮しモバイル 1 行横並び化、縦長時 2×2 コンパクトスペック欄＆モバイル HUD 最適化を実施。
- **検証**: `npm run build` 0 エラー、`npm run analyze-course` 全 6 コースで建造物干渉 0 件・微小浮き 0 件・復帰不能コースアウト 0 件を確認。PC（1280×720）およびモバイル縦長（390×844）でコンソールエラー 0 件・目視確認完了。
### Phase 3（Web Audio API プロシージャル BGM & SFX v1）
- **レース BGM（1曲目 `"AZURE HORIZON"`）実装**: [`src/audio/RaceBgmSequencer.ts`](file:///home/antigravity/float-racer/src/audio/RaceBgmSequencer.ts) を新規作成。
  - レトロSFレースゲームらしい低同時発音数（最大4チャンネル：ベース／リード／スパークルアルペジオ／ドラム）で構成し、158 BPM・16小節シームレスループを Web Audio Lookahead スケジューラで高精度再生。
  - オクターブ跳躍＋シンコペーションの重厚なノコギリ波＋サブベースと、スピード感のある細かいパッセージ＆伸びのあるロングトーン（遅延ビブラート＋軽めのリバーブ）を組み合わせた爽快なリードメロディを実装。
- **非物理音（カウントダウン・UI・ラップ・フィニッシュ）刷新**: [`src/audio/SoundManager.ts`](file:///home/antigravity/float-racer/src/audio/SoundManager.ts) にステレオ `ConvolverNode` リバーブバスとマスターコンプレッサーを追加。アタック 1.5ms＋極短クリックトランジェントで入りのもやつきを排除し、2〜4 音の和音・オクターブ・5度重ね＋リバーブでキレと華やかさを両立。
- **物理音刷新 & イベント連携**: 速度・ブースト・空中状態に連動する3層タービンエンジン音、手動ブースト／ブーストパッド別効果音、横スラスター風タックル音、壁擦り／マシン衝突の金属FM clang、ハードランディング衝撃音、ラップ通過／ファイナルラップチャイム、ゴールファンファーレを [`src/game/GameApp.ts`](file:///home/antigravity/float-racer/src/game/GameApp.ts) に接続。
### Phase 3.1（SFC級サウンド・BGM強化＆OfflineAudioContext 焼き付け最適化）
- **SNES風カスタム波形**: [`src/audio/SfcWavetables.ts`](file:///home/antigravity/float-racer/src/audio/SfcWavetables.ts) を追加。`overdriveLead`・`synthBrass`・`electricBass`・`crystalBell`・`turbineCore` の `PeriodicWave` とソフトクリッピング歪み曲線、ピンク／ホワイトノイズ生成を実装（標準波形と同一の低CPU負荷）。
- **OfflineAudioContext 事前焼き付け（リアルタイム `ConvolverNode` ゼロ化）**: [`src/audio/SfxBaker.ts`](file:///home/antigravity/float-racer/src/audio/SfxBaker.ts) を追加。起動時にバックグラウンド非同期で以下をメモリへ焼き付け（合計約 5〜6 MB）：
  - **非物理音（7種）**: UIクリック／決定、カウントダウン（3・2・1 / GO!）、ラップ／ファイナルラップ、ゴールファンファーレをアタック 1.5ms＋SFC多層和音＋約 1.9〜2.5 秒の豪華なステレオホールリバーブ込みで焼き付け。
  - **16-bit PCM風ドラム（5種）**: キック、ゲートリバーブ風スネア、メタリックハイハット（クローズ／オープン）、クラッシュシンバル。
  - **リアル志向の物理SE（6種）**: 電子ビープ感を排し、モーダルバンドパス共振＋成型ピンクノイズ＋ソフトサチュレーションによる壁衝突／マシン衝突、空気を弾くタックル音、ダンパー着地音、アフターバーナー点火／ブーストパッド音。
- **エンジン＆走行風スリップストリーム**: [`src/audio/SoundManager.ts`](file:///home/antigravity/float-racer/src/audio/SoundManager.ts) に速度・ブースト・空中連動の 2 系統ピンクノイズ走行風（風圧ローパス＋風切りバンドパス）と、AMうなり付き反重力タービン音、および SFC 実機風の超軽量ステレオ・フィードバックエコー（`DelayNode` × 2）を実装。
- **BGM 32小節化（間奏＋+2半音転調2種メロディ）**: [`src/audio/RaceBgmSequencer.ts`](file:///home/antigravity/float-racer/src/audio/RaceBgmSequencer.ts) を 32 小節（約 48.6 秒ループ）へ拡張。Aメロ（Em）→ リード休止＆ブラス掛け合い間奏（Em→C#7）→ +2半音転調の新Bメロ（F#m/A）→ 帰還ブリッジの構成で緩急と高揚感を強化。
### Phase 3.2（全8曲SFCサウンドトラック完成・物理衝撃SE重量化・全体音量2/3調整・1位七色お祝い演出）
- **音量バランス＆物理衝撃SE強化**: [`src/audio/SoundManager.ts`](file:///home/antigravity/float-racer/src/audio/SoundManager.ts) のマスター音量を 2/3（`0.48 → 0.32`）へ調整。[`src/audio/SfxBaker.ts`](file:///home/antigravity/float-racer/src/audio/SfxBaker.ts) にてタックル（`0.44s`）・壁衝突（`0.45s`）・マシン衝突（`0.50s`）・ハードランディング（`0.56s`）をより重厚・長尺・高音量に再焼き付けし、1位専用の祝福ジングル `firstPlaceJingle`（約 3.3 秒リバーブ込み）を追加。
- **全8曲 SFC サウンドトラック実装**: [`src/audio/BgmTracks.ts`](file:///home/antigravity/float-racer/src/audio/BgmTracks.ts) と [`src/audio/RaceBgmSequencer.ts`](file:///home/antigravity/float-racer/src/audio/RaceBgmSequencer.ts) を実装し、[`src/game/GameApp.ts`](file:///home/antigravity/float-racer/src/game/GameApp.ts) で画面・コースに応じてシームレス切替：
  - タイトル／メニュー BGM：`HYPER FLOAT OVERTURE`（126 BPM・16小節・C/Am）
  - リザルト BGM：`TWILIGHT PODIUM`（104 BPM・16小節・落ち着いた控えめメロディのラウンジ調）
  - `ORBITAL RING`：`AZURE HORIZON DX`（既存曲・158 BPM・Em → F#m/A）
  - `SKYLINE CIRCUIT`：`BLUE SKY EXPRESS`（162 BPM・爽やかな晴天都市 G → A）
  - `HYPER HELIX LOOP`：`NEON SPIRAL OVERDRIVE`（166 BPM・疾走サイバー Dm → Fm）
  - `SOLAR CANYON`：`CRIMSON SUNSET RUN`（154 BPM・灼熱砂漠ドリアンロック Am → Bm）
  - `TEMPEST JUNGLE`：`THUNDER RUINS PULSE`（156 BPM・トライバル嵐遺跡 Cm → Dm）
  - `ARCTIC AURORA`：`CRYSTAL AURORA FLIGHT`（152 BPM・クリスタルベル主体の雄大な極夜飛行 Bm/D → Dm/F）
- **1位祝福演出**: [`src/ui/ScreenUI.ts`](file:///home/antigravity/float-racer/src/ui/ScreenUI.ts) と [`src/style.css`](file:///home/antigravity/float-racer/src/style.css) にて、1位フィニッシュ時のみ専用祝福ジングルを鳴らし、リザルト画面のランク表示（`★ 1ST PLACE CHAMPION! ★`）と順位表のプレイヤー行を七色に光るアニメーションで演出。
### Phase 3.3（全コース＆タイトルBGMの基本構成・ジャンル・音色からの完全刷新）
- **新SFC音色（6種）＆パーカッション（3種）追加**: [`src/audio/SfcWavetables.ts`](file:///home/antigravity/float-racer/src/audio/SfcWavetables.ts) に `euroSynth`・`acidBass`（303風レゾナントベース）・`slapBass`・`fluteWind`（民族フルート）・`icePad`（極夜アイスコーラスパッド）・`canyonGuitar`（砂漠ロックギター）を追加。[`src/audio/SfxBaker.ts`](file:///home/antigravity/float-racer/src/audio/SfxBaker.ts) に `drumClap`・`drumTomHigh`・`drumTomLow` を追加焼き付け。
- **6曲の基本構成・リズム・ジャンルを一から再作曲**: [`src/audio/BgmTracks.ts`](file:///home/antigravity/float-racer/src/audio/BgmTracks.ts) と [`src/audio/RaceBgmSequencer.ts`](file:///home/antigravity/float-racer/src/audio/RaceBgmSequencer.ts) を全面刷新（`ORBITAL RING` と `RESULT` は好評につき維持）：
  - **タイトル**: `GRAND PRIX IGNITION`（148 BPM・16小節・ブラスファンファーレ＋スラップベース＋煌めく16分アルペジオ＋クラップの華やかで高速なGPオープニング）
  - **SKYLINE CIRCUIT**: `METROPOLIS VELOCITY`（164 BPM・24小節・シティポップ／ジャズフュージョン・スラップベース＆オフビートホーン）
  - **HYPER HELIX LOOP**: `CYBERNETIC RAVE 303`（170 BPM・32小節・4つ打ち＋909クラップ＋うねる303アシッドベース＋無重力4小節ブレイクダウン＆スネアロール）
  - **SOLAR CANYON**: `RED ROCK BOOGIE`（146 BPM・24小節・ギャロップ跳ねリズムの砂漠ハードロック＆タムフィル）
  - **TEMPEST JUNGLE**: `EMERALD STORM RITUAL`（152 BPM・28小節・4小節トライバルタム導入＋民族フルート＋マリンバ風オステイナート）
  - **ARCTIC AURORA**: `POLAR STARLIGHT SYMPHONY`（138 BPM・32小節・アイスパッド＋雪結晶アルペジオ＋雄大なシンフォニック・ブレイクビーツ）
### Phase 3.4（全曲プロ級クール＆高速SF化：ピッチベンド／スタッカート／高速DnB・ユーロビート・ペダルハードロック）
- **シーケンサー表現力強化**: [`src/audio/RaceBgmSequencer.ts`](file:///home/antigravity/float-racer/src/audio/RaceBgmSequencer.ts) にリードの **ピッチベンド／チョーキング（`-2` / `-1` 半音しゃくり上げ）** と **鋭いスタッカート切り（ゲート48%）** を実装。さらに **172 BPM ユーロビート・162 BPM ダブルキックハードロック・168 BPM ダークジャングルDnB・164 BPM リキッドDnB** の高速ブレイクビーツを追加。
- **全コース＆タイトルのクール・高速リビルド**: [`src/audio/BgmTracks.ts`](file:///home/antigravity/float-racer/src/audio/BgmTracks.ts) にて牧歌的要素を完全排除：
  - **タイトル**: `HYPER FLOAT IGNITION`（158 BPM・`Em9 / Cmaj7#11 / B7#9`＋半音ユニゾンファンファーレの洗練されたクール＆華やかサイバーフュージョン）
  - **HYPER HELIX LOOP**: `CYBERNETIC OVERDRIVE 303`（172 BPM・鋭い16分スタッカート＆半音駆け上がり＋チョーキングの熱いサイバーユーロビート）
  - **SOLAR CANYON**: `INFERNO CANYON OVERDRIVE`（162 BPM・低音Eペダル連打＋ブルーノート＆チョーキング炸裂の高速デザートハードロック）
  - **TEMPEST JUNGLE**: `APEX JUNGLE BREAKS`（168 BPM・ゴーストスネア＆トライバルタム炸裂の本家ダークSFジャングル／ドラムンベース）
  - **ARCTIC AURORA**: `AURORA MACH FLIGHT`（164 BPM・極夜アイスパッド＆雪結晶アルペジオ＋超音速リキッドDnB）
  - **ORBITAL RING / SKYLINE CIRCUIT**: 好評のコア構成を維持しつつ、要所にピッチベンド＆スタッカート表現を追加して全曲の完成度を統一。
### Phase 3.5（Step 1〜2：Music Linter 基盤・4ch 新シーケンサー・既存8曲の `SongData` コンバート）
- **新スキーマ＆共通展開エンジン（旧方式との互換コード完全撤廃）**:
  - [`src/audio/SongTypes.ts`](file:///home/antigravity/float-racer/src/audio/SongTypes.ts) / [`src/audio/MusicTheory.ts`](file:///home/antigravity/float-racer/src/audio/MusicTheory.ts) / [`src/audio/SongExpander.ts`](file:///home/antigravity/float-racer/src/audio/SongExpander.ts) を実装し、プリセット展開・小節跨ぎ音符正規化・コード解析を一元化。
- **12 ルール Music Linter & CLI**:
  - [`src/audio/MusicLinter.ts`](file:///home/antigravity/float-racer/src/audio/MusicLinter.ts) / [`src/tools/bgmLinterCli.ts`](file:///home/antigravity/float-racer/src/tools/bgmLinterCli.ts) / [`scripts/lint-bgm.mjs`](file:///home/antigravity/float-racer/scripts/lint-bgm.mjs)（`npm run lint-bgm`）を実装。ガイド第4章のセルフテスト（`--self-test`）にて悪い例=40点(FAIL)・改善例=100点(PASS)を確認。
- **新 4ch SNES シーケンサー統合**:
  - [`src/audio/RaceBgmSequencer.ts`](file:///home/antigravity/float-racer/src/audio/RaceBgmSequencer.ts) を `SongExpander` 直結の 4 チャンネルシーケンサーへ刷新（`INTRO`→`loopStartSectionId` シームレスループ、`VIBRATO` / `PORTAMENTO` / `STACCATO` / `BEND_UP` 対応）。
- **既存 8 曲を `src/audio/songs/*.ts` へ完全移行＆初回ベースライン診断完了**:
  - `npm run build` 0 エラー、Playwright 実機テスト 0 エラーを確認。
### Phase 3.5（Step 3 パイロット：タイトル＆SKYLINE CIRCUIT の5段階フロー作曲・Lint 100点達成）
- **タイトル BGM（[`src/audio/songs/title.ts`](file:///home/antigravity/float-racer/src/audio/songs/title.ts) — `HYPER FLOAT IGNITION`）**: 156 BPM / Key: Em（Eドリアン）、`INTRO(4) -> A_MELO(8) -> CHORUS(8)` で 3 種の `roleMap` 役割交代（Aメロで Ch1 刻み＋Ch2 白玉、サビで Ch1 伸び＋Ch2 16分アルペジオ逆転）を構築。Music Linter **100点（0 ERROR / 0 WARN / PASS）**。
- **1コース目 `SKYLINE CIRCUIT` BGM（[`src/audio/songs/skylineCircuit.ts`](file:///home/antigravity/float-racer/src/audio/songs/skylineCircuit.ts) — `METROPOLIS VELOCITY`）**: 164 BPM / Key: F→G 転調、`INTRO(4) -> A_MELO(8) -> B_MELO(8: Ch3 全音符ペダル溜め) -> CHORUS(8: Gメジャー解放)` を 5 段階フローで構築。Music Linter **100点（0 ERROR / 0 WARN / PASS）**。
### Phase 3.6（フレーズ連結 `PHRASE_FLOW` ＆ 反復構造 `phraseForm` 導入・タイトル＆1コース目再構築）
- **ガイド＆ツール＆エンジン拡張**:
  - [`docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md`](file:///home/antigravity/float-racer/docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md) / [`src/audio/SongTypes.ts`](file:///home/antigravity/float-racer/src/audio/SongTypes.ts) / [`src/audio/MusicLinter.ts`](file:///home/antigravity/float-racer/src/audio/MusicLinter.ts) に、Step 4 冒頭の **`phraseForm`（`REPEAT_4X2` / `REPEAT_2X2_2X2` / `THROUGH_8`）選択**、1小節ぶつ切りを検知する **`PHRASE_FLOW`（小節境界連結率 40% 以上）**、および小節跨ぎ先のコードまで検証する **`LONG_TONE_HARMONY` 拡張** を追加。
  - [`src/audio/SongExpander.ts`](file:///home/antigravity/float-racer/src/audio/SongExpander.ts) にて `PAD_HOLD` / `PEDAL_WHOLE` を隙間ゼロ（`4.0拍`）化し、任意の `tieSameChord?: boolean` オプトイン結合を追加。[`src/audio/RaceBgmSequencer.ts`](file:///home/antigravity/float-racer/src/audio/RaceBgmSequencer.ts) の非スタッカート音ゲートを `0.99` へ広げてレガート感を向上。
- **タイトル＆`SKYLINE CIRCUIT` 再ブラッシュアップ**:
  - 毎小節の機械的休符を排し、小節線を越えて歌う 2〜4 小節の大きなフレーズ＋王道 `REPEAT_4X2` サビ（＋`SKYLINE CIRCUIT` の `REPEAT_2X2_2X2` Bメロ）へ再構築。新ルール込みの `npm run lint-bgm` で両曲とも **100点（0 ERROR / 0 WARN / PASS）** 達成。
### Phase 3.7（主旋律ガードレール5ルール追加・ミックス音量バランス抜本修正・タイトル維持＆1コース目大胆刷新）
- **作曲ガイド＆Linter拡張**:
  - [`docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md`](file:///home/antigravity/float-racer/docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md) と [`src/audio/MusicLinter.ts`](file:///home/antigravity/float-racer/src/audio/MusicLinter.ts) に、主旋律の運動法則・輪郭ガードレール **5ルール**（`MELODY_STEP_RATIO`・`MELODY_GAP_FILL`・`MELODY_CONSECUTIVE_SAME`・`MELODY_AMBITUS`・`MELODY_SINGLE_APEX`）を追加。さらに開始リズム語彙カタログおよび「ロングトーン伸ばし切り → 直接休符／休み小節（`ch1: []`）」の作例を統合。
  - [`src/audio/SongExpander.ts`](file:///home/antigravity/float-racer/src/audio/SongExpander.ts) にて Ch2 アルペジオの上限を `G4 (MIDI 67)` 付近に折り返すクローズボイシング調整を実施し、Ch1 が高音域へ押し上げられず黄金帯域（`A4〜E6`）で歌えるよう改善。
- **シーケンサー＆ミックス音量バランス抜本修正**:
  - [`src/audio/SoundManager.ts`](file:///home/antigravity/float-racer/src/audio/SoundManager.ts) の `leadShaper` 出力側にメイクアップ減衰（`0.60`）を追加し、オーバードライブの +5 dB 増幅によるメロディ突出を解消。
  - [`src/audio/RaceBgmSequencer.ts`](file:///home/antigravity/float-racer/src/audio/RaceBgmSequencer.ts) にて Ch1 `peak` 適正化・高音域聴覚ラウドネス補正（MIDI 76超）・`euroSynth` LPF 軟化（`6200 → 4600Hz`）・ロングトーン自然減衰・Ch2 サブ音量底上げ（`0.10〜0.11 → 0.138〜0.148`）を実装。
- **タイトル維持＆`SKYLINE CIRCUIT` 大胆刷新**:
  - [`src/audio/songs/title.ts`](file:///home/antigravity/float-racer/src/audio/songs/title.ts): Em・156 BPM・`euroSynth` の華やかGP個性を保ちつつ、黄金帯域へ整理・ギャップフィル解消・伸ばし切り直接休み小節（`ch1: []`）を導入。新Linter **100点（PASS）**。
  - [`src/audio/songs/skylineCircuit.ts`](file:///home/antigravity/float-racer/src/audio/songs/skylineCircuit.ts): タイトル曲と完全に差別化し、**Dメジャー・164 BPM・`synthBrass`＋`crystalBell`＋`electricBass`** へ大胆刷新。テンプレート頭出しを全廃し、小節頭2拍ロングトーン開始・裏拍付点・4分階段上昇・跨ぎ伸ばし切り休み小節（`ch1: []`）を採用。新Linter **100点（PASS）**。

### Phase 3.8（全8曲 BGM サウンドトラック総仕上げ・新音色 `electroHorn` 追加・全曲 Music Linter 100/100 PASS 達成）
- **新音色追加**: [`src/audio/SfcWavetables.ts`](file:///home/antigravity/float-racer/src/audio/SfcWavetables.ts) / [`src/audio/SongTypes.ts`](file:///home/antigravity/float-racer/src/audio/SongTypes.ts) / [`src/audio/RaceBgmSequencer.ts`](file:///home/antigravity/float-racer/src/audio/RaceBgmSequencer.ts) に電子ラッパ音色 `electroHorn`（フォルマント倍音波形＋ブラススウェル LPF）を追加。
- **全8曲の最終調整（全曲 100/100・0 ERROR・0 WARN PASS）**:
  - **タイトル (`title.ts` — `IRON IGNITION`)**: 154 BPM / `Dm → Fm(+3半音転調)` / `overdriveLead` 主体のハードボイルド構成へ刷新（ギター単音右上がり前奏→休符ブレイク→長音主体の中低音メロディ＆高速バック→Fm転調メロディアス部→音の少ない休みパート→前半へ帰還）。
  - **1コース目 (`skylineCircuit.ts` — `METROPOLIS VELOCITY`)**: 2小節のテンポ組だけの前奏を追加し、`Bm7`・`Cmaj7` 借用和音・スラップベース・波打ちシンコペで牧歌的さを排除したクール＆爽快仕様へ調整。
  - **2〜4コース目 (`hyperHelixLoop.ts` / `solarCanyon.ts` / `orbitalRing.ts`)**: 既存メロディと構成を保持しつつアンチパターンのみ局所排除。`orbitalRing.ts` には予感に満ちた4小節の右上がり前奏を追加。
  - **5コース目 (`tempestJungle.ts` — `APEX JUNGLE BREAKS`)**: 怪しげなフリジアン＆トライバルDnBの雰囲気を維持しつつ、主旋律を新音色 `electroHorn`（電子ラッパ）の完全オリジナル蛇行メロディへ刷新。
  - **6コース目 (`arcticAurora.ts` — `AURORA MACH FLIGHT`)**: 4小節の氷前奏＋上ずりを抑えた切ない `crystalBell` 主旋律（4小節目長音＋休符）＋8小節まるごとバック攻めパート（`sec_bridge_a` / `sec_bridge_b`）へ明確分離。
  - **リザルト (`result.ts` — `TWILIGHT PODIUM`)**: 現状維持（100/100 PASS）。
- **検証**: `npm run lint-bgm` 全8曲 **100/100 PASS（0 ERROR / 0 WARN）**、`npm run build` 0 エラー確認済み。
### Phase 3.9（フレーズ単位評価＆間奏ルール導入・骨格音［キー音］設計法追加・シーケンサー改良・タイトル＆1コース目再構築）
- **シーケンサー改良**: [`src/audio/RaceBgmSequencer.ts`](file:///home/antigravity/float-racer/src/audio/RaceBgmSequencer.ts) に `gate` 終端までの音量保持＋`0.13s` リリース延長・モノフォニック制御（`cutGain`）・半音 `BEND_UP`・遅延＆浅めの `VIBRATO` を反映。
- **ガイド・型・Music Linter 大幅刷新**:
  - [`docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md`](file:///home/antigravity/float-racer/docs/BGM_COMPOSITION_AND_LINTER_GUIDE.md) / [`src/audio/SongTypes.ts`](file:///home/antigravity/float-racer/src/audio/SongTypes.ts) / [`src/audio/MusicLinter.ts`](file:///home/antigravity/float-racer/src/audio/MusicLinter.ts) にて、`REST_RATIO`・`SHORT_NOTE_RUN` を廃止し、フレーズ単位評価4ルール（`MAX_PHRASE_SPAN` / `BREATH_SIZE` / `DENSE_ATTACK_RUN` / `PHRASE_ENDING_RATIO`）、`STAB` ロール＆`STAB_REALITY`、`MELODY_PINGPONG`、`beat: 3.0` 跨ぎ偏重チェック、和声カラーノート比率、`interludeStyle`（`RHYTHM_ATTACK` / `TENSION_BREAK` / `SOLO_SHOWCASE`）と間奏専用4ルールを実装。
  - さらに Step 4-1 に「骨格音（キー音）先行設計・先取音方針の曲コメント明記・残り3拍の基本形・ピックアップ・ラン・逆側キー」および「平易な表現・音楽用語・効果の対応表」を追加。
- **タイトル＆1コース目の再構築（新Linter 100/100 PASS）**:
  - [`src/audio/songs/title.ts`](file:///home/antigravity/float-racer/src/audio/songs/title.ts)（`IRON IGNITION`, 154 BPM, `Dm → Fm`）：一から完全再作曲。ギター単音前奏＋1.5拍無音ブレイク → Aメロ（`ch2=PAD_HOLD` 帯域分離・抑圧中低域骨格音）→ Fm転調サビ（`ch2=ARP16` 解禁・開放高音キー・`beat 3.5` 先取音）→ `TENSION_BREAK` 休みパート（`BREAKDOWN_HAT` 脈動維持＋後半ビルドアップ＆`FILL_IN`）。
  - [`src/audio/songs/skylineCircuit.ts`](file:///home/antigravity/float-racer/src/audio/songs/skylineCircuit.ts)（`METROPOLIS VELOCITY`, 164 BPM, `D`）：2小節テンポ組前奏を維持しつつ、骨格音＋`beat 3.5` 先取音・`3.5拍(1.28s)` 大着地＋`0.5〜1.0拍` ブレス・2音往復排除で全セクションのメロディを再構築。
- **検証**: `--self-test` 全通過、`title` / `skyline-circuit` ともに **100 / 100 PASS**、`npm run build` 0 エラー確認済み。
