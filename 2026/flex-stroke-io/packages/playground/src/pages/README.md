# pages

プレイグラウンドのルーティングから切り替え可能な各手動テストページを配置するディレクトリです。

# ファイル構成

| パス | ルーティングURL | 概要 |
| -------- | ---- | ---- |
| [GpuStrokeInputPage.tsx](./GpuStrokeInputPage.tsx) | `/gpu-stroke-input` | ポインタ入力に対して `flex-stroke-input` パイプラインを適用し、`flex-stroke-render`（WebGL）で描画確認するテストページ。 |
| [StrokeInputPipelinePage.tsx](./StrokeInputPipelinePage.tsx) | `/stroke-input-pipeline` | ポインタ入力を受け取り、各処理（座標スムージング・間引き・分割・筆圧平滑化・補間・入り抜き）を Canvas API で可視化・検証するテストページ。 |
| [SharpCornerStrokePage.tsx](./SharpCornerStrokePage.tsx) | `/sharp-corner-stroke` | 急カーブ・鋭角折り返しを含むストローク（初期状態で `smudgeRadius = radius`）を描画し、内側ピボットのインデックス縮退・丸キャップ分割の切り替えやGPU三角形メッシュのワイヤーフレーム表示を確認するテストページ。 |
| [SingleStrokePage.tsx](./SingleStrokePage.tsx) | `/single-stroke-4pt` | 頂点数4のストローク1本を描画し、ポインタ操作による頂点選択・ドラッグ移動、頂点ごとの半径・ぼかし量・不透明度の変更、およびJSONテキストによる状態復元を行うテストページ。 |
