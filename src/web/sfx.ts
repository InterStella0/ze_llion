// All rights reserved, not under the AGPL: see ASSETS.md.
/**
 * The game's core bank of sounds rendered once into samples: footsteps on each kind of floor, gunshots, a reload, a
 * human's scream as they turn, and the map's control panel: every guess presses one of its triggers, and the game's
 * every signal is one of its buttons. Around the panel: the keys typed on, the alarm's heartbeat, and a chaos round's
 * failing set (see `SIGNALS` and `deck`).
 * A map names the floor its sections are made of (`Theme.surfaces`) from `SURFACES`, as a Source map's materials name
 * a surface the engine has the sounds of; no map makes sounds of its own. Every sound here is a placeholder.
 */

/** The floors a map can be made of. */
export const SURFACES = ["metal", "grate", "concrete", "tile", "dirt"] as const;
export type Surface = (typeof SURFACES)[number];

/** Variants of each footstep and gunshot, taken in turn so that no two in a row are the same. */
export const VARIANTS = 4;

export type Bank = {
  steps: Record<Surface, Float32Array[]>;
  gun: Float32Array[];
  reload: Float32Array;
  /** A human infected, turning into a zombie. */
  scream: Float32Array[];
} & Record<Panel, Float32Array> &
  Record<Signal, Float32Array> & {
    /** By tier, from a miss's (0) to a Solo's (5). */
    accepted: Float32Array[];
    /** A key typed on, a fault in a chaos round's picture, a letter of a lost round's last words: variants of each. */
    keys: Float32Array[];
    faults: Float32Array[];
    letters: Float32Array[];
    /** Loops, played for as long as they are wanted: the failing set's noise, and the static of a lost signal. */
    deck: Float32Array;
    snow: Float32Array;
  };

/** The control panel's sounds: see `PANEL`. */
export type Panel = "trigger" | "denied" | "blip" | "start" | "cracked" | "alarm" | "ready" | "unready";

function random(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

type Shape = "lowpass" | "highpass" | "bandpass";

/** A biquad (the Audio EQ Cookbook's), run over `x` in place. */
function filter(x: Float32Array, rate: number, type: Shape, frequency: number, q = 0.707) {
  filterFrom(x, rate, type, frequency, q, [0, 0, 0, 0]);
  return x;
}

/** `filter`, carrying on from `state` (its last two inputs and outputs) and returning the state it ends in. */
function filterFrom(x: Float32Array, rate: number, type: Shape, frequency: number, q: number, state: number[]): number[] {
  const w = (2 * Math.PI * Math.min(frequency, rate * 0.45)) / rate;
  const [cos, alpha] = [Math.cos(w), Math.sin(w) / (2 * q)];
  const b =
    type === "lowpass" ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : type === "highpass" ? [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2] : [alpha, 0, -alpha];
  const a0 = 1 + alpha;
  const [b0, b1, b2, a1, a2] = [b[0]! / a0, b[1]! / a0, b[2]! / a0, (-2 * cos) / a0, (1 - alpha) / a0];
  let [x1, x2, y1, y2] = state as [number, number, number, number];
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i]!;
    const y = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
  return [x1, x2, y1, y2];
}

/** A sound being put together: `length` seconds of samples, to which parts are added. */
class Mix {
  out: Float32Array;
  constructor(
    readonly rate: number,
    length: number,
    readonly rnd: () => number,
  ) {
    this.out = new Float32Array(Math.ceil(rate * length));
  }
  /** Noise filtered as `shape` says, dying away by `decay` seconds (its time to 1/e), from `at` seconds. */
  noise(at: number, decay: number, level: number, shape: Shape, frequency: number, q?: number, passes = 1) {
    const n = Math.min(this.out.length - Math.floor(at * this.rate), Math.ceil(decay * 7 * this.rate));
    if (n <= 0) return;
    const x = new Float32Array(n).map(() => this.rnd() * 2 - 1);
    for (let p = 0; p < passes; p++) filter(x, this.rate, shape, frequency, q);
    this.add(x, at, decay, level, 0.0003);
  }
  /** A ringing partial (a struck plate's, a bolt's), or a thump if it falls in pitch: from `from` Hz to `to`. */
  tone(at: number, decay: number, level: number, from: number, to = from, glide = decay) {
    const n = Math.min(this.out.length - Math.floor(at * this.rate), Math.ceil(decay * 7 * this.rate));
    if (n <= 0) return;
    const x = new Float32Array(n);
    let phase = this.rnd() * Math.PI * 2 * (from === to ? 1 : 0);
    for (let i = 0; i < n; i++) {
      phase += (2 * Math.PI * (to + (from - to) * Math.exp(-i / this.rate / glide))) / this.rate;
      x[i] = Math.sin(phase);
    }
    this.add(x, at, decay, level, 0.0005);
  }
  private add(x: Float32Array, at: number, decay: number, level: number, attack: number) {
    const start = Math.floor(at * this.rate);
    for (let i = 0; i < x.length && start + i < this.out.length; i++) {
      const t = i / this.rate;
      this.out[start + i]! += x[i]! * level * Math.exp(-t / decay) * Math.min(1, t / attack);
    }
  }
  /** Copies of what is there so far, later and quieter, darkened: the walls of a room giving it back. */
  echo(delays: [seconds: number, level: number][], darken: number) {
    const dry = filter(this.out.slice(), this.rate, "lowpass", darken);
    for (const [seconds, level] of delays) {
      const d = Math.floor(seconds * this.rate);
      for (let i = this.out.length - 1; i >= d; i--) this.out[i]! += dry[i - d]! * level;
    }
  }
  /** Soft clipping, which makes a loud sound denser, and then its peak brought to `peak`. */
  finish(drive = 1, peak = 0.9) {
    const o = this.out;
    if (drive > 1) for (let i = 0; i < o.length; i++) o[i] = Math.tanh(drive * o[i]!) / Math.tanh(drive);
    const top = o.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
    for (let i = 0; i < o.length; i++) o[i]! *= peak / top;
    // The last 10 ms fade out, so nothing ends in a click.
    const fade = Math.min(o.length, Math.floor(this.rate * 0.01));
    for (let i = 0; i < fade; i++) o[o.length - 1 - i]! *= i / fade;
    return o;
  }
}

