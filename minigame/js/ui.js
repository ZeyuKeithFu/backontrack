import { GAME_CONFIG, GAME_STATES, TUTORIAL_HINT } from './constants.js';
import { roundRectPath } from './renderer.js';
import { drawTitleLogotype } from './titleLogo.js';

const FONT_FAMILY =
  '"PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif';
const FONT_NUM =
  '"DIN Alternate", "Avenir Next Condensed", "SF Pro Display", "Helvetica Neue", "PingFang SC", sans-serif';

/**
 * Unified, borderless, low-saturation maritime palette harmonized with the island world:
 * Deep ocean-slate surfaces (#102A3D / #1D3E55) + crisp cloud-white actions (#F2F6F8)
 * + a single soft coastal-reef accent (#64ACA2). Zero borders, zero gradients, zero glow.
 */
const UI = {
  backdrop: 'rgba(7, 24, 38, 0.62)',
  backdropDeep: 'rgba(7, 24, 38, 0.68)',

  surface: '#102A3D',
  surfaceHud: 'rgba(16, 42, 61, 0.84)',
  surfaceAlt: '#1D3E55',
  surfaceMuted: '#0B2030',
  divider: 'rgba(226, 240, 248, 0.12)',

  white: '#F2F6F8',
  ink: '#102A3D',
  textPrimary: '#E3EDF2',
  textMuted: '#94B3C4',
  textOnOcean: '#DCEBF2',
  textDim: '#6F91A3',

  // Single soft reef-teal accent + restrained HUD-only alert steps
  accent: '#64ACA2',
  accentText: '#7DC0B6',
  accentWarn: '#B8A278',
  accentDanger: '#BD7E78',
  pipOff: '#23455C',
};

function drawTrackedText(ctx, text, x, y, tracking, align = 'left') {
  const chars = Array.from(text);
  if (chars.length === 0) return 0;
  let totalW = 0;
  const widths = new Array(chars.length);
  for (let i = 0; i < chars.length; i++) {
    const cw = ctx.measureText(chars[i]).width;
    widths[i] = cw;
    totalW += cw;
    if (i < chars.length - 1) totalW += tracking;
  }
  let curX = align === 'center' ? x - totalW / 2 : align === 'right' ? x - totalW : x;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], curX, y);
    curX += widths[i] + tracking;
  }
  ctx.textAlign = prevAlign;
  return totalW;
}

