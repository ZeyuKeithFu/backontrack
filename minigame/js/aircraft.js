import { AIRCRAFT_TYPES, GAME_CONFIG } from './constants.js';
import { angleDiff, normalizeAngle } from './path.js';

export { angleDiff, normalizeAngle };

let nextAircraftId = 1;

export function createAircraft({ type, x, y, angle, scale, lowFuel = false, ambient = false }) {
  const spec = AIRCRAFT_TYPES[type] || AIRCRAFT_TYPES.airliner;
  const baseSpeed = 48 * scale;
  const speed = baseSpeed * spec.speedFactor;

  return {
    id: nextAircraftId++,
    type: spec.id,
    spec,
    x,
    y,
    angle: normalizeAngle(angle),
    bank: 0, // Subtle roll/bank visual (-1..1) while turning
    speed,
    radius: 15 * spec.radiusFactor * scale,
    visualScale: 1.0,
    altitude: 1.0,
    alpha: 1.0,
    selected: false,
    landed: false,
    landingRunway: null,
    landingElapsed: 0,
    landingState: null,
    touchdownTriggered: false,
    touchdownJustHappened: false,
    rotorAngle: Math.random() * Math.PI * 2,
    propPhase: Math.random() * Math.PI * 2,
    done: false,
    hasEnteredScreen: false,
    ambient,

    // Wind speed-modulation state (strictly preserves drawn trajectory)
    inWind: false,
    windEffect: 0,
    windState: null, // 'tailwind' | 'headwind' | null
    turbulencePhase: Math.random() * Math.PI * 2,

    // Thunderstorm exposure charge (0..1 -> lightning crash Game Over)
    inStorm: false,
    stormExposure: 0,

    // Drawn flight path (static curvature-constrained world-space vertices)
    path: [],
    pathCursor: 0,
    pathSegDist: 0,
    pathTraveled: 0,
    pathEndAngle: normalizeAngle(angle),
    lockedRunwayId: null,

    // Active finger-following draft stroke while player is dragging (baked on release)
    draftPath: null,
    draftLockedRunwayId: null,
    draftSnapTarget: null,

    // Low fuel emergency mechanic
    lowFuel,
    maxFuel: GAME_CONFIG.lowFuelDurationSec,
    fuel: GAME_CONFIG.lowFuelDurationSec,
    fuelWarned: false,

    // Contrail breadcrumbs
    trail: [],
    trailTimer: 0,
  };
}

/**
 * Resets an aircraft's drawn flight path and arc-length traversal cursor cleanly.
 */
export function clearAircraftPath(ac) {
  ac.path = [];
  ac.pathCursor = 0;
  ac.pathSegDist = 0;
  ac.pathTraveled = 0;
  ac.pathEndAngle = ac.angle;
  ac.lockedRunwayId = null;
}

/**
 * Initializes continuous C1 landing trajectory parameters for smooth, zero-drift
 * touchdown and braking rollout (fixed-wing) or hover settle (helicopter).
 */
