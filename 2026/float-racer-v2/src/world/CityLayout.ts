import * as THREE from 'three';
import { CourseSpec } from '../game/types';
import { TrackSpline } from '../track/TrackSpline';

export interface CityBuildingPlacement {
  index: number;
  x: number;
  yCenter: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  rotationY: number;
  yTop: number;
}

export interface BuildingClearanceViolation {
  buildingIndex: number;
  x: number;
  z: number;
  yTop: number;
  nearestTrackDist: number;
  horizontalClearance: number;
  verticalGapBelowTrack: number;
}

export const BUILDING_BASE_Y = -230;
export const BUILDING_WALL_SAFETY_MARGIN = 26; // Extra horizontal clearance beyond track edge
export const BUILDING_VERTICAL_SAFETY_MARGIN = 22; // Minimum gap if a building sits underneath the track

interface TrackSamplePoint {
  x: number;
  y: number;
  z: number;
  distance: number;
  halfWidth: number;
}

function sampleTrackPoints(spline: TrackSpline, stepMeters = 12): TrackSamplePoint[] {
  const count = Math.max(80, Math.ceil(spline.totalLength / stepMeters));
  const pts: TrackSamplePoint[] = [];
  const frame = spline.evaluateAtDistance(0);
  for (let i = 0; i < count; i++) {
    const d = (i / count) * spline.totalLength;
    spline.evaluateAtDistance(d, frame);
    pts.push({
      x: frame.position.x,
      y: frame.position.y,
      z: frame.position.z,
      distance: d,
      halfWidth: frame.halfWidth,
    });
  }
  return pts;
}

/**
 * Checks whether a building footprint (x, z, width, depth, yTop) maintains safe clearance
 * from all sampled points along the floating track spline (respecting variable widthScale).
 */
function checkCandidateClearance(
  bx: number,
  bz: number,
  bw: number,
  bd: number,
  yTop: number,
  trackPts: TrackSamplePoint[]
): { ok: boolean; minHorizClearance: number; minVertGap: number; nearestDist: number } {
  const bHalfRadius = Math.hypot(bw * 0.5, bd * 0.5);

  let minHorizClearance = Infinity;
  let minVertGap = Infinity;
  let nearestDist = 0;

  for (let i = 0; i < trackPts.length; i++) {
    const tp = trackPts[i];
    const requiredHoriz = tp.halfWidth + 1.8 + bHalfRadius + BUILDING_WALL_SAFETY_MARGIN;
    const horizDist = Math.hypot(bx - tp.x, bz - tp.z);
    const horizClearance = horizDist - (tp.halfWidth + 1.8 + bHalfRadius);
    const vertGapBelow = tp.y - yTop; // positive if building top is below track

    if (horizClearance < minHorizClearance) {
      minHorizClearance = horizClearance;
      minVertGap = vertGapBelow;
      nearestDist = tp.distance;
    }

    // Violation if horizontally too close AND building reaches near/above track elevation
    if (horizDist < requiredHoriz && vertGapBelow < BUILDING_VERTICAL_SAFETY_MARGIN) {
      return {
        ok: false,
        minHorizClearance: horizClearance,
        minVertGap: vertGapBelow,
        nearestDist: tp.distance,
      };
    }
  }

  return { ok: true, minHorizClearance, minVertGap, nearestDist };
}

/**
 * Deterministically generates background city tower / landmark placements guaranteed NOT to overlap
 * or intrude upon the track lane. Scales dynamically with the course's bounding radius.
 */
export function generateCityBuildings(
  course: CourseSpec,
  spline: TrackSpline,
  targetCount = 260
): CityBuildingPlacement[] {
  const trackPts = sampleTrackPoints(spline, 6);
  const cx = spline.boundsCenter.x;
  const cz = spline.boundsCenter.z;
  const maxScatterRadius = Math.max(1650, spline.boundsRadius + 650);
  const scaledCount = Math.round(targetCount * Math.max(1.0, maxScatterRadius / 1650));

  let seed = course.id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 1337);
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const placements: CityBuildingPlacement[] = [];
  const maxAttempts = scaledCount * 14;

  for (let attempt = 0; attempt < maxAttempts && placements.length < scaledCount; attempt++) {
    const angle = rand() * Math.PI * 2;
    const radius = 120 + Math.sqrt(rand()) * maxScatterRadius;
    const bx = cx + Math.cos(angle) * radius;
    const bz = cz + Math.sin(angle) * radius;
    const bw = 24 + rand() * 58;
    const bd = 24 + rand() * 58;
    const bh = 70 + rand() * 210;
    const yTop = BUILDING_BASE_Y + bh;

    const check = checkCandidateClearance(bx, bz, bw, bd, yTop, trackPts);
    if (!check.ok) {
      continue;
    }

    placements.push({
      index: placements.length,
      x: bx,
      yCenter: BUILDING_BASE_Y + bh * 0.5,
      z: bz,
      width: bw,
      height: bh,
      depth: bd,
      rotationY: Math.floor(rand() * 4) * (Math.PI / 2),
      yTop,
    });
  }

  return placements;
}

/**
 * Independent audit function used by the Course Analyzer tool to verify that zero buildings
 * overlap or come too close to the track lane.
 */
export function auditCityBuildings(
  buildings: CityBuildingPlacement[],
  spline: TrackSpline
): BuildingClearanceViolation[] {
  const trackPts = sampleTrackPoints(spline, 8);
  const violations: BuildingClearanceViolation[] = [];

  for (const b of buildings) {
    const check = checkCandidateClearance(
      b.x,
      b.z,
      b.width,
      b.depth,
      b.yTop,
      trackPts
    );
    if (!check.ok) {
      violations.push({
        buildingIndex: b.index,
        x: b.x,
        z: b.z,
        yTop: b.yTop,
        nearestTrackDist: check.nearestDist,
        horizontalClearance: check.minHorizClearance,
        verticalGapBelowTrack: check.minVertGap,
      });
    }
  }

  return violations;
}
