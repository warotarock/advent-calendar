import * as THREE from 'three';
import { PixelTextureGenerator } from '../assets/PixelTextureGenerator';
import { PIXEL_ART_DATA } from '../assets/pixelArtData';
import {
  SerializedVoxelModel,
  ThrusterConfig,
  getDefaultThrustersForBounds,
} from '../voxel/types';
import { createThreeMeshFromVoxelModel } from '../voxel/VoxelMeshLoader';

interface SharedMachineGeometries {
  body: THREE.BoxGeometry;
  nose: THREE.BoxGeometry;
  wing: THREE.BoxGeometry;
  wingTip: THREE.BoxGeometry;
  cockpit: THREE.BoxGeometry;
  nozzle: THREE.BoxGeometry;
  flameOuter: THREE.ConeGeometry;
  flameInner: THREE.ConeGeometry;
  shockRing: THREE.RingGeometry;
  markerSphere: THREE.SphereGeometry;
  groundShadow: THREE.PlaneGeometry;
}

interface FlameEntry {
  group: THREE.Group;
  outerMesh: THREE.Mesh;
  innerMesh: THREE.Mesh;
  baseOuterMat: THREE.MeshBasicMaterial;
  baseInnerMat: THREE.MeshBasicMaterial;
  rings: THREE.Mesh[];
  x: number;
  scale: number;
}

let sharedGeo: SharedMachineGeometries | null = null;
let sharedCockpitMat: THREE.MeshPhongMaterial | null = null;
let sharedNozzleMat: THREE.MeshPhongMaterial | null = null;
let sharedMarkerMat: THREE.MeshBasicMaterial | null = null;
let sharedBoostOuterMat: THREE.MeshBasicMaterial | null = null;
let sharedBoostInnerMat: THREE.MeshBasicMaterial | null = null;
let sharedShockRingMat: THREE.MeshBasicMaterial | null = null;
let sharedShadowTex: THREE.CanvasTexture | null = null;
const flameOuterMatCache = new Map<string, THREE.MeshBasicMaterial>();
const flameInnerMatCache = new Map<string, THREE.MeshBasicMaterial>();

function getSharedGeometries(): SharedMachineGeometries {
  if (!sharedGeo) {
    // Tapered trapezoidal nose: wide at rear (+Z) to match body, sharp narrow tip at front (-Z)
    const noseGeo = new THREE.BoxGeometry(2.0, 0.78, 2.0);
    const nosePos = noseGeo.attributes.position;
    for (let i = 0; i < nosePos.count; i++) {
      if (nosePos.getZ(i) < 0) {
        const x = nosePos.getX(i);
        const y = nosePos.getY(i);
        nosePos.setX(i, x * 0.32);
        nosePos.setY(i, y > 0 ? y * 0.45 : y * 0.72);
      }
    }
    noseGeo.computeVertexNormals();

    // Machine faces -Z (forward), +Y (up), +X (right)
    sharedGeo = {
      body: new THREE.BoxGeometry(2.3, 0.9, 4.4),
      nose: noseGeo,
      wing: new THREE.BoxGeometry(3.8, 0.28, 1.6),
      wingTip: new THREE.BoxGeometry(0.85, 0.22, 1.15),
      cockpit: new THREE.BoxGeometry(1.15, 0.55, 1.6),
      nozzle: new THREE.BoxGeometry(0.65, 0.5, 0.55),
      // Cone tip points +Y by default; rotate +X by +PI/2 so tip points +Z (backward)
      flameOuter: new THREE.ConeGeometry(0.42, 2.2, 5),
      flameInner: new THREE.ConeGeometry(0.24, 1.45, 5),
      shockRing: new THREE.RingGeometry(0.47, 0.52, 10),
      markerSphere: new THREE.SphereGeometry(0.28, 8, 8),
      groundShadow: new THREE.PlaneGeometry(1, 1),
    };
    sharedGeo.groundShadow.rotateX(-Math.PI / 2);
    sharedGeo.flameOuter.rotateX(Math.PI / 2);
    sharedGeo.flameOuter.translate(0, 0, 1.1);
    sharedGeo.flameInner.rotateX(Math.PI / 2);
    sharedGeo.flameInner.translate(0, 0, 0.72);

    sharedCockpitMat = new THREE.MeshPhongMaterial({
      color: 0x99f6ff,
      emissive: 0x337788,
      emissiveIntensity: 0.3,
      specular: 0xaaddff,
      shininess: 64,
    });
    sharedNozzleMat = new THREE.MeshPhongMaterial({
      color: 0x1e293b,
      emissive: 0x1e293b,
      emissiveIntensity: 0.25,
      specular: 0x445566,
      shininess: 28,
    });
    sharedMarkerMat = new THREE.MeshBasicMaterial({
      color: 0xffe44d,
      wireframe: true,
    });
    sharedBoostOuterMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.95,
    });
    sharedBoostInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    sharedShockRingMat = new THREE.MeshBasicMaterial({
      color: 0xffe44d,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.62,
    });
  }
  return sharedGeo;
}

