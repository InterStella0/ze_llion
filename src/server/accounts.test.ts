import { afterAll, expect, test } from "bun:test";
import { SUITS } from "../shared/suits";
import {
  SIGN_IN_TRIES, accountIdOf, accountOf, deleteAccount, linkDiscord, relockSuit, signIn, signInFrom, signInWithDiscord, signOut, signUp, signUpWithDiscord, unlinkDiscord, unlockSuits,
  wearSuit,
} from "./accounts";
import { migrate, sql } from "./db";

// These tests need the database (`docker compose up -d db`). Their accounts are removed afterwards.
await migrate();
const made: string[] = [];
const fresh = () => {
  const name = `test${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
  made.push(name);
  return name;
};
const PASSWORD = "correct horse";

const discordIds: string[] = [];
const freshDiscord = () => {
  const id = `test${crypto.randomUUID()}`;
  discordIds.push(id);
  return id;
};

afterAll(async () => {
  await sql`delete from accounts where username in ${sql(made)} or discord_id in ${sql(discordIds)}`;
});

test("signing up opens a session that names the account", async () => {
  const name = fresh();
  const entry = await signUp(name, PASSWORD);
  if ("error" in entry) throw new Error(entry.error);
  expect(entry.account).toEqual({ username: name, admin: false, keys: { anthropic: false, jev: false }, failed: { anthropic: null, jev: null }, suit: 0, suits: [], discord: false, password: true });
  expect(await accountOf(entry.token)).toEqual({ username: name, admin: false, keys: { anthropic: false, jev: false }, failed: { anthropic: null, jev: null }, suit: 0, suits: [], discord: false, password: true });
});

test("the password is stored as a hash, and the session token is not stored at all", async () => {
  const name = fresh();
  const entry = await signUp(name, PASSWORD);
  if ("error" in entry) throw new Error(entry.error);
  const [row] = await sql`
    select password_hash, token_hash from accounts join sessions on account_id = accounts.id
    where username = ${name}`;
  expect(row.password_hash).toStartWith("$argon2id$");
  expect(row.token_hash).not.toBe(entry.token);
});

test("names are kept in lower case and cannot be taken twice", async () => {
  const name = fresh();
  expect(await signUp(` ${name.toUpperCase()} `, PASSWORD)).toHaveProperty("account.username", name);
  expect(await signUp(name, PASSWORD)).toEqual({ error: "That name is taken" });
});

test("a bad name or password is refused", async () => {
  expect(await signUp("ab", PASSWORD)).toHaveProperty("error");
  expect(await signUp("not a name", PASSWORD)).toHaveProperty("error");
  expect(await signUp("seventeenletters0", PASSWORD)).toHaveProperty("error");
  expect(await signUp(fresh(), "short")).toHaveProperty("error");
  expect(await signUp(fresh(), "x".repeat(101))).toHaveProperty("error");
});

test("signing in needs the right password, and says the same for an unknown name", async () => {
  const name = fresh();
  await signUp(name, PASSWORD);
  expect(await signIn(name.toUpperCase(), PASSWORD)).toHaveProperty("account.username", name);
  const wrong = await signIn(name, "wrong horse");
  expect(wrong).toEqual({ error: "Wrong name or password" });
  expect(await signIn(fresh(), PASSWORD)).toEqual(wrong);
});

test("signing out ends that session and no other", async () => {
  const name = fresh();
  const first = await signUp(name, PASSWORD);
  const second = await signIn(name, PASSWORD);
  if ("error" in first || "error" in second) throw new Error("could not sign in");
  await signOut(first.token);
  expect(await accountOf(first.token)).toBeNull();
  expect(await accountOf(second.token)).toEqual({ username: name, admin: false, keys: { anthropic: false, jev: false }, failed: { anthropic: null, jev: null }, suit: 0, suits: [], discord: false, password: true });
});

test("an expired or unknown session names nobody", async () => {
  const name = fresh();
  const entry = await signUp(name, PASSWORD);
  if ("error" in entry) throw new Error(entry.error);
  await sql`
    update sessions set expires_at = now() - interval '1 second'
    where account_id = (select id from accounts where username = ${name})`;
  expect(await accountOf(entry.token)).toBeNull();
  expect(await accountOf("no such token")).toBeNull();
  expect(await accountOf(null)).toBeNull();
});

test("an address that gives too many wrong passwords is refused for a while, even with the right one", async () => {
  const name = fresh();
  await signUp(name, PASSWORD);
  const address = crypto.randomUUID();
  // Sent all at once, as a guesser would: none may slip past the limit.
  const wrong = await Promise.all(Array.from({ length: SIGN_IN_TRIES + 5 }, () => signInFrom(address, name, "wrong horse")));
  expect(wrong.filter((entry) => "error" in entry && entry.error === "Wrong name or password")).toHaveLength(SIGN_IN_TRIES);
  expect(await signInFrom(address, name, PASSWORD)).toEqual({ error: "Too many wrong tries. Wait 15 min" });
  expect(await signInFrom(crypto.randomUUID(), name, PASSWORD)).toHaveProperty("account.username", name);
});

test("signing in rightly does not count against the address", async () => {
  const name = fresh();
  await signUp(name, PASSWORD);
  const address = crypto.randomUUID();
  for (let i = 0; i < SIGN_IN_TRIES + 2; i++) expect(await signInFrom(address, name, PASSWORD)).toHaveProperty("account.username", name);
});

test("a new account keeps the curated suits the guest unlocked, and the one worn if it is theirs", async () => {
  const kept = await signUp(fresh(), PASSWORD, undefined, { suit: 10, suits: [10, 10, 3, SUITS, -1, 1.5] });
  if ("error" in kept) throw new Error(kept.error);
  expect(kept.account).toMatchObject({ suit: 10, suits: [10] });
  const worn = await signUp(fresh(), PASSWORD, undefined, { suit: 4, suits: [] });
  if ("error" in worn) throw new Error(worn.error);
  expect(worn.account).toMatchObject({ suit: 4, suits: [] });
  const forged = await signUp(fresh(), PASSWORD, undefined, { suit: 10, suits: "10" as never });
  if ("error" in forged) throw new Error(forged.error);
  expect(forged.account).toMatchObject({ suit: 0, suits: [], discord: false, password: true });
});

test("an account wears a colour suit or one it has unlocked, and no other", async () => {
  const entry = await signUp(fresh(), PASSWORD);
  if ("error" in entry) throw new Error(entry.error);
  const id = (await accountIdOf(entry.token))!;
  expect(await wearSuit(id, 7)).toBe(true);
  expect(await wearSuit(id, 10)).toBe(false);
  expect(await wearSuit(id, "7")).toBe(false);
  expect(await accountOf(entry.token)).toMatchObject({ suit: 7 });
  await sql`insert into account_suits (account_id, suit) values (${id}, 10)`;
  expect(await wearSuit(id, 10)).toBe(true);
  expect(await accountOf(entry.token)).toMatchObject({ suit: 10, suits: [10] });
});

test("a dive's curated suits are kept once each, and relocking one takes it off", async () => {
  const entry = await signUp(fresh(), PASSWORD);
  if ("error" in entry) throw new Error(entry.error);
  const id = (await accountIdOf(entry.token))!;
  await unlockSuits(id, [12, 11, 3, SUITS]);
  await unlockSuits(id, [11]);
  expect(await accountOf(entry.token)).toMatchObject({ suits: [11, 12] });
  expect(await wearSuit(id, 12)).toBe(true);
  await relockSuit(id, 12);
  expect(await accountOf(entry.token)).toMatchObject({ suit: 0, suits: [11] });
});

test("an account made from Discord has no password, and signs in only through Discord", async () => {
  const id = freshDiscord();
  expect(await signInWithDiscord(id)).toBeNull();
  const name = fresh();
  const made = await signUpWithDiscord(id, `${name.slice(0, 4)}_${name.slice(4, 8)}.${name.slice(8)}`);
  if ("error" in made) throw new Error(made.error);
  expect(made.account).toMatchObject({ username: name, discord: true, password: false });
  expect(await signInWithDiscord(id)).toHaveProperty("account.username", name);
  expect(await signIn(name, "")).toEqual({ error: "Wrong name or password" });
  expect(await signUpWithDiscord(id, "someone")).toEqual({ error: "That Discord is linked to another account" });
  expect(await unlinkDiscord((await accountIdOf(made.token))!)).toBe(false);
});

test("a name made from Discord gets digits while it is taken, and letters enough", async () => {
  const name = fresh();
  await signUp(name, PASSWORD);
  const twin = await signUpWithDiscord(freshDiscord(), name);
  expect(twin).toHaveProperty("account.username", expect.stringMatching(new RegExp(`^${name.slice(0, 12)}\\d+$`)));
  expect(await signUpWithDiscord(freshDiscord(), "_")).toHaveProperty("account.username", expect.stringMatching(/^000\d*$/));
});

test("an account with a password links one Discord user, which no other account may have", async () => {
  const entry = await signUp(fresh(), PASSWORD);
  if ("error" in entry) throw new Error(entry.error);
  const accountId = (await accountIdOf(entry.token))!;
  const [id, other] = [freshDiscord(), freshDiscord()];
  expect(await linkDiscord(accountId, id)).toBeNull();
  expect(await linkDiscord(accountId, id)).toBeNull();
  expect(await linkDiscord(accountId, other)).toBe("other");
  const second = await signUp(fresh(), PASSWORD);
  if ("error" in second) throw new Error(second.error);
  expect(await linkDiscord((await accountIdOf(second.token))!, id)).toBe("taken");
  expect(await signInWithDiscord(id)).toHaveProperty("account.discord", true);
  expect(await unlinkDiscord(accountId)).toBe(true);
  expect(await signInWithDiscord(id)).toBeNull();
});

test("deleting an account takes its sessions, daily dives and Discord with it, and frees its name", async () => {
  const name = fresh();
  const entry = await signUp(name, PASSWORD);
  if ("error" in entry) throw new Error(entry.error);
  const accountId = (await accountIdOf(entry.token))!;
  const discordId = freshDiscord();
  await linkDiscord(accountId, discordId);
  await sql`insert into daily_runs (day, player, depth) values ('2026-01-01', ${`a${accountId}`}, 100)`;
  await deleteAccount(accountId);
  expect(await accountOf(entry.token)).toBeNull();
  expect(await signInWithDiscord(discordId)).toBeNull();
  expect(await sql`select from daily_runs where player = ${`a${accountId}`}`).toHaveLength(0);
  expect(await signUp(name, PASSWORD)).toHaveProperty("account.username", name);
});
