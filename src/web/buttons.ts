// All rights reserved, not under the AGPL: see ASSETS.md.
import { Mix, filter, random, type Shape } from "./sfx";

/**
 * The game's generic bank of map buttons: the presses, latches, levers and console chirps a ZE map plays as its buttons
 * are used. A map picks the ones it plays (`Theme.buttons`) by name, so any map can use any of them, the way a Source
 * map names a sound. Every one is an original placeholder modelled on a button sound of the same name: its timing,
 * pitches and loudness over time were measured, nothing of the recording is kept.
 */

type Wave = "sine" | "triangle" | "square" | "saw";

type Held = {
  wave?: Wave;
  /** The frequency it glides to, in a straight line, by its end. */
  to?: number;
  attack?: number;
  release?: number;
  /** Its time to 1/e, if it dies away as it is held. */
  decay?: number;
  /** Wobbles in its pitch, each as [times a second, how far as a share of the pitch]. */
  vibrato?: [rate: number, depth: number][];
  /** How loud it is `t` seconds in, on top of the rest. */
  swell?: (t: number) => number;
  /** The highest harmonic kept, in Hz. */
  top?: number;
};

/** A tone held `length` seconds from `at`, sharp at its edges (`attack`, `release`) as a panel speaker's. */
function hold(m: Mix, at: number, length: number, frequency: number, level: number, o: Held = {}) {
  const { wave = "sine", to = frequency, attack = 0.002, release = 0.004, decay = Infinity, vibrato = [], swell = () => 1, top = 8000 } = o;
  const start = Math.floor(at * m.rate);
  const n = Math.min(m.out.length - start, Math.floor(length * m.rate));
  const limit = Math.min(top, m.rate / 2.2);
  let phase = m.rnd() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const t = i / m.rate;
    let f = frequency + (to - frequency) * (t / length);
    for (const [rate, depth] of vibrato) f *= 1 + depth * Math.sin(2 * Math.PI * rate * t);
    phase += (2 * Math.PI * f) / m.rate;
    let v = 0;
    if (wave === "sine") v = Math.sin(phase);
    else
      for (let k = 1; k * f < limit; k += wave === "saw" ? 1 : 2)
        v += (wave === "triangle" ? ((k - 1) / 2) % 2 ? -1 / (k * k) : 1 / (k * k) : 1 / k) * Math.sin(k * phase);
    m.out[start + i]! += level * v * Math.min(1, t / attack, (length - t) / release) * Math.exp(-t / decay) * swell(t);
  }
}

/** Noise held `length` seconds from `at`, filtered as `shape` says. */
function hiss(m: Mix, at: number, length: number, level: number, shape: Shape, frequency: number, q = 0.707, attack = 0.002, release = 0.01, swell: (t: number) => number = () => 1) {
  const start = Math.floor(at * m.rate);
  const n = Math.min(m.out.length - start, Math.floor(length * m.rate));
  if (n <= 0) return;
  const x = filter(new Float32Array(n).map(() => m.rnd() * 2 - 1), m.rate, shape, frequency, q);
  for (let i = 0; i < n; i++) {
    const t = i / m.rate;
    m.out[start + i]! += level * x[i]! * Math.min(1, t / attack, (length - t) / release) * swell(t);
  }
}

/** Something struck: partials, each [Hz, share of `level`], dying away together by `decay`. */
function ring(m: Mix, at: number, decay: number, level: number, partials: [frequency: number, share: number][]) {
  for (const [frequency, share] of partials) m.tone(at, decay, level * share, frequency);
}

/** A contact's tick: a click of noise above `frequency`. */
function tick(m: Mix, at: number, level: number, frequency = 6000) {
  m.noise(at, 0.0015, level, "highpass", frequency);
}

/** Parts made apart from the rest and filtered as `shape` says, then laid in. */
function apart(m: Mix, parts: (sub: Mix) => void, shape: Shape, frequency: number, q = 0.707, level = 1) {
  const sub = new Mix(m.rate, m.out.length / m.rate, m.rnd);
  parts(sub);
  filter(sub.out, m.rate, shape, frequency, q);
  for (let i = 0; i < m.out.length; i++) m.out[i]! += level * sub.out[i]!;
}