/**
 * One foot down on `surface`: the heel, then the toe a moment after. Every part is a little different each variant.
 * - metal: diamond plate over a hollow, so it rings, a few partials out of tune with each other;
 * - grate: open steel, a light knock that rattles in its frame;
 * - concrete: a dull thud and the grit under the sole;
 * - tile: a hard, sharp click with a short ring;
 * - dirt: a soft crunch of many small grains.
 */
function footstep(surface: Surface, rate: number, seed: number): Float32Array {
  const m = new Mix(rate, 0.32, random(seed));
  const v = (x: number) => x * (0.92 + 0.16 * m.rnd());
  const toe = v(0.055);
  for (const [at, share] of [[0, 1], [toe, 0.55]] as const) {
    if (surface === "metal") {
      m.tone(at, 0.016, 0.6 * share, v(150), 70, 0.01);
      m.noise(at, 0.007, 0.35 * share, "bandpass", v(2600), 1.2);
      for (const [f, decay, level] of [[523, 0.09, 0.1], [1187, 0.07, 0.08], [1963, 0.05, 0.06], [3154, 0.03, 0.04]] as const) m.tone(at, decay, level * share, v(f));
    } else if (surface === "grate") {
      m.tone(at, 0.009, 0.35 * share, v(180), 90, 0.006);
      m.noise(at, 0.005, 0.35 * share, "highpass", v(3000));
      for (let k = 0; k < 4; k++) {
        const t = at + 0.008 + m.rnd() * 0.06;
        m.noise(t, 0.002, 0.18 * share, "bandpass", v(2400), 4);
        m.tone(t, 0.025, 0.05 * share, v(1700 + 1400 * m.rnd()));
      }
    } else if (surface === "concrete") {
      m.tone(at, 0.013, 0.7 * share, v(120), 60, 0.008);
      m.noise(at, 0.012, 0.45 * share, "lowpass", v(1800));
      m.noise(at + 0.004, 0.03, 0.1 * share, "bandpass", v(3800), 1.5);
    } else if (surface === "tile") {
      m.tone(at, 0.007, 0.4 * share, v(220), 120, 0.004);
      m.noise(at, 0.004, 0.6 * share, "highpass", v(2200));
      m.tone(at, 0.016, 0.1 * share, v(2900));
    } else {
      m.tone(at, 0.015, 0.45 * share, v(100), 55, 0.01);
      m.noise(at, 0.02, 0.25 * share, "lowpass", v(900));
      for (let k = 0; k < 22; k++) m.noise(at + m.rnd() * 0.09, 0.0015, (0.08 + 0.1 * m.rnd()) * share, "bandpass", v(1500 + 2000 * m.rnd()), 2);
    }
  }
  return m.finish(1.2);
}

/**
 * A rifle shot, as the shots in a ZE round sound (measured off a recording of one): sharp, dying 20 dB in about 40 ms,
 * its weight in a punch under 150 Hz and a crack over 2 kHz with little between, then the base's walls giving it back.
 */
function gunshot(rate: number, seed: number): Float32Array {
  const m = new Mix(rate, 0.42, random(seed));
  const v = (x: number) => x * (0.93 + 0.14 * m.rnd());
  m.tone(0, v(0.02), 0.75, v(130), v(48), 0.01);
  m.noise(0, v(0.006), 0.7, "highpass", v(1900), 0.707, 2);
  m.noise(0, 0.0025, 0.3, "highpass", 6000);
  m.noise(0, v(0.01), 0.7, "bandpass", v(800), 0.6);
  m.noise(0, v(0.014), 1, "bandpass", v(300), 0.8);
  m.noise(0.003, v(0.08), 0.05, "lowpass", 1600);
  m.finish(1.6, 1);
  m.echo([[v(0.029), 0.16], [v(0.053), 0.09], [v(0.087), 0.05]], 2200);
  return m.finish(1, 0.95);
}

