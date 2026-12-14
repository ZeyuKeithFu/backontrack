/**
 * Pure geometric utilities for smooth curvature-constrained flight paths:
 * - Converts finger-drawn draft strokes into flyable static paths obeying exact
 *   minimum turning radius R = v / omega via Butterworth-damped proportional Pure Pursuit
 * - Preserves straight lines (kappa = 0) and gentle curves (kappa < 1/R) with zero
 *   unnecessary opposite-direction semicircles
 * - Supports smooth runway centerline capture with exact landing-gate verification
 * - Retains exact Dubins CSC for title-screen ambient approach generation
 */

const TWO_PI = Math.PI * 2;

export function normalizeAngle(a) {
  while (a > Math.PI) a -= TWO_PI;
  while (a < -Math.PI) a += TWO_PI;
  return a;
}

export function angleDiff(from, to) {
  return normalizeAngle(to - from);
}

export function mod2pi(a) {
  const m = a % TWO_PI;
  return m < 0 ? m + TWO_PI : m;
}

/**
 * Computes an aircraft's exact physical minimum turning radius R = v / omega.
 */
export function getAircraftTurnRadius(ac) {
  return ac.speed / Math.max(0.1, ac.spec.turnRate);
}

/**
 * Returns the exact fixed lock anchor point on a runway or helipad so draft snap
 * and every baked flight path terminate at the exact same pixel.
 */
export function getRunwayLockAnchor(runway, scale) {
  if (runway.kind === 'helipad') {
    return { x: runway.entryX, y: runway.entryY };
  }
  const dirX = Math.cos(runway.heading);
  const dirY = Math.sin(runway.heading);
  const along = 16 * scale;
  return {
    x: runway.entryX + dirX * along,
    y: runway.entryY + dirY * along,
  };
}

/**
 * Smoothly blends the tail of a baked path onto an exact fixed anchor point (tx, ty)
 * using C1 cubic Hermite easing so every locked trajectory ends at the identical pixel
 * without any sharp kink.
 */
function blendPathTailToAnchor(pts, anchorX, anchorY) {
  if (!pts || pts.length < 2) return;
  const last = pts[pts.length - 1];
  const errX = anchorX - last.x;
  const errY = anchorY - last.y;
  const errDist = Math.hypot(errX, errY);

  if (errDist > 1e-4) {
    // Spread endpoint correction gently over a wide smooth tail (never moving pts[0]!)
    const maxBlend = pts.length - 1;
    const blendSpan = Math.min(maxBlend, Math.max(14, Math.round(errDist * 4.5 + 14)));
    const startIdx = pts.length - 1 - blendSpan;

    for (let i = startIdx + 1; i < pts.length; i++) {
      const t = (i - startIdx) / blendSpan;
      const w = t * t * (3 - 2 * t); // C1 smoothstep
      pts[i].x += errX * w;
      pts[i].y += errY * w;
    }

    // Recompute smooth vertex tangent angles consistently along the blended tail
    for (let i = Math.max(1, startIdx); i < pts.length - 1; i++) {
      const prev = pts[i - 1];
      const next = pts[i + 1];
      if (Math.hypot(next.x - prev.x, next.y - prev.y) > 1e-4) {
        pts[i].angle = normalizeAngle(Math.atan2(next.y - prev.y, next.x - prev.x));
      }
    }
  }

  // Pin exact final coordinates with smooth extrapolated tangent consistent with curve arc
  const end = pts[pts.length - 1];
  end.x = anchorX;
  end.y = anchorY;
  const prev = pts[pts.length - 2];
  if (Math.hypot(end.x - prev.x, end.y - prev.y) > 1e-4) {
    const chordAng = Math.atan2(end.y - prev.y, end.x - prev.x);
    end.angle = normalizeAngle(prev.angle + 2 * angleDiff(prev.angle, chordAng));
  }
}

/**
 * Checks whether pose (x, y, angle) lies inside a runway's landing trigger gate
 * (matching checkRunwayLanding in aircraft.js).
 */
