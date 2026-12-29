#!/usr/bin/env python3
"""
Procedural studio-quality audio generator for Back on Track (Island ATC).
Generates clean, crisp WAV sound effects and a warm tropical marimba + ocean
breeze ambient loop (converted to M4A via macOS afconvert when available).
"""
import math
import os
import random
import shutil
import struct
import subprocess
import wave

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "minigame", "assets", "audio")
os.makedirs(OUT_DIR, exist_ok=True)

SR = 22050


def clamp(v, lo=-1.0, hi=1.0):
    return lo if v < lo else (hi if v > hi else v)


def write_wav(filename, samples, sr=SR):
    path = os.path.join(OUT_DIR, filename)
    # Peak normalize lightly to avoid clipping
    peak = max((abs(s) for s in samples), default=1.0)
    scale = 0.92 / peak if peak > 0.92 else 1.0
    raw = bytearray()
    for s in samples:
        v = int(clamp(s * scale) * 32767)
        raw += struct.pack("<h", v)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(raw)
    return path


def env_ad(t, attack, decay, dur):
    if t < 0 or t > dur:
        return 0.0
    if t < attack:
        return t / max(attack, 1e-6)
    rel = (t - attack) / max(decay, 1e-6)
    return math.exp(-rel * 4.5) * max(0.0, 1.0 - max(0.0, (t - (dur - 0.02)) / 0.02))


def tone_marimba(freq, dur, amp=0.5, sr=SR):
    n = int(dur * sr)
    out = [0.0] * n
    for i in range(n):
        t = i / sr
        e1 = env_ad(t, 0.004, dur * 0.65, dur)
        e2 = env_ad(t, 0.002, dur * 0.2, dur)
        sig = (
            math.sin(2 * math.pi * freq * t) * e1
            + 0.28 * math.sin(2 * math.pi * freq * 2.0 * t) * e2
            + 0.08 * math.sin(2 * math.pi * freq * 4.0 * t) * math.exp(-t * 40.0)
        )
        out[i] = sig * amp
    return out


def mix_into(dest, src, offset_sec, sr=SR):
    start = int(offset_sec * sr)
    for i, v in enumerate(src):
        idx = start + i
        if 0 <= idx < len(dest):
            dest[idx] += v


def make_sfx_select():
    """Crisp, gentle marimba-radar select pop."""
    dur = 0.14
    n = int(dur * SR)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        f = 540 + 220 * (1 - math.exp(-t * 45))
        e = env_ad(t, 0.003, 0.09, dur)
        out[i] = (0.65 * math.sin(2 * math.pi * f * t) + 0.2 * math.sin(2 * math.pi * f * 2 * t)) * e
    write_wav("sfx_select.wav", out)


def make_sfx_ui():
    """Soft tactile UI tap."""
    dur = 0.08
    n = int(dur * SR)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        f = 680 - 140 * (t / dur)
        e = env_ad(t, 0.002, 0.055, dur)
        out[i] = 0.55 * math.sin(2 * math.pi * f * t) * e
    write_wav("sfx_ui.wav", out)


def make_sfx_snap():
    """Satisfying magnetic runway lock-on dual chime."""
    dur = 0.24
    out = [0.0] * int(dur * SR)
    mix_into(out, tone_marimba(659.25, 0.14, 0.45), 0.0)    # E5
    mix_into(out, tone_marimba(987.77, 0.18, 0.50), 0.055)  # B5
    write_wav("sfx_snap.wav", out)


def make_sfx_land():
    """Warm ascending major triad touchdown chime."""
    dur = 0.55
    out = [0.0] * int(dur * SR)
    mix_into(out, tone_marimba(523.25, 0.28, 0.42), 0.00)  # C5
    mix_into(out, tone_marimba(659.25, 0.30, 0.42), 0.07)  # E5
    mix_into(out, tone_marimba(783.99, 0.36, 0.46), 0.14)  # G5
    mix_into(out, tone_marimba(1046.5, 0.38, 0.36), 0.20)  # C6
    write_wav("sfx_land.wav", out)


def make_sfx_rainbow():
    """Sparkling VIP Rainbow Jet celesta arpeggio."""
    dur = 0.78
    out = [0.0] * int(dur * SR)
    notes = [587.33, 739.99, 880.00, 1174.66, 1479.98, 1760.00]  # D major 9 sparkle
    for idx, freq in enumerate(notes):
        mix_into(out, tone_marimba(freq, 0.35, 0.36), idx * 0.065)
    write_wav("sfx_rainbow.wav", out)


def make_sfx_warning():
    """Authentic yet clean dual-beep TCAS collision warning."""
    dur = 0.34
    n = int(dur * SR)
    out = [0.0] * n
    for beep_start in (0.0, 0.15):
        for i in range(int(0.11 * SR)):
            t = i / SR
            idx = int(beep_start * SR) + i
            if idx < n:
                e = math.sin(math.pi * (t / 0.11)) ** 0.35
                sig = 0.48 * math.sin(2 * math.pi * 1080 * t) + 0.18 * math.sin(2 * math.pi * 1620 * t)
                out[idx] += sig * e
    write_wav("sfx_warning.wav", out)


