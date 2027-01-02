import { describe, expect, it } from "vitest";
import {
  BuildingManager, BuildingType, DamageCause, EnemyManager, EnemySquadType,
  HeightmapPathfinder, HeightmapRoadGraph, NaturalObjectType, SquadCombat, SquadFacing,
  SquadManager, SquadType, SurfaceType
} from "../src";
import * as SquadCombatTargets from "../src/combat/CombatTargets";
import { ensure } from "./testSetup";
import { makeSpec, makeWorld } from "./worldSetup";

describe("heightmap combat targeting and damage", () => {
  it("blocks line of fire with terrain and natural objects, not blocks", () => {
    const fixture = makeWorld(8, 3, SurfaceType.Grass, 2);
    const buildings = new BuildingManager(fixture.world, fixture.objects);
    const boulder = fixture.objects.addFromSpec(
      makeSpec(NaturalObjectType.Boulder, 3, 1)
    );
    ensure(boulder > 0, "boulder");
    const from = { x: 1, z: 1 };
    const to = { x: 5, z: 1 };
    expect(SquadCombatTargets.hasLineOfSight(
      fixture.world, fixture.objects, buildings, from, to
    )).toBe(false);

    ensure(fixture.objects.remove(boulder), "boulder removed");
    expect(SquadCombatTargets.hasLineOfSight(
      fixture.world, fixture.objects, buildings, from, to
    )).toBe(true);

    fixture.world.grid.elevation[fixture.world.flatIndex(3, 1)] = 4;
    expect(SquadCombatTargets.hasLineOfSight(
      fixture.world, fixture.objects, buildings, from, to
    )).toBe(false);
  });

  it("damages a whole building and an object once in one blast", () => {
    const fixture = makeWorld(14, 10, SurfaceType.Grass, 2);
    const roads = new HeightmapRoadGraph(fixture.world, fixture.objects);
    const buildings = new BuildingManager(fixture.world, fixture.objects, undefined, roads);
    const hall = buildings.place(BuildingType.TownHall, 4, 2);
    ensure(hall !== null, "town hall");
    const boulder = fixture.objects.addFromSpec(
      makeSpec(NaturalObjectType.Boulder, 2, 2)
    );
    ensure(boulder > 0, "boulder");
    const pathfinder = new HeightmapPathfinder(fixture.world, fixture.objects);
    const squads = new SquadManager(fixture.world, fixture.objects, pathfinder, buildings);
    const enemies = new EnemyManager(fixture.world, fixture.objects, pathfinder);
    const combat = new SquadCombat(fixture.world, fixture.objects, squads, enemies, buildings);
    const bomber = enemies.spawn(EnemySquadType.Bombers, 3, 2, SquadFacing.East);
    const events = combat.explodeBomber(bomber, 1.5, 50);
    const buildingEvents = buildings.drainEvents().filter((e) => e.type === "BUILDING_DAMAGED");

    expect(hall.hp).toBe(hall.maxHp - 50);
    expect(fixture.objects.get(boulder)?.hp).toBe(70);
    expect(buildingEvents).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "BOMB_EXPLODED", hitBuildingIds: [hall.id], hitObjectIds: [boulder]
    });
  });

  it("destroys a building through its own state and frees its world cells", () => {
    const fixture = makeWorld(14, 10, SurfaceType.Grass, 2);
    const roads = new HeightmapRoadGraph(fixture.world, fixture.objects);
    const buildings = new BuildingManager(fixture.world, fixture.objects, undefined, roads);
    const hall = buildings.place(BuildingType.TownHall, 4, 2);
    ensure(hall !== null, "town hall");
    const footprint = Array.from(hall.footprint);
    buildings.drainEvents();

    expect(buildings.damage(hall.id, hall.maxHp + 10, DamageCause.Bomb)).toBe(hall.maxHp);
    expect(buildings.tryGet(hall.id)).toBeNull();
    expect(footprint.every((flat) => fixture.world.buildingId[flat] === -1)).toBe(true);
    expect(buildings.drainEvents().map((e) => e.type))
      .toEqual(["BUILDING_DAMAGED", "BUILDING_DESTROYED"]);
  });

  it("resolves musket fire and melee contact on heightmap cells", () => {
    const fixture = makeWorld(10, 5, SurfaceType.Grass, 2);
    const roads = new HeightmapRoadGraph(fixture.world, fixture.objects);
    const buildings = new BuildingManager(fixture.world, fixture.objects, undefined, roads);
    const pathfinder = new HeightmapPathfinder(fixture.world, fixture.objects);
    const squads = new SquadManager(fixture.world, fixture.objects, pathfinder, buildings);
    const enemies = new EnemyManager(fixture.world, fixture.objects, pathfinder);
    const combat = new SquadCombat(fixture.world, fixture.objects, squads, enemies, buildings);
    const player = squads.spawn(
      SquadType.Shieldbearers, 2, 2, SquadFacing.South
    );
    const enemy = enemies.spawn(EnemySquadType.Musketeers, 4, 2, SquadFacing.West);
    const playerMax = player.totalHp;
    const enemyMax = enemy.totalHp;

    combat.step(1000);
    expect(player.totalHp).toBe(playerMax - 15);

    player.displaceTo(3, 2);
    combat.step(1000);
    expect(enemy.totalHp).toBe(enemyMax - 12);
    expect(player.totalHp).toBeLessThan(playerMax - 15);
  });
});