/**
 * A human turning: the scream ZE plays as one is infected, shaped after ZR's but lower: loud from its first 5 ms and
 * held about 1.5 s, most of it between 0.7 and 2.5 kHz, where its strongest resonance drifts up from 1500 Hz and back.
 * The throat is rough, never a steady buzz: each period off from the last, every other one weaker (a growl under the
 * pitch), a rasp shaking it at no steady rate, and much breath through it all. It ends in a short fade, not ZR's cut.
 */
function scream(rate: number, seed: number): Float32Array {
  const rnd = random(seed);
  const v = (x: number) => x * (0.92 + 0.16 * rnd());
  const seconds = v(1.45);
  const n = Math.ceil(rate * seconds);
  const pitch = v(420);
  const top = Math.min(8000, rate * 0.45);
  const harmonics = Math.floor(top / (pitch * 1.25));
  const source = new Float32Array(n);
  let phase = 0;
  let wander = 0;
  let rough = 0;
  // Each period of the throat is a little off in pitch and strength from the last (no steady buzz), every other one
  // weaker still: `phase / 2` puts in the half-pitch partials, a growl under the scream.
  let jitter = 1;
  let shimmer = 1;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    // It cracks up into the scream, strains higher, and falls away as the breath runs out.
    const contour = 1 - 0.28 * Math.exp(-t / 0.05) + 0.07 * Math.sin(Math.PI * Math.min(1, t / (0.7 * seconds))) - 0.12 * Math.max(0, (t / seconds - 0.7) / 0.3);
    if (i % 64 === 0) wander = wander * 0.92 + (rnd() - 0.5) * 0.04;
    // The rasp: a shaking with no steady rate, noise slowed to some 20 to 40 changes a second.
    if (i % 16 === 0) rough += (rnd() - rough) * 0.12;
    const before = phase;
    phase += (2 * Math.PI * pitch * contour * (1 + wander) * jitter) / rate;
    if (Math.floor(phase / (2 * Math.PI)) !== Math.floor(before / (2 * Math.PI))) {
      jitter = 1 + (rnd() - 0.5) * 0.06;
      shimmer = 0.6 + 0.4 * rnd();
    }
    let voice = 0;
    for (let h = 1; h <= harmonics; h++) voice += Math.sin(h * phase) / h;
    voice *= shimmer * (1 - 0.3 * (0.5 + 0.5 * Math.cos(phase / 2)));
    source[i] = (voice * 0.7 + (rnd() * 2 - 1) * 1.6) * (0.55 + 0.45 * rough * 2);
  }
  // The mouth: four resonances side by side, the second the loudest and moving.
  const out = new Float32Array(n);
  const formants: [frequency: (t: number) => number, q: number, level: number][] = [
    [() => v(850), 5, 0.4],
    [(t) => v(1500) * (1 + 0.14 * Math.sin((Math.PI * t) / seconds) - 0.04 * (t / seconds)), 6, 1],
    [() => v(2300), 6, 0.3],
    [() => v(3800), 5, 0.12],
  ];
  for (const [frequency, q, level] of formants) {
    const part = sweep(source.slice(), rate, "bandpass", frequency, q);
    for (let i = 0; i < n; i++) out[i]! += part[i]! * level;
  }
  const m = new Mix(rate, seconds, rnd);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    m.out[i] = out[i]! * Math.min(1, t / 0.005) * Math.min(1, (seconds - t) / 0.2);
  }
  m.finish(2.6, 1);
  // What the drive brings up below and above the voice is taken off again.
  for (let p = 0; p < 2; p++) filter(m.out, rate, "highpass", 650);
  filter(m.out, rate, "lowpass", 3600);
  m.echo([[0.041, 0.12], [0.077, 0.06]], 2500);
  return m.finish(1, 0.9);
}

/** A magazine out and in and the bolt racked: clicks of steel, a slide, a knock. About 1.2 s. */
function reload(rate: number): Float32Array {
  const m = new Mix(rate, 1.25, random(7));
  const click = (at: number, a: number, b: number, level: number) => {
    m.noise(at, 0.002, level, "highpass", 3000);
    m.tone(at, 0.008, level * 0.5, a);
    m.tone(at, 0.005, level * 0.35, b);
  };
  click(0, 2400, 3650, 0.6);
  m.noise(0.05, 0.05, 0.12, "bandpass", 1300, 1.5);
  m.tone(0.55, 0.012, 0.5, 260, 140, 0.008);
  click(0.56, 2050, 3120, 0.8);
  m.noise(0.84, 0.03, 0.15, "bandpass", 2600, 2);
  click(0.86, 2800, 4200, 0.6);
  click(0.98, 2200, 3500, 1);
  m.tone(0.98, 0.015, 0.45, 300, 150, 0.01);
  return m.finish(1.4, 0.8);
}

