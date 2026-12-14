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

export function createAudioManager(platform) {
  let sfxEnabled = platform.getStorage('sfxEnabled', true);
  let bgmEnabled = platform.getStorage('bgmEnabled', true);
  let unlocked = false;
  let bgmPlaying = false;

  // Web Audio state
  let audioCtx = null;
  const webBuffers = Object.create(null);
  let webBgmNode = null;
  let webBgmGain = null;
  let loadingStarted = false;

  // WeChat InnerAudioContext state
  let wxBgm = null;
  const wxSfxPools = Object.create(null);

  // Throttle repetitive warning pings
  const lastPlayedAt = Object.create(null);

  function ensureWebAudio() {
    if (platform.isWeChat || audioCtx) return audioCtx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      audioCtx = new AC();
      webBgmGain = audioCtx.createGain();
      webBgmGain.gain.value = bgmEnabled ? 0.34 : 0.0;
      webBgmGain.connect(audioCtx.destination);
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
        if (key === 'bgm' && unlocked && bgmEnabled && !bgmPlaying) {
          startBgm();
        }
      } catch (e) {
        // Fallback oscillator will handle any failed decode
      }
    };

    Object.entries(SFX_FILES).forEach(([k, url]) => loadOne(k, url));
    loadOne('bgm', BGM_FILE);
  }

  function initWeChatBgm() {
    if (!platform.isWeChat || wxBgm) return;
    try {
      wxBgm = wx.createInnerAudioContext();
      wxBgm.src = BGM_FILE;
      wxBgm.loop = true;
      wxBgm.volume = 0.36;
      wxBgm.obeyMuteSwitch = true;
    } catch (e) {
      wxBgm = null;
    }
  }

  function playWxSfx(name, volume = 0.72) {
    if (!platform.isWeChat || !SFX_FILES[name]) return;
    try {
      if (!wxSfxPools[name]) {
        wxSfxPools[name] = { idx: 0, list: [] };
        for (let i = 0; i < 3; i++) {
          const ctx = wx.createInnerAudioContext();
          ctx.src = SFX_FILES[name];
          ctx.obeyMuteSwitch = true;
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
      crash: 110,
    };
    osc.type = name === 'crash' ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(freqMap[name] || 520, now);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  function startBgm() {
    if (!bgmEnabled || bgmPlaying) return;
    if (platform.isWeChat) {
      initWeChatBgm();
      if (wxBgm) {
        try {
          wxBgm.play();
          bgmPlaying = true;
        } catch (e) {
          // Wait for next gesture
        }
      }
    } else {
      const ac = ensureWebAudio();
      if (!ac || !webBuffers.bgm) return;
      if (ac.state === 'suspended') {
        ac.resume().catch(() => {});
      }
      try {
        if (webBgmNode) {
          webBgmNode.stop();
          webBgmNode.disconnect();
        }
        const src = ac.createBufferSource();
        src.buffer = webBuffers.bgm;
        src.loop = true;
        src.connect(webBgmGain);
        webBgmGain.gain.setValueAtTime(0.34, ac.currentTime);
        src.start(0);
        webBgmNode = src;
        bgmPlaying = true;
      } catch (e) {
        bgmPlaying = false;
      }
    }
  }

  function pauseBgm() {
    if (!bgmPlaying) return;
    if (platform.isWeChat) {
      if (wxBgm) {
        try {
          wxBgm.pause();
        } catch (e) {}
      }
    } else if (webBgmNode) {
      try {
        webBgmNode.stop();
        webBgmNode.disconnect();
      } catch (e) {}
      webBgmNode = null;
    }
    bgmPlaying = false;
  }

  // Lifecycle pause/resume
  platform.onHide(() => pauseBgm());
  platform.onShow(() => {
    if (unlocked && bgmEnabled) startBgm();
  });

  // Start preloading on web immediately
  preloadWebBuffers();

  return {
    get sfxEnabled() {
      return sfxEnabled;
    },
    get bgmEnabled() {
      return bgmEnabled;
    },

    unlock() {
      if (!unlocked) {
        unlocked = true;
        if (!platform.isWeChat) {
          const ac = ensureWebAudio();
          if (ac && ac.state === 'suspended') {
            ac.resume().catch(() => {});
          }
          preloadWebBuffers();
        }
      }
      if (bgmEnabled && !bgmPlaying) {
        startBgm();
      }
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
      if (ac.state === 'suspended') {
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
      if (bgmEnabled) {
        startBgm();
      } else {
        pauseBgm();
      }
      return bgmEnabled;
    },

    toggleAllAudio() {
      const next = !(sfxEnabled || bgmEnabled);
      sfxEnabled = next;
      bgmEnabled = next;
      platform.setStorage('sfxEnabled', sfxEnabled);
      platform.setStorage('bgmEnabled', bgmEnabled);
      if (next) {
        startBgm();
        this.play('ui');
      } else {
        pauseBgm();
      }
      return next;
    },
  };
}
