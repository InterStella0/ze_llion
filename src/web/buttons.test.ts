import { expect, test } from "bun:test";
import { BUTTON_NAMES, renderButton } from "./buttons";
import { DENIED, THEMES } from "./pixel/themes";

const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

test("every button is heard, none clips, and each is as long as the button it is modelled on", () => {
  // Seconds, as measured off each.
  const lengths: Record<string, number> = { blip1: 0.11, button1: 1.08, button2: 0.7, lever2: 1.98, button15: 0.022 };
  for (const name of BUTTON_NAMES) {
    const sound = renderButton(name, 48000);
    expect(sound.every(Number.isFinite)).toBe(true);
    expect(peak(sound)).toBeGreaterThan(0.2);
    expect(peak(sound)).toBeLessThanOrEqual(1);
    if (lengths[name]) expect(Math.abs(sound.length / 48000 - lengths[name])).toBeLessThan(0.01);
  }
});

test("no two buttons are the same samples", () => {
  const rendered = BUTTON_NAMES.map((name) => renderButton(name, 22050));
  for (let i = 0; i < rendered.length; i++)
    for (let j = i + 1; j < rendered.length; j++) {
      const same = rendered[i]!.length === rendered[j]!.length && rendered[i]!.every((v, k) => v === rendered[j]![k]);
      expect([BUTTON_NAMES[i], BUTTON_NAMES[j], same]).toEqual([BUTTON_NAMES[i], BUTTON_NAMES[j], false]);
    }
});

test("every map presses buttons of the bank as its prompts come up, and refuses a wrong guess with a refusing one", () => {
  for (const theme of THEMES) {
    expect(theme.buttons.pressed.length).toBeGreaterThan(1);
    expect(theme.buttons.denied.length).toBeGreaterThan(0);
    for (const name of [...theme.buttons.pressed, ...theme.buttons.denied]) expect(BUTTON_NAMES).toContain(name);
    for (const name of theme.buttons.pressed) expect(DENIED).not.toContain(name);
  }
  expect(DENIED).toEqual(["button2", "button8", "combine_button_locked"]);
});
