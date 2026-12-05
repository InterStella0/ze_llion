import { expect, test } from "bun:test";
import { LANGUAGES, wordsIn } from "../../../shared/language";
import { NAME_COLORS, PALETTE } from "../frame";
import { CLIMB, COLORS, LEVEL, RAISE, RAMP, SECTION, SHAFT, STAIRS, UPSTAIRS, drawSection } from "./mars";
import { SURFACES } from "../../sfx";
import { BASE_COLORS, THEMES, riseAt, surfaceAt, themeOf } from ".";

test("the themes' colours come after the game's 22, each theme's void being the game's own, and the name's after them", () => {
  expect(PALETTE).toHaveLength(BASE_COLORS + THEMES.reduce((sum, theme) => sum + theme.colors.length - 1, 0) + NAME_COLORS.length);
  expect(PALETTE.slice(-NAME_COLORS.length)).toEqual(NAME_COLORS);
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

test("the Mars base climbs a floor up the shutter hall's stairs, another in the lift and up the ramp into the bunker, and the next run starts where it ended", () => {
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
  expect(riseAt(mars, SHAFT.from + 50, car(1))).toBe(UPSTAIRS);
  expect(riseAt(mars, 6 * SECTION + 100)).toBe(UPSTAIRS);
  // Up the ramp half a row a column, to the bunker's floor; the next run of the base goes on from there.
  expect(riseAt(mars, RAMP.from - 1)).toBe(UPSTAIRS);
  expect(riseAt(mars, RAMP.from + RAMP.run / 2)).toBe(UPSTAIRS + RAISE / 2);
  expect(riseAt(mars, RAMP.from + RAMP.run)).toBe(CLIMB);
  expect(riseAt(mars, RAMP.to)).toBe(CLIMB);
  expect(CLIMB).toBe(UPSTAIRS + RAISE);
  expect(riseAt(mars, 8 * SECTION + 20)).toBe(CLIMB);
  expect(riseAt(mars, 8 * SECTION + STAIRS.from + 100)).toBe(CLIMB + LEVEL);
});

test("the Mars base is drawn a floor up where it has climbed, with the lift's car where it has gone", () => {
  const plate = COLORS.findIndex(([name]) => name === "S5");
  const [height, ground] = [180 + CLIMB, 150 + CLIMB];
  // The concrete tunnel's walking surface is a floor up, the vending room's blue one two, the bunker's sand up its ramp.
  expect(drawSection(3, height, ground).color[(ground - LEVEL) * 240 + 140]).toBe(plate);
  expect(drawSection(6, height, ground).color[(ground - UPSTAIRS) * 240 + 60]).toBe(COLORS.findIndex(([name]) => name === "B3"));
  expect(drawSection(7, height, ground).color[(ground - CLIMB) * 240 + 160]).toBe(COLORS.findIndex(([name]) => name === "D0"));
  // The track over the car's door, 100 rows over its floor: the floor in, and then a floor up.
  const track = COLORS.findIndex(([name]) => name === "S4");
  const x = (SHAFT.from % SECTION) + 60;
  expect(drawSection(5, height, ground, 0).color[(ground - LEVEL - 100) * 240 + x]).toBe(track);
  expect(drawSection(5, height, ground, 1).color[(ground - UPSTAIRS - 100) * 240 + x]).toBe(track);
  expect(drawSection(5, height, ground, 1).color[(ground - LEVEL - 100) * 240 + x]).not.toBe(track);
});

test("the bunker's floor door slides across the ramp's opening, from open to shut", () => {
  const [height, ground] = [180 + CLIMB, 150 + CLIMB];
  const floor = ground - CLIMB;
  // Just right of the opening's left edge, at the bunker's floor: over the ramp while open, the door's steel once shut.
  const x = (RAMP.from % SECTION) + 10;
  const steel = COLORS.findIndex(([name]) => name === "S5");
  expect(drawSection(7, height, ground, 0).color[floor * 240 + x]).not.toBe(steel);
  expect(drawSection(7, height, ground, 1).color[floor * 240 + x]).toBe(steel);
});

test("a map's floors name the game's own surfaces, in order, from its way in", () => {
  for (const theme of THEMES) {
    expect(theme.surfaces[0]!.from).toBe(0);
    for (const [i, one] of theme.surfaces.entries()) {
      expect(SURFACES).toContain(one.surface);
      if (i) expect(one.from).toBeGreaterThan(theme.surfaces[i - 1]!.from);
    }
  }
});

test("the Mars base's footsteps go with its floors, and again on its next run", () => {
  const mars = THEMES.find((theme) => theme.id === "mars")!;
  const length = SECTION * mars.sections;
  const at = (along: number) => [surfaceAt(mars, along), surfaceAt(mars, along + length)];
  expect(at(20)).toEqual(["metal", "metal"]);
  expect(at(SECTION + 100)).toEqual(["dirt", "dirt"]);
  expect(at(STAIRS.from + 4)).toEqual(["grate", "grate"]);
  expect(at(3 * SECTION + 100)).toEqual(["concrete", "concrete"]);
  expect(at((SHAFT.from + SHAFT.to) / 2)).toEqual(["grate", "grate"]);
  expect(at(6 * SECTION + 100)).toEqual(["tile", "tile"]);
  expect(at(RAMP.from + 10)).toEqual(["metal", "metal"]);
  expect(at(RAMP.to)).toEqual(["concrete", "concrete"]);
});
