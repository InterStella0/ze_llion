import { expect, test } from "bun:test";
import { LANGUAGES, wordsIn } from "./language";
import { TIERS } from "./types";

// The compiler checks that every language has every key; it cannot check how long the lists are.
test("every language names every tier", () => {
  for (const language of LANGUAGES) {
    expect(wordsIn(language).dive.tiers).toHaveLength(Object.keys(TIERS).length);
  }
});
