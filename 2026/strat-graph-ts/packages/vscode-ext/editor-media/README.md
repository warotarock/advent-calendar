# StratGraph / vscode-ext - VSCode拡張機能の実装

## ディレクトリ構成

### src

| パス | 概要 |
|---|---|
| [canvasRenderer.ts](./src/canvasRenderer.ts) | Canvas APIを使ったグラフの描画処理。最背面のグループ（矩形・枠線・ラベル）、リンク、ノード、選択状態、サイズ変更モード時のハンドル（4頂点の円・4辺の正方形）などを描画する関数群を提供する。不整合なプロパティ（`invalidPrivate`・`invalidParam`）の警告色描画も担当。 |
| [colorUtils.ts](./src/colorUtils.ts) | CSS カラー文字列（Web カラー名、#hex、rgb/rgba など）の解析およびグループ用の淡い半透明背景色・明るいボーダー色・ラベル色の自動導出ユーティリティ。 |
| [dto-proxy.ts](./src/dto-proxy.ts) | DTOの各フィールドの `undefined` 値をデフォルト値に正規化するプロキシクラス実装。`GraphNodeProxy`・`GraphLinkProxy`・`GraphPropertyProxy` を提供し、サイドバーUIやドラッグ処理での扱いを容易にする。 |
| [dto.ts](./src/dto.ts) | 拡張機能バックエンド部からWebView側へ渡されるデータ転送オブジェクト（DTO）の型定義。`GraphData`（`groups` 含む）・`GraphNode`・`GraphLink`・`GraphGroup`・`NodeProperty`（`invalidPrivate`・`invalidParam` フラグ含む）などのインターフェースを含む。 |
| [graph-drawing.ts](./src/graph-drawing.ts) | 描画処理で使用するデータ構造の定義。`undefined` なし・すべて数値に正規化された `DrawNode`・`DrawGroup`・`DrawLink`・`DrawProperty`（`invalidParam` 含む）と、パン/ズーム/選択状態/サイズ変更モード（ハンドル定義）を保持する `RenderState`・`LinkDragState` を含む。 |
| [graph-layout.ts](./src/graph-layout.ts) | ノードグラフエディタのレイアウト計算を行う純粋関数群。ノード高さ・プロパティ位置・接続エンドポイント座標などの算出ロジックを担う。 |
| [graph-hit-test.ts](./src/graph-hit-test.ts) | マウスクリック・ホバー時のヒットテスト（当たり判定）の型定義と処理。`HitTarget`（ノード・プロパティ・ポート・リンク・グループ・リサイズハンドル）・`RectHitArea`・`CircleHitArea`・`PolylineHitArea` などの型とヒットテスト関数を含む。 |
| [node-editor-app.ts](./src/node-editor-app.ts) | LitElementベースのノードエディタメインアプリコンポーネント。グラフデータの管理、右上ツールバー・エラーリスト表示、ユーザーインタラクション処理、VS Code APIとのメッセージ通信を担う。 |
| [theme.ts](./src/theme.ts) | Light/Darkテーマの色定義。`ThemeColors` インターフェース（グループ用のデフォルト色含む）と `getThemeColors()`・`getLayerColor()` 関数を提供する。 |
