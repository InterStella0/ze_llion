import { afterAll, expect, test } from "bun:test";
import { MAX_PACK_BYTES } from "../shared/types";
import { accountIdOf, signUp } from "./accounts";
import { MAX_PACKS, listPacks, loadPack, removePack, renamePack, savePack } from "./custom";
import { migrate, sql } from "./db";
import { buildIndex, judge } from "./game";

// These tests need the database (`docker compose up -d db`). Their accounts, and so their packs, are removed afterwards.
await migrate();
const made: string[] = [];
const account = async () => {
  const name = `test${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
  made.push(name);
  const entry = await signUp(name, "correct horse");
  if ("error" in entry) throw new Error(entry.error);
  return (await accountIdOf(entry.token))!;
};
const file = (id = "rivers", name = "Rivers") =>
  JSON.stringify({
    id,
    name,
    prompts: [{ id: "africa", text: "Name a river in Africa", answers: [{ text: "Nile", tier: "common" }, { text: "Okavango", tier: "gem" }] }],
  });

afterAll(async () => {
  await sql`delete from accounts where username in ${sql(made)}`;
});

test("an uploaded pack is kept, listed and can be played", async () => {
  const id = await account();
  expect(await savePack(id, file())).toEqual([]);
  expect(await listPacks(id)).toMatchObject([{ id: "rivers", name: "Rivers", prompts: 1, plays: { normal: 1, swarm: 0 } }]);
  const index = buildIndex([(await loadPack(id, "rivers"))!], "own:");
  expect(judge(index, "own:rivers/africa", "okavango")).toEqual({ answer: "Okavango", rarity: 100 });
});

test("a pack is listed with how many of its prompts each kind of play asks", async () => {
  const id = await account();
  const answers = (known: number, rare: number) => [
    ...Array.from({ length: known }, (_, i) => ({ text: `known ${i}`, tier: "familiar" })),
    ...Array.from({ length: rare }, (_, i) => ({ text: `rare ${i}`, tier: "gem" })),
  ];
  const prompts = [
    { id: "fit", text: "Q", answers: answers(10, 10) },
    { id: "obscure", text: "Q", answers: answers(9, 100) },
    { id: "swarm", text: "Q", play: ["swarm"], answers: answers(1, 1) },
    { id: "both", text: "Q", play: ["normal", "swarm"], answers: answers(1, 1) },
  ];
  expect(await savePack(id, JSON.stringify({ id: "mixed", name: "Mixed", prompts }))).toEqual([]);
  expect(await listPacks(id)).toMatchObject([{ id: "mixed", name: "Mixed", prompts: 4, plays: { normal: 3, swarm: 3 } }]);
});

test("uploading a pack again replaces it", async () => {
  const id = await account();
  await savePack(id, file());
  expect(await savePack(id, file("rivers", "Great rivers"))).toEqual([]);
  expect(await listPacks(id)).toMatchObject([{ id: "rivers", name: "Great rivers", prompts: 1, plays: { normal: 1, swarm: 0 } }]);
});

test("a pack can be renamed, which counts as a change", async () => {
  const id = await account();
  await savePack(id, file());
  const [before] = await listPacks(id);
  expect(before!.updated).toBe(before!.created);
  expect(await renamePack(id, "rivers", "  Long rivers ")).toEqual([]);
  const [after] = await listPacks(id);
  expect(after).toMatchObject({ id: "rivers", name: "Long rivers", created: before!.created });
  expect(after!.updated > before!.updated).toBe(true);
  expect((await loadPack(id, "rivers"))!.prompts).toHaveLength(1);
  expect(await renamePack(id, "rivers", " ")).toEqual([expect.stringContaining("the pack's name")]);
  expect(await renamePack(id, "rivers", "x".repeat(25))).toEqual([expect.stringContaining("the pack's name")]);
  expect((await listPacks(id))[0]!.name).toBe("Long rivers");
});

test("a file that is not a valid pack is refused, with the reasons", async () => {
  const id = await account();
  expect(await savePack(id, "{ not json")).toEqual([expect.stringContaining("not valid JSON")]);
  expect(await savePack(id, file("Rivers"))).toEqual([expect.stringContaining("the pack's id")]);
  expect(await savePack(id, `${file()}${" ".repeat(MAX_PACK_BYTES)}`)).toEqual([expect.stringContaining("at most 5 MB")]);
  expect(await listPacks(id)).toEqual([]);
});

test("an account keeps a limited number of packs, but can still replace one", async () => {
  const id = await account();
  for (let i = 0; i < MAX_PACKS; i++) expect(await savePack(id, file(`pack-${i}`))).toEqual([]);
  expect(await savePack(id, file("one-more"))).toEqual([expect.stringContaining("remove one first")]);
  expect(await savePack(id, file("pack-0", "Changed"))).toEqual([]);
});

test("a pack belongs to its account alone, and can be removed", async () => {
  const [mine, theirs] = [await account(), await account()];
  await savePack(mine, file());
  expect(await loadPack(theirs, "rivers")).toBeNull();
  await removePack(theirs, "rivers");
  expect(await listPacks(mine)).toHaveLength(1);
  await removePack(mine, "rivers");
  expect(await loadPack(mine, "rivers")).toBeNull();
});
