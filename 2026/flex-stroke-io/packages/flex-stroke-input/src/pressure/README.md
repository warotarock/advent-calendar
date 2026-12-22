# pressure

筆圧値の空間的平滑化およびテスト・非筆圧デバイス向けの擬似筆圧生成を提供するモジュールです。

# ファイル構成

| パス | 概要 |
| -------- | ---- |
| [index.ts](./index.ts) | 筆圧処理モジュールのエクスポート用エントリポイント。 |
| [types.ts](./types.ts) | バイラテラル筆圧平滑化および筆圧エミュレーションの型定義。 |
| [bilateral-filter.ts](./bilateral-filter.ts) | 沿面距離重みと筆圧差重みを用いたバイラテラル筆圧平滑化および開始インデックス指定の増分更新 (`filterPressureBilateral`, `updatePressureBilateral`)。 |
| [pressure-emulator.ts](./pressure-emulator.ts) | 筆圧非対応デバイスおよび再現テスト向けの擬似筆圧生成 (`emulateStrokePressure`)。 |
