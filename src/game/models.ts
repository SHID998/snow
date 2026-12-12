import * as THREE from 'three';
import type { UpgradeLevels } from './types';
import type { ProceduralTextureSet } from './textures';

export interface PlowTruckRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  bladeGroup: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  thermalStrip: THREE.Mesh;
  saltSpreaderGroup: THREE.Group;
  beaconMesh: THREE.Mesh;
  beaconLight: THREE.PointLight;
  headlightLeft: THREE.Mesh;
  headlightRight: THREE.Mesh;
  frontWheelPivots: [THREE.Group, THREE.Group];
  wheelMeshes: THREE.Mesh[];
  chainMeshes: THREE.Mesh[];
  applyUpgrades: (upgrades: UpgradeLevels) => void;
}

/**
 * Creates a composite 12+ part Snow-Plow Truck pivoted at bottom-center (y = 0 at tire contact).
 * Faces -Z in local space (Three.js forward convention).
 */
export function createSnowPlowTruck(
  textures: ProceduralTextureSet,
  upgrades: UpgradeLevels
): PlowTruckRig {
  const root = new THREE.Group();

  // Soft contact shadow directly under the chassis
  const shadowGeo = new THREE.PlaneGeometry(3.2, 4.8);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  root.add(shadowPlane);

  // Materials with strong roughness/metalness contrast
  const redPaintMat = new THREE.MeshPhysicalMaterial({
    color: 0xc9382b,
    roughness: 0.24,
    metalness: 0.25,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });
  const darkChassisMat = new THREE.MeshStandardMaterial({
    color: 0x262c36,
    roughness: 0.72,
    metalness: 0.45,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    roughness: 0.16,
    metalness: 0.92,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x1e2228,
    roughness: 0.92,
    metalness: 0.05,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0xcfd6df,
    roughness: 0.3,
    metalness: 0.8,
  });
  const chainMat = new THREE.MeshStandardMaterial({
    color: 0xd8e0ea,
    roughness: 0.22,
    metalness: 0.9,
  });
  const windowGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x2a4058,
    emissive: 0xffb35c,
    emissiveIntensity: 0.48,
    roughness: 0.1,
    metalness: 0.15,
    clearcoat: 1.0,
  });
  const woodBedMat = new THREE.MeshStandardMaterial({
    color: 0x8f5b38,
    map: textures.woodSiding,
    roughness: 0.84,
    metalness: 0.04,
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xf6b93b,
    map: textures.brushedSteel,
    roughness: 0.34,
    metalness: 0.72,
  });
  const thermalMat = new THREE.MeshStandardMaterial({
    color: 0xff6b2b,
    emissive: 0xff5a1f,
    emissiveIntensity: 0.0,
    roughness: 0.3,
    metalness: 0.6,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff5d6,
    emissive: 0xffdf99,
    emissiveIntensity: 1.9,
    roughness: 0.15,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff3b2f,
    emissive: 0xe6291e,
    emissiveIntensity: 1.3,
    roughness: 0.2,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xffa822,
    emissive: 0xff9500,
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });

  // Wheels (4 chunky snow tires)
  const wheelRadius = 0.44;
  const wheelWidth = 0.34;
  const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 18);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.21, 0.21, wheelWidth + 0.04, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const chainGeo = new THREE.TorusGeometry(wheelRadius + 0.015, 0.032, 6, 14);
  chainGeo.rotateY(Math.PI / 2);

  const wheelPositions: [number, number, number, boolean][] = [
    [-0.92, wheelRadius, -0.95, true],
    [0.92, wheelRadius, -0.95, true],
    [-0.92, wheelRadius, 0.98, false],
    [0.92, wheelRadius, 0.98, false],
  ];

  const wheelMeshes: THREE.Mesh[] = [];
  const chainMeshes: THREE.Mesh[] = [];
  const frontPivots: THREE.Group[] = [];

  for (const [wx, wy, wz, isFront] of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(wheelGeo, rubberMat);
    tire.castShadow = true;
    tire.receiveShadow = true;
    const hub = new THREE.Mesh(hubGeo, hubMat);
    tire.add(hub);

    // Optional tire snow chains (shown when driftChains >= 1)
    const chain = new THREE.Mesh(chainGeo, chainMat);
    chain.visible = upgrades.driftChains > 0;
    tire.add(chain);
    chainMeshes.push(chain);

    pivot.add(tire);
    root.add(pivot);
    wheelMeshes.push(tire);
    if (isFront) frontPivots.push(pivot);
  }

  // Suspension body group (pitches & rolls independently of wheels)
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // 1. Primary chassis frame
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.34, 3.32), darkChassisMat);
  chassis.position.set(0, 0.56, 0.05);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyGroup.add(chassis);

  // 2. Front hood & engine block
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.56, 1.05), redPaintMat);
  hood.position.set(0, 0.98, -1.04);
  hood.castShadow = true;
  hood.receiveShadow = true;
  bodyGroup.add(hood);

  // Chrome radiator grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.36, 0.08), chromeMat);
  grille.position.set(0, 0.94, -1.58);
  bodyGroup.add(grille);

  // Front headlights
  const hlGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.08, 12);
  hlGeo.rotateX(Math.PI / 2);
  const headlightLeft = new THREE.Mesh(hlGeo, headlightMat);
  headlightLeft.position.set(-0.62, 0.98, -1.57);
  const headlightRight = new THREE.Mesh(hlGeo, headlightMat);
  headlightRight.position.set(0.62, 0.98, -1.57);
  bodyGroup.add(headlightLeft, headlightRight);

  // Subtle warm headlight spill beam on the snow ahead
  const beamGeo = new THREE.PlaneGeometry(2.6, 4.2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffebc2,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const headlightBeam = new THREE.Mesh(beamGeo, beamMat);
  headlightBeam.rotation.x = -Math.PI / 2;
  headlightBeam.position.set(0, 0.06, -3.9);
  bodyGroup.add(headlightBeam);

  // 3. Cozy Cab Cabin
  const cabLower = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.62, 1.18), redPaintMat);
  cabLower.position.set(0, 1.02, -0.02);
  cabLower.castShadow = true;
  cabLower.receiveShadow = true;
  bodyGroup.add(cabLower);

  const cabUpper = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.64, 1.06), redPaintMat);
  cabUpper.position.set(0, 1.62, 0.03);
  cabUpper.castShadow = true;
  cabUpper.receiveShadow = true;
  bodyGroup.add(cabUpper);

  // Windshield & side windows with warm cozy interior glow
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.44, 0.08), windowGlassMat);
  windshield.position.set(0, 1.63, -0.49);
  windshield.rotation.x = -0.1;
  bodyGroup.add(windshield);

  const sideWinGeo = new THREE.BoxGeometry(1.62, 0.4, 0.72);
  const sideWindows = new THREE.Mesh(sideWinGeo, windowGlassMat);
  sideWindows.position.set(0, 1.63, 0.04);
  bodyGroup.add(sideWindows);

  // Snow-dusted roof cap + visors
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(1.64, 0.11, 1.14),
    new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.9, metalness: 0.0 })
  );
  roofCap.position.set(0, 1.98, 0.03);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  // 4. Roof amber warning beacon + real point light
  const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.12, 12), darkChassisMat);
  beaconBase.position.set(0, 2.08, -0.14);
  bodyGroup.add(beaconBase);

  const beaconMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.22, 12), beaconMat);
  beaconMesh.position.set(0, 2.24, -0.14);
  bodyGroup.add(beaconMesh);

  const beaconLight = new THREE.PointLight(0xffa428, 2.2, 8.5, 1.8);
  beaconLight.position.set(0, 2.42, -0.14);
  bodyGroup.add(beaconLight);

  // Chrome vertical exhaust stack behind cab
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 1.38, 10), chromeMat);
  exhaust.position.set(0.84, 1.48, 0.56);
  exhaust.castShadow = true;
  bodyGroup.add(exhaust);

  // 5. Rear timber utility cargo bed with piled salt/sand
  const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 1.36), darkChassisMat);
  bedFloor.position.set(0, 0.78, 1.16);
  bedFloor.castShadow = true;
  bodyGroup.add(bedFloor);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.54, 1.32), woodBedMat);
  leftWall.position.set(-0.79, 1.12, 1.16);
  leftWall.castShadow = true;
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.54, 1.32), woodBedMat);
  rightWall.position.set(0.79, 1.12, 1.16);
  rightWall.castShadow = true;
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.54, 0.12), woodBedMat);
  rearWall.position.set(0, 1.12, 1.78);
  rearWall.castShadow = true;
  bodyGroup.add(leftWall, rightWall, rearWall);

  // Salt/sand mound in bed
  const saltMound = new THREE.Mesh(
    new THREE.ConeGeometry(0.68, 0.42, 7),
    new THREE.MeshStandardMaterial({ color: 0xe8ddc8, roughness: 0.95, metalness: 0.0 })
  );
  saltMound.position.set(0, 1.08, 1.15);
  saltMound.scale.set(1.0, 0.75, 1.1);
  bodyGroup.add(saltMound);

  // Taillights
  const tlGeo = new THREE.BoxGeometry(0.24, 0.14, 0.08);
  const tlLeft = new THREE.Mesh(tlGeo, taillightMat);
  tlLeft.position.set(-0.62, 0.78, 1.85);
  const tlRight = new THREE.Mesh(tlGeo, taillightMat);
  tlRight.position.set(0.62, 0.78, 1.85);
  bodyGroup.add(tlLeft, tlRight);

  // Rear Salt Spreader attachment (visible when saltSpreader >= 1)
  const saltSpreaderGroup = new THREE.Group();
  saltSpreaderGroup.position.set(0, 0.58, 1.96);
  const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.16, 0.46, 10), bladeMat);
  hopper.position.y = 0.24;
  const spinnerDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 12), chromeMat);
  spinnerDisc.position.y = -0.02;
  saltSpreaderGroup.add(hopper, spinnerDisc);
  saltSpreaderGroup.visible = upgrades.saltSpreader > 0;
  bodyGroup.add(saltSpreaderGroup);

  // 6. Front Curved Snowplow Blade (ExtrudeGeometry with curved scoop profile)
  const bladeGroup = new THREE.Group();
  bladeGroup.position.set(0, 0.44, -2.02);
  bodyGroup.add(bladeGroup);

  // Hydraulic mounting arms
  const armGeo = new THREE.BoxGeometry(0.14, 0.14, 0.72);
  const armL = new THREE.Mesh(armGeo, darkChassisMat);
  armL.position.set(-0.55, 0.04, 0.24);
  const armR = new THREE.Mesh(armGeo, darkChassisMat);
  armR.position.set(0.55, 0.04, 0.24);
  bladeGroup.add(armL, armR);

  // Curved scoop blade profile extruded horizontally
  const scoopShape = new THREE.Shape();
  scoopShape.moveTo(0, -0.34);
  scoopShape.quadraticCurveTo(-0.26, 0.02, -0.04, 0.46);
  scoopShape.lineTo(0.08, 0.46);
  scoopShape.quadraticCurveTo(-0.12, 0.04, 0.1, -0.34);
  scoopShape.closePath();

  const baseBladeWidth = 2.48;
  const mainBladeGeo = new THREE.ExtrudeGeometry(scoopShape, {
    depth: baseBladeWidth,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  mainBladeGeo.center();
  mainBladeGeo.rotateY(Math.PI / 2);

  const mainBlade = new THREE.Mesh(mainBladeGeo, bladeMat);
  mainBlade.castShadow = true;
  mainBlade.receiveShadow = true;
  bladeGroup.add(mainBlade);

  // Angled side wing extensions (scale up with bladeWidth upgrade!)
  const wingGeo = new THREE.BoxGeometry(0.56, 0.76, 0.12);
  const leftWing = new THREE.Mesh(wingGeo, bladeMat);
  leftWing.position.set(-1.38, 0.05, -0.08);
  leftWing.rotation.y = 0.28;
  leftWing.castShadow = true;

  const rightWing = new THREE.Mesh(wingGeo, bladeMat);
  rightWing.position.set(1.38, 0.05, -0.08);
  rightWing.rotation.y = -0.28;
  rightWing.castShadow = true;
  bladeGroup.add(leftWing, rightWing);

  // Heated Thermal Edge strip along lower cutting lip
  const thermalStrip = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.11, 0.16), thermalMat);
  thermalStrip.position.set(0, -0.32, -0.06);
  bladeGroup.add(thermalStrip);

  const applyUpgrades = (u: UpgradeLevels) => {
    const bladeScaleX = 1 + u.bladeWidth * 0.2;
    mainBlade.scale.set(bladeScaleX, 1, 1);
    leftWing.visible = u.bladeWidth >= 1;
    rightWing.visible = u.bladeWidth >= 1;
    const wingSpan = (baseBladeWidth * bladeScaleX) * 0.5 + 0.18;
    const wingScale = 0.75 + u.bladeWidth * 0.22;
    leftWing.position.x = -wingSpan;
    rightWing.position.x = wingSpan;
    leftWing.scale.set(wingScale, 1, 1);
    rightWing.scale.set(wingScale, 1, 1);

    // Thermal edge glow
    thermalStrip.scale.set(bladeScaleX + (u.bladeWidth >= 1 ? 0.22 : 0), 1, 1);
    thermalMat.emissiveIntensity = u.thermalEdge > 0 ? 0.8 + u.thermalEdge * 0.75 : 0.0;
    thermalStrip.visible = u.thermalEdge > 0;

    // Tire chains
    for (const c of chainMeshes) {
      c.visible = u.driftChains > 0;
    }

    // Salt spreader
    saltSpreaderGroup.visible = u.saltSpreader > 0;
  };

  applyUpgrades(upgrades);

  return {
    root,
    bodyGroup,
    bladeGroup,
    leftWing,
    rightWing,
    thermalStrip,
    saltSpreaderGroup,
    beaconMesh,
    beaconLight,
    headlightLeft,
    headlightRight,
    frontWheelPivots: [frontPivots[0], frontPivots[1]],
    wheelMeshes,
    chainMeshes,
    applyUpgrades,
  };
}

