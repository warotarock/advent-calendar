export enum DefaultModelLayer {
  RequirementIdeal = 'RequirementIdeal',
  TechnicalIdeal = 'TechnicalIdeal',
  Analysis = 'Analysis',
  ActualCode = 'ActualCode',
}

export interface LabelObject {
  label: string | undefined;
}

export interface LocationObject {
  location: number[];
}

export interface Linkable extends LabelObject {
}

export type NodeClassOf<T> = {
  [K in keyof T]?: Linkable
}

export interface GraphObject {
  initialize(sg: any): void;
}