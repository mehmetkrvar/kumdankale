'use strict';

/**
 * Procedural WAV sound synthesizer for "Kalip Ustasi: Kumdan Kale".
 * Dependency-free Node.js script (built-in fs & path only).
 * Generates 7 child-friendly 16-bit PCM mono WAV files at 22050 Hz in assets/sounds/.
 */

const fs = require('fs');
const path = require('path');

const SAMPLE_RATE = 22050;
const NUM_CHANNELS = 1;
const BITS_PER_SAMPLE = 16;
const TARGET_PEAK_DB = -3; // Peak amplitude ~ -3 dBFS (~0.708 full scale)
const MAX_FILE_BYTES = 70 * 1024;
const OUTPUT_DIR = path.resolve(__dirname, '..', 'assets', 'sounds');

const TWO_PI = Math.PI * 2;

/** Deterministic PRNG (Mulberry32) yielding numbers in [-1, 1]. */
function createRng(seed) {
  let state = seed >>> 0;
  return function nextSample() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return u * 2 - 1;
  };
}

/** Smooth ADSR envelope value in [0, 1] at time t (seconds). */
function adsr(t, totalDur, attack, decay, sustain, release) {
  if (t < 0 || t > totalDur) return 0;
  const releaseStart = Math.max(attack + decay, totalDur - release);
  if (t < attack) {
    // Raised-cosine attack avoids sharp slope discontinuity
    return attack > 0 ? 0.5 - 0.5 * Math.cos((Math.PI * t) / attack) : 1;
  }
  if (t < attack + decay) {
    const p = decay > 0 ? (t - attack) / decay : 1;
    return 1 - (1 - sustain) * (1 - Math.exp(-4.5 * p)) / (1 - Math.exp(-4.5));
  }
  if (t < releaseStart) {
    return sustain;
  }
  const rp = release > 0 ? (t - releaseStart) / release : 1;
  const clamped = Math.min(1, Math.max(0, rp));
  return sustain * 0.5 * (1 + Math.cos(Math.PI * clamped));
}

/** Biquad band-pass filter (constant skirt / peak gain normalized) on a Float64Array. */
function biquadBandPass(input, centerHz, q) {
  const out = new Float64Array(input.length);
  const w0 = (TWO_PI * centerHz) / SAMPLE_RATE;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);

  const b0 = alpha;
  const b1 = 0;
  const b2 = -alpha;
  const a0 = 1 + alpha;
  const a1 = -2 * cosW0;
  const a2 = 1 - alpha;

  const nb0 = b0 / a0;
  const nb1 = b1 / a0;
  const nb2 = b2 / a0;
  const na1 = a1 / a0;
  const na2 = a2 / a0;

  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;

  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

/** 2-pole Butterworth low-pass filter to keep tones warm and never harsh. */
function biquadLowPass(input, cutoffHz) {
  const out = new Float64Array(input.length);
  const clampedCutoff = Math.min(cutoffHz, SAMPLE_RATE * 0.45);
  const w0 = (TWO_PI * clampedCutoff) / SAMPLE_RATE;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / Math.SQRT2;

  const b0 = (1 - cosW0) / 2;
  const b1 = 1 - cosW0;
  const b2 = (1 - cosW0) / 2;
  const a0 = 1 + alpha;
  const a1 = -2 * cosW0;
  const a2 = 1 - alpha;

  const nb0 = b0 / a0;
  const nb1 = b1 / a0;
  const nb2 = b2 / a0;
  const na1 = a1 / a0;
  const na2 = a2 / a0;

  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;

  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

/** Remove DC bias, apply short Hann edge fades, and normalize peak to TARGET_PEAK_DB. */
function finalizeBuffer(samples, fadeInMs = 3, fadeOutMs = 6) {
  const n = samples.length;
  const out = new Float64Array(n);

  // DC offset removal
  let mean = 0;
  for (let i = 0; i < n; i++) mean += samples[i];
  mean /= n || 1;
  for (let i = 0; i < n; i++) out[i] = samples[i] - mean;

  // Raised-cosine fade-in / fade-out to prevent any start/end clicks
  const fadeInSamples = Math.min(n, Math.max(1, Math.round((fadeInMs / 1000) * SAMPLE_RATE)));
  const fadeOutSamples = Math.min(n, Math.max(1, Math.round((fadeOutMs / 1000) * SAMPLE_RATE)));

  for (let i = 0; i < fadeInSamples; i++) {
    const w = 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeInSamples);
    out[i] *= w;
  }
  for (let i = 0; i < fadeOutSamples; i++) {
    const idx = n - 1 - i;
    const w = 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeOutSamples);
    out[idx] *= w;
  }

  // Peak normalization to TARGET_PEAK_DB
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(out[i]);
    if (a > peak) peak = a;
  }
  const targetPeak = Math.pow(10, TARGET_PEAK_DB / 20);
  if (peak > 1e-9) {
    const gain = targetPeak / peak;
    for (let i = 0; i < n; i++) {
      out[i] *= gain;
    }
  }

  return out;
}

