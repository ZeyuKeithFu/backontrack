/**
 * Unified platform adapter supporting both WeChat Mini Game (wx.*) and
 * standard mobile/desktop web browsers with zero external dependencies.
 */

const STORAGE_PREFIX = 'bot_island_v1_';
const SHARE_IMAGE_ASSET = 'assets/share_card.jpg';

export function createPlatform() {
  const isWeChat =
    typeof wx !== 'undefined' &&
    typeof wx.createCanvas === 'function' &&
    (typeof wx.getWindowInfo === 'function' || typeof wx.getSystemInfoSync === 'function');

  let canvas = null;
  let ctx = null;
  let width = 390;
  let height = 844;
  let dpr = 2;
  let safeTop = 14;
  let safeBottom = 16;
  let capsuleRect = null; // WeChat top-right capsule rect in CSS logical px

  const touchHandlers = { start: [], move: [], end: [] };
  const keyState = Object.create(null);
  const keyDownHandlers = [];
  const resizeHandlers = [];
  const lifecycleHandlers = { show: [], hide: [] };

  // Active pointer tracking for browser mouse/touch unification
  let mouseDown = false;
  let shareImagePath = SHARE_IMAGE_ASSET;

  function prepareWeChatShareImage() {
    if (!isWeChat) return;
    const candidates = [SHARE_IMAGE_ASSET, `/${SHARE_IMAGE_ASSET}`];

    // 1) Synchronous fast path: copy bundled JPG bytes into wx.env.USER_DATA_PATH (wxfile://usr/...)
    if (typeof wx.getFileSystemManager === 'function' && wx.env && wx.env.USER_DATA_PATH) {
      const fs = wx.getFileSystemManager();
      const target = `${wx.env.USER_DATA_PATH}/bot_share_card_v1.jpg`;
      for (let i = 0; i < candidates.length; i++) {
        try {
          const bytes = fs.readFileSync(candidates[i]);
          if (bytes) {
            fs.writeFileSync(target, bytes);
            shareImagePath = target;
            break;
          }
        } catch (e) {
          // Try next candidate path
        }
      }
    }

    // 2) Universal native path: draw onto 500x400 offscreen canvas -> toTempFilePath (wxfile://tmp_...)
    if (typeof wx.createImage === 'function') {
      try {
        const img = wx.createImage();
        img.onload = () => {
          try {
            const off = wx.createCanvas();
            off.width = 500;
            off.height = 400;
            const octx = off.getContext('2d');
            octx.drawImage(img, 0, 0, 500, 400);
            if (typeof off.toTempFilePath === 'function') {
              off.toTempFilePath({
                x: 0,
                y: 0,
                width: 500,
                height: 400,
                destWidth: 500,
                destHeight: 400,
                fileType: 'jpg',
                quality: 0.9,
                success(res) {
                  if (res && res.tempFilePath) {
                    shareImagePath = res.tempFilePath;
                  }
                },
              });
            }
          } catch (e) {
            // Keep USER_DATA_PATH fallback
          }
        };
        img.src = SHARE_IMAGE_ASSET;
      } catch (e) {
        // Keep existing shareImagePath
      }
    }
  }

  function initMetrics() {
    if (isWeChat) {
      const winInfo =
        typeof wx.getWindowInfo === 'function'
          ? wx.getWindowInfo()
          : wx.getSystemInfoSync();
      width = winInfo.windowWidth || 390;
      height = winInfo.windowHeight || 844;
      dpr = Math.min(winInfo.pixelRatio || 2, 3);
      const sa = winInfo.safeArea || {};
      safeTop = Math.max(sa.top || winInfo.statusBarHeight || 20, 12);
      safeBottom = sa.bottom ? Math.max(height - sa.bottom, 12) : 16;

      if (typeof wx.getMenuButtonBoundingClientRect === 'function') {
        try {
          const rect = wx.getMenuButtonBoundingClientRect();
          if (rect && rect.width > 0) {
            capsuleRect = rect;
            safeTop = Math.max(safeTop, rect.top);
          }
        } catch (e) {
          capsuleRect = null;
        }
      }
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(Math.round(rect.width), 300);
      height = Math.max(Math.round(rect.height), 480);
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      safeTop = 14;
      safeBottom = 16;
      capsuleRect = null;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function emitTouch(type, id, x, y) {
    const list = touchHandlers[type];
    for (let i = 0; i < list.length; i++) {
      list[i]({ id, x, y });
    }
  }

  function bindEvents() {
    if (isWeChat) {
      wx.onTouchStart((res) => {
        const list = res.changedTouches || res.touches || [];
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          emitTouch('start', t.identifier, t.clientX ?? t.pageX ?? 0, t.clientY ?? t.pageY ?? 0);
        }
      });
      wx.onTouchMove((res) => {
        const list = res.changedTouches || res.touches || [];
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          emitTouch('move', t.identifier, t.clientX ?? t.pageX ?? 0, t.clientY ?? t.pageY ?? 0);
        }
      });
      const handleEnd = (res) => {
        const list = res.changedTouches || res.touches || [];
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          emitTouch('end', t.identifier, t.clientX ?? t.pageX ?? 0, t.clientY ?? t.pageY ?? 0);
        }
      };
      wx.onTouchEnd(handleEnd);
      wx.onTouchCancel(handleEnd);

      if (typeof wx.onShow === 'function') {
        wx.onShow(() => lifecycleHandlers.show.forEach((fn) => fn()));
      }
      if (typeof wx.onHide === 'function') {
        wx.onHide(() => lifecycleHandlers.hide.forEach((fn) => fn()));
      }

      // Enable WeChat share menu out of the box
      if (typeof wx.showShareMenu === 'function') {
        try {
          wx.showShareMenu({
            withShareTicket: true,
            menus: ['shareAppMessage', 'shareTimeline'],
          });
        } catch (e) {
          // Ignore on older base libs
        }
      }
    } else {
      const toLocal = (clientX, clientY) => {
        const rect = canvas.getBoundingClientRect();
        return {
          x: ((clientX - rect.left) / Math.max(rect.width, 1)) * width,
          y: ((clientY - rect.top) / Math.max(rect.height, 1)) * height,
        };
      };

      canvas.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            const p = toLocal(t.clientX, t.clientY);
            emitTouch('start', t.identifier, p.x, p.y);
          }
        },
        { passive: false }
      );
      canvas.addEventListener(
        'touchmove',
        (e) => {
          e.preventDefault();
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            const p = toLocal(t.clientX, t.clientY);
            emitTouch('move', t.identifier, p.x, p.y);
          }
        },
        { passive: false }
      );
      const endTouch = (e) => {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          const p = toLocal(t.clientX, t.clientY);
          emitTouch('end', t.identifier, p.x, p.y);
        }
      };
      canvas.addEventListener('touchend', endTouch, { passive: false });
      canvas.addEventListener('touchcancel', endTouch, { passive: false });

      // Mouse support for desktop testing
      canvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        mouseDown = true;
        const p = toLocal(e.clientX, e.clientY);
        emitTouch('start', -1, p.x, p.y);
      });
      window.addEventListener('mousemove', (e) => {
        if (!mouseDown) return;
        const p = toLocal(e.clientX, e.clientY);
        emitTouch('move', -1, p.x, p.y);
      });
      window.addEventListener('mouseup', (e) => {
        if (!mouseDown) return;
        mouseDown = false;
        const p = toLocal(e.clientX, e.clientY);
        emitTouch('end', -1, p.x, p.y);
      });

      // Keyboard support (A/D, ArrowLeft/ArrowRight, Space/Enter/Escape)
      window.addEventListener('keydown', (e) => {
        const k = e.key.toLowerCase();
        if (['arrowleft', 'arrowright', ' ', 'enter'].includes(k)) {
          e.preventDefault();
        }
        if (!keyState[k]) {
          keyState[k] = true;
          keyDownHandlers.forEach((fn) => fn(k));
        }
      });
      window.addEventListener('keyup', (e) => {
        keyState[e.key.toLowerCase()] = false;
      });

      window.addEventListener('resize', () => {
        initMetrics();
        resizeHandlers.forEach((fn) => fn({ width, height, dpr }));
      });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          lifecycleHandlers.hide.forEach((fn) => fn());
        } else {
          lifecycleHandlers.show.forEach((fn) => fn());
        }
      });
    }
  }

  // Create main canvas
  if (isWeChat) {
    canvas = wx.createCanvas();
  } else {
    canvas = document.getElementById('game-canvas') || document.querySelector('canvas');
  }
  initMetrics();
  bindEvents();
  prepareWeChatShareImage();

  return {
    isWeChat,
    get canvas() {
      return canvas;
    },
    get ctx() {
      return ctx;
    },
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    get dpr() {
      return dpr;
    },
    get safeTop() {
      return safeTop;
    },
    get safeBottom() {
      return safeBottom;
    },
    get capsuleRect() {
      return capsuleRect;
    },

    createOffscreenCanvas(w, h) {
      const c = isWeChat ? wx.createCanvas() : document.createElement('canvas');
      c.width = Math.max(1, Math.round(w));
      c.height = Math.max(1, Math.round(h));
      return c;
    },

    onTouchStart(fn) {
      touchHandlers.start.push(fn);
    },
    onTouchMove(fn) {
      touchHandlers.move.push(fn);
    },
    onTouchEnd(fn) {
      touchHandlers.end.push(fn);
    },
    onKeyDown(fn) {
      keyDownHandlers.push(fn);
    },
    isKeyDown(key) {
      return !!keyState[key.toLowerCase()];
    },
    onResize(fn) {
      resizeHandlers.push(fn);
    },
    onShow(fn) {
      lifecycleHandlers.show.push(fn);
    },
    onHide(fn) {
      lifecycleHandlers.hide.push(fn);
    },

    getStorage(key, fallback) {
      try {
        const fullKey = STORAGE_PREFIX + key;
        const raw = isWeChat ? wx.getStorageSync(fullKey) : window.localStorage.getItem(fullKey);
        if (raw === '' || raw === null || raw === undefined) return fallback;
        return JSON.parse(raw);
      } catch (e) {
        return fallback;
      }
    },

    setStorage(key, value) {
      try {
        const fullKey = STORAGE_PREFIX + key;
        const str = JSON.stringify(value);
        if (isWeChat) {
          wx.setStorageSync(fullKey, str);
        } else {
          window.localStorage.setItem(fullKey, str);
        }
      } catch (e) {
        // Ignore storage quota/privacy mode errors
      }
    },

    vibrate(level = 'light') {
      try {
        if (isWeChat) {
          if (level === 'crash' && typeof wx.vibrateLong === 'function') {
            wx.vibrateLong();
          } else if (typeof wx.vibrateShort === 'function') {
            const type = level === 'heavy' ? 'heavy' : level === 'medium' ? 'medium' : 'light';
            wx.vibrateShort({ type });
          }
        } else if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          const ms = level === 'crash' ? [60, 35, 90] : level === 'medium' ? 25 : 12;
          navigator.vibrate(ms);
        }
      } catch (e) {
        // Ignore unsupported haptics
      }
    },

    registerShareHandlers(getShareData) {
      if (!isWeChat) return;
      const buildPayload = () => {
        const data = (typeof getShareData === 'function' ? getShareData() : null) || {};
        return {
          ...data,
          imageUrl: data.imageUrl || shareImagePath,
        };
      };
      if (typeof wx.onShareAppMessage === 'function') {
        wx.onShareAppMessage(buildPayload);
      }
      if (typeof wx.onShareTimeline === 'function') {
        wx.onShareTimeline(buildPayload);
      }
    },

    formatShareTitle(score = 0, landedCount = 0) {
      if (score > 0) {
        return landedCount > 0
          ? `我在《海岛空管》拿下 ${score} 分，安全降落 ${landedCount} 架！敢来挑战吗？`
          : `我在《海岛空管》拿下 ${score} 分，敢来接管塔台吗？`;
      }
      return '《海岛空管》指尖划线调度航班，来接管塔台！';
    },

    shareGame(score, bestScore, landedCount = 0) {
      const title = this.formatShareTitle(score, landedCount);
      if (isWeChat && typeof wx.shareAppMessage === 'function') {
        wx.shareAppMessage({ title, imageUrl: shareImagePath });
        return { shared: true, text: '已唤起微信分享' };
      }
      if (typeof navigator !== 'undefined' && navigator.share) {
        navigator.share({ title, text: title, url: window.location.href }).catch(() => {});
        return { shared: true, text: '已打开系统分享' };
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(title).catch(() => {});
        return { shared: true, text: '战绩已复制' };
      }
      return { shared: false, text: `最高纪录：${Math.max(score, bestScore)} 分` };
    },

    /**
     * Hook for WeChat OpenDataContext friend leaderboard.
     * Ready to connect once an official AppID & openDataContext folder are bound.
     */
    submitCloudScore(score) {
      if (isWeChat && typeof wx.setUserCloudStorage === 'function') {
        try {
          wx.setUserCloudStorage({
            KVDataList: [
              {
                key: 'score',
                value: JSON.stringify({
                  wxgame: {
                    score: Math.floor(score),
                    update_time: Math.floor(Date.now() / 1000),
                  },
                }),
              },
            ],
          });
        } catch (e) {
          // Tourist appid or offline mode
        }
      }
    },
  };
}