const COTTAGE_PALETTES = [
  { wall: 0xdccbb5, roof: 0x6f3c33, trim: 0x5c3e2e }, // Warm cream & terracotta
  { wall: 0x8ea3b0, roof: 0x3b4859, trim: 0x3b302b }, // Nordic slate blue
  { wall: 0xc26e53, roof: 0x483834, trim: 0xece3d5 }, // Cozy alpine brick-ochre
  { wall: 0x9aa88c, roof: 0x4a423a, trim: 0xe9e1d2 }, // Sage chalet
];

/**
 * Composite 8-part cozy snow-topped alpine cottage with glowing windows & chimney.
 * Pivots at bottom-center (y = 0). Returns chimney world-local top offset for smoke puffs.
 */
export function createCozyCottage(
  variant: 0 | 1 | 2 | 3,
  textures: ProceduralTextureSet
): { group: THREE.Group; chimneyTop: THREE.Vector3 } {
  const group = new THREE.Group();
  const pal = COTTAGE_PALETTES[variant];

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x676f7a, roughness: 0.92, metalness: 0.05 });
  const wallMat = new THREE.MeshStandardMaterial({
    color: pal.wall,
    map: textures.woodSiding,
    roughness: 0.85,
    metalness: 0.02,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: pal.roof, roughness: 0.78, metalness: 0.06 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fd, roughness: 0.88, metalness: 0.0 });
  const trimMat = new THREE.MeshStandardMaterial({ color: pal.trim, roughness: 0.72, metalness: 0.04 });
  const glowWindowMat = new THREE.MeshStandardMaterial({
    color: 0xffd27d,
    emissive: 0xffa638,
    emissiveIntensity: 1.55,
    roughness: 0.18,
    metalness: 0.1,
  });

  // 1. Stone foundation
  const foundation = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.55, 4.4), stoneMat);
  foundation.position.y = 0.275;
  foundation.castShadow = true;
  foundation.receiveShadow = true;
  group.add(foundation);

  // 2. Main house walls
  const walls = new THREE.Mesh(new THREE.BoxGeometry(4.9, 2.7, 4.1), wallMat);
  walls.position.y = 1.9;
  walls.castShadow = true;
  walls.receiveShadow = true;
  group.add(walls);

  // 3. Pitched gable roof (extruded triangle)
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-2.75, 0);
  gableShape.lineTo(2.75, 0);
  gableShape.lineTo(0, 2.05);
  gableShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(gableShape, {
    depth: 4.5,
    bevelEnabled: false,
  });
  roofGeo.translate(0, 0, -2.25);
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.position.y = 3.2;
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  group.add(roofMesh);

  // 4. Thick cozy snow blanket over both roof slopes
  const snowSlopeGeo = new THREE.BoxGeometry(3.45, 0.24, 4.66);
  const slopeL = new THREE.Mesh(snowSlopeGeo, snowMat);
  slopeL.position.set(-1.38, 4.32, 0);
  slopeL.rotation.z = 0.64;
  slopeL.receiveShadow = true;

  const slopeR = new THREE.Mesh(snowSlopeGeo, snowMat);
  slopeR.position.set(1.38, 4.32, 0);
  slopeR.rotation.z = -0.64;
  slopeR.receiveShadow = true;
  group.add(slopeL, slopeR);

  // 5. Brick chimney with snow rim
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 1.55, 0.68),
    new THREE.MeshStandardMaterial({ color: 0x7c463c, roughness: 0.9 })
  );
  chimney.position.set(1.3, 4.65, -0.8);
  chimney.castShadow = true;
  group.add(chimney);

  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.14, 0.82), snowMat);
  chimneyCap.position.set(1.3, 5.45, -0.8);
  group.add(chimneyCap);

  // 6. Front timber door & cozy porch overhang
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.65, 0.12), trimMat);
  door.position.set(0, 1.38, 2.08);
  group.add(door);

  const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 0.9), snowMat);
  porchRoof.position.set(0, 2.34, 2.45);
  porchRoof.rotation.x = 0.18;
  group.add(porchRoof);

  // 7. Glowing warm windows on front, back, and sides
  const winGeo = new THREE.BoxGeometry(0.86, 0.92, 0.12);
  const frameGeo = new THREE.BoxGeometry(1.02, 1.08, 0.08);

  const winCoords: [number, number, number, number][] = [
    [-1.45, 2.05, 2.06, 0],
    [1.45, 2.05, 2.06, 0],
    [-1.45, 2.05, -2.06, 0],
    [1.45, 2.05, -2.06, 0],
    [-2.46, 2.05, 0.65, Math.PI / 2],
    [-2.46, 2.05, -0.85, Math.PI / 2],
    [2.46, 2.05, 0.65, Math.PI / 2],
    [2.46, 2.05, -0.85, Math.PI / 2],
  ];

  for (const [wx, wy, wz, rot] of winCoords) {
    const f = new THREE.Mesh(frameGeo, trimMat);
    f.position.set(wx, wy, wz);
    f.rotation.y = rot;
    const g = new THREE.Mesh(winGeo, glowWindowMat);
    g.position.set(wx, wy, wz);
    g.rotation.y = rot;
    group.add(f, g);
  }

  return { group, chimneyTop: new THREE.Vector3(1.3, 5.65, -0.8) };
}