/** A small motor running: a low saw and its rumble, `level` loud, from `at` for `length` seconds, dying out at the end. */
function motor(m: Mix, at: number, length: number, frequency: number, level: number, release: number) {
  hold(m, at, length, frequency, level, { wave: "saw", top: 450, vibrato: [[3, 0.05], [9, 0.02]], attack: 0.03, release });
  hiss(m, at, length, level * 2.5, "lowpass", frequency * 1.6, 1.2, 0.03, release);
}

/** Every button: how many seconds it is, and its parts. */
const BUTTONS = {
  /** A short soft beep that dips and comes back. */
  blip1: [0.11, (m) => {
    hold(m, 0, 0.008, 850, 0.4, { release: 0.003 });
    hold(m, 0.004, 0.105, 535, 0.8, { attack: 0.003, release: 0.008, swell: (t) => 1 - 0.75 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.02) / 0.075))) ** 2 });
  }],
  /** A switch thrown on, and the mains hum of what it powers, held about a second and dying. */
  button1: [1.08, (m) => {
    tick(m, 0, 0.6, 4000);
    m.noise(0, 0.004, 0.35, "bandpass", 5000, 2);
    for (const [frequency, level] of [[118, 0.6], [236, 0.24], [354, 0.03], [958, 0.04], [1078, 0.03]] as const) hold(m, 0.012, 1.06, frequency, level, { attack: 0.03, release: 0.26 });
  }],
  /** Denied: two quick notes up, a coarse buzzer twice, then three high pips. */
  button2: [0.7, (m) => {
    for (const [at, length, frequency] of [[0, 0.045, 861], [0.05, 0.022, 866], [0.075, 0.045, 1049]] as const) {
      hold(m, at, length, frequency, 0.5, { wave: "triangle" });
      hold(m, at, length, 1501, 0.12);
    }
    hold(m, 0.12, 0.29, 423, 0.18, { wave: "saw", top: 6000 });
    for (const at of [0.12, 0.25]) {
      hold(m, at, 0.11, 423, 0.45, { wave: "saw", top: 6000, decay: 0.07 });
      hold(m, at, 0.11, 2277, 0.1, { decay: 0.06 });
      hold(m, at, 0.11, 2783, 0.1, { decay: 0.06 });
      m.noise(at, 0.03, 0.15, "bandpass", 2000, 1);
    }
    for (const at of [0.425, 0.525, 0.625]) hold(m, at, 0.07, 1950, 0.4, { wave: "square", top: 6000, decay: 0.025 });
  }],
  /** Four quick notes going up, the last two the same. */
  button3: [0.21, (m) => {
    for (const [at, length, frequency] of [[0, 0.03, 866], [0.04, 0.03, 1055], [0.09, 0.04, 1800], [0.15, 0.05, 1800]] as const) hold(m, at, length, frequency, 0.5, { wave: "triangle", top: 6000 });
    m.tone(0.15, 0.004, 0.15, 2750);
  }],
  /** A heavy switch: its latch rattles, knocks, and comes home with a clunk that rings. */
  button4: [0.99, (m) => {
    for (let k = 0; k < 6; k++) {
      const at = 0.005 + k * 0.025 + 0.008 * m.rnd();
      m.noise(at, 0.003, 0.6, "bandpass", 9000 + 1500 * m.rnd(), 1.5);
      m.tone(at, 0.01, 0.1, 500 + 250 * m.rnd());
    }
    m.noise(0.075, 0.012, 0.8, "highpass", 8000);
    m.tone(0.175, 0.03, 0.4, 120, 60, 0.02);
    ring(m, 0.18, 0.04, 0.28, [[689, 1], [355, 0.8], [818, 0.6], [1679, 0.4]]);
    m.tone(0.48, 0.05, 0.35, 140, 70, 0.03);
    m.noise(0.48, 0.01, 0.5, "highpass", 1500);
    ring(m, 0.48, 0.12, 0.6, [[398, 1], [721, 0.9], [979, 0.6], [1378, 0.5], [1588, 0.3]]);
    ring(m, 0.55, 0.2, 0.1, [[279, 1], [414, 0.7]]);
  }],
  /** A run of chirps three times over, two low notes, and a clatter. */
  button5: [1.05, (m) => {
    for (const at of [0, 0.15, 0.3]) {
      hold(m, at, 0.022, 1534, 0.5, { wave: "square", top: 4000 });
      hold(m, at, 0.022, 2675, 0.35);
      hold(m, at + 0.025, 0.022, 608, 0.12);
      hold(m, at + 0.05, 0.022, 559, 0.1);
      hold(m, at + 0.05, 0.022, 1017, 0.07);
      hold(m, at + 0.075, 0.025, 1932, 0.14);
      hold(m, at + 0.1, 0.025, 554, 0.14);
    }
    hold(m, 0.45, 0.055, 516, 0.8, { release: 0.01 });
    hold(m, 0.575, 0.06, 535, 0.8, { release: 0.01 });
    hold(m, 0.675, 0.03, 737, 0.4);
    hold(m, 0.7, 0.03, 506, 0.6);
    hiss(m, 0.72, 0.2, 0.25, "highpass", 2500, 0.7, 0.005, 0.15);
    m.tone(0.75, 0.06, 0.4, 120, 90, 0.04);
  }],
  /** Four high pips, each with a lower echo, then a low note and three falling after it. */
  button6: [0.57, (m) => {
    for (let k = 0; k < 4; k++) {
      const at = k * 0.075;
      hold(m, at, 0.022, 3070, 0.4, { wave: "square", top: 9000 });
      hold(m, at + 0.03, 0.035, 1105, 0.12, { wave: "triangle" });
      m.tone(at + 0.025, 0.02, 0.08, 199);
    }
    hold(m, 0.28, 0.06, 511, 0.9, { release: 0.02 });
    hold(m, 0.345, 0.035, 818, 0.6, { decay: 0.03 });
    hold(m, 0.37, 0.035, 645, 0.5, { decay: 0.03 });
    hold(m, 0.395, 0.035, 968, 0.4, { decay: 0.03 });
    ring(m, 0.42, 0.04, 0.25, [[183, 1], [263, 0.8]]);
  }],
  /** Denied: a clear high tone, then a harsh buzzer of tones that do not agree. */
  button8: [0.64, (m) => {
    m.noise(0, 0.003, 0.5, "highpass", 9000);
    hold(m, 0.002, 0.2, 3063, 0.35, { attack: 0.003 });
    for (const at of [0.075, 0.125]) tick(m, at, 0.15, 8000);
    for (const [frequency, share] of [[629, 1], [942, 0.6], [1394, 0.5], [1577, 0.55], [2067, 0.6]] as const)
      hold(m, 0.2, 0.438, frequency, 0.3 * share, { wave: "square", top: 7000, attack: 0.004, release: 0.006 });
  }],
  /** A knock, a falling chirp, a thunk, and two pairs of faint high pips. */
  button9: [0.274, (m) => {
    m.tone(0, 0.012, 0.6, 656, 560, 0.01);
    m.tone(0.005, 0.02, 0.3, 349);
    tick(m, 0, 0.3, 3000);
    hold(m, 0.04, 0.03, 4600, 0.15, { to: 1650 });
    m.tone(0.068, 0.02, 0.6, 479);
    m.tone(0.068, 0.015, 0.3, 414);
    m.tone(0.09, 0.02, 0.15, 543);
    for (const at of [0.13, 0.2]) {
      hold(m, at, 0.035, 7200, 0.12, { to: 6600 });
      hold(m, at + 0.04, 0.03, 10000, 0.07);
    }
  }],
  /** A coarse, gritty buzz. */
  button10: [0.19, (m) => {
    apart(m, (sub) => hold(sub, 0, 0.19, 66, 1, { wave: "saw", top: 2400, release: 0.005 }), "bandpass", 240, 1.5, 1.4);
    hiss(m, 0, 0.19, 0.3, "highpass", 4000, 0.707, 0.001, 0.005, (t) => 0.6 + 0.4 * Math.sin(2 * Math.PI * 66 * t) ** 8);
    m.noise(0, 0.012, 0.5, "lowpass", 700);
  }],
  /** A tick, a very high click, then two high beeps. */
  button14: [0.205, (m) => press14(m)],
  /** A tiny high tick. */
  button15: [0.022, (m) => {
    hold(m, 0, 0.022, 4850, 0.6, { decay: 0.008, attack: 0.0005, release: 0.002 });
    hold(m, 0, 0.022, 2430, 0.25, { decay: 0.006, attack: 0.0005, release: 0.002 });
    tick(m, 0, 0.4, 7000);
  }],
  /** A short high beep that wavers once. */
  button16: [0.056, (m) => {
    hold(m, 0, 0.056, 2840, 0.6, { swell: (t) => 1 - 0.45 * Math.exp(-(((t - 0.031) / 0.006) ** 2)) });
    tick(m, 0, 0.2, 5000);
  }],
  /** A hollow beep, bending up at its end. */
  button17: [0.081, (m) => {
    tick(m, 0, 0.3, 5000);
    hold(m, 0.008, 0.072, 1115, 0.6, { wave: "square", top: 6000, to: 1200, release: 0.008 });
  }],
  /** A click and a knock, then a held chord of four tones. */
  button18: [0.191, (m) => {
    m.noise(0, 0.002, 0.5, "bandpass", 2000, 1.5);
    m.tone(0, 0.005, 0.2, 2034);
    m.tone(0.01, 0.015, 0.3, 600, 480, 0.01);
    m.noise(0.02, 0.006, 0.8, "highpass", 9000);
    ring(m, 0.03, 0.025, 0.4, [[317, 1], [242, 0.8], [360, 0.6]]);
    m.noise(0.09, 0.006, 0.8, "highpass", 8000);
    for (const [frequency, share] of [[1400, 1], [1641, 1], [2368, 0.9], [2853, 0.8], [1162, 0.6], [1464, 0.6]] as const) hold(m, 0.1, 0.09, frequency, 0.15 * share, { attack: 0.004 });
    hiss(m, 0.1, 0.09, 0.12, "highpass", 4000);
  }],
  /** Clicks, two clusters of tones in turn, and a console's babble of quick notes. */
  button19: [0.683, (m) => {
    m.tone(0, 0.015, 0.4, 715);
    m.noise(0.025, 0.01, 0.5, "highpass", 2500);
    m.tone(0.03, 0.02, 0.3, 236, 166, 0.02);
    m.noise(0.1, 0.006, 0.5, "highpass", 12000);
    for (let k = 0; k < 4; k++)
      for (const frequency of k % 2 ? [4360, 4064, 3854, 3504] : [2045, 2341, 2540, 1975]) hold(m, 0.125 + 0.025 * k, 0.025, frequency, 0.12);
    for (let at = 0.225; at < 0.65; at += 0.025) hold(m, at, 0.026, 580 + 1050 * m.rnd(), 0.2 + 0.15 * m.rnd(), { wave: "triangle" });
    hiss(m, 0.225, 0.45, 0.04, "bandpass", 1800, 0.8);
    m.noise(0.6, 0.02, 0.25, "bandpass", 1000);
  }],
  button24: [0.205, (m) => press14(m)],
  /** Two clicks, then six alien notes that warble. */
  combine_button1: [0.594, (m) => {
    for (const at of [0, 0.075]) {
      hiss(m, at, 0.02, 0.5, "highpass", 8000, 0.707, 0.0005, 0.01);
      m.tone(at, 0.004, 0.3, 8280);
    }
    m.tone(0.025, 0.02, 0.2, 118);
    for (const [at, frequency, level] of [[0.125, 570, 1], [0.175, 640, 0.35], [0.225, 1100, 0.7], [0.3, 1230, 0.65], [0.375, 1260, 0.6], [0.475, 555, 0.8]] as const)
      hold(m, at, 0.06, frequency, 0.5 * level, { vibrato: [[68, 0.08]], decay: 0.022 });
  }],
  /** Two bursts of a high buzz, then a low drone that pulses and falls. */
  combine_button2: [0.893, (m) => {
    for (const at of [0, 0.075]) {
      hiss(m, at, 0.035, 0.4, "bandpass", 1850, 4);
      hold(m, at, 0.035, 1780, 0.15, { to: 2020 });
    }
    hold(m, 0.09, 0.79, 235, 0.6, { to: 105, wave: "saw", top: 700, release: 0.02, swell: (t) => (t < 0.3 ? 1 : 0.55 + 0.45 * Math.cos(2 * Math.PI * 20 * t)) });
  }],
  /** A thin whine through a hiss, then a low growl that wavers. */
  combine_button3: [0.745, (m) => {
    hiss(m, 0, 0.27, 0.25, "highpass", 9000, 0.707, 0.01, 0.02, (t) => 0.45 + 0.55 * (t / 0.27));
    hold(m, 0, 0.27, 4860, 0.05, { vibrato: [[30, 0.004]], attack: 0.01 });
    hold(m, 0.22, 0.03, 2777, 0.15);
    hold(m, 0.27, 0.47, 230, 0.7, { wave: "saw", top: 900, vibrato: [[5, 0.15], [13, 0.06]], swell: (t) => 0.75 + 0.25 * Math.sin(2 * Math.PI * 13 * t), attack: 0.01, release: 0.12 });
  }],
  /** Chirps and hisses in turn, a low drone, then a long breath of air. */
  combine_button5: [0.825, (m) => {
    hiss(m, 0, 0.025, 0.4, "bandpass", 1800, 3);
    hold(m, 0.025, 0.025, 1120, 0.4, { vibrato: [[60, 0.05]] });
    hiss(m, 0.05, 0.025, 0.4, "highpass", 12000);
    hold(m, 0.1, 0.025, 1415, 0.35);
    hold(m, 0.1, 0.025, 333, 0.35);
    hiss(m, 0.125, 0.025, 0.4, "highpass", 12000);
    hold(m, 0.15, 0.025, 1800, 0.25);
    hold(m, 0.15, 0.025, 355, 0.3);
    hold(m, 0.175, 0.17, 250, 0.45, { wave: "saw", top: 700, vibrato: [[9, 0.15]], release: 0.01 });
    hiss(m, 0.35, 0.475, 0.35, "highpass", 11000, 0.707, 0.01, 0.05);
  }],
  /** A click, then a tone flipping between two notes, its loudness pulsing. */
  combine_button7: [0.616, (m) => {
    hiss(m, 0, 0.02, 0.6, "bandpass", 3900, 1.2);
    m.tone(0.025, 0.02, 0.1, 2220);
    for (let at = 0.05, k = 0; at < 0.6; at += 0.025, k++)
      hold(m, at, 0.026, k % 2 ? 630 + 20 * m.rnd() : 820 + 120 * m.rnd(), 0.15 + 0.35 * m.rnd(), { wave: "triangle", attack: 0.003, release: 0.003 });
  }],
  /** Denied: a low hum with a tone stuttering over it, then two hisses of a bolt that will not draw. */
  combine_button_locked: [0.778, (m) => {
    m.noise(0, 0.004, 0.6, "highpass", 12000);
    m.tone(0, 0.004, 0.3, 8250);
    hold(m, 0.02, 0.6, 452, 0.5, { wave: "triangle", attack: 0.01, release: 0.01 });
    hold(m, 0.05, 0.47, 1065, 0.35, { wave: "triangle", swell: (t) => 0.15 + 0.85 * (0.5 + 0.5 * Math.cos(2 * Math.PI * 20 * t)) ** 2 });
    for (const at of [0.52, 0.67]) {
      hiss(m, at, 0.1, 0.6, "highpass", 8000, 0.707, 0.003, 0.02);
      hold(m, at, 0.05, 8435, 0.06, { decay: 0.02 });
    }
    hold(m, 0.62, 0.02, 495, 0.15);
  }],
  /** A lever's latch: a rattle, a ping, knocks, a second ring as it seats, and its thud. */
  lever1: [0.9, (m) => {
    hiss(m, 0, 0.06, 0.35, "bandpass", 2200, 1.5, 0.002, 0.02);
    ring(m, 0, 0.02, 0.2, [[2540, 1], [2013, 0.8]]);
    tick(m, 0.075, 0.25, 4500);
    ring(m, 0.15, 0.025, 0.7, [[2410, 1], [4820, 0.1]]);
    tick(m, 0.225, 0.15, 4500);
    ring(m, 0.275, 0.015, 0.25, [[831, 1], [503, 0.5]]);
    ring(m, 0.3, 0.12, 0.03, [[740, 1]]);
    m.noise(0.5, 0.004, 0.4, "bandpass", 4200, 3);
    m.tone(0.5, 0.01, 0.3, 4228);
    ring(m, 0.525, 0.02, 0.15, [[1550, 1]]);
    ring(m, 0.6, 0.05, 0.45, [[1600, 1], [3192, 1], [4774, 0.6]]);
    ring(m, 0.75, 0.02, 0.4, [[659, 1], [1240, 1], [847, 0.8]]);
    m.tone(0.76, 0.05, 0.15, 130, 110, 0.04);
    for (const at of [0, 0.15, 0.5, 0.6]) m.noise(at, 0.003, 0.3, "highpass", 4000);
  }],
  /** A long lever: it creaks down, knocks, creaks again and sets a motor running that dies away. */
  lever2: [1.98, (m) => {
    hold(m, 0, 0.08, 250, 0.08, { attack: 0.02 });
    hold(m, 0.08, 0.15, 1690, 0.4, { to: 1435, vibrato: [[11, 0.01]], attack: 0.01, release: 0.04 });
    hold(m, 0.08, 0.15, 3380, 0.06, { to: 2870, attack: 0.01, release: 0.04 });
    hiss(m, 0.24, 0.4, 0.15, "lowpass", 400, 0.707, 0.02, 0.1);
    tick(m, 0.52, 0.15, 4000);
    tick(m, 0.64, 0.35, 9000);
    m.tone(0.7, 0.06, 0.6, 113, 85, 0.05);
    hold(m, 0.88, 0.1, 1790, 0.4, { to: 1610, release: 0.03 });
    motor(m, 0.98, 0.97, 53, 0.18, 0.4);
    hold(m, 0.98, 0.97, 118, 0.06, { release: 0.4 });
    hold(m, 1.0, 0.85, 4310, 0.03, { attack: 0.1, release: 0.3, vibrato: [[3, 0.01]] });
    hiss(m, 0.98, 0.95, 0.06, "bandpass", 1800, 1.5, 0.05, 0.4);
  }],
  /** A pulley lever: a thunk, a ratchet, the pulley squealing, a knock, a ring as it locks, and its hum dying. */
  lever3: [1.717, (m) => {
    m.tone(0, 0.03, 0.6, 253, 200, 0.02);
    m.noise(0, 0.006, 0.3, "bandpass", 2600, 1.5);
    for (const [at, level] of [[0.08, 0.3], [0.16, 0.7], [0.2, 0.6], [0.32, 0.65], [0.36, 0.65]] as const) {
      m.noise(at, 0.004, level * 0.4, "bandpass", 1500 + 400 * m.rnd(), 1.2);
      ring(m, at, 0.03, level, [[m.rnd() < 0.5 ? 253 : 333, 1], [613, 0.4], [1700, 0.3]]);
    }
    hold(m, 0.48, 0.24, 1250, 0.35, { vibrato: [[8, 0.03]], attack: 0.02, release: 0.03 });
    hold(m, 0.48, 0.24, 2520, 0.06, { vibrato: [[8, 0.03]], attack: 0.02, release: 0.03 });
    ring(m, 0.72, 0.04, 0.4, [[457, 1], [619, 0.4]]);
    ring(m, 0.76, 0.03, 0.25, [[1281, 1], [484, 0.6]]);
    ring(m, 0.84, 0.03, 0.08, [[1345, 1]]);
    ring(m, 0.98, 0.07, 0.7, [[1205, 1], [2400, 0.1], [4820, 0.08]]);
    for (const at of [0, 0.16, 0.32, 0.36, 0.98]) m.noise(at, 0.003, 0.3, "highpass", 3500);
    hold(m, 1.12, 0.58, 255, 0.25, { to: 165, attack: 0.02, release: 0.45 });
  }],
  /** A ratchet lever: bright clicks, a thump, two pings and a dull ring. */
  lever4: [0.775, (m) => {
    for (const [at, frequency] of [[0, 7450], [0.025, 3687], [0.075, 7655], [0.125, 7708], [0.175, 7708]] as const) {
      m.noise(at, 0.006, 0.9, "bandpass", frequency, 1.5);
      m.tone(at, 0.01, 0.3, frequency);
    }
    for (const at of [0.1, 0.15]) ring(m, at, 0.015, 0.3, [[1780, 1], [1281, 0.9]]);
    m.tone(0.05, 0.05, 0.3, 140);
    m.tone(0.2, 0.08, 0.45, 145, 120, 0.05);
    hiss(m, 0.2, 0.15, 0.2, "highpass", 2500, 0.707, 0.002, 0.1);
    ring(m, 0.2, 0.05, 0.3, [[403, 1], [1162, 0.4], [2341, 0.3], [3079, 0.3]]);
    ring(m, 0.35, 0.05, 0.6, [[425, 1], [220, 0.7]]);
    ring(m, 0.375, 0.03, 0.5, [[963, 1], [1265, 0.9], [199, 0.5]]);
    for (const at of [0.4, 0.45]) {
      ring(m, at, 0.02, 0.5, [[3087, 1]]);
      ring(m, at + 0.025, 0.04, 0.3, [[296, 1], [414, 0.6]]);
    }
    ring(m, 0.5, 0.1, 0.3, [[226, 1], [290, 0.6], [150, 0.4]]);
  }],
  /** A lever with a spring: little pings, two bright ones, a deep thud and a motor that runs on. */
  lever5: [1.6, (m) => {
    m.noise(0, 0.004, 0.4, "bandpass", 2500, 2);
    ring(m, 0, 0.02, 0.3, [[2670, 1], [2309, 1]]);
    ring(m, 0.04, 0.03, 0.05, [[3746, 1], [5006, 0.7]]);
    ring(m, 0.12, 0.02, 0.08, [[2352, 1], [1211, 0.6]]);
    ring(m, 0.24, 0.04, 0.7, [[2244, 1], [3316, 0.9], [1614, 0.6]]);
    ring(m, 0.28, 0.02, 0.3, [[3391, 1], [1017, 0.6]]);
    ring(m, 0.36, 0.03, 0.05, [[1033, 1], [2002, 0.7]]);
    ring(m, 0.5, 0.04, 0.8, [[3326, 1], [2933, 0.3]]);
    m.tone(0.66, 0.08, 0.6, 70, 50, 0.05);
    motor(m, 0.78, 0.8, 53, 0.15, 0.12);
    hiss(m, 0.78, 0.8, 0.22, "highpass", 2000, 0.707, 0.05, 0.12, (t) => 0.7 + 0.3 * Math.sin(2 * Math.PI * 53 * t));
    hold(m, 0.8, 0.75, 4300, 0.04, { vibrato: [[2, 0.05]], attack: 0.05, release: 0.12 });
  }],
  /** A clunk, pings falling, and a machine humming on until it runs down. */
  lever6: [0.943, (m) => {
    m.noise(0, 0.003, 0.4, "bandpass", 2800, 2);
    ring(m, 0, 0.02, 0.5, [[2250, 1], [3316, 1]]);
    ring(m, 0.025, 0.02, 0.2, [[3375, 1]]);
    ring(m, 0.075, 0.02, 0.7, [[5324, 1], [6734, 0.4]]);
    ring(m, 0.1, 0.02, 0.5, [[3332, 1], [2939, 0.6]]);
    ring(m, 0.125, 0.02, 0.2, [[2357, 1]]);
    m.tone(0.15, 0.05, 0.5, 90, 60, 0.03);
    hold(m, 0.16, 0.78, 110, 0.5, { wave: "saw", top: 1500, vibrato: [[3, 0.08], [11, 0.03]], attack: 0.03, release: 0.38 });
    ring(m, 0.18, 0.04, 0.2, [[1200, 1], [382, 0.8]]);
  }],
  /** A ratchet: a handful of sharp clicks over a short body. */
  lever7: [0.251, (m) => {
    for (const [at, frequency, level] of [[0, 3224, 0.8], [0.01, 1889, 0.4], [0.06, 1300, 0.3], [0.07, 6169, 0.6], [0.12, 1351, 1], [0.125, 3273, 0.6], [0.13, 2088, 0.4], [0.17, 5684, 0.8]] as const) {
      m.noise(at, 0.004, level, "bandpass", frequency, 1.2);
      m.tone(at, 0.008, level * 0.3, frequency);
    }
    for (const at of [0, 0.07, 0.12, 0.17]) ring(m, at, 0.035, 0.2, [[300 + 80 * m.rnd(), 1], [360 + 80 * m.rnd(), 0.6]]);
  }],
  /** A ring, a scrape, a click and a thud. */
  lever8: [0.532, (m) => {
    ring(m, 0, 0.03, 0.7, [[2100, 1], [2417, 0.5], [2212, 0.4]]);
    tick(m, 0, 0.3, 3000);
    hiss(m, 0.06, 0.28, 0.25, "bandpass", 360, 2, 0.02, 0.05);
    hiss(m, 0.06, 0.28, 0.08, "highpass", 3000, 0.707, 0.02, 0.05);
    hold(m, 0.06, 0.28, 320, 0.12, { vibrato: [[17, 0.1]], attack: 0.02, release: 0.05 });
    tick(m, 0.1, 0.2, 5000);
    ring(m, 0.1, 0.02, 0.15, [[629, 1]]);
    ring(m, 0.275, 0.02, 0.2, [[2002, 1]]);
    tick(m, 0.35, 0.5, 12000);
    m.tone(0.36, 0.07, 0.45, 150, 135, 0.05);
  }],
  /** A light switch: its knock and its snap. */
  lightswitch2: [0.076, (m) => {
    m.tone(0, 0.008, 0.5, 280, 200, 0.004);
    m.noise(0, 0.002, 0.2, "bandpass", 5800, 2);
    m.noise(0.01, 0.004, 0.9, "bandpass", 7000, 1);
    m.tone(0.01, 0.005, 0.4, 2960);
    ring(m, 0.012, 0.012, 0.35, [[925, 1], [586, 1], [1421, 0.6]]);
    ring(m, 0.03, 0.02, 0.1, [[366, 1]]);
  }],
} satisfies Record<string, [seconds: number, parts: (m: Mix) => void]>;