export function beginAircraftLanding(ac, runway, world) {
  const s = world.scale;
  ac.landed = true;
  ac.landingRunway = runway;
  ac.landingElapsed = 0;
  ac.selected = false;
  clearAircraftPath(ac);
  ac.draftPath = null;
  ac.draftLockedRunwayId = null;
  ac.draftSnapTarget = null;
  ac.inWind = false;
  ac.windEffect = 0;
  ac.windState = null;
  ac.inStorm = false;
  ac.stormExposure = 0;
  ac.touchdownTriggered = false;
  ac.touchdownJustHappened = false;

  if (runway.kind === 'helipad') {
    // 3-stage realistic top-down helipad landing (~1.45s):
    // 1) Glide smoothly to hover dead-center over 'H' (0..0.44)
    // 2) Pure vertical descent onto pad while shadow closes directly underneath (0.44..0.72)
    // 3) Grounded rotor spin-down & smooth fade-out (0.72..1.00)
    const duration = 1.45;
    const hoverFraction = 0.44;
    const touchdownFraction = 0.72;
    const fadeStartFraction = 0.78;
    const hoverDur = duration * hoverFraction;
    const dist = Math.hypot(runway.entryX - ac.x, runway.entryY - ac.y);
    const maxTangent = Math.max(dist * 1.15, 2 * s);
    const tangentMag = Math.min(ac.speed * hoverDur, maxTangent);
    ac.landingState = {
      kind: 'helipad',
      duration,
      hoverFraction,
      touchdownFraction,
      fadeStartFraction,
      startX: ac.x,
      startY: ac.y,
      m0x: Math.cos(ac.angle) * tangentMag,
      m0y: Math.sin(ac.angle) * tangentMag,
    };
    return;
  }

  // Fixed-wing runway-local frame: forward f = (dirX, dirY), right normal n = (-dirY, dirX)
  const dirX = Math.cos(runway.heading);
  const dirY = Math.sin(runway.heading);
  const relX = ac.x - runway.entryX;
  const relY = ac.y - runway.entryY;
  const along0 = relX * dirX + relY * dirY;
  const cross0 = -relX * dirY + relY * dirX;

  const rawRelAngle = angleDiff(runway.heading, ac.angle);
  const relAngle0 = Math.max(-0.85, Math.min(0.85, rawRelAngle));
  const slope0 = Math.tan(relAngle0);

  // Realistic full-runway rollout: airplane glides through threshold flare, touches down in the
  // touchdown zone, brakes steadily through ~84% of the runway, and fades only in the final segment.
  const maxSafeAlong = runway.length - 10 * s;
  const targetEndAlong = Math.min(
    maxSafeAlong,
    Math.max(along0 + 36 * s, runway.length * 0.84)
  );
  const totalLongDist = Math.max(28 * s, targetEndAlong - along0);

  // Touchdown zone (~19% down runway, right past threshold piano keys and runway number)
  const flareDist = Math.min(totalLongDist * 0.28, Math.max(18 * s, runway.length * 0.19));
  const touchdownAlong = along0 + flareDist;
  const rolloutDist = Math.max(12 * s, targetEndAlong - touchdownAlong);
  // Keep plane 100% opaque through most of the runway, fading smoothly only over the final ~22% of rollout
  const fadeStartAlong = touchdownAlong + rolloutDist * 0.76;

  // Generous smooth centerline alignment distance (completes well before mid-runway)
  const desiredAlignDist = 36 * s + Math.abs(cross0) * 0.75 + Math.abs(relAngle0) * 14 * s;
  const maxAlignDist = Math.max(28 * s, totalLongDist * 0.52);
  const alignDist = Math.max(26 * s, Math.min(desiredAlignDist, maxAlignDist));

  // Target dead-center (crossTarget = 0) for virtually all approaches; only relax slightly on extreme diverging entries
  const kappaMax = 0.085 / Math.max(0.25, s);
  const entryDenom = Math.pow(1 + slope0 * slope0, 1.5);
  const rawK0 = (6 * cross0) / (alignDist * alignDist) + (4 * slope0) / alignDist;
  const maxRawK0 = kappaMax * entryDenom;
  let crossTarget = 0;
  if (Math.abs(rawK0) > maxRawK0) {
    const neededTarget = ((rawK0 - Math.sign(rawK0) * maxRawK0) * alignDist * alignDist) / 6;
    const maxSafeTarget = runway.width * 0.26;
    crossTarget = Math.max(-maxSafeTarget, Math.min(maxSafeTarget, neededTarget));
  }

  ac.landingState = {
    kind: 'runway',
    dirX,
    dirY,
    along0,
    along: along0,
    flareDist,
    touchdownAlong,
    fadeStartAlong,
    targetEndAlong,
    rolloutDist,
    cross0,
    crossTarget,
    slope0,
    alignDist,
    entrySpeed: ac.speed,
    maxSafeAlong,
  };
}

