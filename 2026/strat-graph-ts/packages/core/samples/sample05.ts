import { SG } from "../src";

// =============================================================================
// スタティックなメンバ（プロパティ、メソッド）をグラフに表示する各種のサンプルコード
//
// 1. SG.instantiate(Class):
//    クラスのインスタンスメンバと static メンバ（プロパティ・メソッド）の両方を
//    ノードのプロパティとして自動抽出・表示する例。
//
// 2. SG.instantiateStatic(Class):
//    ユーティリティクラスなどの static メンバのみをノードのプロパティとして抽出し、
//    インスタンスメンバは含めない例。
//
// 3. showProperties による static メンバの絞り込み:
//    クラス内の static メンバのみを選択して表示する例。
//
// 4. static private メンバの表示:
//    static private なメンバを privates オプションに指定してポート化する例。
//
// 5. グラフクラス自体の static プロパティの参照:
//    グラフ定義クラス（SGGraph）の static プロパティに定義したノード定義を
//    class オプションに指定してノード化する例。
//
// 6. SG.instantiateFunction(Class.staticMethod):
//    クラスの static メソッドを関数ノードとして利用し、引数を params でポート化する例。
//    （存在しない引数名はエディタ上で赤文字警告表示されます）
//
// 7. 各種 static メンバ間のリンク接続:
//    static プロパティや static メソッド同士、または通常ノードとのリンク接続の例。
// =============================================================================

// --- サンプル用バッキングクラス定義 ---

/**
 * インスタンスメンバと static メンバの両方を持つサービスクラス
 */
class DatabaseService {
  // インスタンスメンバ
  connectionId: string = "conn-001";
  connect(): void {}

  // static メンバ（設定値・ファクトリメソッド）
  static defaultPort: number = 5432;
  static maxPoolSize: number = 20;
  static createPool(): void {}

  // static private メンバ
  private static internalSecret: string = "secret-key-12345";
}

/**
 * すべて static メンバで構成されるユーティリティクラス
 */
class MathHelper {
  static PI: number = 3.14159;
  static round(val: number): number {
    return Math.round(val);
  }
  static clamp(val: number, min: number, max: number): number {
    return Math.min(Math.max(val, min), max);
  }
}

/**
 * スタティックなメンバをグラフに表示するサンプルグラフ
 */
export class StaticMembersGraph extends SG.SGGraph {
  // グラフ定義クラス自身の static プロパティとして共通ノード仕様を定義
  static sharedConfig = {
    apiKey: new SG.NodeProperty<string>("APIキー"),
    timeout: new SG.NodeProperty<number>("タイムアウト(ms)"),
  };

  initialize(sg: SG.SGContext) {
    // -------------------------------------------------------------------------
    // 背景グループ定義
    // -------------------------------------------------------------------------
    sg.group("サービス層（インスタンス・静的メンバ混在）", {
      left: 46,
      top: 20,
      width: 474,
      height: 480,
      color: "blue",
    });

    sg.group("共通モジュール（静的メンバ中心）", {
      left: 540,
      top: 20,
      width: 560,
      height: 480,
      color: "green",
    });

    // -------------------------------------------------------------------------
    // 1. SG.instantiate: インスタンスメンバと static メンバの両方を表示するノード
    //    privates で static private メンバも追加
    // -------------------------------------------------------------------------
    const dbNode = sg.node("DBサービス", {
      left: 302,
      top: 62,
      class: SG.instantiate(DatabaseService),
      privates: {
        internalSecret: new SG.NodeProperty<string>("内部秘密鍵"),
      },
    });

    // -------------------------------------------------------------------------
    // 2. SG.instantiateStatic: 静的ユーティリティクラスの static メンバのみを表示
    // -------------------------------------------------------------------------
    const mathNode = sg.node("数学ユーティリティ", {
      left: 560,
      top: 60,
      class: SG.instantiateStatic(MathHelper),
    });

    // -------------------------------------------------------------------------
    // 3. showProperties: static メンバのみを選択して表示するノード
    // -------------------------------------------------------------------------
    const dbConfigNode = sg.node("DB静的設定", {
      left: 80,
      top: 62,
      class: SG.instantiate(DatabaseService),
      showProperties: ["defaultPort", "maxPoolSize", "createPool"],
    });

    // -------------------------------------------------------------------------
    // 4. グラフ定義クラス自体の static プロパティ（sharedConfig）を参照するノード
    // -------------------------------------------------------------------------
    const configNode = sg.node("共通設定", {
      left: 560,
      top: 300,
      class: StaticMembersGraph.sharedConfig,
    });

    // -------------------------------------------------------------------------
    // 5. SG.instantiateFunction: static メソッドを関数ノードとして利用
    //    引数は params で指定。存在しない引数名はエディタ上で赤文字警告表示されます
    // -------------------------------------------------------------------------
    const clampNode = sg.node("範囲制限(static関数)", {
      left: 840,
      top: 60,
      class: SG.instantiateFunction(MathHelper.clamp),
      params: {
        val: new SG.NodeProperty<number>("入力値"),
        min: new SG.NodeProperty<number>("最小値"),
        max: new SG.NodeProperty<number>("最大値"),
      },
    });

    // -------------------------------------------------------------------------
    // 6. static メンバを交えたリンク接続
    // -------------------------------------------------------------------------
    // DBサービスの static プロパティ -> 数学ユーティリティの static メソッド
    sg.link({
      from: dbNode.properties.defaultPort,
      to: mathNode.properties.round,
      fromPort: "right",
      toPort: "left",
    });

    // 共通設定のプロパティ -> DBサービス の static private メンバ
    sg.link({
      from: configNode.properties.apiKey,
      to: dbNode.privates.internalSecret,
      fromPort: "left",
      toPort: "right",
    });

    // DBサービスの static メソッド -> DB静的設定ノードの static メソッド
    sg.link({
      from: dbNode.properties.createPool,
      to: dbConfigNode.properties.createPool,
      lineStyle: "dashDot",
    });

    // 数学ユーティリティの static プロパティ -> static 関数ノードの引数ポート
    sg.link({
      from: mathNode.properties.PI,
      to: clampNode.params.val,
      fromPort: "right",
      toPort: "left",
    });
  }
}
