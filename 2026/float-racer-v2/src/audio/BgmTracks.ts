import { BgmTrackId, SongData } from './SongTypes';
import { ARCTIC_AURORA_SONG } from './songs/arcticAurora';
import { HYPER_HELIX_LOOP_SONG } from './songs/hyperHelixLoop';
import { ORBITAL_RING_SONG } from './songs/orbitalRing';
import { RESULT_SONG } from './songs/result';
import { SKYLINE_CIRCUIT_SONG } from './songs/skylineCircuit';
import { SOLAR_CANYON_SONG } from './songs/solarCanyon';
import { TEMPEST_JUNGLE_SONG } from './songs/tempestJungle';
import { TITLE_SONG } from './songs/title';

export type { BgmTrackId, SongData } from './SongTypes';

export const ALL_SONGS: SongData[] = [
  TITLE_SONG,
  RESULT_SONG,
  SKYLINE_CIRCUIT_SONG,
  HYPER_HELIX_LOOP_SONG,
  SOLAR_CANYON_SONG,
  ORBITAL_RING_SONG,
  TEMPEST_JUNGLE_SONG,
  ARCTIC_AURORA_SONG,
];

const SONG_MAP = new Map<BgmTrackId, SongData>(ALL_SONGS.map((s) => [s.id, s]));

export function getSongData(id: BgmTrackId): SongData {
  return SONG_MAP.get(id) ?? ORBITAL_RING_SONG;
}

export function resolveCourseBgmId(courseId: string): BgmTrackId {
  switch (courseId) {
    case 'skyline-circuit':
    case 'hyper-helix-loop':
    case 'solar-canyon':
    case 'orbital-ring':
    case 'tempest-jungle':
    case 'arctic-aurora':
      return courseId;
    default:
      return 'orbital-ring';
  }
}