function isPoseInRunwayGate(x, y, angle, runway, scale) {
  if (runway.kind === 'helipad') {
    return Math.hypot(x - runway.entryX, y - runway.entryY) <= runway.entryRadius * 0.85;
  }
  const dirX = Math.cos(runway.heading);
  const dirY = Math.sin(runway.heading);
  const relX = x - runway.entryX;
  const relY = y - runway.entryY;
  const along = relX * dirX + relY * dirY;
  const cross = Math.abs(-relX * dirY + relY * dirX);
  return (
    along >= -3 * scale &&
    along <= 32 * scale &&
    cross <= runway.width * 0.68 &&
    Math.abs(angleDiff(angle, runway.heading)) < 0.68
  );
}

/**
 * Resamples a polyline to uniform spacing and returns { pts, cumS, totalLen }.
 */
function resamplePolyline(rawPts, spacing) {
  if (!rawPts || rawPts.length === 0) {
    return { pts: [], cumS: [], totalLen: 0 };
  }
  if (rawPts.length === 1) {
    return { pts: [{ x: rawPts[0].x, y: rawPts[0].y }], cumS: [0], totalLen: 0 };
  }

  const pts = [{ x: rawPts[0].x, y: rawPts[0].y }];
  const cumS = [0];
  let total = 0;
  let carry = 0;

  for (let i = 1; i < rawPts.length; i++) {
    let ax = rawPts[i - 1].x;
    let ay = rawPts[i - 1].y;
    const bx = rawPts[i].x;
    const by = rawPts[i].y;
    let segLen = Math.hypot(bx - ax, by - ay);
    if (segLen < 1e-4) continue;
    const ux = (bx - ax) / segLen;
    const uy = (by - ay) / segLen;

    while (carry + segLen >= spacing) {
      const need = spacing - carry;
      ax += ux * need;
      ay += uy * need;
      segLen -= need;
      total += spacing;
      pts.push({ x: ax, y: ay });
      cumS.push(total);
      carry = 0;
    }
    carry += segLen;
  }

  const lastRaw = rawPts[rawPts.length - 1];
  const lastOut = pts[pts.length - 1];
  const rem = Math.hypot(lastRaw.x - lastOut.x, lastRaw.y - lastOut.y);
  if (rem > 0.5) {
    total += rem;
    pts.push({ x: lastRaw.x, y: lastRaw.y });
    cumS.push(total);
  }
  return { pts, cumS, totalLen: total };
}

/**
 * Light interior Laplacian smoothing (preserves pinned endpoints while removing finger jitter).
 */
function smoothPolyline(pts, passes = 2) {
  if (pts.length <= 2) return pts.map((p) => ({ x: p.x, y: p.y }));
  let cur = pts.map((p) => ({ x: p.x, y: p.y }));
  for (let pass = 0; pass < passes; pass++) {
    const next = [{ x: cur[0].x, y: cur[0].y }];
    for (let i = 1; i < cur.length - 1; i++) {
      next.push({
        x: 0.25 * cur[i - 1].x + 0.5 * cur[i].x + 0.25 * cur[i + 1].x,
        y: 0.25 * cur[i - 1].y + 0.5 * cur[i].y + 0.25 * cur[i + 1].y,
      });
    }
    next.push({ x: cur[cur.length - 1].x, y: cur[cur.length - 1].y });
    cur = next;
  }
  return cur;
}

/**
 * Samples a point at exact arc-length s along a resampled polyline { pts, cumS, totalLen }.
 */
function samplePolylineAtS(poly, s) {
  const { pts, cumS, totalLen } = poly;
  if (pts.length === 0) return { x: 0, y: 0 };
  if (s <= 0 || pts.length === 1) return { x: pts[0].x, y: pts[0].y };
  if (s >= totalLen) return { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y };

  // Binary search segment containing s
  let lo = 0;
  let hi = cumS.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cumS[mid] <= s) lo = mid;
    else hi = mid;
  }
  const span = Math.max(1e-6, cumS[hi] - cumS[lo]);
  const t = (s - cumS[lo]) / span;
  return {
    x: pts[lo].x + (pts[hi].x - pts[lo].x) * t,
    y: pts[lo].y + (pts[hi].y - pts[lo].y) * t,
  };
}

/**
 * Builds the cleaned guide polyline from raw finger points starting cleanly from the
 * aircraft's current release position, with optional smooth runway centerline tail.
 */
