import { ONBOARDING_TIPS } from './constants.js';
import { clearAircraftPath } from './aircraft.js';
import {
  angleDiff,
  bakeCurvaturePath,
  getAircraftTurnRadius,
  getRunwayLockAnchor,
} from './path.js';

const MAX_DRAFT_POINTS = 260;

/**
 * Dedicated Draw-Path Touch Controller (划线引导):
 * - Phase 1 (Dragging): 100% responsive finger-following draft stroke + live runway entrance lock feedback
 * - Phase 2 (Release): Converts draft stroke into a smooth, static, real-turning-radius flight path
 * - Supports multi-touch simultaneous path drawing across fingers
 */
export function createControls({ platform, world, audio, tutorial = null }) {
  let hasDrawnPath = false;
  let feedbackHandler = null;
  // Map touchId -> { ac, startX, startY, hasDragged }
  const activeDraws = new Map();

  function setFeedbackHandler(fn) {
    feedbackHandler = typeof fn === 'function' ? fn : null;
  }

  function isDrawing() {
    return activeDraws.size > 0;
  }

  function clearDraft(ac) {
    if (!ac) return;
    ac.draftPath = null;
    ac.draftLockedRunwayId = null;
    ac.draftSnapTarget = null;
  }

  function clearActiveInteractions(aircrafts = []) {
    activeDraws.clear();
    for (let i = 0; i < aircrafts.length; i++) {
      aircrafts[i].selected = false;
      clearDraft(aircrafts[i]);
    }
  }

  function findNearestAirborne(x, y, aircrafts, onlyId = null) {
    const grabRadius = Math.max(onlyId ? 46 : 40, (onlyId ? 52 : 46) * world.scale);
    let best = null;
    let bestDist = grabRadius;
    for (let i = 0; i < aircrafts.length; i++) {
      const ac = aircrafts[i];
      if (ac.landed || ac.done) continue;
      if (onlyId !== null && ac.id !== onlyId) continue;
      const d = Math.hypot(ac.x - x, ac.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = ac;
      }
    }
    return best;
  }

  function isPointNearRunway(r, x, y, extraRadiusMul = 1.15) {
    if (!r) return false;
    const dEntry = Math.hypot(x - r.entryX, y - r.entryY);
    if (dEntry <= r.snapRadius * extraRadiusMul) return true;
    if (r.kind === 'runway') {
      const dirX = Math.cos(r.heading);
      const dirY = Math.sin(r.heading);
      const relX = x - r.entryX;
      const relY = y - r.entryY;
      const along = relX * dirX + relY * dirY;
      const cross = Math.abs(-relX * dirY + relY * dirX);
      if (along >= -28 * world.scale && along <= r.length + 12 * world.scale && cross <= r.width * 1.15) {
        return true;
      }
    }
    return false;
  }

  function detectUnlockedStrokeFeedback(ac, draftPoints) {
    if (!feedbackHandler || !draftPoints || draftPoints.length < 3) return;
    const endPt = draftPoints[draftPoints.length - 1];

    // Only gently nudge when player drags onto a wrong-color landing zone (angle entry is taught in first-run tutorial)
    for (let i = 0; i < world.runways.length; i++) {
      const r = world.runways[i];
      if (r.accepts.includes(ac.type)) continue;
      if (isPointNearRunway(r, endPt.x, endPt.y, 1.05)) {
        feedbackHandler('wrongColor', r, ac);
        return;
      }
    }
  }

  function getDraftApproachAngle(ac, x, y) {
    const pts = ac.draftPath;
    if (pts && pts.length >= 2) {
      // Look ~24px back along the finger stroke for a stable direction vector (immune to tiny 1px finger jitter)
      for (let i = pts.length - 1; i >= 0; i--) {
        const d = Math.hypot(x - pts[i].x, y - pts[i].y);
        if (d >= 18 * world.scale) {
          return Math.atan2(y - pts[i].y, x - pts[i].x);
        }
      }
      const p0 = pts[0];
      if (Math.hypot(x - p0.x, y - p0.y) > 2) {
        return Math.atan2(y - p0.y, x - p0.x);
      }
    }
    const dAc = Math.hypot(x - ac.x, y - ac.y);
    return dAc > 2 ? Math.atan2(y - ac.y, x - ac.x) : ac.angle;
  }

  function checkDraftRunwaySnap(ac, x, y) {
    const matching = world.getMatchingRunways(ac.type);
    const moveAngle = getDraftApproachAngle(ac, x, y);

    for (let i = 0; i < matching.length; i++) {
      const r = matching[i];
      const dEntry = Math.hypot(x - r.entryX, y - r.entryY);
      if (r.kind === 'helipad') {
        if (dEntry <= r.snapRadius) return r;
      } else {
        // Only snap when dragging roughly with the runway landing direction (never backwards)
        if (Math.abs(angleDiff(moveAngle, r.heading)) > Math.PI * 0.65) continue;

        const dirX = Math.cos(r.heading);
        const dirY = Math.sin(r.heading);
        const relX = x - r.entryX;
        const relY = y - r.entryY;
        const along = relX * dirX + relY * dirY;
        const cross = Math.abs(-relX * dirY + relY * dirX);
        if (
          dEntry <= r.snapRadius ||
          (along >= -30 * world.scale && along <= r.length * 0.45 && cross <= r.width * 0.95)
        ) {
          return r;
        }
      }
    }
    return null;
  }

  function isStillNearLockedRunway(rwy, x, y) {
    if (!rwy) return false;
    if (Math.hypot(x - rwy.entryX, y - rwy.entryY) <= rwy.snapRadius * 1.35) {
      return true;
    }
    if (rwy.kind === 'runway') {
      const dirX = Math.cos(rwy.heading);
      const dirY = Math.sin(rwy.heading);
      const relX = x - rwy.entryX;
      const relY = y - rwy.entryY;
      const along = relX * dirX + relY * dirY;
      const cross = Math.abs(-relX * dirY + relY * dirX);
      if (along >= -34 * world.scale && along <= rwy.length * 0.55 && cross <= rwy.width * 1.25) {
        return true;
      }
    }
    return false;
  }

  function testRunwayLandable(ac, draftPoints, runway) {
    const baked = bakeCurvaturePath(
      ac.x,
      ac.y,
      ac.angle,
      draftPoints,
      getAircraftTurnRadius(ac),
      {
        scale: world.scale,
        stepSize: 4 * world.scale,
        snapRunway: runway,
        worldWidth: world.width,
        worldHeight: world.height,
      }
    );
    return baked.lockedRunway;
  }

  function handleTouchStart(t, aircrafts) {
    const inTutorial = !!(tutorial && tutorial.isBlocking);
    const hit = findNearestAirborne(
      t.x,
      t.y,
      aircrafts,
      inTutorial ? tutorial.targetAircraftId : null
    );
    if (!hit) {
      if (inTutorial) {
        tutorial.triggerNudge();
      }
      return false;
    }

    // If another touch was already drawing this same aircraft, detach that older touch
    for (const [tid, session] of activeDraws.entries()) {
      if (session.ac.id === hit.id) {
        activeDraws.delete(tid);
      }
    }

    hit.selected = true;
    clearDraft(hit);
    activeDraws.set(t.id, {
      ac: hit,
      startX: t.x,
      startY: t.y,
      hasDragged: false,
    });
    if (inTutorial) {
      tutorial.setPrompt(
        ONBOARDING_TIPS.tutorialDragging,
        'normal',
        ONBOARDING_TIPS.tutorialDraggingSub
      );
    } else {
      hasDrawnPath = true;
    }

    audio.play('select', { volume: 0.65 });
    platform.vibrate('light');
    return true;
  }

  function handleTouchMove(t) {
    const session = activeDraws.get(t.id);
    if (!session) return false;
    const ac = session.ac;
    if (!ac || ac.landed || ac.done) return false;

    const tx = Math.max(8, Math.min(platform.width - 8, t.x));
    const ty = Math.max(8, Math.min(platform.height - 8, t.y));

    // Tiny anti-accidental-tap deadzone before beginning a brand-new draft stroke
    if (!session.hasDragged) {
      if (Math.hypot(tx - session.startX, ty - session.startY) < 6 * world.scale) {
        return true;
      }
      session.hasDragged = true;
      ac.draftPath = [
        { x: ac.x, y: ac.y },
        { x: tx, y: ty },
      ];
    }

    // 1. If currently snapped to a runway, keep lock while finger stays nearby; unlock smoothly if pulled away
    const inTutorial = !!(tutorial && tutorial.isBlocking);
    if (ac.draftLockedRunwayId) {
      const prevRwy = world.getRunwayById(ac.draftLockedRunwayId);
      if (isStillNearLockedRunway(prevRwy, tx, ty)) {
        return true;
      }
      ac.draftLockedRunwayId = null;
      ac.draftSnapTarget = null;
      if (inTutorial) {
        tutorial.setPrompt(
          ONBOARDING_TIPS.tutorialDragging,
          'normal',
          ONBOARDING_TIPS.tutorialDraggingSub
        );
      }
    }

    // 2. Append finger point responsively (100% finger-following draft stroke!)
    const pts = ac.draftPath;
    const last = pts[pts.length - 1];
    const minStep = 6 * world.scale;
    if (Math.hypot(tx - last.x, ty - last.y) >= minStep && pts.length < MAX_DRAFT_POINTS) {
      pts.push({ x: tx, y: ty });
    }

    // 3. Check magnetic runway entrance snap (verified physically flyable at aircraft's real turning radius)
    const snapRwy = checkDraftRunwaySnap(ac, tx, ty);
    if (snapRwy && (!inTutorial || snapRwy.id === 'blue')) {
      const candidatePts =
        Math.hypot(tx - pts[pts.length - 1].x, ty - pts[pts.length - 1].y) > 2
          ? pts.concat([{ x: tx, y: ty }])
          : pts;
      const corridorOk = !inTutorial || tutorial.evaluateCorridor(candidatePts).ok;
      if (corridorOk && testRunwayLandable(ac, candidatePts, snapRwy)) {
        ac.draftLockedRunwayId = snapRwy.id;
        const anchor = getRunwayLockAnchor(snapRwy, world.scale);
        if (snapRwy.kind === 'runway') {
          ac.draftSnapTarget = {
            x: anchor.x,
            y: anchor.y,
            leadX: snapRwy.entryX,
            leadY: snapRwy.entryY,
            heading: snapRwy.heading,
          };
        } else {
          ac.draftSnapTarget = { x: anchor.x, y: anchor.y };
        }
        snapRwy.pulseBoost = 0.75;
        if (inTutorial) {
          tutorial.setPrompt(ONBOARDING_TIPS.tutorialLocked, 'locked', '');
        }
        audio.play('snap', { volume: 0.74 });
        platform.vibrate('light');
      }
    }

    return true;
  }

  function handleTouchEnd(t) {
    const session = activeDraws.get(t.id);
    if (!session) return;

    const ac = session.ac;
    ac.selected = false;
    activeDraws.delete(t.id);

    const inTutorial = !!(tutorial && tutorial.isBlocking);
    if (inTutorial) {
      const wasDraftLocked = !!ac.draftLockedRunwayId;
      const result = tutorial.validateTutorialRelease(
        ac,
        ac.draftPath,
        session.hasDragged,
        wasDraftLocked
      );
      if (result.ok && result.baked && result.baked.points.length >= 2) {
        ac.path = result.baked.points;
        ac.pathCursor = 0;
        ac.pathSegDist = 0;
        ac.pathTraveled = 0;
        ac.pathEndAngle = result.baked.endAngle;
        ac.lockedRunwayId = result.runway.id;
        hasDrawnPath = true;
        if (!wasDraftLocked) {
          result.runway.pulseBoost = 0.8;
          audio.play('snap', { volume: 0.74 });
          platform.vibrate('light');
        }
        clearDraft(ac);
        tutorial.complete();
        return;
      }

      // Invalid or incomplete tutorial trace: reject silently without moving the plane and give a crisp cue
      clearDraft(ac);
      const blueRwy = world.getRunwayById('blue');
      if (result.reason === 'tap') {
        tutorial.setPrompt(
          ONBOARDING_TIPS.tutorialRetryTap,
          'retry',
          ONBOARDING_TIPS.tutorialRetryTapSub
        );
      } else if (result.reason === 'angle') {
        if (blueRwy) blueRwy.pulseBoost = 0.85;
        if (tutorial.triggerAngleWarn) tutorial.triggerAngleWarn();
        tutorial.setPrompt(
          ONBOARDING_TIPS.tutorialRetryAngle,
          'retry',
          ONBOARDING_TIPS.tutorialRetryAngleSub
        );
      } else if (result.reason === 'corridor') {
        if (tutorial.triggerAngleWarn) tutorial.triggerAngleWarn();
        tutorial.setPrompt(
          ONBOARDING_TIPS.tutorialRetryCorridor,
          'retry',
          ONBOARDING_TIPS.tutorialRetryCorridorSub
        );
      } else {
        tutorial.setPrompt(
          ONBOARDING_TIPS.tutorialRetryShort,
          'retry',
          ONBOARDING_TIPS.tutorialRetryShortSub
        );
      }
      return;
    }

    if (session.hasDragged && ac.draftPath && ac.draftPath.length >= 2 && !ac.landed && !ac.done) {
      const wasDraftLocked = !!ac.draftLockedRunwayId;
      let snapRunway = ac.draftLockedRunwayId ? world.getRunwayById(ac.draftLockedRunwayId) : null;
      if (!snapRunway) {
        const endPt = ac.draftPath[ac.draftPath.length - 1];
        snapRunway = checkDraftRunwaySnap(ac, endPt.x, endPt.y);
      }

      const baked = bakeCurvaturePath(
        ac.x,
        ac.y,
        ac.angle,
        ac.draftPath,
        getAircraftTurnRadius(ac),
        {
          scale: world.scale,
          stepSize: 4 * world.scale,
          snapRunway,
          worldWidth: world.width,
          worldHeight: world.height,
        }
      );

      if (baked.points.length >= 2) {
        ac.path = baked.points;
        ac.pathCursor = 0;
        ac.pathSegDist = 0;
        ac.pathTraveled = 0;
        ac.pathEndAngle = baked.endAngle;
        ac.lockedRunwayId = baked.lockedRunway && snapRunway ? snapRunway.id : null;
        if (ac.lockedRunwayId && !wasDraftLocked) {
          snapRunway.pulseBoost = 0.75;
          audio.play('snap', { volume: 0.74 });
          platform.vibrate('light');
        } else if (!ac.lockedRunwayId) {
          detectUnlockedStrokeFeedback(ac, ac.draftPath);
        }
      } else {
        clearAircraftPath(ac);
      }
    }

    clearDraft(ac);
  }

  function update() {
    for (const [tid, session] of activeDraws.entries()) {
      const ac = session.ac;
      if (ac.landed || ac.done) {
        ac.selected = false;
        clearDraft(ac);
        activeDraws.delete(tid);
      }
    }
  }

  function getHighlightedRunwayIds() {
    const set = new Set();
    for (const session of activeDraws.values()) {
      const ac = session.ac;
      if (!ac.landed && !ac.done) {
        world.getMatchingRunways(ac.type).forEach((r) => set.add(r.id));
      }
    }
    return set;
  }

  function getDraftLockedRunwayIds() {
    const set = new Set();
    for (const session of activeDraws.values()) {
      const ac = session.ac;
      if (!ac.landed && !ac.done && ac.draftLockedRunwayId) {
        set.add(ac.draftLockedRunwayId);
      }
    }
    return set;
  }

  return {
    get hasDrawnPath() {
      return hasDrawnPath;
    },
    isDrawing,
    setFeedbackHandler,
    clearActiveInteractions,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    update,
    getHighlightedRunwayIds,
    getDraftLockedRunwayIds,
  };
}
