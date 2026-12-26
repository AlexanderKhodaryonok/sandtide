import { BlockType, SimulationEngine } from "@sandtide/core-sim";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { DualGridBuilder } from "./DualGridBuilder";

export class VoxelScene {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly terrainGroup = new THREE.Group();
  private readonly hitTargets: THREE.Object3D[] = [];
  private readonly gridBuilder = new DualGridBuilder();
  private readonly waterMesh: THREE.InstancedMesh;
  private readonly oceanPlane: THREE.Mesh;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly dummy = new THREE.Object3D();

  private lastSignature = "";

  constructor(
    private readonly container: HTMLElement,
    private readonly sim: SimulationEngine,
    private readonly getSelectedBlock: () => BlockType
  ) {
    this.scene.background = new THREE.Color(0x7dd3fc);
    this.scene.fog = new THREE.FogExp2(0x7dd3fc, 0.014);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 250);
    this.camera.position.set(12, 20, 32);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(11.5, 1, 11.5);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.45;
    this.controls.update();

    this.setupLights();

    const oceanGeo = new THREE.PlaneGeometry(180, 180);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.25,
      metalness: 0.1
    });
    this.oceanPlane = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanPlane.position.set(12, -0.15, 12);
    this.oceanPlane.receiveShadow = true;

    const waterGeo = new THREE.BoxGeometry(1.02, 1, 1.02);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      roughness: 0.2
    });
    this.waterMesh = new THREE.InstancedMesh(waterGeo, waterMat, sim.grid.totalCells);

    this.scene.add(this.oceanPlane, this.terrainGroup, this.waterMesh);
    window.addEventListener("resize", this.onResize);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0xfde68a, 0.85);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfffbeb, 1.25);
    dir.position.set(22, 34, 24);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 5;
    dir.shadow.camera.far = 90;
    const d = 18;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0005;
    this.scene.add(dir);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.button !== 2) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitTargets, false);
    if (hits.length === 0 || hits[0].instanceId === undefined) return;

    const hit = hits[0];
    const inst = hit.object as THREE.InstancedMesh;
    const mat = new THREE.Matrix4();
    inst.getMatrixAt(hit.instanceId!, mat);
    const pos = new THREE.Vector3().setFromMatrixPosition(mat);
    const gx = Math.round(pos.x);
    const gy = Math.round(pos.y);
    const gz = Math.round(pos.z);

    if (e.button === 2) {
      this.sim.enqueueCommand({ type: "PLACE_BLOCK", x: gx, y: gy, z: gz, block: BlockType.Air });
    } else if (hit.face) {
      this.sim.enqueueCommand({
        type: "PLACE_BLOCK",
        x: gx + Math.round(hit.face.normal.x),
        y: gy + Math.round(hit.face.normal.y),
        z: gz + Math.round(hit.face.normal.z),
        block: this.getSelectedBlock()
      });
    }
  };

  private computeTerrainSignature(): string {
    const bt = this.sim.grid.blockType;
    let hash = 2166136261;
    for (let i = 0; i < bt.length; i++) {
      hash ^= bt[i];
      hash = Math.imul(hash, 16777619);
    }
    return String(hash >>> 0);
  }

  public syncAndRender(): void {
    this.controls.update();

    const sig = this.computeTerrainSignature();
    if (sig !== this.lastSignature) {
      this.lastSignature = sig;
      this.gridBuilder.rebuildMesh(this.sim.grid, this.terrainGroup, this.hitTargets);
    }

    const { width, depth, height, waterLevel, seaMask } = this.sim.grid;
    let wCount = 0;

    for (let y = 0; y < height; y++) {
      for (let z = 0; z < depth; z++) {
        for (let x = 0; x < width; x++) {
          if (y === 0 && seaMask[this.sim.grid.getFlatIndex(x, z)] === 1) continue;
          const idx = this.sim.grid.getIndex(x, y, z);
          const w = waterLevel[idx];
          if (w > 0) {
            const h = w / 4;
            this.dummy.position.set(x, y - 0.5 + h * 0.5, z);
            this.dummy.scale.set(1, h, 1);
            this.dummy.updateMatrix();
            this.waterMesh.setMatrixAt(wCount, this.dummy.matrix);
            wCount++;
          }
        }
      }
    }

    this.waterMesh.count = wCount;
    this.waterMesh.instanceMatrix.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  public dispose(): void {
    window.removeEventListener("resize", this.onResize);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.remove();
    this.renderer.dispose();
  }
}
