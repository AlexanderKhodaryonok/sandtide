import { BuildingWorld } from "./BuildingWorld";
import { CaneFarmer, CaneFarmerState } from "./CaneFarmer";

/** Door cell of a cane farm and the planter's routes between fields and home. */
export class CaneHome {
  constructor(
    private readonly world: BuildingWorld,
    public readonly x: number,
    public readonly y: number,
    public readonly z: number
  ) {}

  public isAt(farmer: CaneFarmer): boolean {
    return farmer.x === this.x && farmer.y === this.y && farmer.z === this.z;
  }

  private findPath(farmer: CaneFarmer): Int32Array | null {
    return this.world.pathfinder.findPath(
      { x: farmer.x, y: farmer.y, z: farmer.z },
      { x: this.x, y: this.y, z: this.z }
    );
  }

  /** Sends an idle planter to the door: walks there, or enters at once when already home. */
  public sendHome(farmer: CaneFarmer): void {
    if (this.isAt(farmer)) {
      this.enter(farmer);
      return;
    }
    const path = this.findPath(farmer);
    if (path === null) {
      farmer.state = CaneFarmerState.Idle;
      return;
    }
    farmer.state = CaneFarmerState.ReturningHome;
    farmer.clearPath();
    farmer.setPath(path);
  }

  /** Hides the planter inside the farm hut. */
  public enter(farmer: CaneFarmer): void {
    farmer.state = CaneFarmerState.Inside;
    farmer.clearPath();
    farmer.carryingCrop = false;
  }

  public ensureReturnPath(farmer: CaneFarmer): void {
    if (farmer.hasPath() || this.isAt(farmer)) return;
    const path = this.findPath(farmer);
    if (path !== null) farmer.setPath(path);
  }

  /** Advances a walk home without cargo; true when the planter reached the door. */
  public advanceHome(farmer: CaneFarmer): boolean {
    if (this.isAt(farmer)) return true;
    if (!farmer.hasPath()) {
      const path = this.findPath(farmer);
      if (path === null) return false;
      farmer.setPath(path);
    }
    farmer.advance();
    return farmer.hasArrivedPath && this.isAt(farmer);
  }
}
