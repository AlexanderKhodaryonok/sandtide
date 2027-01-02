import { describe, expect, it } from "vitest";
import { NaturalObjectType } from "../src";
import { makeSpec, makeWorld } from "./worldSetup";
import { ensure } from "./testSetup";

describe("NaturalObjectManager", () => {
  it("registers generator-style specs in order", () => {
    const { objects } = makeWorld(8, 8);
    const ids = objects.addFromSpecs([
      makeSpec(NaturalObjectType.PalmTree, 1, 1),
      makeSpec(NaturalObjectType.OreVein, 5, 5)
    ]);
    expect(ids).toEqual([1, 2]);
    expect([objects.objectAt(1, 1)?.type, objects.objectAt(5, 5)?.type])
      .toEqual([NaturalObjectType.PalmTree, NaturalObjectType.OreVein]);
    expect(objects.count).toBe(2);
  });

  it("occupies every cell of a multi-cell footprint and rejects overlaps", () => {
    const { world, objects } = makeWorld(8, 8);
    const id = objects.addFromSpec(
      makeSpec(NaturalObjectType.Boulder, 3, 3, 0, 2, 2)
    );
    ensure(id > 0, "boulder added from spec");
    const footprint = [
      world.flatIndex(3, 3), world.flatIndex(4, 3),
      world.flatIndex(3, 4), world.flatIndex(4, 4)
    ];
    expect(footprint.map((flat) => world.objectId[flat]))
      .toEqual([id, id, id, id]);

    const overlap = objects.addFromSpec(
      makeSpec(NaturalObjectType.Boulder, 4, 4, 0, 2, 2)
    );
    expect(overlap).toBe(-1);

    expect(objects.remove(id)).toBe(true);
    expect(footprint.every((flat) => world.objectId[flat] === -1)).toBe(true);
  });

  it("blocks walkers with trees and boulders, but not with deposits", () => {
    const { world, objects } = makeWorld(8, 8);
    const palm = objects.addFromSpec(makeSpec(NaturalObjectType.PalmTree, 1, 1));
    const vein = objects.addFromSpec(makeSpec(NaturalObjectType.OreVein, 4, 4));
    ensure(palm > 0 && vein > 0, "palm and vein added");
    expect([objects.blocksCell(1, 1), objects.blocksCell(4, 4)])
      .toEqual([true, false]);

    expect(objects.damage(vein, 20)).toBe(false);
    expect(objects.get(vein)?.hp).toBe(60);
    expect(objects.damage(palm, 30)).toBe(true);
    expect(objects.get(palm)).toBeNull();
  });

  it("grows saplings linearly to maturity and chops only trees", () => {
    const { world, objects } = makeWorld(8, 8);
    const tree = objects.addFromSpec(
      makeSpec(NaturalObjectType.ForestTree, 2, 2, 20), 10
    );
    const vein = objects.addFromSpec(makeSpec(NaturalObjectType.OreVein, 5, 5, 0));
    ensure(tree > 0 && vein > 0, "tree and vein added");

    objects.advanceGrowth(5);
    const half = objects.get(tree)?.growth;
    objects.advanceGrowth(5);
    const mature = objects.get(tree)?.growth;
    objects.advanceGrowth(5);
    expect([half, mature, objects.get(tree)?.growth]).toEqual([60, 100, 100]);
    expect(objects.get(vein)?.growth).toBe(0);

    expect(objects.chop(vein)).toBe(false);
    expect(objects.chop(tree)).toBe(true);
    expect(world.objectId[world.flatIndex(2, 2)]).toBe(-1);
  });

  it("finds the nearest matching object around a footprint deterministically", () => {
    const { objects } = makeWorld(12, 12);
    const near = objects.addFromSpec(makeSpec(NaturalObjectType.GraniteDeposit, 8, 6));
    const far = objects.addFromSpec(makeSpec(NaturalObjectType.GraniteDeposit, 8, 7));
    objects.addFromSpec(makeSpec(NaturalObjectType.ForestTree, 5, 5));
    ensure(near > 0 && far > 0, "deposits added");

    const accept = (object: { type: NaturalObjectType }): boolean =>
      object.type === NaturalObjectType.GraniteDeposit;
    expect(objects.findNearestForFootprint(5, 5, 2, 2, 10, accept)?.id).toBe(near);
    expect(objects.findNearestForFootprint(5, 5, 2, 2, 1, accept)).toBeNull();

    objects.damage(near, 100);
    expect(objects.findNearestForFootprint(5, 5, 2, 2, 10, accept)?.id).toBe(far);
    expect(objects.findNearestForFootprint(5, 5, 2, 2, 10, (object) =>
      object.type === NaturalObjectType.OreVein)).toBeNull();
  });
});