function buildGuidePolyline(startX, startY, startAngle, rawPoints, snapRunway, scale) {
  const cleaned = [];
  if (rawPoints && rawPoints.length > 0) {
    // Only trim a prefix within the first ~130px of arc length that the plane moved past while dragging
    // (preserves intentional 360° holding loops that come back near the start!)
    let bestStartIdx = 0;
    let bestDist = Infinity;
    let scannedArc = 0;
    for (let i = 0; i < rawPoints.length; i++) {
      if (i > 0) {
        scannedArc += Math.hypot(
          rawPoints[i].x - rawPoints[i - 1].x,
          rawPoints[i].y - rawPoints[i - 1].y
        );
        if (scannedArc > 130 * scale) break;
      }
      const d = Math.hypot(rawPoints[i].x - startX, rawPoints[i].y - startY);
      if (d < bestDist) {
        bestDist = d;
        bestStartIdx = i;
      }
    }

    cleaned.push({ x: startX, y: startY });
    for (let i = bestStartIdx; i < rawPoints.length; i++) {
      const p = rawPoints[i];
      const prev = cleaned[cleaned.length - 1];
      if (Math.hypot(p.x - prev.x, p.y - prev.y) >= 2 * scale) {
        cleaned.push({ x: p.x, y: p.y });
      }
    }
  } else {
    cleaned.push({ x: startX, y: startY });
  }

  // Smooth raw finger jitter on the user-drawn portion before attaching exact runway tail
  const smoothedUser =
    cleaned.length >= 3
      ? smoothPolyline(resamplePolyline(cleaned, 6 * scale).pts, 2)
      : cleaned;

  if (!snapRunway) {
    return resamplePolyline(smoothedUser, 4 * scale);
  }

  if (snapRunway.kind === 'helipad') {
    const tail = smoothedUser.slice();
    const last = tail[tail.length - 1];
    const dPad = Math.hypot(snapRunway.entryX - last.x, snapRunway.entryY - last.y);
    if (dPad > 2 * scale) {
      tail.push({ x: snapRunway.entryX, y: snapRunway.entryY });
    }
    // Small virtual carrot past 'H' along approach tangent keeps lookahead smooth right into center
    const prev = tail.length >= 2 ? tail[tail.length - 2] : { x: startX, y: startY };
    const apAng =
      Math.hypot(snapRunway.entryX - prev.x, snapRunway.entryY - prev.y) > 1
        ? Math.atan2(snapRunway.entryY - prev.y, snapRunway.entryX - prev.x)
        : startAngle;
    tail.push({
      x: snapRunway.entryX + Math.cos(apAng) * 18 * scale,
      y: snapRunway.entryY + Math.sin(apAng) * 18 * scale,
    });
    return resamplePolyline(tail, 4 * scale);
  }

  // Fixed-wing runway: trim any jagged finger points already inside/past threshold, then glide onto centerline
  const dirX = Math.cos(snapRunway.heading);
  const dirY = Math.sin(snapRunway.heading);
  const trimmed = [smoothedUser[0]];
  for (let i = 1; i < smoothedUser.length; i++) {
    const p = smoothedUser[i];
    const along = (p.x - snapRunway.entryX) * dirX + (p.y - snapRunway.entryY) * dirY;
    const dEntry = Math.hypot(p.x - snapRunway.entryX, p.y - snapRunway.entryY);
    if (along > -12 * scale && dEntry < snapRunway.snapRadius * 1.15) {
      break;
    }
    trimmed.push(p);
  }

  // Add gentle centerline lead-in if user's path hasn't reached threshold yet
  const last = trimmed[trimmed.length - 1];
  const lastAlong = (last.x - snapRunway.entryX) * dirX + (last.y - snapRunway.entryY) * dirY;
  if (lastAlong < -34 * scale) {
    trimmed.push({
      x: snapRunway.entryX - dirX * 30 * scale,
      y: snapRunway.entryY - dirY * 30 * scale,
    });
  } else if (lastAlong < -16 * scale) {
    trimmed.push({
      x: snapRunway.entryX - dirX * 14 * scale,
      y: snapRunway.entryY - dirY * 14 * scale,
    });
  }
  trimmed.push({ x: snapRunway.entryX, y: snapRunway.entryY });
  // Extend virtual carrot down centerline so lookahead stays dead-aligned through threshold
  trimmed.push({
    x: snapRunway.entryX + dirX * 64 * scale,
    y: snapRunway.entryY + dirY * 64 * scale,
  });

  return resamplePolyline(trimmed, 4 * scale);
}

