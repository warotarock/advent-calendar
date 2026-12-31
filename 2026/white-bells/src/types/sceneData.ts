export interface IPOCurve {
  ipo_type: number;
  curve: number[][][];
  _lastTime?: number;
  _lastIndex?: number;
}

export interface DeformModelBone {
  BoneIndex: number;
  Parent: string | null;
  DefaultMatrix: number[];
}

export interface PartedDeformPart {
  bone_index: number[];
  positions: number[];
  texcoords: number[];
  faces: number[];
}

export interface RawModelData {
  model_type: 'buffer_direct' | 'parted_deform';
  model_subtype: '-' | 'bump_map';
  image_name: string[];
  vertex_positions: number[];
  vertex_normals: number[];
  vertex_texturecoords: number[];
  bones?: Record<string, DeformModelBone>;
  parts?: PartedDeformPart[];
  animations?: Record<string, unknown>;
}

export interface IPOAnimationBone {
  LocX?: IPOCurve | null;
  LocY?: IPOCurve | null;
  LocZ?: IPOCurve | null;
  QuatX?: IPOCurve | null;
  QuatY?: IPOCurve | null;
  QuatZ?: IPOCurve | null;
  QuatW?: IPOCurve | null;
  ScaleX?: IPOCurve | null;
  ScaleY?: IPOCurve | null;
  ScaleZ?: IPOCurve | null;
}

export type IPOBoneAnimation = Record<string, IPOAnimationBone>;

export interface ObjectAnimationData {
  PositionX?: IPOCurve | null;
  PositionY?: IPOCurve | null;
  PositionZ?: IPOCurve | null;
  RotationX?: IPOCurve | null;
  RotationY?: IPOCurve | null;
  RotationZ?: IPOCurve | null;
  ScaleX?: IPOCurve | null;
  ScaleY?: IPOCurve | null;
  ScaleZ?: IPOCurve | null;
}

export interface ObjectLayoutAnimationData {
  ObjectAnimationName: string | null;
  BoneAnimationName: string | null;
  AnimationStartTime: number;
}

export interface ObjectLayoutData {
  Name: string;
  ProcedureName: string;
  ModelName: string;
  Location: [number, number, number];
  YawPitchRoll: [number, number, number];
  Scaling: [number, number, number];
  ParentName: string;
  ShowTime: number;
  HideTime: number;
  IsCameraLocal?: boolean;
  dLocation?: [number, number, number];
  dRotation?: [number, number, number];
  Animation: ObjectLayoutAnimationData | null;
  ConstraintGroupName: string | null;
}

export interface CameraAnimationData {
  RotZ: IPOCurve;
  LocX: IPOCurve;
  LocY: IPOCurve;
  LocZ: IPOCurve;
  LookAtX: IPOCurve;
  LookAtY: IPOCurve;
  LookAtZ: IPOCurve;
  LocalX: IPOCurve;
  LocalY: IPOCurve;
  LocalZ: IPOCurve;
  LocalRotX: IPOCurve;
  LocalRotY: IPOCurve;
  LocalRotZ: IPOCurve;
}

export interface RawSceneData {
  models: Record<string, RawModelData>;
  bone_animations: Record<string, IPOBoneAnimation>;
  ipos: Record<string, ObjectAnimationData>;
  objects: {
    objectList: ObjectLayoutData[];
  };
  constraints: Record<string, unknown>;
  cameras: Record<string, CameraAnimationData>;
}
