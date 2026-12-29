/**
 * Unified Audio Manager:
 * - WeChat Mini Game: uses wx.createInnerAudioContext() with pooling for crisp
 *   overlapping SFX and seamless looping BGM.
 * - Web Browser: uses Web Audio API decoded buffers from assets/audio/* for
 *   ultra-low-latency mobile Safari/Chrome playback + pitch scaling on combos,
 *   with automatic HTMLAudio/procedural fallback.
 */

const SFX_FILES = {
  select: 'assets/audio/sfx_select.wav',
  ui: 'assets/audio/sfx_ui.wav',
  snap: 'assets/audio/sfx_snap.wav',
  land: 'assets/audio/sfx_land.wav',
  rainbow: 'assets/audio/sfx_rainbow.wav',
  warning: 'assets/audio/sfx_warning.wav',
  fuel: 'assets/audio/sfx_fuel.wav',
  lost: 'assets/audio/sfx_lost.wav',
  crash: 'assets/audio/sfx_crash.wav',
};

const BGM_FILE = 'assets/audio/bgm_island.m4a';
const BGM_VOLUME_WEB = 0.34;
const BGM_VOLUME_WX = 0.36;

export function createAudioManager(platform) {
  let sfxEnabled = platform.getStorage('sfxEnabled', true);
  let bgmEnabled = platform.getStorage('bgmEnabled', true);
  // WeChat Mini Game supports InnerAudioContext auto-play on launch;
  // Web browsers require an active AudioContext or first user gesture.
  let unlocked = !!platform.isWeChat;
  let bgmPlaying = false;
  let bgmPausedByGame = false;
  let appHidden = false;
  let audioInterrupted = false;

  // Web Audio state
  let audioCtx = null;
  const webBuffers = Object.create(null);
  let webBgmNode = null;
  let webBgmNodeGain = null;
  let webBgmStartedAt = null;
  let webBgmOffset = 0;
  let loadingStarted = false;

  // WeChat InnerAudioContext state
  let wxBgm = null;
  let wxBgmConfirmedPlaying = false;
  const wxSfxPools = Object.create(null);

  // Throttle repetitive warning pings
  const lastPlayedAt = Object.create(null);

  function shouldPlayBgm() {
    return bgmEnabled && !bgmPausedByGame && !appHidden && !audioInterrupted;
  }

  function ensureWebAudio() {
    if (platform.isWeChat || audioCtx) return audioCtx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      audioCtx = new AC();
      if (audioCtx.state === 'running') {
        unlocked = true;
      }
      audioCtx.onstatechange = () => {
        if (!audioCtx) return;
        if (audioCtx.state === 'running') {
          unlocked = true;
          if (webBgmNode && webBgmStartedAt === null) {
            webBgmStartedAt = audioCtx.currentTime;
          }
          syncBgm();
        }
      };
    } catch (e) {
      audioCtx = null;
    }
    return audioCtx;
  }

  async function preloadWebBuffers() {
    if (loadingStarted || platform.isWeChat) return;
    loadingStarted = true;
    const ac = ensureWebAudio();
    if (!ac) return;

    const loadOne = async (key, url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        const buf = await ac.decodeAudioData(arr);
        webBuffers[key] = buf;
        if (key === 'bgm') {
          if (ac.state === 'running') {
            unlocked = true;
          }
          syncBgm();
        }
      } catch (e) {
        // Fallback oscillator will handle any failed decode
      }
    };

    Object.entries(SFX_FILES).forEach(([k, url]) => loadOne(k, url));
    loadOne('bgm', BGM_FILE);
  }

  function resetWeChatBgm() {
    wxBgmConfirmedPlaying = false;
    bgmPlaying = false;
    if (wxBgm) {
      const old = wxBgm;
      wxBgm = null;
      try {
        old.autoplay = false;
        old.stop();
        if (typeof old.destroy === 'function') old.destroy();
      } catch (e) {}
    }
  }

  function initWeChatBgm() {
    if (!platform.isWeChat || wxBgm) return false;
    try {
      const ctx = wx.createInnerAudioContext();
      ctx.loop = true;
      ctx.volume = BGM_VOLUME_WX;
      ctx.obeyMuteSwitch = true;

      if (typeof ctx.onPlay === 'function') {
        ctx.onPlay(() => {
          if (wxBgm !== ctx) return;
          wxBgmConfirmedPlaying = true;
          bgmPlaying = true;
        });
      }
      if (typeof ctx.onPause === 'function') {
        ctx.onPause(() => {
          if (wxBgm !== ctx) return;
          wxBgmConfirmedPlaying = false;
          bgmPlaying = false;
        });
      }
      if (typeof ctx.onStop === 'function') {
        ctx.onStop(() => {
          if (wxBgm !== ctx) return;
          wxBgmConfirmedPlaying = false;
          bgmPlaying = false;
        });
      }
      if (typeof ctx.onEnded === 'function') {
        ctx.onEnded(() => {
          if (wxBgm !== ctx) return;
          wxBgmConfirmedPlaying = false;
          bgmPlaying = false;
          // Defensive fallback only if native loop=true failed to wrap automatically
          setTimeout(() => {
            if (wxBgm === ctx && shouldPlayBgm() && !wxBgmConfirmedPlaying) {
              startBgm();
            }
          }, 60);
        });
      }
      if (typeof ctx.onError === 'function') {
        ctx.onError((err) => {
          if (typeof console !== 'undefined' && console.warn) {
            console.warn('[audio] wxBgm error:', err);
          }
          if (wxBgm !== ctx) return;
          resetWeChatBgm();
        });
      }
      if (typeof ctx.onCanplay === 'function') {
        ctx.onCanplay(() => {
          if (wxBgm !== ctx) return;
          if (shouldPlayBgm() && !wxBgmConfirmedPlaying) {
            try {
              ctx.loop = true;
              ctx.volume = BGM_VOLUME_WX;
              ctx.play();
            } catch (e) {}
          }
        });
      }

      wxBgm = ctx;
      // Enable native autoplay on cold launch when BGM should play on the title screen
      ctx.autoplay = shouldPlayBgm();
      ctx.src = BGM_FILE;
      return true;
    } catch (e) {
      wxBgm = null;
      return false;
    }
  }

  function playWxSfx(name, volume = 0.72) {
    if (!platform.isWeChat || !SFX_FILES[name]) return;
    try {
      if (!wxSfxPools[name]) {
        const poolSize = name === 'select' || name === 'snap' || name === 'land' ? 2 : 1;
        wxSfxPools[name] = { idx: 0, list: [] };
        for (let i = 0; i < poolSize; i++) {
          const ctx = wx.createInnerAudioContext();
          ctx.src = SFX_FILES[name];
          ctx.obeyMuteSwitch = true;
          if (typeof ctx.onEnded === 'function') {
            ctx.onEnded(() => {
              // Recover BGM if a device paused the BGM channel while SFX played
              if (shouldPlayBgm() && wxBgm && (!wxBgmConfirmedPlaying || wxBgm.paused === true)) {
                startBgm();
              }
            });
          }
          wxSfxPools[name].list.push(ctx);
        }
      }
      const pool = wxSfxPools[name];
      const inst = pool.list[pool.idx % pool.list.length];
      pool.idx += 1;
      inst.volume = volume;
      inst.stop();
      inst.play();
    } catch (e) {
      // Ignore audio pool error
    }
  }

  function playFallbackTone(name) {
    const ac = ensureWebAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const freqMap = {
      select: 620,
      ui: 560,
      snap: 880,
      land: 784,
      rainbow: 1046,
      warning: 980,
      fuel: 740,
      lost: 300,
      crash: 185,
    };
    if (name === 'crash') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(185, now);
      osc.frequency.exponentialRampToValueAtTime(82, now + 0.22);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.10, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.25);
      return;
    }
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqMap[name] || 520, now);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  function startBgm(fromUserGesture = false) {
    if (!shouldPlayBgm()) return;
    if (platform.isWeChat) {
      initWeChatBgm();
      if (!wxBgm) return;
      // Only skip if WeChat actually confirmed playback via onPlay AND reports not paused
      if (wxBgmConfirmedPlaying && wxBgm.paused !== true) return;
      try {
        wxBgm.loop = true;
        wxBgm.volume = BGM_VOLUME_WX;
        wxBgm.play();
      } catch (e) {
        wxBgmConfirmedPlaying = false;
        bgmPlaying = false;
      }
      return;
    }

    const ac = ensureWebAudio();
    if (!ac || !webBuffers.bgm) return;
    if (ac.state !== 'running') {
      if (!fromUserGesture && !unlocked) return;
      ac.resume()
        .then(() => {
          if (audioCtx && audioCtx.state === 'running') {
            unlocked = true;
            if (webBgmNode && webBgmStartedAt === null) {
              webBgmStartedAt = audioCtx.currentTime;
            }
            syncBgm();
          }
        })
        .catch(() => {});
      // Outside a user gesture, wait until AudioContext is running before creating node
      if (!fromUserGesture) return;
    }
    if (bgmPlaying && webBgmNode) return;

    try {
      const src = ac.createBufferSource();
      src.buffer = webBuffers.bgm;
      src.loop = true;
      const nodeGain = ac.createGain();
      nodeGain.gain.value = BGM_VOLUME_WEB;
      src.connect(nodeGain);
      nodeGain.connect(ac.destination);

      const duration = webBuffers.bgm.duration || 0;
      const offset = duration > 0 ? webBgmOffset % duration : 0;
      src.start(0, offset);
      webBgmNode = src;
      webBgmNodeGain = nodeGain;
      webBgmStartedAt = ac.state === 'running' ? ac.currentTime : null;
      bgmPlaying = true;
    } catch (e) {
      bgmPlaying = false;
    }
  }

  function pauseBgm() {
    if (platform.isWeChat) {
      wxBgmConfirmedPlaying = false;
      bgmPlaying = false;
      if (wxBgm) {
        try {
          wxBgm.autoplay = false;
          wxBgm.pause();
        } catch (e) {}
      }
      return;
    }

    if (webBgmNode) {
      const duration = webBuffers.bgm ? webBuffers.bgm.duration : 0;
      if (audioCtx && duration > 0 && webBgmStartedAt !== null) {
        webBgmOffset =
          (webBgmOffset + Math.max(0, audioCtx.currentTime - webBgmStartedAt)) % duration;
      }
      const oldNode = webBgmNode;
      const oldGain = webBgmNodeGain;
      webBgmNode = null;
      webBgmNodeGain = null;
      webBgmStartedAt = null;
      try {
        oldNode.stop();
      } catch (e) {}
      try {
        oldNode.disconnect();
        if (oldGain) oldGain.disconnect();
      } catch (e) {}
    }
    bgmPlaying = false;
  }

  function syncBgm(fromUserGesture = false) {
    if (shouldPlayBgm()) {
      startBgm(fromUserGesture);
    } else {
      pauseBgm();
    }
  }

  // Lifecycle pause/resume (respects paused gameplay state)
  platform.onHide(() => {
    appHidden = true;
    syncBgm();
  });
  platform.onShow(() => {
    appHidden = false;
    audioInterrupted = false;
    syncBgm();
  });

  // Handle WeChat system audio interruptions (calls, voice messages, Siri)
  if (platform.isWeChat && typeof wx !== 'undefined') {
    if (typeof wx.onAudioInterruptionBegin === 'function') {
      wx.onAudioInterruptionBegin(() => {
        audioInterrupted = true;
        pauseBgm();
      });
    }
    if (typeof wx.onAudioInterruptionEnd === 'function') {
      wx.onAudioInterruptionEnd(() => {
        audioInterrupted = false;
        syncBgm();
      });
    }
  }

  // Start immediately on title screen in WeChat Mini Game; preload on Web
  if (platform.isWeChat) {
    syncBgm();
  } else {
    preloadWebBuffers();
  }

  return {
    get sfxEnabled() {
      return sfxEnabled;
    },
    get bgmEnabled() {
      return bgmEnabled;
    },
    get bgmPaused() {
      return bgmPausedByGame;
    },
    get isBgmPlaying() {
      return bgmPlaying;
    },

    unlock() {
      unlocked = true;
      audioInterrupted = false;
      if (!platform.isWeChat) {
        const ac = ensureWebAudio();
        preloadWebBuffers();
        if (ac && ac.state !== 'running') {
          ac.resume()
            .then(() => {
              if (audioCtx && audioCtx.state === 'running') {
                if (webBgmNode && webBgmStartedAt === null) {
                  webBgmStartedAt = audioCtx.currentTime;
                }
                syncBgm();
              }
            })
            .catch(() => {});
        }
      }
      syncBgm(true);
    },

    setBgmPaused(paused) {
      const next = !!paused;
      if (bgmPausedByGame === next) {
        if (next) pauseBgm();
        return;
      }
      bgmPausedByGame = next;
      syncBgm();
    },

    play(name, opts = {}) {
      if (!sfxEnabled) return;
      const nowMs = Date.now();
      const throttleMs = opts.throttleMs || 0;
      if (throttleMs > 0 && nowMs - (lastPlayedAt[name] || 0) < throttleMs) {
        return;
      }
      lastPlayedAt[name] = nowMs;

      const volume = opts.volume ?? 0.72;
      const pitch = opts.pitch ?? 1.0;

      if (platform.isWeChat) {
        playWxSfx(name, volume);
        return;
      }

      const ac = ensureWebAudio();
      if (!ac) return;
      if (ac.state !== 'running') {
        ac.resume().catch(() => {});
      }
      const buf = webBuffers[name];
      if (!buf) {
        playFallbackTone(name);
        return;
      }
      try {
        const src = ac.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = pitch;
        const gain = ac.createGain();
        gain.gain.value = volume;
        src.connect(gain);
        gain.connect(ac.destination);
        src.start(0);
      } catch (e) {
        playFallbackTone(name);
      }
    },

    toggleSfx() {
      sfxEnabled = !sfxEnabled;
      platform.setStorage('sfxEnabled', sfxEnabled);
      if (sfxEnabled) this.play('ui');
      return sfxEnabled;
    },

    toggleBgm() {
      bgmEnabled = !bgmEnabled;
      platform.setStorage('bgmEnabled', bgmEnabled);
      syncBgm(true);
      if (sfxEnabled) this.play('ui');
      return bgmEnabled;
    },

    toggleAllAudio() {
      const next = !(sfxEnabled || bgmEnabled);
      sfxEnabled = next;
      bgmEnabled = next;
      platform.setStorage('sfxEnabled', sfxEnabled);
      platform.setStorage('bgmEnabled', bgmEnabled);
      syncBgm(true);
      if (next) {
        this.play('ui');
      }
      return next;
    },
  };
}
