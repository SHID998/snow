import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SynthAudioEngine } from './audio';
import { getLevelForRound } from './levels';
import {
  createCozyCottage,
  createHydrant,
  createParkedCar,
  createPineTree,
  createSnowman,
  createSnowPlowTruck,
  createStreetLamp,
  type PlowTruckRig,
} from './models';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import type {
  GamePhase,
  HudSnapshot,
  LevelDefinition,
  RoundSummary,
  UpgradeLevels,
} from './types';

interface SnowCell {
  index: number;
  x: number;
  z: number;
  amount: number;       // current rendered snow height factor 0..1
  targetAmount: number; // target 0..1
  baseHeight: number;   // 1.0 normal, 1.5..2.0 deep drift
  isDeep: boolean;
  cleared: boolean;
  rotY: number;
  scaleXZ: number;
}

interface CircleCollider {
  x: number;
  z: number;
  radius: number;
  kind: 'solid' | 'snowman';
  mesh?: THREE.Group;
  hit?: boolean;
}

interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface SprayParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  isSpark: boolean;
}

interface SmokeParticle {
  originX: number;
  originY: number;
  originZ: number;
  age: number;
  maxAge: number;
  driftX: number;
  driftZ: number;
}

interface FallingFlake {
  x: number;
  y: number;
  z: number;
  speed: number;
  phase: number;
  scale: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRoundEnd: (summary: RoundSummary) => void;
}

export interface VirtualInputState {
  throttle: number; // -1..1
  steer: number;    // -1..1
  drift: boolean;
  boost: boolean;
}

// Reusable scratch math objects (zero per-frame GC)
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

