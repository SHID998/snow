export type GamePhase = 'title' | 'playing' | 'paused' | 'roundComplete' | 'gameOver';

export type UpgradeKey = 'bladeWidth' | 'enginePower' | 'driftChains' | 'thermalEdge' | 'saltSpreader';

export interface UpgradeLevels {
  bladeWidth: number;   // 0..3 -> widens plow blade & clearing swath
  enginePower: number;  // 0..3 -> higher top speed, torque & boost thrust
  driftChains: number;  // 0..3 -> cleaner drift angle, faster combo gain & ice traction
  thermalEdge: number;  // 0..3 -> cleaves deep snowdrifts faster + warm heated blade edge
  saltSpreader: number; // 0..3 -> trails warm salt wake behind truck & extends combo window
}

export interface UpgradeDefinition {
  key: UpgradeKey;
  name: string;
  tagline: string;
  statLabel: string;
  costs: [number, number, number];
  statValues: [string, string, string, string];
}

export const UPGRADE_CATALOG: UpgradeDefinition[] = [
  {
    key: 'bladeWidth',
    name: 'Wide Wing Blade',
    tagline: 'Bolts steel wing extensions onto your front plow for wider single-pass sweeps.',
    statLabel: 'Blade Swath',
    costs: [140, 290, 520],
    statValues: ['2.6m', '3.2m', '3.8m', '4.4m'],
  },
  {
    key: 'enginePower',
    name: 'Turbo Diesel',
    tagline: 'Upgrades the block & turbocharger for punchy acceleration and faster boost.',
    statLabel: 'Top Speed',
    costs: [150, 310, 540],
    statValues: ['13.5 m/s', '15.5 m/s', '17.5 m/s', '19.5 m/s'],
  },
  {
    key: 'driftChains',
    name: 'Grip & Drift Chains',
    tagline: 'Steel tire chains stabilize clean drifts on ice and charge combo multipliers faster.',
    statLabel: 'Combo Charge',
    costs: [130, 270, 480],
    statValues: ['1.0x', '1.3x', '1.65x', '2.0x'],
  },
  {
    key: 'thermalEdge',
    name: 'Heated Thermal Edge',
    tagline: 'Heats the blade lip to melt heavy snowdrifts cleanly without losing speed.',
    statLabel: 'Drift Cleave',
    costs: [170, 340, 580],
    statValues: ['Standard', 'Warm', 'Hot', 'Blazing'],
  },
  {
    key: 'saltSpreader',
    name: 'Rear Salt Spreader',
    tagline: 'Scatters warm brine behind the truck to catch missed snow edges and hold combos longer.',
    statLabel: 'Combo Hold',
    costs: [160, 320, 560],
    statValues: ['2.6s', '3.3s', '4.0s', '4.8s'],
  },
];

export interface RoadRect {
  x: number;
  z: number;
  w: number;
  d: number;
  surface?: 'asphalt' | 'cobble';
}

export interface DriftZone {
  x: number;
  z: number;
  radius: number;
  depth?: number; // 1.3..2.0
}

export interface IceZone {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface CottagePlacement {
  x: number;
  z: number;
  rotY: number;
  variant: 0 | 1 | 2 | 3;
  scale?: number;
}

export interface PropPlacement {
  type: 'pine' | 'lamp' | 'car' | 'snowman' | 'hydrant';
  x: number;
  z: number;
  rotY?: number;
  scale?: number;
  colorIndex?: number;
}

export interface LevelDefinition {
  id: number;
  name: string;
  subtitle: string;
  timeLimit: number;
  targetPercent: number; // e.g. 85
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawn: { x: number; z: number; rotY: number };
  roads: RoadRect[];
  deepDrifts: DriftZone[];
  icePatches: IceZone[];
  cottages: CottagePlacement[];
  props: PropPlacement[];
}

export interface HudSnapshot {
  phase: GamePhase;
  round: number;
  levelName: string;
  levelSubtitle: string;
  clearedPercent: number;
  targetPercent: number;
  timeLeft: number;
  timeLimit: number;
  score: number;
  coins: number;
  comboMultiplier: number; // 1..8
  comboProgress: number;   // 0..1 progress to next multiplier
  comboTimer: number;      // 0..1 remaining decay time
  isDrifting: boolean;
  boostEnergy: number;     // 0..1
  isBoosting: boolean;
  speedKmh: number;
  calloutText: string | null;
  calloutKey: number;
}

export interface RoundSummary {
  round: number;
  levelName: string;
  clearedPercent: number;
  targetPercent: number;
  timeRemaining: number;
  stars: 0 | 1 | 2 | 3;
  maxCombo: number;
  roundScore: number;
  timeBonusCoins: number;
  clearBonusCoins: number;
  totalCoinsEarned: number;
  passed: boolean;
}

export interface PersistedProgress {
  bestScore: number;
  highestRound: number;
  coins: number;
  upgrades: UpgradeLevels;
  muted: boolean;
}

export const DEFAULT_UPGRADES: UpgradeLevels = {
  bladeWidth: 0,
  enginePower: 0,
  driftChains: 0,
  thermalEdge: 0,
  saltSpreader: 0,
};
