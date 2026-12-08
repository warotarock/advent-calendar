export type GameScreen =
  | 'TITLE'
  | 'MACHINE_SELECT'
  | 'MODEL_STUDIO'
  | 'COURSE_SELECT'
  | 'RACE_CONFIRM'
  | 'RACE'
  | 'RACE_RESULT';

export type WallHeightType = 'low' | 'high';

export interface WallHeightSpec {
  left: WallHeightType;
  right: WallHeightType;
}

export interface MachineSpec {
  id: string;
  name: string;
  code: string;
  primaryColor: string;
  accentColor: string;
  /** Top cruise speed in km/h (display scale: 1000 - 1500 km/h) */
  maxSpeedKmh: number;
  /** Acceleration factor (km/h per second at low speed) */
  acceleration: number;
  /** Lateral steering responsiveness */
  handling: number;
  /** Relative mass for collision momentum calculation */
  mass: number;
  /** Adhesion strength resisting curvature/aero lift */
  adhesion: number;
  description: string;
  /** Optional URL to prebuilt .vmodel.json for built-in 64x64x64 machines */
  modelUrl?: string;
  /** Optional URL to lightweight 64x64 left-side thumbnail PNG */
  thumbnailUrl?: string;
  /** True if loaded from IndexedDB user custom models */
  isCustom?: boolean;
}

export type EnvironmentTheme =
  | 'skyline_day'
  | 'neon_helix'
  | 'solar_canyon'
  | 'orbital_ring'
  | 'tempest_jungle'
  | 'arctic_aurora';

export interface CourseControlPoint {
  x: number;
  y: number;
  z: number;
  /** Explicit bank/roll angle in radians around tangent axis */
  roll: number;
  /** Optional wall height override starting from this control point */
  leftWall?: WallHeightType;
  rightWall?: WallHeightType;
  /** Optional local track width multiplier (default 1.0, e.g. 1.5 for wide corkscrews) */
  widthScale?: number;
}

export interface BoostPadSpec {
  /** Normalized position along track loop [0, 1) */
  distanceRatio: number;
  /** Lateral offset from centerline in meters */
  lateral: number;
  /** Pad length along track in meters */
  length: number;
  /** Pad width across track in meters */
  width: number;
}

export interface CourseSpec {
  id: string;
  name: string;
  subtitle: string;
  difficulty: string;
  laps: number;
  /** Half-width of the drivable track surface in meters */
  halfWidth: number;
  /** Total number of participating machines (30 - 50) */
  racerCount: number;
  /** Wall height values in meters */
  wallHeights: Record<WallHeightType, number>;
  /** Visual 3D environment & sky theme */
  environmentTheme: EnvironmentTheme;
  /** Theme colors for procedural environment */
  skyColor: string;
  fogColor: string;
  cloudColor: string;
  cityColor: string;
  controlPoints: CourseControlPoint[];
  /** Dash plates / boost pads placed along the track */
  boostPads: BoostPadSpec[];
  description: string;
}

export interface RacerResultEntry {
  id: number;
  name: string;
  machineCode: string;
  isPlayer: boolean;
  rank: number;
  finished: boolean;
  finishTimeSec: number;
  bestLapSec: number;
  color: string;
}

export interface RaceResultSummary {
  courseId: string;
  courseName: string;
  machineId: string;
  machineName: string;
  playerRank: number;
  totalRacers: number;
  playerTimeSec: number;
  standings: RacerResultEntry[];
}