/**
 * Converts a finger-drawn raw polyline into a smooth, static world-space flight path
 * strictly obeying the aircraft's real turning radius R = v / omega:
 * - Straight lines stay straight (kappa = 0)
 * - Gentle curves keep their natural low curvature (|kappa| < 1/R) — NO unnecessary double semicircles!
 * - Tight turns clamp smoothly at exact |kappa| = 1/R
 * - Verified landing capture when snapRunway is specified
 */
export function bakeCurvaturePath(startX, startY, startAngle, rawPoints, R, options = {}) {
  const {
    scale = 1,
    stepSize = 4 * scale,
    snapRunway = null,
    worldWidth = 390,
    worldHeight = 760,
    maxPoints = 420,
  } = options;

  const anchor = { x: startX, y: startY, angle: normalizeAngle(startAngle) };
  const guide = buildGuidePolyline(startX, startY, startAngle, rawPoints, snapRunway, scale);
  if (guide.pts.length < 2 || guide.totalLen < stepSize) {
    return { points: [anchor], endAngle: anchor.angle, lockedRunway: false };
  }

  // Pick a clean default turn side for dead-180deg backward drags (prefer stroke bias, else toward screen center)
  let defaultSide = 1;
  {
    const cos0 = Math.cos(startAngle);
    const sin0 = Math.sin(startAngle);
    let bias = 0;
    const probeCount = Math.min(guide.pts.length, 16);
    for (let i = 1; i < probeCount; i++) {
      const dx = guide.pts[i].x - startX;
      const dy = guide.pts[i].y - startY;
      bias += -dx * sin0 + dy * cos0;
    }
    if (Math.abs(bias) > 4 * scale) {
      defaultSide = bias >= 0 ? 1 : -1;
    } else {
      const cx = worldWidth * 0.5 - startX;
      const cy = worldHeight * 0.5 - startY;
      const centerLat = -cx * sin0 + cy * cos0;
      defaultSide = centerLat >= 0 ? 1 : -1;
    }
  }

  // Butterworth-damped Pure Pursuit lookahead (~1.18 R eliminates corner overshoot & S-curve wobble)
  const lookahead = Math.max(16 * scale, R * 1.18);
  const maxCurvature = 1 / Math.max(1, R);
  const windowArc = Math.max(32 * scale, R * 1.25);

  // Determine the true visual end goal (excluding the virtual runway overshoot carrot)
  const rawEndGoal = guide.pts[guide.pts.length - 1];
  const rwyDirX = snapRunway && snapRunway.kind === 'runway' ? Math.cos(snapRunway.heading) : 0;
  const rwyDirY = snapRunway && snapRunway.kind === 'runway' ? Math.sin(snapRunway.heading) : 0;
  const lockAnchor = snapRunway ? getRunwayLockAnchor(snapRunway, scale) : null;
  const anchorAlong = 16 * scale;

  const maxSteps = Math.min(
    maxPoints,
    Math.ceil((guide.totalLen + Math.PI * R * 1.9) / stepSize)
  );

  const out = [anchor];
  let x = startX;
  let y = startY;
  let angle = anchor.angle;
  let guideIdx = 0;
  let minEndDist = Infinity;
  let minHeliDist = Infinity;
  let enteredRunwayGate = false;

  for (let step = 0; step < maxSteps; step++) {
    // 1. Advance monotonic cursor strictly within a local forward arc window (preserves holding loops!)
    let bestJ = guideIdx;
    let bestD2 = Infinity;
    const startArc = guide.cumS[guideIdx];
    for (let j = guideIdx; j < guide.pts.length; j++) {
      if (j > guideIdx && guide.cumS[j] - startArc > windowArc) break;
      const dx = guide.pts[j].x - x;
      const dy = guide.pts[j].y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestJ = j;
      }
    }
    guideIdx = bestJ;

    // Interpolate fractional progress sProg along segment [guideIdx, guideIdx + 1]
    let sProg = guide.cumS[guideIdx];
    if (guideIdx + 1 < guide.pts.length) {
      const a = guide.pts[guideIdx];
      const b = guide.pts[guideIdx + 1];
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const segLen = Math.hypot(vx, vy);
      if (segLen > 1e-4) {
        const proj = Math.max(0, Math.min(segLen, ((x - a.x) * vx + (y - a.y) * vy) / segLen));
        sProg += proj;
      }
    }

    // 2. Check clean termination conditions
    if (snapRunway) {
      if (isPoseInRunwayGate(x, y, angle, snapRunway, scale)) {
        enteredRunwayGate = true;
      }
      if (snapRunway.kind === 'helipad') {
        const dPad = Math.hypot(x - snapRunway.entryX, y - snapRunway.entryY);
        if (dPad <= snapRunway.entryRadius * 0.85) {
          enteredRunwayGate = true;
        }
        if (dPad < minHeliDist) {
          minHeliDist = dPad;
        }
        // Let the visual path reach right to the center of 'H' (or closest pass once inside pad gate)
        if (dPad <= stepSize * 1.15 || (enteredRunwayGate && dPad > minHeliDist + stepSize * 0.35)) {
          break;
        }
      } else if (enteredRunwayGate) {
        const along = (x - snapRunway.entryX) * rwyDirX + (y - snapRunway.entryY) * rwyDirY;
        if (along >= anchorAlong) {
          break;
        }
      }
    } else {
      const distToEnd = Math.hypot(rawEndGoal.x - x, rawEndGoal.y - y);
      if (sProg >= guide.totalLen - stepSize * 1.5 && distToEnd <= stepSize * 1.6) {
        break;
      }
      if (sProg + lookahead >= guide.totalLen - 1e-3) {
        if (distToEnd < minEndDist) {
          minEndDist = distToEnd;
        } else if (minEndDist < R * 0.9 && distToEnd > minEndDist + stepSize * 0.5) {
          // Passed closest approach to endpoint (prevents circling an unreachable tail inside blind circle)
          break;
        }
      }
    }

    // 3. Adaptive Pure Pursuit lookahead: tight on-track (~1.05 R), gently extended when far off-track
    //    so post-U-turn rejoins glide smoothly back onto the line instead of forming sharp S-curves!
    const crossTrackDist = Math.sqrt(bestD2);
    const adaptiveLookahead = lookahead + Math.max(0, crossTrackDist - 6 * scale) * 0.85;
    const sTarget = Math.min(guide.totalLen, sProg + adaptiveLookahead);
    const target = samplePolylineAtS(guide, sTarget);
    const dx = target.x - x;
    const dy = target.y - y;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const fwd = dx * cos + dy * sin;
    const lat = -dx * sin + dy * cos;
    const dist2 = fwd * fwd + lat * lat;

    // 4. Exact proportional Pure Pursuit curvature clamped strictly to [-1/R, +1/R]
    let kappa = 0;
    if (dist2 > 1e-6) {
      if (fwd >= 0) {
        const rawKappa = (2 * lat) / dist2;
        kappa = Math.max(-maxCurvature, Math.min(maxCurvature, rawKappa));
      } else {
        // Target is behind nose: single smooth minimum-radius turn toward target side
        const side = Math.abs(lat) > 0.5 ? Math.sign(lat) : defaultSide;
        kappa = side * maxCurvature;
      }
    }

    // 5. Exact analytical circular-arc integration over arc length stepSize
    const prevX = x;
    const prevY = y;
    const prevAngle = angle;
    const dTheta = kappa * stepSize;
    if (Math.abs(dTheta) < 1e-5) {
      x += cos * stepSize;
      y += sin * stepSize;
    } else {
      const rArc = 1 / kappa;
      const u = rArc * Math.sin(dTheta);
      const v = rArc * (1 - Math.cos(dTheta));
      x += u * cos - v * sin;
      y += u * sin + v * cos;
      angle = normalizeAngle(angle + dTheta);
    }

    // For locked fixed-wing runway approaches, stop cleanly at exact along = anchorAlong (no scrunched final segment)
    if (snapRunway && snapRunway.kind === 'runway' && enteredRunwayGate) {
      const prevAlong = (prevX - snapRunway.entryX) * rwyDirX + (prevY - snapRunway.entryY) * rwyDirY;
      const curAlong = (x - snapRunway.entryX) * rwyDirX + (y - snapRunway.entryY) * rwyDirY;
      if (curAlong >= anchorAlong && curAlong > prevAlong + 1e-4) {
        const frac = Math.max(0, Math.min(1, (anchorAlong - prevAlong) / (curAlong - prevAlong)));
        if (frac > 0.55) {
          out.push({
            x: prevX + (x - prevX) * frac,
            y: prevY + (y - prevY) * frac,
            angle: normalizeAngle(prevAngle + angleDiff(prevAngle, angle) * frac),
          });
        }
        break;
      }
    }

    out.push({ x, y, angle });

    // If chasing a fixed-wing runway that failed to capture even after flying far past it, stop cleanly
    if (snapRunway && snapRunway.kind === 'runway' && sProg >= guide.totalLen - stepSize) {
      const along = (x - snapRunway.entryX) * rwyDirX + (y - snapRunway.entryY) * rwyDirY;
      if (along > 36 * scale || enteredRunwayGate) {
        break;
      }
    }
  }

  // Pin locked runway/helipad trajectory cleanly onto the exact fixed anchor point
  if (snapRunway && enteredRunwayGate && lockAnchor && out.length >= 2) {
    blendPathTailToAnchor(out, lockAnchor.x, lockAnchor.y);
    angle = out[out.length - 1].angle;
  }

  return {
    points: out,
    endAngle: angle,
    lockedRunway: !!(snapRunway && enteredRunwayGate),
  };
}

