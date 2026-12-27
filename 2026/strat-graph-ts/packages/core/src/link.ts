import { Linkable } from './types';

export type SGGraphLinkPortPosition = 'auto' | 'top' | 'right' | 'bottom' | 'left';
export type SGGraphLinkCapType = 'none' | 'auto' | 'arrow' | 'circle' | 'diamond';
export type SGGraphLinkLineStyle = 'solid' | 'dashed' | 'dashDot' | 'dot';

export interface SGGrapthLinkOptions {
  from: Linkable;
  to: Linkable;
  fromPort?: SGGraphLinkPortPosition;
  toPort?: SGGraphLinkPortPosition;
  fromPortCap?: SGGraphLinkCapType;
  toPortCap?: SGGraphLinkCapType;
  lineStyle?: SGGraphLinkLineStyle;
}
