import { LabelObject, LocationObject } from './types';

export type SGColorName =
  | 'blue'
  | 'green'
  | 'red'
  | 'yellow'
  | 'purple'
  | 'orange'
  | 'cyan'
  | 'magenta'
  | 'teal'
  | 'coral'
  | 'navy'
  | 'gray'
  | 'pink'
  | 'lime'
  | 'indigo'
  | (string & {});

export interface SGGraphGroupOptions {
  left: number;
  top: number;
  width: number;
  height: number;
  color?: SGColorName;
  borderColor?: SGColorName;
}

export class SGGroup implements LocationObject, LabelObject {
  location: number[] = [0, 0];
  size: number[] = [0, 0];
  label: string = '';
  color?: string;
  borderColor?: string;

  constructor(options: SGGraphGroupOptions) {
    this.location = [options.left, options.top];
    this.size = [options.width, options.height];
    this.color = options.color;
    this.borderColor = options.borderColor;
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