/**
 * A buzzing beep from a small panel speaker, cut hard on and off with no fade: a pulse wave `width` of its period high,
 * made of its harmonics so it does not alias.
 */
function beep(m: Mix, at: number, length: number, frequency: number, level = 0.5, width = 0.25, top = 9000) {
  const [start, n, edge] = [Math.floor(at * m.rate), Math.floor(length * m.rate), Math.floor(0.0015 * m.rate)];
  for (let i = 0; i < n && start + i < m.out.length; i++) {
    const t = i / m.rate;
    let v = 0;
    for (let k = 1; k * frequency < Math.min(top, m.rate / 2.2); k++) v += (Math.sin(Math.PI * k * width) / k) * Math.sin(2 * Math.PI * k * frequency * t);
    m.out[start + i]! += level * v * Math.min(1, i / edge, (n - i) / edge);
  }
}

/** The panel's speaker: no low end, a peak around 1.8 kHz, nothing much past 5 kHz. */
function panel(m: Mix) {
  filter(m.out, m.rate, "highpass", 320);
  const peak = filter(m.out.slice(), m.rate, "bandpass", 1800, 2);
  for (let i = 0; i < m.out.length; i++) m.out[i]! += 0.8 * peak[i]!;
  filter(m.out, m.rate, "lowpass", 5200);
}

/** A switch's click: its contact's tick and the knock of its lever. */
function click(m: Mix, at: number, level = 0.6) {
  m.noise(at, 0.0012, level, "highpass", 4000);
  m.tone(at, 0.004, level * 0.5, 2900 * (0.95 + 0.1 * m.rnd()));
  m.tone(at, 0.007, level * 0.4, 420, 260, 0.004);
}

/** The panel's sounds put together: `parts` lays them out in a `seconds` long `Mix`. */
function panelled(rate: number, seconds: number, seed: number, parts: (m: Mix) => void, drive = 1.3) {
  const m = new Mix(rate, seconds, random(seed));
  parts(m);
  panel(m);
  return m.finish(drive, 0.85);
}

/** The notes the panel's beeps are on, in semitones from A 440: A minor's pentatonic scale, from its E up. */
const NOTES = [7, 10, 12, 15, 17, 19];
const note = (semitones: number) => 440 * 2 ** (semitones / 12);

/**
 * The control panel, a sound for each thing the game says (each a beep, a click or a buzzer from the same small speaker,
 * the way a ZE map's buttons and consoles sound):
 * - trigger: a guess presses a trigger: the switch's click, then three beeps, the last two higher;
 * - denied: a wrong guess, the trigger cannot be pressed yet: two quiet ticks as it checks, then a harsh low buzzer of
 *   two tones a semitone and a bit apart, so they grate;
 * - blip: one short soft beep, played higher or lower for small things (a new prompt, a right answer noted in a swarm);
 * - start: a round's prompt comes up: a lever thrown, then a low and a high beep; `cracked` is a chaos round's, its
 *   beeps doubled out of tune;
 * - alarm: the host calls whoever is not ready: two bursts of three quick high beeps;
 * - ready, unready: a player readies up or stands down: a click and a beep up, or down.
 */
const PANEL: Record<Panel, (rate: number) => Float32Array> = {
  trigger: (rate) =>
    panelled(rate, 0.2, 3, (m) => {
      m.noise(0, 0.0015, 0.5, "highpass", 3500);
      beep(m, 0.004, 0.032, 466);
      beep(m, 0.058, 0.034, 698);
      beep(m, 0.112, 0.06, 698);
    }),
  denied: (rate) =>
    panelled(
      rate,
      0.55,
      5,
      (m) => {
        m.noise(0, 0.0015, 0.5, "highpass", 3500);
        beep(m, 0.006, 0.022, 2350, 0.12, 0.5);
        beep(m, 0.07, 0.022, 2350, 0.12, 0.5);
        for (const [frequency, width] of [[147, 0.5], [158, 0.3], [235, 0.5]] as const) beep(m, 0.15, 0.36, frequency, frequency === 235 ? 0.25 : 0.5, width);
      },
      1.8,
    ),
  blip: (rate) =>
    panelled(rate, 0.12, 11, (m) => {
      click(m, 0, 0.3);
      beep(m, 0.003, 0.085, note(15), 0.5, 0.5, 3200);
    }),
  start: (rate) => panelled(rate, 0.45, 13, (m) => lever(m, false)),
  cracked: (rate) => panelled(rate, 0.45, 13, (m) => lever(m, true)),
  alarm: (rate) =>
    panelled(rate, 0.62, 17, (m) => {
      for (const group of [0, 0.34]) for (let k = 0; k < 3; k++) beep(m, group + k * 0.075, 0.045, note(31), 0.45, 0.5);
    }),
  ready: (rate) =>
    panelled(rate, 0.2, 29, (m) => {
      click(m, 0);
      beep(m, 0.03, 0.05, note(10), 0.45, 0.5);
      beep(m, 0.09, 0.08, note(15), 0.45, 0.5);
    }),
  unready: (rate) =>
    panelled(rate, 0.2, 31, (m) => {
      click(m, 0);
      beep(m, 0.03, 0.05, note(10), 0.45, 0.5);
      beep(m, 0.09, 0.08, note(3), 0.45, 0.5);
    }),
};