/**
 * Composite snow-dusted evergreen pine tree (trunk + 4 tiered frosted boughs).
 */
export function createPineTree(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x563d2c, roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x264c40, roughness: 0.84 });
  const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xedf4fc, roughness: 0.88 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 1.0, 7), trunkMat);
  trunk.position.y = 0.5;
  trunk.castShadow = true;
  group.add(trunk);

  const tiers = [
    { y: 1.35, r: 1.35, h: 1.4 },
    { y: 2.2, r: 1.05, h: 1.3 },
    { y: 2.95, r: 0.74, h: 1.15 },
    { y: 3.58, r: 0.44, h: 0.9 },
  ];

  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 7), leafMat);
    cone.position.y = t.y;
    cone.castShadow = true;
    cone.receiveShadow = true;
    group.add(cone);

    const frost = new THREE.Mesh(new THREE.ConeGeometry(t.r * 0.76, t.h * 0.56, 7), snowCapMat);
    frost.position.y = t.y + t.h * 0.24;
    frost.receiveShadow = true;
    group.add(frost);
  }

  group.scale.setScalar(scale);
  return group;
}

/**
 * Warm vintage cast-iron village streetlamp with glowing amber lantern.
 */
export function createStreetLamp(): THREE.Group {
  const group = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x2b323d, roughness: 0.45, metalness: 0.78 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffdf99,
    emissive: 0xffa833,
    emissiveIntensity: 2.1,
    roughness: 0.15,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.45, 8), ironMat);
  base.position.y = 0.225;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 3.6, 8), ironMat);
  pole.position.y = 2.0;
  pole.castShadow = true;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.08, 0.08), ironMat);
  arm.position.set(0.28, 3.72, 0);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.2, 6), ironMat);
  cap.position.set(0.54, 3.66, 0);
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.32, 6), bulbMat);
  lantern.position.set(0.54, 3.44, 0);

  // Warm ground glow pool (cheap additive decal instead of expensive per-lamp PointLight)
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 18),
    new THREE.MeshBasicMaterial({
      color: 0xffbf66,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0.54, 0.05, 0);

  group.add(base, pole, arm, cap, lantern, pool);
  return group;
}