def make_sfx_fuel():
    """Distinct short low-fuel sonar pulse."""
    dur = 0.28
    n = int(dur * SR)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        e = env_ad(t, 0.006, 0.22, dur)
        f = 840 if t < 0.12 else 660
        out[i] = 0.45 * math.sin(2 * math.pi * f * t) * e
    write_wav("sfx_fuel.wav", out)


def make_sfx_lost():
    """Soft descending radar signal-lost drop."""
    dur = 0.46
    n = int(dur * SR)
    out = [0.0] * n
    phase = 0.0
    for i in range(n):
        t = i / SR
        f = 560 * math.exp(-t * 2.4) + 140
        phase += 2 * math.pi * f / SR
        e = env_ad(t, 0.01, 0.38, dur)
        out[i] = (0.5 * math.sin(phase) + 0.12 * math.sin(2 * phase)) * e
    write_wav("sfx_lost.wav", out)


def make_sfx_crash():
    """Soft, cushioned stylized impact thud (warm, clean, non-startling)."""
    random.seed(42)
    dur = 0.52
    n = int(dur * SR)
    out = [0.0] * n
    lp1 = 0.0
    lp2 = 0.0
    lp3 = 0.0
    phase_thud = 0.0
    phase_knock = 0.0
    phase_cue1 = 0.0
    phase_cue2 = 0.0

    for i in range(n):
        t = i / SR
        # Smooth 12ms raised-cosine attack to avoid sudden startle snap
        atk = 0.5 * (1.0 - math.cos(math.pi * min(1.0, t / 0.012)))
        fade = 1.0 if t < dur - 0.06 else max(0.0, (dur - t) / 0.06)
        fade *= fade

        # 1. Warm cushioned low-mid thud (205Hz -> 88Hz, linear & distortion-free)
        f_thud = 117.0 * math.exp(-t * 10.5) + 88.0
        phase_thud += 2.0 * math.pi * f_thud / SR
        thud = (
            0.84 * math.sin(phase_thud)
            + 0.16 * math.sin(2.0 * phase_thud) * math.exp(-t * 18.0)
        ) * atk * math.exp(-t * 7.2) * 0.30

        # 2. Brief warm woody knock (440Hz -> 235Hz) for clarity on mobile speakers
        f_knock = 205.0 * math.exp(-t * 19.0) + 235.0
        phase_knock += 2.0 * math.pi * f_knock / SR
        knock = math.sin(phase_knock) * atk * math.exp(-t * 15.0) * 0.21

        # 3. Soft damped descending two-tone low-marimba cue (D4 -> G3)
        t1 = t - 0.01
        if t1 >= 0.0:
            atk1 = 0.5 * (1.0 - math.cos(math.pi * min(1.0, t1 / 0.010)))
            e1 = atk1 * math.exp(-t1 * 12.0)
            phase_cue1 += 2.0 * math.pi * 293.66 / SR
            cue1 = (
                math.sin(phase_cue1)
                + 0.16 * math.sin(2.0 * phase_cue1) * math.exp(-t1 * 18.0)
            ) * e1 * 0.14
        else:
            cue1 = 0.0

        t2 = t - 0.09
        if t2 >= 0.0:
            atk2 = 0.5 * (1.0 - math.cos(math.pi * min(1.0, t2 / 0.012)))
            e2 = atk2 * math.exp(-t2 * 7.5)
            phase_cue2 += 2.0 * math.pi * 196.00 / SR
            cue2 = (
                math.sin(phase_cue2)
                + 0.14 * math.sin(2.0 * phase_cue2) * math.exp(-t2 * 15.0)
            ) * e2 * 0.17
        else:
            cue2 = 0.0

        # 4. Gentle 3-pole low-passed air puff (<600Hz, zero high-frequency hiss)
        white = random.uniform(-1.0, 1.0)
        alpha = 0.11 * math.exp(-t * 5.0) + 0.035
        lp1 += alpha * (white - lp1)
        lp2 += alpha * (lp1 - lp2)
        lp3 += alpha * (lp2 - lp3)
        puff_atk = 0.5 * (1.0 - math.cos(math.pi * min(1.0, t / 0.018)))
        puff = lp3 * puff_atk * math.exp(-t * 8.5) * 0.45

        out[i] = (thud + knock + cue1 + cue2 + puff) * fade

    write_wav("sfx_crash.wav", out)


