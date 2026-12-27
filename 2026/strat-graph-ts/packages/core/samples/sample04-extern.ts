
// 1. トップレベル変数（定数）
export const INITIAL_PRICE = 1000;
export const TAX_RATE = 0.1;

// 2. 関数定義
// memo は params に記述しないことで「未記述の引数は非表示」を手動確認
export function calcTax(price: number, rate: number, memo?: string): number {
  return Math.floor(price * rate);
}

export function calcTotal(price: number, tax: number): number {
  return price + tax;
}

// 3. クラス定義（privates の赤文字警告の手動確認用）
export class DisplayService {
  show(total: number) {
    console.log(`Total: ${total}`);
  }
}
