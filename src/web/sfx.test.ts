import { describe, expect, test } from "bun:test";
import { AMBIENCE_RATE, AMBIENCE_SECONDS, SURFACES, VARIANTS, ambience, renderBank } from "./sfx";

const bank = renderBank(48000);
const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const loudness = (x: Float32Array, from: number, to: number) => Math.sqrt(x.slice(from * 48, to * 48).reduce((sum, v) => sum + v * v, 0) / ((to - from) * 48));

test("every surface has its footsteps, each heard, none clipping, no two the same", () => {
  for (const surface of SURFACES) {
    const steps = bank.steps[surface];
    expect(steps).toHaveLength(VARIANTS);
    for (const step of steps) {
      expect(step.every(Number.isFinite)).toBe(true);
      expect(peak(step)).toBeGreaterThan(0.5);
      expect(peak(step)).toBeLessThanOrEqual(1);
    }
    expect(steps[0]).not.toEqual(steps[1]);
  }
});

test("a metal floor rings on after the toe is down, where concrete is dead", () => {
  const ring = (surface: (typeof SURFACES)[number]) => loudness(bank.steps[surface][0]!, 120, 180) / loudness(bank.steps[surface][0]!, 0, 20);
  expect(ring("metal")).toBeGreaterThan(3 * ring("concrete"));
});

test("a gunshot is sharp: loud in its first 20 ms, at least 20 dB down 60 ms on", () => {
  for (const shot of bank.gun) {
    expect(peak(shot)).toBeLessThanOrEqual(1);
    expect(loudness(shot, 60, 100) / loudness(shot, 0, 20)).toBeLessThan(0.1);
  }
});

test("the reload is about a second of clicks", () => {
  expect(bank.reload.length / 48000).toBeGreaterThan(1);
  expect(loudness(bank.reload, 970, 1010)).toBeGreaterThan(loudness(bank.reload, 300, 500));
});

test("a scream is loud from its start, held over a second, and fades out at the end", () => {
  expect(bank.scream).toHaveLength(VARIANTS);
  expect(bank.scream[0]).not.toEqual(bank.scream[1]);
  for (const scream of bank.scream) {
    const ms = (scream.length / 48000) * 1000;
    expect(ms).toBeGreaterThan(1200);
    expect(peak(scream)).toBeLessThanOrEqual(1);
    const held = loudness(scream, 200, 400);
    expect(loudness(scream, 5, 25)).toBeGreaterThan(held / 2);
    expect(loudness(scream, 700, 900)).toBeGreaterThan(held / 2);
    expect(loudness(scream, ms - 20, ms)).toBeLessThan(held / 4);
  }
});

test("the trigger is three beeps cut hard on and off, silent between them", () => {
  const t = bank.trigger;
  for (const [from, to] of [[10, 30], [65, 85], [125, 165]] as const) expect(loudness(t, from, to)).toBeGreaterThan(0.2);
  for (const [from, to] of [[42, 54], [97, 108]] as const) expect(loudness(t, from, to)).toBeLessThan(0.01);
});

test("a wrong guess's buzzer is low and long after its two ticks, and grates", () => {
  const d = bank.denied;
  expect(loudness(d, 200, 480)).toBeGreaterThan(3 * loudness(d, 10, 90));
  // The two tones a semitone and a bit apart beat about 11 times a second: the buzz's loudness wavers.
  const slices = Array.from({ length: 56 }, (_, i) => loudness(d, 200 + i * 5, 205 + i * 5));
  expect(Math.max(...slices) / Math.min(...slices)).toBeGreaterThan(1.3);
});

describe("the ambience", () => {
  const loop = ambience();
  const rate = AMBIENCE_RATE;

  test("is a minute long and loops with no seam: its end runs on into its start as smoothly as anywhere else", () => {
    expect(loop.length).toBe(AMBIENCE_SECONDS * rate);
    let typical = 0;
    for (let i = 1; i < loop.length; i++) typical += Math.abs(loop[i]! - loop[i - 1]!);
    typical /= loop.length - 1;
    expect(Math.abs(loop[0]! - loop.at(-1)!)).toBeLessThan(6 * typical);
  });

  test("is dark: most of it under 150 Hz, as a zombie mod's ambience is", () => {
    // Two one-pole low-passes at 150 Hz: what is left is the low end.
    const k = 1 - Math.exp((-2 * Math.PI * 150) / rate);
    let [a, b, low, all] = [0, 0, 0, 0];
    for (const x of loop) {
      a += k * (x - a);
      b += k * (a - b);
      low += b * b;
      all += x * x;
    }
    expect(low / all).toBeGreaterThan(0.4);
  });

  test("swells and falls back over tens of seconds", () => {
    const tens = Array.from({ length: 12 }, (_, i) => Math.sqrt(loop.slice(i * 5 * rate, (i + 1) * 5 * rate).reduce((sum, x) => sum + x * x, 0) / (5 * rate)));
    const db = 20 * Math.log10(Math.max(...tens) / Math.min(...tens));
    expect(db).toBeGreaterThan(3);
    expect(db).toBeLessThan(12);
  });
});

test("every button of the panel is heard and none clips", () => {
  for (const name of ["trigger", "denied", "blip", "start", "cracked", "alarm", "ready", "unready"] as const) {
    expect(peak(bank[name])).toBeGreaterThan(0.5);
    expect(peak(bank[name])).toBeLessThanOrEqual(1);
  }
});

test("a trigger taken beeps once for each tier the answer reached, a miss's once and a Solo's six times", () => {
  expect(bank.accepted).toHaveLength(6);
  bank.accepted.forEach((sound, tier) => {
    // Each beep starts 65 ms after the one before: count the 5 ms slices that go from quiet to loud.
    const slices = Array.from({ length: Math.floor(sound.length / 240) }, (_, i) => loudness(sound, i * 5, i * 5 + 5));
    const starts = slices.filter((v, i) => v > 0.1 && (i === 0 || slices[i - 1]! <= 0.1)).length;
    expect(starts).toBe(tier + 1);
  });
});

test("every signal outside the panel is heard and none clips", () => {
  for (const name of ["notch", "pulse", "klaxon", "dropout", "poweroff", "scare"] as const) {
    expect(bank[name].every(Number.isFinite)).toBe(true);
    expect(peak(bank[name])).toBeGreaterThan(0.5);
    expect(peak(bank[name])).toBeLessThanOrEqual(1);
  }
  for (const variants of [bank.keys, bank.faults, bank.letters]) {
    expect(variants).toHaveLength(VARIANTS);
    expect(variants[0]).not.toEqual(variants[1]);
    for (const sound of variants) expect(peak(sound)).toBeLessThanOrEqual(1);
  }
});

test("the alarm's heartbeat is two thumps, the second softer, quiet between them", () => {
  const p = bank.pulse;
  const lub = loudness(p, 0, 40);
  const dub = loudness(p, 170, 210);
  expect(dub).toBeLessThan(lub);
  expect(dub).toBeGreaterThan(lub / 4);
  expect(loudness(p, 130, 165)).toBeLessThan(dub / 2);
});

test("the failing set's noise and the static loop with no seam", () => {
  for (const loop of [bank.deck, bank.snow]) {
    expect(peak(loop)).toBeLessThanOrEqual(1);
    let typical = 0;
    for (let i = 1; i < loop.length; i++) typical += Math.abs(loop[i]! - loop[i - 1]!);
    typical /= loop.length - 1;
    expect(Math.abs(loop[0]! - loop.at(-1)!)).toBeLessThan(6 * typical);
  }
});