const CAR_COLORS = [0x3b6588, 0x4b745d, 0x8c564b, 0x5f5b78, 0xc28a3d];

/**
 * Parked winter town car dusted with snow (obstacle along street curbs).
 */
export function createParkedCar(colorIndex = 0, textures: ProceduralTextureSet): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: CAR_COLORS[colorIndex % CAR_COLORS.length],
    roughness: 0.28,
    metalness: 0.25,
    clearcoat: 0.7,
  });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x263547, roughness: 0.15, metalness: 0.4 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.92 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf0f6fc, roughness: 0.9 });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 3.6),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.56, 3.0), bodyMat);
  lower.position.y = 0.54;
  lower.castShadow = true;
  lower.receiveShadow = true;

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.52, 1.54), bodyMat);
  cabin.position.set(0, 1.02, 0.08);
  cabin.castShadow = true;

  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.34, 1.38), glassMat);
  glass.position.set(0, 1.03, 0.08);

  const roofSnow = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.16, 1.44), snowMat);
  roofSnow.position.set(0, 1.33, 0.08);

  const hoodSnow = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.12, 0.72), snowMat);
  hoodSnow.position.set(0, 0.86, -1.04);

  const wGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
  wGeo.rotateZ(Math.PI / 2);
  const wCoords: [number, number][] = [
    [-0.76, -0.94],
    [0.76, -0.94],
    [-0.76, 0.94],
    [0.76, 0.94],
  ];
  for (const [wx, wz] of wCoords) {
    const w = new THREE.Mesh(wGeo, tireMat);
    w.position.set(wx, 0.32, wz);
    group.add(w);
  }

  group.add(lower, cabin, glass, roofSnow, hoodSnow);
  return group;
}

