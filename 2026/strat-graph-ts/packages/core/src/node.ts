import { NodeClass } from './property';
import { LabelObject, LocationObject } from './types';

/**
 * 型引数の逆推論を抑止するユーティリティ型
 */
type NoInfer<T> = [T][T extends any ? 0 : never];

export interface PropertyConfig {
  label?: string;
  description?: string;
  width?: number;
  height?: number;
}

export interface SGGraphNodeOptions<T extends NodeClass, P = {}, M = {}> {
  left: number;
  top: number;
  width?: number;
  height?: number;
  class: T;
  privates?: P;
  params?: M;
  /**
   * プロパティごとの表示ラベルや説明文などの上書き設定
   */
  propertyConfig?: Partial<Record<NoInfer<(keyof T | keyof P | keyof M) & string>, PropertyConfig>>;
  /**
   * ノードエディタに表示するプロパティ名の一覧。指定した場合、記載したプロパティのみ表示される。
   * hideProperties より優先される。
   */
  showProperties?: (NoInfer<(keyof T | keyof P | keyof M) & string>)[];
  /**
   * ノードエディタで非表示にするプロパティ名の一覧。showProperties が未指定の場合に有効。
   */
  hideProperties?: (NoInfer<(keyof T | keyof P | keyof M) & string>)[];
}

export class SGNode<T extends NodeClass, P = {}, M = {}> implements LocationObject, LabelObject {
  location: number[] = [0, 0];
  size?: number[];
  label: string = '';
  propertySet: T;
  privates: P;
  params: M;
  get properties() {
    return this.propertySet;
  }
  constructor(propertySet: T, privates?: P, params?: M) {
    this.propertySet = propertySet;
    this.privates = privates!;
    this.params = params!;
  }
  topLeft(left: number, top: number) {
    this.location = [left, top];
  }
  setSize(width: number, height: number) {
    this.size = [width, height];
  }
  setLabel(label: string) {
    this.label = label;
  }
}