const GRID_STEP = 0.88;
const SNOW_COLOR_NORMAL = new THREE.Color(0xf2f7fd);
const SNOW_COLOR_COOL = new THREE.Color(0xe3edf8);
const SNOW_COLOR_DEEP = new THREE.Color(0xd7e8fa);
const SPRAY_COLOR_SNOW = new THREE.Color(0xf6fbff);
const SPRAY_COLOR_DRIFT = new THREE.Color(0xffd27d);
const SPRAY_COLOR_THERMAL = new THREE.Color(0xff9b54);

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class SnowPlowEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  public readonly audio: SynthAudioEngine;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private textures: ProceduralTextureSet;
  private envRT: THREE.WebGLRenderTarget;

  private truckRig: PlowTruckRig;
  private levelGroup = new THREE.Group();
  private snowInstancedMesh: THREE.InstancedMesh | null = null;

  // Pooled particle InstancedMeshes
  private sprayMesh: THREE.InstancedMesh;
  private sprayPool: SprayParticle[] = [];
  private sprayCursor = 0;

  private smokeMesh: THREE.InstancedMesh;
  private smokePool: SmokeParticle[] = [];
  private chimneyPositions: THREE.Vector3[] = [];

  private flakeMesh: THREE.InstancedMesh;
  private flakes: FallingFlake[] = [];

  // Level & snow state
  private currentRound = 1;
  private level: LevelDefinition = getLevelForRound(1);
  private snowCells: SnowCell[] = [];
  private snowGridMap = new Map<string, number>();
  private totalSnowCells = 1;
  private clearedSnowCells = 0;
  private circleColliders: CircleCollider[] = [];
  private boxColliders: BoxCollider[] = [];

  // Gameplay state
  private phase: GamePhase = 'title';
  private upgrades: UpgradeLevels;
  private coins = 0;
  private totalScore = 0;
  private roundScore = 0;
  private timeLeft = 72;
  private lastCountdownWhole = 11;

  // Vehicle physics state
  private truckPos = new THREE.Vector3(0, 0, 14);
  private truckHeading = 0; // 0 faces -Z
  private velX = 0;
  private velZ = 0;
  private steerAngle = 0;
  private visualSlipAngle = 0;
  private bodyPitch = 0;
  private bodyRoll = 0;
  private wheelSpin = 0;
  private squashY = 1;

  // Drift, combo, boost, hitstop
  private isDrifting = false;
  private driftHoldTime = 0;
  private driftClearedDuringHold = 0;
  private boostEnergy = 1.0;
  private isBoosting = false;
  private surgeTimer = 0;
  private comboMultiplier = 1;
  private comboProgress = 0;
  private comboTimer = 0;
  private maxComboThisRound = 1;
  private hitstopTimer = 0;
  private bumpCooldown = 0;
  private saltCooldown = 0;

  // Callout toast
  private calloutText: string | null = null;
  private calloutTimer = 0;
  private calloutKey = 0;

  // Camera tracking
  private camFocus = new THREE.Vector3(0, 0, 0);
  private camFrustum = 27;
  private shakeIntensity = 0;
  private titleOrbitAngle = 0.72;

  // Input state
  private keys = new Set<string>();
  private virtualInput: VirtualInputState = {
    throttle: 0,
    steer: 0,
    drift: false,
    boost: false,
  };

  // Loop & lifecycle
  private frameId = 0;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;
  private elapsedTotal = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialUpgrades: UpgradeLevels,
    initialCoins: number,
    initialMuted: boolean,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.upgrades = { ...initialUpgrades };
    this.coins = initialCoins;
    this.audio = new SynthAudioEngine(initialMuted);

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Scene with twilight cozy winter sky + horizon-matched fog
    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x213148);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0x213148, 0.0088);

    // Studio environment map via PMREM RoomEnvironment (zero external assets)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    // True isometric OrthographicCamera
    const aspect = width / height;
    this.camera = new THREE.OrthographicCamera(
      (-this.camFrustum * aspect) / 2,
      (this.camFrustum * aspect) / 2,
      this.camFrustum / 2,
      -this.camFrustum / 2,
      0.5,
      200
    );

    // Warm/cool 3-point winter lighting rig (1 shadow caster)
    const hemi = new THREE.HemisphereLight(0xa4cbf4, 0x3b485e, 0.95);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe1b8, 2.05);
    keyLight.position.set(26, 38, 20);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 6;
    keyLight.shadow.camera.far = 110;
    const d = 36;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7fb2f0, 0.62);
    rimLight.position.set(-28, 18, -22);
    this.scene.add(rimLight);

    // Procedural PBR textures
    this.textures = createProceduralTextures(this.renderer);

    // Extended winter terrain plane (seamless valley fading into fog)
    const groundGeo = new THREE.PlaneGeometry(240, 240);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xe6eff9,
      map: this.textures.snowGround,
      roughness: 0.92,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Level container
    this.scene.add(this.levelGroup);

    // Hero Snow-Plow Truck
    this.truckRig = createSnowPlowTruck(this.textures, this.upgrades);
    this.scene.add(this.truckRig.root);

    // Pooled Snow Spray Particles
    const sprayCount = 220;
    const sprayGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const sprayMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.02,
    });
    this.sprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, sprayCount);
    this.sprayMesh.frustumCulled = false;
    this.sprayMesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(sprayCount * 3),
      3
    );
    for (let i = 0; i < sprayCount; i++) {
      this.sprayPool.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        scale: 0,
        isSpark: false,
      });
      _dummy.position.set(0, -10, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.sprayMesh.setMatrixAt(i, _dummy.matrix);
      this.sprayMesh.setColorAt(i, SPRAY_COLOR_SNOW);
    }
    this.sprayMesh.instanceMatrix.needsUpdate = true;
    this.sprayMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.sprayMesh);

    // Pooled Chimney Smoke Wisps
    const smokeCount = 64;
    const smokeGeo = new THREE.DodecahedronGeometry(0.32, 1);
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xe3e8f0,
      transparent: true,
      opacity: 0.42,
      roughness: 1.0,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeCount);
    this.smokeMesh.frustumCulled = false;
    this.scene.add(this.smokeMesh);

    // Falling atmospheric snowfall
    const flakeCount = 260;
    const flakeGeo = new THREE.OctahedronGeometry(0.11, 0);
    const flakeMat = new THREE.MeshBasicMaterial({
      color: 0xf7fbff,
      transparent: true,
      opacity: 0.85,
    });
    this.flakeMesh = new THREE.InstancedMesh(flakeGeo, flakeMat, flakeCount);
    this.flakeMesh.frustumCulled = false;
    for (let i = 0; i < flakeCount; i++) {
      this.flakes.push({
        x: (Math.random() - 0.5) * 76,
        y: Math.random() * 26,
        z: (Math.random() - 0.5) * 76,
        speed: 1.8 + Math.random() * 1.9,
        phase: Math.random() * Math.PI * 2,
        scale: 0.65 + Math.random() * 0.75,
      });
    }
    this.scene.add(this.flakeMesh);

    // Load Block 1 for the living Title Screen diorama
    this.loadLevel(1);

    // Pre-warm shaders on GPU devices
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    // Start render loop
    this.lastTimestamp = performance.now();
    this.emitHud();
    this.scheduleNextFrame();
  }

  // ---------------------------------------------------------------------------
  // Public API for React Game Shell
  // ---------------------------------------------------------------------------

  public startRound(round: number, resetRunScore = false): void {
    this.audio.unlock();
    if (resetRunScore) {
      this.totalScore = 0;
    }
    this.currentRound = round;
    this.loadLevel(round);
    this.phase = 'playing';
    this.keys.clear();
    this.triggerCallout(`${this.level.name} — Clear ${this.level.targetPercent}%!`);
    this.emitHud();
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
    if (phase !== 'playing') {
      this.keys.clear();
      this.audio.updateContinuous(false, 0, 0, false, false, 1);
    }
    this.emitHud();
  }

  public setUpgrades(upgrades: UpgradeLevels, coins: number): void {
    this.upgrades = { ...upgrades };
    this.coins = coins;
    this.truckRig.applyUpgrades(this.upgrades);
    this.emitHud();
  }

  public setVirtualInput(partial: Partial<VirtualInputState>): void {
    this.virtualInput = { ...this.virtualInput, ...partial };
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  // ---------------------------------------------------------------------------
  // Level Construction
  // ---------------------------------------------------------------------------

  private clearLevelGroup(): void {
    while (this.levelGroup.children.length > 0) {
      const child = this.levelGroup.children[0];
      this.levelGroup.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          // Preserve shared textures
          if (m.geometry) m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else if (m.material) {
            m.material.dispose();
          }
        }
      });
    }
    this.snowInstancedMesh = null;
    this.snowCells = [];
    this.snowGridMap.clear();
    this.circleColliders = [];
    this.boxColliders = [];
    this.chimneyPositions = [];
    this.smokePool = [];
  }

  private isInsideRoad(x: number, z: number, margin = 0): boolean {
    for (const r of this.level.roads) {
      const hw = r.w * 0.5 - margin;
      const hd = r.d * 0.5 - margin;
      if (Math.abs(x - r.x) <= hw && Math.abs(z - r.z) <= hd) {
        return true;
      }
    }
    return false;
  }

  private isInsideIce(x: number, z: number): boolean {
    for (const ice of this.level.icePatches) {
      if (
        Math.abs(x - ice.x) <= ice.w * 0.5 &&
        Math.abs(z - ice.z) <= ice.d * 0.5
      ) {
        return true;
      }
    }
    return false;
  }

  private getDeepDriftFactor(x: number, z: number): number {
    let maxDepth = 1.0;
    for (const drift of this.level.deepDrifts) {
      const dist = Math.hypot(x - drift.x, z - drift.z);
      if (dist < drift.radius) {
        const t = 1 - dist / drift.radius;
        const depth = 1.0 + ((drift.depth ?? 1.65) - 1.0) * (0.45 + 0.55 * t);
        if (depth > maxDepth) maxDepth = depth;
      }
    }
    return maxDepth;
  }

  private loadLevel(round: number): void {
    this.clearLevelGroup();
    this.level = getLevelForRound(round);

    // 1. Road surfaces & stone curb lips (offset cleanly on Y to prevent Z-fighting)
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x9aa9bc,
      roughness: 0.85,
      metalness: 0.05,
    });

    for (const r of this.level.roads) {
      // Slightly wider curb slab beneath asphalt
      const curbMesh = new THREE.Mesh(
        new THREE.BoxGeometry(r.w + 0.75, 0.12, r.d + 0.75),
        curbMat
      );
      curbMesh.position.set(r.x, -0.02, r.z);
      curbMesh.receiveShadow = true;
      this.levelGroup.add(curbMesh);

      const isCobble = r.surface === 'cobble';
      const roadTex = (isCobble ? this.textures.cobble : this.textures.asphalt).clone();
      roadTex.needsUpdate = true;
      roadTex.repeat.set(Math.max(1, r.w / 6.5), Math.max(1, r.d / 6.5));
      const roadMat = new THREE.MeshStandardMaterial({
        map: roadTex,
        roughness: isCobble ? 0.72 : 0.62,
        metalness: 0.08,
        polygonOffset: true,
        polygonOffsetFactor: isCobble ? -2 : -1,
        polygonOffsetUnits: -1,
      });

      const roadMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(r.w, r.d),
        roadMat
      );
      roadMesh.rotation.x = -Math.PI / 2;
      roadMesh.position.set(r.x, isCobble ? 0.045 : 0.025, r.z);
      roadMesh.receiveShadow = true;
      this.levelGroup.add(roadMesh);
    }

    // 2. Shimmering ice patches on road surface
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0x9bd4f5,
      roughness: 0.12,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -2,
    });
    for (const ice of this.level.icePatches) {
      const iceMesh = new THREE.Mesh(new THREE.PlaneGeometry(ice.w, ice.d), iceMat);
      iceMesh.rotation.x = -Math.PI / 2;
      iceMesh.position.set(ice.x, 0.06, ice.z);
      iceMesh.receiveShadow = true;
      this.levelGroup.add(iceMesh);
    }

    // 3. Cozy alpine cottages + chimneys + box colliders
    for (const c of this.level.cottages) {
      const { group, chimneyTop } = createCozyCottage(c.variant, this.textures);
      group.position.set(c.x, 0, c.z);
      group.rotation.y = c.rotY;
      const sc = c.scale ?? 1;
      group.scale.setScalar(sc);
      this.levelGroup.add(group);

      // World chimney position for smoke puffs
      const worldChimney = chimneyTop.clone().multiplyScalar(sc);
      worldChimney.applyAxisAngle(new THREE.Vector3(0, 1, 0), c.rotY);
      worldChimney.add(new THREE.Vector3(c.x, 0, c.z));
      this.chimneyPositions.push(worldChimney);

      // Axis-aligned bounding footprint for reliable smooth collision
      const rotRight = Math.abs(Math.sin(c.rotY)) > 0.5;
      const halfX = (rotRight ? 2.35 : 2.75) * sc;
      const halfZ = (rotRight ? 2.75 : 2.35) * sc;
      this.boxColliders.push({
        minX: c.x - halfX,
        maxX: c.x + halfX,
        minZ: c.z - halfZ,
        maxZ: c.z + halfZ,
      });
    }

    // Seed chimney smoke pool
    const smokeCount = this.smokeMesh.count;
    for (let i = 0; i < smokeCount; i++) {
      const src = this.chimneyPositions[i % Math.max(1, this.chimneyPositions.length)] ?? new THREE.Vector3(0, 5, 0);
      this.smokePool.push({
        originX: src.x,
        originY: src.y,
        originZ: src.z,
        age: Math.random() * 4.5,
        maxAge: 3.6 + Math.random() * 1.4,
        driftX: 0.45 + Math.random() * 0.25,
        driftZ: -0.25 + (Math.random() - 0.5) * 0.25,
      });
    }

    // 4. Village props & obstacles
    for (const p of this.level.props) {
      let mesh: THREE.Group;
      if (p.type === 'pine') {
        mesh = createPineTree(p.scale ?? 1.0);
        this.circleColliders.push({ x: p.x, z: p.z, radius: 0.95 * (p.scale ?? 1), kind: 'solid' });
      } else if (p.type === 'lamp') {
        mesh = createStreetLamp();
        this.circleColliders.push({ x: p.x, z: p.z, radius: 0.45, kind: 'solid' });
      } else if (p.type === 'car') {
        mesh = createParkedCar(p.colorIndex ?? 0, this.textures);
        this.circleColliders.push({ x: p.x, z: p.z, radius: 1.45, kind: 'solid' });
      } else if (p.type === 'snowman') {
        mesh = createSnowman();
        this.circleColliders.push({
          x: p.x,
          z: p.z,
          radius: 0.78,
          kind: 'snowman',
          mesh,
          hit: false,
        });
      } else {
        mesh = createHydrant();
        this.circleColliders.push({ x: p.x, z: p.z, radius: 0.42, kind: 'solid' });
      }
      mesh.position.set(p.x, 0, p.z);
      mesh.rotation.y = p.rotY ?? 0;
      this.levelGroup.add(mesh);
    }

    // 5. Natural snow-banked pine forest perimeter around outskirts (no floating void!)
    const { minX, maxX, minZ, maxZ } = this.level.bounds;
    const perimeterPines = 44;
    for (let i = 0; i < perimeterPines; i++) {
      const angle = (i / perimeterPines) * Math.PI * 2;
      const distX = (maxX - minX) * 0.5 + 4.5 + ((i * 7) % 10);
      const distZ = (maxZ - minZ) * 0.5 + 4.5 + ((i * 11) % 10);
      const px = Math.cos(angle) * distX;
      const pz = Math.sin(angle) * distZ;
      const sc = 1.0 + ((i * 13) % 7) * 0.14;
      const tree = createPineTree(sc);
      tree.position.set(px, 0, pz);
      tree.rotation.y = angle;
      this.levelGroup.add(tree);
    }

    // Gentle snow-berm mounds framing the village perimeter
    const bermMat = new THREE.MeshStandardMaterial({ color: 0xe6effa, roughness: 0.92 });
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + 0.15;
      const rx = (maxX - minX) * 0.5 + 7.5;
      const rz = (maxZ - minZ) * 0.5 + 7.5;
      const berm = new THREE.Mesh(new THREE.SphereGeometry(4.5, 10, 7), bermMat);
      berm.scale.set(1.6, 0.38, 1.3);
      berm.position.set(Math.cos(a) * rx, -0.35, Math.sin(a) * rz);
      berm.receiveShadow = true;
      this.levelGroup.add(berm);
    }

    // 6. Generate high-resolution instanced snow grid over all plowable road area
    const cells: SnowCell[] = [];
    const gxMin = Math.floor(minX / GRID_STEP);
    const gxMax = Math.ceil(maxX / GRID_STEP);
    const gzMin = Math.floor(minZ / GRID_STEP);
    const gzMax = Math.ceil(maxZ / GRID_STEP);

    for (let gx = gxMin; gx <= gxMax; gx++) {
      for (let gz = gzMin; gz <= gzMax; gz++) {
        const wx = gx * GRID_STEP;
        const wz = gz * GRID_STEP;
        if (!this.isInsideRoad(wx, wz, 0.18)) continue;

        // Skip snow cells directly underneath parked cars or solid props
        let blocked = false;
        for (const col of this.circleColliders) {
          if (col.kind === 'solid' && Math.hypot(wx - col.x, wz - col.z) < col.radius + 0.25) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        const driftFactor = this.getDeepDriftFactor(wx, wz);
        const isDeep = driftFactor > 1.24;
        const idx = cells.length;
        const cell: SnowCell = {
          index: idx,
          x: wx,
          z: wz,
          amount: 1.0,
          targetAmount: 1.0,
          baseHeight: driftFactor,
          isDeep,
          cleared: false,
          rotY: ((gx * 37 + gz * 17) % 10) * 0.62,
          scaleXZ: isDeep ? 1.16 : 1.04 + (((gx * 13 + gz * 29) & 3) * 0.04),
        };
        cells.push(cell);
        this.snowGridMap.set(`${gx},${gz}`, idx);
      }
    }

    this.snowCells = cells;
    this.totalSnowCells = Math.max(1, cells.length);
    this.clearedSnowCells = 0;

    // Pillowy low-poly snow-mound instanced mesh
    const snowGeo = new THREE.CylinderGeometry(0.46, 0.6, 0.36, 7);
    snowGeo.translate(0, 0.18, 0);
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.02,
    });
    const inst = new THREE.InstancedMesh(snowGeo, snowMat, this.totalSnowCells);
    inst.receiveShadow = true;
    inst.castShadow = false;
    inst.frustumCulled = false;
    inst.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(this.totalSnowCells * 3),
      3
    );

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      _dummy.position.set(c.x, 0.02, c.z);
      _dummy.rotation.set(0, c.rotY, 0);
      _dummy.scale.set(c.scaleXZ, c.baseHeight, c.scaleXZ);
      _dummy.updateMatrix();
      inst.setMatrixAt(i, _dummy.matrix);

      if (c.isDeep) {
        _color.copy(SNOW_COLOR_DEEP);
      } else {
        _color.copy(i % 2 === 0 ? SNOW_COLOR_NORMAL : SNOW_COLOR_COOL);
      }
      inst.setColorAt(i, _color);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.instanceColor.needsUpdate = true;
    this.snowInstancedMesh = inst;
    this.levelGroup.add(inst);

    // 7. Reset truck & round timers
    this.truckPos.set(this.level.spawn.x, 0, this.level.spawn.z);
    this.truckHeading = this.level.spawn.rotY;
    this.velX = 0;
    this.velZ = 0;
    this.steerAngle = 0;
    this.visualSlipAngle = 0;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.squashY = 1;
    this.isDrifting = false;
    this.driftHoldTime = 0;
    this.driftClearedDuringHold = 0;
    this.boostEnergy = 1.0;
    this.isBoosting = false;
    this.surgeTimer = 0;
    this.comboMultiplier = 1;
    this.comboProgress = 0;
    this.comboTimer = 0;
    this.maxComboThisRound = 1;
    this.roundScore = 0;
    this.timeLeft = this.level.timeLimit;
    this.lastCountdownWhole = 11;
    this.hitstopTimer = 0;
    this.bumpCooldown = 0;
    this.shakeIntensity = 0;

    this.truckRig.root.position.copy(this.truckPos);
    this.truckRig.root.rotation.set(0, this.truckHeading, 0);
    this.truckRig.applyUpgrades(this.upgrades);

    // Pre-clear small starting pocket right under the plow so player immediately sees dark asphalt
    this.clearSnowRadius(this.truckPos.x, this.truckPos.z, 1.35, false, false);
    this.camFocus.set(this.truckPos.x, 0, this.truckPos.z);
  }

  // ---------------------------------------------------------------------------
  // Snow Clearing & Combo Logic
  // ---------------------------------------------------------------------------

  private getComboHoldDuration(): number {
    return 2.6 + this.upgrades.saltSpreader * 0.73;
  }

  private clearSnowRadius(
    cx: number,
    cz: number,
    radius: number,
    awardPoints: boolean,
    isSaltWake: boolean
  ): { clearedNormal: number; clearedDeep: number; deepDrag: boolean } {
    const gxMin = Math.floor((cx - radius) / GRID_STEP);
    const gxMax = Math.ceil((cx + radius) / GRID_STEP);
    const gzMin = Math.floor((cz - radius) / GRID_STEP);
    const gzMax = Math.ceil((cz + radius) / GRID_STEP);
    const rSq = radius * radius;

    let clearedNormal = 0;
    let clearedDeep = 0;
    let deepDrag = false;
    const thermalPower = this.upgrades.thermalEdge;

    for (let gx = gxMin; gx <= gxMax; gx++) {
      for (let gz = gzMin; gz <= gzMax; gz++) {
        const idx = this.snowGridMap.get(`${gx},${gz}`);
        if (idx === undefined) continue;
        const cell = this.snowCells[idx];
        if (cell.cleared) continue;

        const dx = cell.x - cx;
        const dz = cell.z - cz;
        if (dx * dx + dz * dz > rSq) continue;

        if (cell.isDeep && !isSaltWake) {
          // Deep snowdrifts cleave instantly with thermal edge, boost, or clean drift!
          const easyCleave = thermalPower >= 1 || this.isBoosting || this.surgeTimer > 0 || this.isDrifting;
          if (easyCleave || cell.targetAmount <= 0.65) {
            cell.targetAmount = 0;
            cell.cleared = true;
            this.clearedSnowCells++;
            clearedDeep++;
          } else {
            // First slow touch trims drift down & drags slightly
            cell.targetAmount = 0.45;
            deepDrag = true;
          }
        } else {
          cell.targetAmount = 0;
          cell.cleared = true;
          this.clearedSnowCells++;
          clearedNormal++;
        }
      }
    }

    if (awardPoints && (clearedNormal > 0 || clearedDeep > 0)) {
      const count = clearedNormal + clearedDeep * 2.5;
      const driftMult = this.isDrifting ? 1.55 : 1.0;
      const pts = Math.round(count * 12 * this.comboMultiplier * driftMult);
      this.roundScore += pts;
      this.totalScore += pts;

      // Refresh combo decay timer
      this.comboTimer = this.getComboHoldDuration();

      // Advance combo multiplier bar (drifting + driftChains upgrade charges much faster)
      const chainBonus = 1 + this.upgrades.driftChains * 0.33;
      const chargeRate = (this.isDrifting ? 0.072 : 0.028) * chainBonus;
      this.comboProgress += count * chargeRate;

      while (this.comboProgress >= 1.0 && this.comboMultiplier < 8) {
        this.comboProgress -= 1.0;
        this.comboMultiplier++;
        this.maxComboThisRound = Math.max(this.maxComboThisRound, this.comboMultiplier);
        this.audio.playComboTierUp(this.comboMultiplier);
        this.triggerCallout(
          this.isDrifting
            ? `Clean Drift ${this.comboMultiplier}x!`
            : `Combo ${this.comboMultiplier}x!`
        );
      }
      if (this.comboMultiplier >= 8) {
        this.comboProgress = 1.0;
      }

      if (this.isDrifting) {
        this.driftClearedDuringHold += clearedNormal + clearedDeep;
      }

      if (clearedDeep > 0) {
        this.audio.playDeepDriftCleave();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.24);
        if (thermalPower === 0 && !this.isBoosting) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.032);
        }
      } else if (clearedNormal >= 2) {
        this.audio.playSnowChime(this.comboMultiplier, this.isDrifting);
      }
    }

    return { clearedNormal, clearedDeep, deepDrag };
  }

  private triggerCallout(text: string): void {
    this.calloutText = text;
    this.calloutTimer = 1.55;
    this.calloutKey++;
  }

  // ---------------------------------------------------------------------------
  // Particle Spawners
  // ---------------------------------------------------------------------------

  private spawnSpray(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    isSpark = false,
    isThermal = false
  ): void {
    const p = this.sprayPool[this.sprayCursor];
    this.sprayCursor = (this.sprayCursor + 1) % this.sprayPool.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = 0;
    p.maxLife = 0.38 + Math.random() * 0.28;
    p.scale = scale;
    p.isSpark = isSpark;

    if (isSpark) {
      this.sprayMesh.setColorAt(this.sprayCursor === 0 ? this.sprayPool.length - 1 : this.sprayCursor - 1, SPRAY_COLOR_DRIFT);
    } else if (isThermal) {
      this.sprayMesh.setColorAt(this.sprayCursor === 0 ? this.sprayPool.length - 1 : this.sprayCursor - 1, SPRAY_COLOR_THERMAL);
    } else {
      this.sprayMesh.setColorAt(this.sprayCursor === 0 ? this.sprayPool.length - 1 : this.sprayCursor - 1, SPRAY_COLOR_SNOW);
    }
    if (this.sprayMesh.instanceColor) {
      this.sprayMesh.instanceColor.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------------------
  // Main Simulation Tick
  // ---------------------------------------------------------------------------

  private stepSimulation(dt: number): void {
    this.elapsedTotal += dt;

    // Spin roof warning beacon continuously
    this.truckRig.beaconMesh.rotation.y += dt * 7.5;
    this.truckRig.beaconLight.intensity = 1.85 + Math.sin(this.elapsedTotal * 12) * 0.65;

    // Update atmospheric falling snow & chimney smoke in ALL phases (keeps title screen alive!)
    this.updateSnowfallAndSmoke(dt);
    this.updateSprayParticles(dt);
    this.updateSnowMeshTransitions(dt);

    if (this.calloutTimer > 0) {
      this.calloutTimer -= dt;
      if (this.calloutTimer <= 0) {
        this.calloutText = null;
      }
    }

    if (this.phase === 'title') {
      this.titleOrbitAngle += dt * 0.14;
      const dist = 34;
      const cx = Math.cos(this.titleOrbitAngle) * dist;
      const cz = Math.sin(this.titleOrbitAngle) * dist;
      this.camera.position.set(cx, 28, cz);
      this.camera.lookAt(0, 1.2, 0);
      this.updateCameraFrustum(31);
      return;
    }

    if (this.phase !== 'playing') {
      // Gentle isometric hold camera when paused / round complete / game over
      this.updateFollowCamera(dt);
      return;
    }

    // Brief 30-60ms hitstop freeze for weighty impacts & deep-drift cleaves
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateFollowCamera(dt);
      return;
    }

    // Countdown timer
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    const wholeSec = Math.ceil(this.timeLeft);
    if (wholeSec <= 10 && wholeSec > 0 && wholeSec < this.lastCountdownWhole) {
      this.lastCountdownWhole = wholeSec;
      this.audio.playCountdownTick(wholeSec <= 3);
    }

    // Read controls (keyboard + virtual touch input)
    let throttle = this.virtualInput.throttle;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle = 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle = -1;

    let steerInput = this.virtualInput.steer;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steerInput += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steerInput -= 1;
    steerInput = THREE.MathUtils.clamp(steerInput, -1, 1);

    const wantDrift = this.keys.has('Space') || this.virtualInput.drift;
    const wantBoost =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.virtualInput.boost;

    // Compute stats from upgrades
    const maxSpeed = 13.5 + this.upgrades.enginePower * 2.0;
    const accelRate = 24.0 + this.upgrades.enginePower * 4.2;
    const boostMult = 1.38 + this.upgrades.enginePower * 0.06;

    // Turbo boost gauge
    if (wantBoost && this.boostEnergy > 0.06 && Math.abs(throttle) > 0.1) {
      if (!this.isBoosting) {
        this.audio.playBoostSurge();
      }
      this.isBoosting = true;
      this.boostEnergy = Math.max(0, this.boostEnergy - dt * 0.44);
    } else {
      this.isBoosting = false;
      this.boostEnergy = Math.min(1, this.boostEnergy + dt * 0.16);
    }

    if (this.surgeTimer > 0) {
      this.surgeTimer = Math.max(0, this.surgeTimer - dt);
    }

    // Forward & right vectors in XZ plane (heading 0 -> forward is (0, -1))
    const fwdX = -Math.sin(this.truckHeading);
    const fwdZ = -Math.cos(this.truckHeading);
    const rightX = Math.cos(this.truckHeading);
    const rightZ = -Math.sin(this.truckHeading);

    let forwardVel = this.velX * fwdX + this.velZ * fwdZ;
    let lateralVel = this.velX * rightX + this.velZ * rightZ;

    const onIce = this.isInsideIce(this.truckPos.x, this.truckPos.z);

    // Clean-Drift state detection
    const wasDrifting = this.isDrifting;
    const speedMag = Math.hypot(this.velX, this.velZ);
    this.isDrifting = wantDrift && speedMag > 4.2 && (Math.abs(steerInput) > 0.05 || Math.abs(lateralVel) > 1.8);

    if (this.isDrifting) {
      this.driftHoldTime += dt;
    } else if (wasDrifting) {
      // Drift release turbo surge!
      if (this.driftHoldTime >= 0.65 && this.driftClearedDuringHold >= 4) {
        this.surgeTimer = 0.75;
        this.boostEnergy = Math.min(1, this.boostEnergy + 0.28);
        this.audio.playBoostSurge();
        this.triggerCallout('Drift Surge!');
      }
      this.driftHoldTime = 0;
      this.driftClearedDuringHold = 0;
    }

    // Steering responsiveness
    const turnDir = forwardVel >= -0.5 ? 1 : -1;
    const turnSpeedFactor = THREE.MathUtils.clamp(speedMag / 5.5, 0.35, 1.0);
    const driftTurnBoost = this.isDrifting ? 1.38 + this.upgrades.driftChains * 0.06 : 1.0;
    const turnRate = 2.65 * turnSpeedFactor * driftTurnBoost;
    this.truckHeading += steerInput * turnRate * turnDir * dt;

    // Recalculate basis after yaw step
    const nFwdX = -Math.sin(this.truckHeading);
    const nFwdZ = -Math.cos(this.truckHeading);
    const nRightX = Math.cos(this.truckHeading);
    const nRightZ = -Math.sin(this.truckHeading);

    forwardVel = this.velX * nFwdX + this.velZ * nFwdZ;
    lateralVel = this.velX * nRightX + this.velZ * nRightZ;

    // Acceleration / braking
    const activeMax =
      maxSpeed * (this.isBoosting ? boostMult : 1.0) * (this.surgeTimer > 0 ? 1.24 : 1.0);
    if (throttle > 0.05) {
      forwardVel += accelRate * throttle * (this.isBoosting ? 1.35 : 1.0) * dt;
    } else if (throttle < -0.05) {
      forwardVel += accelRate * 0.85 * throttle * dt;
    } else {
      // Natural snow rolling friction
      forwardVel = THREE.MathUtils.damp(forwardVel, 0, 3.8, dt);
    }

    forwardVel = THREE.MathUtils.clamp(forwardVel, -maxSpeed * 0.55, activeMax);

    // Lateral grip (clean drift vs normal grip vs ice)
    const chainGripBonus = this.upgrades.driftChains * 1.1;
    let lateralDamping = this.isDrifting ? 2.1 + chainGripBonus * 0.35 : 9.2 + chainGripBonus;
    if (onIce) {
      lateralDamping *= 0.38 + this.upgrades.driftChains * 0.14;
    }
    if (this.isDrifting && Math.abs(steerInput) > 0.1) {
      // Kick rear gently outward for wide sweeping snow plow drifts
      lateralVel += -steerInput * 6.4 * dt;
    }
    lateralVel = THREE.MathUtils.damp(lateralVel, 0, lateralDamping, dt);

    // Recombine world velocity
    this.velX = nFwdX * forwardVel + nRightX * lateralVel;
    this.velZ = nFwdZ * forwardVel + nRightZ * lateralVel;

    // Integrate position
    this.truckPos.x += this.velX * dt;
    this.truckPos.z += this.velZ * dt;

    // Resolve collisions against bounds, cottages, cars, lamps, snowmen
    this.resolveCollisions(dt);

    // Plow blade snow-clearing sweep!
    const bladeCenterDist = 2.18;
    const bladeHalfWidth = (2.6 + this.upgrades.bladeWidth * 0.6) * 0.5;
    const bladeX = this.truckPos.x + nFwdX * bladeCenterDist;
    const bladeZ = this.truckPos.z + nFwdZ * bladeCenterDist;

    let totalNormalFrame = 0;
    let totalDeepFrame = 0;
    let hitDeepDrag = false;

    // Sample 5 overlapping discs across the blade width for crisp continuous edge sweeps
    const samples = 5;
    const sampleRadius = 0.72 + this.upgrades.bladeWidth * 0.08;
    for (let s = 0; s < samples; s++) {
      const t = (s / (samples - 1)) * 2 - 1; // -1..1
      const sx = bladeX + nRightX * (t * bladeHalfWidth);
      const sz = bladeZ + nRightZ * (t * bladeHalfWidth);
      const res = this.clearSnowRadius(sx, sz, sampleRadius, true, false);
      totalNormalFrame += res.clearedNormal;
      totalDeepFrame += res.clearedDeep;
      if (res.deepDrag) hitDeepDrag = true;
    }

    // Rear Salt Spreader wake (catches stray missed pixels behind the truck!)
    if (this.upgrades.saltSpreader > 0 && speedMag > 1.8) {
      this.saltCooldown -= dt;
      if (this.saltCooldown <= 0) {
        this.saltCooldown = 0.06;
        const saltX = this.truckPos.x - nFwdX * 1.95;
        const saltZ = this.truckPos.z - nFwdZ * 1.95;
        const saltRadius = 0.85 + this.upgrades.saltSpreader * 0.35;
        const saltRes = this.clearSnowRadius(saltX, saltZ, saltRadius, true, true);
        totalNormalFrame += saltRes.clearedNormal;
      }
    }

    if (hitDeepDrag && this.upgrades.thermalEdge === 0) {
      this.velX *= 0.9;
      this.velZ *= 0.9;
    }

    // Emit snow spray plumes off the plow blade proportional to cleared snow
    const totalClearedFrame = totalNormalFrame + totalDeepFrame * 3;
    if (totalClearedFrame > 0) {
      const burstCount = Math.min(10, 2 + Math.ceil(totalClearedFrame * 1.1));
      const sideDir = steerInput >= 0 ? -1 : 1;
      for (let i = 0; i < burstCount; i++) {
        const across = (Math.random() * 2 - 1) * bladeHalfWidth;
        const px = bladeX + nRightX * across;
        const pz = bladeZ + nRightZ * across;
        const throwSpd = 3.2 + speedMag * 0.45 + Math.random() * 2.5;
        const vx = nRightX * sideDir * throwSpd + nFwdX * (speedMag * 0.25) + (Math.random() - 0.5) * 2.0;
        const vz = nRightZ * sideDir * throwSpd + nFwdZ * (speedMag * 0.25) + (Math.random() - 0.5) * 2.0;
        const vy = 2.6 + Math.random() * 3.4 + (totalDeepFrame > 0 ? 1.8 : 0);
        this.spawnSpray(
          px,
          0.35,
          pz,
          vx,
          vy,
          vz,
          0.75 + Math.random() * 0.85,
          false,
          this.upgrades.thermalEdge >= 2 && Math.random() < 0.28
        );
      }
    }

    // Drift golden snow arcs off rear wheels when cleanly drifting
    if (this.isDrifting && Math.random() < 0.85) {
      const side = Math.random() > 0.5 ? 0.95 : -0.95;
      const rx = this.truckPos.x - nFwdX * 1.15 + nRightX * side;
      const rz = this.truckPos.z - nFwdZ * 1.15 + nRightZ * side;
      this.spawnSpray(
        rx,
        0.22,
        rz,
        -this.velX * 0.25 + (Math.random() - 0.5) * 2.2,
        1.8 + Math.random() * 1.6,
        -this.velZ * 0.25 + (Math.random() - 0.5) * 2.2,
        0.65,
        true
      );
    }

    // Combo decay timer
    if (this.comboMultiplier > 1 || this.comboProgress > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboMultiplier = 1;
        this.comboProgress = 0;
        this.comboTimer = 0;
      }
    }

    // Update continuous Web Audio synthesizer
    const speedNorm = THREE.MathUtils.clamp(speedMag / 14, 0, 1.4);
    const snowIntensity = Math.min(1, totalClearedFrame / 4);
    this.audio.updateContinuous(
      true,
      speedNorm,
      snowIntensity,
      this.isDrifting,
      this.isBoosting || this.surgeTimer > 0,
      this.comboMultiplier
    );

    // Update vehicle visual suspension, wheel spin, steering & drift slip pose
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, steerInput * 0.45, 14, dt);
    this.wheelSpin += forwardVel * dt * 2.25;

    const targetSlip = this.isDrifting ? steerInput * 0.28 : THREE.MathUtils.clamp(-lateralVel * 0.03, -0.18, 0.18);
    this.visualSlipAngle = THREE.MathUtils.damp(this.visualSlipAngle, targetSlip, 10, dt);

    const targetRoll = THREE.MathUtils.clamp(steerInput * (speedMag / 14) * 0.14 + (this.isDrifting ? steerInput * 0.08 : 0), -0.22, 0.22);
    const targetPitch = THREE.MathUtils.clamp(-throttle * 0.055 - (this.isBoosting ? 0.04 : 0), -0.12, 0.1);
    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, 9, dt);
    this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 9, dt);
    this.squashY = THREE.MathUtils.damp(this.squashY, 1.0, 12, dt);

    this.truckRig.root.position.set(this.truckPos.x, 0, this.truckPos.z);
    this.truckRig.root.rotation.set(0, this.truckHeading + this.visualSlipAngle, 0);
    this.truckRig.bodyGroup.rotation.set(this.bodyPitch, 0, this.bodyRoll);
    this.truckRig.bodyGroup.scale.set(1 / Math.sqrt(this.squashY), this.squashY, 1 / Math.sqrt(this.squashY));

    this.truckRig.frontWheelPivots[0].rotation.y = this.steerAngle;
    this.truckRig.frontWheelPivots[1].rotation.y = this.steerAngle;
    for (const w of this.truckRig.wheelMeshes) {
      w.rotation.x = -this.wheelSpin;
    }

    // Smooth camera follow
    this.updateFollowCamera(dt);

    // Check round completion (99.4% cleared early victory OR time up)
    const clearedPct = (this.clearedSnowCells / this.totalSnowCells) * 100;
    if (clearedPct >= 99.4 || this.timeLeft <= 0) {
      this.finishRound(clearedPct);
    }
  }

  private resolveCollisions(dt: number): void {
    if (this.bumpCooldown > 0) this.bumpCooldown -= dt;

    const truckRadius = 1.28;
    const { minX, maxX, minZ, maxZ } = this.level.bounds;
    let bumpedHard = false;

    // Outer village snowbanks
    if (this.truckPos.x < minX + 1.5) {
      this.truckPos.x = minX + 1.5;
      if (this.velX < -3.5) bumpedHard = true;
      this.velX = Math.abs(this.velX) * 0.35;
    } else if (this.truckPos.x > maxX - 1.5) {
      this.truckPos.x = maxX - 1.5;
      if (this.velX > 3.5) bumpedHard = true;
      this.velX = -Math.abs(this.velX) * 0.35;
    }
    if (this.truckPos.z < minZ + 1.5) {
      this.truckPos.z = minZ + 1.5;
      if (this.velZ < -3.5) bumpedHard = true;
      this.velZ = Math.abs(this.velZ) * 0.35;
    } else if (this.truckPos.z > maxZ - 1.5) {
      this.truckPos.z = maxZ - 1.5;
      if (this.velZ > 3.5) bumpedHard = true;
      this.velZ = -Math.abs(this.velZ) * 0.35;
    }

    // Box colliders (cottages)
    for (const b of this.boxColliders) {
      const closestX = THREE.MathUtils.clamp(this.truckPos.x, b.minX, b.maxX);
      const closestZ = THREE.MathUtils.clamp(this.truckPos.z, b.minZ, b.maxZ);
      const dx = this.truckPos.x - closestX;
      const dz = this.truckPos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < truckRadius * truckRadius) {
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        const push = truckRadius - dist;
        this.truckPos.x += nx * push;
        this.truckPos.z += nz * push;

        const vn = this.velX * nx + this.velZ * nz;
        if (vn < 0) {
          if (vn < -4.2) bumpedHard = true;
          this.velX -= nx * vn * 1.4;
          this.velZ -= nz * vn * 1.4;
        }
      }
    }

    // Circle colliders (parked cars, lamps, pines, hydrants, snowmen)
    for (const c of this.circleColliders) {
      if (c.kind === 'snowman' && c.hit) continue;
      const dx = this.truckPos.x - c.x;
      const dz = this.truckPos.z - c.z;
      const minDist = truckRadius + c.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        if (c.kind === 'snowman') {
          // Playful snowman snow-burst bonus!
          c.hit = true;
          if (c.mesh) c.mesh.visible = false;
          this.roundScore += 150 * this.comboMultiplier;
          this.totalScore += 150 * this.comboMultiplier;
          this.audio.playDeepDriftCleave();
          this.triggerCallout('Frosty Bonus +150!');
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2;
            this.spawnSpray(
              c.x,
              0.9,
              c.z,
              Math.cos(a) * (3 + Math.random() * 3),
              3.5 + Math.random() * 3.5,
              Math.sin(a) * (3 + Math.random() * 3),
              1.1
            );
          }
          continue;
        }

        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        const push = minDist - dist;
        this.truckPos.x += nx * push;
        this.truckPos.z += nz * push;

        const vn = this.velX * nx + this.velZ * nz;
        if (vn < 0) {
          if (vn < -4.0) bumpedHard = true;
          this.velX -= nx * vn * 1.45;
          this.velZ -= nz * vn * 1.45;
        }
      }
    }

    if (bumpedHard && this.bumpCooldown <= 0) {
      this.bumpCooldown = 0.42;
      this.hitstopTimer = 0.045;
      this.shakeIntensity = 0.46;
      this.squashY = 0.84;
      this.audio.playBump(0.9);
      if (this.comboMultiplier > 1) {
        this.comboMultiplier = 1;
        this.comboProgress = 0;
        this.comboTimer = 0;
        this.triggerCallout('Combo Broken!');
      }
    }
  }

  private finishRound(clearedPct: number): void {
    const roundedPct = Math.min(100, Math.round(clearedPct * 10) / 10);
    const passed = roundedPct >= this.level.targetPercent;
    const stars: 0 | 1 | 2 | 3 = !passed
      ? 0
      : roundedPct >= 96
      ? 3
      : roundedPct >= 90
      ? 2
      : 1;

    const clearBonusCoins = Math.round(this.roundScore / 34) + (passed ? 65 + this.currentRound * 25 : 20);
    const timeBonusCoins = passed ? Math.round(this.timeLeft * 2.8) : 0;
    const totalCoinsEarned = clearBonusCoins + timeBonusCoins;
    this.coins += totalCoinsEarned;

    this.phase = passed ? 'roundComplete' : 'gameOver';
    this.keys.clear();
    this.audio.updateContinuous(false, 0, 0, false, false, 1);
    this.audio.playRoundEnd(passed);

    this.emitHud();
    this.callbacks.onRoundEnd({
      round: this.currentRound,
      levelName: this.level.name,
      clearedPercent: roundedPct,
      targetPercent: this.level.targetPercent,
      timeRemaining: Math.round(this.timeLeft * 10) / 10,
      stars,
      maxCombo: this.maxComboThisRound,
      roundScore: this.roundScore,
      timeBonusCoins,
      clearBonusCoins,
      totalCoinsEarned,
      passed,
    });
  }

  // ---------------------------------------------------------------------------
  // Visual Updates (Snow Mesh, Particles, Camera)
  // ---------------------------------------------------------------------------

  private updateSnowMeshTransitions(dt: number): void {
    if (!this.snowInstancedMesh) return;
    let dirty = false;

    for (let i = 0; i < this.snowCells.length; i++) {
      const c = this.snowCells[i];
      if (Math.abs(c.amount - c.targetAmount) > 0.008) {
        c.amount = THREE.MathUtils.damp(c.amount, c.targetAmount, 15, dt);
        if (c.amount < 0.015 && c.targetAmount === 0) {
          c.amount = 0;
        }
        _dummy.position.set(c.x, c.amount > 0 ? 0.02 : -2.0, c.z);
        _dummy.rotation.set(0, c.rotY, 0);
        const xz = c.scaleXZ * (0.45 + 0.55 * c.amount);
        _dummy.scale.set(xz, c.baseHeight * c.amount, xz);
        _dummy.updateMatrix();
        this.snowInstancedMesh.setMatrixAt(i, _dummy.matrix);
        dirty = true;
      }
    }

    if (dirty) {
      this.snowInstancedMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateSprayParticles(dt: number): void {
    let anyActive = false;
    for (let i = 0; i < this.sprayPool.length; i++) {
      const p = this.sprayPool[i];
      if (!p.active) continue;
      anyActive = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -10, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.sprayMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.vy -= 13.5 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.08, p.y + p.vy * dt);
      p.z += p.vz * dt;
      p.vx *= 0.96;
      p.vz *= 0.96;

      const t = 1 - p.life / p.maxLife;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.life * 6, p.life * 4, 0);
      _dummy.scale.setScalar(p.scale * t);
      _dummy.updateMatrix();
      this.sprayMesh.setMatrixAt(i, _dummy.matrix);
    }

    if (anyActive) {
      this.sprayMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateSnowfallAndSmoke(dt: number): void {
    // Atmospheric falling snow
    for (let i = 0; i < this.flakes.length; i++) {
      const f = this.flakes[i];
      f.y -= f.speed * dt;
      f.x += Math.sin(this.elapsedTotal * 1.1 + f.phase) * 0.9 * dt;
      f.z += Math.cos(this.elapsedTotal * 0.8 + f.phase) * 0.6 * dt;
      if (f.y < 0.2) {
        f.y = 22 + Math.random() * 6;
        f.x = this.camFocus.x + (Math.random() - 0.5) * 68;
        f.z = this.camFocus.z + (Math.random() - 0.5) * 68;
      }
      _dummy.position.set(f.x, f.y, f.z);
      _dummy.rotation.set(0, f.phase + this.elapsedTotal, 0);
      _dummy.scale.setScalar(f.scale);
      _dummy.updateMatrix();
      this.flakeMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.flakeMesh.instanceMatrix.needsUpdate = true;

    // Rising cozy chimney smoke puffs
    for (let i = 0; i < this.smokePool.length; i++) {
      const s = this.smokePool[i];
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.age = 0;
      }
      const prog = s.age / s.maxAge;
      const sx = s.originX + s.driftX * s.age + Math.sin(this.elapsedTotal * 1.5 + i) * 0.22 * prog;
      const sy = s.originY + s.age * 1.35;
      const sz = s.originZ + s.driftZ * s.age;
      const scale = Math.sin(prog * Math.PI) * (0.65 + prog * 1.35);

      _dummy.position.set(sx, sy, sz);
      _dummy.rotation.set(prog * 2, prog * 3, 0);
      _dummy.scale.setScalar(Math.max(0.001, scale));
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
  }

  private updateFollowCamera(dt: number): void {
    // Look ahead slightly in velocity direction for effortless corner visibility
    _v1.set(
      this.truckPos.x + this.velX * 0.22,
      0.5,
      this.truckPos.z + this.velZ * 0.22
    );
    this.camFocus.x = THREE.MathUtils.damp(this.camFocus.x, _v1.x, 5.5, dt);
    this.camFocus.y = THREE.MathUtils.damp(this.camFocus.y, _v1.y, 5.5, dt);
    this.camFocus.z = THREE.MathUtils.damp(this.camFocus.z, _v1.z, 5.5, dt);

    // Subtle zoom breathing during boost/drift
    const speedMag = Math.hypot(this.velX, this.velZ);
    const targetFrustum = 25.5 + Math.min(3.5, speedMag * 0.16) + (this.isBoosting ? 1.8 : 0);
    this.camFrustum = THREE.MathUtils.damp(this.camFrustum, targetFrustum, 4.0, dt);
    this.updateCameraFrustum(this.camFrustum);

    // Decaying camera shake
    this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 12, dt);
    const shakeX = this.shakeIntensity > 0.01 ? (Math.random() - 0.5) * this.shakeIntensity * 1.2 : 0;
    const shakeZ = this.shakeIntensity > 0.01 ? (Math.random() - 0.5) * this.shakeIntensity * 1.2 : 0;

    // Classic cozy isometric angle (+26, +28, +26)
    _v2.set(
      this.camFocus.x + 26 + shakeX,
      28,
      this.camFocus.z + 26 + shakeZ
    );
    this.camera.position.copy(_v2);
    this.camera.lookAt(this.camFocus);
  }

  private updateCameraFrustum(size: number): void {
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    const aspect = w / h;
    this.camera.left = (-size * aspect) / 2;
    this.camera.right = (size * aspect) / 2;
    this.camera.top = size / 2;
    this.camera.bottom = -size / 2;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------------------
  // Loop & Software-WebGL Pacing
  // ---------------------------------------------------------------------------

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.stepSimulation(dt);
    this.renderer.render(this.scene, this.camera);

    // Throttle HUD state snapshot updates to ~15Hz so React never stalls 60fps WebGL
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  };

  private emitHud(): void {
    const clearedPercent = Math.min(
      100,
      Math.round((this.clearedSnowCells / this.totalSnowCells) * 1000) / 10
    );
    const speedKmh = Math.round(Math.hypot(this.velX, this.velZ) * 3.2);
    const holdDur = this.getComboHoldDuration();

    this.callbacks.onHudUpdate({
      phase: this.phase,
      round: this.currentRound,
      levelName: this.level.name,
      levelSubtitle: this.level.subtitle,
      clearedPercent,
      targetPercent: this.level.targetPercent,
      timeLeft: this.timeLeft,
      timeLimit: this.level.timeLimit,
      score: this.totalScore,
      coins: this.coins,
      comboMultiplier: this.comboMultiplier,
      comboProgress: this.comboProgress,
      comboTimer: holdDur > 0 ? THREE.MathUtils.clamp(this.comboTimer / holdDur, 0, 1) : 0,
      isDrifting: this.isDrifting,
      boostEnergy: this.boostEnergy,
      isBoosting: this.isBoosting || this.surgeTimer > 0,
      speedKmh,
      calloutText: this.calloutText,
      calloutKey: this.calloutKey,
    });
  }

  // ---------------------------------------------------------------------------
  // Event Handlers & Disposal
  // ---------------------------------------------------------------------------

  private handleResize = (): void => {
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.renderer.setSize(w, h);
    this.updateCameraFrustum(this.phase === 'title' ? 31 : this.camFrustum);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (
      this.phase === 'playing' &&
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)
    ) {
      e.preventDefault();
    }
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private handleContextRestored = (): void => {
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.clearLevelGroup();
    this.textures.dispose();
    this.envRT.dispose();
    this.audio.dispose();

    this.sprayMesh.geometry.dispose();
    (this.sprayMesh.material as THREE.Material).dispose();
    this.smokeMesh.geometry.dispose();
    (this.smokeMesh.material as THREE.Material).dispose();
    this.flakeMesh.geometry.dispose();
    (this.flakeMesh.material as THREE.Material).dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
