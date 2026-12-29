/**
 * Bespoke geometric modernist aviation logotype for "海岛空管".
 * Pure Canvas 2D vector paths (~4.5 KB, zero external font dependency, zero FOUT,
 * pixel-identical across Web and WeChat Mini Game).
 */

function fillPoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * Axis-aligned bar with optional 45-degree aviation chamfer corners.
 * chamfers = [topLeft, topRight, bottomRight, bottomLeft]
 */
function fillChamferRect(ctx, x, y, w, h, chamfers = [0, 0, 0, 0]) {
  const [tl, tr, br, bl] = chamfers;
  const pts = [];
  if (tl > 0) {
    pts.push([x, y + tl], [x + tl, y]);
  } else {
    pts.push([x, y]);
  }
  if (tr > 0) {
    pts.push([x + w - tr, y], [x + w, y + tr]);
  } else {
    pts.push([x + w, y]);
  }
  if (br > 0) {
    pts.push([x + w, y + h - br], [x + w - br, y + h]);
  } else {
    pts.push([x + w, y + h]);
  }
  if (bl > 0) {
    pts.push([x + bl, y + h], [x, y + h - bl]);
  } else {
    pts.push([x, y + h]);
  }
  fillPoly(ctx, pts);
}

function drawGlyphHai(ctx, primaryColor) {
  ctx.fillStyle = primaryColor;

  // 氵 Left three water strokes (forward-cut aviation slashes)
  fillPoly(ctx, [
    [13, 10],
    [27, 19],
    [22.5, 26.5],
    [8.5, 17.5],
  ]);
  fillPoly(ctx, [
    [9, 36.5],
    [23, 45.5],
    [18.5, 53],
    [4.5, 44],
  ]);
  fillPoly(ctx, [
    [7, 87],
    [22, 58.5],
    [28.5, 63],
    [14.5, 92],
  ]);

  // 𠂉 Top-left pie + top bar
  fillPoly(ctx, [
    [46, 6.5],
    [56.5, 6.5],
    [39, 35],
    [30.5, 31.5],
  ]);
  fillChamferRect(ctx, 45, 13, 49, 8.2, [0, 3, 0, 0]);

  // 母 Outer left-to-bottom L-frame (subtle dynamic slant on left leg)
  fillPoly(ctx, [
    [41, 28],
    [50, 28],
    [44.5, 76.5],
    [35.5, 76.5],
  ]);
  // 母 Bottom horizontal positioned cleanly above the lower hook (leaves crisp air gap!)
  fillChamferRect(ctx, 35.5, 69, 57.5, 7.6, [0, 2.5, 0, 2.5]);

  // 母 Top horizontal
  fillChamferRect(ctx, 41, 28, 46, 7.8, [2.5, 3, 0, 0]);

  // 母 Right vertical stem + crisp separated bottom-left hook
  fillPoly(ctx, [
    [77, 28],
    [87, 28],
    [83.5, 92.5],
    [73.5, 92.5],
  ]);
  fillPoly(ctx, [
    [60.5, 84.5],
    [83.5, 84.5],
    [83.5, 92.5],
    [63.5, 92.5],
  ]);

  // 母 Center full-width horizontal crossbar
  fillChamferRect(ctx, 30, 49.2, 66, 7.6, [2, 2.5, 0, 0]);

  // 母 Upper and lower interior dots (slightly angled \ for crisp calligraphic balance)
  fillPoly(ctx, [
    [55.5, 38.2],
    [63.8, 38.2],
    [66.2, 46.8],
    [57.8, 46.8],
  ]);
  fillPoly(ctx, [
    [53.8, 59],
    [62.2, 59],
    [64.5, 67],
    [56.2, 67],
  ]);
}