/**
 * Solves all 4 canonical Dubins CSC paths (PSP, MSM, PSM, MSP) from pose
 * (x0, y0, a0) to pose (x1, y1, a1) with exact turning radius R.
 * Used for clean title-screen ambient approach trajectories.
 */
export function solveDubinsCSC(x0, y0, a0, x1, y1, a1, R) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const D = Math.hypot(dx, dy);
  const d = D / R;
  const psi = D > 1e-6 ? Math.atan2(dy, dx) : a0;

  const alpha = mod2pi(a0 - psi);
  const beta = mod2pi(a1 - psi);
  const ca = Math.cos(alpha);
  const sa = Math.sin(alpha);
  const cb = Math.cos(beta);
  const sb = Math.sin(beta);
  const cosAB = ca * cb + sa * sb;

  const candidates = [];
  const pushCandidate = (type, s1, s2, t, p, q) => {
    if (!Number.isFinite(t) || !Number.isFinite(p) || !Number.isFinite(q)) return;
    if (t < 0 || p < 0 || q < 0) return;
    const cleanAngle = (ang) => (ang > TWO_PI - 1e-6 ? 0 : ang);
    const tc = cleanAngle(t);
    const qc = cleanAngle(q);
    candidates.push({
      type,
      s1,
      s2,
      t: tc,
      p,
      q: qc,
      length: (tc + p + qc) * R,
    });
  };

  {
    const p2 = 2 + d * d - 2 * cosAB + 2 * d * (sa - sb);
    if (p2 >= -1e-9) {
      const p = Math.sqrt(Math.max(0, p2));
      const tmp1 = Math.atan2(cb - ca, d + sa - sb);
      pushCandidate('PSP', 1, 1, mod2pi(-alpha + tmp1), p, mod2pi(beta - tmp1));
    }
  }
  {
    const p2 = 2 + d * d - 2 * cosAB + 2 * d * (sb - sa);
    if (p2 >= -1e-9) {
      const p = Math.sqrt(Math.max(0, p2));
      const tmp1 = Math.atan2(ca - cb, d - sa + sb);
      pushCandidate('MSM', -1, -1, mod2pi(alpha - tmp1), p, mod2pi(-beta + tmp1));
    }
  }
  {
    const p2 = -2 + d * d + 2 * cosAB + 2 * d * (sa + sb);
    if (p2 >= -1e-9) {
      const p = Math.sqrt(Math.max(0, p2));
      const tmp2 = Math.atan2(-ca - cb, d + sa + sb) - Math.atan2(-2, p);
      pushCandidate('PSM', 1, -1, mod2pi(-alpha + tmp2), p, mod2pi(-beta + tmp2));
    }
  }
  {
    const p2 = d * d - 2 + 2 * cosAB - 2 * d * (sa + sb);
    if (p2 >= -1e-9) {
      const p = Math.sqrt(Math.max(0, p2));
      const tmp2 = Math.atan2(ca + cb, d - sa - sb) - Math.atan2(2, p);
      pushCandidate('MSP', -1, 1, mod2pi(alpha - tmp2), p, mod2pi(beta - tmp2));
    }
  }

  candidates.sort((a, b) => a.length - b.length);
  return candidates;
}

