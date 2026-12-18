# flex-stroke-input

このディレクトリには、ポインタ入力によるストローク入力ロジックのソースコードを配置します。

# モジュール構成

モジュールは処理内容（機能単位）で分割しており、パイプラインの処理順序（ステージ概念）とは切り離しています。

## src

| パス | 概要 |
| -------- | ---- |
| [index.ts](./src/index.ts) | 全ての公開 API のエントリポイント。 |
| [types](./src/types/README.md) | ポインタ入力・ストローク生成に関する基礎データ型定義。 |
| [common](./src/common/README.md) | デバイススケール正規化や汎用数値関数などの非幾何共通ユーティリティ。 |
| [geometry](./src/geometry/README.md) | 累積弧長計算・直線性評価・角検出・単純線判定などの幾何計算および構造解析。 |
| [smoothing](./src/smoothing/README.md) | 角保護付き弧長ベース Taubin スムージング等の座標平滑化。 |
| [simplify](./src/simplify/README.md) | Ramer–Douglas–Peucker 等によるポリライン頂点間引き。 |
| [split](./src/split/README.md) | 検出された角を境界としたストローク分割処理。 |
| [pressure](./src/pressure/README.md) | バイラテラル筆圧平滑化および検証用筆圧エミュレーション。 |
| [interpolate](./src/interpolate/README.md) | Catmull-Rom スプライン補間、弧長テーブル構築、およびリサンプリング。 |
| [styling](./src/styling/README.md) | 入り抜きプロファイル正規化および線幅・不透明度などのスタイル属性計算。 |
| [pipeline](./src/pipeline/README.md) | Stage 0〜Stage 5 の論理ステージを統合実行するストローク処理パイプライン。 |

# パイプラインの処理ステージ（設計上の概念）

統合パイプライン（[stroke-pipeline.ts](./src/pipeline/stroke-pipeline.ts)）は上記モジュールを組み合わせ、以下の論理ステージで処理を実行します。

1. **Stage 0（入力受付）**: ポインタ生点列の受け取りと任意の筆圧エミュレーション適用
2. **Stage 1（座標整形・単純化）**: 角保護付き座標スムージング、RDP 間引き、インクリメンタル確定
3. **Stage 2（ストローク分割）**: 角検出・交点推定とセグメント分割
4. **Stage 3（属性値平滑化）**: セグメント単位のバイラテラル筆圧平滑化
5. **Stage 4（曲線生成）**: Catmull-Rom 補間・リサンプリング（`'width-adaptive'` 時は入り抜き評価と協調してスタンプ間隔を算出）
6. **Stage 5（スタイル確定）**: 最終的な線幅 (`lineWidth`)・不透明度 (`opacity`) の算出

# リサンプリング方式（`spacingMode`）

統合パイプラインの `options.interpolate.spacingMode` では、用途に応じて 2 種類のリサンプリング方式を選択できます。

## 1. `'fixed'`（固定間隔／角度適応サンプリング：既定）

- **目的・想定用途**
  頂点間をベジェ曲線や連続ポリゴンリボンで結んで描画するライン描画（`flex-stroke-render` による GPU ストローク描画など）を主な対象としています。
- **動作仕様**
  `stepLength` を基準に等間隔でサンプリングし、`maxAnglePerStepDeg > 0` を指定した場合は曲率の大きい円弧の潰れを防ぐため偏向角に応じた適応サンプリングを行います。また、終端直前の極小余りセグメントによるポリゴン分割の不安定化を防ぐため、`minEndStepRatio` により許容長未満の中間点を間引きます。
- **利用例（ビュー倍率との連携）**
  画面上の見た目の曲線品質を一定に保つ用途では、画面ピクセル基準の `stepLength` をビューのズーム倍率（`1 / scale`）でスケーリングしてキャンバス座標系へ換算して渡す構成が適しています。

## 2. `'width-adaptive'`（太さ連動・等位相サンプリング）

