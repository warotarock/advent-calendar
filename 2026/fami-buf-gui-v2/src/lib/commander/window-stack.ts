/**
 * モーダル／ウィンドウ遷移のための汎用スタックヘルパー
 * スタックの最上位（末尾）を現在のアクティブフォーカス対象として扱うことで、
 * フォーカスの重複や「戻る」先の管理ミスを構造的に防ぎます。
 */
export class WindowStack<T extends string = string> {
  private stack: T[];
  private readonly minDepth: number;

  constructor(initial: readonly T[] = [], minDepth = 1) {
    this.stack = [...initial];
    this.minDepth = Math.max(0, minDepth);
  }

  /**
   * 現在のスタック最上位（フォーカス対象）のID
   */
  get current(): T | undefined {
    return this.stack.length > 0 ? this.stack[this.stack.length - 1] : undefined;
  }

  get depth(): number {
    return this.stack.length;
  }

  /**
   * 指定IDがスタック内に含まれているか（表示中か）
   */
  has(id: T): boolean {
    return this.stack.includes(id);
  }

  /**
   * 指定IDがスタック最上位か（フォーカス中か）
   */
  isTop(id: T): boolean {
    return this.current === id;
  }

  /**
   * 新しいウィンドウをスタックの最上位に積む
   */
  push(id: T): this {
    this.stack.push(id);
    return this;
  }

  /**
   * 最上位のウィンドウを指定IDに置き換える
   */
  replace(id: T): this {
    if (this.stack.length > 0) {
      this.stack[this.stack.length - 1] = id;
    } else {
      this.stack.push(id);
    }
    return this;
  }

  /**
   * 最上位のウィンドウを閉じて1つ前に戻る
   */
  pop(): T | undefined {
    if (this.stack.length <= this.minDepth) {
      return undefined;
    }
    return this.stack.pop();
  }

  /**
   * 指定したIDが最上位になるまでスタックを巻き戻す
   */
  popTo(id: T): this {
    while (this.stack.length > this.minDepth && this.current !== id) {
      this.stack.pop();
    }
    return this;
  }

  /**
   * スタックを指定の初期状態にリセットする
   */
  reset(initial: readonly T[]): this {
    this.stack = [...initial];
    return this;
  }
}
