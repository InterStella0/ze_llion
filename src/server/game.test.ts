import { expect, test } from "bun:test";
import { SUIT } from "../shared/suits";
import type { Pack } from "../shared/types";
import { DEV_PACK_ID, buildIndex, judge, named, nearestAnswer, normalize, pickPrompts, playable, typos } from "./game";
import { loadDevPack } from "./devpack";
import { loadBuiltIn } from "./packs";

// A few prompts cut from the built-in packs, which are not kept in git.
const index = buildIndex(Object.values(await loadBuiltIn(`${import.meta.dir}/fixtures/packs`)).flat());
const ASIA = "geography/asia-countries";

test("normalize ignores case, accents, punctuation, spaces and a leading 'the'", () => {
  expect(normalize("  The Pont-l'Évêque ")).toBe("pontleveque");
  expect(normalize("TIMOR LESTE")).toBe(normalize("Timor-Leste"));
});

test("normalize keeps other scripts, and the marks that tell their words apart", () => {
  expect(normalize("Ελλάδα")).toBe("ελλάδα".normalize("NFD"));
  expect(normalize("かぎ")).not.toBe(normalize("かき"));
  expect(normalize("ソウル!")).toBe("ソウル");
});

test("normalize reads traditional and simplified Chinese as the same characters", () => {
  expect(normalize("關")).toBe(normalize("关"));
  expect(normalize("臺灣")).toBe(normalize("台湾"));
  expect(judge(index, "zh-geography/asia-countries", "韓國")?.answer).toBe("韩国");
});

test("named finds the answers a text names as whole words, or anywhere for Chinese", () => {
  const pack: Pack = {
    id: "test",
    name: "Test",
    prompts: [{ id: "one", text: "Name a place", answers: [{ text: "Timor-Leste", tier: "gem" }, { text: "Chad", tier: "uncommon" }, { text: "台湾", tier: "rare" }] }],
  };
  const entry = buildIndex([pack]).get("test/one")!;
  const names = (text: string) => named(entry, text).map((answer) => answer.text);
  expect(names("what about the TIMOR leste?")).toEqual(["Timor-Leste"]);
  expect(names("chadwick is no answer")).toEqual([]);
  expect(names("Chad, surely")).toEqual(["Chad"]);
  expect(names("是臺灣吧")).toEqual(["台湾"]);
});

test("a correct answer returns the pack's spelling and its rarity", () => {
  const verdict = judge(index, ASIA, "  taiwan ");
  expect(verdict?.answer).toBe("Taiwan");
  expect(verdict?.rarity).toBeGreaterThan(judge(index, ASIA, "China")!.rarity);
});

test("an alias counts as the answer it belongs to", () => {
  expect(judge(index, ASIA, "East Timor")?.answer).toBe("Timor-Leste");
});

test("a wrong answer scores nothing", () => {
  expect(judge(index, ASIA, "USA")).toEqual({ answer: null, rarity: 0 });
  expect(judge(index, ASIA, "")).toEqual({ answer: null, rarity: 0 });
});

test("an unknown prompt is reported as null", () => {
  expect(judge(index, "nope/nope", "China")).toBeNull();
  expect(nearestAnswer(index, "nope/nope", 50)).toBeNull();
});

test("the nearest answer to some points is a correct answer of the tier nearest them", () => {
  const rarest = judge(index, ASIA, nearestAnswer(index, ASIA, 100)!)!;
  const commonest = judge(index, ASIA, nearestAnswer(index, ASIA, 1)!)!;
  expect(commonest.rarity).toBe(10);
  expect(rarest.rarity).toBeGreaterThan(60);
  expect(judge(index, ASIA, nearestAnswer(index, ASIA, 30)!)?.rarity).toBe(30);
});

test("the nearest answer is never one already given", () => {
  const first = nearestAnswer(index, ASIA, 10)!;
  const second = nearestAnswer(index, ASIA, 10, [first]);
  expect(second).not.toBe(first);
  expect(judge(index, ASIA, second!)?.answer).toBe(second);
});

test("a round of developer mode's pack alone asks its prompts in its order, every time", async () => {
  const dev = await loadDevPack();
  expect(dev.id).toBe(DEV_PACK_ID);
  const order = dev.prompts.map((prompt) => `${DEV_PACK_ID}/${prompt.id}`);
  const devIndex = buildIndex([dev]);
  for (let i = 0; i < 3; i++) expect(pickPrompts(devIndex, order.length).map((prompt) => prompt.id)).toEqual(order);
  // Beside another pack it is drawn from as any other.
  expect(new Set(pickPrompts(new Map([...devIndex, ...index]), 7).map((prompt) => prompt.id)).size).toBe(7);
});