/** A lever thrown, its knock, then a low and a high beep: `cracked` doubles them out of tune. */
function lever(m: Mix, cracked: boolean) {
  click(m, 0, 0.7);
  m.tone(0.004, 0.03, 0.6, 170, 70, 0.02);
  m.noise(0.004, 0.025, 0.4, "lowpass", 900);
  click(m, 0.05, 0.4);
  for (const detune of cracked ? [1, 1.06] : [1]) {
    beep(m, 0.12, 0.08, note(0) * detune, 0.45, 0.5);
    beep(m, 0.22, 0.18, note(7) * detune, 0.45, 0.5);
  }
}

/**
 * A trigger pressed and taken: one beep for each tier the answer reached, going up the notes, the last held. A miss
 * (tier 0) still beeps once; a Solo (tier 5) runs all six.
 */
function accepted(rate: number, tier: number): Float32Array {
  const notes = NOTES.slice(0, tier + 1);
  return panelled(rate, 0.08 + 0.065 * notes.length + 0.18, 37 + tier, (m) => {
    click(m, 0, 0.5);
    notes.forEach((st, k) => beep(m, 0.005 + k * 0.065, k === notes.length - 1 ? 0.16 : 0.05, note(st + 12), 0.45, 0.5));
  });
}

/** Everything else the game signals outside the panel: see `SIGNALS`. */
export type Signal = "notch" | "pulse" | "klaxon" | "dropout" | "poweroff" | "scare";

/**
 * Noise held at each value for `hold` samples (or a random run of them, up to `hold`, with `jitter`): the stepped,
 * gritty noise of a digital fault, not the smooth hiss of air.
 */
function stepped(m: Mix, n: number, hold: number, jitter = false) {
  const x = new Float32Array(n);
  for (let i = 0; i < n; ) {
    const v = m.rnd() * 2 - 1;
    const run = jitter ? 1 + Math.floor(m.rnd() * hold) : hold;
    for (let k = 0; k < run && i < n; k++, i++) x[i] = v;
  }
  return x;
}

/** `x` laid into the mix at `at` seconds, `level` loud, shaped by `envelope(t)` over its own seconds. */
function lay(m: Mix, x: Float32Array, at: number, level: number, envelope: (t: number) => number = () => 1) {
  const start = Math.floor(at * m.rate);
  for (let i = 0; i < x.length && start + i < m.out.length; i++) m.out[start + i]! += x[i]! * level * envelope(i / m.rate);
}

/** A key typed on: the cap's tap, the thock of it bottoming out, and the click of its return. */
function key(rate: number, seed: number): Float32Array {
  const m = new Mix(rate, 0.06, random(seed));
  const pitch = 0.9 + 0.2 * m.rnd();
  m.noise(0, 0.003, 0.7, "highpass", 2600 * pitch);
  m.tone(0.002, 0.012, 0.55, 240 * pitch, 170 * pitch, 0.006);
  m.noise(0.026 + 0.008 * m.rnd(), 0.002, 0.25, "bandpass", 1700 * pitch, 2);
  return m.finish(1.2, 0.8);
}

/** A fault in the picture, heard: a stutter of stepped noise, cut in and out, its grain different each variant. */
function fault(rate: number, seed: number): Float32Array {
  const m = new Mix(rate, 0.08 + 0.05 * (seed % 4), random(seed));
  const n = m.out.length;
  const x = filter(stepped(m, n, 6 + Math.floor(m.rnd() * 30), true), rate, "highpass", 700);
  const cut = 0.012 + 0.02 * m.rnd();
  lay(m, x, 0, 0.8, (t) => (Math.floor(t / cut) % 3 === 1 ? 0.1 : 1));
  return m.finish(2, 0.85);
}

/** A letter of a lost round's last words, struck as on a teleprinter: the type's slap and the carriage's knock. */
function letter(rate: number, seed: number): Float32Array {
  const m = new Mix(rate, 0.07, random(seed));
  m.noise(0, 0.005, 0.6, "bandpass", 3100 + 400 * m.rnd(), 2.5);
  m.tone(0, 0.018, 0.4, 880 + 60 * m.rnd());
  m.tone(0.004, 0.03, 0.45, 115, 80, 0.02);
  return m.finish(1.4, 0.8);
}

/**
 * - notch: a slider moved a step: a rotary switch's detent, a click with a dull ring;
 * - pulse: the alarm as the air runs low, as a heartbeat: a low thump and a softer one after it;
 * - klaxon: a chaos round's drop: the panel's speaker blaring two tones, high then low;
 * - dropout: the signal lost: a test tone that stutters, falls apart and slides down into stepped noise;
 * - poweroff: a lost round's set switched off: a relay's clack and the mains buzz dying away as it falls;
 * - scare: the eyes come: a shriek of noise through a rising resonance, a cluster of tones a semitone apart falling
 *   under it, and a boom.
 */