function drawGlyphDao(ctx, primaryColor, accentColor) {
  ctx.fillStyle = primaryColor;

  // Top short pie
  fillPoly(ctx, [
    [46.5, 5.5],
    [56.5, 5.5],
    [44.5, 16.5],
    [34.5, 16.5],
  ]);

  // Upper bird-head frame: top bar, left spine down to shelf, right head wall
  fillChamferRect(ctx, 18, 15.8, 63, 8.6, [3, 3, 0, 0]);
  fillChamferRect(ctx, 18, 15.8, 10.6, 41.5, [3, 0, 0, 2.5]);
  fillPoly(ctx, [
    [70.8, 15.8],
    [81, 15.8],
    [79, 43.5],
    [69, 43.5],
  ]);

  // Sweeping middle shelf + right outer hook leg
  fillChamferRect(ctx, 18, 49, 72, 8.6, [0, 3, 0, 2.5]);
  fillPoly(ctx, [
    [79.5, 49],
    [90, 49],
    [84, 92.5],
    [73.5, 92.5],
  ]);
  fillPoly(ctx, [
    [65, 84],
    [84, 84],
    [84, 92.5],
    [68, 92.5],
  ]);

  // Inner 山 (mountain/island peak) cleanly spaced from outer hook
  fillChamferRect(ctx, 31, 61.5, 9.2, 20.5, [2, 2, 0, 0]);
  fillChamferRect(ctx, 13.5, 67, 8.8, 19.5, [2, 0, 0, 2.5]);
  fillChamferRect(ctx, 13.5, 78.2, 43.5, 8.3, [0, 0, 2.5, 2.5]);
  fillChamferRect(ctx, 48.2, 66.5, 8.8, 20, [0, 2, 2.5, 0]);

  // Signature island beacon dot inside the head (solid aviation signal accent)
  ctx.fillStyle = accentColor;
  fillPoly(ctx, [
    [41.5, 29],
    [55.5, 29],
    [58.5, 41.5],
    [44.5, 41.5],
  ]);
}

function drawGlyphKong(ctx, primaryColor) {
  ctx.fillStyle = primaryColor;

  // 穴 Top dot with crisp chamfer
  fillChamferRect(ctx, 44.5, 6.5, 11, 13.5, [3, 0, 0, 0]);

  // 宀 Roof beam + left drop + right chamfered hook
  fillChamferRect(ctx, 9, 18.8, 82, 8.6, [3, 3, 0, 0]);
  fillPoly(ctx, [
    [9, 18.8],
    [19.2, 18.8],
    [17.2, 37.5],
    [7.5, 37.5],
  ]);
  fillPoly(ctx, [
    [80.8, 18.8],
    [91, 18.8],
    [91, 35.8],
    [78.8, 35.8],
  ]);

  // 八 Sweeping aerodynamic wings (balanced weight)
  fillPoly(ctx, [
    [34.5, 31],
    [44.2, 31],
    [22.5, 54],
    [12, 54],
  ]);
  fillPoly(ctx, [
    [55.8, 31],
    [65.5, 31],
    [88, 54],
    [77.5, 54],
  ]);

  // 工 Architectural base
  fillChamferRect(ctx, 22, 57.5, 56, 8.2, [2.5, 2.5, 0, 0]);
  fillChamferRect(ctx, 44.8, 64, 10.4, 21, [0, 0, 0, 0]);
  fillChamferRect(ctx, 9, 83.8, 82, 8.8, [2.5, 2.5, 2.5, 2.5]);
}

