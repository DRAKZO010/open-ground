import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

function speedToColor(t: number, out: THREE.Color): void {
  const x = clamp01(t);
  // blue (slow) -> cyan -> green/yellow -> red (fast)
  const r = clamp01(1.6 * x - 0.1);
  const g = clamp01(1.8 * (1 - Math.abs(x - 0.45) * 1.8));
  const b = clamp01(1.1 * (1 - x));
  out.setRGB(r, g, b);
}

export class LjRenderer {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private spheres: THREE.InstancedMesh;
  private readonly sphereGeometry: THREE.SphereGeometry;
  private readonly sphereMaterial: THREE.MeshStandardMaterial;
  private readonly box: THREE.LineSegments;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private maxN: number;
  private boxSize = 1;
  private disposed = false;
  private readonly onResize = () => this.resize();

  constructor(container: HTMLElement, maxN: number) {
    this.container = container;
    this.maxN = Math.max(1, maxN);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f131a);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(55, w / h, 0.05, 1000);
    this.camera.position.set(10, 10, 10);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const key = new THREE.DirectionalLight(0xffffff, 1.0);
    key.position.set(8, 12, 10);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x8fb7ff, 0.35);
    fill.position.set(-8, -3, -6);
    this.scene.add(fill);

    this.sphereGeometry = new THREE.SphereGeometry(1, 14, 14);
    this.sphereMaterial = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 });
    this.spheres = this.createSpheres(this.maxN);
    this.scene.add(this.spheres);

    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.box = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: 0x93a1b3, transparent: true, opacity: 0.8 }),
    );
    this.scene.add(this.box);

    window.addEventListener("resize", this.onResize);
    this.frame();
  }

  private createSpheres(n: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.sphereGeometry, this.sphereMaterial, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    mesh.count = 0;
    return mesh;
  }

  setBoxSize(L: number): void {
    if (!Number.isFinite(L) || L <= 0) return;
    this.boxSize = L;
    this.box.scale.set(L, L, L);
    this.box.position.set(L / 2, L / 2, L / 2);
    this.controls.target.set(L / 2, L / 2, L / 2);
    const d = Math.max(6, L * 2.0);
    this.camera.position.set(L / 2 + d, L / 2 + d * 0.8, L / 2 + d);
    this.camera.near = 0.05;
    this.camera.far = Math.max(1000, d * 50);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  ensureCapacity(n: number): void {
    if (n <= this.maxN) return;
    this.scene.remove(this.spheres);
    this.spheres.dispose();
    this.maxN = n;
    this.spheres = this.createSpheres(n);
    this.scene.add(this.spheres);
  }

  update(positions: Float64Array | Float32Array, velocities: Float64Array | Float32Array): void {
    const n = Math.floor(positions.length / 3);
    if (n <= 0) return;
    this.ensureCapacity(n);
    this.spheres.count = n;

    let maxSpeed = 0;
    for (let i = 0; i < n; i++) {
      const vx = velocities[3 * i] ?? 0;
      const vy = velocities[3 * i + 1] ?? 0;
      const vz = velocities[3 * i + 2] ?? 0;
      const s = vx * vx + vy * vy + vz * vz;
      if (s > maxSpeed) maxSpeed = s;
    }
    const denom = maxSpeed > 1e-18 ? Math.sqrt(maxSpeed) : 1;
    const radius = Math.max(0.035, Math.min(0.12, this.boxSize / Math.max(24, Math.cbrt(n) * 2.4)));

    for (let i = 0; i < n; i++) {
      const x = positions[3 * i] ?? 0;
      const y = positions[3 * i + 1] ?? 0;
      const z = positions[3 * i + 2] ?? 0;
      this.dummy.position.set(x, y, z);
      this.dummy.scale.setScalar(radius);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.spheres.setMatrixAt(i, this.dummy.matrix);

      const vx = velocities[3 * i] ?? 0;
      const vy = velocities[3 * i + 1] ?? 0;
      const vz = velocities[3 * i + 2] ?? 0;
      const speed = Math.sqrt(vx * vx + vy * vy + vz * vz) / denom;
      speedToColor(speed, this.color);
      this.spheres.setColorAt(i, this.color);
    }

    this.spheres.instanceMatrix.needsUpdate = true;
    if (this.spheres.instanceColor) this.spheres.instanceColor.needsUpdate = true;
  }

  private frame = (): void => {
    if (this.disposed) return;
    requestAnimationFrame(this.frame);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  dispose(): void {
    this.disposed = true;
    window.removeEventListener("resize", this.onResize);
    this.controls.dispose();
    this.sphereGeometry.dispose();
    this.sphereMaterial.dispose();
    this.box.geometry.dispose();
    (this.box.material as THREE.Material).dispose();
    this.spheres.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
