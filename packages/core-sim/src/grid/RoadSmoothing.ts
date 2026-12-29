import roadsConfig from "../../../shared-data/roads.json";
import { dedupePoints, roundCorner } from "./RoadGeometry";
import { RoadTerrain } from "./RoadTerrain";
import { RoadPoint } from "./RoadTypes";

function collinear(a: RoadPoint, b: RoadPoint, c: RoadPoint): boolean {
  return (b.x - a.x) * (c.z - b.z) === (b.z - a.z) * (c.x - b.x);
}

/** Drops interior points that lie on the same straight segment. */
function simplifyTurns(points: readonly RoadPoint[]): RoadPoint[] {
  const out: RoadPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    while (out.length >= 2 && collinear(out[out.length - 2], out[out.length - 1], p)) {
      out.pop();
    }
    out.push(p);
  }
  return out;
}

/** String pulling with full terrain/corridor visibility. */
function stringPull(points: readonly RoadPoint[], terrain: RoadTerrain): RoadPoint[] {
  const anchors: RoadPoint[] = [];
  let anchor = 0;
  anchors.push(points[0]);
  while (anchor < points.length - 1) {
    let chosen = anchor + 1;
    // Scan backwards so the first visible far point is also the farthest one.
    for (let j = points.length - 1; j > anchor + 1; j--) {
      if (terrain.segmentClear(points[anchor], points[j])) {
        chosen = j;
        break;
      }
    }
    anchors.push(points[chosen]);
    anchor = chosen;
  }
  return anchors;
}

/** Turns hard polyline corners into small rounded arcs and validates the result. */
export function smoothRoad(points: readonly RoadPoint[], terrain: RoadTerrain): RoadPoint[] {
  const clean = simplifyTurns(dedupePoints(points));
  if (clean.length <= 2) return clean;
  const pulled = simplifyTurns(stringPull(clean, terrain));
  if (pulled.length <= 2) return terrain.polylineClear(pulled) ? pulled : clean;
  const rounded: RoadPoint[] = [pulled[0]];
  for (let i = 1; i + 1 < pulled.length; i++) {
    const arc = roundCorner(
      pulled[i - 1], pulled[i], pulled[i + 1],
      roadsConfig.cornerRadiusDeci, roadsConfig.curveSamples
    );
    for (let k = 0; k < arc.length; k++) rounded.push(arc[k]);
  }
  rounded.push(pulled[pulled.length - 1]);
  const result = dedupePoints(rounded);
  if (terrain.polylineClear(result)) return result;
  if (terrain.polylineClear(pulled)) return pulled;
  return clean;
}