/** Encode normalized Float64Array [-1, 1] as 16-bit PCM mono WAV Buffer. */
function encodeWav(samples) {
  const numSamples = samples.length;
  const bytesPerSample = BITS_PER_SAMPLE / 8;
  const dataByteLength = numSamples * NUM_CHANNELS * bytesPerSample;
  const buffer = Buffer.alloc(44 + dataByteLength);

  // RIFF header
  buffer.write('RIFF', 0, 4, 'ascii');
  buffer.writeUInt32LE(36 + dataByteLength, 4);
  buffer.write('WAVE', 8, 4, 'ascii');

  // fmt subchunk
  buffer.write('fmt ', 12, 4, 'ascii');
  buffer.writeUInt32LE(16, 16); // PCM subchunk size
  buffer.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  buffer.writeUInt16LE(NUM_CHANNELS, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * NUM_CHANNELS * bytesPerSample, 28); // ByteRate
  buffer.writeUInt16LE(NUM_CHANNELS * bytesPerSample, 32); // BlockAlign
  buffer.writeUInt16LE(BITS_PER_SAMPLE, 34);

  // data subchunk
  buffer.write('data', 36, 4, 'ascii');
  buffer.writeUInt32LE(dataByteLength, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const pcm = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    buffer.writeInt16LE(Math.max(-32768, Math.min(32767, pcm)), offset);
    offset += 2;
  }

  return buffer;
}

/* ───────────────────────── Individual Sound Synthesizers ───────────────────────── */

/** 1. pickup.wav (~90ms): short rising soft blip when lifting a plastic mold. */
function synthPickup() {
  const dur = 0.09;
  const n = Math.round(dur * SAMPLE_RATE);
  const buf = new Float64Array(n);
  const rng = createRng(101);

  const rawNoise = new Float64Array(n);
  for (let i = 0; i < n; i++) rawNoise[i] = rng();
  const softTap = biquadBandPass(rawNoise, 1400, 1.4);

  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const p = t / dur;
    // Gentle exponential glide upward: 420 Hz -> 820 Hz
    const freq = 420 * Math.pow(820 / 420, 1 - Math.exp(-3.4 * p));
    phase += (TWO_PI * freq) / SAMPLE_RATE;

    const env = adsr(t, dur, 0.005, 0.035, 0.45, 0.045);
    const tone =
      Math.sin(phase) +
      0.22 * Math.exp(-t * 36) * Math.sin(phase * 2) +
      0.06 * Math.exp(-t * 65) * Math.sin(phase * 3);

    const tapEnv = Math.exp(-t * 160);
    buf[i] = tone * env + 0.09 * softTap[i] * tapEnv;
  }

  return finalizeBuffer(biquadLowPass(buf, 5200), 2, 6);
}

