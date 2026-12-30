import { ONBOARDING_TIPS } from './constants.js';
import {
  bakeCurvaturePath,
  getAircraftTurnRadius,
  getRunwayLockAnchor,
} from './path.js';

const GUIDE_LOOP_SEC = 2.6;
const FADE_OUT_SEC = 0.36;

/**
 * Interactive spotlight-mask onboarding controller (Scheme A - single-step swipe trace):
 * - Freezes the world with 1 blue airliner in the lower-right ocean
 * - Dims the background via a cached offscreen spotlight mask illuminating the plane,
 *   curved southern approach corridor, and Blue Runway 36 entrance
 * - Plays a looping vector finger-slide animation along the exact flyable arc
 * - Enforces tracing from the plane along the corridor into the runway entrance at the
 *   proper approach angle; any invalid tap/drag is ignored with a brief corrective cue
 */
export function createTutorial({ platform, world }) {
  let phase = 'idle'; // 'idle' | 'waiting_draw' | 'fade_out'
  let maskAlpha = 0;
  let animTime = 0;
  let nudgeTimer = 0;
  let angleWarnTimer = 0;
  let promptText = ONBOARDING_TIPS.tutorialIdle;
  let promptSubText = ONBOARDING_TIPS.tutorialIdleSub;
  let promptTone = 'normal'; // 'normal' | 'locked' | 'retry'
  let targetAircraftId = null;

  let startPose = null;
  let guidePoints = [];
  let guideCumS = [];
  let guideTotalLen = 0;
  let maskCanvas = null;

  function isCompleted() {
    return !!platform.getStorage('tutorialDone', false);
  }

  function markCompleted() {
    platform.setStorage('tutorialDone', true);
  }

  function computeGuideSetup() {
    const rwy = world.getRunwayById('blue');
    if (!rwy) return null;

    const s = world.scale;
    const safeBottom = platform.safeBottom || 16;
    const availBelow = Math.max(116 * s, world.height - rwy.entryY - safeBottom);
    const arcDrop = Math.max(76 * s, Math.min(130 * s, availBelow * 0.56));
    const arcBottomY = Math.min(world.height - safeBottom - 36 * s, rwy.entryY + arcDrop);

    const startX = Math.min(world.width - 48 * s, rwy.entryX + 158 * s);
    const startY = Math.min(arcBottomY - 12 * s, rwy.entryY + arcDrop * 0.80);

    // Cubic Bezier from lower-right ocean sweeping south and aligning dead-straight northbound into RWY 36
    const p0 = { x: startX, y: startY };
    const p1 = { x: rwy.entryX + (startX - rwy.entryX) * 0.52, y: arcBottomY + 10 * s };
    const p2 = { x: rwy.entryX, y: arcBottomY + 4 * s };
    const p3 = { x: rwy.entryX, y: rwy.entryY + 30 * s };

    const startAngle = Math.atan2(p1.y - p0.y, p1.x - p0.x);

    const rawPts = [];
    const steps = 22;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const x =
        mt * mt * mt * p0.x +
        3 * mt * mt * t * p1.x +
        3 * mt * t * t * p2.x +
        t * t * t * p3.x;
      const y =
        mt * mt * mt * p0.y +
        3 * mt * mt * t * p1.y +
        3 * mt * t * t * p2.y +
        t * t * t * p3.y;
      rawPts.push({ x, y });
    }
    rawPts.push({ x: rwy.entryX, y: rwy.entryY });

    // Bake with the exact airliner minimum turning radius so the visual curve is 100% flyable
    const airlinerRadius = (48 * s) / 1.42;
    const baked = bakeCurvaturePath(startX, startY, startAngle, rawPts, airlinerRadius, {
      scale: s,
      stepSize: 4 * s,
      snapRunway: rwy,
      worldWidth: world.width,
      worldHeight: world.height,
    });

    const pts = baked.points.length >= 2 ? baked.points : rawPts;
    const cumS = [0];
    let totalLen = 0;
    for (let i = 1; i < pts.length; i++) {
      totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      cumS.push(totalLen);
    }

    return {
      runway: rwy,
      startPose: { x: startX, y: startY, angle: startAngle },
      points: pts,
      cumS,
      totalLen,
    };
  }

  function rebuildMaskCanvas() {
    const rwy = world.getRunwayById('blue');
    if (!rwy || !startPose || guidePoints.length < 2) {
      maskCanvas = null;
      return;
    }

    const w = world.width;
    const h = world.height;
    const dpr = platform.dpr;
    const s = world.scale;

    const c = platform.createOffscreenCanvas(w * dpr, h * dpr);
    const mctx = c.getContext('2d');
    mctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Calm maritime dim veil
    mctx.fillStyle = 'rgba(7, 24, 38, 0.58)';
    mctx.fillRect(0, 0, w, h);

    // 2. Soft feathered spotlight cutouts over plane, approach curve, and RWY 36 south entrance
    mctx.globalCompositeOperation = 'destination-out';
    mctx.lineCap = 'round';
    mctx.lineJoin = 'round';

    const strokeGuide = (lineW, alpha) => {
      mctx.strokeStyle = `rgba(0, 0, 0, ${alpha})`;
      mctx.lineWidth = lineW;
      mctx.beginPath();
      mctx.moveTo(guidePoints[0].x, guidePoints[0].y);
      for (let i = 1; i < guidePoints.length; i++) {
        mctx.lineTo(guidePoints[i].x, guidePoints[i].y);
      }
      mctx.stroke();
    };

    // Smooth 10-step soft feather along the curved corridor (zero visible rings, 100% WeChat Canvas compatible)
    const featherSteps = 9;
    for (let i = 0; i < featherSteps; i++) {
      const t = i / (featherSteps - 1);
      const wBand = (104 - t * 50) * s;
      const aBand = 0.08 + t * 0.14;
      strokeGuide(wBand, aBand.toFixed(3));
    }
    strokeGuide(50 * s, 1.0);

    const punchRadial = (cx, cy, rInner, rOuter) => {
      const grad = mctx.createRadialGradient(cx, cy, rInner, cx, cy, rOuter);
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.72)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      mctx.fillStyle = grad;
      mctx.beginPath();
      mctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
      mctx.fill();
    };

    // Plane spotlight
    punchRadial(startPose.x, startPose.y, 24 * s, 58 * s);
    // Runway threshold + approach angle cone + flanking '入口' / '有效进近角度' labels
    punchRadial(rwy.entryX + 4 * s, rwy.entryY + 16 * s, 58 * s, 108 * s);
    punchRadial(rwy.entryX, rwy.entryY - 22 * s, 26 * s, 60 * s);

    mctx.globalCompositeOperation = 'source-over';
    maskCanvas = c;
  }

  function start(ac) {
    const setup = computeGuideSetup();
    if (!setup) {
      phase = 'idle';
      return null;
    }

    startPose = setup.startPose;
    guidePoints = setup.points;
    guideCumS = setup.cumS;
    guideTotalLen = setup.totalLen;

    if (ac) {
      ac.x = startPose.x;
      ac.y = startPose.y;
      ac.angle = startPose.angle;
      ac.hasEnteredScreen = true;
      targetAircraftId = ac.id;
    } else {
      targetAircraftId = null;
    }

    phase = 'waiting_draw';
    maskAlpha = 1;
    animTime = 0;
    nudgeTimer = 0;
    angleWarnTimer = 0;
    promptText = ONBOARDING_TIPS.tutorialIdle;
    promptSubText = ONBOARDING_TIPS.tutorialIdleSub;
    promptTone = 'normal';
    rebuildMaskCanvas();
    return startPose;
  }

  function reset() {
    phase = 'idle';
    maskAlpha = 0;
    animTime = 0;
    nudgeTimer = 0;
    angleWarnTimer = 0;
    targetAircraftId = null;
    maskCanvas = null;
  }

  function handleResize(aircrafts) {
    if (phase !== 'waiting_draw') return;
    const ac = aircrafts ? aircrafts.find((a) => a.id === targetAircraftId) : null;
    start(ac || null);
  }

  function complete() {
    if (phase !== 'waiting_draw') return;
    markCompleted();
    phase = 'fade_out';
    nudgeTimer = 0;
    angleWarnTimer = 0;
  }

  function triggerNudge() {
    if (phase !== 'waiting_draw') return;
    nudgeTimer = 0.55;
    promptText = ONBOARDING_TIPS.tutorialRetryTap;
    promptSubText = ONBOARDING_TIPS.tutorialRetryTapSub;
    promptTone = 'retry';
  }

  function triggerAngleWarn() {
    if (phase !== 'waiting_draw') return;
    angleWarnTimer = 0.9;
  }

  function setPrompt(text, tone = 'normal', subText = '') {
    promptText = text;
    promptTone = tone;
    promptSubText = subText;
  }

  function update(dt) {
    if (phase === 'waiting_draw') {
      animTime += dt;
      if (nudgeTimer > 0) {
        nudgeTimer = Math.max(0, nudgeTimer - dt);
      }
      if (angleWarnTimer > 0) {
        angleWarnTimer = Math.max(0, angleWarnTimer - dt);
      }
    } else if (phase === 'fade_out') {
      maskAlpha = Math.max(0, maskAlpha - dt / FADE_OUT_SEC);
      if (maskAlpha <= 0) {
        phase = 'idle';
        maskCanvas = null;
      }
    }
  }

  function minDistToGuide(x, y) {
    let best = Infinity;
    for (let i = 0; i < guidePoints.length; i++) {
      const d = Math.hypot(x - guidePoints[i].x, y - guidePoints[i].y);
      if (d < best) best = d;
    }
    return best;
  }

  /**
   * Evaluates whether a player's finger stroke follows the southern curved guide
   * corridor rather than cutting straight across the island or entering backwards.
   */
  function evaluateCorridor(draftPoints) {
    if (!draftPoints || draftPoints.length < 2 || guidePoints.length < 2) {
      return { ok: false, reason: 'short' };
    }
    const s = world.scale;
    const rwy = world.getRunwayById('blue');
    const corridorR = 58 * s;
    const hardLimit = 86 * s;

    let insideCount = 0;
    let maxDist = 0;
    let enteredFromWrongSide = false;

    for (let i = 1; i < draftPoints.length; i++) {
      const pt = draftPoints[i];
      const d = minDistToGuide(pt.x, pt.y);
      if (d <= corridorR) insideCount += 1;
      if (d > maxDist) maxDist = d;

      // Reject strokes that cut across the upper/northern portion of the runway
      if (rwy && pt.y < rwy.entryY - 46 * s && Math.abs(pt.x - rwy.entryX) < 52 * s) {
        enteredFromWrongSide = true;
      }
    }

    const total = draftPoints.length - 1;
    const ratio = insideCount / Math.max(1, total);

    if (enteredFromWrongSide) {
      return { ok: false, reason: 'angle' };
    }
    if (maxDist > hardLimit || ratio < 0.72) {
      return { ok: false, reason: 'corridor' };
    }
    return { ok: true, reason: 'ok' };
  }

  function validateTutorialRelease(ac, draftPoints, hasDragged, wasDraftLocked = false) {
    const rwy = world.getRunwayById('blue');
    if (!hasDragged || !draftPoints || draftPoints.length < 2 || !rwy) {
      return { ok: false, reason: 'tap', baked: null };
    }

    const s = world.scale;
    const endPt = draftPoints[draftPoints.length - 1];
    const corridor = evaluateCorridor(draftPoints);

    if (!corridor.ok && corridor.reason === 'angle') {
      return { ok: false, reason: 'angle', baked: null };
    }

    // Verify player actually dragged all the way into the runway entrance zone (never auto-complete halfway strokes!)
    const dirX = Math.cos(rwy.heading);
    const dirY = Math.sin(rwy.heading);
    const relX = endPt.x - rwy.entryX;
    const relY = endPt.y - rwy.entryY;
    const along = relX * dirX + relY * dirY;
    const cross = Math.abs(-relX * dirY + relY * dirX);
    const dEntry = Math.hypot(relX, relY);

    const reachedEntrance =
      wasDraftLocked ||
      dEntry <= rwy.snapRadius ||
      (along >= -30 * s && along <= rwy.length * 0.45 && cross <= rwy.width * 0.95);

    if (!reachedEntrance) {
      const overRunwayWrongEnd =
        Math.abs(endPt.x - rwy.entryX) < rwy.width * 1.4 &&
        endPt.y <= rwy.entryY + 26 * s &&
        endPt.y >= rwy.endY - 12 * s;
      if (overRunwayWrongEnd) {
        return { ok: false, reason: 'angle', baked: null };
      }
      return { ok: false, reason: corridor.ok ? 'short' : 'corridor', baked: null };
    }

    if (!corridor.ok) {
      return { ok: false, reason: 'corridor', baked: null };
    }

    const baked = bakeCurvaturePath(
      ac.x,
      ac.y,
      ac.angle,
      draftPoints,
      getAircraftTurnRadius(ac),
      {
        scale: s,
        stepSize: 4 * s,
        snapRunway: rwy,
        worldWidth: world.width,
        worldHeight: world.height,
      }
    );

    if (baked.lockedRunway) {
      return { ok: true, reason: 'ok', baked, runway: rwy };
    }

    return { ok: false, reason: 'angle', baked: null };
  }

  function sampleGuideAtFraction(frac) {
    if (guidePoints.length === 0) return { x: 0, y: 0, angle: 0, index: 0 };
    if (frac <= 0) return { ...guidePoints[0], index: 0 };
    if (frac >= 1) {
      const last = guidePoints[guidePoints.length - 1];
      return { ...last, index: guidePoints.length - 1 };
    }

    const targetS = frac * guideTotalLen;
    let lo = 0;
    let hi = guideCumS.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (guideCumS[mid] <= targetS) lo = mid;
      else hi = mid;
    }
    const span = Math.max(1e-5, guideCumS[hi] - guideCumS[lo]);
    const t = (targetS - guideCumS[lo]) / span;
    const p0 = guidePoints[lo];
    const p1 = guidePoints[hi];
    return {
      x: p0.x + (p1.x - p0.x) * t,
      y: p0.y + (p1.y - p0.y) * t,
      angle: Math.atan2(p1.y - p0.y, p1.x - p0.x),
      index: lo,
    };
  }

  function drawMask(ctx) {
    if (phase === 'idle' || maskAlpha <= 0.01) return;
    if (!maskCanvas) rebuildMaskCanvas();
    if (!maskCanvas) return;

    ctx.save();
    ctx.globalAlpha = maskAlpha;
    ctx.drawImage(maskCanvas, 0, 0, world.width, world.height);
    ctx.restore();
  }

  function drawGuide(ctx, time, isPlayerDrawing) {
    if (phase !== 'waiting_draw' || guidePoints.length < 2) return;
    const s = world.scale;
    const rwy = world.getRunwayById('blue');
    if (!rwy) return;
    const lockAnchor = getRunwayLockAnchor(rwy, s);

    ctx.save();

    // 0. Visual valid approach-angle funnel cone at Blue Runway 36 south entrance
    //    Clearly communicates that aircraft must align within the approach angle window to land!
    {
      const coneAxis = rwy.heading + Math.PI; // Opens southward (opposite landing direction)
      const halfAngle = 0.54; // ~±31 deg valid approach sector matching landing gate
      const coneR = 72 * s;
      const isLockedTone = promptTone === 'locked';
      const warnPulse = angleWarnTimer > 0 ? Math.sin((angleWarnTimer / 0.9) * Math.PI * 3) * 0.5 + 0.5 : 0;
      const idleBreath = 0.5 + 0.5 * Math.sin(time * 3.4);

      ctx.save();
      ctx.translate(rwy.entryX, rwy.entryY);

      // Soft translucent angular sector fill with crisp visibility against sand & shallow reef
      const coneGrad = ctx.createRadialGradient(0, 0, 6 * s, 0, 0, coneR);
      if (angleWarnTimer > 0) {
        coneGrad.addColorStop(0, `rgba(245, 158, 11, ${(0.36 + warnPulse * 0.16).toFixed(3)})`);
        coneGrad.addColorStop(0.75, `rgba(245, 158, 11, ${(0.18 + warnPulse * 0.08).toFixed(3)})`);
        coneGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      } else if (isLockedTone) {
        coneGrad.addColorStop(0, 'rgba(100, 172, 162, 0.38)');
        coneGrad.addColorStop(0.78, 'rgba(100, 172, 162, 0.18)');
        coneGrad.addColorStop(1, 'rgba(100, 172, 162, 0)');
      } else {
        coneGrad.addColorStop(0, `rgba(16, 42, 61, ${(0.28 + idleBreath * 0.08).toFixed(3)})`);
        coneGrad.addColorStop(0.72, `rgba(16, 42, 61, ${(0.16 + idleBreath * 0.05).toFixed(3)})`);
        coneGrad.addColorStop(1, 'rgba(16, 42, 61, 0)');
      }
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, coneR, coneAxis - halfAngle, coneAxis + halfAngle);
      ctx.closePath();
      ctx.fill();

      // Dashed left & right angular boundary rays + outer angle arc
      const rayColor =
        angleWarnTimer > 0
          ? `rgba(251, 191, 36, ${(0.82 + warnPulse * 0.18).toFixed(3)})`
          : isLockedTone
          ? 'rgba(125, 192, 182, 0.92)'
          : `rgba(242, 246, 248, ${(0.72 + idleBreath * 0.18).toFixed(3)})`;
      ctx.strokeStyle = rayColor;
      ctx.lineWidth = 1.8 * s;
      ctx.setLineDash([4.5 * s, 3.8 * s]);
      for (const side of [-1, 1]) {
        const a = coneAxis + side * halfAngle;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 10 * s, Math.sin(a) * 10 * s);
        ctx.lineTo(Math.cos(a) * (coneR - 3 * s), Math.sin(a) * (coneR - 3 * s));
        ctx.stroke();
      }
      // Subtle curved angle arc connecting both boundary rays
      ctx.beginPath();
      ctx.arc(0, 0, coneR * 0.78, coneAxis - halfAngle, coneAxis + halfAngle);
      ctx.stroke();
      ctx.setLineDash([]);

      // Crisp "有效进近角度" micro-tag flanking the right ray (balances left-side '入口' pill with zero overlap)
      if (!isLockedTone) {
        const tagText = '有效进近角度';
        ctx.font = `600 ${Math.round(9.2 * s)}px "PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif`;
        const tw = ctx.measureText(tagText).width;
        const bw = Math.ceil(tw + 11 * s);
        const bh = 17 * s;
        const tagMidY = 34 * s;
        const rightRayX = tagMidY * Math.tan(halfAngle);
        const bx = Math.round(rightRayX + 9 * s);
        const by = Math.round(tagMidY - bh * 0.5);

        // Short horizontal leader tick connecting the right boundary ray to the tag
        ctx.strokeStyle = angleWarnTimer > 0 ? 'rgba(251, 191, 36, 0.85)' : 'rgba(242, 246, 248, 0.72)';
        ctx.lineWidth = 1.2 * s;
        ctx.beginPath();
        ctx.moveTo(rightRayX + 1.5 * s, tagMidY);
        ctx.lineTo(bx - 1 * s, tagMidY);
        ctx.stroke();

        ctx.fillStyle = angleWarnTimer > 0 ? 'rgba(166, 135, 87, 0.94)' : 'rgba(16, 42, 61, 0.88)';
        ctx.beginPath();
        const r = Math.max(2.5, 3.5 * s);
        ctx.moveTo(bx + r, by);
        ctx.arcTo(bx + bw, by, bx + bw, by + bh, r);
        ctx.arcTo(bx + bw, by + bh, bx, by + bh, r);
        ctx.arcTo(bx, by + bh, bx, by, r);
        ctx.arcTo(bx, by, bx + bw, by, r);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#F2F6F8';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tagText, bx + bw * 0.5, by + bh * 0.5 + 0.4 * s);
      }

      ctx.restore();
    }

    // 1. Subtle static curved guide track (dims slightly while player is actively drawing)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = isPlayerDrawing
      ? 'rgba(242, 246, 248, 0.24)'
      : 'rgba(242, 246, 248, 0.44)';
    ctx.lineWidth = 2.6 * s;
    ctx.setLineDash([7 * s, 6 * s]);
    ctx.lineDashOffset = -time * 22 * s;
    ctx.beginPath();
    ctx.moveTo(guidePoints[0].x, guidePoints[0].y);
    for (let i = 1; i < guidePoints.length; i++) {
      ctx.lineTo(guidePoints[i].x, guidePoints[i].y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Small directional vector chevrons along the arc so curvature direction is unmistakable
    const chevronFracs = [0.28, 0.58, 0.84];
    for (let i = 0; i < chevronFracs.length; i++) {
      const sample = sampleGuideAtFraction(chevronFracs[i]);
      ctx.save();
      ctx.translate(sample.x, sample.y);
      ctx.rotate(sample.angle);
      ctx.fillStyle = isPlayerDrawing
        ? 'rgba(242, 246, 248, 0.34)'
        : 'rgba(242, 246, 248, 0.72)';
      const sz = 4.6 * s;
      ctx.beginPath();
      ctx.moveTo(sz, 0);
      ctx.lineTo(-sz * 0.7, -sz * 0.78);
      ctx.lineTo(-sz * 0.3, 0);
      ctx.lineTo(-sz * 0.7, sz * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 2. Attention pulse ring around tutorial airliner (gentle idle pulse, stronger when user taps elsewhere)
    if (startPose && !isPlayerDrawing) {
      const idlePulse = (time * 1.15) % 1;
      ctx.strokeStyle = `rgba(242, 246, 248, ${((1 - idlePulse) * 0.52).toFixed(3)})`;
      ctx.lineWidth = 2.0 * s;
      ctx.beginPath();
      ctx.arc(startPose.x, startPose.y, (20 + idlePulse * 16) * s, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (startPose && nudgeTimer > 0) {
      const nt = 1 - nudgeTimer / 0.55;
      ctx.strokeStyle = `rgba(125, 192, 182, ${((1 - nt) * 0.95).toFixed(3)})`;
      ctx.lineWidth = 3.0 * s;
      ctx.beginPath();
      ctx.arc(startPose.x, startPose.y, (22 + nt * 26) * s, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. Looping animated finger slide gesture (pauses cleanly while player is actively dragging)
    if (!isPlayerDrawing) {
      const loopU = (animTime % GUIDE_LOOP_SEC) / GUIDE_LOOP_SEC;
      let progress = 0;
      let fingerAlpha = 1;
      let pressScale = 1;
      let rippleT = -1;
      let lockPulseT = -1;

      if (loopU < 0.14) {
        // Touch down onto airliner
        const u = loopU / 0.14;
        progress = 0;
        fingerAlpha = Math.min(1, u / 0.45);
        pressScale = 1.12 - 0.16 * u;
        rippleT = u;
      } else if (loopU < 0.74) {
        // Smooth ease-in-out slide along exact curved trajectory into runway entrance
        const u = (loopU - 0.14) / 0.60;
        progress = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        pressScale = 0.96;
      } else if (loopU < 0.90) {
        // Arrive & trigger lock flash at runway entrance, then lift finger
        const u = (loopU - 0.74) / 0.16;
        progress = 1;
        pressScale = 0.96 + 0.12 * u;
        fingerAlpha = Math.max(0, 1 - Math.max(0, (u - 0.45) / 0.55));
        lockPulseT = u;
      } else {
        // Brief breathing gap before looping
        fingerAlpha = 0;
      }

      if (progress > 0.01 && fingerAlpha > 0.02) {
        const cur = sampleGuideAtFraction(progress);
        // Illuminated active trail following behind the sliding fingertip
        ctx.save();
        ctx.globalAlpha = fingerAlpha * 0.85;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        ctx.strokeStyle = 'rgba(100, 172, 162, 0.36)';
        ctx.lineWidth = 8.5 * s;
        ctx.beginPath();
        ctx.moveTo(guidePoints[0].x, guidePoints[0].y);
        for (let i = 1; i <= cur.index; i++) {
          ctx.lineTo(guidePoints[i].x, guidePoints[i].y);
        }
        ctx.lineTo(cur.x, cur.y);
        ctx.stroke();

        ctx.strokeStyle = '#F2F6F8';
        ctx.lineWidth = 3.0 * s;
        ctx.stroke();
        ctx.restore();
      }

      // Touchdown ripple on aircraft
      if (rippleT >= 0 && startPose) {
        ctx.strokeStyle = `rgba(242, 246, 248, ${((1 - rippleT) * 0.75).toFixed(3)})`;
        ctx.lineWidth = 2.0 * s;
        ctx.beginPath();
        ctx.arc(startPose.x, startPose.y, (8 + rippleT * 18) * s, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Lock confirmation flash at runway anchor
      if (lockPulseT >= 0) {
        const a = Math.sin(lockPulseT * Math.PI);
        ctx.strokeStyle = `rgba(100, 172, 162, ${(a * 0.95).toFixed(3)})`;
        ctx.lineWidth = 2.6 * s;
        ctx.beginPath();
        ctx.arc(lockAnchor.x, lockAnchor.y, (9 + lockPulseT * 16) * s, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = `rgba(242, 246, 248, ${(a * 0.95).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(lockAnchor.x, lockAnchor.y, 4.5 * s, 0, Math.PI * 2);
        ctx.fill();
      }

      if (fingerAlpha > 0.02) {
        const pt = sampleGuideAtFraction(progress);
        drawVectorFingerCursor(ctx, pt.x, pt.y, s, fingerAlpha, pressScale);
      }
    }

    ctx.restore();
  }

  /**
   * Minimalist vector pointing-hand cursor (cloud-white with crisp maritime outline),
   * anchored so the index fingertip rests directly on (x, y).
   */
  function drawVectorFingerCursor(ctx, x, y, s, alpha, scaleMul) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(s * scaleMul, s * scaleMul);

    // Subtle fingertip touch contact halo
    ctx.fillStyle = 'rgba(100, 172, 162, 0.36)';
    ctx.beginPath();
    ctx.arc(0, 0, 7.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F2F6F8';
    ctx.beginPath();
    ctx.arc(0, 0, 3.0, 0, Math.PI * 2);
    ctx.fill();

    // Stylized pointing hand angled slightly downward-right so fingertip kisses (0, 0)
    ctx.rotate(-0.24);
    ctx.translate(0, 2);

    ctx.fillStyle = '#F2F6F8';
    ctx.strokeStyle = '#102A3D';
    ctx.lineWidth = 1.9;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    ctx.beginPath();
    // Index finger tip -> right side -> curled middle/ring/pinky -> palm -> thumb -> back up index
    ctx.moveTo(-2.8, 1.5);
    ctx.quadraticCurveTo(0, -3.2, 2.8, 1.5);
    ctx.lineTo(3.1, 11.2);
    // Middle finger knuckle
    ctx.quadraticCurveTo(6.2, 9.8, 7.8, 12.2);
    // Ring finger knuckle
    ctx.quadraticCurveTo(10.6, 11.0, 12.0, 13.8);
    // Pinky knuckle & outer palm curve
    ctx.quadraticCurveTo(14.5, 13.4, 15.0, 16.5);
    ctx.lineTo(14.2, 23.8);
    ctx.quadraticCurveTo(13.2, 29.8, 6.2, 30.2);
    ctx.lineTo(0.8, 30.2);
    ctx.quadraticCurveTo(-5.2, 29.8, -7.8, 23.8);
    // Thumb tucked naturally on left
    ctx.lineTo(-10.8, 17.6);
    ctx.quadraticCurveTo(-12.2, 14.4, -9.2, 13.2);
    ctx.quadraticCurveTo(-6.8, 12.4, -4.6, 15.2);
    ctx.lineTo(-3.1, 17.0);
    ctx.lineTo(-2.8, 1.5);
    ctx.closePath();

    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  return {
    get phase() {
      return phase;
    },
    get isBlocking() {
      return phase === 'waiting_draw';
    },
    get isVisible() {
      return phase === 'waiting_draw' || phase === 'fade_out';
    },
    get targetAircraftId() {
      return targetAircraftId;
    },
    get promptText() {
      return promptText;
    },
    get promptSubText() {
      return promptSubText;
    },
    get promptTone() {
      return promptTone;
    },
    get guidePoints() {
      return guidePoints;
    },
    isCompleted,
    markCompleted,
    start,
    reset,
    complete,
    triggerNudge,
    triggerAngleWarn,
    setPrompt,
    handleResize,
    update,
    evaluateCorridor,
    validateTutorialRelease,
    drawMask,
    drawGuide,
  };
}
