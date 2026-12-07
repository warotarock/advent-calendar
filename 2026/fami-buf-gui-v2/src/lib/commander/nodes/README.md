# nodes

# ディレクトリ構成

| パス | 概要 |
| ---- | ---- |
| [index.ts](./index.ts) | 全UIノードコンポーネントの再エクスポート。 |
| [ui-node.ts](./ui-node.ts) | 基底クラス `UiNode`、AABB交差判定、基本描画ヘルパー。 |
| [frame-node.ts](./frame-node.ts) | 9スライスパターンで枠を描画する `FrameNode`。 |
| [text-node.ts](./text-node.ts) | 折り返し・クリッピング対応の `TextNode`。 |
| [menu-node.ts](./menu-node.ts) | リスト選択とカーソル操作を行う `MenuNode`。 |
| [icon-button-node.ts](./icon-button-node.ts) | 16×16アイコン＋テキストボタン `IconButtonNode`。 |
| [slider-node.ts](./slider-node.ts) | ドラッグ追従対応のスライダー `SliderNode`。 |
| [checkbox-node.ts](./checkbox-node.ts) | トグル状態を持つチェックボックス `CheckboxNode`。 |

## 概要

`FamiCommander` がツリー上で管理・描画する各種UIコンポーネントを部品ごとに分割して配置しています。各コンポーネントは `UiNode` の共通インターフェースを通じて、差分描画・領域復元・キーボードおよびポインター入力に対応します。