/** 2. rotate.wav (~130ms): quick playful swish + rounded plastic click. */
function synthRotate() {
  const dur = 0.13;
  const n = Math.round(dur * SAMPLE_RATE);
  const buf = new Float64Array(n);
  const rng = createRng(202);

  // Sweeping resonant band-pass swish (900 Hz -> 2600 Hz)
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  let clickPhase = 0;
  let chirpPhase = 0;

  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const p = t / dur;

    // Time-varying biquad bandpass for airy rotation swish
    const swishCenter = 900 + 1700 * Math.pow(p, 0.85);
    const w0 = (TWO_PI * swishCenter) / SAMPLE_RATE;
    const cosW0 = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * 2.2);
    const a0 = 1 + alpha;
    const x0 = rng();
    const y0 = (alpha * x0 - alpha * x2 + 2 * cosW0 * y1 - (1 - alpha) * y2) / a0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;

    const swishEnv = adsr(t, 0.105, 0.022, 0.028, 0.4, 0.05);
    let sample = 0.42 * y0 * swishEnv;

    // Playful soft chirp-click near the end of the turn (starting at 38ms)
    const ct = t - 0.038;
    if (ct >= 0 && ct <= 0.085) {
      const clickFreq = 1040 - 380 * Math.min(1, ct / 0.045);
      clickPhase += (TWO_PI * clickFreq) / SAMPLE_RATE;
      const chirpFreq = 1560 * Math.exp(-ct * 6);
      chirpPhase += (TWO_PI * chirpFreq) / SAMPLE_RATE;

      const clickEnv = adsr(ct, 0.085, 0.003, 0.028, 0.25, 0.045);
      const clickTone =
        0.85 * Math.sin(clickPhase) +
        0.25 * Math.exp(-ct * 60) * Math.sin(chirpPhase);
      sample += clickTone * clickEnv;
    }

    buf[i] = sample;
  }

  return finalizeBuffer(biquadLowPass(buf, 5500), 3, 8);
}

/** 3. snap.wav (~160ms): satisfying plastic two-tone click when a mold locks in. */
function synthSnap() {
  const dur = 0.16;
  const n = Math.round(dur * SAMPLE_RATE);
  const buf = new Float64Array(n);
  const rng = createRng(303);

  const rawNoise = new Float64Array(n);
  for (let i = 0; i < n; i++) rawNoise[i] = rng();
  const plasticClick = biquadBandPass(rawNoise, 2300, 2.0);

  let phase1 = 0;
  let phase2 = 0;

  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    let sample = 0;

    // Tone 1 (0..62ms): lower woody plastic knock ("ka-")
    if (t <= 0.062) {
      const f1 = 520 - 110 * Math.min(1, t / 0.03);
      phase1 += (TWO_PI * f1) / SAMPLE_RATE;
      const env1 = adsr(t, 0.062, 0.0025, 0.025, 0.22, 0.03);
      sample += (Math.sin(phase1) + 0.24 * Math.exp(-t * 55) * Math.sin(phase1 * 2)) * env1 * 0.72;
      sample += 0.22 * plasticClick[i] * Math.exp(-t * 190);
    }

    // Tone 2 (48..158ms): brighter confirming plastic snap ("-clack!")
    const t2 = t - 0.048;
    if (t2 >= 0 && t2 <= 0.11) {
      const f2 = 660 + 220 * (1 - Math.exp(-t2 * 70));
      phase2 += (TWO_PI * f2) / SAMPLE_RATE;
      const env2 = adsr(t2, 0.11, 0.0025, 0.04, 0.28, 0.06);
      const body2 =
        Math.sin(phase2) +
        0.26 * Math.exp(-t2 * 40) * Math.sin(phase2 * 2) +
        0.08 * Math.exp(-t2 * 85) * Math.sin(phase2 * 3);
      sample += body2 * env2;
      sample += 0.16 * plasticClick[i] * Math.exp(-t2 * 220);
    }

    buf[i] = sample;
  }

  return finalizeBuffer(biquadLowPass(buf, 5800), 2, 8);
}