const SIGNALS: Record<Signal, (rate: number) => Float32Array> = {
  notch: (rate) => {
    const m = new Mix(rate, 0.05, random(41));
    click(m, 0, 0.7);
    m.tone(0.001, 0.01, 0.25, 1250);
    return m.finish(1, 0.8);
  },
  pulse: (rate) => {
    const m = new Mix(rate, 0.5, random(43));
    for (const [at, level] of [[0, 1], [0.17, 0.65]] as const) {
      m.tone(at, 0.07, level, 64, 40, 0.03);
      m.noise(at, 0.025, level * 0.4, "lowpass", 180);
    }
    return m.finish(1.6, 0.9);
  },
  klaxon: (rate) => panelled(rate, 0.5, 47, (m) => {
    beep(m, 0, 0.22, 622, 0.5, 0.5);
    beep(m, 0.24, 0.24, 466, 0.5, 0.5);
  }, 1.6),
  dropout: (rate) => {
    const m = new Mix(rate, 0.95, random(53));
    const n = m.out.length;
    const x = new Float32Array(n);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      phase += (2 * Math.PI * (1000 * (t < 0.3 ? 1 : Math.exp(-(t - 0.3) * 3)))) / rate;
      // Gone for a moment, more and more often.
      const gone = Math.sin(t * (20 + 60 * t)) > 0.7 - t;
      x[i] = gone ? 0 : Math.sign(Math.sin(phase)) * 0.4;
    }
    lay(m, filter(x, rate, "lowpass", 3500), 0, 0.7, (t) => Math.max(0, 1 - t / 0.95));
    lay(m, filter(stepped(m, n, 12), rate, "bandpass", 1600, 0.8), 0, 0.6, (t) => Math.min(1, t / 0.5) * Math.max(0, 1 - t / 0.95));
    return m.finish(1.5, 0.85);
  },
  poweroff: (rate) => {
    const m = new Mix(rate, 1, random(59));
    click(m, 0, 0.9);
    m.tone(0.002, 0.02, 0.6, 260, 120, 0.01);
    const n = m.out.length;
    const x = new Float32Array(n);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      phase += (2 * Math.PI * (100 - 60 * (i / n))) / rate;
      // A buzz rich in odd harmonics, as a transformer's is.
      x[i] = Math.tanh(4 * Math.sin(phase));
    }
    lay(m, filter(x, rate, "lowpass", 900), 0.01, 0.35, (t) => Math.exp(-t / 0.25));
    return m.finish(1.2, 0.85);
  },
  scare: (rate) => {
    const m = new Mix(rate, 1.6, random(61));
    const n = m.out.length;
    const shriek = sweep(new Float32Array(n).map(() => m.rnd() * 2 - 1), rate, "bandpass", (t) => 400 * 8 ** Math.min(1, t / 0.8), 6);
    lay(m, shriek, 0, 1.4, (t) => Math.min(1, t / 0.01) * Math.exp(-t / 0.5));
    for (const from of [311, 330, 349]) m.tone(0, 0.45, 0.25, from, from * 0.6, 0.6);
    m.tone(0, 0.5, 0.9, 62, 30, 0.3);
    return m.finish(2, 0.9);
  },
};

/** A loop of `seconds` whose end runs into its start: rendered twice as long and the halves crossfaded over each other. */
function seamless(rate: number, seconds: number, make: (m: Mix) => void): Float32Array {
  const m = new Mix(rate, seconds * 2, random(Math.round(seconds * 1000)));
  make(m);
  const n = Math.floor(seconds * rate);
  const loop = new Float32Array(n);
  // The second half fades out as the first fades in, so the end (the first half's last sample) runs on into the start.
  for (let i = 0; i < n; i++) loop[i] = m.out[i]! * (i / n) + m.out[i + n]! * (1 - i / n);
  const top = loop.reduce((p, v) => Math.max(p, Math.abs(v)), 0) || 1;
  for (let i = 0; i < n; i++) loop[i]! *= 0.8 / top;
  return loop;
}

/** The failing set's noise: hiss, the crackle of dust on the heads, and the motor's rumble. Four seconds, looped. */
function deck(rate: number): Float32Array {
  return seamless(rate, 4, (m) => {
    const n = m.out.length;
    lay(m, filter(new Float32Array(n).map(() => m.rnd() * 2 - 1), rate, "highpass", 3200), 0, 0.3);
    const crackle = new Float32Array(n).map(() => (m.rnd() < 30 / rate ? (m.rnd() * 2 - 1) * 4 : 0));
    lay(m, filter(crackle, rate, "highpass", 1200), 0, 0.5);
    for (let i = 0; i < n; i++) m.out[i]! += 0.12 * Math.sin((2 * Math.PI * 50 * i) / rate) + 0.06 * Math.sin((2 * Math.PI * 25 * i) / rate);
  });
}

