import { GAME_CONFIG, PALETTE } from './constants.js';

/**
 * Deterministic PRNG so island palms, reef ripples, and clouds look handcrafted
 * and remain stable across screen resizes.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Draws a closed smooth spline through an array of {x, y} control points.
 */
export function traceSmoothClosedCurve(ctx, pts) {
  const n = pts.length;
  if (n < 3) return;
  ctx.beginPath();
  const last = pts[n - 1];
  const first = pts[0];
  ctx.moveTo((last.x + first.x) / 2, (last.y + first.y) / 2);
  for (let i = 0; i < n; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    ctx.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
  }
  ctx.closePath();
}

export function createWorld(platform) {
  let width = platform.width;
  let height = platform.height;
  let scale = Math.min(width / 390, height / 760);

  let islandCenter = { x: width * 0.5, y: height * 0.51 };
  let islandRx = width * 0.37;
  let islandRy = height * 0.215;

  let islandPoly = [];
  let grassPoly = [];
  let reefPoly = [];
  let runways = [];
  let tower = { x: 0, y: 0, radarAngle: 0 };
  let trees = [];
  let waves = [];
  let clouds = [];
  let terrainCache = null;

  // Unified dynamic weather zone ('wind' | 'storm')
  let weatherEventSeq = 1;
  let lastWeatherType = null;
  const seenWeatherTypes = new Set();

  let weather = {
    id: 0,
    type: 'wind', // 'wind' | 'storm'
    phase: 'idle', // 'idle' | 'warning' | 'active'
    active: false,
    fromLeft: true,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    rx: 88,
    ry: 52,
    radius: 58,
    windAngle: 0,
    alpha: 0,
    timer: 0,
    duration: GAME_CONFIG.windEventDurationSec,
    warningTimer: 0,
    warningDuration: GAME_CONFIG.windWarningSec,
    justActivated: false,
    strikeFlash: 0,
  };

  function buildIslandPolygons() {
    // Organic coastal silhouette tuned so all 3 runways + tower sit comfortably on lush land
    const contourOffsets = [
      { a: -Math.PI * 0.92, rx: 0.96, ry: 0.92 },
      { a: -Math.PI * 0.68, rx: 1.04, ry: 1.05 },
      { a: -Math.PI * 0.44, rx: 1.02, ry: 0.98 },
      { a: -Math.PI * 0.20, rx: 1.12, ry: 0.94 },
      { a: Math.PI * 0.04, rx: 1.12, ry: 0.96 },
      { a: Math.PI * 0.28, rx: 1.04, ry: 1.08 },
      { a: Math.PI * 0.52, rx: 0.96, ry: 1.02 },
      { a: Math.PI * 0.76, rx: 1.05, ry: 1.08 },
    ];

    const makeRing = (mulX, mulY) =>
      contourOffsets.map((c) => ({
        x: islandCenter.x + Math.cos(c.a) * islandRx * c.rx * mulX,
        y: islandCenter.y + Math.sin(c.a) * islandRy * c.ry * mulY,
      }));

    reefPoly = makeRing(1.24, 1.24);
    islandPoly = makeRing(1.0, 1.0);
    grassPoly = makeRing(0.89, 0.87);
  }

  function buildRunways() {
    const cx = islandCenter.x;
    const cy = islandCenter.y;

    // 1. Main Blue Runway (RWY 36): vertical northbound on left side of island
    const blueX = cx - islandRx * 0.34;
    const blueEntryY = cy + islandRy * 0.66;
    const blueEndY = cy - islandRy * 0.62;
    const blueLen = blueEntryY - blueEndY;

    // 2. Commuter Amber Runway (RWY 27): horizontal westbound on upper-right of island
    const amberY = cy - islandRy * 0.24;
    const amberEntryX = cx + islandRx * 0.80;
    const amberEndX = cx + islandRx * 0.04;
    const amberLen = amberEntryX - amberEndX;

    // 3. Rescue Helipad (PAD H): lower-right apron
    const heliX = cx + islandRx * 0.44;
    const heliY = cy + islandRy * 0.42;

    tower = {
      x: cx + islandRx * 0.06,
      y: cy + islandRy * 0.20,
      radarAngle: 0,
    };

    runways = [
      {
        id: 'blue',
        code: '36',
        name: '主跑道',
        kind: 'runway',
        color: PALETTE.blue,
        darkColor: PALETTE.blueDark,
        entryX: blueX,
        entryY: blueEntryY,
        endX: blueX,
        endY: blueEndY,
        heading: -Math.PI / 2,
        length: blueLen,
        width: Math.max(26, 30 * scale),
        entryRadius: Math.max(24, 28 * scale),
        snapRadius: Math.max(38, 46 * scale),
        accepts: ['airliner', 'rainbow'],
        pulseBoost: 0,
      },
      {
        id: 'amber',
        code: '27',
        name: '轻型跑道',
        kind: 'runway',
        color: PALETTE.amber,
        darkColor: PALETTE.amberDark,
        entryX: amberEntryX,
        entryY: amberY,
        endX: amberEndX,
        endY: amberY,
        heading: Math.PI,
        length: amberLen,
        width: Math.max(22, 25 * scale),
        entryRadius: Math.max(22, 26 * scale),
        snapRadius: Math.max(36, 44 * scale),
        accepts: ['prop', 'rainbow'],
        pulseBoost: 0,
      },
      {
        id: 'heli',
        code: 'H',
        name: '停机坪',
        kind: 'helipad',
        color: PALETTE.green,
        darkColor: PALETTE.greenDark,
        entryX: heliX,
        entryY: heliY,
        endX: heliX,
        endY: heliY,
        heading: 0,
        length: 0,
        width: Math.max(38, 42 * scale),
        entryRadius: Math.max(22, 26 * scale),
        snapRadius: Math.max(36, 44 * scale),
        accepts: ['heli'],
        pulseBoost: 0,
      },
    ];
  }

  function isPointNearRunwayOrTower(x, y, pad) {
    // Check tower & terminal
    if (Math.hypot(x - tower.x, y - tower.y) < pad + 26 * scale) return true;
    for (let i = 0; i < runways.length; i++) {
      const r = runways[i];
      if (r.kind === 'helipad') {
        if (Math.hypot(x - r.entryX, y - r.entryY) < r.width * 0.72 + pad) return true;
      } else {
        // Distance to segment
        const vx = r.endX - r.entryX;
        const vy = r.endY - r.entryY;
        const len2 = vx * vx + vy * vy || 1;
        const t = Math.max(-0.15, Math.min(1.15, ((x - r.entryX) * vx + (y - r.entryY) * vy) / len2));
        const px = r.entryX + vx * t;
        const py = r.entryY + vy * t;
        if (Math.hypot(x - px, y - py) < r.width * 0.8 + pad) return true;
      }
    }
    return false;
  }

  function buildTreesAndAmbient() {
    const rand = mulberry32(20190912);
    trees = [];
    for (let i = 0; i < 65; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = 0.25 + Math.sqrt(rand()) * 0.56;
      const tx = islandCenter.x + Math.cos(angle) * islandRx * dist;
      const ty = islandCenter.y + Math.sin(angle) * islandRy * dist;
      if (isPointNearRunwayOrTower(tx, ty, 13 * scale)) continue;
      // Avoid clustering right on top of another tree
      let tooClose = false;
      for (let j = 0; j < trees.length; j++) {
        if (Math.hypot(tx - trees[j].x, ty - trees[j].y) < 11 * scale) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      trees.push({
        x: tx,
        y: ty,
        r: (4.5 + rand() * 4.5) * scale,
        shade: rand() > 0.5 ? '#2F8548' : '#3C9B56',
        highlight: rand() > 0.4 ? '#72D182' : '#5EC472',
      });
    }

    waves = [];
    for (let i = 0; i < 24; i++) {
      waves.push({
        x: rand() * width,
        y: rand() * height,
        len: (16 + rand() * 24) * scale,
        speed: (6 + rand() * 9) * scale,
        phase: rand() * Math.PI * 2,
      });
    }

    clouds = [];
    for (let i = 0; i < 4; i++) {
      clouds.push({
        x: rand() * width,
        y: (0.1 + rand() * 0.78) * height,
        scale: (0.75 + rand() * 0.65) * scale,
        speed: (8 + rand() * 8) * scale,
        alpha: 0.16 + rand() * 0.12,
      });
    }
  }

  function renderStaticTerrainToCache() {
    const dpr = platform.dpr;
    terrainCache = platform.createOffscreenCanvas(width * dpr, height * dpr);
    const ctx = terrainCache.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Ocean vertical gradient
    const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
    oceanGrad.addColorStop(0, '#094E72');
    oceanGrad.addColorStop(0.45, PALETTE.oceanMid);
    oceanGrad.addColorStop(0.75, '#1795B8');
    oceanGrad.addColorStop(1, '#0C658B');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle radial sun sheen over ocean center
    const glow = ctx.createRadialGradient(
      islandCenter.x,
      islandCenter.y,
      islandRx * 0.35,
      islandCenter.x,
      islandCenter.y,
      Math.max(width, height) * 0.68
    );
    glow.addColorStop(0, 'rgba(126, 232, 223, 0.28)');
    glow.addColorStop(0.5, 'rgba(56, 189, 248, 0.08)');
    glow.addColorStop(1, 'rgba(9, 78, 114, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // 2. Shallow reef halo
    ctx.save();
    traceSmoothClosedCurve(ctx, reefPoly);
    ctx.fillStyle = 'rgba(72, 217, 220, 0.34)';
    ctx.fill();
    ctx.restore();

    // Inner shallow turquoise band
    ctx.save();
    const innerReef = islandPoly.map((p) => ({
      x: islandCenter.x + (p.x - islandCenter.x) * 1.11,
      y: islandCenter.y + (p.y - islandCenter.y) * 1.11,
    }));
    traceSmoothClosedCurve(ctx, innerReef);
    ctx.fillStyle = 'rgba(125, 233, 223, 0.45)';
    ctx.fill();
    ctx.restore();

    // 3. Sandy beach base + soft shoreline shadow
    ctx.save();
    ctx.translate(0, 4 * scale);
    traceSmoothClosedCurve(ctx, islandPoly);
    ctx.fillStyle = 'rgba(8, 56, 82, 0.24)';
    ctx.fill();
    ctx.restore();

    traceSmoothClosedCurve(ctx, islandPoly);
    const sandGrad = ctx.createLinearGradient(
      islandCenter.x - islandRx,
      islandCenter.y - islandRy,
      islandCenter.x + islandRx,
      islandCenter.y + islandRy
    );
    sandGrad.addColorStop(0, '#FAEBCA');
    sandGrad.addColorStop(1, PALETTE.sandWarm);
    ctx.fillStyle = sandGrad;
    ctx.fill();

    // 4. Lush grass plateau
    traceSmoothClosedCurve(ctx, grassPoly);
    const grassGrad = ctx.createLinearGradient(
      islandCenter.x - islandRx,
      islandCenter.y - islandRy,
      islandCenter.x + islandRx,
      islandCenter.y + islandRy
    );
    grassGrad.addColorStop(0, PALETTE.grassBright);
    grassGrad.addColorStop(0.55, PALETTE.grassBase);
    grassGrad.addColorStop(1, PALETTE.grassShadow);
    ctx.fillStyle = grassGrad;
    ctx.fill();

    // Subtle elevation patch inside grass
    ctx.save();
    traceSmoothClosedCurve(ctx, grassPoly);
    ctx.clip();
    ctx.beginPath();
    ctx.ellipse(
      islandCenter.x - islandRx * 0.14,
      islandCenter.y - islandRy * 0.12,
      islandRx * 0.52,
      islandRy * 0.44,
      -0.25,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = 'rgba(163, 235, 165, 0.18)';
    ctx.fill();
    ctx.restore();

    // 5. Airport concrete taxiways & apron connecting runways & tower
    const blueRwy = runways[0];
    const amberRwy = runways[1];
    const heliPad = runways[2];

    ctx.save();
    ctx.strokeStyle = PALETTE.apron;
    ctx.lineCap = 'round';
    ctx.lineWidth = 10 * scale;
    // Taxiway from Blue runway midpoint to Tower apron
    ctx.beginPath();
    ctx.moveTo(blueRwy.entryX, islandCenter.y + islandRy * 0.08);
    ctx.lineTo(tower.x, tower.y);
    ctx.lineTo(amberRwy.endX + amberRwy.length * 0.25, amberRwy.entryY);
    ctx.stroke();

    // Apron pad around tower and helipad
    ctx.fillStyle = PALETTE.apron;
    ctx.beginPath();
    ctx.arc(tower.x, tower.y, 18 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Subtle taxiway yellow centerline
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
    ctx.lineWidth = 1.4 * scale;
    ctx.setLineDash([4 * scale, 4 * scale]);
    ctx.beginPath();
    ctx.moveTo(blueRwy.entryX + 12 * scale, islandCenter.y + islandRy * 0.08);
    ctx.lineTo(tower.x, tower.y);
    ctx.lineTo(amberRwy.endX + amberRwy.length * 0.25, amberRwy.entryY + 10 * scale);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 6. Draw fixed-wing runways (asphalt, shoulder, piano keys, center dashes, code)
    runways.forEach((r) => {
      if (r.kind === 'runway') {
        drawStaticRunway(ctx, r, scale);
      } else if (r.kind === 'helipad') {
        drawStaticHelipad(ctx, r, scale);
      }
    });

    // 7. Draw Terminal building + Control Tower base
    drawStaticTowerAndTerminal(ctx, tower, scale);

    // 8. Draw Stylized Tropical Trees
    trees.forEach((tr) => {
      // Tree shadow
      ctx.fillStyle = 'rgba(20, 68, 36, 0.26)';
      ctx.beginPath();
      ctx.arc(tr.x + 2.2 * scale, tr.y + 2.8 * scale, tr.r, 0, Math.PI * 2);
      ctx.fill();

      // Main canopy
      ctx.fillStyle = tr.shade;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2);
      ctx.fill();

      // Sunlit crown highlight
      ctx.fillStyle = tr.highlight;
      ctx.beginPath();
      ctx.arc(tr.x - tr.r * 0.25, tr.y - tr.r * 0.25, tr.r * 0.56, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function drawStaticRunway(ctx, r, s) {
    ctx.save();
    ctx.translate(r.entryX, r.entryY);
    ctx.rotate(r.heading);

    const len = r.length;
    const w = r.width;
    const halfW = w / 2;

    // Outer shoulder / concrete border
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.fillRect(-5 * s, -halfW - 3 * s, len + 10 * s, w + 8 * s);

    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(-3 * s, -halfW - 2.2 * s, len + 6 * s, w + 4.4 * s);

    // Asphalt strip
    ctx.fillStyle = PALETTE.asphalt;
    ctx.fillRect(0, -halfW, len, w);

    // Color-coded runway edge accent rails
    ctx.fillStyle = r.color;
    ctx.fillRect(0, -halfW, len, 2.5 * s);
    ctx.fillRect(0, halfW - 2.5 * s, len, 2.5 * s);

    // Threshold piano keys at entry
    ctx.fillStyle = '#F8FAFC';
    const stripes = 4;
    const stripeGap = (w - 9 * s) / stripes;
    for (let i = 0; i < stripes; i++) {
      const sy = -halfW + 4.5 * s + i * stripeGap;
      ctx.fillRect(4 * s, sy, 9 * s, Math.max(1.8, stripeGap * 0.52));
    }

    // Center dashed line
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)';
    ctx.lineWidth = Math.max(1.8, 2.2 * s);
    ctx.setLineDash([9 * s, 8 * s]);
    ctx.beginPath();
    ctx.moveTo(24 * s, 0);
    ctx.lineTo(len - 10 * s, 0);
    ctx.stroke();
    ctx.setLineDash([]);

    // Runway number code
    ctx.save();
    ctx.translate(18 * s, 0);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.font = `700 ${Math.round(8.5 * s)}px -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(r.code, 0, 0);
    ctx.restore();

    ctx.restore();
  }

  function drawStaticHelipad(ctx, r, s) {
    ctx.save();
    ctx.translate(r.entryX, r.entryY);
    const rad = r.width * 0.5;

    // Shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.beginPath();
    ctx.arc(2 * s, 3 * s, rad + 2 * s, 0, Math.PI * 2);
    ctx.fill();

    // Concrete outer rim
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.arc(0, 0, rad + 2 * s, 0, Math.PI * 2);
    ctx.fill();

    // Dark pad center
    ctx.fillStyle = PALETTE.asphalt;
    ctx.beginPath();
    ctx.arc(0, 0, rad - 1 * s, 0, Math.PI * 2);
    ctx.fill();

    // Bright green ring
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.arc(0, 0, rad - 4 * s, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(52, 211, 153, 0.14)';
    ctx.fill();
    ctx.stroke();

    // Crisp 'H' marking
    ctx.fillStyle = '#FFFFFF';
    const hw = rad * 0.42;
    const hh = rad * 0.52;
    const thick = Math.max(2.5, 3.2 * s);
    ctx.fillRect(-hw, -hh, thick, hh * 2);
    ctx.fillRect(hw - thick, -hh, thick, hh * 2);
    ctx.fillRect(-hw, -thick / 2, hw * 2, thick);

    ctx.restore();
  }

  function drawStaticTowerAndTerminal(ctx, t, s) {
    ctx.save();
    ctx.translate(t.x, t.y);

    // Terminal building right next to tower
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.fillRect(-16 * s, -4 * s, 18 * s, 12 * s);
    ctx.fillStyle = PALETTE.terminalRoof;
    ctx.fillRect(-18 * s, -6 * s, 18 * s, 12 * s);
    ctx.fillStyle = PALETTE.terminalAccent;
    ctx.fillRect(-18 * s, -6 * s, 18 * s, 3.2 * s);

    // Control Tower (tribute to original tower.png!)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.arc(5 * s, 3 * s, 9.5 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.arc(3 * s, 0, 9 * s, 0, Math.PI * 2);
    ctx.fill();

    // Glass observation deck ring
    ctx.fillStyle = '#0EA5E9';
    ctx.beginPath();
    ctx.arc(3 * s, 0, 6.4 * s, 0, Math.PI * 2);
    ctx.fill();

    // White roof dome
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(3 * s, 0, 4 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function rebuild() {
    width = platform.width;
    height = platform.height;
    scale = Math.min(width / 390, height / 760);
    islandCenter = { x: width * 0.5, y: height * 0.515 };
    islandRx = Math.min(width * 0.39, height * 0.23);
    islandRy = Math.min(height * 0.215, width * 0.44);

    buildIslandPolygons();
    buildRunways();
    buildTreesAndAmbient();
    renderStaticTerrainToCache();
  }

  function pickSafeAirspacePoint(radius, aircrafts = [], preferClearPlanes = true) {
    const safeTop = platform.safeTop || 0;
    const safeBottom = platform.safeBottom || 0;
    const padX = Math.max(radius + 14 * scale, width * 0.17);
    const minY = Math.max(safeTop + 96 * scale, height * 0.17);
    const maxY = Math.min(height - safeBottom - 68 * scale, height * 0.84);

    // Offshore quadrant anchors naturally clear of island runways/helipad
    const zones = [
      { x0: padX, x1: width * 0.44, y0: minY, y1: Math.max(minY + 12 * scale, height * 0.28) },
      { x0: width * 0.56, x1: width - padX, y0: minY, y1: Math.max(minY + 12 * scale, height * 0.28) },
      { x0: padX, x1: width * 0.42, y0: Math.min(maxY - 12 * scale, height * 0.72), y1: maxY },
      { x0: width * 0.58, x1: width - padX, y0: Math.min(maxY - 12 * scale, height * 0.72), y1: maxY },
    ];

    let bestPt = null;
    let bestScore = -Infinity;

    for (let attempt = 0; attempt < 24; attempt++) {
      const z = zones[Math.floor(Math.random() * zones.length)];
      const cx = z.x0 + Math.random() * Math.max(1, z.x1 - z.x0);
      const cy = z.y0 + Math.random() * Math.max(1, z.y1 - z.y0);

      // Strictly keep clear of all runways, helipad, and control tower
      if (isPointNearRunwayOrTower(cx, cy, radius + 22 * scale)) {
        continue;
      }

      let minPlaneDist = 9999;
      if (preferClearPlanes && aircrafts && aircrafts.length > 0) {
        for (let i = 0; i < aircrafts.length; i++) {
          const ac = aircrafts[i];
          if (ac.landed || ac.done) continue;
          const d = Math.hypot(ac.x - cx, ac.y - cy);
          if (d < minPlaneDist) minPlaneDist = d;
        }
      }

      // Strongly prefer spots with generous margin away from active planes
      if (minPlaneDist > bestScore) {
        bestScore = minPlaneDist;
        bestPt = { x: cx, y: cy };
        if (minPlaneDist >= radius + 68 * scale) {
          break;
        }
      }
    }

    if (bestPt) return bestPt;
    // Guaranteed safe upper-left ocean fallback
    return {
      x: Math.max(padX, width * 0.28),
      y: Math.max(minY, height * 0.21),
    };
  }

  function spawnWeatherGust() {
    const fromLeft = Math.random() > 0.5;
    const upper = Math.random() > 0.48;
    const rx = Math.max(76, 88 * scale);
    const ry = Math.max(46, 52 * scale);

    const safeTop = platform.safeTop || 0;
    const safeBottom = platform.safeBottom || 0;
    const minUpperY = Math.max(height * 0.19, safeTop + 108 * scale);
    const maxUpperY = Math.max(minUpperY + 12 * scale, height * 0.28);
    const minLowerY = height * 0.73;
    const maxLowerY = Math.max(minLowerY + 12 * scale, Math.min(height * 0.82, height - safeBottom - 70 * scale));

    const startX = fromLeft ? -rx * 0.72 : width + rx * 0.72;
    const startY = upper
      ? minUpperY + Math.random() * (maxUpperY - minUpperY)
      : minLowerY + Math.random() * (maxLowerY - minLowerY);

    const duration = GAME_CONFIG.windEventDurationSec;
    const driftSpeed = (width + rx * 1.55) / duration;
    const tilt = (Math.random() - 0.5) * 0.30; // gentle diagonal wind lane (~±8.5°)
    const windAngle = fromLeft ? tilt : Math.PI + tilt;

    weather.id = weatherEventSeq++;
    weather.type = 'wind';
    weather.phase = 'warning';
    weather.active = false;
    weather.fromLeft = fromLeft;
    weather.x = startX;
    weather.y = startY;
    weather.vx = Math.cos(windAngle) * driftSpeed;
    weather.vy = Math.sin(windAngle) * driftSpeed * 0.35;
    weather.rx = rx;
    weather.ry = ry;
    weather.radius = (rx + ry) * 0.5;
    weather.windAngle = windAngle;
    weather.alpha = 0;
    weather.timer = 0;
    weather.duration = duration;
    weather.warningDuration = GAME_CONFIG.windWarningSec;
    weather.warningTimer = GAME_CONFIG.windWarningSec;
    weather.justActivated = false;
    weather.strikeFlash = 0;
    lastWeatherType = 'wind';
    seenWeatherTypes.add('wind');
  }

  function spawnWeatherStorm(aircrafts = []) {
    const radius = Math.max(50, 58 * scale);
    const pt = pickSafeAirspacePoint(radius, aircrafts, true);
    // Gentle drift roughly parallel to shoreline so storm never wanders onto runways
    const driftDirX = pt.x < width * 0.5 ? 1 : -1;
    const driftSpeed = (5.5 + Math.random() * 2.5) * scale;

    weather.id = weatherEventSeq++;
    weather.type = 'storm';
    weather.phase = 'warning';
    weather.active = false;
    weather.fromLeft = driftDirX > 0;
    weather.x = pt.x;
    weather.y = pt.y;
    weather.vx = driftDirX * driftSpeed;
    weather.vy = 0;
    weather.rx = radius;
    weather.ry = radius;
    weather.radius = radius;
    weather.windAngle = 0;
    weather.alpha = 0;
    weather.timer = 0;
    weather.duration = GAME_CONFIG.stormEventDurationSec;
    weather.warningDuration = GAME_CONFIG.stormWarningSec;
    weather.warningTimer = GAME_CONFIG.stormWarningSec;
    weather.justActivated = false;
    weather.strikeFlash = 0;
    lastWeatherType = 'storm';
    seenWeatherTypes.add('storm');
  }

  function pickNextWeatherType(score) {
    const unlocked = [];
    if (score >= GAME_CONFIG.windUnlockScore) unlocked.push({ type: 'wind', weight: 50 });
    if (score >= GAME_CONFIG.stormUnlockScore) unlocked.push({ type: 'storm', weight: 50 });
    if (unlocked.length === 0) return 'wind';

    // Prioritize introducing any newly unlocked weather type once so player discovers both promptly
    for (let i = 0; i < unlocked.length; i++) {
      if (!seenWeatherTypes.has(unlocked[i].type)) {
        return unlocked[i].type;
      }
    }

    // Avoid repeating the same weather back-to-back once multiple types are unlocked
    const pool =
      unlocked.length > 1
        ? unlocked.filter((u) => u.type !== lastWeatherType)
        : unlocked;
    const total = pool.reduce((sum, item) => sum + item.weight, 0);
    let r = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].weight;
      if (r <= 0) return pool[i].type;
    }
    return pool[0].type;
  }

  function spawnWeatherEvent(score, aircrafts = [], forcedType = null) {
    const chosen = forcedType || pickNextWeatherType(score);
    if (chosen === 'storm') {
      spawnWeatherStorm(aircrafts);
    } else {
      spawnWeatherGust();
    }
    return chosen;
  }

  function resetWeather(resetHistory = true) {
    weather.phase = 'idle';
    weather.active = false;
    weather.alpha = 0;
    weather.timer = 0;
    weather.warningTimer = 0;
    weather.justActivated = false;
    weather.strikeFlash = 0;
    if (resetHistory) {
      lastWeatherType = null;
      seenWeatherTypes.clear();
    }
  }

  function sampleWindAt(x, y) {
    if (weather.type !== 'wind' || weather.phase !== 'active' || weather.alpha <= 0.02) {
      return null;
    }
    const dx = x - weather.x;
    const dy = y - weather.y;
    const cos = Math.cos(weather.windAngle);
    const sin = Math.sin(weather.windAngle);
    const u = dx * cos + dy * sin;
    const v = -dx * sin + dy * cos;
    const nx = u / Math.max(1, weather.rx);
    const ny = v / Math.max(1, weather.ry);
    const dNorm = Math.hypot(nx, ny);
    if (dNorm >= 1) return null;

    // Consistent interior plateau (inner 62%) with C1 smooth feather over outer rim
    const rimT = Math.max(0, Math.min(1, (1 - dNorm) / 0.38));
    const spatialWeight = rimT * rimT * (3 - 2 * rimT);
    const strength = spatialWeight * weather.alpha;
    if (strength <= 0.01) return null;

    return {
      strength,
      angle: weather.windAngle,
    };
  }

  function sampleStormAt(x, y) {
    if (weather.type !== 'storm' || weather.phase !== 'active' || weather.alpha < 0.25) {
      return null;
    }
    const r = Math.max(1, weather.radius);
    const dNorm = Math.hypot(x - weather.x, y - weather.y) / r;
    if (dNorm >= 0.96) return null;

    // Inner eye charges faster (~1.25x), outer rim is more forgiving (~0.82x) for thrilling grazes
    const inEye = dNorm <= 0.56;
    const rate = inEye ? 1.25 : 0.82;
    return {
      inEye,
      rate,
      dNorm,
      strength: weather.alpha,
    };
  }

  function triggerStormStrikeFlash() {
    if (weather.type === 'storm') {
      weather.strikeFlash = 1.0;
    }
  }

  function update(dt, advanceWeather = true) {
    tower.radarAngle = (tower.radarAngle + dt * 1.45) % (Math.PI * 2);

    // Gentle ocean wave motion
    for (let i = 0; i < waves.length; i++) {
      const w = waves[i];
      w.x += w.speed * dt;
      w.phase += dt * 1.8;
      if (w.x > width + w.len) {
        w.x = -w.len;
      }
    }

    // Drifting translucent clouds
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.x += c.speed * dt;
      if (c.x > width + 90 * c.scale) {
        c.x = -90 * c.scale;
      }
    }

    // Decay runway pulse boosts
    for (let i = 0; i < runways.length; i++) {
      if (runways[i].pulseBoost > 0) {
        runways[i].pulseBoost = Math.max(0, runways[i].pulseBoost - dt * 2.4);
      }
    }

    // Decay brief weather flash effects smoothly even on gameover screen
    if (weather.strikeFlash > 0) {
      weather.strikeFlash = Math.max(0, weather.strikeFlash - dt * 3.0);
    }

    // Weather lifecycle: warning -> active drift -> idle (pauses cleanly when game paused)
    weather.justActivated = false;
    if (!advanceWeather) return;
    if (weather.phase === 'warning') {
      weather.warningTimer -= dt;
      if (weather.warningTimer <= 0) {
        weather.phase = 'active';
        weather.active = true;
        weather.timer = 0;
        weather.alpha = 0;
        weather.justActivated = true;
      }
    } else if (weather.phase === 'active') {
      weather.timer += dt;
      weather.x += weather.vx * dt;
      weather.y += weather.vy * dt;

      // Keep storm gently inside screen margins and strictly clear of runways
      if (weather.type === 'storm') {
        const marginX = weather.radius + 8 * scale;
        const nextX = weather.x + weather.vx * dt;
        const nextY = weather.y + weather.vy * dt;
        if (weather.x < marginX && weather.vx < 0) weather.vx = -weather.vx;
        if (weather.x > width - marginX && weather.vx > 0) weather.vx = -weather.vx;
        if (isPointNearRunwayOrTower(nextX, nextY, weather.radius + 14 * scale)) {
          weather.vx = -weather.vx;
          weather.vy = -weather.vy;
        }
      }

      const fadeIn = Math.min(1, weather.timer / 1.2);
      const fadeOut = Math.min(1, Math.max(0, (weather.duration - weather.timer) / 2.0));
      weather.alpha = Math.min(fadeIn, fadeOut);
      if (
        weather.timer >= weather.duration ||
        (weather.type === 'wind' &&
          (weather.x < -weather.rx * 1.6 || weather.x > width + weather.rx * 1.6))
      ) {
        resetWeather(false);
      }
    }
  }

  function getMatchingRunways(aircraftType) {
    return runways.filter((r) => r.accepts.includes(aircraftType));
  }

  function getRunwayById(id) {
    return runways.find((r) => r.id === id) || null;
  }

  rebuild();

  return {
    rebuild,
    update,
    spawnWeatherGust,
    spawnWeatherStorm,
    spawnWeatherEvent,
    resetWeather,
    sampleWindAt,
    sampleStormAt,
    triggerStormStrikeFlash,
    getMatchingRunways,
    getRunwayById,
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    get scale() {
      return scale;
    },
    get islandCenter() {
      return islandCenter;
    },
    get islandPoly() {
      return islandPoly;
    },
    get runways() {
      return runways;
    },
    get tower() {
      return tower;
    },
    get waves() {
      return waves;
    },
    get clouds() {
      return clouds;
    },
    get weather() {
      return weather;
    },
    get terrainCache() {
      return terrainCache;
    },
  };
}