function getSharedShadowTexture(): THREE.CanvasTexture {
  if (!sharedShadowTex) {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size / 2;
      const grad = ctx.createRadialGradient(half, half, 3, half, half, half - 2);
      grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.82)');
      grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.58)');
      grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.22)');
      grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    sharedShadowTex = tex;
  }
  return sharedShadowTex;
}

function getOuterFlameMaterial(color: string): THREE.MeshBasicMaterial {
  const key = color.toLowerCase();
  let mat = flameOuterMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity: 0.88,
    });
    flameOuterMatCache.set(key, mat);
  }
  return mat;
}

function getInnerFlameMaterial(color: string): THREE.MeshBasicMaterial {
  const key = color.toLowerCase();
  let mat = flameInnerMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
    });
    flameInnerMatCache.set(key, mat);
  }
  return mat;
}

/**
 * 3D float machine model with configurable thruster flames and Phase 2.5 Boost Overdrive visuals
 * (length capped at 1.3x to prevent clipping, emphasized via width, plasma overdrive color shift,
 * and compact low-poly shockwave rings).
 */
export class MachineModel {
  public readonly root: THREE.Group;
  public readonly visualBody: THREE.Group;
  public readonly shadowMesh: THREE.Mesh;
  public readonly shadowMaterial: THREE.MeshBasicMaterial;
  public readonly shadowWidth: number;
  public readonly shadowLength: number;
  private readonly thrustersGroup: THREE.Group;
  private readonly flameEntries: FlameEntry[] = [];
  private readonly flickerSeed: number;
  private voxelHullMesh: THREE.Mesh | null = null;
  private selectionMarker: THREE.Mesh | null = null;
  private lastBoostState = false;

