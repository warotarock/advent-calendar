/**
 * 値を [min, max] の範囲にクランプする
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}