test("pickPrompts returns distinct prompts", () => {
  const prompts = pickPrompts(index, 10);
  expect(prompts).toHaveLength(10);
  expect(new Set(prompts.map((prompt) => prompt.id)).size).toBe(10);
});

test("pickPrompts gives every pack a place, the big ones most, and a tiny pack seldom a second", () => {
  const pack = (id: string, size: number): Pack => ({
    id,
    name: id,
    prompts: Array.from({ length: size }, (_, n) => ({ id: `p${n}`, text: "Name one", answers: [{ text: "a", tier: "common" }] })),
  });
  const dives = (packs: Pack[]) => {
    const many = buildIndex(packs);
    return Array.from({ length: 2000 }, () => pickPrompts(many, 10).map((prompt) => prompt.id.split("/")[0]!));
  };
  const average = (all: string[][], id: string) => all.reduce((sum, ids) => sum + ids.filter((one) => one === id).length, 0) / all.length;

  const lopsided = dives([pack("big", 50), pack("a", 10), pack("b", 10), pack("c", 10), pack("d", 10)]);
  expect(lopsided.every((ids) => new Set(ids).size === 5)).toBe(true);
  expect(average(lopsided, "big")).toBeGreaterThan(3);
  expect(average(lopsided, "a")).toBeLessThan(2);

  const tiny = dives([pack("big1", 30), pack("big2", 30), pack("big3", 30), pack("tiny", 3)]);
  expect(average(tiny, "tiny")).toBeLessThan(1.4);
});

test("pickPrompts asks one prompt of a family while there are others, and never two of one family in a row", () => {
  const answers = [{ text: "a", tier: "common" as const }, { text: "b", tier: "gem" as const }];
  const family = buildIndex([{
    id: "ze",
    name: "ZE",
    prompts: [
      ...["ak47", "awp", "negev", "m249", "p90"].map((gun) => ({ id: `spawns-${gun}`, text: `Spawns ${gun}`, family: "spawns-weapon", answers })),
      ...Array.from({ length: 8 }, (_, n) => ({ id: `other-${n}`, text: `Other ${n}`, answers })),
    ],
  }]);
  const spawns = (prompts: { id: string }[]) => prompts.filter((prompt) => prompt.id.startsWith("ze/spawns-")).length;
  for (let i = 0; i < 200; i++) expect(spawns(pickPrompts(family, 7))).toBeLessThanOrEqual(1);
  // Asked for every prompt, all five come, none right after another.
  for (let i = 0; i < 200; i++) {
    const all = pickPrompts(family, family.size).map((prompt) => prompt.id.startsWith("ze/spawns-"));
    expect(all.filter(Boolean)).toHaveLength(5);
    expect(all.some((spawn, j) => spawn && all[j + 1])).toBe(false);
  }
  // A family a room's dive has asked already waits too.
  for (let i = 0; i < 50; i++) expect(spawns(pickPrompts(family, 7, new Set(["ze/spawns-weapon"])))).toBe(0);
  // The same family's id in another pack is another family.
  expect(buildIndex([{ id: "x", name: "X", prompts: [{ id: "q", text: "Q", family: "spawns-weapon", answers }] }]).get("x/q")?.family).toBe("x/spawns-weapon");
});

test("a swarm asks prompts marked for it, and an unmarked one with answers enough that players know; other modes, the rest", () => {
  const answers = (known: number, rare: number) => [
    ...Array.from({ length: known }, (_, i) => ({ text: `known ${i}`, tier: "familiar" as const })),
    ...Array.from({ length: rare }, (_, i) => ({ text: `rare ${i}`, tier: "gem" as const })),
  ];
  const marked = buildIndex([{
    id: "p",
    name: "P",
    prompts: [
      { id: "unmarked-fit", text: "Q", answers: answers(10, 10) },
      { id: "unmarked-short", text: "Q", answers: answers(10, 9) },
      { id: "unmarked-obscure", text: "Q", answers: answers(9, 100) },
      { id: "normal", text: "Q", play: ["normal"], answers: answers(10, 10) },
      { id: "swarm", text: "Q", play: ["swarm"], answers: answers(1, 1) },
      { id: "both", text: "Q", play: ["swarm", "normal"], answers: answers(1, 1) },
    ],
  }]);
  expect([...playable(marked, "swarm").keys()]).toEqual(["p/unmarked-fit", "p/swarm", "p/both"]);
  expect([...playable(marked, "normal").keys()]).toEqual(["p/unmarked-fit", "p/unmarked-short", "p/unmarked-obscure", "p/normal", "p/both"]);
});

