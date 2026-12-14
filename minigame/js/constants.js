export const GAME_STATES = {
  TITLE: 'title',
  PLAYING: 'playing',
  PAUSED: 'paused',
  GAMEOVER: 'gameover',
};

export const TUTORIAL_HINT = '按住飞机，拖向同色跑道入口';

export const PALETTE = {
  oceanDeep: '#0B5E86',
  oceanMid: '#1282A8',
  oceanLight: '#1DA6C8',
  reefOuter: '#35C8D4',
  reefInner: '#7DE9DF',
  sandLight: '#F6E4BA',
  sandWarm: '#E7C88B',
  grassBase: '#57B86C',
  grassBright: '#6CCA7B',
  grassShadow: '#3F9854',
  apron: '#CBD5E1',
  apronDark: '#94A3B8',
  asphalt: '#2A3342',
  asphaltEdge: '#475569',
  terminalRoof: '#F8FAFC',
  terminalAccent: '#0EA5E9',
  white: '#FFFFFF',
  ink: '#0F172A',
  inkMuted: '#475569',
  safe: '#22C55E',
  warning: '#F59E0B',
  danger: '#EF4444',
  blue: '#38BDF8',
  blueDark: '#0284C7',
  amber: '#FB923C',
  amberDark: '#EA580C',
  green: '#34D399',
  greenDark: '#059669',
  rainbow: ['#FF5E7E', '#FF9F43', '#FECA57', '#2ECC71', '#38BDF8', '#A855F7'],
};

/**
 * Aircraft class definitions.
 * Speeds are expressed relative to reference portrait width 390.
 */
export const AIRCRAFT_TYPES = {
  airliner: {
    id: 'airliner',
    name: '海岛客机',
    color: PALETTE.blue,
    darkColor: PALETTE.blueDark,
    runwayId: 'blue',
    speedFactor: 1.0,
    turnRate: 1.42, // Graceful wide turn radius (~34px)
    radiusFactor: 1.0,
    score: 1,
    unlockScore: 0,
    anyAngleLanding: false,
  },
  prop: {
    id: 'prop',
    name: '轻型螺旋桨机',
    color: PALETTE.amber,
    darkColor: PALETTE.amberDark,
    runwayId: 'amber',
    speedFactor: 1.16,
    turnRate: 1.98, // Nimble commuter radius (~28px)
    radiusFactor: 0.88,
    score: 1,
    unlockScore: 3,
    anyAngleLanding: false,
  },
  heli: {
    id: 'heli',
    name: '救援直升机',
    color: PALETTE.green,
    darkColor: PALETTE.greenDark,
    runwayId: 'heli',
    speedFactor: 0.80,
    turnRate: 2.35, // Tight agile heli radius (~16px)
    radiusFactor: 0.84,
    score: 2,
    unlockScore: 6,
    anyAngleLanding: true,
  },
  rainbow: {
    id: 'rainbow',
    name: '彩虹 VIP 专机',
    color: '#F472B6',
    darkColor: '#DB2777',
    runwayId: 'any_runway', // Can land on either fixed-wing runway
    speedFactor: 1.48,
    turnRate: 2.10, // Fast sweeping jet radius (~34px)
    radiusFactor: 0.96,
    score: 3,
    unlockScore: 5,
    anyAngleLanding: false,
  },
};

export const GAME_CONFIG = {
  maxLost: 5,
  comboWindowSec: 8.5,
  maxCombo: 5,
  baseSpawnIntervalSec: 4.9,
  minSpawnIntervalSec: 2.35,
  spawnWarningSec: 2.1,
  lowFuelDurationSec: 28,
  lowFuelBonus: 2,
  // Unified weather system config
  weatherUnlockScore: 6,
  weatherInitialDelaySec: 5.5,
  weatherCooldownSec: 13.5,
  // 1) Strong wind corridor
  windUnlockScore: 6,
  windWarningSec: 2.2,
  windEventDurationSec: 18,
  windTailwindMaxBoost: 0.5,
  windHeadwindMaxSlow: 0.44,
  // 2) Thunderstorm cell (avoidance hazard)
  stormUnlockScore: 10,
  stormWarningSec: 2.6,
  stormEventDurationSec: 16,
  stormStrikeSec: 1.72,
};
