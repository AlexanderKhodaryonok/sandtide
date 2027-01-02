import { NaturalObjectType } from "../../terrain/TerrainSpecs";
import { NaturalObject } from "../../world/NaturalObjectManager";
import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { Workshop } from "./Workshop";

/** Workshop that mines a finite NaturalObject deposit (granite or ore vein) within workRadius. */
export class DepositMine extends Workshop {
  private targetId = -1;

  constructor(
    id: number, type: BuildingType, x: number, z: number, elevation: number,
    private readonly world: BuildingWorld,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, type, x, z, elevation, rotation);
  }

  protected canStartCycle(): boolean {
    if (this.def.requiresDeposit === NaturalObjectType.None) return true;
    return this.resolveDeposit() !== null;
  }

  protected onCycleStarted(): void {
    const damage = this.def.depositDamage;
    if (damage <= 0) return;
    const deposit = this.resolveDeposit();
    if (deposit === null) return;
    this.world.objects.damage(deposit.id, damage);
  }

  private resolveDeposit(): NaturalObject | null {
    const required = this.def.requiresDeposit;
    if (required === NaturalObjectType.None || this.def.workRadius <= 0) return null;
    const objects = this.world.objects;
    const current = this.targetId >= 0 ? objects.get(this.targetId) : null;
    if (current !== null && current.alive && current.hp > 0 && current.type === required) {
      return current;
    }
    const nearest = objects.findNearestForFootprint(
      this.x, this.z, this.def.size, this.def.size, this.def.workRadius,
      (object) => object.type === required && object.hp > 0
    );
    this.targetId = nearest === null ? -1 : nearest.id;
    return nearest;
  }
}
