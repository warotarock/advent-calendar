import { MachineEntity } from '../entities/MachineEntity';
import { TrackSpline } from '../track/TrackSpline';
import { MACHINE_COLLISION_RADIUS, MACHINE_HALF_WIDTH } from './MachinePhysics';

/**
 * Segment-bucketed broadphase + elastic impulse collision solver for 30-50 simultaneous machines.
 *
 * Implements the Tackle mechanic: when a machine is actively tackling, incoming knockback
 * impulses from colliding machines are greatly reduced while outgoing knockback is amplified.
 */
export class CollisionSystem {
  private buckets: MachineEntity[][] = [];

  public resolve(machines: MachineEntity[], spline: TrackSpline): void {
    const segCount = spline.segmentCount;
    if (this.buckets.length !== segCount) {
      this.buckets = Array.from({ length: segCount }, () => []);
    } else {
      for (let i = 0; i < segCount; i++) {
        this.buckets[i].length = 0;
      }
    }

    // Assign each machine to its current track segment bucket
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      const idx = ((m.segmentIndex % segCount) + segCount) % segCount;
      this.buckets[idx].push(m);
    }

    const minDist = MACHINE_COLLISION_RADIUS * 2;
    const minDistSq = minDist * minDist;

    // Check pairs within same segment and immediate next segment
    for (let s = 0; s < segCount; s++) {
      const listA = this.buckets[s];
      if (listA.length === 0) continue;
      const maxLat = spline.getHalfWidthAtDistance((s + 0.5) * spline.segmentLength) - MACHINE_HALF_WIDTH;

      // Same-bucket pairs
      for (let i = 0; i < listA.length; i++) {
        for (let j = i + 1; j < listA.length; j++) {
          this.resolvePair(listA[i], listA[j], spline, minDist, minDistSq, maxLat);
        }
      }

      // Cross-bucket pairs with next segment
      const listB = this.buckets[(s + 1) % segCount];
      if (listB.length === 0) continue;
      for (let i = 0; i < listA.length; i++) {
        for (let j = 0; j < listB.length; j++) {
          this.resolvePair(listA[i], listB[j], spline, minDist, minDistSq, maxLat);
        }
      }
    }
  }

  private resolvePair(
    a: MachineEntity,
    b: MachineEntity,
    spline: TrackSpline,
    minDist: number,
    minDistSq: number,
    maxLat: number
  ): void {
    // Fast 3D world-space distance check
    const dx = b.worldPos.x - a.worldPos.x;
    const dy = b.worldPos.y - a.worldPos.y;
    const dz = b.worldPos.z - a.worldPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq >= minDistSq || distSq < 1e-6) return;

    const dist = Math.sqrt(distSq);
    const overlap = minDist - dist;

    // Calculate track-local separation (longitudinal ds and lateral dl)
    let ds = b.distance - a.distance;
    const halfLen = spline.totalLength * 0.5;
    if (ds > halfLen) ds -= spline.totalLength;
    if (ds < -halfLen) ds += spline.totalLength;

    const dl = b.lateral - a.lateral;
    const localLen = Math.hypot(ds, dl) || 1;
    const ns = ds / localLen;
    const nl = dl / localLen;

    // Tackle knockback reduction factor:
    // A tackling machine resists knockback heavily (0.18x) while imparting strong impulse (1.45x)
    const aTackling = a.isTackling;
    const bTackling = b.isTackling;

    let aImpactScale = 1.0;
    let bImpactScale = 1.0;
    if (aTackling && !bTackling) {
      aImpactScale = 0.18;
      bImpactScale = 1.5;
    } else if (bTackling && !aTackling) {
      aImpactScale = 1.5;
      bImpactScale = 0.18;
    }

    const invMassA = (1 / a.spec.mass) * aImpactScale;
    const invMassB = (1 / b.spec.mass) * bImpactScale;
    const invMassSum = invMassA + invMassB;

    // Positional separation (keep strictly inside walls when grounded)
    const sep = overlap * 0.65;
    if (!a.isAirborne) {
      a.lateral = Math.max(-maxLat, Math.min(maxLat, a.lateral - nl * sep * (invMassA / invMassSum)));
      a.distance = spline.wrapDistance(a.distance - ns * sep * (invMassA / invMassSum));
    }
    if (!b.isAirborne) {
      b.lateral = Math.max(-maxLat, Math.min(maxLat, b.lateral + nl * sep * (invMassB / invMassSum)));
      b.distance = spline.wrapDistance(b.distance + ns * sep * (invMassB / invMassSum));
    }

    // Relative velocity along collision normal
    const relVs = b.speedMps - a.speedMps;
    const relVl = b.lateralSpeed - a.lateralSpeed;
    const velAlongNormal = relVs * ns + relVl * nl;

    // Elastic impulse bounce
    const restitution = 0.72;
    const minBounce = 14;
    let j = 0;
    if (velAlongNormal < 0) {
      j = (-(1 + restitution) * velAlongNormal) / invMassSum;
    } else {
      j = minBounce / invMassSum;
    }

    // Extra lateral punch if one machine is actively tackling
    const tackleBonus = aTackling !== bTackling ? 24 : 0;

    if (!a.isAirborne) {
      a.speedMps = Math.max(20, a.speedMps - ns * j * invMassA * 0.45);
      a.lateralSpeed -= nl * (j + tackleBonus) * invMassA;
    }
    if (!b.isAirborne) {
      b.speedMps = Math.max(20, b.speedMps + ns * j * invMassB * 0.45);
      b.lateralSpeed += nl * (j + tackleBonus) * invMassB;
    }

    a.collidedMachine = true;
    b.collidedMachine = true;
  }
}
