import { RoadPoint } from "./RoadTypes";

/** Squared distance from p to segment ab, in deci-cells. */
export function pointSegmentDistanceSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 === 0) {
    const ex = px - ax;
    const ez = pz - az;
    return ex * ex + ez * ez;
  }
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = px - (ax + dx * t);
  const ez = pz - (az + dz * t);
  return ex * ex + ez * ez;
}

/** Closest point on segment ab, returned in deci-cells rounded to integers. */
export function closestPointOnSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): RoadPoint {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 === 0) return { x: ax, z: az };
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return { x: Math.round(ax + dx * t), z: Math.round(az + dz * t) };
}

/** Closest point on a polyline and its distance in deci-cells. */
export function closestOnPolyline(
  points: readonly RoadPoint[], px: number, pz: number
): { point: RoadPoint; distance: number; index: number } {
  let best = { point: { x: points[0].x, z: points[0].z }, distance: Number.POSITIVE_INFINITY, index: 0 };
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const q = closestPointOnSegment(px, pz, a.x, a.z, b.x, b.z);
    const dx = px - q.x;
    const dz = pz - q.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < best.distance) best = { point: q, distance: d, index: i };
  }
  return best;
}

/** Proper intersection of two XZ segments, or null. Endpoint contacts do not count. */
export function segmentIntersection(
  a: RoadPoint, b: RoadPoint, c: RoadPoint, d: RoadPoint
): RoadPoint | null {
  const rx = b.x - a.x;
  const rz = b.z - a.z;
  const sx = d.x - c.x;
  const sz = d.z - c.z;
  const denom = rx * sz - rz * sx;
  if (denom === 0) return null;
  const qx = c.x - a.x;
  const qz = c.z - a.z;
  const t = (qx * sz - qz * sx) / denom;
  const u = (qx * rz - qz * rx) / denom;
  if (t <= 0.001 || t >= 0.999 || u <= 0.001 || u >= 0.999) return null;
  return { x: Math.round(a.x + rx * t), z: Math.round(a.z + rz * t) };
}

/** Distance between two segments in 2D, plus their closest points. */
export function segmentDistance(
  a: RoadPoint, b: RoadPoint, c: RoadPoint, d: RoadPoint
): { distance: number; onFirst: RoadPoint; onSecond: RoadPoint } {
  const cross = segmentIntersection(a, b, c, d);
  if (cross !== null) return { distance: 0, onFirst: cross, onSecond: cross };
  const candidates: { onFirst: RoadPoint; onSecond: RoadPoint }[] = [
    { onFirst: closestPointOnSegment(a.x, a.z, c.x, c.z, d.x, d.z), onSecond: a },
    { onFirst: closestPointOnSegment(b.x, b.z, c.x, c.z, d.x, d.z), onSecond: b },
    { onFirst: c, onSecond: closestPointOnSegment(c.x, c.z, a.x, a.z, b.x, b.z) },
    { onFirst: d, onSecond: closestPointOnSegment(d.x, d.z, a.x, a.z, b.x, b.z) }
  ];
  let best = candidates[0];
  let bestD = Number.POSITIVE_INFINITY;
  for (let i = 0; i < candidates.length; i++) {
    const p = candidates[i].onFirst;
    const q = candidates[i].onSecond;
    const d = Math.hypot(p.x - q.x, p.z - q.z);
    if (d < bestD) {
      bestD = d;
      best = candidates[i];
    }
  }
  return { distance: bestD, ...best };
}

/** Rounds a polyline corner with a quadratic arc whose control point is the corner. */
export function roundCorner(
  prev: RoadPoint, corner: RoadPoint, next: RoadPoint, radius: number, samples: number
): RoadPoint[] {
  const inDx = prev.x - corner.x;
  const inDz = prev.z - corner.z;
  const outDx = next.x - corner.x;
  const outDz = next.z - corner.z;
  const inLen = Math.hypot(inDx, inDz);
  const outLen = Math.hypot(outDx, outDz);
  if (inLen < 0.001 || outLen < 0.001) return [corner];
  const r = Math.min(radius, inLen * 0.45, outLen * 0.45);
  const entry = { x: Math.round(corner.x + (inDx / inLen) * r), z: Math.round(corner.z + (inDz / inLen) * r) };
  const exit = { x: Math.round(corner.x + (outDx / outLen) * r), z: Math.round(corner.z + (outDz / outLen) * r) };
  const result: RoadPoint[] = [entry];
  for (let i = 1; i < samples; i++) {
    const t = i / samples;
    const u = 1 - t;
    result.push({
      x: Math.round(u * u * entry.x + 2 * u * t * corner.x + t * t * exit.x),
      z: Math.round(u * u * entry.z + 2 * u * t * corner.z + t * t * exit.z)
    });
  }
  result.push(exit);
  return result;
}

/** Removes consecutive duplicate points. */
export function dedupePoints(points: readonly RoadPoint[]): RoadPoint[] {
  const out: RoadPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const last = out.length > 0 ? out[out.length - 1] : null;
    if (last === null || last.x !== p.x || last.z !== p.z) out.push({ x: p.x, z: p.z });
  }
  return out;
}

export function polylineLength(points: readonly RoadPoint[]): number {
  let total = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    total += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
  }
  return total;
}

/** Interpolates a point at a distance along a polyline. */
export function pointAlongPolyline(points: readonly RoadPoint[], distance: number): RoadPoint {
  let left = distance;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= len || i + 2 === points.length) {
      const t = len > 0 ? Math.max(0, Math.min(1, left / len)) : 0;
      return { x: Math.round(a.x + (b.x - a.x) * t), z: Math.round(a.z + (b.z - a.z) * t) };
    }
    left -= len;
  }
  const last = points[points.length - 1];
  return { x: last.x, z: last.z };
}