/** button14's and button24's parts: they are the same button. */
function press14(m: Mix) {
  hold(m, 0, 0.012, 3520, 0.4, { decay: 0.004 });
  m.tone(0.005, 0.015, 0.3, 145, 80, 0.01);
  tick(m, 0.03, 0.5, 12000);
  m.tone(0.04, 0.01, 0.1, 775);
  for (const at of [0.09, 0.17]) hold(m, at, 0.032, 4200, 0.45);
}

export type Button = keyof typeof BUTTONS;
export const BUTTON_NAMES = Object.keys(BUTTONS) as Button[];

/** How loud the loudest 50 ms of each button is (as RMS), so that none is much louder than another. */
const LOUDNESS = 0.22;

/** Button `name` rendered at the audio's sample `rate`. */
export function renderButton(name: Button, rate: number): Float32Array {
  const [seconds, parts] = BUTTONS[name];
  const m = new Mix(rate, seconds, random([...name].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7)));
  parts(m);
  // No offset left by a lopsided part.
  filter(m.out, rate, "highpass", 25);
  const out = m.finish(1, 0.95);
  const window = Math.max(1, Math.floor(rate * 0.05));
  let [sum, loudest] = [0, 0];
  for (let i = 0; i < out.length; i++) {
    sum += out[i]! ** 2 - (i >= window ? out[i - window]! ** 2 : 0);
    loudest = Math.max(loudest, sum);
  }
  const rms = Math.sqrt(loudest / Math.min(window, out.length));
  const scale = Math.min(1, LOUDNESS / (rms || 1));
  for (let i = 0; i < out.length; i++) out[i]! *= scale;
  return out;
}