test("typos counts letters added, dropped, changed and swapped", () => {
  expect(typos("spaghetti", "spaghetti")).toBe(0);
  expect(typos("spaghetti", "spagetti")).toBe(1);
  expect(typos("israel", "isreal")).toBe(1);
  expect(typos("philippines", "phillipines")).toBe(2);
});

test("a misspelling counts as the answer it is nearest to", () => {
  expect(judge(index, ASIA, "Kazakstan")?.answer).toBe("Kazakhstan");
  expect(judge(index, ASIA, "Isreal")?.answer).toBe("Israel");
  expect(judge(index, ASIA, "Phillipines")?.answer).toBe("Philippines");
  expect(judge(index, "food/pasta", "spagetti")?.answer).toBe("Spaghetti");
});

test("a misspelling is refused when it is too far off, too short to be sure of, or could be two answers", () => {
  const only = (...texts: string[]): Pack[] => [
    { id: "p", name: "P", prompts: [{ id: "q", text: "Q", answers: texts.map((text) => ({ text, tier: "gem" as const })) }] },
  ];
  const wrong = { answer: null, rarity: 0 };
  expect(judge(index, ASIA, "Irak")).toEqual(wrong);
  expect(judge(index, ASIA, "Kazakstaan")?.answer).toBe("Kazakhstan");
  expect(judge(index, ASIA, "Kasakstaan")).toEqual(wrong);
  expect(judge(buildIndex(only("Slovenia", "Peach")), "p/q", "Slovakia")).toEqual(wrong);
  expect(judge(buildIndex(only("Slovenia", "Peach")), "p/q", "Beach")).toEqual(wrong);
  expect(judge(buildIndex(only("Apollo 11", "Apollo 13")), "p/q", "Apollo 12")).toEqual(wrong);
  expect(judge(buildIndex(only("Marten", "Martin")), "p/q", "Martan")).toEqual(wrong);
  expect(judge(buildIndex(only("Marten", "Martin")), "p/q", "Martinn")?.answer).toBe("Martin");
});

test("a map name completes from its first whole words, to the map every other match is a variant of", () => {
  const maps: Pack = {
    id: "ze",
    name: "ZE",
    prompts: [
      {
        id: "p",
        text: "Name a map that starts with ze_p",
        answers: [
          { text: "ze_pirates_port_royal", aliases: ["pirates port royal", "ze_pirates_port_royal_v5_6"], tier: "common" },
          { text: "ze_pirates_port_royal_xmas", aliases: ["pirates port royal xmas"], tier: "uncommon" },
          { text: "ze_paper_escaper", tier: "rare" },
          { text: "ze_paranoid_rezurrection", tier: "rare" },
          { text: "ze_paranoid_v2", tier: "rare" },
          { text: "ze_paranoia", aliases: ["paranoia"], tier: "rare" },
        ],
      },
      { id: "c", text: "Name a country", answers: [{ text: "New Zealand", tier: "common" }, { text: "Niger", tier: "rare" }] },
    ],
  };
  const own = buildIndex([maps]);
  const wrong = { answer: null, rarity: 0 };
  expect(judge(own, "ze/p", "pirates port")?.answer).toBe("ze_pirates_port_royal");
  expect(judge(own, "ze/p", "ze_pirates")?.answer).toBe("ze_pirates_port_royal");
  expect(judge(own, "ze/p", "pirates port royal xmas")?.answer).toBe("ze_pirates_port_royal_xmas");
  expect(judge(own, "ze/p", "paper")?.answer).toBe("ze_paper_escaper");
  expect(judge(own, "ze/p", "paranoid")).toEqual(wrong);
  expect(judge(own, "ze/p", "paranoya")?.answer).toBe("ze_paranoia");
  expect(judge(own, "ze/p", "pira")).toEqual(wrong);
  expect(judge(own, "ze/p", "ze_p")).toEqual(wrong);
  expect(judge(own, "ze/c", "new")).toEqual(wrong);
});

test("a right answer with a suit's word in any spelling the pack knows it by unlocks that suit", () => {
  const sea: Pack = {
    id: "sea",
    name: "Sea",
    prompts: [{ id: "food", text: "Name a seafood", answers: [{ text: "章鱼", tier: "common", aliases: ["Octopus"] }, { text: "Christmas Island crab", tier: "gem" }, { text: "Squid", tier: "common" }] }],
  };
  const own = buildIndex([sea]);
  expect(judge(own, "sea/food", "章鱼")).toEqual({ answer: "章鱼", rarity: 10, suit: SUIT.octopus });
  expect(judge(own, "sea/food", "christmas island crab")?.suit).toBe(SUIT.christmas);
  expect(judge(own, "sea/food", "squid")).toEqual({ answer: "Squid", rarity: 10 });
});