/** 4. pop.wav (~380ms): bubbly mold-release pop + short filtered sand "shhh" noise tail. */
function synthPop() {
  const dur = 0.38;
  const n = Math.round(dur * SAMPLE_RATE);
  const popBuf = new Float64Array(n);
  const rng = createRng(404);

  // Build seeded sand noise with two soft band-passed textures (fine grain + body)
  const rawNoise = new Float64Array(n);
  for (let i = 0; i < n; i++) rawNoise[i] = rng();
  const sandHigh = biquadBandPass(rawNoise, 2900, 0.95);
  const sandMid = biquadBandPass(rawNoise, 1500, 1.25);

  // Slow grain flutter modulation for realistic settling sand
  const rawMod = new Float64Array(n);
  for (let i = 0; i < n; i++) rawMod[i] = rng();
  const grainMod = biquadLowPass(rawMod, 48);

  let popPhase = 0;
  let sparklePhase = 0;

  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    let sample = 0;

    // Bubbly upward vacuum pop (0..125ms)
    if (t <= 0.125) {
      const freq = 230 * Math.pow(940 / 230, 1 - Math.exp(-t / 0.022));
      popPhase += (TWO_PI * freq) / SAMPLE_RATE;
      const env = adsr(t, 0.125, 0.004, 0.045, 0.32, 0.065);
      const bubble =
        Math.sin(popPhase) +
        0.16 * Math.exp(-t * 28) * Math.sin(popPhase * 2);
      sample += bubble * env;
    }

    // Little bright resonant "bloop" crest (28..110ms)
    const st = t - 0.028;
    if (st >= 0 && st <= 0.082) {
      sparklePhase += (TWO_PI * 1340) / SAMPLE_RATE;
      const sEnv = adsr(st, 0.082, 0.006, 0.025, 0.2, 0.045);
      sample += 0.18 * Math.sin(sparklePhase) * sEnv;
    }

    // Soft filtered sand "shhh" settling tail (45..375ms)
    const nt = t - 0.045;
    if (nt >= 0 && nt <= 0.33) {
      const sandEnv = adsr(nt, 0.33, 0.032, 0.09, 0.42, 0.19);
      const shimmer = 0.82 + 0.36 * grainMod[i];
      const sandGrain = (0.58 * sandHigh[i] + 0.42 * sandMid[i]) * shimmer;
      sample += 0.42 * sandGrain * sandEnv;
    }

    popBuf[i] = sample;
  }

  return finalizeBuffer(biquadLowPass(popBuf, 5200), 2, 12);
}

/** 5. wobble.wav (~550ms): playful comic boing with vibrato sliding down. */
function synthWobble() {
  const dur = 0.55;
  const n = Math.round(dur * SAMPLE_RATE);
  const buf = new Float64Array(n);

  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const p = t / dur;

    // Quick initial rubbery upward flick, then comic downward slide 380 Hz -> 160 Hz
    const basePitch = 385 * Math.pow(160 / 385, Math.pow(p, 0.85));
    const flick = 1 + 0.16 * Math.exp(-t * 55) * Math.sin(TWO_PI * 18 * t);

    // Bouncy vibrato (~13.5 Hz, depth ±17%, gently settling near end)
    const vibDepth = 0.17 * (1 - 0.35 * p);
    const vib = 1 + vibDepth * Math.sin(TWO_PI * 13.5 * t);

    const freq = basePitch * flick * vib;
    phase += (TWO_PI * freq) / SAMPLE_RATE;

    // Gentle amplitude tremolo coupled to the spring wobble
    const trem = 0.84 + 0.16 * Math.sin(TWO_PI * 13.5 * t + 0.6);
    const env = adsr(t, dur, 0.008, 0.09, 0.68, 0.18);

    // Warm elastic rubber tone (no harsh upper harmonics)
    const tone =
      Math.sin(phase) +
      0.34 * (0.65 + 0.35 * Math.exp(-t * 4)) * Math.sin(phase * 2) +
      0.1 * Math.exp(-t * 10) * Math.sin(phase * 3);

    buf[i] = tone * env * trem;
  }

  return finalizeBuffer(biquadLowPass(buf, 2800), 4, 16);
}