/** The static of a lost signal: stepped noise around 1.5 kHz that flutters in and out. Three seconds, looped. */
function snow(rate: number): Float32Array {
  return seamless(rate, 3, (m) => {
    const n = m.out.length;
    const x = filter(stepped(m, n, 3), rate, "bandpass", 1500, 0.6);
    lay(m, x, 0, 1, (t) => 0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 13) * Math.sin(t * 2 * Math.PI * 1.7));
  });
}

/** The ambience is rendered at this rate, as it holds little above 3 kHz, and played as long as the game is: see `ambience`. */
export const AMBIENCE_RATE = 22050;
export const AMBIENCE_SECONDS = 60;

/** `filter` with a cutoff that moves: `frequency(t)` in Hz at `t` seconds, worked out again every 256 samples. */
function sweep(x: Float32Array, rate: number, type: Shape, frequency: (t: number) => number, q: number) {
  const block = 256;
  let state: number[] = [0, 0, 0, 0];
  for (let start = 0; start < x.length; start += block) {
    const part = x.subarray(start, Math.min(x.length, start + block));
    state = filterFrom(part, rate, type, frequency(start / rate), q, state);
  }
  return x;
}

/** A plain reverb (Schroeder's: four combs side by side, then two all-passes): the far end of a big, hard space. */
function reverb(x: Float32Array, rate: number, seconds: number): Float32Array {
  const out = new Float32Array(x.length);
  for (const delay of [0.0297, 0.0371, 0.0411, 0.0437]) {
    const d = Math.floor(delay * rate);
    const g = 10 ** ((-3 * delay) / seconds);
    const line = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) line[i] = x[i]! + (i >= d ? g * line[i - d]! : 0);
    for (let i = 0; i < x.length; i++) out[i]! += line[i]! / 4;
  }
  for (const [delay, g] of [[0.005, 0.7], [0.0017, 0.7]] as const) {
    const d = Math.floor(delay * rate);
    const input = out.slice();
    for (let i = 0; i < out.length; i++) out[i] = -g * input[i]! + (i >= d ? input[i - d]! + g * out[i - d]! : 0);
  }
  return out;
}

/**
 * The game's own ambience, as a zombie mod plays one under every map, whatever the map: `AMBIENCE_SECONDS` that loop
 * with no seam. Dark and with no key: a rumble of low partials, most of it under 150 Hz, that swells and falls back
 * over tens of seconds; wind through the base; a low cluster of three notes a semitone apart, C#, D and D#; and now and
 * then, far off in a big hard space, metal groaning, something shrieking, a few ticks.
 */
