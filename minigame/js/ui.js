import { GAME_CONFIG, GAME_STATES, PALETTE, TUTORIAL_HINT } from './constants.js';
import { roundRectPath } from './renderer.js';

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", "Microsoft YaHei", sans-serif';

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
    const topY = platform.safeTop + (platform.capsuleRect ? 44 : 20);

    ctx.save();
    // Soft coastal top & bottom vignette so the animated island stands out cleanly
    const scrim = ctx.createLinearGradient(0, 0, 0, h);
    scrim.addColorStop(0, 'rgba(6, 36, 56, 0.72)');
    scrim.addColorStop(0.3, 'rgba(6, 36, 56, 0.10)');
    scrim.addColorStop(0.62, 'rgba(6, 36, 56, 0.12)');
    scrim.addColorStop(1, 'rgba(6, 36, 56, 0.86)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);

    // Hero Title Block
    const titleY = topY + 46 * s;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = `900 ${Math.round(48 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = 'rgba(7, 25, 40, 0.45)';
    ctx.fillText('海岛空管', w / 2, titleY + 3.5 * s);

    const titleGrad = ctx.createLinearGradient(0, titleY - 26 * s, 0, titleY + 26 * s);
    titleGrad.addColorStop(0, '#FFFFFF');
    titleGrad.addColorStop(1, '#E0F2FE');
    ctx.fillStyle = titleGrad;
    ctx.fillText('海岛空管', w / 2, titleY);

    ctx.font = `600 ${Math.round(14 * s)}px ${FONT_FAMILY}`;
    ctx.fillStyle = '#BAE6FD';
    ctx.fillText('划线引导航班，安全降落海岛', w / 2, titleY + 42 * s);

    if (engine.bestScore > 0) {
      const recW = 136 * s;
      const recH = 26 * s;
      const recY = titleY + 62 * s;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
      roundRectPath(ctx, w / 2 - recW / 2, recY, recW, recH, 13 * s);
      ctx.fill();
      ctx.fillStyle = '#FDE047';
      ctx.font = `700 ${Math.round(12 * s)}px ${FONT_FAMILY}`;
      ctx.fillText(`★ 最高纪录 ${engine.bestScore} 分`, w / 2, recY + recH / 2);
    }

    // Bottom Compact Legend + Start CTA + Audio Toggle
    const cardW = Math.min(w - 32 * s, 344 * s);
    const cardX = (w - cardW) / 2;
    const legendH = 70 * s;
    const ctaH = 54 * s;
    const footerH = 34 * s;
    const bottomAnchor = h - platform.safeBottom - 14 * s;
    const footerY = bottomAnchor - footerH;
    const ctaY = footerY - ctaH - 12 * s;
    const legendY = ctaY - legendH - 14 * s;

    // Clean Color-Matched Runway Legend Card
    ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
    roundRectPath(ctx, cardX, legendY, cardW, legendH, 18 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const items = [
      { color: PALETTE.blue, label: '客机 → 蓝跑道' },
      { color: PALETTE.amber, label: '轻机 → 橙跑道' },
      { color: PALETTE.green, label: '直升机 → H坪' },
    ];
    const colW = cardW / 3;
    const dotRowY = legendY + 24 * s;
    items.forEach((it, idx) => {
      const cx = cardX + colW * (idx + 0.5);
      ctx.fillStyle = it.color;
      ctx.beginPath();
      ctx.arc(cx - 38 * s, dotRowY, 4.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `700 ${Math.round(11 * s)}px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.fillText(it.label, cx - 30 * s, dotRowY);
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = '#94A3B8';
    ctx.font = `500 ${Math.round(11.5 * s)}px ${FONT_FAMILY}`;
    ctx.fillText('拖动飞机连向同色跑道，避免相撞', w / 2, legendY + 50 * s);

    // Primary Start CTA Button
    const pulse = 0.5 + 0.5 * Math.sin(engine.time * 4.5);
    const btnGrad = ctx.createLinearGradient(cardX, ctaY, cardX + cardW, ctaY + ctaH);
    btnGrad.addColorStop(0, '#38BDF8');
    btnGrad.addColorStop(1, '#22C55E');
    ctx.fillStyle = btnGrad;
    roundRectPath(ctx, cardX, ctaY, cardW, ctaH, 27 * s);
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.45 + pulse * 0.35).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(18 * s)}px ${FONT_FAMILY}`;
    ctx.fillText('开始调度', w / 2, ctaY + ctaH / 2);
    registerButton('start_game', cardX, ctaY, cardW, ctaH, () => engine.startNewGame());

    // Footer Audio Quick Toggle
    const audioOn = audio.sfxEnabled || audio.bgmEnabled;
    const audioLabel = audioOn ? '声音：开' : '声音：关';
    const footBtnW = 112 * s;
    const footBtnX = w / 2 - footBtnW / 2;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
    roundRectPath(ctx, footBtnX, footerY, footBtnW, footerH, 17 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
    drawSpeakerIcon(ctx, footBtnX + 24 * s, footerY + footerH / 2, 13 * s, audioOn, '#E2E8F0');
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `600 ${Math.round(12 * s)}px ${FONT_FAMILY}`;
    ctx.fillText(audioLabel, w / 2 + 10 * s, footerY + footerH / 2);
    registerButton('title_audio', footBtnX, footerY, footBtnW, footerH, () => audio.toggleAllAudio());

    ctx.restore();
  }

  function drawHud(ctx, isDimmed = false) {
    const w = platform.width;
    const s = world.scale;
    const topY = platform.safeTop + 6;
    const btnSize = Math.max(34, 36 * s);

    ctx.save();
    if (isDimmed) ctx.globalAlpha = 0.6;

    // 1. Minimal Top-Left Controls: [Pause] [Audio]
    let curX = 12 * s;
    drawGlassCircleButton(ctx, curX, topY, btnSize, 'pause', true, s);
    if (!isDimmed) {
      registerButton('hud_pause', curX, topY, btnSize, btnSize, () => engine.togglePause());
    }
    curX += btnSize + 8 * s;

    const audioOn = audio.sfxEnabled || audio.bgmEnabled;
    drawGlassCircleButton(ctx, curX, topY, btnSize, 'speaker', audioOn, s);
    if (!isDimmed) {
      registerButton('hud_audio', curX, topY, btnSize, btnSize, () => audio.toggleAllAudio());
    }

    // 2. Score & Signal-Lost Status Pill (clears WeChat top-right capsule automatically)
    const scorePillW = 158 * s;
    const scorePillH = btnSize;
    const scoreX = w - 12 * s - scorePillW;
    const scoreY = platform.capsuleRect ? platform.capsuleRect.bottom + 8 : topY;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.66)';
    roundRectPath(ctx, scoreX, scoreY, scorePillW, scorePillH, scorePillH / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(16 * s)}px ${FONT_FAMILY}`;
    const scoreStr = `${engine.score}`;
    ctx.fillText(scoreStr, scoreX + 14 * s, scoreY + scorePillH / 2);
    const numW = ctx.measureText(scoreStr).width;
    ctx.fillStyle = '#94A3B8';
    ctx.font = `600 ${Math.round(10.5 * s)}px ${FONT_FAMILY}`;
    ctx.fillText('分', scoreX + 16 * s + numW, scoreY + scorePillH / 2 + 1 * s);

    if (engine.combo >= 2) {
      ctx.fillStyle = '#FDE047';
      ctx.font = `800 ${Math.round(11 * s)}px ${FONT_FAMILY}`;
      ctx.fillText(`${engine.combo}连`, scoreX + 30 * s + numW, scoreY + scorePillH / 2);
    }

    // 5 Signal Health Pips (green -> amber -> red)
    const remaining = Math.max(0, GAME_CONFIG.maxLost - engine.lost);
    const pipColor =
      remaining <= 1 ? PALETTE.danger : remaining <= 2 ? PALETTE.warning : PALETTE.safe;
    const pipStartX = scoreX + scorePillW - 14 * s;
    for (let i = 0; i < GAME_CONFIG.maxLost; i++) {
      const px = pipStartX - i * 11 * s;
      const py = scoreY + scorePillH / 2;
      ctx.fillStyle = i < remaining ? pipColor : 'rgba(255, 255, 255, 0.18)';
      ctx.beginPath();
      ctx.arc(px, py, 3.6 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Non-blocking micro-tutorial banner until player draws their first path
    if (!isDimmed && !controls.hasDrawnPath && engine.score < 3) {
      const tutY = Math.max(topY + btnSize, scoreY + scorePillH) + 12 * s;
      ctx.font = `600 ${Math.round(11.5 * s)}px ${FONT_FAMILY}`;
      const tutW = Math.min(w - 28 * s, Math.max(188 * s, ctx.measureText(TUTORIAL_HINT).width + 32 * s));
      const tutH = 30 * s;
      const tutX = (w - tutW) / 2;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
      roundRectPath(ctx, tutX, tutY, tutW, tutH, 15 * s);
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#E0F2FE';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(TUTORIAL_HINT, w / 2, tutY + tutH / 2);
    }

    ctx.restore();
  }

  function drawPauseOverlay(ctx) {
    const w = platform.width;
    const h = platform.height;
    const s = world.scale;

    ctx.save();
    ctx.fillStyle = 'rgba(7, 22, 36, 0.64)';
    ctx.fillRect(0, 0, w, h);

    const cardW = Math.min(w - 40 * s, 324 * s);
    const cardH = 268 * s;
    const cardX = (w - cardW) / 2;
    const cardY = (h - cardH) / 2;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    roundRectPath(ctx, cardX, cardY, cardW, cardH, 24 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(22 * s)}px ${FONT_FAMILY}`;
    ctx.fillText('已暂停', w / 2, cardY + 38 * s);

    const pad = 18 * s;
    const gap = 10 * s;
    const toggleY = cardY + 76 * s;
    const toggleW = (cardW - pad * 2 - gap) / 2;
    const toggleH = 40 * s;

    drawSmallPillButton(
      ctx,
      cardX + pad,
      toggleY,
      toggleW,
      toggleH,
      audio.sfxEnabled ? '音效：开' : '音效：关',
      audio.sfxEnabled,
      'speaker',
      s
    );
    registerButton('pause_sfx', cardX + pad, toggleY, toggleW, toggleH, () => audio.toggleSfx());

    drawSmallPillButton(
      ctx,
      cardX + pad + toggleW + gap,
      toggleY,
      toggleW,
      toggleH,
      audio.bgmEnabled ? '音乐：开' : '音乐：关',
      audio.bgmEnabled,
      'music',
      s
    );
    registerButton('pause_bgm', cardX + pad + toggleW + gap, toggleY, toggleW, toggleH, () =>
      audio.toggleBgm()
    );

    const btnW = cardW - pad * 2;
    const btnH = 48 * s;
    const resumeY = toggleY + toggleH + 22 * s;
    drawPrimaryButton(ctx, cardX + pad, resumeY, btnW, btnH, '继续调度', s);
    registerButton('pause_resume', cardX + pad, resumeY, btnW, btnH, () => engine.togglePause());

    const subY = resumeY + btnH + 12 * s;
    const subW = (btnW - gap) / 2;
    const subH = 42 * s;
    drawSecondaryButton(ctx, cardX + pad, subY, subW, subH, '重新开始', s);
    registerButton('pause_restart', cardX + pad, subY, subW, subH, () => engine.startNewGame());

    drawSecondaryButton(ctx, cardX + pad + subW + gap, subY, subW, subH, '返回首页', s);
    registerButton('pause_home', cardX + pad + subW + gap, subY, subW, subH, () =>
      engine.returnToTitle()
    );

    ctx.restore();
  }

  function drawGameOverOverlay(ctx) {
    const w = platform.width;
    const h = platform.height;
    const s = world.scale;

    ctx.save();
    ctx.fillStyle = 'rgba(7, 22, 36, 0.68)';
    ctx.fillRect(0, 0, w, h);

    const cardW = Math.min(w - 36 * s, 336 * s);
    const cardH = 368 * s;
    const cardX = (w - cardW) / 2;
    const cardY = (h - cardH) / 2;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
    roundRectPath(ctx, cardX, cardY, cardW, cardH, 24 * s);
    ctx.fill();
    ctx.strokeStyle =
      engine.gameOverReason === 'crash'
        ? 'rgba(239, 68, 68, 0.55)'
        : engine.gameOverReason === 'storm'
        ? 'rgba(192, 132, 252, 0.65)'
        : 'rgba(245, 158, 11, 0.55)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle =
      engine.gameOverReason === 'crash'
        ? '#FCA5A5'
        : engine.gameOverReason === 'storm'
        ? '#E9D5FF'
        : '#FCD34D';
    ctx.font = `900 ${Math.round(24 * s)}px ${FONT_FAMILY}`;
    ctx.fillText(engine.gameOverTitle, w / 2, cardY + 36 * s);

    ctx.fillStyle = '#94A3B8';
    ctx.font = `500 ${Math.round(12 * s)}px ${FONT_FAMILY}`;
    ctx.fillText(engine.gameOverSub, w / 2, cardY + 62 * s);

    const pad = 18 * s;
    const innerW = cardW - pad * 2;
    const scoreBoxY = cardY + 84 * s;
    const scoreBoxH = 84 * s;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    roundRectPath(ctx, cardX + pad, scoreBoxY, innerW, scoreBoxH, 16 * s);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.round(42 * s)}px ${FONT_FAMILY}`;
    ctx.fillText(`${engine.score}`, w / 2, scoreBoxY + 36 * s);

    ctx.fillStyle = engine.isNewBest ? '#FDE047' : '#94A3B8';
    ctx.font = `700 ${Math.round(12 * s)}px ${FONT_FAMILY}`;
    ctx.fillText(
      engine.isNewBest ? '★ 新纪录！' : `最高纪录 ${engine.bestScore} 分`,
      w / 2,
      scoreBoxY + 68 * s
    );

    const statY = scoreBoxY + scoreBoxH + 14 * s;
    const statH = 56 * s;
    const gap = 8 * s;
    const statW = (innerW - gap * 2) / 3;
    const stats = [
      { label: '安全降落', value: `${engine.landedCount} 架`, color: '#38BDF8' },
      { label: '彩虹 VIP', value: `${engine.rainbowLandedCount} 架`, color: '#F472B6' },
      { label: '最高连击', value: `${engine.maxCombo} 连`, color: '#FDE047' },
    ];
    stats.forEach((st, idx) => {
      const sx = cardX + pad + idx * (statW + gap);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      roundRectPath(ctx, sx, statY, statW, statH, 12 * s);
      ctx.fill();

      ctx.fillStyle = st.color;
      ctx.font = `800 ${Math.round(16 * s)}px ${FONT_FAMILY}`;
      ctx.fillText(st.value, sx + statW / 2, statY + 22 * s);

      ctx.fillStyle = '#94A3B8';
      ctx.font = `500 ${Math.round(10.5 * s)}px ${FONT_FAMILY}`;
      ctx.fillText(st.label, sx + statW / 2, statY + 41 * s);
    });

    const retryY = statY + statH + 18 * s;
    const retryH = 48 * s;
    drawPrimaryButton(ctx, cardX + pad, retryY, innerW, retryH, '再来一局', s);
    registerButton('over_retry', cardX + pad, retryY, innerW, retryH, () => engine.startNewGame());

    const footY = retryY + retryH + 12 * s;
    const footW = (innerW - gap) / 2;
    const footH = 42 * s;
    drawSecondaryButton(ctx, cardX + pad, footY, footW, footH, '炫耀战绩', s);
    registerButton('over_share', cardX + pad, footY, footW, footH, () => {
      audio.play('ui');
      const res = platform.shareGame(engine.score, engine.bestScore, engine.landedCount);
      if (res && res.text) engine.showToast(res.text, 2.0);
    });

    drawSecondaryButton(ctx, cardX + pad + footW + gap, footY, footW, footH, '返回首页', s);
    registerButton('over_home', cardX + pad + footW + gap, footY, footW, footH, () =>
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
    ctx.font = `700 ${Math.round(12.5 * s)}px ${FONT_FAMILY}`;
    const textW = ctx.measureText(text).width;
    const pillW = Math.min(w - 28 * s, textW + 28 * s);
    const pillH = 32 * s;
    const px = (w - pillW) / 2;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    roundRectPath(ctx, px, y, pillW, pillH, 16 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, y + pillH / 2);
    ctx.restore();
  }

  function drawGlassCircleButton(ctx, x, y, size, iconKind, active, s) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
    roundRectPath(ctx, x, y, size, size, size / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const cx = x + size / 2;
    const cy = y + size / 2;
    if (iconKind === 'pause') {
      ctx.fillStyle = '#FFFFFF';
      const barW = 3.2 * s;
      const barH = 12 * s;
      roundRectPath(ctx, cx - 5 * s, cy - barH / 2, barW, barH, 1.5 * s);
      ctx.fill();
      roundRectPath(ctx, cx + 1.8 * s, cy - barH / 2, barW, barH, 1.5 * s);
      ctx.fill();
    } else if (iconKind === 'speaker') {
      drawSpeakerIcon(ctx, cx, cy, 14 * s, active, active ? '#FFFFFF' : '#94A3B8');
    }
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

  function drawPrimaryButton(ctx, x, y, w, h, label, s) {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, '#38BDF8');
    grad.addColorStop(1, '#22C55E');
    ctx.fillStyle = grad;
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(16 * s)}px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2);
  }

  function drawSecondaryButton(ctx, x, y, w, h, label, s) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `700 ${Math.round(13.5 * s)}px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2);
  }

  function drawSmallPillButton(ctx, x, y, w, h, label, active, iconKind, s) {
    ctx.fillStyle = active ? 'rgba(56, 189, 248, 0.22)' : 'rgba(255, 255, 255, 0.08)';
    roundRectPath(ctx, x, y, w, h, 12 * s);
    ctx.fill();
    ctx.strokeStyle = active ? 'rgba(56, 189, 248, 0.55)' : 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    const col = active ? '#E0F2FE' : '#94A3B8';
    const iconX = x + w * 0.23;
    const midY = y + h / 2;
    if (iconKind === 'speaker') {
      drawSpeakerIcon(ctx, iconX, midY, 13 * s, active, col);
    } else if (iconKind === 'music') {
      drawMusicIcon(ctx, iconX, midY, 13 * s, active, col);
    }
    ctx.fillStyle = col;
    ctx.font = `700 ${Math.round(12.5 * s)}px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.57, midY);
  }

  return {
    draw,
    handleTouchStart,
  };
}