function drawGlyphGuan(ctx, primaryColor) {
  ctx.fillStyle = primaryColor;

  // ⺮ Left bamboo (lifted cleanly for breathing gap above 宀)
  fillPoly(ctx, [
    [21, 5.5],
    [30, 5.5],
    [17.5, 22],
    [8.5, 22],
  ]);
  fillChamferRect(ctx, 19, 11.5, 28, 6.8, [0, 2, 0, 0]);
  fillPoly(ctx, [
    [30, 17.8],
    [38, 17.8],
    [40.5, 24],
    [32.5, 24],
  ]);

  // ⺮ Right bamboo
  fillPoly(ctx, [
    [63, 5.5],
    [72, 5.5],
    [59.5, 22],
    [50.5, 22],
  ]);
  fillChamferRect(ctx, 61, 11.5, 31, 6.8, [0, 2.5, 0, 0]);
  fillPoly(ctx, [
    [72.5, 17.8],
    [80.5, 17.8],
    [83, 24],
    [75, 24],
  ]);

  // 宀 Middle roof
  fillChamferRect(ctx, 45.8, 25, 8.8, 7.8, [1.5, 0, 0, 0]);
  fillChamferRect(ctx, 10, 31.8, 80, 7.2, [2.5, 2.5, 0, 0]);
  fillChamferRect(ctx, 10, 31.8, 9.2, 14.5, [2.5, 0, 0, 0]);
  fillPoly(ctx, [
    [80.8, 31.8],
    [90, 31.8],
    [90, 45.2],
    [79, 45.2],
  ]);

  // 官 Core spine + upper & lower boxes (optically centered under ⺮ + 宀)
  fillChamferRect(ctx, 21.5, 44.5, 9.6, 48, [2, 0, 0, 2]);

  // Upper box
  fillChamferRect(ctx, 21.5, 44.5, 53.5, 6.8, [2, 2.5, 0, 0]);
  fillChamferRect(ctx, 65.8, 44.5, 9.2, 21.5, [0, 2.5, 2, 0]);
  fillChamferRect(ctx, 21.5, 59.2, 53.5, 6.8, [0, 0, 2, 0]);

  // Lower wider box
  fillChamferRect(ctx, 21.5, 71.5, 59.5, 6.8, [0, 2.5, 0, 0]);
  fillChamferRect(ctx, 71.8, 71.5, 9.2, 21, [0, 2.5, 2.5, 0]);
  fillChamferRect(ctx, 21.5, 85.7, 59.5, 6.8, [0, 0, 2.5, 2]);
}

/**
 * Draws the custom vector logotype "海岛空管".
 * Returns its rendered bounding box { x, y, width, height } in logical px.
 */
export function drawTitleLogotype(ctx, options) {
  const {
    x,
    y,
    charSize,
    gap = charSize * 0.115,
    align = 'left',
    skew = -0.072,
    primaryColor = '#FFF9EE',
    accentColor = '#F59E0B',
  } = options;

  const glyphs = [
    (c) => drawGlyphHai(c, primaryColor),
    (c) => drawGlyphDao(c, primaryColor, accentColor),
    (c) => drawGlyphKong(c, primaryColor),
    (c) => drawGlyphGuan(c, primaryColor),
  ];

  // Optical per-pair kerning offsets (as fraction of charSize) for even visual rhythm
  const pairKerns = [0, -0.032, 0.004, -0.012];
  const offsets = new Array(glyphs.length);
  let cursor = 0;
  for (let i = 0; i < glyphs.length; i++) {
    cursor += pairKerns[i] * charSize;
    offsets[i] = cursor;
    cursor += charSize;
    if (i < glyphs.length - 1) cursor += gap;
  }
  const totalWidth = cursor;
  const startX =
    align === 'center' ? x - totalWidth / 2 : align === 'right' ? x - totalWidth : x;

  ctx.save();
  for (let i = 0; i < glyphs.length; i++) {
    const gx = startX + offsets[i];
    ctx.save();
    // Apply subtle aerodynamic forward shear around the vertical midpoint of each glyph
    ctx.translate(gx + charSize * 0.5, y + charSize * 0.5);
    ctx.transform(1, 0, skew, 1, 0, 0);
    ctx.translate(-charSize * 0.5, -charSize * 0.5);
    ctx.scale(charSize / 100, charSize / 100);
    glyphs[i](ctx);
    ctx.restore();
  }
  ctx.restore();

  return {
    x: startX,
    y,
    width: totalWidth,
    height: charSize,
  };
}