/** 6. win.wav (~1.3s): cheerful ascending arpeggio C5-E5-G5-C6 with bell/sparkle overtones. */
function synthWin() {
  const dur = 1.3;
  const n = Math.round(dur * SAMPLE_RATE);
  const buf = new Float64Array(n);

  // Notes: [startSec, durSec, freqHz, amp, hasVibrato]
  const notes = [
    [0.0, 0.42, 523.25, 0.72, false], // C5
    [0.14, 0.44, 659.25, 0.76, false], // E5
    [0.28, 0.48, 783.99, 0.82, false], // G5
    [0.44, 0.84, 1046.5, 0.95, true], // C6 (joyful landing)
    // Warm supporting harmony bloom on the landing chord
    [0.44, 0.72, 659.25, 0.24, false], // E5 soft bloom
    [0.44, 0.76, 783.99, 0.24, false], // G5 soft bloom
    // Twinkling glockenspiel sparkle notes
    [0.58, 0.46, 1567.98, 0.18, false], // G6 sparkle
    [0.72, 0.54, 2093.0, 0.15, false], // C7 sparkle
  ];

  for (const [start, noteDur, freq, amp, hasVibrato] of notes) {
    const startIdx = Math.round(start * SAMPLE_RATE);
    const len = Math.min(n - startIdx, Math.round(noteDur * SAMPLE_RATE));
    let phase = 0;

    for (let j = 0; j < len; j++) {
      const lt = j / SAMPLE_RATE;
      const vib = hasVibrato ? 1 + 0.004 * Math.sin(TWO_PI * 5.6 * lt) * Math.min(1, lt * 3) : 1;
      phase += (TWO_PI * freq * vib) / SAMPLE_RATE;

      const env = adsr(lt, noteDur, 0.006, noteDur * 0.32, 0.42, noteDur * 0.55);
      // Warm celesta/bell partials + subtle mallet shimmer
      const tone =
        Math.sin(phase) +
        0.26 * Math.exp(-lt * 8.5) * Math.sin(phase * 2) +
        0.09 * Math.exp(-lt * 16) * Math.sin(phase * 3) +
        0.04 * Math.exp(-lt * 32) * Math.sin(phase * 2.756);

      buf[startIdx + j] += tone * env * amp;
    }
  }

  return finalizeBuffer(biquadLowPass(buf, 6800), 4, 24);
}

/** 7. tap.wav (~60ms): soft UI tick for icon buttons. */
function synthTap() {
  const dur = 0.06;
  const n = Math.round(dur * SAMPLE_RATE);
  const buf = new Float64Array(n);

  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 720 - 180 * Math.min(1, t / 0.035);
    phase += (TWO_PI * freq) / SAMPLE_RATE;

    const env = adsr(t, dur, 0.0025, 0.02, 0.2, 0.032);
    const tone = Math.sin(phase) + 0.16 * Math.exp(-t * 95) * Math.sin(phase * 2);
    buf[i] = tone * env;
  }

  return finalizeBuffer(biquadLowPass(buf, 4200), 2, 5);
}

/* ───────────────────────── Verification & Main Runner ───────────────────────── */