  constructor(
    primaryColor: string,
    accentColor: string,
    texGen: PixelTextureGenerator,
    isPlayer: boolean,
    seed: number,
    voxelModel?: SerializedVoxelModel | null,
    translucentPlaceholder = false
  ) {
    this.flickerSeed = seed * 13.7;
    this.root = new THREE.Group();
    this.visualBody = new THREE.Group();
    this.thrustersGroup = new THREE.Group();
    this.visualBody.add(this.thrustersGroup);
    this.root.add(this.visualBody);

    const geo = getSharedGeometries();

    // Soft-edged elliptical ground blob shadow (mounted separately on track surface in worldGroup)
    this.shadowWidth = voxelModel ? Math.max(2.6, voxelModel.bounds.width * 1.12) : 4.1;
    this.shadowLength = voxelModel ? Math.max(3.6, voxelModel.bounds.length * 1.08) : 5.8;
    this.shadowMaterial = new THREE.MeshBasicMaterial({
      map: getSharedShadowTexture(),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.shadowMesh = new THREE.Mesh(geo.groundShadow, this.shadowMaterial);
    this.shadowMesh.name = 'machine-ground-shadow';
    this.shadowMesh.renderOrder = 2;
    this.shadowMesh.scale.set(this.shadowWidth, 1, this.shadowLength);

    if (voxelModel) {
      const mesh = createThreeMeshFromVoxelModel(voxelModel);
      this.voxelHullMesh = mesh;
      this.visualBody.add(mesh);

      const thrusters =
        voxelModel.thrusters && voxelModel.thrusters.length > 0
          ? voxelModel.thrusters
          : getDefaultThrustersForBounds(voxelModel.bounds);
      this.setThrusters(thrusters);
    } else {
      const hullKey = `hull_${primaryColor}_${accentColor}`;
      const hullTex = texGen.createRecoloredTexture(
        PIXEL_ART_DATA.machineHull,
        { p: primaryColor, a: accentColor },
        hullKey
      );

      const placeholderOpacity = 0.38;
      const hullMat = new THREE.MeshPhongMaterial({
        map: hullTex,
        color: 0xd8d8d8,
        emissive: 0xffffff,
        emissiveMap: hullTex,
        emissiveIntensity: 0.35,
        specular: 0x556677,
        shininess: 32,
        transparent: translucentPlaceholder,
        opacity: translucentPlaceholder ? placeholderOpacity : 1.0,
      });
      const accentMat = new THREE.MeshPhongMaterial({
        color: accentColor,
        emissive: accentColor,
        emissiveIntensity: 0.28,
        specular: 0x556677,
        shininess: 32,
        transparent: translucentPlaceholder,
        opacity: translucentPlaceholder ? placeholderOpacity : 1.0,
      });
      const cockpitMat = translucentPlaceholder
        ? new THREE.MeshPhongMaterial({
            color: 0x99f6ff,
            emissive: 0x337788,
            emissiveIntensity: 0.3,
            specular: 0xaaddff,
            shininess: 64,
            transparent: true,
            opacity: placeholderOpacity,
          })
        : sharedCockpitMat!;
      const nozzleMat = translucentPlaceholder
        ? new THREE.MeshPhongMaterial({
            color: 0x1e293b,
            emissive: 0x1e293b,
            emissiveIntensity: 0.25,
            specular: 0x445566,
            shininess: 28,
            transparent: true,
            opacity: placeholderOpacity,
          })
        : sharedNozzleMat!;

      const body = new THREE.Mesh(geo.body, hullMat);
      body.position.set(0, 0.55, 0);
      this.visualBody.add(body);

      const nose = new THREE.Mesh(geo.nose, hullMat);
      nose.position.set(0, 0.49, -3.15);
      this.visualBody.add(nose);

      const wing = new THREE.Mesh(geo.wing, accentMat);
      wing.position.set(0, 0.45, 0.9);
      this.visualBody.add(wing);

      const leftWingTip = new THREE.Mesh(geo.wingTip, hullMat);
      leftWingTip.position.set(-2.22, 0.52, 1.25);
      leftWingTip.rotation.z = -0.22;
      const rightWingTip = new THREE.Mesh(geo.wingTip, hullMat);
      rightWingTip.position.set(2.22, 0.52, 1.25);
      rightWingTip.rotation.z = 0.22;
      this.visualBody.add(leftWingTip, rightWingTip);

      const cockpit = new THREE.Mesh(geo.cockpit, cockpitMat);
      cockpit.position.set(0, 1.05, -0.35);
      this.visualBody.add(cockpit);

      const leftNozzle = new THREE.Mesh(geo.nozzle, nozzleMat);
      leftNozzle.position.set(-0.62, 0.52, 2.35);
      const rightNozzle = new THREE.Mesh(geo.nozzle, nozzleMat);
      rightNozzle.position.set(0.62, 0.52, 2.35);
      this.visualBody.add(leftNozzle, rightNozzle);

      this.setThrusters([
        { x: -0.62, y: 0.52, z: 2.55, scale: 1.0, outerColor: '#ff6b1a', innerColor: '#fff59d' },
        { x: 0.62, y: 0.52, z: 2.55, scale: 1.0, outerColor: '#ff6b1a', innerColor: '#fff59d' },
      ]);

      if (isPlayer) {
        const markerGeo = new THREE.BoxGeometry(0.24, 0.65, 1.2);
        const markerMat = new THREE.MeshBasicMaterial({
          color: 0xffe44d,
          transparent: translucentPlaceholder,
          opacity: translucentPlaceholder ? placeholderOpacity : 1.0,
        });
        const marker = new THREE.Mesh(markerGeo, markerMat);
        marker.position.set(0, 1.35, 1.4);
        this.visualBody.add(marker);
      }
    }
  }

  public getVoxelHullMesh(): THREE.Mesh | null {
    return this.voxelHullMesh;
  }

  public setThrusters(thrusters: ThrusterConfig[], selectedIndex = -1): void {
    while (this.thrustersGroup.children.length > 0) {
      this.thrustersGroup.remove(this.thrustersGroup.children[0]);
    }
    this.flameEntries.length = 0;
    this.selectionMarker = null;
    this.lastBoostState = false;

    const geo = getSharedGeometries();

    for (let i = 0; i < thrusters.length; i++) {
      const t = thrusters[i];
      const g = new THREE.Group();
      g.position.set(t.x, t.y, t.z);

      const baseOuterMat = getOuterFlameMaterial(t.outerColor);
      const baseInnerMat = getInnerFlameMaterial(t.innerColor);
      const outerMesh = new THREE.Mesh(geo.flameOuter, baseOuterMat);
      const innerMesh = new THREE.Mesh(geo.flameInner, baseInnerMat);
      g.add(outerMesh, innerMesh);

      // 2 compact low-poly shockwave rings visible only during boost
      const rings: THREE.Mesh[] = [];
      for (let r = 0; r < 2; r++) {
        const ring = new THREE.Mesh(geo.shockRing, sharedShockRingMat!);
        ring.visible = false;
        g.add(ring);
        rings.push(ring);
      }

      this.thrustersGroup.add(g);
      this.flameEntries.push({
        group: g,
        outerMesh,
        innerMesh,
        baseOuterMat,
        baseInnerMat,
        rings,
        x: t.x,
        scale: t.scale,
      });

      if (i === selectedIndex) {
        const marker = new THREE.Mesh(geo.markerSphere, sharedMarkerMat!);
        marker.position.set(t.x, t.y, t.z);
        this.thrustersGroup.add(marker);
        this.selectionMarker = marker;
      }
    }
  }

  /**
   * Updates thruster flame flicker, scale, and Boost Overdrive effects.
   * Boost length is intentionally capped at ~1.3x to prevent clipping with trailing cars/track,
   * while width, overdrive plasma color shift, and compact shock rings give unmistakable feedback.
   */
  public updateVisuals(
    timeSec: number,
    speedRatio: number,
    steerInput: number,
    isTackling: boolean,
    isAirborne: boolean,
    disableHoverBob = false,
    isBoosting = false,
    thrusterIgnition = 1.0,
    dt = 1 / 60
  ): void {
    const ign = Math.min(1.0, Math.max(0, thrusterIgnition));
    const clampedSpeed = Math.min(1.0, Math.max(0, speedRatio));
    const normalLength = 0.45 + clampedSpeed * 1.05 + (isTackling ? 0.25 : 0) + (isAirborne ? 0.15 : 0);
    // Boost length capped at 1.3x normal length; width expands 1.28x for bold overdrive feel
    const lengthMul = isBoosting ? 1.3 : 1.0;
    const baseWidth = (0.75 + clampedSpeed * 0.32 + (isTackling ? 0.2 : 0)) * (isBoosting ? 1.28 : 1.0);
    const flickerAmp = isBoosting ? 0.22 : 0.14;

    const boostChanged = isBoosting !== this.lastBoostState;
    if (boostChanged) {
      this.lastBoostState = isBoosting;
    }

    for (let i = 0; i < this.flameEntries.length; i++) {
      const entry = this.flameEntries[i];
      if (ign <= 0.001) {
        entry.group.visible = false;
        continue;
      }
      entry.group.visible = true;
      const phase = this.flickerSeed + i * 2.13;
      const f1 = Math.sin(timeSec * (isBoosting ? 85 : 62) + phase) * flickerAmp;
      const f2 = Math.cos(timeSec * 97 + phase * 1.7) * 0.1;

      if (boostChanged) {
        entry.outerMesh.material = isBoosting ? sharedBoostOuterMat! : entry.baseOuterMat;
        entry.innerMesh.material = isBoosting ? sharedBoostInnerMat! : entry.baseInnerMat;
        for (let r = 0; r < entry.rings.length; r++) {
          entry.rings[r].visible = isBoosting;
        }
      }

      if (isBoosting) {
        for (let r = 0; r < entry.rings.length; r++) {
          const cycle = (timeSec * 5.2 + r * 0.5 + i * 0.17) % 1;
          const ring = entry.rings[r];
          ring.position.z = 0.25 + cycle * 1.55; // stays tightly within the 1.3x flame plume
          const rs = 0.75 + cycle * 1.5; // thin halo expanding wide (0.75 -> 2.25) around thruster
          ring.scale.set(rs, rs, 1);
        }
      }

      let steerBoost = 0;
      if (entry.x < -0.15) steerBoost = Math.max(0, steerInput) * 0.28;
      else if (entry.x > 0.15) steerBoost = Math.max(0, -steerInput) * 0.28;
      else steerBoost = Math.abs(steerInput) * 0.12;

      const s = entry.scale;
      const ignWidth = 0.25 + 0.75 * Math.sqrt(ign);
      const ignLength = 0.15 + 0.85 * ign * ign;
      entry.group.scale.set(
        baseWidth * s * ignWidth * (1 + f2 * 0.6),
        baseWidth * s * ignWidth * (1 - f2 * 0.6),
        Math.max(0.05, (normalLength + steerBoost) * lengthMul * s * ignLength * (1 + f1))
      );
    }

    if (this.selectionMarker) {
      const pulse = 1 + Math.sin(timeSec * 8) * 0.18;
      this.selectionMarker.scale.setScalar(pulse);
    }

    const targetRoll = -steerInput * 0.28 + (isTackling ? -Math.sign(steerInput || 1) * 0.15 : 0);
    const rollAlpha = 1 - Math.exp(-15 * Math.min(0.15, Math.max(0.001, dt)));
    this.visualBody.rotation.z += (targetRoll - this.visualBody.rotation.z) * rollAlpha;
    this.visualBody.position.y = disableHoverBob
      ? 0
      : Math.sin(timeSec * 4.5 + this.flickerSeed) * 0.08;
  }

  /** Normalized visual roll/bank magnitude (0 = level, 1 = full bank). */
  public getBankRatio(): number {
    return Math.min(1, Math.abs(this.visualBody.rotation.z) / 0.28);
  }

  /** Signed visual roll/bank (-1 = full left bank, +1 = full right bank). */
  public getSignedBankRatio(): number {
    return Math.max(-1, Math.min(1, -this.visualBody.rotation.z / 0.28));
  }
}
