import { Linkable } from './types';

export interface NodePropertyOptions {
  description?: string;
  width?: number;
  height?: number;
}

export class NodeProperty<T> implements Linkable {
  readonly label: string | undefined;
  readonly description: string | undefined;
  readonly width: number;
  readonly height: number;

  constructor(label?: string, options?: NodePropertyOptions) {
    this.label = label;
    this.description = options?.description;
    this.width = Number.isFinite(options?.width) ? options!.width! : 160;
    this.height = Number.isFinite(options?.height) ? options!.height! : 24;
  }
}

export class NodeClass {
}

export type NodeClassInstance<T> = {
  [K in keyof T]: Linkable;
};

/**
 * コンストラクタ関数から Function 組み込みプロパティを除外し、
 * ユーザーが定義した static メンバー名のみを抽出する型
 */
export type StaticPropertyNames<C> = Exclude<keyof C, keyof Function | 'prototype'>;

/**
 * クラスの static メンバーに対応する NodeProperty マップ型
 */
export type NodeClassStatic<C> = {
  [K in StaticPropertyNames<C>]: Linkable;
};

/**
 * インスタンスメンバーと static メンバーをマージした NodeProperty マップ型
 */
export type NodeClassCombined<C> =
  C extends abstract new (...args: any[]) => infer T
    ? NodeClassInstance<T> & NodeClassStatic<C>
    : C extends { new(...args: any[]): infer T }
      ? NodeClassInstance<T> & NodeClassStatic<C>
      : NodeClassInstance<C>;

/**
 * 指定したクラスのインスタンスメンバーおよび static メンバーに対応する NodeProperty セットを自動生成する関数。
 */
export function instantiate<C extends (abstract new (...args: any[]) => any) | { new(...args: any[]): any }>(
  ctor: C
): NodeClassCombined<C> {
  return {} as NodeClassCombined<C>;
}

/**
 * 指定したクラスの static メンバーのみに対応する NodeProperty セットを自動生成する関数。
 */
export function instantiateStatic<C extends (abstract new (...args: any[]) => any) | object>(
  ctor: C
): NodeClassStatic<C> {
  return {} as NodeClassStatic<C>;
}

/**
 * 指定した関数に対応するノード定義を生成する関数。
 */
export function instantiateFunction<F extends (...args: any[]) => any>(fn: F): NodeClass {
  return {} as NodeClass;
}

/**
 * 指定した変数・定数に対応するノード定義を生成する関数。
 */
export function instantiateVariable<V>(val: V): NodeClass {
  return {} as NodeClass;
}