export function updateAircraftMotion(ac, dt, world) {
  const s = world.scale;
  let angularVel = 0;
  ac.touchdownJustHappened = false;

  // 1. Realistic top-down landing: full-runway braking rollout (fixed-wing) & hover->vertical settle (heli)
  if (ac.landed && ac.landingRunway) {
    if (!ac.landingState) {
      beginAircraftLanding(ac, ac.landingRunway, world);
    }
    const r = ac.landingRunway;
    const ls = ac.landingState;
    ac.landingElapsed += dt;
    ac.inWind = false;
    ac.windEffect = 0;
    ac.windState = null;
    ac.inStorm = false;
    ac.stormExposure = 0;

    if (ls.kind === 'helipad') {
      const t = Math.min(1, ac.landingElapsed / ls.duration);

      // Stage 1 (0..hoverFraction): Smooth cubic Hermite deceleration to dead-center hover over 'H'
      const u = Math.min(1, t / ls.hoverFraction);
      const u2 = u * u;
      const u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2;
      ac.x = h00 * ls.startX + h10 * ls.m0x + h01 * r.entryX;
      ac.y = h00 * ls.startY + h10 * ls.m0y + h01 * r.entryY;

      ac.bank *= Math.max(0, 1 - dt * 8);

      // Stage 1 descends smoothly to hover altitude (1.0 -> 0.45); Stage 2 drops purely vertically (0.45 -> 0.0)
      if (t < ls.hoverFraction) {
        const hoverEase = 1 - (1 - u) * (1 - u);
        ac.altitude = 1.0 - hoverEase * 0.55;
      } else if (t < ls.touchdownFraction) {
        const vP = (t - ls.hoverFraction) / Math.max(0.001, ls.touchdownFraction - ls.hoverFraction);
        const dropEase = vP * vP * (3 - 2 * vP);
        ac.altitude = Math.max(0, 0.45 * (1 - dropEase));
      } else {
        ac.altitude = 0;
        if (!ac.touchdownTriggered) {
          ac.touchdownTriggered = true;
          ac.touchdownJustHappened = true;
        }
      }

      // Perspective scale stays strictly coupled to real altitude (constant 0.68 once seated on pad!)
      ac.visualScale = 0.68 + 0.32 * ac.altitude;

      // Rotor keeps strong RPM while airborne/descending, then smoothly spins down after skids touch pad
      let rotorMul = 1.0;
      if (t >= ls.touchdownFraction) {
        const spinU = (t - ls.touchdownFraction) / Math.max(0.001, 1 - ls.touchdownFraction);
        rotorMul = Math.max(0.20, 1.0 - spinU * 0.80);
      } else if (t >= ls.hoverFraction) {
        const descU = (t - ls.hoverFraction) / Math.max(0.001, ls.touchdownFraction - ls.hoverFraction);
        rotorMul = 1.0 - descU * 0.15;
      }
      ac.rotorAngle += 18 * rotorMul * dt;

      if (t > ls.fadeStartFraction) {
        const fadeU = (t - ls.fadeStartFraction) / Math.max(0.001, 1 - ls.fadeStartFraction);
        const smoothFade = fadeU * fadeU * (3 - 2 * fadeU);
        ac.alpha = Math.max(0, 1 - smoothFade);
      } else {
        ac.alpha = 1;
      }

      ac.trailTimer += dt;
      if (ac.trail.length > 0 && ac.trailTimer >= 0.032) {
        ac.trailTimer = 0;
        ac.trail.shift();
      }

      if (t >= 1) {
        ac.alpha = 0;
        ac.done = true;
      }
      return;
    }

    // Fixed-wing distance-driven realistic landing:
    // Phase 1 (along0..touchdownAlong): approach flare & smooth descent onto touchdown zone
    // Phase 2 (touchdownAlong..targetEndAlong): true constant-braking rollout down centerline
    // Phase 3 (fadeStartAlong..targetEndAlong): slow taxi speed + smooth fade near far end of runway
    const flareP = Math.max(0, Math.min(1, (ls.along - ls.along0) / ls.flareDist));
    const rollP = Math.max(0, Math.min(1, (ls.along - ls.touchdownAlong) / ls.rolloutDist));

    const vTdFactor = 0.94;
    const vEndFactor = 0.28;
    let speedFactor;
    if (ls.along < ls.touchdownAlong) {
      speedFactor = 1.0 - (1.0 - vTdFactor) * flareP;
    } else {
      // Real constant-deceleration kinematics: v(p) = sqrt((1-p)*v_td^2 + p*v_end^2)
      speedFactor = Math.sqrt(
        (1 - rollP) * vTdFactor * vTdFactor + rollP * vEndFactor * vEndFactor
      );
    }
    const currentSpeed = ls.entrySpeed * speedFactor;

    // Cubic Hermite alignment curve in runway-local (along, cross) coordinates
    const dc = ls.cross0 - ls.crossTarget;
    const prevAlong = ls.along;
    const uPrev = Math.max(0, Math.min(1, (prevAlong - ls.along0) / ls.alignDist));
    let slopePrev = 0;
    if (uPrev < 1) {
      slopePrev =
        (dc / ls.alignDist) * (6 * uPrev * uPrev - 6 * uPrev) +
        ls.slope0 * (3 * uPrev * uPrev - 4 * uPrev + 1);
    }

    const dAlong = (currentSpeed * dt) / Math.hypot(1, slopePrev);
    ls.along = Math.min(ls.targetEndAlong, prevAlong + dAlong);

    const u = Math.max(0, Math.min(1, (ls.along - ls.along0) / ls.alignDist));
    let cross = ls.crossTarget;
    let newSlope = 0;
    if (u < 1) {
      const u2 = u * u;
      const u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      cross = ls.crossTarget + dc * h00 + ls.slope0 * ls.alignDist * h10;
      newSlope =
        (dc / ls.alignDist) * (6 * u2 - 6 * u) + ls.slope0 * (3 * u2 - 4 * u + 1);
    }

    const prevAngle = ac.angle;
    ac.x = r.entryX + ls.dirX * ls.along - ls.dirY * cross;
    ac.y = r.entryY + ls.dirY * ls.along + ls.dirX * cross;
    // Heading ALWAYS equals exact trajectory tangent -> zero crabbing / tail drift
    ac.angle = normalizeAngle(r.heading + Math.atan2(newSlope, 1));

    // Gently level wings before wheels touch asphalt
    const nextFlareP = Math.max(0, Math.min(1, (ls.along - ls.along0) / ls.flareDist));
    const flareRemaining = Math.max(0, 1 - nextFlareP);
    const rollAngVel = angleDiff(prevAngle, ac.angle) / Math.max(dt, 0.001);
    const desiredBank =
      flareRemaining > 0.05
        ? Math.max(-0.55, Math.min(0.55, (rollAngVel / Math.max(0.8, ac.spec.turnRate)) * flareRemaining))
        : 0;
    ac.bank += (desiredBank - ac.bank) * Math.min(1, dt * 10);

    // Smooth ease-out flare descent; once wheels touch asphalt, visualScale locks constant at grounded size!
    if (ls.along < ls.touchdownAlong) {
      ac.altitude = Math.pow(1 - nextFlareP, 1.8);
      ac.visualScale = 0.68 + 0.32 * ac.altitude;
    } else {
      ac.altitude = 0;
      ac.visualScale = 0.68;
      if (!ac.touchdownTriggered) {
        ac.touchdownTriggered = true;
        ac.touchdownJustHappened = true;
      }
    }

    // Stay 100% opaque across most of the runway; fade cleanly only over the final stretch
    if (ls.along > ls.fadeStartAlong) {
      const fadeSpan = Math.max(1, ls.targetEndAlong - ls.fadeStartAlong);
      const fadeU = Math.max(0, Math.min(1, (ls.along - ls.fadeStartAlong) / fadeSpan));
      const smoothFade = fadeU * fadeU * (3 - 2 * fadeU);
      ac.alpha = Math.max(0, 1 - smoothFade);
    } else {
      ac.alpha = 1;
    }

    // Naturally wind down nose prop and retract airborne contrail
    ac.propPhase += dt * 55 * Math.max(0.24, speedFactor);
    ac.trailTimer += dt;
    if (ac.trail.length > 0 && ac.trailTimer >= 0.035) {
      ac.trailTimer = 0;
      ac.trail.shift();
    }

    if (ls.along >= ls.targetEndAlong - 0.1 || ac.landingElapsed >= 8.0) {
      ac.alpha = 0;
      ac.done = true;
    }
    return;
  }

  // 2. Strong wind corridor: pure directional speed modulation (never alters drawn trajectory)
  let speedMul = 1.0;
  const windSample = !ac.ambient && world.sampleWindAt ? world.sampleWindAt(ac.x, ac.y) : null;
  if (windSample) {
    const alignment = Math.cos(ac.angle - windSample.angle);
    const boost =
      alignment >= 0
        ? alignment * GAME_CONFIG.windTailwindMaxBoost
        : alignment * GAME_CONFIG.windHeadwindMaxSlow;
    const effect = boost * windSample.strength;
    speedMul = Math.max(0.45, 1 + effect);
    ac.inWind = windSample.strength > 0.08;
    ac.windEffect = effect;
    if (effect >= 0.12) {
      ac.windState = 'tailwind';
    } else if (effect <= -0.12) {
      ac.windState = 'headwind';
      ac.turbulencePhase += dt * 24;
    } else {
      ac.windState = null;
      ac.turbulencePhase += dt * 12;
    }
  } else {
    ac.inWind = false;
    ac.windEffect = 0;
    ac.windState = null;
  }

  // 2.5. Thunderstorm exposure charge (strictly preserves trajectory; reaches 1.0 -> lightning crash)
  const stormSample = !ac.ambient && world.sampleStormAt ? world.sampleStormAt(ac.x, ac.y) : null;
  if (stormSample) {
    ac.inStorm = true;
    ac.stormExposure = Math.min(
      1,
      ac.stormExposure + (stormSample.rate * dt) / Math.max(0.2, GAME_CONFIG.stormStrikeSec)
    );
    ac.turbulencePhase += dt * 32;
  } else {
    ac.inStorm = false;
    if (ac.stormExposure > 0) {
      ac.stormExposure = Math.max(0, ac.stormExposure - dt * 1.45);
    }
  }

  // 3. Strict arc-length path following along static curvature-constrained trajectory
  let remaining = ac.speed * speedMul * dt;
  const prevAngle = ac.angle;

  if (ac.path && ac.path.length >= 2 && ac.pathCursor < ac.path.length - 1) {
    while (remaining > 0 && ac.pathCursor < ac.path.length - 1) {
      const p0 = ac.path[ac.pathCursor];
      const p1 = ac.path[ac.pathCursor + 1];
      const segDx = p1.x - p0.x;
      const segDy = p1.y - p0.y;
      const segLen = Math.hypot(segDx, segDy);

      if (segLen < 1e-5) {
        ac.pathCursor += 1;
        ac.pathSegDist = 0;
        continue;
      }

      const segRem = segLen - ac.pathSegDist;
      if (remaining >= segRem) {
        remaining -= segRem;
        ac.pathTraveled += segRem;
        ac.pathCursor += 1;
        ac.pathSegDist = 0;
        ac.x = p1.x;
        ac.y = p1.y;
        ac.angle = p1.angle !== undefined ? p1.angle : Math.atan2(segDy, segDx);
      } else {
        ac.pathSegDist += remaining;
        ac.pathTraveled += remaining;
        const u = ac.pathSegDist / segLen;
        ac.x = p0.x + segDx * u;
        ac.y = p0.y + segDy * u;
        const fallbackAngle = Math.atan2(segDy, segDx);
        const a0 = p0.angle !== undefined ? p0.angle : fallbackAngle;
        const a1 = p1.angle !== undefined ? p1.angle : fallbackAngle;
        ac.angle = normalizeAngle(a0 + angleDiff(a0, a1) * u);
        remaining = 0;
      }
    }

    if (ac.pathCursor >= ac.path.length - 1) {
      clearAircraftPath(ac);
    }
  }

  // Continue straight at constant airspeed when no path (or after path ends within this frame)
  if (remaining > 0) {
    ac.x += Math.cos(ac.angle) * remaining;
    ac.y += Math.sin(ac.angle) * remaining;
  }

  angularVel = angleDiff(prevAngle, ac.angle) / Math.max(dt, 0.001);

  // Smooth aerodynamic wing bank proportional to actual trajectory angular velocity
  const targetBank = Math.max(-1, Math.min(1, angularVel / Math.max(0.6, ac.spec.turnRate)));
  ac.bank += (targetBank - ac.bank) * Math.min(1, dt * 8);

  // 4. Continuous rotor/prop spin
  ac.rotorAngle += 18 * dt;
  ac.propPhase += 55 * dt;

  if (
    !ac.hasEnteredScreen &&
    ac.x >= 10 &&
    ac.x <= world.width - 10 &&
    ac.y >= 10 &&
    ac.y <= world.height - 10
  ) {
    ac.hasEnteredScreen = true;
  }

  // 5. Contrail particles
  ac.trailTimer += dt;
  if (ac.trailTimer >= 0.055) {
    ac.trailTimer = 0;
    const tailOffset = 14 * s;
    ac.trail.push({
      x: ac.x - Math.cos(ac.angle) * tailOffset,
      y: ac.y - Math.sin(ac.angle) * tailOffset,
    });
    const maxLen = ac.type === 'rainbow' ? 20 : 13;
    if (ac.trail.length > maxLen) {
      ac.trail.shift();
    }
  }
}

