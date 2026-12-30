import { AIRCRAFT_TYPES, PALETTE } from './constants.js';
import { traceSmoothClosedCurve } from './world.js';

export function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function drawWorldBase(ctx, world, time, highlightedRunwayIds, unlockedTypes, snappedRunwayIds) {
  const { width, height, scale } = world;

  // 1. Cached crisp ocean + island + runways + tower + palms
  if (world.terrainCache) {
    ctx.drawImage(world.terrainCache, 0, 0, width, height);
  }

  // 2. Animated ocean wave shimmer dashes
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.2, 1.6 * scale);
  for (let i = 0; i < world.waves.length; i++) {
    const w = world.waves[i];
    const alpha = 0.08 + 0.1 * (0.5 + 0.5 * Math.sin(w.phase));
    ctx.strokeStyle = `rgba(224, 249, 255, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(w.x, w.y);
    ctx.quadraticCurveTo(w.x + w.len * 0.5, w.y - 2.4 * scale, w.x + w.len, w.y);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Animated coastal surf foam ring pulsing gently along the beach
  const foamPulse = 0.5 + 0.5 * Math.sin(time * 2.1);
  const foamScale = 1.015 + foamPulse * 0.032;
  ctx.save();
  ctx.translate(world.islandCenter.x, world.islandCenter.y);
  ctx.scale(foamScale, foamScale);
  ctx.translate(-world.islandCenter.x, -world.islandCenter.y);
  traceSmoothClosedCurve(ctx, world.islandPoly);
  ctx.strokeStyle = `rgba(255, 255, 255, ${(0.22 + (1 - foamPulse) * 0.25).toFixed(3)})`;
  ctx.lineWidth = 2.4 * scale;
  ctx.stroke();
  ctx.restore();

  // 4. Tower rotating radar sweep cone + dish
  drawTowerRadar(ctx, world.tower, scale);

  // 5. Animated runway approach beacons, entrance targets & marching chevrons
  for (let i = 0; i < world.runways.length; i++) {
    const r = world.runways[i];
    const isHighlighted = !!(highlightedRunwayIds && highlightedRunwayIds.has(r.id));
    const isSnapped = !!(snappedRunwayIds && snappedRunwayIds.has(r.id));
    // Keep locked runways subtly visible, bright when unlocked or active
    const isActiveType =
      !unlockedTypes ||
      r.accepts.some((t) => unlockedTypes.has(t));
    drawRunwayBeacon(ctx, r, time, scale, isHighlighted, isActiveType, isSnapped, width, height);
  }
}

function drawTowerRadar(ctx, tower, s) {
  ctx.save();
  ctx.translate(tower.x + 3 * s, tower.y);

  // Soft sweeping radar cone
  const sweepRadius = 56 * s;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, sweepRadius, tower.radarAngle - 0.55, tower.radarAngle);
  ctx.closePath();
  const grad = ctx.createRadialGradient(0, 0, 4 * s, 0, 0, sweepRadius);
  grad.addColorStop(0, 'rgba(125, 211, 252, 0.26)');
  grad.addColorStop(1, 'rgba(125, 211, 252, 0)');
  ctx.fillStyle = grad;
  ctx.fill();

  // Rotating radar bar on roof
  ctx.rotate(tower.radarAngle);
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(-4.5 * s, 0);
  ctx.lineTo(4.5 * s, 0);
  ctx.stroke();
  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.arc(0, 0, 1.8 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawVectorChevron(ctx, cx, cy, sz, angle, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  const u = sz / 8;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(3.2 * u, 0);
  ctx.lineTo(-2.2 * u, -3.4 * u);
  ctx.lineTo(-0.9 * u, 0);
  ctx.lineTo(-2.2 * u, 3.4 * u);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawVectorCheck(ctx, cx, cy, sz, color) {
  ctx.save();
  ctx.translate(cx, cy);
  const u = sz / 8;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, 1.8 * u);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-3.1 * u, 0.2 * u);
  ctx.lineTo(-0.8 * u, 2.6 * u);
  ctx.lineTo(3.4 * u, -2.4 * u);
  ctx.stroke();
  ctx.restore();
}

function drawDoubleChevronIcon(ctx, cx, cy, sz, dir, color) {
  ctx.save();
  ctx.translate(cx, cy);
  if (dir < 0) ctx.scale(-1, 1);
  const u = sz / 8;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.2, 1.45 * u);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 2; i++) {
    const ox = (i === 0 ? -1.8 : 1.5) * u;
    ctx.beginPath();
    ctx.moveTo(ox - 1.5 * u, -2.3 * u);
    ctx.lineTo(ox + 1.1 * u, 0);
    ctx.lineTo(ox - 1.5 * u, 2.3 * u);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRunwayEntrancePill(ctx, x, y, text, isSnapped, iconKind, iconAngle, s, worldW, worldH) {
  ctx.save();
  ctx.font = `700 ${Math.round(9.5 * s)}px "PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif`;
  const textW = ctx.measureText(text).width;
  const hasIcon = iconKind === 'chevron' || iconKind === 'check';
  const iconW = hasIcon ? 8 * s : 0;
  const iconGap = hasIcon ? 4 * s : 0;
  const contentW = iconW + iconGap + textW;
  const tagW = Math.max(46 * s, Math.ceil(contentW + 14 * s));
  const tagH = 18.5 * s;
  const tagR = Math.max(3, Math.round(4 * s));
  const cx = Math.max(tagW * 0.5 + 8 * s, Math.min(worldW - tagW * 0.5 - 8 * s, x));
  const cy = Math.max(tagH * 0.5 + 8 * s, Math.min(worldH - tagH * 0.5 - 8 * s, y));

  // Pure borderless maritime chip (unified Ocean-Slate / Soft Reef-Teal)
  ctx.fillStyle = isSnapped ? '#64ACA2' : 'rgba(16, 42, 61, 0.90)';
  roundRectPath(ctx, cx - tagW * 0.5, cy - tagH * 0.5, tagW, tagH, tagR);
  ctx.fill();

  const ink = isSnapped ? '#102A3D' : '#F2F6F8';
  const leftX = cx - contentW * 0.5;
  if (iconKind === 'chevron') {
    drawVectorChevron(ctx, leftX + iconW * 0.5, cy, 7.5 * s, iconAngle, '#7DC0B6');
  } else if (iconKind === 'check') {
    drawVectorCheck(ctx, leftX + iconW * 0.5, cy, 7.5 * s, ink);
  }

  ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, leftX + iconW + iconGap, cy + 0.5 * s);
  ctx.restore();
}