export function createUI({ platform, world, audio, controls, engine }) {
  let buttons = [];

  function registerButton(id, x, y, w, h, onTap) {
    buttons.push({ id, x, y, w, h, onTap });
  }

  function handleTouchStart(x, y) {
    for (let i = buttons.length - 1; i >= 0; i--) {
      const b = buttons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        b.onTap();
        return true;
      }
    }
    return false;
  }

  function draw(ctx) {
    buttons = [];
    const state = engine.state;
    if (state === GAME_STATES.TITLE) {
      drawTitleScreen(ctx);
    } else if (state === GAME_STATES.PLAYING) {
      drawHud(ctx);
    } else if (state === GAME_STATES.PAUSED) {
      drawHud(ctx, true);
      drawPauseOverlay(ctx);
    } else if (state === GAME_STATES.GAMEOVER) {
      drawGameOverOverlay(ctx);
    }

    if (engine.toastText && engine.toastAlpha > 0) {
      drawToast(ctx, engine.toastText, engine.toastAlpha);
    }
  }

  function drawTitleScreen(ctx) {
    const w = platform.width;
    const h = platform.height;
    const s = world.scale;

    const marginX = Math.max(22, Math.round(26 * s));
    const contentW = w - marginX * 2;
    const charSize = Math.round(Math.min(52 * s, contentW * 0.16));
    const charGap = Math.round(charSize * 0.115);

    // Derive outer reef top so header never crowds the island even on compact screens
    let minIslandY = h * 0.3;
    if (world.islandPoly && world.islandPoly.length > 0) {
      minIslandY = world.islandPoly[0].y;
      for (let i = 1; i < world.islandPoly.length; i++) {
        if (world.islandPoly[i].y < minIslandY) minIslandY = world.islandPoly[i].y;
      }
    }
    const reefTop = world.islandCenter.y + (minIslandY - world.islandCenter.y) * 1.24;
    const recGap = Math.round(13 * s);
    const recH = Math.round(18 * s);
    const headerBlockH = charSize + (engine.bestScore > 0 ? recGap + recH : 0);

    const preferredTop = platform.capsuleRect
      ? platform.capsuleRect.bottom + Math.round(16 * s)
      : platform.safeTop + Math.round(32 * s);
    const maxTop = Math.max(platform.safeTop + 8, Math.round(reefTop - headerBlockH - 22 * s));
    const headerTop = Math.min(preferredTop, maxTop);

    ctx.save();

    // 1. Hero bespoke vector logotype "海岛空管" — crisp cloud-white with soft coastal-reef dot
    const logoBox = drawTitleLogotype(ctx, {
      x: marginX,
      y: headerTop,
      charSize,
      gap: charGap,
      align: 'left',
      skew: -0.072,
      primaryColor: UI.white,
      accentColor: UI.accent,
    });

    // 2. Unboxed best-score readout directly on ocean (only when bestScore > 0)
    if (engine.bestScore > 0) {
      const recY = logoBox.y + logoBox.height + recGap + Math.round(9 * s);
      const labelText = '最高纪录';
      const numText = `${engine.bestScore}`;
      const unitText = '分';

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      let tx = marginX + 1 * s;
      ctx.fillStyle = UI.textOnOcean;
      ctx.font = `500 ${Math.round(11.5 * s)}px ${FONT_FAMILY}`;
      ctx.fillText(labelText, tx, recY);
      tx += ctx.measureText(labelText).width + 7 * s;

      ctx.fillStyle = UI.white;
      ctx.font = `700 ${Math.round(16 * s)}px ${FONT_NUM}`;
      ctx.fillText(numText, tx, recY - 0.5 * s);
      tx += ctx.measureText(numText).width + 2.5 * s;

      ctx.fillStyle = UI.textOnOcean;
      ctx.font = `500 ${Math.round(11 * s)}px ${FONT_FAMILY}`;
      ctx.fillText(unitText, tx, recY);
    }

    // 3. Concise unboxed swipe-to-guide onboarding line right above the action dock
    const dockH = Math.round(52 * s);
    const dockR = Math.max(4, Math.round(6 * s));
    const dockGap = Math.round(10 * s);
    const dockY = h - platform.safeBottom - Math.round(26 * s) - dockH;

    const guideY = dockY - Math.round(20 * s);
    drawPathGuideIcon(ctx, marginX + 9 * s, guideY, 15 * s, UI.textOnOcean);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = UI.textOnOcean;
    ctx.font = `500 ${Math.round(12.5 * s)}px ${FONT_FAMILY}`;
    ctx.fillText('按住飞机划线，引导至同色跑道', marginX + 23 * s, guideY + 0.5 * s);

    // 4. Asymmetric Borderless Bottom Action Dock: cloud-white primary CTA + ocean-slate audio key
    const audioW = dockH;
    const ctaW = contentW - audioW - dockGap;
    const ctaX = marginX;
    const audioX = ctaX + ctaW + dockGap;

    drawPrimaryButton(ctx, ctaX, dockY, ctaW, dockH, '开始调度', 'takeoff', s, dockR);
    registerButton('start_game', ctaX, dockY, ctaW, dockH, () => engine.startNewGame());

    const audioOn = audio.sfxEnabled || audio.bgmEnabled;
    ctx.fillStyle = audioOn ? UI.surfaceHud : UI.surfaceMuted;
    roundRectPath(ctx, audioX, dockY, audioW, dockH, dockR);
    ctx.fill();

    drawSpeakerIcon(
      ctx,
      audioX + audioW / 2,
      dockY + dockH / 2,
      15 * s,
      audioOn,
      audioOn ? UI.white : UI.textDim
    );
    registerButton('title_audio', audioX, dockY, audioW, dockH, () => audio.toggleAllAudio());

    ctx.restore();
  }

  function drawHud(ctx, isDimmed = false) {
    const w = platform.width;
    const s = world.scale;
    const topY = platform.safeTop + 8;
    const btnSize = Math.max(34, Math.round(36 * s));
    const hudR = Math.max(4, Math.round(5 * s));

    ctx.save();
    if (isDimmed) ctx.globalAlpha = 0.5;

    // 1. Borderless Top-Left Keys: [Pause] [Audio]
    let curX = Math.round(14 * s);
    drawHudIconButton(ctx, curX, topY, btnSize, hudR, 'pause', true, s);
    if (!isDimmed) {
      registerButton('hud_pause', curX, topY, btnSize, btnSize, () => engine.togglePause());
    }
    curX += btnSize + Math.round(6 * s);

    const audioOn = audio.sfxEnabled || audio.bgmEnabled;
    drawHudIconButton(ctx, curX, topY, btnSize, hudR, 'speaker', audioOn, s);
    if (!isDimmed) {
      registerButton('hud_audio', curX, topY, btnSize, btnSize, () => audio.toggleAllAudio());
    }

    // 2. Borderless Score & Radio-Signal Strip (clears WeChat top-right capsule automatically)
    const barW = Math.round(154 * s);
    const barH = btnSize;
    const barX = w - Math.round(14 * s) - barW;
    const barY = platform.capsuleRect ? platform.capsuleRect.bottom + 8 : topY;

    ctx.fillStyle = UI.surfaceHud;
    roundRectPath(ctx, barX, barY, barW, barH, hudR);
    ctx.fill();

    const midY = barY + barH / 2 + 0.5 * s;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = UI.white;
    ctx.font = `700 ${Math.round(17 * s)}px ${FONT_NUM}`;
    const scoreStr = `${engine.score}`;
    ctx.fillText(scoreStr, barX + 12 * s, midY - 0.5 * s);
    const numW = ctx.measureText(scoreStr).width;

    ctx.fillStyle = UI.textMuted;
    ctx.font = `500 ${Math.round(10.5 * s)}px ${FONT_FAMILY}`;
    ctx.fillText('分', barX + 14.5 * s + numW, midY + 0.5 * s);

    // Special streak info only when combo >= 2
    if (engine.combo >= 2) {
      ctx.fillStyle = UI.accentText;
      ctx.font = `700 ${Math.round(11 * s)}px ${FONT_FAMILY}`;
      ctx.fillText(`${engine.combo}连`, barX + 30 * s + numW, midY);
    }

    // 5 crisp aviation signal bars filling left-to-right
    const remaining = Math.max(0, GAME_CONFIG.maxLost - engine.lost);
    const barColor =
      remaining <= 1 ? UI.accentDanger : remaining <= 2 ? UI.accentWarn : UI.accent;
    const pipW = Math.max(2.6, Math.round(3.2 * s));
    const pipH = Math.round(11 * s);
    const pipGap = Math.round(4 * s);
    const totalPipsW = GAME_CONFIG.maxLost * pipW + (GAME_CONFIG.maxLost - 1) * pipGap;
    const pipLeftX = barX + barW - 12 * s - totalPipsW;
    const pipTopY = barY + (barH - pipH) / 2;
    for (let i = 0; i < GAME_CONFIG.maxLost; i++) {
      const px = pipLeftX + i * (pipW + pipGap);
      ctx.fillStyle = i < remaining ? barColor : UI.pipOff;
      roundRectPath(ctx, px, pipTopY, pipW, pipH, 1.2 * s);
      ctx.fill();
    }

    // 3. Borderless unobtrusive gesture cue until player draws first path
    if (!isDimmed && !controls.hasDrawnPath && engine.score < 3) {
      const tutY = Math.max(topY + btnSize, barY + barH) + Math.round(14 * s);
      ctx.font = `500 ${Math.round(11.5 * s)}px ${FONT_FAMILY}`;
      const textW = ctx.measureText(TUTORIAL_HINT).width;
      const iconW = 15 * s;
      const iconGap = 7 * s;
      const innerSpan = iconW + iconGap + textW;
      const tutW = Math.min(w - 28 * s, Math.max(196 * s, Math.ceil(innerSpan + 26 * s)));
      const tutH = Math.round(28 * s);
      const tutR = Math.max(3, Math.round(4 * s));
      const tutX = Math.round((w - tutW) / 2);
      const tutMidY = tutY + tutH / 2;

      ctx.fillStyle = UI.surfaceHud;
      roundRectPath(ctx, tutX, tutY, tutW, tutH, tutR);
      ctx.fill();

      const contentLeft = w / 2 - innerSpan / 2;
      drawPathGuideIcon(ctx, contentLeft + iconW / 2, tutMidY, 13.5 * s, UI.accentText);

      ctx.fillStyle = UI.textPrimary;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(TUTORIAL_HINT, contentLeft + iconW + iconGap, tutMidY + 0.5 * s);
    }

    ctx.restore();
  }

  function drawPauseOverlay(ctx) {
    const w = platform.width;
    const h = platform.height;
    const s = world.scale;

    ctx.save();
    ctx.fillStyle = UI.backdrop;
    ctx.fillRect(0, 0, w, h);

    const pad = Math.round(22 * s);
    const cardW = Math.min(w - Math.round(40 * s), Math.round(316 * s));
    const cardR = Math.max(6, Math.round(8 * s));
    const innerW = cardW - pad * 2;
    const gap = Math.round(8 * s);

    // Varied vertical spacing: title -> 18 -> toggles -> 28 -> primary CTA -> 10 -> secondary row
    const titleH = Math.round(24 * s);
    const toggleH = Math.round(40 * s);
    const primaryH = Math.round(48 * s);
    const secondaryH = Math.round(40 * s);
    const cardH =
      pad +
      titleH +
      Math.round(18 * s) +
      toggleH +
      Math.round(28 * s) +
      primaryH +
      Math.round(10 * s) +
      secondaryH +
      pad;

    const cardX = Math.round((w - cardW) / 2);
    const cardY = Math.round((h - cardH) / 2);

    // Pure borderless ocean-slate sheet
    ctx.fillStyle = UI.surface;
    roundRectPath(ctx, cardX, cardY, cardW, cardH, cardR);
    ctx.fill();

    // Left-aligned header
    let curY = cardY + pad;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = UI.white;
    ctx.font = `700 ${Math.round(20 * s)}px ${FONT_FAMILY}`;
    drawTrackedText(ctx, '已暂停', cardX + pad, curY + titleH / 2, 1.2 * s, 'left');

    // Audio switches (differentiated cleanly by surface tone, zero borders)
    curY += titleH + Math.round(18 * s);
    const toggleW = (innerW - gap) / 2;
    drawToggleKey(ctx, cardX + pad, curY, toggleW, toggleH, '音效', audio.sfxEnabled, 'speaker', s);
    registerButton('pause_sfx', cardX + pad, curY, toggleW, toggleH, () => audio.toggleSfx());

    drawToggleKey(
      ctx,
      cardX + pad + toggleW + gap,
      curY,
      toggleW,
      toggleH,
      '音乐',
      audio.bgmEnabled,
      'music',
      s
    );
    registerButton('pause_bgm', cardX + pad + toggleW + gap, curY, toggleW, toggleH, () =>
      audio.toggleBgm()
    );

    // Primary Resume CTA
    curY += toggleH + Math.round(28 * s);
    const btnR = Math.max(4, Math.round(6 * s));
    drawPrimaryButton(ctx, cardX + pad, curY, innerW, primaryH, '继续调度', 'play', s, btnR);
    registerButton('pause_resume', cardX + pad, curY, innerW, primaryH, () => engine.togglePause());

    // Secondary actions
    curY += primaryH + Math.round(10 * s);
    const subW = (innerW - gap) / 2;
    drawSecondaryButton(ctx, cardX + pad, curY, subW, secondaryH, '重新开始', s, btnR);
    registerButton('pause_restart', cardX + pad, curY, subW, secondaryH, () => engine.startNewGame());

    drawSecondaryButton(ctx, cardX + pad + subW + gap, curY, subW, secondaryH, '返回首页', s, btnR);
    registerButton('pause_home', cardX + pad + subW + gap, curY, subW, secondaryH, () =>
      engine.returnToTitle()
    );

    ctx.restore();
  }

  function drawGameOverOverlay(ctx) {
    const w = platform.width;
    const h = platform.height;
    const s = world.scale;

    ctx.save();
    ctx.fillStyle = UI.backdropDeep;
    ctx.fillRect(0, 0, w, h);

    const pad = Math.round(22 * s);
    const cardW = Math.min(w - Math.round(36 * s), Math.round(324 * s));
    const cardR = Math.max(6, Math.round(8 * s));
    const innerW = cardW - pad * 2;
    const gap = Math.round(8 * s);

    // Single flat borderless sheet, zero nested boxes, unified cloud-white / sea-mist hierarchy
    const titleH = Math.round(22 * s);
    const scoreH = Math.round(50 * s);
    const bestH = engine.isNewBest ? 0 : Math.round(18 * s);
    const bestGap = engine.isNewBest ? 0 : Math.round(8 * s);
    const statsH = Math.round(42 * s);
    const primaryH = Math.round(48 * s);
    const secondaryH = Math.round(40 * s);

    const cardH =
      pad +
      titleH +
      Math.round(16 * s) +
      scoreH +
      bestGap +
      bestH +
      Math.round(22 * s) +
      1 +
      Math.round(18 * s) +
      statsH +
      Math.round(30 * s) +
      primaryH +
      Math.round(10 * s) +
      secondaryH +
      pad;

    const cardX = Math.round((w - cardW) / 2);
    const cardY = Math.round((h - cardH) / 2);

    ctx.fillStyle = UI.surface;
    roundRectPath(ctx, cardX, cardY, cardW, cardH, cardR);
    ctx.fill();

    // 1. Calm sea-mist cause title (no clashing red/purple on deep sea-slate!)
    let curY = cardY + pad;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = UI.textMuted;
    ctx.font = `600 ${Math.round(15 * s)}px ${FONT_FAMILY}`;
    drawTrackedText(ctx, engine.gameOverTitle, cardX + pad, curY + titleH / 2, 1.0 * s, 'left');

    // 2. Unboxed hero score + special "新纪录" tag ONLY when earned
    curY += titleH + Math.round(16 * s);
    const scoreStr = `${engine.score}`;
    ctx.fillStyle = UI.white;
    ctx.font = `700 ${Math.round(52 * s)}px ${FONT_NUM}`;
    ctx.textBaseline = 'alphabetic';
    const scoreBaseY = curY + Math.round(44 * s);
    ctx.fillText(scoreStr, cardX + pad, scoreBaseY);
    const scoreW = ctx.measureText(scoreStr).width;

    ctx.fillStyle = UI.textMuted;
    ctx.font = `500 ${Math.round(13 * s)}px ${FONT_FAMILY}`;
    const unitW = ctx.measureText('分').width;
    ctx.fillText('分', cardX + pad + scoreW + 5 * s, scoreBaseY - 3 * s);

    if (engine.isNewBest) {
      const tagText = '新纪录';
      ctx.font = `700 ${Math.round(11 * s)}px ${FONT_FAMILY}`;
      const tagW = Math.ceil(ctx.measureText(tagText).width + 14 * s);
      const tagH = Math.round(21 * s);
      const tagR = Math.max(3, Math.round(4 * s));
      const tagX = cardX + pad + scoreW + 5 * s + unitW + 10 * s;
      const tagY = scoreBaseY - tagH - 1 * s;

      ctx.fillStyle = UI.accent;
      roundRectPath(ctx, tagX, tagY, tagW, tagH, tagR);
      ctx.fill();

      ctx.fillStyle = UI.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagText, tagX + tagW / 2, tagY + tagH / 2 + 0.5 * s);
      ctx.textAlign = 'left';
    } else {
      curY += scoreH + bestGap;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = UI.textDim;
      ctx.font = `500 ${Math.round(11.5 * s)}px ${FONT_FAMILY}`;
      ctx.fillText(`最高纪录 ${engine.bestScore} 分`, cardX + pad, curY + bestH / 2);
    }

    // 3. Quiet hairline divider
    curY += (engine.isNewBest ? scoreH : bestH) + Math.round(22 * s);
    ctx.fillStyle = UI.divider;
    ctx.fillRect(cardX + pad, curY, innerW, 1);

    // 4. Three open typographic stat columns directly on the sheet
    curY += 1 + Math.round(18 * s);
    const colW = innerW / 3;
    const stats = [
      { value: `${engine.landedCount}`, unit: '架', label: '安全降落' },
      { value: `${engine.rainbowLandedCount}`, unit: '架', label: '彩虹 VIP' },
      { value: `${engine.maxCombo}`, unit: '连', label: '最高连击' },
    ];
    for (let i = 0; i < stats.length; i++) {
      const st = stats[i];
      const sx = cardX + pad + i * colW;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = UI.white;
      ctx.font = `700 ${Math.round(20 * s)}px ${FONT_NUM}`;
      ctx.fillText(st.value, sx, curY + Math.round(18 * s));
      const vw = ctx.measureText(st.value).width;

      ctx.fillStyle = UI.textMuted;
      ctx.font = `500 ${Math.round(11 * s)}px ${FONT_FAMILY}`;
      ctx.fillText(st.unit, sx + vw + 3 * s, curY + Math.round(17 * s));

      ctx.fillStyle = UI.textDim;
      ctx.font = `500 ${Math.round(11 * s)}px ${FONT_FAMILY}`;
      ctx.fillText(st.label, sx, curY + Math.round(37 * s));
    }

    // 5. Actions: crisp cloud-white CTA + borderless ocean-slate secondary row
    curY += statsH + Math.round(30 * s);
    const btnR = Math.max(4, Math.round(6 * s));
    drawPrimaryButton(ctx, cardX + pad, curY, innerW, primaryH, '再来一局', 'replay', s, btnR);
    registerButton('over_retry', cardX + pad, curY, innerW, primaryH, () => engine.startNewGame());

    curY += primaryH + Math.round(10 * s);
    const footW = (innerW - gap) / 2;
    drawSecondaryButton(ctx, cardX + pad, curY, footW, secondaryH, '炫耀战绩', s, btnR);
    registerButton('over_share', cardX + pad, curY, footW, secondaryH, () => {
      audio.play('ui');
      const res = platform.shareGame(engine.score, engine.bestScore, engine.landedCount);
      if (res && res.text) engine.showToast(res.text, 2.0);
    });

    drawSecondaryButton(ctx, cardX + pad + footW + gap, curY, footW, secondaryH, '返回首页', s, btnR);
    registerButton('over_home', cardX + pad + footW + gap, curY, footW, secondaryH, () =>
      engine.returnToTitle()
    );

    ctx.restore();
  }

  function drawToast(ctx, text, alpha) {
    const w = platform.width;
    const s = world.scale;
    const y = platform.safeTop + (platform.capsuleRect ? 92 : 58);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `600 ${Math.round(12 * s)}px ${FONT_FAMILY}`;
    const textW = ctx.measureText(text).width;
    const barW = Math.min(w - 28 * s, Math.ceil(textW + 26 * s));
    const barH = Math.round(30 * s);
    const barR = Math.max(4, Math.round(5 * s));
    const px = Math.round((w - barW) / 2);

    ctx.fillStyle = UI.surface;
    roundRectPath(ctx, px, y, barW, barH, barR);
    ctx.fill();

    ctx.fillStyle = UI.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, y + barH / 2 + 0.5 * s);
    ctx.restore();
  }

  function drawHudIconButton(ctx, x, y, size, r, iconKind, active, s) {
    ctx.fillStyle = active ? UI.surfaceHud : UI.surfaceMuted;
    roundRectPath(ctx, x, y, size, size, r);
    ctx.fill();

    const cx = x + size / 2;
    const cy = y + size / 2;
    if (iconKind === 'pause') {
      ctx.fillStyle = UI.white;
      const barW = Math.max(2.6, 3 * s);
      const barH = 11.5 * s;
      roundRectPath(ctx, cx - 4.6 * s, cy - barH / 2, barW, barH, 1 * s);
      ctx.fill();
      roundRectPath(ctx, cx + 1.6 * s, cy - barH / 2, barW, barH, 1 * s);
      ctx.fill();
    } else if (iconKind === 'speaker') {
      drawSpeakerIcon(ctx, cx, cy, 14 * s, active, active ? UI.white : UI.textDim);
    }
  }

  /**
   * Bespoke minimalist vector icons for primary CTA buttons (no text arrows).
   */
  function drawButtonIcon(ctx, kind, cx, cy, sz, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;

    if (kind === 'takeoff') {
      // Sculpted top-down aircraft silhouette banked into takeoff climb (-28 deg)
      ctx.rotate(-0.48);
      const u = sz / 16;
      ctx.beginPath();
      ctx.moveTo(8.2 * u, 0);
      ctx.lineTo(3.4 * u, 1.55 * u);
      ctx.lineTo(-1.2 * u, 7.6 * u);
      ctx.lineTo(-3.1 * u, 7.6 * u);
      ctx.lineTo(-0.5 * u, 1.45 * u);
      ctx.lineTo(-5.0 * u, 1.15 * u);
      ctx.lineTo(-7.2 * u, 3.6 * u);
      ctx.lineTo(-8.4 * u, 3.6 * u);
      ctx.lineTo(-7.2 * u, 0);
      ctx.lineTo(-8.4 * u, -3.6 * u);
      ctx.lineTo(-7.2 * u, -3.6 * u);
      ctx.lineTo(-5.0 * u, -1.15 * u);
      ctx.lineTo(-0.5 * u, -1.45 * u);
      ctx.lineTo(-3.1 * u, -7.6 * u);
      ctx.lineTo(-1.2 * u, -7.6 * u);
      ctx.lineTo(3.4 * u, -1.55 * u);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'play') {
      // Crisp geometric solid play triangle with soft optical corner radius
      const u = sz / 14;
      ctx.beginPath();
      ctx.moveTo(-4.0 * u, -5.6 * u);
      ctx.lineTo(5.8 * u, 0);
      ctx.lineTo(-4.0 * u, 5.6 * u);
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1.6 * u;
      ctx.stroke();
      ctx.fill();
    } else if (kind === 'replay') {
      // Crisp 270-degree clockwise circular replay arc with tangentially aligned sculpted head
      const r = sz * 0.39;
      const startA = 0.22 * Math.PI;
      const endA = 1.72 * Math.PI;
      ctx.lineWidth = Math.max(1.8, sz * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r, startA, endA);
      ctx.stroke();

      // Solid arrowhead centered at endA, rotated along clockwise tangent (endA + PI/2)
      const hx = Math.cos(endA) * r;
      const hy = Math.sin(endA) * r;
      ctx.translate(hx, hy);
      ctx.rotate(endA + Math.PI * 0.5);
      const a = sz * 0.22;
      ctx.beginPath();
      ctx.moveTo(a * 1.15, 0);
      ctx.lineTo(-a * 0.65, -a * 0.85);
      ctx.lineTo(-a * 0.65, a * 0.85);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Minimalist vector swipe-to-guide trajectory icon (origin dot -> curved path -> vector tip).
   */
  function drawPathGuideIcon(ctx, cx, cy, sz, color) {
    ctx.save();
    ctx.translate(cx, cy);
    const u = sz / 15;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Origin node (aircraft)
    ctx.beginPath();
    ctx.arc(-5.8 * u, 2.8 * u, 1.85 * u, 0, Math.PI * 2);
    ctx.fill();

    // Curved drawn flight trajectory
    ctx.lineWidth = Math.max(1.3, 1.55 * u);
    ctx.beginPath();
    ctx.moveTo(-4.1 * u, 1.8 * u);
    ctx.quadraticCurveTo(0.4 * u, -4.6 * u, 4.9 * u, -0.6 * u);
    ctx.stroke();

    // Crisp vector chevron tip at runway target end
    ctx.translate(5.5 * u, -0.1 * u);
    ctx.rotate(0.55);
    ctx.beginPath();
    ctx.moveTo(2.1 * u, 0);
    ctx.lineTo(-1.8 * u, -2.2 * u);
    ctx.lineTo(-1.0 * u, 0);
    ctx.lineTo(-1.8 * u, 2.2 * u);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawSpeakerIcon(ctx, cx, cy, sz, on, color) {
    ctx.save();
    ctx.translate(cx, cy);
    const u = sz / 14;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(-6 * u, -2.5 * u);
    ctx.lineTo(-2.5 * u, -2.5 * u);
    ctx.lineTo(1.5 * u, -6 * u);
    ctx.lineTo(1.5 * u, 6 * u);
    ctx.lineTo(-2.5 * u, 2.5 * u);
    ctx.lineTo(-6 * u, 2.5 * u);
    ctx.closePath();
    ctx.fill();

    ctx.lineWidth = 1.6 * u;
    if (on) {
      ctx.beginPath();
      ctx.arc(1.5 * u, 0, 3.6 * u, -0.7, 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(1.5 * u, 0, 6.2 * u, -0.75, 0.75);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(3.5 * u, -3 * u);
      ctx.lineTo(7.5 * u, 3 * u);
      ctx.moveTo(7.5 * u, -3 * u);
      ctx.lineTo(3.5 * u, 3 * u);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMusicIcon(ctx, cx, cy, sz, on, color) {
    ctx.save();
    ctx.translate(cx, cy);
    const u = sz / 14;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6 * u;
    ctx.lineCap = 'round';

    ctx.beginPath();
    ctx.arc(-2.5 * u, 3.5 * u, 2.4 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(4.2 * u, 2.2 * u, 2.4 * u, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-0.3 * u, 3.2 * u);
    ctx.lineTo(-0.3 * u, -4.5 * u);
    ctx.lineTo(6.4 * u, -5.8 * u);
    ctx.lineTo(6.4 * u, 2.0 * u);
    ctx.stroke();

    if (!on) {
      ctx.lineWidth = 1.8 * u;
      ctx.beginPath();
      ctx.moveTo(-6 * u, -5.5 * u);
      ctx.lineTo(7 * u, 6 * u);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPrimaryButton(ctx, x, y, w, h, label, iconKind, s, r) {
    const rad = r !== undefined ? r : Math.max(4, Math.round(6 * s));
    ctx.fillStyle = UI.white;
    roundRectPath(ctx, x, y, w, h, rad);
    ctx.fill();

    ctx.fillStyle = UI.ink;
    ctx.font = `700 ${Math.round(16 * s)}px ${FONT_FAMILY}`;
    ctx.textBaseline = 'middle';
    drawTrackedText(ctx, label, x + 18 * s, y + h / 2 + 0.5 * s, 1.6 * s, 'left');
    drawButtonIcon(ctx, iconKind, x + w - 22 * s, y + h / 2, 16 * s, UI.ink);
  }

  function drawSecondaryButton(ctx, x, y, w, h, label, s, r) {
    const rad = r !== undefined ? r : Math.max(4, Math.round(6 * s));
    ctx.fillStyle = UI.surfaceAlt;
    roundRectPath(ctx, x, y, w, h, rad);
    ctx.fill();

    ctx.fillStyle = UI.textPrimary;
    ctx.font = `600 ${Math.round(13 * s)}px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawTrackedText(ctx, label, x + w / 2, y + h / 2 + 0.5 * s, 0.8 * s, 'center');
  }

  function drawToggleKey(ctx, x, y, w, h, label, active, iconKind, s) {
    const rad = Math.max(4, Math.round(5 * s));
    ctx.fillStyle = active ? UI.surfaceAlt : UI.surfaceMuted;
    roundRectPath(ctx, x, y, w, h, rad);
    ctx.fill();

    const midY = y + h / 2;
    const iconCol = active ? UI.white : UI.textDim;
    const iconX = x + 16 * s;
    if (iconKind === 'speaker') {
      drawSpeakerIcon(ctx, iconX, midY, 12.5 * s, active, iconCol);
    } else if (iconKind === 'music') {
      drawMusicIcon(ctx, iconX, midY, 12.5 * s, active, iconCol);
    }

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = active ? UI.textPrimary : UI.textDim;
    ctx.font = `600 ${Math.round(12.5 * s)}px ${FONT_FAMILY}`;
    ctx.fillText(label, x + 31 * s, midY + 0.5 * s);

    ctx.textAlign = 'right';
    ctx.fillStyle = active ? UI.accentText : UI.textDim;
    ctx.font = `600 ${Math.round(11.5 * s)}px ${FONT_FAMILY}`;
    ctx.fillText(active ? '开' : '关', x + w - 12 * s, midY + 0.5 * s);
  }

  return {
    draw,
    handleTouchStart,
  };
}
