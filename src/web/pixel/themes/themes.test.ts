import { expect, test } from "bun:test";
import { LANGUAGES, wordsIn } from "../../../shared/language";
import { PALETTE } from "../frame";
import { CLIMB, COLORS, LEVEL, SECTION, SHAFT, STAIRS, drawSection } from "./mars";
import { BASE_COLORS, THEMES, riseAt, themeOf } from ".";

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

test("the Mars base climbs a floor up the shutter hall's stairs and another in the lift, and the next run starts where it ended", () => {
  const mars = THEMES.find((theme) => theme.id === "mars")!;
  const car = (up: number) => (_: number, section: number) => (section === 5 ? up : 0);
  expect(mars.name).toBe("ze_mars_escape_p");
  expect(riseAt(mars, -10)).toBe(0);
  expect(riseAt(mars, SECTION + 100)).toBe(0);
  // Step by step up the stairs, each a few rows higher than the last, to the landing a floor up.
  const steps = Array.from({ length: STAIRS.steps }, (_, i) => riseAt(mars, STAIRS.from + i * STAIRS.step + 1));
  expect(steps).toEqual(steps.map((_, i) => (i + 1) * STAIRS.rise));
  expect(steps.at(-1)).toBe(LEVEL);
  expect(riseAt(mars, 3 * SECTION + 100)).toBe(LEVEL);
  // In the shaft the floor is the car's, as high as it has gone; past it, a floor up.
  expect(riseAt(mars, SHAFT.from + 50, car(0))).toBe(LEVEL);
  expect(riseAt(mars, SHAFT.from + 50, car(0.5))).toBe(LEVEL + LEVEL / 2);
  expect(riseAt(mars, SHAFT.from + 50, car(1))).toBe(CLIMB);
  expect(riseAt(mars, 7 * SECTION + 20)).toBe(CLIMB);
  expect(riseAt(mars, 8 * SECTION + 20)).toBe(CLIMB);
  expect(riseAt(mars, 8 * SECTION + STAIRS.from + 100)).toBe(CLIMB + LEVEL);
});

test("the Mars base is drawn a floor up where it has climbed, with the lift's car where it has gone", () => {
  const plate = COLORS.findIndex(([name]) => name === "S5");
  const [height, ground] = [180 + CLIMB, 150 + CLIMB];
  // The concrete tunnel's walking surface is a floor up, the vending room's blue one two.
  expect(drawSection(3, height, ground).color[(ground - LEVEL) * 240 + 140]).toBe(plate);
  expect(drawSection(6, height, ground).color[(ground - CLIMB) * 240 + 60]).toBe(COLORS.findIndex(([name]) => name === "B3"));
  // The track over the car's door, 100 rows over its floor: the floor in, and then a floor up.
  const track = COLORS.findIndex(([name]) => name === "S4");
  const x = (SHAFT.from % SECTION) + 60;
  expect(drawSection(5, height, ground, 0).color[(ground - LEVEL - 100) * 240 + x]).toBe(track);
  expect(drawSection(5, height, ground, 1).color[(ground - CLIMB - 100) * 240 + x]).toBe(track);
  expect(drawSection(5, height, ground, 1).color[(ground - LEVEL - 100) * 240 + x]).not.toBe(track);
});
