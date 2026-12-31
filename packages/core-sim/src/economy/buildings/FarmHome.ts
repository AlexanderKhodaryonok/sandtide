import { BuildingWorld } from "./BuildingWorld";
import { FarmWorker, FarmWorkerState } from "./FarmWorker";

/** Door cell of a field farm and the worker's routes between fields and home. */
export class FarmHome {
  constructor(
    private readonly world: BuildingWorld,
    public readonly x: number,
    public readonly y: number,
    public readonly z: number
  ) {}

  public isAt(worker: FarmWorker): boolean {
    return worker.x === this.x && worker.y === this.y && worker.z === this.z;
  }

  private findPath(worker: FarmWorker): Int32Array | null {
    return this.world.pathfinder.findPath(
      { x: worker.x, y: worker.y, z: worker.z },
      { x: this.x, y: this.y, z: this.z }
    );
  }

  /** Sends an idle worker to the door: walks there, or enters at once when already home. */
  public sendHome(worker: FarmWorker): void {
    if (this.isAt(worker)) {
      this.enter(worker);
      return;
    }
    const path = this.findPath(worker);
    if (path === null) {
      worker.state = FarmWorkerState.Idle;
      return;
    }
    worker.state = FarmWorkerState.ReturningHome;
    worker.clearPath();
    worker.setPath(path);
  }

  /** Hides the worker inside the farm building. */
  public enter(worker: FarmWorker): void {
    worker.state = FarmWorkerState.Inside;
    worker.clearPath();
    worker.carryingCrop = false;
  }

  public ensureReturnPath(worker: FarmWorker): void {
    if (worker.hasPath() || this.isAt(worker)) return;
    const path = this.findPath(worker);
    if (path !== null) worker.setPath(path);
  }

  /** Advances a walk home without cargo; true when the worker reached the door. */
  public advanceHome(worker: FarmWorker): boolean {
    if (this.isAt(worker)) return true;
    if (!worker.hasPath()) {
      const path = this.findPath(worker);
      if (path === null) return false;
      worker.setPath(path);
    }
    worker.advance();
    return worker.hasArrivedPath && this.isAt(worker);
  }
}
