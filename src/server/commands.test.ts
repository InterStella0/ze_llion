import { afterAll, expect, test } from "bun:test";
import { accountIdOfDiscord, signUpWithDiscord } from "./accounts";
import { claim, dayOf, keepCard, numberOf, record } from "./daily";
import { migrate, sql } from "./db";

// These tests need the database (`docker compose up -d db`). Their account dives today, and is removed afterwards.
await migrate();
const keys = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
process.env.HADAL_DISCORD_PUBLIC_KEY = Buffer.from(await crypto.subtle.exportKey("raw", keys.publicKey)).toString("hex");
// Read when the module loads, so it is loaded only once the key is set.
const { fromDiscord, interact } = await import("./commands");

const discordId = `test${crypto.randomUUID()}`;
await signUpWithDiscord(discordId, "commandtest");
const player = `a${await accountIdOfDiscord(discordId)}`;
const PICTURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

afterAll(async () => {
  await sql`delete from daily_cards where player = ${player}`;
  await sql`delete from daily_runs where player = ${player}`;
  await sql`delete from accounts where discord_id = ${discordId}`;
});

const command = (name: string, id = discordId, locale = "en-US") => ({ type: 2, locale, data: { name }, user: { id } });

async function signed(body: string, timestamp = "1700000000") {
  const signature = await crypto.subtle.sign("Ed25519", keys.privateKey, new TextEncoder().encode(timestamp + body));
  return new Request("http://hadal/api/discord/interactions", {
    method: "POST",
    headers: { "x-signature-ed25519": Buffer.from(signature).toString("hex"), "x-signature-timestamp": timestamp },
    body,
  });
}

test("only a request Discord signed is taken as one", async () => {
  const body = JSON.stringify({ type: 1 });
  expect(await fromDiscord(await signed(body), body)).toBe(true);
  expect(await fromDiscord(await signed(body), JSON.stringify({ type: 2 }))).toBe(false);
  expect(await fromDiscord(new Request("http://hadal", { method: "POST", body }), body)).toBe(false);
});

test("Discord's ping is answered, and /hadal launches the Activity", async () => {
  expect(await (await interact({ type: 1 })).json()).toEqual({ type: 1 });
  expect(await (await interact(command("hadal"))).json()).toEqual({ type: 12 });
});

test("/status and /share tell a Discord user with no account to link one, in their language", async () => {
  const reply = await (await interact(command("status", "nobody", "zh-TW"))).json();
  expect(reply.data.content).toContain("Discord");
  expect(reply.data.content).toContain("帳號");
  expect(reply.data.flags).toBe(64);
});

test("/status says how the player stands in today's daily dive, to them alone", async () => {
  const number = numberOf(dayOf());
  const status = async () => ((await (await interact(command("status"))).json()) as { data: { content: string; flags: number } }).data;
  expect((await status()).content).toBe(`You have not played daily round #${number} yet`);
  await claim(player);
  expect((await status()).content).toBe(`You are playing daily round #${number}`);
  await record(player, dayOf(), 1243);
  expect(await status()).toEqual({ content: `Daily round #${number}: 1,243 m`, flags: 64 });
});

test("/share posts what the end screen shared, and nothing before it did", async () => {
  const none = await (await interact(command("share"))).json();
  expect(none.data.flags).toBe(64);
  await keepCard(player, dayOf(), PICTURE, "Hadal ~ daily dive #1 @everyone");
  const form = await (await interact(command("share"))).formData();
  const payload = JSON.parse(String(form.get("payload_json")));
  expect(payload.data.content).toBe("Hadal ~ daily dive #1 @everyone");
  expect(payload.data.allowed_mentions).toEqual({ parse: [] });
  expect(payload.data.flags & 64).toBe(0);
  expect(new Uint8Array(await (form.get("files[0]") as Blob).arrayBuffer())).toEqual(PICTURE);
});

test("a card is kept only for a day the player dived", async () => {
  await keepCard(player, "1999-01-01", PICTURE, "never dived");
  const [row] = await sql`select text from daily_cards where player = ${player}`;
  expect(row.text).not.toBe("never dived");
});
