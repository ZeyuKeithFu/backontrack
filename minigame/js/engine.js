import { AIRCRAFT_TYPES, GAME_CONFIG, GAME_STATES, ONBOARDING_TIPS, PALETTE } from './constants.js';
import {
  beginAircraftLanding,
  checkRunwayLanding,
  createAircraft,
  updateAircraftMotion,
} from './aircraft.js';

/**
 * Core gameplay simulation engine:
 * manages game state, spawning, combo scoring, collision & near-miss warnings,
 * low-fuel emergencies, weather events, particles, floating popups, and ambient title demo.
 */
export function createGameEngine({ platform, world, audio, controls, tutorial = null }) {
  let state = GAME_STATES.TITLE;
  let time = 0;

  let score = 0;
  let bestScore = platform.getStorage('bestScore', 0);
  let feedbackCooldown = 0;
  let isNewBest = false;
  let lost = 0;
  let landedCount = 0;
  let rainbowLandedCount = 0;
  let combo = 0;
  let maxCombo = 0;
  let comboTimer = 0;

  let gameOverReason = ''; // 'crash' | 'lost'
  let gameOverTitle = '';
  let gameOverSub = '';

  let aircrafts = [];
  let pendingSpawns = [];
  let warningPairs = [];
  let particles = [];
  let skidMarks = [];
  let popups = [];

  let spawnTimer = 0.8;
  let spawnInterval = GAME_CONFIG.baseSpawnIntervalSec;
  let weatherTimer = 28;
  let shakeTimer = 0;
  let shakeIntensity = 0;
  let toastText = '';
  let toastTimer = 0;

  // Ambient title-screen airplanes so start screen feels alive
  let ambientSpawnTimer = 0.6;

  function showToast(text, duration = 1.6) {
    toastText = text;
    toastTimer = duration;
  }

  function handleControlFeedback(kind, runway, ac) {
    if (state !== GAME_STATES.PLAYING) return;
    if (tutorial && tutorial.isBlocking) return;
    if (feedbackCooldown > 0 || score >= 8) return;

    if (kind === 'wrongColor') {
      if (ac) {
        world.getMatchingRunways(ac.type).forEach((r) => {
          r.pulseBoost = 1.0;
        });
      }
      showToast(ONBOARDING_TIPS.wrongColor, 1.4);
      feedbackCooldown = 6.0;
    }
  }

  if (controls && typeof controls.setFeedbackHandler === 'function') {
    controls.setFeedbackHandler(handleControlFeedback);
  }

  function addPopup(x, y, text, color = '#FFFFFF', subText = '', fontSize = 16) {
    const s = world.scale;
    let px = x;
    let py = y;

    // Stagger nearby active popups so rapid consecutive combo landings never smear together
    for (let pass = 0; pass < 4; pass++) {
      let overlap = false;
      for (let i = 0; i < popups.length; i++) {
        const other = popups[i];
        if (Math.abs(other.x - px) < 42 * s && Math.abs(other.y - py) < 26 * s) {
          py -= 26 * s;
          px += (pass % 2 === 0 ? 1 : -1) * 14 * s;
          overlap = true;
          break;
        }
      }
      if (!overlap) break;
    }

    px = Math.max(44 * s, Math.min(world.width - 44 * s, px));
    py = Math.max(platform.safeTop + 56 * s, Math.min(world.height - 40 * s, py));

    popups.push({
      x: px,
      y: py,
      vy: -26 * s,
      text,
      subText,
      color,
      fontSize,
      life: 1.25,
      maxLife: 1.25,
    });
  }

  function spawnTouchdownBurst(x, y, color, isRainbow) {
    const count = isRainbow ? 18 : 10;
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = (22 + Math.random() * 48) * world.scale;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: (2.6 + Math.random() * 3.0) * world.scale,
        color: isRainbow
          ? PALETTE.rainbow[i % PALETTE.rainbow.length]
          : i % 2 === 0
          ? '#FFFFFF'
          : color,
        life: 0.38 + Math.random() * 0.24,
        maxLife: 0.62,
      });
    }
  }

  function spawnWheelTouchdownPuff(ac) {
    const s = world.scale;
    const vs = ac.visualScale || 0.66;
    if (ac.type === 'heli') {
      // Subtle circular rotor downwash wisps as skids kiss the 'H' pad
      const count = 8;
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const rOff = 7 * s * vs;
        const spd = (15 + Math.random() * 14) * s;
        particles.push({
          x: ac.x + Math.cos(a) * rOff,
          y: ac.y + Math.sin(a) * rOff,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: (2.0 + Math.random() * 1.8) * s,
          color: i % 2 === 0 ? '#F1F5F9' : '#CCFBF1',
          life: 0.28 + Math.random() * 0.14,
          maxLife: 0.42,
        });
      }
      return;
    }

    // Crisp dual main-gear tire smoke puffs slightly behind wings on wheel contact
    const dirX = Math.cos(ac.angle);
    const dirY = Math.sin(ac.angle);
    const rightX = -dirY;
    const rightY = dirX;
    const sides = [-1, 1];
    // Subtle twin dark rubber touchdown skid marks left briefly on runway asphalt
    skidMarks.push({
      x: ac.x - dirX * 3.0 * s * vs,
      y: ac.y - dirY * 3.0 * s * vs,
      angle: ac.angle,
      halfTrack: 5.4 * s * vs,
      len: 12 * s * vs,
      life: 3.6,
      maxLife: 3.6,
    });
    if (skidMarks.length > 12) {
      skidMarks.shift();
    }

    for (let si = 0; si < sides.length; si++) {
      const side = sides[si];
      const gx = ac.x - dirX * 3.5 * s * vs + rightX * side * 5.6 * s * vs;
      const gy = ac.y - dirY * 3.5 * s * vs + rightY * side * 5.6 * s * vs;
      for (let k = 0; k < 4; k++) {
        const backSpd = (10 + Math.random() * 18) * s;
        const outSpd = side * (7 + Math.random() * 12) * s;
        particles.push({
          x: gx + (Math.random() - 0.5) * 2 * s,
          y: gy + (Math.random() - 0.5) * 2 * s,
          vx: -dirX * backSpd + rightX * outSpd,
          vy: -dirY * backSpd + rightY * outSpd,
          size: (2.6 + Math.random() * 2.2) * s,
          color: k % 2 === 0 ? '#FFFFFF' : '#E2E8F0',
          life: 0.36 + Math.random() * 0.18,
          maxLife: 0.54,
        });
      }
    }
  }

  function spawnCrashExplosion(x, y) {
    const fireCols = ['#FFFBEB', '#FDE047', '#FB923C', '#EF4444', '#64748B'];
    for (let i = 0; i < 42; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (18 + Math.random() * 115) * world.scale;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: (4 + Math.random() * 8) * world.scale,
        color: fireCols[i % fireCols.length],
        life: 0.55 + Math.random() * 0.65,
        maxLife: 1.2,
      });
    }
    shakeTimer = 0.55;
    shakeIntensity = 9 * world.scale;
  }

  function spawnLightningCrashExplosion(x, y) {
    const boltCols = ['#FFFFFF', '#E9D5FF', '#C084FC', '#FDE047', '#EF4444'];
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (24 + Math.random() * 128) * world.scale;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: (3.5 + Math.random() * 7.5) * world.scale,
        color: boltCols[i % boltCols.length],
        life: 0.5 + Math.random() * 0.65,
        maxLife: 1.15,
      });
    }
    if (world.triggerStormStrikeFlash) {
      world.triggerStormStrikeFlash();
    }
    shakeTimer = 0.58;
    shakeIntensity = 10 * world.scale;
  }

  function pickNextAircraftType() {
    // Progressive unlock so first 2 landings are super easy to learn
    const candidates = [{ type: 'airliner', weight: 52 }];
    if (score >= AIRCRAFT_TYPES.prop.unlockScore) {
      candidates.push({ type: 'prop', weight: 32 });
    }
    if (score >= AIRCRAFT_TYPES.heli.unlockScore) {
      candidates.push({ type: 'heli', weight: 20 });
    }
    if (score >= AIRCRAFT_TYPES.rainbow.unlockScore) {
      candidates.push({ type: 'rainbow', weight: 12 });
    }
    const total = candidates.reduce((sum, c) => sum + c.weight, 0);
    let r = Math.random() * total;
    for (let i = 0; i < candidates.length; i++) {
      r -= candidates[i].weight;
      if (r <= 0) return candidates[i].type;
    }
    return 'airliner';
  }

  function getUnlockedTypesSet() {
    const set = new Set(['airliner']);
    if (score >= AIRCRAFT_TYPES.prop.unlockScore) set.add('prop');
    if (score >= AIRCRAFT_TYPES.heli.unlockScore) set.add('heli');
    if (score >= AIRCRAFT_TYPES.rainbow.unlockScore) set.add('rainbow');
    return set;
  }

  function computeSafeSpawnPoint() {
    const w = world.width;
    const h = world.height;
    const topMargin = platform.safeTop + 72;
    const bottomMargin = platform.safeBottom + 48;

    for (let attempt = 0; attempt < 16; attempt++) {
      // Pick one of 4 screen edges
      const edgeRoll = Math.random();
      let x = 0;
      let y = 0;
      if (edgeRoll < 0.28) {
        // Top edge
        x = w * (0.14 + Math.random() * 0.72);
        y = -14;
      } else if (edgeRoll < 0.54) {
        // Left edge
        x = -14;
        y = topMargin + Math.random() * Math.max(80, h - topMargin - bottomMargin);
      } else if (edgeRoll < 0.80) {
        // Right edge
        x = w + 14;
        y = topMargin + Math.random() * Math.max(80, h - topMargin - bottomMargin);
      } else {
        // Bottom edge
        x = w * (0.16 + Math.random() * 0.68);
        y = h + 14;
      }

      // Check clearance from existing aircraft and pending spawns
      const minClear = 78 * world.scale;
      let clear = true;
      for (let i = 0; i < aircrafts.length; i++) {
        if (Math.hypot(aircrafts[i].x - x, aircrafts[i].y - y) < minClear) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      for (let i = 0; i < pendingSpawns.length; i++) {
        if (Math.hypot(pendingSpawns[i].x - x, pendingSpawns[i].y - y) < minClear) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;

      // Aim inward toward a slightly randomized target around screen center
      const tx = w * (0.34 + Math.random() * 0.32);
      const ty = h * (0.34 + Math.random() * 0.32);
      const angle = Math.atan2(ty - y, tx - x);
      return { x, y, angle };
    }

    // Fallback top-left
    return {
      x: w * 0.25,
      y: -14,
      angle: Math.PI * 0.42,
    };
  }

  function queueNextSpawn(forcedType = null) {
    const type = forcedType || pickNextAircraftType();
    const spec = AIRCRAFT_TYPES[type];
    const pt = computeSafeSpawnPoint();
    const lowFuel =
      type !== 'rainbow' && score >= 8 && Math.random() < 0.17;

    pendingSpawns.push({
      type,
      spec,
      x: pt.x,
      y: pt.y,
      angle: pt.angle,
      lowFuel,
      timer: GAME_CONFIG.spawnWarningSec,
      duration: GAME_CONFIG.spawnWarningSec,
    });
  }

  function spawnAmbientPlane() {
    if (aircrafts.length >= 3) return;
    const types = ['airliner', 'prop', 'heli'];
    const type = types[Math.floor(Math.random() * types.length)];
    const pt = computeSafeSpawnPoint();
    const ac = createAircraft({
      type,
      x: pt.x,
      y: pt.y,
      angle: pt.angle,
      scale: world.scale,
      ambient: true,
    });
    aircrafts.push(ac);
  }

  function startNewGame(options = {}) {
    state = GAME_STATES.PLAYING;
    score = 0;
    isNewBest = false;
    lost = 0;
    landedCount = 0;
    rainbowLandedCount = 0;
    combo = 0;
    maxCombo = 0;
    comboTimer = 0;
    gameOverReason = '';
    feedbackCooldown = 0;
    toastText = '';
    toastTimer = 0;
    aircrafts = [];
    pendingSpawns = [];
    warningPairs = [];
    particles = [];
    skidMarks = [];
    popups = [];
    world.resetWeather();
    controls.clearActiveInteractions(aircrafts);
    if (tutorial) tutorial.reset();

    spawnInterval = GAME_CONFIG.baseSpawnIntervalSec;
    weatherTimer = GAME_CONFIG.weatherInitialDelaySec;

    const shouldRunTutorial =
      !!tutorial &&
      (options.forceTutorial === true || (!options.skipTutorial && !tutorial.isCompleted()));

    if (shouldRunTutorial) {
      // Single-step spotlight onboarding: freeze 1 blue airliner in lower-right ocean until locked
      const firstAc = createAircraft({
        type: 'airliner',
        x: world.width * 0.75,
        y: world.height * 0.75,
        angle: Math.PI * 0.94,
        scale: world.scale,
      });
      firstAc.hasEnteredScreen = true;
      aircrafts.push(firstAc);
      tutorial.start(firstAc);
      // Gentle lead-in after tutorial completes so player sees their first plane land cleanly
      spawnTimer = 2.4;
    } else {
      // Spawn first calm blue airliner right away so action starts in <1s
      spawnTimer = 2.6;
      const firstX = world.width * 0.22;
      const firstY = platform.safeTop + 88;
      const firstAc = createAircraft({
        type: 'airliner',
        x: firstX,
        y: firstY,
        angle: Math.PI * 0.34,
        scale: world.scale,
      });
      firstAc.hasEnteredScreen = true;
      aircrafts.push(firstAc);
      queueNextSpawn('airliner');
    }

    audio.setBgmPaused(false);
    audio.play('ui');
  }

  function startTutorialGame() {
    startNewGame({ forceTutorial: true });
  }

  function returnToTitle() {
    state = GAME_STATES.TITLE;
    aircrafts = [];
    pendingSpawns = [];
    warningPairs = [];
    particles = [];
    skidMarks = [];
    popups = [];
    toastText = '';
    toastTimer = 0;
    world.resetWeather();
    controls.clearActiveInteractions(aircrafts);
    if (tutorial) tutorial.reset();
    ambientSpawnTimer = 0.2;
    audio.setBgmPaused(false);
    audio.play('ui');
  }

  function togglePause() {
    if (state === GAME_STATES.PLAYING) {
      state = GAME_STATES.PAUSED;
      controls.clearActiveInteractions(aircrafts);
      audio.setBgmPaused(true);
      audio.play('ui');
    } else if (state === GAME_STATES.PAUSED) {
      state = GAME_STATES.PLAYING;
      audio.setBgmPaused(false);
      audio.play('ui');
    }
  }

  function pauseIfPlaying() {
    if (state === GAME_STATES.PLAYING) {
      state = GAME_STATES.PAUSED;
      controls.clearActiveInteractions(aircrafts);
      audio.setBgmPaused(true);
    }
  }

  function triggerGameOver(reason) {
    state = GAME_STATES.GAMEOVER;
    gameOverReason = reason;
    controls.clearActiveInteractions(aircrafts);
    if (tutorial) tutorial.reset();

    if (score > bestScore) {
      bestScore = score;
      isNewBest = true;
      platform.setStorage('bestScore', bestScore);
      platform.submitCloudScore(bestScore);
    }

    if (reason === 'crash') {
      gameOverTitle = '空中相撞';
      gameOverSub = '航班间距过近，发生碰撞';
      audio.play('crash', { volume: 0.72 });
      platform.vibrate('crash');
    } else if (reason === 'storm') {
      gameOverTitle = '遭遇雷击';
      gameOverSub = '航班在雷暴区停留过久';
      audio.play('crash', { volume: 0.74 });
      platform.vibrate('crash');
    } else {
      gameOverTitle = '失联过多';
      gameOverSub = `累计 ${GAME_CONFIG.maxLost} 架航班失去信号`;
      audio.play('lost', { volume: 0.85 });
      platform.vibrate('heavy');
    }
  }

  function handleAircraftLanded(ac, runway) {
    beginAircraftLanding(ac, runway, world);
    runway.pulseBoost = 1.0;

    if (ac.ambient) return;

    // Combo progression
    if (comboTimer > 0) {
      combo = Math.min(GAME_CONFIG.maxCombo, combo + 1);
    } else {
      combo = 1;
    }
    comboTimer = GAME_CONFIG.comboWindowSec;
    if (combo > maxCombo) maxCombo = combo;

    const basePts = ac.spec.score;
    const fuelBonus = ac.lowFuel ? GAME_CONFIG.lowFuelBonus : 0;
    const comboMult = combo >= 3 ? 2 : 1;
    const gained = (basePts + fuelBonus) * comboMult;
    score += gained;
    landedCount += 1;
    if (ac.type === 'rainbow') rainbowLandedCount += 1;

    // Silent visual runway ripple on unlock milestones (zero noisy text banners)
    const prevScore = score - gained;
    if (prevScore < AIRCRAFT_TYPES.prop.unlockScore && score >= AIRCRAFT_TYPES.prop.unlockScore) {
      const amberRwy = world.getRunwayById('amber');
      if (amberRwy) amberRwy.pulseBoost = 1.0;
    } else if (prevScore < AIRCRAFT_TYPES.heli.unlockScore && score >= AIRCRAFT_TYPES.heli.unlockScore) {
      const heliPad = world.getRunwayById('heli');
      if (heliPad) heliPad.pulseBoost = 1.0;
    }

    // Audio & haptic feedback (rising pitch with combo!)
    if (ac.type === 'rainbow') {
      audio.play('rainbow', { volume: 0.85 });
      platform.vibrate('medium');
    } else {
      const pitch = 1.0 + Math.min(combo - 1, 4) * 0.06;
      audio.play('land', { volume: 0.78, pitch });
      platform.vibrate('medium');
    }

    spawnTouchdownBurst(ac.x, ac.y, runway.color, ac.type === 'rainbow');

    const mainLabel =
      ac.type === 'rainbow'
        ? `VIP +${gained}`
        : fuelBonus > 0
        ? `紧急降落 +${gained}`
        : comboMult > 1
        ? `连续降落 +${gained}`
        : `降落 +${gained}`;
    const mainColor = ac.type === 'rainbow' || comboMult > 1 ? '#8CD4C9' : '#F2F6F8';
    // Offset popup neatly off the runway rollout lane so it never hides the landing plane & tire smoke!
    let popX = runway.entryX;
    let popY = runway.entryY - 24 * world.scale;
    if (runway.id === 'blue') {
      // Blue runway rolls straight upward: place callout cleanly on the open grass to its right
      popX = runway.entryX + 44 * world.scale;
      popY = runway.entryY - 10 * world.scale;
    } else if (runway.kind === 'helipad') {
      popY = runway.entryY - 28 * world.scale;
    }
    addPopup(
      popX,
      popY,
      mainLabel,
      mainColor,
      '',
      ac.type === 'rainbow' ? 18 : 15
    );
  }

  function updateParticlesAndPopups(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.95;
      p.vy *= 0.95;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = skidMarks.length - 1; i >= 0; i--) {
      skidMarks[i].life -= dt;
      if (skidMarks[i].life <= 0) skidMarks.splice(i, 1);
    }

    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.y += pop.vy * dt;
      pop.vy *= 0.96;
      pop.life -= dt;
      if (pop.life <= 0) popups.splice(i, 1);
    }

    if (toastTimer > 0) {
      toastTimer = Math.max(0, toastTimer - dt);
    }
    if (feedbackCooldown > 0) {
      feedbackCooldown = Math.max(0, feedbackCooldown - dt);
    }
    if (shakeTimer > 0) {
      shakeTimer = Math.max(0, shakeTimer - dt);
    }
  }

  function update(rawDt) {
    const dt = Math.min(rawDt, 0.05);
    time += dt;

    const tutorialBlocking = !!(state === GAME_STATES.PLAYING && tutorial && tutorial.isBlocking);
    world.update(dt, state === GAME_STATES.PLAYING && !tutorialBlocking);
    updateParticlesAndPopups(dt);
    if (state === GAME_STATES.PLAYING && tutorial) {
      tutorial.update(dt);
    }

    // Freeze simulation cleanly while player traces the single-step onboarding curve
    if (tutorialBlocking) {
      return;
    }

    // Title screen peaceful ambient sky
    if (state === GAME_STATES.TITLE) {
      ambientSpawnTimer -= dt;
      if (ambientSpawnTimer <= 0) {
        spawnAmbientPlane();
        ambientSpawnTimer = 3.2;
      }
      for (let i = aircrafts.length - 1; i >= 0; i--) {
        const ac = aircrafts[i];
        updateAircraftMotion(ac, dt, world);
        if (
          ac.done ||
          (ac.hasEnteredScreen &&
            (ac.x < -50 || ac.x > world.width + 50 || ac.y < -50 || ac.y > world.height + 50))
        ) {
          aircrafts.splice(i, 1);
        }
      }
      return;
    }

    if (state !== GAME_STATES.PLAYING) {
      return;
    }

    // 1. Combo timer
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        comboTimer = 0;
        combo = 0;
      }
    }

    // 2. Spawning progression
    spawnInterval = Math.max(
      GAME_CONFIG.minSpawnIntervalSec,
      GAME_CONFIG.baseSpawnIntervalSec - score * 0.085
    );
    const maxAirborne = Math.min(8, 3 + Math.floor(score / 5));
    const airborneCount = aircrafts.filter((a) => !a.landed).length;

    spawnTimer -= dt;
    if (spawnTimer <= 0 && airborneCount + pendingSpawns.length < maxAirborne) {
      queueNextSpawn();
      spawnTimer = spawnInterval;
    }

    // Process incoming spawn warning countdowns
    for (let i = pendingSpawns.length - 1; i >= 0; i--) {
      const sp = pendingSpawns[i];
      sp.timer -= dt;
      if (sp.timer <= 0) {
        const newAc = createAircraft({
          type: sp.type,
          x: sp.x,
          y: sp.y,
          angle: sp.angle,
          scale: world.scale,
          lowFuel: sp.lowFuel,
        });
        aircrafts.push(newAc);
        if (sp.type === 'rainbow') {
          audio.play('rainbow', { volume: 0.45 });
        } else if (sp.lowFuel) {
          audio.play('fuel', { volume: 0.65 });
        }
        pendingSpawns.splice(i, 1);
      }
    }

    // 3. Dynamic weather system (strong wind corridor / thunderstorm cell — self-explanatory visuals, zero top toast)
    if (score >= GAME_CONFIG.weatherUnlockScore && world.weather.phase === 'idle') {
      weatherTimer -= dt;
      if (weatherTimer <= 0) {
        world.spawnWeatherEvent(score, aircrafts);
        weatherTimer = GAME_CONFIG.weatherCooldownSec;
      }
    }

    // 4. Update controls & aircraft motion
    controls.update();

    const margin = 30 * world.scale;
    let anyInStorm = false;
    for (let i = aircrafts.length - 1; i >= 0; i--) {
      const ac = aircrafts[i];
      updateAircraftMotion(ac, dt, world);
      if (ac.touchdownJustHappened) {
        spawnWheelTouchdownPuff(ac);
      }

      // Thunderstorm strike check (full charge -> instant lightning crash Game Over)
      if (!ac.landed && ac.inStorm) {
        anyInStorm = true;
        if (ac.stormExposure >= 1) {
          spawnLightningCrashExplosion(ac.x, ac.y);
          ac.done = true;
          aircrafts.splice(i, 1);
          triggerGameOver('storm');
          return;
        }
      }

      // Low fuel countdown
      if (ac.lowFuel && !ac.landed) {
        ac.fuel -= dt;
        if (ac.fuel < ac.maxFuel * 0.35 && !ac.fuelWarned) {
          ac.fuelWarned = true;
          audio.play('fuel', { volume: 0.7, throttleMs: 1200 });
        }
        if (ac.fuel <= 0) {
          addPopup(ac.x, ac.y, '燃油耗尽', '#D4958E', `失联 ${lost + 1}/${GAME_CONFIG.maxLost}`, 15);
          aircrafts.splice(i, 1);
          lost += 1;
          audio.play('lost', { volume: 0.75 });
          platform.vibrate('medium');
          if (lost >= GAME_CONFIG.maxLost) {
            triggerGameOver('lost');
            return;
          }
          continue;
        }
      }

      // Check landing entry
      if (!ac.landed) {
        const rwy = checkRunwayLanding(ac, world);
        if (rwy) {
          handleAircraftLanded(ac, rwy);
        }
      }

      // Check completion or out-of-bounds Lost signal
      if (ac.done) {
        aircrafts.splice(i, 1);
        continue;
      }

      if (
        !ac.landed &&
        ac.hasEnteredScreen &&
        (ac.x < -margin || ac.x > world.width + margin || ac.y < -margin || ac.y > world.height + margin)
      ) {
        const ex = Math.max(36, Math.min(world.width - 36, ac.x));
        const ey = Math.max(platform.safeTop + 60, Math.min(world.height - 50, ac.y));
        addPopup(ex, ey, '信号丢失', '#D4958E', `失联 ${lost + 1}/${GAME_CONFIG.maxLost}`, 15);
        aircrafts.splice(i, 1);
        lost += 1;
        combo = 0;
        comboTimer = 0;
        audio.play('lost', { volume: 0.75 });
        platform.vibrate('medium');
        if (lost >= GAME_CONFIG.maxLost) {
          triggerGameOver('lost');
          return;
        }
      }
    }

    // 5. Collision & Near-Miss TCAS Warning Check (strictly in update, not render!)
    warningPairs = [];
    for (let i = 0; i < aircrafts.length; i++) {
      const a = aircrafts[i];
      if (a.landed || a.done) continue;
      for (let j = i + 1; j < aircrafts.length; j++) {
        const b = aircrafts[j];
        if (b.landed || b.done) continue;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const crashDist = (a.radius + b.radius) * 0.78;
        const warnDist = (a.radius + b.radius) * 2.45;

        if (dist < crashDist) {
          spawnCrashExplosion((a.x + b.x) / 2, (a.y + b.y) / 2);
          triggerGameOver('crash');
          return;
        } else if (dist < warnDist) {
          warningPairs.push([a, b]);
        }
      }
    }

    if (warningPairs.length > 0 || anyInStorm) {
      audio.play('warning', { volume: anyInStorm ? 0.56 : 0.52, throttleMs: anyInStorm ? 680 : 850 });
    }
  }

  return {
    get state() {
      return state;
    },
    get time() {
      return time;
    },
    get score() {
      return score;
    },
    get bestScore() {
      return bestScore;
    },
    get isNewBest() {
      return isNewBest;
    },
    get lost() {
      return lost;
    },
    get landedCount() {
      return landedCount;
    },
    get rainbowLandedCount() {
      return rainbowLandedCount;
    },
    get combo() {
      return combo;
    },
    get maxCombo() {
      return maxCombo;
    },
    get gameOverReason() {
      return gameOverReason;
    },
    get gameOverTitle() {
      return gameOverTitle;
    },
    get gameOverSub() {
      return gameOverSub;
    },
    get aircrafts() {
      return aircrafts;
    },
    get pendingSpawns() {
      return pendingSpawns;
    },
    get warningPairs() {
      return warningPairs;
    },
    get particles() {
      return particles;
    },
    get skidMarks() {
      return skidMarks;
    },
    get popups() {
      return popups;
    },
    get shakeOffset() {
      if (shakeTimer <= 0) return { x: 0, y: 0 };
      const mag = shakeIntensity * (shakeTimer / 0.55);
      return {
        x: (Math.random() - 0.5) * 2 * mag,
        y: (Math.random() - 0.5) * 2 * mag,
      };
    },
    get toastText() {
      return toastTimer > 0 ? toastText : '';
    },
    get toastAlpha() {
      if (toastTimer <= 0) return 0;
      return Math.min(1, toastTimer / 0.35);
    },
    getUnlockedTypesSet,
    showToast,
    startNewGame,
    startTutorialGame,
    returnToTitle,
    togglePause,
    pauseIfPlaying,
    update,
  };
}
