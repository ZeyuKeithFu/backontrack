import { GAME_STATES } from './js/constants.js';
import { createPlatform } from './js/platform.js';
import { createAudioManager } from './js/audio.js';
import { createWorld } from './js/world.js';
import { createControls } from './js/controls.js';
import { createTutorial } from './js/tutorial.js';
import { createGameEngine } from './js/engine.js';
import {
  drawAircrafts,
  drawCollisionWarnings,
  drawFlightPaths,
  drawIncomingSpawns,
  drawParticlesAndPopups,
  drawSkidMarks,
  drawWeatherAndClouds,
  drawWeatherUnderlay,
  drawWeatherWarning,
  drawWorldBase,
} from './js/renderer.js';
import { createUI } from './js/ui.js';

function bootstrap() {
  const platform = createPlatform();
  const audio = createAudioManager(platform);
  const world = createWorld(platform);
  const tutorial = createTutorial({ platform, world });
  const controls = createControls({ platform, world, audio, tutorial });
  const engine = createGameEngine({ platform, world, audio, controls, tutorial });
  const ui = createUI({ platform, world, audio, controls, engine, tutorial });

  // Register WeChat native share cards (platform.js injects resolved wxfile:// share card imageUrl)
  platform.registerShareHandlers(() => ({
    title: platform.formatShareTitle(engine.score, engine.landedCount),
  }));

  // Auto-pause when switching away from WeChat or browser tab
  platform.onHide(() => {
    engine.pauseIfPlaying();
  });

  // Responsive relayout on browser resize
  platform.onResize(() => {
    world.rebuild();
    tutorial.handleResize(engine.aircrafts);
  });

  // Unified Touch / Pointer routing: Tutorial mask -> UI buttons -> Audio unlock -> Draw-Path Controller
  platform.onTouchStart((t) => {
    if (engine.state === GAME_STATES.PLAYING && tutorial.isBlocking) {
      audio.unlock();
      controls.handleTouchStart(t, engine.aircrafts);
      return;
    }
    const handledByUI = ui.handleTouchStart(t.x, t.y);
    audio.unlock();
    if (handledByUI) {
      return;
    }
    if (engine.state === GAME_STATES.PLAYING) {
      controls.handleTouchStart(t, engine.aircrafts);
    }
  });

  platform.onTouchMove((t) => {
    if (engine.state === GAME_STATES.PLAYING) {
      controls.handleTouchMove(t);
    }
  });

  platform.onTouchEnd((t) => {
    audio.unlock();
    controls.handleTouchEnd(t);
  });

  // Desktop convenience shortcuts
  platform.onKeyDown((key) => {
    if (ui.isGuideOpen) {
      if (key === 'escape') {
        ui.closeGuide();
      }
      audio.unlock();
      return;
    }
    if (engine.state === GAME_STATES.PLAYING && tutorial.isBlocking) {
      audio.unlock();
      return;
    }
    if (key === 'enter' || key === ' ') {
      if (engine.state === GAME_STATES.TITLE || engine.state === GAME_STATES.GAMEOVER) {
        engine.startNewGame();
      }
    } else if (key === 'escape' || key === 'p') {
      if (engine.state === GAME_STATES.PLAYING || engine.state === GAME_STATES.PAUSED) {
        engine.togglePause();
      }
    }
    audio.unlock();
  });

  let lastTs = Date.now();

  function frame() {
    const now = Date.now();
    const dt = Math.max(0.001, (now - lastTs) / 1000);
    lastTs = now;

    engine.update(dt);

    const ctx = platform.ctx;
    ctx.setTransform(platform.dpr, 0, 0, platform.dpr, 0, 0);

    const shake = engine.shakeOffset;
    ctx.save();
    ctx.translate(shake.x, shake.y);

    // 1. Tropical Island World & Animated Runways
    const tutorialVisible = engine.state === GAME_STATES.PLAYING && tutorial.isVisible;
    const highlightedRunways =
      engine.state === GAME_STATES.PLAYING
        ? tutorialVisible
          ? new Set(['blue'])
          : controls.getHighlightedRunwayIds()
        : null;
    const snappedRunways =
      engine.state === GAME_STATES.PLAYING ? controls.getDraftLockedRunwayIds() : null;
    const unlockedTypes =
      engine.state === GAME_STATES.TITLE ? null : engine.getUnlockedTypesSet();
    drawWorldBase(ctx, world, engine.time, highlightedRunways, unlockedTypes, snappedRunways);

    // 1.5. Subtle fading rubber tire marks on runway asphalt
    drawSkidMarks(ctx, engine.skidMarks, world.scale);

    // 1.8. Weather Underlay (Strong Wind Corridor rendered beneath flight paths & aircraft!)
    drawWeatherUnderlay(ctx, world, engine.time);

    // 1.9. Spotlight Onboarding Mask & Animated Finger Slide Corridor (rendered beneath plane & draft path)
    if (tutorialVisible) {
      tutorial.drawMask(ctx);
      tutorial.drawGuide(ctx, engine.time, controls.isDrawing());
    }

    // 2. Smooth Drawn Flight Paths (hidden on title screen so ambient planes fly cleanly)
    if (engine.state !== GAME_STATES.TITLE) {
      drawFlightPaths(ctx, engine.aircrafts, engine.time, world.scale);
    }

    // 3. Aircraft (Contrails, Altitude Shadows, Silhouettes, Selection & Fuel)
    drawAircrafts(ctx, engine.aircrafts, engine.time, world.scale);

    // 4. Safety Overlays (Incoming Border Beacons, Weather Entry Warning & Near-Miss TCAS)
    if (engine.state === GAME_STATES.PLAYING) {
      drawIncomingSpawns(
        ctx,
        engine.pendingSpawns,
        platform.width,
        platform.height,
        engine.time,
        world.scale
      );
      drawWeatherWarning(ctx, world, engine.time);
      drawCollisionWarnings(ctx, engine.warningPairs, engine.time, world.scale);
    }

    // 5. Light High-Altitude Wind Wisps & Peaceful Drifting Clouds
    drawWeatherAndClouds(ctx, world, engine.time);

    // 6. Particles & Juicy Floating Score Popups
    drawParticlesAndPopups(ctx, engine.particles, engine.popups, world.scale);

    ctx.restore();

    // 7. Responsive UI Screens & HUD
    ui.draw(ctx);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrap();
