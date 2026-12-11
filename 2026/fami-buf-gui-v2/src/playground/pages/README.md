# pages

# ディレクトリ構成

| パス | 概要 |
| ---- | ---- |
| [page-interface.ts](./page-interface.ts) | 各ページが実装すべきライフサイクルと入力イベントの共通インターフェース。 |
| [rpg-demo-page.ts](./rpg-demo-page.ts) | レトロRPG風のメニュー操作と画面遷移を再現したデモ画面。 |
| [overlay-demo-page.ts](./overlay-demo-page.ts) | 透明・半透明パレットを用いて背景Canvas上へオーバーレイUIを重ねるデモ画面。 |
| [components-page.ts](./components-page.ts) | アイコンボタン・スライダー・チェックボックスの個別動作確認ページ。 |
| [custom-page.ts](./custom-page.ts) | カスタムノード（`nodeof`）の定義と複合コンポーネント再利用の例。 |
| [test-page.ts](./test-page.ts) | 枠スタイル・フォント切替・複数行テキスト入力を確認するテスト用画面。 |
| [benchmark-page.ts](./benchmark-page.ts) | 各種描画高速化手法をブラウザ上で比較計測するベンチマーク画面。 |
| [benchmark-runner.ts](./benchmark-runner.ts) | 4カテゴリの描画ベンチマーク計測エンジンとMarkdown出力ユーティリティ。 |

## 概要

プレイグラウンド上で切り替え表示される個別画面を格納しています。目的に応じてページを独立させることで、ライブラリの様々なユースケースを整理して検証できるようにしています。