def make_bgm_island():
    """
    Warm, upbeat 16-second seamless loop: gentle island ocean surf +
    sunny acoustic marimba & warm pad progression (C - Am - F - G7).
    """
    random.seed(2026)
    bpm = 120.0
    beat = 60.0 / bpm  # 0.5s per beat
    bars = 8
    beats_per_bar = 4
    dur = bars * beats_per_bar * beat  # 16.0s exact seamless loop
    n = int(dur * SR)
    out = [0.0] * n

    # 1. Gentle ocean breeze / surf bed (band-limited pink-ish noise with slow wave LFO)
    lp1 = 0.0
    lp2 = 0.0
    for i in range(n):
        t = i / SR
        w = random.uniform(-1.0, 1.0)
        lp1 += 0.08 * (w - lp1)
        lp2 += 0.015 * (lp1 - lp2)
        wave_lfo = 0.55 + 0.45 * math.sin(2 * math.pi * (t / 8.0))
        out[i] += (lp1 - lp2 * 0.6) * 0.14 * wave_lfo

    # 2. Warm airy pad chords (seamless sinusoidal wrap: frequencies quantized to 1/dur multiples?
    # Close enough with gentle per-bar envelopes that start/end near zero on loop boundaries!)
    chords = [
        [261.63, 329.63, 392.00],  # C
        [261.63, 329.63, 392.00],  # C
        [220.00, 261.63, 329.63],  # Am
        [220.00, 261.63, 329.63],  # Am
        [174.61, 220.00, 261.63],  # F
        [196.00, 246.94, 293.66],  # G
        [261.63, 329.63, 392.00],  # C
        [196.00, 246.94, 349.23],  # G7
    ]
    bar_dur = beats_per_bar * beat
    for b_idx, freqs in enumerate(chords):
        start_i = int(b_idx * bar_dur * SR)
        bar_n = int(bar_dur * SR)
        for j in range(bar_n):
            t = j / SR
            env = math.sin(math.pi * (t / bar_dur)) ** 0.7
            val = sum(math.sin(2 * math.pi * f * t) for f in freqs) / len(freqs)
            idx = (start_i + j) % n
            out[idx] += val * 0.085 * env

    # 3. Playful tropical marimba arpeggio pattern
    patterns = [
        [523.25, 659.25, 783.99, 659.25, 1046.5, 783.99, 659.25, 783.99],  # C
        [523.25, 783.99, 659.25, 587.33, 523.25, 659.25, 783.99, 880.00],  # C
        [440.00, 523.25, 659.25, 523.25, 880.00, 659.25, 523.25, 659.25],  # Am
        [440.00, 659.25, 523.25, 493.88, 440.00, 523.25, 659.25, 783.99],  # Am
        [349.23, 440.00, 523.25, 659.25, 698.46, 523.25, 440.00, 523.25],  # F
        [392.00, 493.88, 587.33, 659.25, 783.99, 587.33, 493.88, 587.33],  # G
        [523.25, 659.25, 783.99, 1046.5, 880.00, 783.99, 659.25, 587.33],  # C
        [392.00, 493.88, 587.33, 698.46, 659.25, 587.33, 493.88, 440.00],  # G7
    ]
    eighth = beat / 2.0
    for b_idx, pat in enumerate(patterns):
        for step, freq in enumerate(pat):
            # Subtle syncopated dynamics
            vel = 0.22 if step % 2 == 0 else 0.14
            if step == 4:
                vel = 0.25
            note = tone_marimba(freq, 0.34, vel)
            offset = b_idx * bar_dur + step * eighth
            start_i = int(offset * SR)
            for k, v in enumerate(note):
                out[(start_i + k) % n] += v

    # 4. Warm soft bass pulse on beats 1 and 3
    bass_roots = [130.81, 130.81, 110.00, 110.00, 87.31, 98.00, 130.81, 98.00]
    for b_idx, root in enumerate(bass_roots):
        for beat_off in (0.0, 2.0, 3.5):
            vel = 0.22 if beat_off != 3.5 else 0.13
            note = tone_marimba(root, 0.48, vel)
            offset = b_idx * bar_dur + beat_off * beat
            start_i = int(offset * SR)
            for k, v in enumerate(note):
                out[(start_i + k) % n] += v

    wav_path = write_wav("bgm_island.wav", out)
    # Convert BGM to compact AAC .m4a using macOS afconvert so package stays super small
    if shutil.which("afconvert"):
        m4a_path = os.path.join(OUT_DIR, "bgm_island.m4a")
        subprocess.run(
            ["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", wav_path, m4a_path],
            check=True,
        )
        os.remove(wav_path)
        print(f"Generated compact BGM: {m4a_path} ({os.path.getsize(m4a_path)} bytes)")
    else:
        print(f"Generated WAV BGM: {wav_path} ({os.path.getsize(wav_path)} bytes)")


def main():
    make_sfx_select()
    make_sfx_ui()
    make_sfx_snap()
    make_sfx_land()
    make_sfx_rainbow()
    make_sfx_warning()
    make_sfx_fuel()
    make_sfx_lost()
    make_sfx_crash()
    make_bgm_island()
    total = 0
    for fn in sorted(os.listdir(OUT_DIR)):
        p = os.path.join(OUT_DIR, fn)
        sz = os.path.getsize(p)
        total += sz
        print(f"  {fn:20s} {sz:8d} bytes")
    print(f"Total audio assets: {total / 1024:.1f} KB")


if __name__ == "__main__":
    main()