- **目的・想定用途**
  各出力頂点に円形やテクスチャ等のスタンプ（直径 = その地点の `lineWidth`）を順次配置して一本の線に見せる、スタンプ形式ブラシの描画を対象としています。入り抜き（Stage 4/5 連携）や筆圧・短いストロークのスケーリングを含めた最終的な太さに応じて間隔を自動調整し、太さが変化する区間でもスタンプ同士の重なり具合や見た目の濃さを一定に保ちます。
- **動作仕様**
  1. **セグメント長に応じた分割数の自動調整**: `subdivisionMode: 'adaptive'` を用い、制御点間の距離に応じて Catmull-Rom の弧長テーブル細分化数を自動調整します（`minSubdivisionsPerSegment` 未指定時は `subdivisionsPerSegment` を最小分割数のフォールバックとして使用し、2点直線も同じ経路で細分化します）。
  2. **入り抜き・太さ評価との 1 パス連携**: 動的サンプリング後の頂点密度（細い端部ほど高密度）に代表筆圧（`plateauPercentile`）が偏らないよう、細分テーブル上の均等サンプル筆圧とグループ総弧長から入り抜き・短線スケーリングの評価コンテキストを先に確定します。
  3. **累積スタンプ位相と等位相再配分**: 各地点の推定太さ $w(s)$ から目標間隔 $d(s) = \max(\text{minStepLength},\ w(s) \times \text{widthStepRatio})$（既定値 `widthStepRatio = 0.15`、`minStepLength = 0.5`）を求め、逆数密度の台形積分による累積位相 $\Phi(s)$ を算出します。最後に総位相 $\Phi_{\text{total}}$ を整数分割した等位相ステップで点を配置することで、終端でのくびれや急な間隔開きをなくし、始点から終点まで均一な重なりで着地させます。
- **利用方法（設定例）**
  `runStrokePipeline` / `pushStrokePipeline` のオプションで以下のように指定します。
  ```ts
  {
    interpolate: {
      enabled: true,
      spacingMode: 'width-adaptive',
      widthStepRatio: 0.15,        // スタンプ直径に対する間隔比率（既定: 0.15）
      minStepLength: 0.5,          // 極細区間の過密防止用最小間隔 px（既定: 0.5）
      subdivisionsPerSegment: 4,   // 適応分割時の最小分割数フォールバックとしても機能
    },
    width: {
      enabled: true,
      baseLineWidth: 24.0,         // キャンバス座標上のスタンプ基準直径
      useProfileFactor: false,
    },
  }
  ```

### なぜ `'width-adaptive'` ではビューのズーム倍率を影響させないのか

スタンプブラシにおける太さ（`baseLineWidth` や入り抜き後の `lineWidth`）は、画面表示の拡大・縮小倍率に左右されない**キャンバス／ワールド座標上の描画サイズ**として決まります。スタンプ同士が所定の割合（たとえば太さの 15%）で重なり続けるかどうかは、あくまでキャンバス座標上のスタンプ直径と頂点間距離の比率で決まるためです。

仮に `'width-adaptive'` でサンプリング下限（`minStepLength`）や基準間隔にビューのズーム倍率（`1 / scale`）を掛けてしまうと、次のような破綻が起きます。

- **ズームアウト時（`scale < 1`）**: 逆数 `1 / scale` により `minStepLength` が大きく引き上げられ、ブラシの本来の太さ比率で決まる間隔よりも強制的に粗く打たれてしまい、スタンプの重なり不足によるくびれ・数珠つなぎが発生する。
- **ズームイン時（`scale > 1`）**: 逆に下限や基準ステップが過剰に小さくなり、半透明スタンプの過剰重複による濃化や頂点数の増加を招く。

そのため、描画操作中の入力間引き（RDP 許容誤差 `epsilon` やポインタ移動しきい値など入力解像度側のパラメータ）はビュー倍率に応じて調整しても、`'width-adaptive'` 側の `widthStepRatio`・`minStepLength`（および `enableMinSteps` 用の基準ステップ算出）にはズーム倍率を適用せず、常にキャンバス座標上の太さのみを基準として一貫したスタンプ重なりを保つ仕様としています。また、呼び出し側から `interpolate.stepLength` にズーム換算済みの値が渡されていても、`'width-adaptive'` 実行時はその値を参照しません。