/**
 * Cheerful village snowman with scarf, carrot nose & top hat.
 */
export function createSnowman(): THREE.Group {
  const group = new THREE.Group();
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fd, roughness: 0.88 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0xc93b2e, roughness: 0.82 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x262a32, roughness: 0.7 });
  const carrotMat = new THREE.MeshStandardMaterial({ color: 0xe67225, roughness: 0.65 });

  const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 10), snowMat);
  b1.position.y = 0.48;
  b1.castShadow = true;
  const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), snowMat);
  b2.position.y = 1.12;
  b2.castShadow = true;
  const b3 = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 10), snowMat);
  b3.position.y = 1.62;
  b3.castShadow = true;

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 6, 12), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.38;

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 7), carrotMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.62, 0.32);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 10), hatMat);
  brim.position.y = 1.86;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.34, 10), hatMat);
  top.position.y = 2.04;

  group.add(b1, b2, b3, scarf, nose, brim, top);
  return group;
}

/**
 * Red cast-iron fire hydrant on sidewalk corners.
 */
export function createHydrant(): THREE.Group {
  const group = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc63228, roughness: 0.36, metalness: 0.4 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xd0d8e0, roughness: 0.3, metalness: 0.78 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.78, 10), redMat);
  body.position.y = 0.39;
  body.castShadow = true;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), redMat);
  cap.position.y = 0.78;
  const nozzles = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.48, 8), metalMat);
  nozzles.rotation.z = Math.PI / 2;
  nozzles.position.y = 0.56;
  const snowHat = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xf4f8fd, roughness: 0.9 })
  );
  snowHat.scale.set(1.1, 0.45, 1.1);
  snowHat.position.y = 0.94;

  group.add(body, cap, nozzles, snowHat);
  return group;
}