function verifyWavFile(filePath, expectedSampleCount) {
  const data = fs.readFileSync(filePath);
  if (data.length < 44) {
    throw new Error(`WAV file too small (${data.length} bytes): ${filePath}`);
  }
  if (data.length >= MAX_FILE_BYTES) {
    throw new Error(`WAV file exceeds 70 KB limit (${data.length} bytes): ${filePath}`);
  }

  const riff = data.toString('ascii', 0, 4);
  const chunkSize = data.readUInt32LE(4);
  const wave = data.toString('ascii', 8, 12);
  const fmt = data.toString('ascii', 12, 16);
  const fmtSize = data.readUInt32LE(16);
  const audioFormat = data.readUInt16LE(20);
  const channels = data.readUInt16LE(22);
  const sampleRate = data.readUInt32LE(24);
  const bitsPerSample = data.readUInt16LE(34);
  const dataId = data.toString('ascii', 36, 40);
  const dataSize = data.readUInt32LE(40);

  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error(`Invalid RIFF/WAVE magic in ${filePath}: ${riff}/${wave}`);
  }
  if (fmt !== 'fmt ' || fmtSize !== 16 || audioFormat !== 1) {
    throw new Error(`Invalid PCM fmt chunk in ${filePath}`);
  }
  if (channels !== NUM_CHANNELS || sampleRate !== SAMPLE_RATE || bitsPerSample !== BITS_PER_SAMPLE) {
    throw new Error(`Unexpected WAV params in ${filePath}: ch=${channels} sr=${sampleRate} bits=${bitsPerSample}`);
  }
  if (dataId !== 'data' || chunkSize !== data.length - 8 || dataSize !== data.length - 44) {
    throw new Error(`Corrupt chunk sizes in ${filePath}: len=${data.length} chunk=${chunkSize} data=${dataSize}`);
  }
  if (dataSize !== expectedSampleCount * 2) {
    throw new Error(`Sample count mismatch in ${filePath}: expected ${expectedSampleCount * 2} bytes, got ${dataSize}`);
  }

  // Measure actual peak dBFS in the written 16-bit PCM data
  let maxAbs = 0;
  for (let off = 44; off < data.length; off += 2) {
    const v = Math.abs(data.readInt16LE(off));
    if (v > maxAbs) maxAbs = v;
  }
  const peakDb = maxAbs > 0 ? 20 * Math.log10(maxAbs / 32768) : -Infinity;

  return {
    bytes: data.length,
    durationMs: Math.round((expectedSampleCount / SAMPLE_RATE) * 1000),
    peakDb: peakDb.toFixed(1),
  };
}

function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const specs = [
    { name: 'pickup.wav', synth: synthPickup },
    { name: 'rotate.wav', synth: synthRotate },
    { name: 'snap.wav', synth: synthSnap },
    { name: 'pop.wav', synth: synthPop },
    { name: 'wobble.wav', synth: synthWobble },
    { name: 'win.wav', synth: synthWin },
    { name: 'tap.wav', synth: synthTap },
  ];

  const rows = [];
  let totalBytes = 0;

  for (const { name, synth } of specs) {
    const samples = synth();
    const wavBuffer = encodeWav(samples);
    const outPath = path.join(OUTPUT_DIR, name);
    fs.writeFileSync(outPath, wavBuffer);

    const info = verifyWavFile(outPath, samples.length);
    totalBytes += info.bytes;
    rows.push({
      file: `assets/sounds/${name}`,
      bytes: info.bytes,
      durationMs: info.durationMs,
      peakDb: `${info.peakDb} dBFS`,
      header: 'RIFF/WAVE PCM16 OK',
    });
  }

  console.log('\nGenerated procedural WAV assets (22050 Hz, 16-bit PCM mono):\n');
  console.log(
    `${'File'.padEnd(28)} ${'Bytes'.padStart(8)} ${'Duration'.padStart(10)} ${'Peak'.padStart(12)}  Status`,
  );
  console.log('-'.repeat(80));
  for (const r of rows) {
    console.log(
      `${r.file.padEnd(28)} ${String(r.bytes).padStart(8)} ${`${r.durationMs} ms`.padStart(10)} ${r.peakDb.padStart(12)}  ${r.header}`,
    );
  }
  console.log('-'.repeat(80));
  console.log(`${'TOTAL'.padEnd(28)} ${String(totalBytes).padStart(8)} bytes (${(totalBytes / 1024).toFixed(1)} KB)\n`);
}

main();