export function sampleDubinsCSC(x0, y0, a0, sol, R, stepSize, includeExactEnd = true) {
  const { s1, s2, t, p, q } = sol;
  const L1 = t * R;
  const L2 = p * R;
  const L3 = q * R;
  const totalLen = L1 + L2 + L3;

  const evalArc = (sx, sy, sa, sign, arcDist) => {
    const a = R > 0 ? arcDist / R : 0;
    const u = R * Math.sin(a);
    const v = sign * R * (1 - Math.cos(a));
    const c = Math.cos(sa);
    const s = Math.sin(sa);
    return {
      x: sx + u * c - v * s,
      y: sy + u * s + v * c,
      angle: normalizeAngle(sa + sign * a),
    };
  };

  const endArc1 = evalArc(x0, y0, a0, s1, L1);
  const cosMid = Math.cos(endArc1.angle);
  const sinMid = Math.sin(endArc1.angle);
  const endStr = {
    x: endArc1.x + cosMid * L2,
    y: endArc1.y + sinMid * L2,
    angle: endArc1.angle,
  };

  const sampleAt = (s) => {
    if (s <= L1) return evalArc(x0, y0, a0, s1, s);
    if (s <= L1 + L2) {
      const rem = s - L1;
      return {
        x: endArc1.x + cosMid * rem,
        y: endArc1.y + sinMid * rem,
        angle: endArc1.angle,
      };
    }
    return evalArc(endStr.x, endStr.y, endStr.angle, s2, Math.min(L3, s - L1 - L2));
  };

  const out = [];
  if (totalLen < 1e-4) return out;
  const count = Math.floor(totalLen / stepSize);
  for (let i = 1; i <= count; i++) out.push(sampleAt(i * stepSize));
  if (includeExactEnd) {
    const rem = totalLen - count * stepSize;
    if (out.length === 0 || rem > 0.35) out.push(sampleAt(totalLen));
    else if (rem > 1e-6) out[out.length - 1] = sampleAt(totalLen);
  }
  return out;
}