/**
 * Checks whether an airborne aircraft enters the runway-aligned threshold gate
 * (or helipad hover ring) with clean approach alignment.
 */
export function checkRunwayLanding(ac, world) {
  if (ac.landed) return null;
  const s = world.scale;
  const matching = world.getMatchingRunways(ac.type);
  for (let i = 0; i < matching.length; i++) {
    const r = matching[i];
    if (r.kind === 'helipad') {
      const dist = Math.hypot(ac.x - r.entryX, ac.y - r.entryY);
      if (dist < r.entryRadius * 0.92) {
        return r;
      }
    } else {
      const isLockedHere = ac.lockedRunwayId === r.id;
      const dirX = Math.cos(r.heading);
      const dirY = Math.sin(r.heading);
      const relX = ac.x - r.entryX;
      const relY = ac.y - r.entryY;
      const along = relX * dirX + relY * dirY;
      const cross = Math.abs(-relX * dirY + relY * dirX);

      // Runway-aligned threshold gate: waits until wings reach the asphalt threshold (no shrinking over beach)
      const minAlong = (isLockedHere ? -4 : -2) * s;
      const maxAlong = (isLockedHere ? 34 : 28) * s;
      const maxCross = isLockedHere ? r.width * 0.72 : r.width * 0.58;
      const maxAngle = isLockedHere ? 0.72 : 0.58;

      if (
        along >= minAlong &&
        along <= maxAlong &&
        cross <= maxCross &&
        Math.abs(angleDiff(ac.angle, r.heading)) < maxAngle
      ) {
        return r;
      }
    }
  }
  return null;
}
