import * as THREE from 'three';
import { TrackSpline, TrackFrame } from './TrackSpline';
import { PixelTextureGenerator } from '../assets/PixelTextureGenerator';
import { PIXEL_ART_DATA } from '../assets/pixelArtData';
import { WallHeightType } from '../game/types';

interface MeshRing {
  distance: number;
  frame: TrackFrame;
}

export interface TrackRoadLodOptions {
  /** Target arc-length (meters) of each road LOD chunk. */
  chunkLengthMeters: number;
  /** Camera distance (meters) from chunk center at which road switches from high to low detail. */
  lodSwitchDistance: number;
  /** High-detail adaptive ring step on straightaways (meters). */
  highDetailMaxStepMeters: number;
  /** High-detail adaptive ring step on curves and vertical loops (meters). */
  highDetailMinStepCurvMeters: number;
  /** High-detail adaptive ring step on corkscrew twists (meters). */
  highDetailMinStepTwistMeters: number;
  /**
   * Intermediate ring thinning stride for low-detail chunks (2 = every 2nd ring, 3 = every 3rd).
   * Chunk start/end boundary rings are always preserved to prevent cracks between adjacent chunks.
   */
  lowDetailRingStride: number;
  /** Maximum ring-to-ring arc-length (meters) in low-detail chunks so curves/loops keep their shape. */
  lowDetailMaxChordStepMeters: number;
}

export const DEFAULT_TRACK_ROAD_LOD_OPTIONS: Readonly<TrackRoadLodOptions> = {
  chunkLengthMeters: 220,
  lodSwitchDistance: 420,
  highDetailMaxStepMeters: 6,
  highDetailMinStepCurvMeters: 6.5,
  highDetailMinStepTwistMeters: 4.5,
  lowDetailRingStride: 3,
  lowDetailMaxChordStepMeters: 48,
};

/**
 * Generates adaptive low-poly 3D track geometry (chunked LOD road surface + underside
 * + low/high side walls + start gate) decoupled from the continuous physics spline.
 *
 * Straightaways use coarser polygons to preserve FPS, while curves and vertical loops
 * subdivide adaptively so visual chord error stays well below the machine hover height.
 */
export class TrackBuilder {
  public static build(
    spline: TrackSpline,
    texGen: PixelTextureGenerator,
    roadLodOptions?: Partial<TrackRoadLodOptions>
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = 'track';

    const lodOpts: TrackRoadLodOptions = {
      ...DEFAULT_TRACK_ROAD_LOD_OPTIONS,
      ...roadLodOptions,
    };

    const rings = this.buildAdaptiveRings(spline, lodOpts);
    const wallThickness = 1.4;
    const roadDepth = 1.8;

    // 1. Road Surface & Underside split into distance-based LOD chunks
    const roadHighTex = texGen.createTexture(PIXEL_ART_DATA.trackRoad);
    const roadLowTex = texGen.createTexture(PIXEL_ART_DATA.trackRoadLowDetail);
    const roadHighMat = new THREE.MeshLambertMaterial({
      map: roadHighTex,
      side: THREE.DoubleSide,
    });
    const roadLowMat = new THREE.MeshLambertMaterial({
      map: roadLowTex,
      side: THREE.DoubleSide,
    });
    const roadLodGroup = this.buildRoadLodChunks(
      rings,
      spline.totalLength,
      roadDepth,
      roadHighMat,
      roadLowMat,
      lodOpts
    );
    group.add(roadLodGroup);

    // 2. Side Walls split into 2 merged geometries by height type ('low' and 'high')
    const wallLowTex = texGen.createTexture(PIXEL_ART_DATA.wallLow);
    const wallHighTex = texGen.createTexture(PIXEL_ART_DATA.wallHigh);

    const lowWallGeo = this.buildWallGeometry(
      rings,
      wallThickness,
      spline.course.wallHeights,
      'low'
    );
    if (lowWallGeo) {
      const lowMat = new THREE.MeshLambertMaterial({ map: wallLowTex });
      group.add(new THREE.Mesh(lowWallGeo, lowMat));
    }

    const highWallGeo = this.buildWallGeometry(
      rings,
      wallThickness,
      spline.course.wallHeights,
      'high'
    );
    if (highWallGeo) {
      const highMat = new THREE.MeshLambertMaterial({ map: wallHighTex });
      group.add(new THREE.Mesh(highWallGeo, highMat));
    }

    // 3. Start/Goal Checkered Strip + Retro Overhead Gate
    const startGroup = this.buildStartGate(spline, texGen);
    group.add(startGroup);

    // 4. Boost Pads (Dash Plates) placed along the track
    if (spline.course.boostPads.length > 0) {
      group.add(this.buildBoostPads(spline, texGen));
    }

    return group;
  }