export function sampleStraightSegment(x0, y0, heading, dist, stepSize, includeExactEnd = true) {
  const out = [];
  if (dist <= 0.35) return out;
  const dirX = Math.cos(heading);
  const dirY = Math.sin(heading);
  const ang = normalizeAngle(heading);
  const count = Math.floor(dist / stepSize);
  for (let i = 1; i <= count; i++) {
    const d = i * stepSize;
    out.push({ x: x0 + dirX * d, y: y0 + dirY * d, angle: ang });
  }
  if (includeExactEnd) {
    const rem = dist - count * stepSize;
    if (out.length === 0 || rem > 0.35) {
      out.push({ x: x0 + dirX * dist, y: y0 + dirY * dist, angle: ang });
    } else if (rem > 1e-6) {
      out[out.length - 1] = { x: x0 + dirX * dist, y: y0 + dirY * dist, angle: ang };
    }
  }
  return out;
}

/**
 * Generates a smooth real-turning-radius path from spawn pose to runway for title-screen ambient aircraft.
 */
export function buildAmbientApproachPath(startX, startY, startAngle, runway, R, scale, stepSize) {
  const anchor = { x: startX, y: startY, angle: normalizeAngle(startAngle) };
  if (runway.kind === 'helipad') {
    const baked = bakeCurvaturePath(
      startX,
      startY,
      startAngle,
      [
        { x: startX, y: startY },
        { x: runway.entryX, y: runway.entryY },
      ],
      R,
      { scale, stepSize, snapRunway: runway }
    );
    return { points: baked.points, endAngle: baked.endAngle };
  }

  const dirX = Math.cos(runway.heading);
  const dirY = Math.sin(runway.heading);
  const leadDist = 20 * scale;
  const gx = runway.entryX - dirX * leadDist;
  const gy = runway.entryY - dirY * leadDist;
  const sols = solveDubinsCSC(startX, startY, startAngle, gx, gy, runway.heading, R);
  if (sols.length === 0) {
    return { points: [anchor], endAngle: anchor.angle };
  }
  const curvePts = sampleDubinsCSC(startX, startY, startAngle, sols[0], R, stepSize, true);
  const straightPts = sampleStraightSegment(
    gx,
    gy,
    runway.heading,
    leadDist + 16 * scale,
    stepSize,
    true
  );
  return {
    points: [anchor, ...curvePts, ...straightPts],
    endAngle: normalizeAngle(runway.heading),
  };
}