export function ambience(rate = AMBIENCE_RATE, seconds = AMBIENCE_SECONDS): Float32Array {
  const rnd = random(1987);
  const fade = 2;
  const n = Math.floor((seconds + fade) * rate);
  const out = new Float32Array(n);
  const tau = 2 * Math.PI;
  // Every slow change goes round a whole number of times in the loop, so its end meets its start.
  const slow = (cycles: number, phase: number, t: number) => Math.sin((tau * cycles * t) / seconds + phase);
  const noise = () => new Float32Array(n).map(() => rnd() * 2 - 1);

  const rumble = filter(filter(noise(), rate, "lowpass", 70), rate, "lowpass", 70);
  // The base's low throat: noise between 150 and 400 Hz.
  const throat = filter(filter(noise(), rate, "lowpass", 380), rate, "highpass", 150);
  const wind = sweep(noise(), rate, "bandpass", (t) => 520 + 260 * slow(3, 1, t) + 120 * slow(7, 2, t), 1.1);
  // Each voice, as a phasor turned a step at a time (much quicker than a sine each), with how loud it is: a partial of
  // the rumble, or a harmonic of a note of the cluster. None is over 600 Hz, so they are worked out every `SKIP`
  // samples, and drawn as straight lines between.
  const SKIP = 4;
  const voices = [
    ...[27.5, 30.9, 36.7, 41.2, 46.2, 51.9, 61.7, 103.8, 116.5].map((f) => ({ f: f * (0.99 + 0.02 * rnd()), level: 0.05, cycles: 2 + Math.floor(rnd() * 6), phase: rnd() * tau })),
    ...[69.3, 73.4, 77.8].flatMap((f, k) => [1, 2, 3, 4, 5].map((h) => ({ f: f * h, level: 0.11 / h, cycles: 5 + k, phase: k + h }))),
  ].map((v) => ({ ...v, c: Math.cos(v.phase), s: Math.sin(v.phase), dc: Math.cos((tau * v.f * SKIP) / rate), ds: Math.sin((tau * v.f * SKIP) / rate) }));
  const block = 256;
  let [before, after] = [0, 0];
  for (let start = 0; start < n; start += block) {
    // What changes slowly is worked out once a block.
    const t = start / rate;
    // Uneven swells, about 4 dB either way: three slow waves that seldom line up.
    const swell = 10 ** ((2.5 * slow(3, 0.3, t) + 1.8 * slow(7, 1.7, t) + 1.2 * slow(11, 4.1, t)) / 20);
    const gusts = 0.7 + 0.3 * slow(5, 0.5, t);
    const levels = voices.map((v) => v.level * (0.6 + 0.4 * slow(v.cycles, v.phase, t)));
    for (let i = start; i < Math.min(n, start + block); i++) {
      if (i % SKIP === 0) {
        before = after;
        after = 0;
        for (let k = 0; k < voices.length; k++) {
          const v = voices[k]!;
          const c = v.c * v.dc - v.s * v.ds;
          v.s = v.s * v.dc + v.c * v.ds;
          v.c = c;
          after += v.s * levels[k]!;
        }
      }
      const tone = before + ((after - before) * (i % SKIP)) / SKIP;
      out[i] = swell * (7 * rumble[i]! + tone + 1.6 * throat[i]! + 0.3 * wind[i]! * gusts);
    }
  }
  filter(out, rate, "lowpass", 1900);

  // What happens far off, then the space it happens in.
  const far = new Float32Array(n);
  const groan = (at: number) => {
    const length = 2 + rnd() * 1.5;
    const [from, to] = [1300 + rnd() * 900, 900 + rnd() * 400];
    const x = new Float32Array(Math.floor(length * rate)).map(() => rnd() * 2 - 1);
    sweep(x, rate, "bandpass", (t) => from + (to - from) * (t / length), 14);
    for (let i = 0; i < x.length; i++) far[Math.floor(at * rate) + i]! += 1.6 * x[i]! * Math.sin((Math.PI * i) / x.length) ** 2;
  };
  const shriek = (at: number) => {
    const length = 1 + rnd() * 0.6;
    const x = new Float32Array(Math.floor(length * rate));
    let phase = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / rate;
      phase += (tau * (880 - 300 * (t / length) + 25 * Math.sin(tau * 6 * t))) / rate;
      x[i] = ((phase / tau) % 1) * 2 - 1;
    }
    filter(x, rate, "bandpass", 1500, 1.5);
    for (let i = 0; i < x.length; i++) far[Math.floor(at * rate) + i]! += 0.35 * x[i]! * Math.min(1, (i / x.length) * 8) * (1 - i / x.length) ** 1.5;
  };
  const ticks = (at: number) => {
    for (let k = 0; k < 8; k++) {
      const start = Math.floor((at + rnd() * 3) * rate);
      const level = 0.15 + 0.2 * rnd();
      for (let i = 0; i < rate * 0.004; i++) far[start + i]! += level * (rnd() * 2 - 1) * Math.exp(-i / (rate * 0.0008));
    }
  };
  for (const [at, what] of [[6, groan], [14.5, ticks], [21, shriek], [33, groan], [41, ticks], [50.5, groan]] as const) what(at + rnd());
  filter(far, rate, "highpass", 300);
  const wet = reverb(far, rate, 3.2);
  filter(wet, rate, "lowpass", 3500);
  for (let i = 0; i < n; i++) out[i]! += 0.25 * far[i]! + wet[i]!;

  // The last `fade` seconds, rendered on past the loop, are laid over its start.
  const loop = out.slice(0, Math.floor(seconds * rate));
  const over = Math.floor(fade * rate);
  for (let i = 0; i < over; i++) {
    const k = i / over;
    loop[i] = loop[i]! * Math.sin((k * Math.PI) / 2) + out[loop.length + i]! * Math.cos((k * Math.PI) / 2);
  }
  const top = loop.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  for (let i = 0; i < loop.length; i++) loop[i]! *= 0.8 / top;
  return loop;
}

/** Every sound of the bank, at the audio's sample `rate`. */
export function renderBank(rate: number): Bank {
  const steps = Object.fromEntries(SURFACES.map((surface, s) => [surface, Array.from({ length: VARIANTS }, (_, i) => footstep(surface, rate, 101 + s * 17 + i))])) as Bank["steps"];
  const buttons = Object.fromEntries(Object.entries(PANEL).map(([name, make]) => [name, make(rate)])) as Record<Panel, Float32Array>;
  const signals = Object.fromEntries(Object.entries(SIGNALS).map(([name, make]) => [name, make(rate)])) as Record<Signal, Float32Array>;
  const variants = (make: (rate: number, seed: number) => Float32Array, seed: number) => Array.from({ length: VARIANTS }, (_, i) => make(rate, seed + i));
  return {
    steps,
    gun: variants(gunshot, 911),
    reload: reload(rate),
    scream: variants(scream, 1301),
    accepted: NOTES.map((_, tier) => accepted(rate, tier)),
    keys: variants(key, 1501),
    faults: variants(fault, 1601),
    letters: variants(letter, 1701),
    deck: deck(rate),
    snow: snow(rate),
    ...buttons,
    ...signals,
  };
}