function drawRunwayBeacon(ctx, r, time, s, isHighlighted, isActiveType, isSnapped, worldW, worldH) {
  ctx.save();
  const boost = r.pulseBoost || 0;
  // Keep all 3 landing areas visibly recognizable from second 1 so players naturally map 3 zones -> 3 aircraft
  const baseAlpha = isHighlighted ? 1.0 : isActiveType ? 0.72 : 0.48;

  if (r.kind === 'runway') {
    ctx.save();
    ctx.translate(r.entryX, r.entryY);
    ctx.rotate(r.heading);

    const pulse = 0.5 + 0.5 * Math.sin(time * (isHighlighted ? 6.5 : 3.0));

    // 1. Compact glowing entrance zone framing threshold & lock anchor when dragging a matching plane
    if (isHighlighted) {
      const zoneStart = -18 * s;
      const zoneEnd = 28 * s;
      const zoneLen = zoneEnd - zoneStart;
      const zoneHalfW = r.width * 0.58;
      const zoneW = zoneHalfW * 2;
      const zoneColor = isSnapped ? '#34D399' : r.color;

      const zoneGrad = ctx.createLinearGradient(zoneStart, 0, zoneEnd, 0);
      if (isSnapped) {
        zoneGrad.addColorStop(0, 'rgba(52, 211, 153, 0.14)');
        zoneGrad.addColorStop(0.55, 'rgba(52, 211, 153, 0.34)');
        zoneGrad.addColorStop(1, 'rgba(255, 255, 255, 0.24)');
      } else {
        const peak = 0.22 + pulse * 0.12;
        zoneGrad.addColorStop(0, hexToRgba(r.color, 0.08));
        zoneGrad.addColorStop(0.55, hexToRgba(r.color, peak));
        zoneGrad.addColorStop(1, hexToRgba(r.color, 0.14));
      }
      ctx.fillStyle = zoneGrad;
      roundRectPath(ctx, zoneStart, -zoneHalfW, zoneLen, zoneW, 8 * s);
      ctx.fill();

      ctx.strokeStyle = isSnapped
        ? 'rgba(255, 255, 255, 0.94)'
        : hexToRgba(zoneColor, 0.78 + pulse * 0.18);
      ctx.lineWidth = (isSnapped ? 2.4 : 1.9) * s;
      if (!isSnapped) {
        ctx.setLineDash([6 * s, 4.5 * s]);
        ctx.lineDashOffset = -time * 24 * s;
      }
      roundRectPath(ctx, zoneStart, -zoneHalfW, zoneLen, zoneW, 8 * s);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // Idle gentle threshold glow strip so entrance end is subtly distinct from far end
      const funnelAlpha = (isActiveType ? 0.15 + pulse * 0.08 : 0.06) + boost * 0.35;
      ctx.fillStyle = hexToRgba(r.color, Math.min(0.85, funnelAlpha));
      roundRectPath(ctx, -8 * s, -r.width * 0.54, 24 * s, r.width * 1.08, 6 * s);
      ctx.fill();
    }

    // 2. High-contrast marching directional chevrons flowing into the approach zone
    const chevCount = 3;
    for (let i = 0; i < chevCount; i++) {
      const phase = ((time * (isHighlighted ? 2.2 : 1.3) + i / chevCount) % 1);
      const dist = (1 - phase) * 44 * s + 6 * s; // moves smoothly from -50px toward threshold
      const chevAlpha = Math.sin(phase * Math.PI) * baseAlpha;
      const halfSpan = (7.5 + (1 - phase) * 4.0) * s;

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (isActiveType || isHighlighted) {
        ctx.strokeStyle = `rgba(15, 23, 42, ${(chevAlpha * 0.42).toFixed(3)})`;
        ctx.lineWidth = (isHighlighted ? 5.2 : 3.8) * s;
        ctx.beginPath();
        ctx.moveTo(-dist - 6 * s, -halfSpan);
        ctx.lineTo(-dist, 0);
        ctx.lineTo(-dist - 6 * s, halfSpan);
        ctx.stroke();
      }

      ctx.strokeStyle = isSnapped
        ? `rgba(255, 255, 255, ${chevAlpha.toFixed(3)})`
        : hexToRgba(r.color, chevAlpha);
      ctx.lineWidth = (isHighlighted ? 3.0 : 2.2) * s;
      ctx.beginPath();
      ctx.moveTo(-dist - 6 * s, -halfSpan);
      ctx.lineTo(-dist, 0);
      ctx.lineTo(-dist - 6 * s, halfSpan);
      ctx.stroke();
    }

    // 3. Celebratory landing ripple along full runway strip
    if (boost > 0.01) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${(boost * 0.9).toFixed(3)})`;
      ctx.lineWidth = 3.0 * s;
      roundRectPath(ctx, -4 * s, -r.width * 0.55, r.length + 8 * s, r.width * 1.1, 6 * s);
      ctx.stroke();
    }
    ctx.restore();

    // 4. Compact upright destination label placed cleanly outside the entrance zone
    if (isHighlighted) {
      let labelX = r.entryX;
      let labelY = r.entryY;
      const labelText = isSnapped ? '已锁定' : '入口';
      const iconKind = isSnapped ? 'check' : 'chevron';
      if (r.id === 'blue') {
        // Place neatly to the left of threshold so northbound approach paths never cross through the label
        labelX = r.entryX - r.width * 0.58 - 28 * s;
        labelY = r.entryY + 4 * s;
      } else if (r.id === 'amber') {
        labelX = r.entryX - 4 * s;
        labelY = r.entryY - r.width * 0.58 - 14 * s;
      } else {
        labelX = r.entryX - Math.cos(r.heading) * 34 * s;
        labelY = r.entryY - Math.sin(r.heading) * 34 * s;
      }
      drawRunwayEntrancePill(ctx, labelX, labelY, labelText, isSnapped, iconKind, r.heading, s, worldW, worldH);
    }
  } else {
    // Helipad compact circular landing zone hugging the pad rim
    ctx.save();
    ctx.translate(r.entryX, r.entryY);
    const pulse = 0.5 + 0.5 * Math.sin(time * (isHighlighted ? 6.5 : 3.0));
    const rad = r.width * 0.5;
    const zoneR = rad + 6 * s;

    if (isHighlighted) {
      const padGrad = ctx.createRadialGradient(0, 0, rad * 0.35, 0, 0, zoneR);
      if (isSnapped) {
        padGrad.addColorStop(0, 'rgba(52, 211, 153, 0.34)');
        padGrad.addColorStop(1, 'rgba(52, 211, 153, 0.12)');
      } else {
        padGrad.addColorStop(0, hexToRgba(r.color, 0.24 + pulse * 0.10));
        padGrad.addColorStop(1, hexToRgba(r.color, 0.08));
      }
      ctx.fillStyle = padGrad;
      ctx.beginPath();
      ctx.arc(0, 0, zoneR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isSnapped
        ? 'rgba(255, 255, 255, 0.94)'
        : hexToRgba(r.color, 0.82 + pulse * 0.16);
      ctx.lineWidth = (isSnapped ? 2.6 : 2.0) * s;
      if (!isSnapped) {
        ctx.setLineDash([6 * s, 4.5 * s]);
        ctx.lineDashOffset = -time * 22 * s;
      }
      ctx.beginPath();
      ctx.arc(0, 0, zoneR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (boost > 0.01) {
      ctx.strokeStyle = hexToRgba(r.color, boost);
      ctx.lineWidth = 2.8 * s;
      ctx.beginPath();
      ctx.arc(0, 0, rad + (4 + pulse * 8) * s, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Corner beacons
    const dotAlpha = isActiveType ? 0.5 + pulse * 0.45 : 0.2;
    ctx.fillStyle = isSnapped ? '#FFFFFF' : hexToRgba(r.color, dotAlpha);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * (rad + 2 * s), Math.sin(a) * (rad + 2 * s), 2.4 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (isHighlighted) {
      const labelText = isSnapped ? '已锁定' : '停机坪';
      drawRunwayEntrancePill(
        ctx,
        r.entryX,
        r.entryY + zoneR + 13 * s,
        labelText,
        isSnapped,
        isSnapped ? 'check' : 'none',
        0,
        s,
        worldW,
        worldH
      );
    }
  }

  ctx.restore();
}

function traceStaticFlightPath(ctx, ac) {
  const pts = ac.path;
  const startIdx = (ac.pathCursor ?? 0) + 1;
  ctx.beginPath();
  ctx.moveTo(ac.x, ac.y);
  for (let j = startIdx; j < pts.length; j++) {
    ctx.lineTo(pts[j].x, pts[j].y);
  }
}

function buildDraftDisplayPoints(ac, scale) {
  const raw = ac.draftPath;
  if (!raw || raw.length < 2) return null;

  // Anchor cleanly to live aircraft position while keeping loops intact
  let bestIdx = 0;
  let bestDist = Infinity;
  let scannedArc = 0;
  for (let i = 0; i < raw.length; i++) {
    if (i > 0) {
      scannedArc += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y);
      if (scannedArc > 130 * scale) break;
    }
    const d = Math.hypot(raw[i].x - ac.x, raw[i].y - ac.y);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }

  const pts = [{ x: ac.x, y: ac.y }];
  for (let i = bestIdx; i < raw.length; i++) {
    const p = raw[i];
    const prev = pts[pts.length - 1];
    if (Math.hypot(p.x - prev.x, p.y - prev.y) > 1.5) {
      pts.push(p);
    }
  }
  if (ac.draftSnapTarget) {
    const snap = ac.draftSnapTarget;
    if (snap.leadX !== undefined && snap.heading !== undefined) {
      const dirX = Math.cos(snap.heading);
      const dirY = Math.sin(snap.heading);
      // Trim draft points already inside the threshold zone so the snapped tail glides cleanly down centerline
      while (pts.length > 2) {
        const tail = pts[pts.length - 1];
        const along = (tail.x - snap.leadX) * dirX + (tail.y - snap.leadY) * dirY;
        if (along > -6 * scale) {
          pts.pop();
        } else {
          break;
        }
      }
      const last = pts[pts.length - 1];
      if (Math.hypot(snap.leadX - last.x, snap.leadY - last.y) > 4 * scale) {
        pts.push({ x: snap.leadX, y: snap.leadY });
      }
    }
    const last = pts[pts.length - 1];
    if (Math.hypot(snap.x - last.x, snap.y - last.y) > 2) {
      pts.push({ x: snap.x, y: snap.y });
    }
  }
  return pts.length >= 2 ? pts : null;
}

function traceSmoothDraftPoints(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }
  ctx.lineTo((pts[0].x + pts[1].x) * 0.5, (pts[0].y + pts[1].y) * 0.5);
  for (let j = 1; j < pts.length - 1; j++) {
    const p0 = pts[j];
    const p1 = pts[j + 1];
    ctx.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

export function drawSkidMarks(ctx, skidMarks, scale) {
  if (!skidMarks || skidMarks.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.3, 1.8 * scale);
  for (let i = 0; i < skidMarks.length; i++) {
    const m = skidMarks[i];
    const ratio = Math.max(0, m.life / m.maxLife);
    // Hold crisp briefly after wheel contact, then fade smoothly into asphalt
    const alpha = Math.min(1, ratio / 0.55) * 0.42;
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.angle);
    ctx.strokeStyle = `rgba(10, 15, 26, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(-m.len * 0.5, -m.halfTrack);
    ctx.lineTo(m.len * 0.5, -m.halfTrack);
    ctx.moveTo(-m.len * 0.5, m.halfTrack);
    ctx.lineTo(m.len * 0.5, m.halfTrack);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

export function drawFlightPaths(ctx, aircrafts, time, scale) {
  for (let i = 0; i < aircrafts.length; i++) {
    const ac = aircrafts[i];
    if (ac.landed || ac.ambient) continue;

    const strokeColor = ac.type === 'rainbow' ? '#F472B6' : ac.spec.color;
    const hasDraft = !!(ac.draftPath && ac.draftPath.length >= 2);
    const startIdx = (ac.pathCursor ?? 0) + 1;
    const hasCommitted = !!(ac.path && ac.path.length >= 2 && startIdx < ac.path.length);

    // 1. Committed static curvature-constrained trajectory (dimmed while actively drawing a replacement)
    if (hasCommitted) {
      ctx.save();
      if (hasDraft) {
        ctx.globalAlpha = 0.24;
      }
      const locked = !!ac.lockedRunwayId;

      if (locked) {
        ctx.strokeStyle = hexToRgba(strokeColor, 0.30);
        ctx.lineWidth = 8 * scale;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        traceStaticFlightPath(ctx, ac);
        ctx.stroke();
      }

      ctx.strokeStyle = locked ? '#FFFFFF' : hexToRgba(strokeColor, 0.90);
      ctx.lineWidth = (locked ? 3.2 : 2.6) * scale;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (!locked) {
        ctx.setLineDash([7 * scale, 6 * scale]);
        // Compensate consumed arc length so dashes glide smoothly in world space without jitter
        ctx.lineDashOffset = (ac.pathTraveled || 0) - time * 28 * scale;
      }
      traceStaticFlightPath(ctx, ac);
      ctx.stroke();
      ctx.setLineDash([]);

      if (!hasDraft) {
        const last = ac.path[ac.path.length - 1];
        if (locked) {
          const pulse = 0.5 + 0.5 * Math.sin(time * 9);
          ctx.strokeStyle = hexToRgba(strokeColor, 0.8);
          ctx.lineWidth = 2 * scale;
          ctx.beginPath();
          ctx.arc(last.x, last.y, (7 + pulse * 3) * scale, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = locked ? '#FFFFFF' : strokeColor;
        ctx.beginPath();
        ctx.arc(last.x, last.y, (locked ? 4.2 : 3.2) * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Active finger-following draft stroke (100% immediate touch tracking, baked into real path on release)
    if (hasDraft) {
      const draftPts = buildDraftDisplayPoints(ac, scale);
      if (!draftPts) continue;
      const draftLocked = !!ac.draftLockedRunwayId;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Soft translucent glow following finger
      ctx.strokeStyle = hexToRgba(draftLocked ? '#34D399' : strokeColor, 0.28);
      ctx.lineWidth = (draftLocked ? 8.5 : 7.0) * scale;
      traceSmoothDraftPoints(ctx, draftPts);
      ctx.stroke();

      // Main responsive draft stroke
      ctx.strokeStyle = draftLocked ? '#FFFFFF' : hexToRgba(strokeColor, 0.96);
      ctx.lineWidth = (draftLocked ? 3.2 : 2.8) * scale;
      if (!draftLocked) {
        ctx.setLineDash([6 * scale, 5 * scale]);
        ctx.lineDashOffset = -time * 34 * scale;
      }
      traceSmoothDraftPoints(ctx, draftPts);
      ctx.stroke();
      ctx.setLineDash([]);

      // Endpoint beacon dot / lock halo (matches baked fixed lock anchor pixel-for-pixel!)
      const tip = draftPts[draftPts.length - 1];
      const pulse = 0.5 + 0.5 * Math.sin(time * 9);
      ctx.strokeStyle = draftLocked ? hexToRgba(strokeColor, 0.85) : '#FFFFFF';
      ctx.lineWidth = 2.0 * scale;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, (draftLocked ? 7 + pulse * 3 : 6) * scale, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = draftLocked ? '#FFFFFF' : strokeColor;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, (draftLocked ? 4.2 : 3.4) * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

export function drawAircrafts(ctx, aircrafts, time, scale) {
  // Split into Ground/Landing layer and Airborne layer so grounded aircraft NEVER overlap airborne ones
  const grounded = [];
  const airborne = [];
  for (let i = 0; i < aircrafts.length; i++) {
    const ac = aircrafts[i];
    if (ac.landed) {
      grounded.push(ac);
    } else {
      airborne.push(ac);
    }
  }
  if (grounded.length > 1) {
    grounded.sort((a, b) => a.altitude - b.altitude || a.id - b.id);
  }

  // Layer 1: Landed / descending aircraft (shadows & fading contrails, then bodies)
  for (let i = 0; i < grounded.length; i++) {
    const ac = grounded[i];
    drawContrail(ctx, ac, scale);
    drawAircraftShadow(ctx, ac, scale);
  }
  for (let i = 0; i < grounded.length; i++) {
    drawAircraftBody(ctx, grounded[i], time, scale);
  }

  // Layer 2: Airborne aircraft (contrails & shadows, then bodies + selection/fuel overlays)
  for (let i = 0; i < airborne.length; i++) {
    const ac = airborne[i];
    drawContrail(ctx, ac, scale);
    drawAircraftShadow(ctx, ac, scale);
  }
  for (let i = 0; i < airborne.length; i++) {
    drawAircraftBody(ctx, airborne[i], time, scale);
  }
}

function drawContrail(ctx, ac, scale) {
  if (!ac.trail || ac.trail.length < 2) return;
  const altFade = ac.landed ? Math.max(0, Math.min(1, ac.altitude * 1.15)) : 1;
  const acAlpha = (ac.alpha ?? 1) * altFade;
  if (acAlpha <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = acAlpha;
  ctx.lineCap = 'round';
  const isRainbow = ac.type === 'rainbow';
  const isTailwind = !ac.landed && ac.windState === 'tailwind';
  const len = ac.trail.length;
  for (let i = 1; i < len; i++) {
    const p0 = ac.trail[i - 1];
    const p1 = ac.trail[i];
    const t = i / len;
    if (isRainbow) {
      const col = PALETTE.rainbow[i % PALETTE.rainbow.length];
      ctx.strokeStyle = hexToRgba(col, t * (isTailwind ? 0.70 : 0.55));
      ctx.lineWidth = (1.6 + t * (isTailwind ? 3.5 : 3.0)) * scale;
    } else if (isTailwind) {
      ctx.strokeStyle = `rgba(186, 230, 253, ${(t * 0.52).toFixed(3)})`;
      ctx.lineWidth = (1.3 + t * 2.5) * scale;
    } else {
      ctx.strokeStyle = `rgba(255, 255, 255, ${(t * 0.32).toFixed(3)})`;
      ctx.lineWidth = (1.0 + t * 2.0) * scale;
    }
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAircraftShadow(ctx, ac, scale) {
  const acAlpha = ac.alpha ?? 1;
  if (acAlpha <= 0.02) return;
  const alt = ac.altitude; // 1.0 cruising -> 0.0 grounded on runway
  // Retains a crisp 1.2–1.8px grounded contact shadow at touchdown so wheels feel planted on asphalt
  const offX = (1.2 + 6.8 * alt) * scale;
  const offY = (1.8 + 10.2 * alt) * scale;
  const s = ac.visualScale * scale * (0.96 + alt * 0.04);

  ctx.save();
  ctx.globalAlpha = acAlpha;
  ctx.translate(ac.x + offX, ac.y + offY);
  ctx.rotate(ac.angle);
  ctx.scale(s, s * (1 - Math.abs(ac.bank || 0) * 0.14));
  ctx.fillStyle = `rgba(7, 30, 48, ${(0.18 + (1 - alt) * 0.16).toFixed(3)})`;
  traceAircraftSilhouette(ctx, ac.type);
  ctx.fill();
  ctx.restore();
}

function drawAircraftBody(ctx, ac, time, scale) {
  const acAlpha = ac.alpha ?? 1;
  if (acAlpha <= 0.02) return;
  const s = ac.visualScale * scale;
  ctx.save();
  ctx.globalAlpha = acAlpha;
  // Purely cosmetic micro-shake when pushing into headwind or buffeted in thunderstorm
  const isHeadwind = !ac.landed && ac.windState === 'headwind';
  const isTailwind = !ac.landed && ac.windState === 'tailwind';
  const isInStorm = !ac.landed && ac.inStorm;
  const stormExposure = !ac.landed ? ac.stormExposure || 0 : 0;
  const shakeAmp = isInStorm
    ? (1.1 + stormExposure * 1.4) * scale
    : isHeadwind
    ? Math.min(1.5, Math.abs(ac.windEffect || 0) * 3.2) * scale
    : 0;
  const shakeX = shakeAmp > 0 ? Math.sin(ac.turbulencePhase * 1.3) * shakeAmp : 0;
  const shakeY = shakeAmp > 0 ? Math.cos(ac.turbulencePhase) * shakeAmp : 0;
  ctx.translate(ac.x + shakeX, ac.y + shakeY);

  // Selection pulse halo
  if (ac.selected && !ac.landed) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 8);
    const haloColor = ac.type === 'rainbow' ? '#F472B6' : ac.spec.color;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, (22 + pulse * 4) * scale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = hexToRgba(haloColor, 0.16);
    ctx.beginPath();
    ctx.arc(0, 0, 22 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Low fuel circular warning gauge
  if (ac.lowFuel && !ac.landed) {
    const ratio = Math.max(0, ac.fuel / ac.maxFuel);
    const urgent = ratio < 0.35;
    const blink = urgent ? 0.5 + 0.5 * Math.sin(time * 14) : 1;
    const r = 21 * scale;

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = urgent
      ? `rgba(239, 68, 68, ${(0.55 + blink * 0.45).toFixed(2)})`
      : '#F59E0B';
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
    ctx.stroke();

    // Small fuel badge above plane (borderless muted clay/sand, crisp 3px corners)
    const fuelR = Math.max(2.5, Math.round(3 * scale));
    ctx.fillStyle = urgent ? '#A65B56' : '#A68757';
    roundRectPath(ctx, -12.5 * scale, -34 * scale, 25 * scale, 13.5 * scale, fuelR);
    ctx.fill();
    ctx.fillStyle = '#F2F6F8';
    ctx.font = `700 ${Math.round(8.5 * scale)}px "PingFang SC", -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('低油', 0, -27.2 * scale);
  }

  // Thunderstorm lightning charge ring (fills toward 100% -> lightning crash Game Over)
  if (stormExposure > 0.02) {
    const stormR = (ac.lowFuel ? 25.5 : 21.5) * scale;
    const flash = 0.5 + 0.5 * Math.sin(time * (14 + stormExposure * 14));

    ctx.fillStyle = `rgba(167, 149, 186, ${(0.08 + stormExposure * 0.16 * flash).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, stormR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(19, 38, 52, 0.48)';
    ctx.lineWidth = 3.2 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, stormR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle =
      stormExposure > 0.65
        ? `rgba(200, 122, 114, ${(0.70 + flash * 0.30).toFixed(2)})`
        : '#A795BA';
    ctx.lineWidth = 3.2 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, stormR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, stormExposure));
    ctx.stroke();

    // Urgent storm badge stacked neatly above fuel badge if present (borderless)
    const badgeY = ac.lowFuel ? -48 * scale : -33 * scale;
    const badgeW = 28 * scale;
    const badgeH = 13.5 * scale;
    const badgeR = Math.max(2.5, Math.round(3 * scale));
    ctx.fillStyle = stormExposure > 0.65 ? '#9B5550' : '#4A4969';
    roundRectPath(ctx, -badgeW * 0.5, badgeY, badgeW, badgeH, badgeR);
    ctx.fill();
    ctx.fillStyle = '#F2F6F8';
    ctx.font = `700 ${Math.round(8.5 * scale)}px "PingFang SC", -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('雷暴', 0, badgeY + badgeH * 0.5 + 0.3 * scale);

    // Periodic crackling static spark near fuselage while inside storm
    if (isInStorm && Math.sin(time * 26 + ac.id * 2.1) > 0.45) {
      const sparkA = (time * 9 + ac.id) % (Math.PI * 2);
      drawLightningBolt(
        ctx,
        Math.cos(sparkA) * 14 * scale,
        Math.sin(sparkA) * 14 * scale,
        6 * scale,
        '#E6D6A8'
      );
    }
  } else if (isTailwind || isHeadwind) {
    // Borderless directional wind speed badge with vector double-chevron icon (no text arrows)
    const badgeY = ac.lowFuel ? -48 * scale : -33 * scale;
    const badgeW = 38 * scale;
    const badgeH = 13.5 * scale;
    const badgeR = Math.max(2.5, Math.round(3 * scale));
    const badgeMidY = badgeY + badgeH * 0.5;
    ctx.fillStyle = isTailwind ? '#2D6875' : '#8C704E';
    roundRectPath(ctx, -badgeW * 0.5, badgeY, badgeW, badgeH, badgeR);
    ctx.fill();

    ctx.fillStyle = '#F2F6F8';
    ctx.font = `700 ${Math.round(8.5 * scale)}px "PingFang SC", -apple-system, sans-serif`;
    ctx.textBaseline = 'middle';
    if (isTailwind) {
      ctx.textAlign = 'left';
      ctx.fillText('顺风', -badgeW * 0.5 + 4.5 * scale, badgeMidY + 0.3 * scale);
      drawDoubleChevronIcon(ctx, badgeW * 0.5 - 7.5 * scale, badgeMidY, 6.2 * scale, 1, '#CFECE8');
    } else {
      drawDoubleChevronIcon(ctx, -badgeW * 0.5 + 7.5 * scale, badgeMidY, 6.2 * scale, -1, '#EBDAC6');
      ctx.textAlign = 'right';
      ctx.fillText('逆风', badgeW * 0.5 - 4.5 * scale, badgeMidY + 0.3 * scale);
    }
  }

  // Rotate to heading for aircraft drawing + subtle aerodynamic wing bank while turning
  const bankJitter = isInStorm
    ? Math.sin(ac.turbulencePhase) * 0.08
    : isHeadwind
    ? Math.sin(ac.turbulencePhase) * 0.055
    : 0;
  ctx.rotate(ac.angle + bankJitter);
  const bankSqueeze = 1 - Math.abs(ac.bank || 0) * 0.16;
  ctx.scale(s, s * bankSqueeze);

  // Subtle wingtip slipstream streaks when surfing a tailwind
  if (isTailwind) {
    ctx.save();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-8, -13);
    ctx.lineTo(-22, -13);
    ctx.moveTo(-8, 13);
    ctx.lineTo(-22, 13);
    ctx.stroke();
    ctx.restore();
  }

  if (ac.type === 'airliner') {
    drawJetlinerVector(ctx, ac.spec.color, ac.spec.darkColor);
  } else if (ac.type === 'prop') {
    drawPropPlaneVector(ctx, ac.spec.color, ac.spec.darkColor, ac.propPhase ?? time * 55);
  } else if (ac.type === 'heli') {
    drawHelicopterVector(ctx, ac.spec.color, ac.spec.darkColor, ac.rotorAngle ?? time * 18);
  } else if (ac.type === 'rainbow') {
    drawRainbowJetVector(ctx, time);
  }

  ctx.restore();
}

function traceAircraftSilhouette(ctx, type) {
  ctx.beginPath();
  if (type === 'heli') {
    ctx.ellipse(2, 0, 10, 5.5, 0, 0, Math.PI * 2);
    ctx.rect(-15, -1.6, 10, 3.2);
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
  } else if (type === 'prop') {
    ctx.moveTo(15, 0);
    ctx.lineTo(5, 3);
    ctx.lineTo(3, 15);
    ctx.lineTo(-2, 15);
    ctx.lineTo(-3, 2.5);
    ctx.lineTo(-14, 2);
    ctx.lineTo(-15, 7);
    ctx.lineTo(-17, 7);
    ctx.lineTo(-16, -7);
    ctx.lineTo(-14, -7);
    ctx.lineTo(-14, -2);
    ctx.lineTo(-3, -2.5);
    ctx.lineTo(-2, -15);
    ctx.lineTo(3, -15);
    ctx.lineTo(5, -3);
    ctx.closePath();
  } else {
    // Swept jet silhouette (airliner & rainbow)
    ctx.moveTo(18, 0);
    ctx.lineTo(12, 3);
    ctx.lineTo(4, 3.2);
    ctx.lineTo(-4, 17);
    ctx.lineTo(-8, 17);
    ctx.lineTo(-4, 3.2);
    ctx.lineTo(-13, 2.5);
    ctx.lineTo(-17, 7.5);
    ctx.lineTo(-19, 7.5);
    ctx.lineTo(-17, 0);
    ctx.lineTo(-19, -7.5);
    ctx.lineTo(-17, -7.5);
    ctx.lineTo(-13, -2.5);
    ctx.lineTo(-4, -3.2);
    ctx.lineTo(-8, -17);
    ctx.lineTo(-4, -17);
    ctx.lineTo(4, -3.2);
    ctx.lineTo(12, -3);
    ctx.closePath();
  }
}

function drawJetlinerVector(ctx, accent, darkAccent) {
  // Twin engines under wings
  ctx.fillStyle = '#334155';
  roundRectPath(ctx, -2, -9.5, 6.5, 3.2, 1.4);
  ctx.fill();
  roundRectPath(ctx, -2, 6.3, 6.5, 3.2, 1.4);
  ctx.fill();

  // Main swept wings
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(5, 2);
  ctx.lineTo(-4, 17.5);
  ctx.lineTo(-8.5, 17.5);
  ctx.lineTo(-3.5, 2.5);
  ctx.lineTo(-3.5, -2.5);
  ctx.lineTo(-8.5, -17.5);
  ctx.lineTo(-4, -17.5);
  ctx.lineTo(5, -2);
  ctx.closePath();
  ctx.fill();

  // Wingtip color livery
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(-2, 13.5);
  ctx.lineTo(-4, 17.5);
  ctx.lineTo(-8.5, 17.5);
  ctx.lineTo(-6.5, 13.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-2, -13.5);
  ctx.lineTo(-4, -17.5);
  ctx.lineTo(-8.5, -17.5);
  ctx.lineTo(-6.5, -13.5);
  ctx.closePath();
  ctx.fill();

  // Tail stabilizers (crisp white base with signature livery tips so tail never blends into ocean)
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(-12, 1.5);
  ctx.lineTo(-17.5, 8);
  ctx.lineTo(-19.5, 8);
  ctx.lineTo(-16.8, 0);
  ctx.lineTo(-19.5, -8);
  ctx.lineTo(-17.5, -8);
  ctx.lineTo(-12, -1.5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(-15.5, 5.6);
  ctx.lineTo(-17.5, 8);
  ctx.lineTo(-19.5, 8);
  ctx.lineTo(-18.2, 5.6);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-15.5, -5.6);
  ctx.lineTo(-17.5, -8);
  ctx.lineTo(-19.5, -8);
  ctx.lineTo(-18.2, -5.6);
  ctx.closePath();
  ctx.fill();

  // Fuselage
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.ellipse(0, 0, 18, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Fuselage livery stripe
  ctx.fillStyle = accent;
  ctx.fillRect(-15, -1.2, 22, 2.4);

  // Cockpit windshield
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.moveTo(13.5, -1.8);
  ctx.quadraticCurveTo(16, 0, 13.5, 1.8);
  ctx.lineTo(11.5, 1.4);
  ctx.quadraticCurveTo(13, 0, 11.5, -1.4);
  ctx.closePath();
  ctx.fill();

  // Outline crispness
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 18, 3.6, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawPropPlaneVector(ctx, accent, darkAccent, propPhase) {
  // Spinning nose propeller blur
  const propLen = 5.5 + Math.sin(propPhase) * 1.5;
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(15.5, -propLen);
  ctx.lineTo(15.5, propLen);
  ctx.stroke();

  // Straight high-wings
  ctx.fillStyle = accent;
  roundRectPath(ctx, -2.5, -15.5, 6.2, 31, 2.2);
  ctx.fill();
  // Crisp white racing stripes on wings
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(-0.6, -12, 2.2, 3.5);
  ctx.fillRect(-0.6, 8.5, 2.2, 3.5);

  // Tailplane
  ctx.fillStyle = darkAccent;
  roundRectPath(ctx, -15.5, -6.8, 3.8, 13.6, 1.4);
  ctx.fill();

  // Fuselage
  ctx.fillStyle = '#FFFBEB';
  ctx.beginPath();
  ctx.moveTo(14.5, 0);
  ctx.quadraticCurveTo(13, 3.4, 4, 3.2);
  ctx.lineTo(-14.5, 1.6);
  ctx.lineTo(-14.5, -1.6);
  ctx.lineTo(4, -3.2);
  ctx.quadraticCurveTo(13, -3.4, 14.5, 0);
  ctx.closePath();
  ctx.fill();

  // Nose spinner
  ctx.fillStyle = darkAccent;
  ctx.beginPath();
  ctx.arc(14, 0, 2, 0, Math.PI * 2);
  ctx.fill();

  // Cockpit glass
  ctx.fillStyle = '#1E293B';
  roundRectPath(ctx, 3.5, -2.1, 4.8, 4.2, 1.5);
  ctx.fill();
}

function drawHelicopterVector(ctx, accent, darkAccent, rotorAngle) {
  // Landing skids
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-4, -6.5);
  ctx.lineTo(8, -6.5);
  ctx.moveTo(-4, 6.5);
  ctx.lineTo(8, 6.5);
  ctx.stroke();

  // Tail boom
  ctx.fillStyle = darkAccent;
  ctx.beginPath();
  ctx.moveTo(-4, -2.2);
  ctx.lineTo(-16, -1.2);
  ctx.lineTo(-16, 1.2);
  ctx.lineTo(-4, 2.2);
  ctx.closePath();
  ctx.fill();

  // Tail fin
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(-16.5, -4.5, 2.4, 9);

  // Rounded cabin body
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.ellipse(3, 0, 9.5, 5.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp white rescue stripe
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(-1.5, -4.8, 3.6, 9.6);

  // Bubble windshield
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.ellipse(7.8, 0, 4.2, 3.6, 0, -Math.PI * 0.55, Math.PI * 0.55);
  ctx.fill();

  // Translucent rotor blur disc
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.beginPath();
  ctx.arc(1, 0, 14.5, 0, Math.PI * 2);
  ctx.fill();

  // Spinning 4-blade main rotor (driven by continuous accumulated rotorAngle -> zero jump on touchdown)
  ctx.save();
  ctx.translate(1, 0);
  ctx.rotate(rotorAngle);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(14, 0);
  ctx.moveTo(0, -14);
  ctx.lineTo(0, 14);
  ctx.stroke();

  // Center hub
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRainbowJetVector(ctx, time) {
  const shift = (time * 0.6) % 1;
  const grad = ctx.createLinearGradient(-16, -15, 16, 15);
  const cols = PALETTE.rainbow;
  for (let i = 0; i < cols.length; i++) {
    const idx = (i + Math.floor(shift * cols.length)) % cols.length;
    grad.addColorStop(i / (cols.length - 1), cols[idx]);
  }

  // Sleek delta-swept wings
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(10, 1.5);
  ctx.lineTo(-7, 17);
  ctx.lineTo(-11, 16);
  ctx.lineTo(-6, 2.5);
  ctx.lineTo(-6, -2.5);
  ctx.lineTo(-11, -16);
  ctx.lineTo(-7, -17);
  ctx.lineTo(10, -1.5);
  ctx.closePath();
  ctx.fill();

  // White pearlescent fuselage
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.ellipse(1, 0, 18.5, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gold VIP nose & tail accents
  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.moveTo(-12, 1);
  ctx.lineTo(-18, 7.5);
  ctx.lineTo(-19.8, 7.5);
  ctx.lineTo(-16.5, 0);
  ctx.lineTo(-19.8, -7.5);
  ctx.lineTo(-18, -7.5);
  ctx.lineTo(-12, -1);
  ctx.closePath();
  ctx.fill();

  // Iridescent center stripe
  ctx.fillStyle = grad;
  ctx.fillRect(-13, -1.3, 21, 2.6);

  // Dark sleek cockpit
  ctx.fillStyle = '#1E1B4B';
  ctx.beginPath();
  ctx.ellipse(12.5, 0, 3.2, 1.6, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawCollisionWarnings(ctx, warningPairs, time, scale) {
  if (!warningPairs || warningPairs.length === 0) return;
  const pulse = 0.5 + 0.5 * Math.sin(time * 16);

  ctx.save();
  for (let i = 0; i < warningPairs.length; i++) {
    const [a, b] = warningPairs[i];
    const alpha = 0.55 + pulse * 0.45;

    // Blinking dashed danger line between planes
    ctx.strokeStyle = `rgba(239, 68, 68, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 2.4 * scale;
    ctx.setLineDash([5 * scale, 5 * scale]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Pulsing danger rings around both aircraft
    [a, b].forEach((ac) => {
      const r = (22 + pulse * 8) * scale;
      ctx.fillStyle = `rgba(239, 68, 68, ${(0.12 + pulse * 0.14).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(ac.x, ac.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(239, 68, 68, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.6 * scale;
      ctx.beginPath();
      ctx.arc(ac.x, ac.y, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Midpoint warning icon
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(mx, my, 9.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(12 * scale)}px -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', mx, my + 0.5);
  }
  ctx.restore();
}

export function drawIncomingSpawns(ctx, pendingSpawns, width, height, time, scale) {
  if (!pendingSpawns || pendingSpawns.length === 0) return;
  const pad = 22 * scale;
  const pulse = 0.5 + 0.5 * Math.sin(time * 10);

  ctx.save();
  for (let i = 0; i < pendingSpawns.length; i++) {
    const sp = pendingSpawns[i];
    const progress = 1 - Math.max(0, sp.timer / sp.duration);
    const ix = Math.max(pad, Math.min(width - pad, sp.x));
    const iy = Math.max(pad + 50, Math.min(height - pad - 40, sp.y));
    const color = sp.type === 'rainbow' ? '#F472B6' : sp.spec.color;

    // Translucent radar pill badge
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.arc(ix, iy, (14 + pulse * 2) * scale, 0, Math.PI * 2);
    ctx.fill();

    // Countdown progress ring
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.8 * scale;
    ctx.beginPath();
    ctx.arc(ix, iy, 14 * scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
    ctx.stroke();

    // Direction arrow pointing inward
    ctx.save();
    ctx.translate(ix, iy);
    ctx.rotate(sp.angle);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(6 * scale, 0);
    ctx.lineTo(-4 * scale, -4.5 * scale);
    ctx.lineTo(-2 * scale, 0);
    ctx.lineTo(-4 * scale, 4.5 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawLightningBolt(ctx, x, y, sz, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(sz * 0.16, -sz * 0.95);
  ctx.lineTo(-sz * 0.52, sz * 0.08);
  ctx.lineTo(-sz * 0.04, sz * 0.08);
  ctx.lineTo(-sz * 0.24, sz * 0.95);
  ctx.lineTo(sz * 0.54, -sz * 0.12);
  ctx.lineTo(sz * 0.05, -sz * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawWeatherLabelPill(ctx, cx, topY, text, dotColor, scale, width, height) {
  ctx.save();
  ctx.font = `600 ${Math.round(9.5 * scale)}px "PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif`;
  const textW = ctx.measureText(text).width;
  const dotR = 2.4 * scale;
  const contentW = dotR * 2 + 5 * scale + textW;
  const badgeW = Math.max(48 * scale, Math.ceil(contentW + 14 * scale));
  const badgeH = 18.5 * scale;
  const badgeR = Math.max(3, Math.round(4 * scale));
  const bx = Math.max(badgeW * 0.5 + 10 * scale, Math.min(width - badgeW * 0.5 - 10 * scale, cx));
  const by = Math.max(48 * scale, Math.min(height - badgeH - 16 * scale, topY));
  const midY = by + badgeH * 0.5;

  // Borderless Ocean-Slate weather tag with quiet status dot
  ctx.fillStyle = 'rgba(16, 42, 61, 0.88)';
  roundRectPath(ctx, bx - badgeW * 0.5, by, badgeW, badgeH, badgeR);
  ctx.fill();

  const leftX = bx - contentW * 0.5;
  ctx.fillStyle = dotColor;
  ctx.beginPath();
  ctx.arc(leftX + dotR, midY, dotR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F2F6F8';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, leftX + dotR * 2 + 5 * scale, midY + 0.4 * scale);
  ctx.restore();
}

function drawStormUnderlay(ctx, world, time) {
  const { scale, weather, width, height } = world;
  const r = weather.radius || 58 * scale;
  const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);
  const flashWave = Math.sin(time * 9.5) * Math.sin(time * 23.0);
  const ambientFlash = flashWave > 0.84 ? (flashWave - 0.84) / 0.16 : 0;
  const strikeGlow = Math.max(ambientFlash * 0.65, weather.strikeFlash || 0);

  ctx.save();
  ctx.globalAlpha = weather.alpha;

  // 1. Deep violet-indigo circular thunderhead base (sits cleanly under paths & planes)
  const grad = ctx.createRadialGradient(weather.x, weather.y, r * 0.1, weather.x, weather.y, r);
  grad.addColorStop(0, strikeGlow > 0.2 ? 'rgba(91, 33, 182, 0.64)' : 'rgba(24, 14, 58, 0.58)');
  grad.addColorStop(0.58, 'rgba(67, 25, 130, 0.40)');
  grad.addColorStop(0.88, 'rgba(88, 28, 135, 0.16)');
  grad.addColorStop(1, 'rgba(88, 28, 135, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(weather.x, weather.y, r, 0, Math.PI * 2);
  ctx.fill();

  // Layered dark storm-cloud puffs inside cell
  ctx.save();
  ctx.translate(weather.x, weather.y);
  const puffs = [
    { x: -0.24, y: -0.10, rad: 0.36 },
    { x: 0.22, y: -0.14, rad: 0.34 },
    { x: -0.02, y: 0.16, rad: 0.38 },
    { x: 0.28, y: 0.16, rad: 0.28 },
    { x: -0.28, y: 0.18, rad: 0.26 },
  ];
  ctx.fillStyle = 'rgba(46, 16, 101, 0.38)';
  for (let i = 0; i < puffs.length; i++) {
    const p = puffs[i];
    ctx.beginPath();
    ctx.arc(p.x * r, p.y * r, p.rad * r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Inner high-voltage eye ring (1.25x strike rate core)
  ctx.strokeStyle = `rgba(248, 113, 113, ${(0.28 + pulse * 0.22).toFixed(3)})`;
  ctx.lineWidth = 1.4 * scale;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
  ctx.stroke();

  // Rotating crimson-red danger perimeter ring
  ctx.save();
  ctx.rotate(-time * 0.45);
  ctx.strokeStyle = `rgba(248, 113, 113, ${(0.72 + pulse * 0.22).toFixed(3)})`;
  ctx.lineWidth = 2.2 * scale;
  ctx.setLineDash([8 * scale, 5.5 * scale]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Center electric lightning emblem (flashes brightly during periodic discharge)
  const boltAlpha = 0.55 + strikeGlow * 0.45;
  ctx.globalAlpha = weather.alpha * boltAlpha;
  drawLightningBolt(ctx, 0, 0, (12 + strikeGlow * 4) * scale, strikeGlow > 0.35 ? '#FFFFFF' : '#FDE047');
  ctx.restore();

  // 2. Upright top warning tag (borderless Ocean-Slate + muted terracotta dot)
  drawWeatherLabelPill(
    ctx,
    weather.x,
    weather.y - r - 6 * scale,
    '雷暴区',
    '#BD7E78',
    scale,
    width,
    height
  );
  ctx.restore();
}

export function drawWeatherUnderlay(ctx, world, time) {
  const { scale, weather, width, height } = world;
  if (weather.phase !== 'active' || weather.alpha <= 0.01) return;

  if (weather.type === 'storm') {
    drawStormUnderlay(ctx, world, time);
    return;
  }

  const rx = weather.rx || weather.radius || 84 * scale;
  const ry = weather.ry || weather.radius * 0.65 || 50 * scale;
  const windAngle = weather.windAngle ?? 0;

  ctx.save();
  ctx.globalAlpha = weather.alpha;

  // 1. Soft translucent elliptical wind corridor (sits cleanly beneath paths & planes)
  ctx.save();
  ctx.translate(weather.x, weather.y);
  ctx.rotate(windAngle);

  ctx.save();
  ctx.scale(1, ry / Math.max(1, rx));
  const grad = ctx.createRadialGradient(0, 0, rx * 0.16, 0, 0, rx);
  grad.addColorStop(0, 'rgba(14, 116, 144, 0.36)');
  grad.addColorStop(0.62, 'rgba(56, 189, 248, 0.24)');
  grad.addColorStop(0.88, 'rgba(125, 211, 252, 0.11)');
  grad.addColorStop(1, 'rgba(125, 211, 252, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle marching dashed boundary along elliptical perimeter
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
  ctx.lineWidth = 1.9 * scale;
  ctx.setLineDash([8 * scale, 6 * scale]);
  ctx.lineDashOffset = -time * 24 * scale;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.94, ry * 0.94, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Crisp streaming wind-flow lanes & directional chevrons pointing along exact windAngle
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const lanes = [-0.46, 0, 0.46];
  for (let li = 0; li < lanes.length; li++) {
    const laneNorm = lanes[li];
    const ly = laneNorm * ry;
    const halfLaneSpan = rx * Math.sqrt(Math.max(0.16, 1 - laneNorm * laneNorm)) * 0.78;

    for (let k = 0; k < 2; k++) {
      const phase = (time * 1.15 + li * 0.29 + k * 0.5) % 1;
      const xPos = (phase * 2 - 1) * halfLaneSpan;
      const flowAlpha = Math.sin(phase * Math.PI) * 0.85;

      // Flowing wind tail
      ctx.strokeStyle = `rgba(186, 230, 253, ${(flowAlpha * 0.68).toFixed(3)})`;
      ctx.lineWidth = 1.9 * scale;
      ctx.beginPath();
      ctx.moveTo(xPos - 22 * scale, ly);
      ctx.lineTo(xPos + 4 * scale, ly);
      ctx.stroke();

      // Directional chevron arrowhead
      ctx.strokeStyle = `rgba(240, 249, 255, ${(flowAlpha * 0.94).toFixed(3)})`;
      ctx.lineWidth = 2.2 * scale;
      ctx.beginPath();
      ctx.moveTo(xPos - 2 * scale, ly - 5 * scale);
      ctx.lineTo(xPos + 6 * scale, ly);
      ctx.lineTo(xPos - 2 * scale, ly + 5 * scale);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 2. Crisp upright zone label clamped cleanly inside screen bounds (borderless)
  const sinA = Math.sin(windAngle);
  const cosA = Math.cos(windAngle);
  const vertExtent = Math.hypot(rx * sinA, ry * cosA);
  drawWeatherLabelPill(
    ctx,
    weather.x,
    weather.y - vertExtent - 6 * scale,
    '强风区',
    '#64ACA2',
    scale,
    width,
    height
  );

  ctx.restore();
}

export function drawWeatherWarning(ctx, world, time) {
  const { scale, weather, width, height } = world;
  if (weather.phase !== 'warning') return;

  const progress = 1 - Math.max(0, weather.warningTimer / Math.max(0.1, weather.warningDuration));
  const pulse = 0.5 + 0.5 * Math.sin(time * 11);

  // In-place formation telegraph for Thunderstorm Cell
  if (weather.type === 'storm') {
    const r = weather.radius || 58 * scale;
    ctx.save();
    ctx.fillStyle = `rgba(88, 28, 135, ${(0.12 + pulse * 0.10).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(weather.x, weather.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(248, 113, 113, ${(0.55 + pulse * 0.35).toFixed(3)})`;
    ctx.lineWidth = 2.0 * scale;
    ctx.setLineDash([7 * scale, 5 * scale]);
    ctx.lineDashOffset = -time * 22 * scale;
    ctx.beginPath();
    ctx.arc(weather.x, weather.y, r * 0.94, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Center countdown beacon
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.beginPath();
    ctx.arc(weather.x, weather.y, (17 + pulse * 2) * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#F87171';
    ctx.lineWidth = 2.8 * scale;
    ctx.beginPath();
    ctx.arc(weather.x, weather.y, 17 * scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
    ctx.stroke();

    drawLightningBolt(ctx, weather.x, weather.y, 9.5 * scale, '#FDE047');

    drawWeatherLabelPill(
      ctx,
      weather.x,
      weather.y + 21 * scale,
      '雷暴预警',
      '#BD7E78',
      scale,
      width,
      height
    );
    ctx.restore();
    return;
  }

  // Edge countdown beacon for incoming Strong Wind Corridor
  const pad = 28 * scale;
  const ix = weather.fromLeft ? pad : width - pad;
  const iy = Math.max(76 * scale, Math.min(height - 60 * scale, weather.y));

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.80)';
  ctx.beginPath();
  ctx.arc(ix, iy, (16 + pulse * 2.2) * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 2.8 * scale;
  ctx.beginPath();
  ctx.arc(ix, iy, 16 * scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
  ctx.stroke();

  ctx.save();
  ctx.translate(ix, iy);
  ctx.rotate(weather.windAngle ?? 0);
  ctx.strokeStyle = '#E0F2FE';
  ctx.lineWidth = 2.2 * scale;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const shift = ((time * 2.2) % 1 - 0.5) * 3.5 * scale;
  for (let c = -1; c <= 1; c += 2) {
    const cx = c * 3.4 * scale + shift;
    ctx.beginPath();
    ctx.moveTo(cx - 3.2 * scale, -4.5 * scale);
    ctx.lineTo(cx + 2.2 * scale, 0);
    ctx.lineTo(cx - 3.2 * scale, 4.5 * scale);
    ctx.stroke();
  }
  ctx.restore();

  const labelW = 34 * scale;
  const labelH = 15.5 * scale;
  const labelR = Math.max(2.5, Math.round(3 * scale));
  ctx.fillStyle = 'rgba(16, 42, 61, 0.88)';
  roundRectPath(ctx, ix - labelW * 0.5, iy + 18 * scale, labelW, labelH, labelR);
  ctx.fill();
  ctx.fillStyle = '#F2F6F8';
  ctx.font = `600 ${Math.round(8.5 * scale)}px "PingFang SC", -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('强风', ix, iy + 18 * scale + labelH * 0.5 + 0.3 * scale);
  ctx.restore();
}

export function drawWeatherAndClouds(ctx, world, time) {
  const { scale, clouds, weather } = world;

  // 1. Ultra-light high-altitude foreground effects (never obscures planes, fuel gauges, or TCAS rings)
  if (weather.phase === 'active' && weather.alpha > 0.01) {
    if (weather.type === 'wind') {
      const rx = weather.rx || weather.radius || 84 * scale;
      const ry = weather.ry || weather.radius * 0.65 || 50 * scale;
      ctx.save();
      ctx.translate(weather.x, weather.y);
      ctx.rotate(weather.windAngle ?? 0);
      ctx.strokeStyle = '#E0F2FE';
      ctx.lineWidth = 1.6 * scale;
      ctx.lineCap = 'round';

      const wispLanes = [-0.28, 0.28];
      for (let i = 0; i < wispLanes.length; i++) {
        const ly = wispLanes[i] * ry;
        const phase = (time * 1.6 + i * 0.47) % 1;
        const xPos = (phase * 2 - 1) * rx * 0.65;
        const a = Math.sin(phase * Math.PI);
        ctx.globalAlpha = weather.alpha * 0.24 * a;
        ctx.beginPath();
        ctx.moveTo(xPos - 28 * scale, ly);
        ctx.lineTo(xPos + 10 * scale, ly);
        ctx.stroke();
      }
      ctx.restore();
    } else if (weather.type === 'storm') {
      const r = weather.radius || 58 * scale;
      ctx.save();
      ctx.translate(weather.x, weather.y);
      ctx.strokeStyle = '#DDD6FE';
      ctx.lineWidth = 1.3 * scale;
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const phase = (time * 1.9 + i * 0.27) % 1;
        const sx = (i - 1.5) * r * 0.36;
        const sy = (phase - 0.5) * r * 1.1;
        const a = Math.sin(phase * Math.PI);
        ctx.globalAlpha = weather.alpha * 0.22 * a;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 6 * scale);
        ctx.lineTo(sx - 4 * scale, sy + 7 * scale);
        ctx.stroke();
      }
      if (weather.strikeFlash > 0.02) {
        ctx.globalAlpha = weather.strikeFlash * 0.42;
        ctx.fillStyle = '#F5F3FF';
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.08, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // 2. Soft sunlit translucent clouds drifting peacefully overhead
  ctx.save();
  for (let i = 0; i < clouds.length; i++) {
    const c = clouds[i];
    ctx.fillStyle = `rgba(255, 255, 255, ${c.alpha.toFixed(3)})`;
    const cs = c.scale;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 18 * cs, 0, Math.PI * 2);
    ctx.arc(c.x + 16 * cs, c.y - 5 * cs, 14 * cs, 0, Math.PI * 2);
    ctx.arc(c.x - 15 * cs, c.y + 2 * cs, 13 * cs, 0, Math.PI * 2);
    ctx.arc(c.x + 28 * cs, c.y + 3 * cs, 11 * cs, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawParticlesAndPopups(ctx, particles, popups, scale) {
  // Particles
  ctx.save();
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.45 + 0.55 * alpha), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Floating juicy score & event popups
  ctx.save();
  for (let i = 0; i < popups.length; i++) {
    const pop = popups[i];
    const t = 1 - pop.life / pop.maxLife;
    const alpha = t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.55) / 0.45);
    const popScale = t < 0.18 ? 0.75 + (t / 0.18) * 0.35 : 1.0 + Math.max(0, (0.28 - t) * 0.4);

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(pop.x, pop.y);
    ctx.scale(popScale, popScale);

    ctx.font = `800 ${Math.round((pop.fontSize || 16) * scale)}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Crisp outline for readability on ocean & island
    ctx.lineWidth = 3.5 * scale;
    ctx.strokeStyle = 'rgba(16, 42, 61, 0.78)';
    ctx.strokeText(pop.text, 0, 0);
    ctx.fillStyle = pop.color || '#F2F6F8';
    ctx.fillText(pop.text, 0, 0);

    if (pop.subText) {
      ctx.font = `600 ${Math.round(11 * scale)}px "PingFang SC", -apple-system, sans-serif`;
      ctx.lineWidth = 3 * scale;
      ctx.strokeText(pop.subText, 0, 17 * scale);
      ctx.fillStyle = '#C5DDE9';
      ctx.fillText(pop.subText, 0, 17 * scale);
    }

    ctx.restore();
  }
  ctx.restore();
}

/**
 * Renders an exact miniature top-down aircraft vector for the Field Guide card.
 */
export function drawAircraftMiniIcon(ctx, type, cx, cy, size, time = 0, withShadow = false) {
  const spec = AIRCRAFT_TYPES[type] || AIRCRAFT_TYPES.airliner;
  const s = size / 38;
  if (withShadow) {
    ctx.save();
    ctx.translate(cx + 1.1 * (size / 20), cy + 1.7 * (size / 20));
    ctx.rotate(-0.52);
    ctx.scale(type === 'heli' ? s * 1.16 : s, type === 'heli' ? s * 1.16 : s);
    ctx.fillStyle = 'rgba(7, 24, 38, 0.30)';
    traceAircraftSilhouette(ctx, type);
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.52);
  ctx.scale(s, s);
  if (type === 'airliner') {
    drawJetlinerVector(ctx, spec.color, spec.darkColor);
  } else if (type === 'prop') {
    drawPropPlaneVector(ctx, spec.color, spec.darkColor, time * 12);
  } else if (type === 'heli') {
    ctx.scale(1.16, 1.16);
    drawHelicopterVector(ctx, spec.color, spec.darkColor, time * 4 + 0.55);
  } else if (type === 'rainbow') {
    drawRainbowJetVector(ctx, time);
  }
  ctx.restore();
}

/**
 * Renders minimalist native vector emblems for Weather & Rules entries in the Field Guide card.
 */
export function drawGuideRuleIcon(ctx, kind, cx, cy, size) {
  const u = size / 28;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'wind') {
    // Soft reef-blue elliptical slipstream + directional flow chevrons
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 12.5 * u, 8.8 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = Math.max(1.3, 1.7 * u);
    const ys = [-3.8 * u, 0, 3.8 * u];
    const lens = [6.5 * u, 9.0 * u, 6.5 * u];
    for (let i = 0; i < ys.length; i++) {
      ctx.beginPath();
      ctx.moveTo(-lens[i] * 0.9, ys[i]);
      ctx.lineTo(lens[i] * 0.55, ys[i]);
      ctx.stroke();
    }
    ctx.strokeStyle = '#F2F6F8';
    ctx.beginPath();
    ctx.moveTo(2.4 * u, -3.4 * u);
    ctx.lineTo(6.4 * u, 0);
    ctx.lineTo(2.4 * u, 3.4 * u);
    ctx.stroke();
  } else if (kind === 'storm') {
    // Dark thunderhead disc + crisp lightning bolt
    ctx.fillStyle = 'rgba(124, 58, 237, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, 11.2 * u, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#BD7E78';
    ctx.lineWidth = Math.max(1.2, 1.5 * u);
    ctx.setLineDash([3.6 * u, 2.8 * u]);
    ctx.beginPath();
    ctx.arc(0, 0, 10.6 * u, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    drawLightningBolt(ctx, 0, 0, 7.2 * u, '#FDE047');
  } else if (kind === 'fuel') {
    // Low-fuel countdown arc with centered droplet/alert dot
    const r = 9.5 * u;
    ctx.strokeStyle = 'rgba(226, 240, 248, 0.16)';
    ctx.lineWidth = Math.max(2.0, 2.5 * u);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2, Math.PI * 0.48);
    ctx.stroke();

    ctx.strokeStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI * 0.12);
    ctx.stroke();

    // Exclamation mark inside fuel ring
    ctx.fillStyle = '#F2F6F8';
    roundRectPath(ctx, -1.2 * u, -4.5 * u, 2.4 * u, 5.6 * u, 1 * u);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 3.6 * u, 1.35 * u, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'safety') {
    // Collision warning ring (top-left) + 5 aviation signal bars (bottom-right)
    ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
    ctx.beginPath();
    ctx.arc(-4.2 * u, -3.5 * u, 6.4 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = Math.max(1.3, 1.5 * u);
    ctx.beginPath();
    ctx.arc(-4.2 * u, -3.5 * u, 6.4 * u, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#F2F6F8';
    roundRectPath(ctx, -5.0 * u, -6.5 * u, 1.6 * u, 3.8 * u, 0.7 * u);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-4.2 * u, -1.1 * u, 0.9 * u, 0, Math.PI * 2);
    ctx.fill();

    // Mini 4 signal bars representing radio lost-signal lives
    const barW = 2.0 * u;
    const barGap = 1.6 * u;
    const baseX = -0.8 * u;
    const baseY = 9.5 * u;
    for (let i = 0; i < 4; i++) {
      const h = (4.2 + i * 1.6) * u;
      ctx.fillStyle = i < 3 ? '#64ACA2' : '#23455C';
      roundRectPath(ctx, baseX + i * (barW + barGap), baseY - h, barW, h, 0.7 * u);
      ctx.fill();
    }
  }

  ctx.restore();
}

export function hexToRgba(hex, alpha) {
  if (!hex || hex[0] !== '#') return `rgba(255,255,255,${alpha})`;
  const clean = hex.slice(1);
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}