  private static buildBoostPads(spline: TrackSpline, texGen: PixelTextureGenerator): THREE.Group {
    const padGroup = new THREE.Group();
    padGroup.name = 'boost-pads';
    const padTex = texGen.createTexture(PIXEL_ART_DATA.boostPad);
    const padMat = new THREE.MeshBasicMaterial({ map: padTex });
    const mat4 = new THREE.Matrix4();

    for (const pad of spline.course.boostPads) {
      const dist = pad.distanceRatio * spline.totalLength;
      const f = spline.evaluateAtDistance(dist);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(pad.width, pad.length), padMat);

      mat4.makeBasis(f.right, f.normal, f.tangent.clone().negate());
      const holder = new THREE.Group();
      holder.position
        .copy(f.position)
        .addScaledVector(f.right, pad.lateral)
        .addScaledVector(f.normal, 0.22);
      holder.quaternion.setFromRotationMatrix(mat4);

      mesh.rotation.x = -Math.PI / 2;
      holder.add(mesh);
      padGroup.add(holder);
    }

    return padGroup;
  }

  /**
   * Adaptively steps along the track using configurable step distances:
   * - Straight flat sections: up to `highDetailMaxStepMeters` per quad
   * - Curves / vertical loops: down to `highDetailMinStepCurvMeters` per quad
   * - Corkscrew twist sections (high rollRate): down to `highDetailMinStepTwistMeters` per quad
   */
  private static buildAdaptiveRings(
    spline: TrackSpline,
    lodOpts: TrackRoadLodOptions
  ): MeshRing[] {
    const rings: MeshRing[] = [];
    const totalLen = spline.totalLength;
    const minStepCurv = lodOpts.highDetailMinStepCurvMeters;
    const minStepTwist = lodOpts.highDetailMinStepTwistMeters;
    const maxStep = lodOpts.highDetailMaxStepMeters;

    let s = 0;
    while (s < totalLen - minStepTwist * 0.5) {
      const frame = spline.evaluateAtDistance(s);
      rings.push({ distance: s, frame });

      // Adaptive step based on 3D curvature
      const curvFactor = Math.min(1, frame.totalCurvature * 115);
      let step = THREE.MathUtils.lerp(maxStep, minStepCurv, curvFactor);

      // Adaptive step based on roll/twist rate (rad/m): corkscrews get ultra-fine subdivision
      const twistFactor = Math.min(1, frame.rollRate * 260);
      if (twistFactor > 0.05) {
        const twistStep = THREE.MathUtils.lerp(maxStep, minStepTwist, twistFactor);
        step = Math.min(step, twistStep);
      }

      // Check if wall height or width changes noticeably within step; tighten for crisp transitions
      const nextFrame = spline.evaluateAtDistance(s + step);
      if (
        nextFrame.walls.left !== frame.walls.left ||
        nextFrame.walls.right !== frame.walls.right ||
        Math.abs(nextFrame.halfWidth - frame.halfWidth) > 0.45
      ) {
        step = Math.min(step, 9);
      }

      s += step;
    }

    return rings;
  }

  private static buildRoadLodChunks(
    rings: MeshRing[],
    totalLength: number,
    roadDepth: number,
    highMat: THREE.Material,
    lowMat: THREE.Material,
    lodOpts: TrackRoadLodOptions
  ): THREE.Group {
    const roadGroup = new THREE.Group();
    roadGroup.name = 'road-lod-chunks';
    if (rings.length < 2) return roadGroup;

    // Close the loop explicitly so the final chunk shares exact boundary vertices with rings[0]
    const loopRings: MeshRing[] = [...rings, { distance: totalLength, frame: rings[0].frame }];
    const chunkLen = Math.max(20, lodOpts.chunkLengthMeters);
    const lowStride = Math.max(1, Math.floor(lodOpts.lowDetailRingStride));
    const lowMaxChord = Math.max(10, lodOpts.lowDetailMaxChordStepMeters);

    let startIdx = 0;
    const lastIdx = loopRings.length - 1;

    while (startIdx < lastIdx) {
      const startDist = loopRings[startIdx].distance;
      let endIdx = startIdx + 1;
      while (endIdx < lastIdx && loopRings[endIdx].distance - startDist < chunkLen) {
        endIdx += 1;
      }

      // Avoid leaving a tiny sliver as the very last chunk
      if (endIdx < lastIdx && totalLength - loopRings[endIdx].distance < chunkLen * 0.45) {
        endIdx = lastIdx;
      }

      const highRings = loopRings.slice(startIdx, endIdx + 1);
      const lowRings = this.thinChunkRings(highRings, lowStride, lowMaxChord);

      // Compute chunk 3D origin so THREE.LOD measures distance to the chunk's actual center
      const origin = new THREE.Vector3();
      for (const r of highRings) {
        origin.add(r.frame.position);
      }
      origin.divideScalar(highRings.length);

      const highGeo = this.buildRoadChunkGeometry(highRings, origin, roadDepth);
      const lowGeo = this.buildRoadChunkGeometry(lowRings, origin, roadDepth);

      const lod = new THREE.LOD();
      lod.position.copy(origin);
      lod.addLevel(new THREE.Mesh(highGeo, highMat), 0);
      lod.addLevel(new THREE.Mesh(lowGeo, lowMat), Math.max(1, lodOpts.lodSwitchDistance));
      roadGroup.add(lod);

      startIdx = endIdx;
    }

    return roadGroup;
  }

  /**
   * Thins intermediate rings inside a chunk while always preserving the first and last rings
   * so neighboring chunks at different LOD levels meet with zero cracks.
   */
  private static thinChunkRings(
    chunkRings: MeshRing[],
    stride: number,
    maxChordStep: number
  ): MeshRing[] {
    if (chunkRings.length <= 2 || stride <= 1) return chunkRings;

    const result: MeshRing[] = [chunkRings[0]];
    let lastKeptIdx = 0;
    const endIdx = chunkRings.length - 1;

    for (let i = 1; i < endIdx; i++) {
      const distSinceKept = chunkRings[i].distance - chunkRings[lastKeptIdx].distance;
      const strideHit = i - lastKeptIdx >= stride;
      const chordHit = distSinceKept >= maxChordStep;
      if (strideHit || chordHit) {
        result.push(chunkRings[i]);
        lastKeptIdx = i;
      }
    }

    result.push(chunkRings[endIdx]);
    return result;
  }

  private static buildRoadChunkGeometry(
    chunkRings: MeshRing[],
    origin: THREE.Vector3,
    roadDepth: number
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const uvScaleAlong = 1 / 18;
    let vBase = 0;

    for (let i = 0; i < chunkRings.length - 1; i++) {
      const r0 = chunkRings[i];
      const r1 = chunkRings[i + 1];
      const v0 = r0.distance * uvScaleAlong;
      const v1 = r1.distance * uvScaleAlong;

      const f0 = r0.frame;
      const f1 = r1.frame;

      const p0L = f0.position.clone().addScaledVector(f0.right, -f0.halfWidth).sub(origin);
      const p0R = f0.position.clone().addScaledVector(f0.right, f0.halfWidth).sub(origin);
      const p1L = f1.position.clone().addScaledVector(f1.right, -f1.halfWidth).sub(origin);
      const p1R = f1.position.clone().addScaledVector(f1.right, f1.halfWidth).sub(origin);

      // Top drivable road quad
      this.pushQuad(positions, normals, uvs, indices, vBase, p0L, p0R, p1R, p1L, f0.normal, v0, v1);
      vBase += 4;

      // Underside hull quad (visible from below on loops/twists)
      const u0L = p0L.clone().addScaledVector(f0.normal, -roadDepth);
      const u0R = p0R.clone().addScaledVector(f0.normal, -roadDepth);
      const u1L = p1L.clone().addScaledVector(f1.normal, -roadDepth);
      const u1R = p1R.clone().addScaledVector(f1.normal, -roadDepth);
      const negN = f0.normal.clone().negate();
      this.pushQuad(positions, normals, uvs, indices, vBase, u0R, u0L, u1L, u1R, negN, v0, v1);
      vBase += 4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    return geo;
  }

  private static buildWallGeometry(
    rings: MeshRing[],
    wallThickness: number,
    wallHeights: Record<WallHeightType, number>,
    targetType: WallHeightType
  ): THREE.BufferGeometry | null {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const count = rings.length;
    const h = wallHeights[targetType];
    const uvScaleAlong = 1 / 14;
    let vBase = 0;

    for (let i = 0; i < count; i++) {
      const r0 = rings[i];
      const r1 = rings[(i + 1) % count];
      const f0 = r0.frame;
      const f1 = r1.frame;
      const v0 = r0.distance * uvScaleAlong;
      const v1 = (i === count - 1 ? r0.distance + 14 : r1.distance) * uvScaleAlong;

      for (const side of [-1, 1] as const) {
        const wallType = side === -1 ? f0.walls.left : f0.walls.right;
        if (wallType !== targetType) continue;

        const innerOffset0 = side * f0.halfWidth;
        const outerOffset0 = side * (f0.halfWidth + wallThickness);
        const innerOffset1 = side * f1.halfWidth;
        const outerOffset1 = side * (f1.halfWidth + wallThickness);

        const b0In = f0.position.clone().addScaledVector(f0.right, innerOffset0);
        const b1In = f1.position.clone().addScaledVector(f1.right, innerOffset1);
        const t0In = b0In.clone().addScaledVector(f0.normal, h);
        const t1In = b1In.clone().addScaledVector(f1.normal, h);

        const b0Out = f0.position.clone().addScaledVector(f0.right, outerOffset0);
        const b1Out = f1.position.clone().addScaledVector(f1.right, outerOffset1);
        const t0Out = b0Out.clone().addScaledVector(f0.normal, h);
        const t1Out = b1Out.clone().addScaledVector(f1.normal, h);

        const inwardNormal = f0.right.clone().multiplyScalar(-side);
        const outwardNormal = f0.right.clone().multiplyScalar(side);

        // Inner face (facing machines)
        if (side === -1) {
          this.pushQuad(positions, normals, uvs, indices, vBase, b0In, b1In, t1In, t0In, inwardNormal, v0, v1);
          vBase += 4;
          // Top cap
          this.pushQuad(positions, normals, uvs, indices, vBase, t0Out, t0In, t1In, t1Out, f0.normal, v0, v1);
          vBase += 4;
          // Outer face
          this.pushQuad(positions, normals, uvs, indices, vBase, b1Out, b0Out, t0Out, t1Out, outwardNormal, v0, v1);
          vBase += 4;
        } else {
          this.pushQuad(positions, normals, uvs, indices, vBase, b1In, b0In, t0In, t1In, inwardNormal, v0, v1);
          vBase += 4;
          // Top cap
          this.pushQuad(positions, normals, uvs, indices, vBase, t0In, t0Out, t1Out, t1In, f0.normal, v0, v1);
          vBase += 4;
          // Outer face
          this.pushQuad(positions, normals, uvs, indices, vBase, b0Out, b1Out, t1Out, t0Out, outwardNormal, v0, v1);
          vBase += 4;
        }
      }
    }

    if (positions.length === 0) return null;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private static buildStartGate(spline: TrackSpline, texGen: PixelTextureGenerator): THREE.Group {
    const gate = new THREE.Group();
    const f = spline.evaluateAtDistance(0);
    const halfW = f.halfWidth;
    const width = halfW * 2;

    // Orient gate to track start frame
    const mat = new THREE.Matrix4().makeBasis(f.right, f.normal, f.tangent.clone().negate());
    gate.position.copy(f.position);
    gate.quaternion.setFromRotationMatrix(mat);

    // Checkered line decal slightly above road
    const stripTex = texGen.createTexture(PIXEL_ART_DATA.startLine);
    const stripGeo = new THREE.PlaneGeometry(width - 0.5, 8);
    const stripMat = new THREE.MeshBasicMaterial({ map: stripTex });
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.y = 0.15;
    gate.add(strip);

    // Retro SF arch pillars & crossbar
    const pillarGeo = new THREE.BoxGeometry(2.2, 16, 2.2);
    const pillarMat = new THREE.MeshLambertMaterial({ color: 0x29e3ff });
    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-halfW - 1.2, 8, 0);
    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(halfW + 1.2, 8, 0);

    const beamGeo = new THREE.BoxGeometry(width + 4.8, 2.8, 2.4);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffe44d });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 16.5, 0);

    gate.add(leftPillar, rightPillar, beam);
    return gate;
  }

  private static pushQuad(
    positions: number[],
    normals: number[],
    uvs: number[],
    indices: number[],
    vBase: number,
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3,
    n: THREE.Vector3,
    v0: number,
    v1: number
  ): void {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
    for (let k = 0; k < 4; k++) {
      normals.push(n.x, n.y, n.z);
    }
    uvs.push(0, v0, 1, v0, 1, v1, 0, v1);
    indices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
  }
}
