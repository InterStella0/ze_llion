import { expect, test } from "bun:test";
import { LANGUAGES, wordsIn } from "../../../shared/language";
import { PALETTE } from "../frame";
import { COLORS, drawSection } from "./mars";
import { BASE_COLORS, THEMES, themeOf } from ".";

test("the themes' colours come after the game's 22, each theme's void being the game's own", () => {
  expect(PALETTE).toHaveLength(BASE_COLORS + THEMES.reduce((sum, theme) => sum + theme.colors.length - 1, 0));
  for (const theme of THEMES) expect(theme.colors[0]).toBe(PALETTE[0]!);
});

test("every day has a theme, and the days take them in turn", () => {
  const days = ["2026-11-24", "2026-11-25", "2026-12-04", "2027-06-01"];
  for (const day of days) expect(THEMES).toContain(themeOf(day)!);
  expect(themeOf("2026-11-24")).toBe(THEMES[0]!);
});

test("each place of a theme is named in every language", () => {
  for (const language of LANGUAGES) for (const theme of THEMES) expect(wordsIn(language).dive.places[theme.id]).toHaveLength(theme.sections);
});

test("a section of the Mars base is drawn at any height, the floor where it is asked for", () => {
  const plate = COLORS.findIndex(([name]) => name === "S5");
  for (const [height, floor] of [[180, 150], [300, 270], [400, 160]] as const) {
    const { color, glow } = drawSection(1, height, floor);
    expect(color).toHaveLength(240 * height);
    expect(glow).toHaveLength(240 * height);
    // The walking surface of the cargo bay, away from the crates' shadows.
    expect(color[floor * 240 + 20]).toBe(plate);
  }
});
