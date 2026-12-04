import { COLOR_SUITS, SUITS } from "../shared/suits";
import { PASSWORD_MAX, PASSWORD_MIN, USERNAME, USERNAME_MAX, type Account, type GuestSuits } from "../shared/types";
import { en, type Words } from "../shared/words/en";
import { sql } from "./db";

export const SESSION_DAYS = 30;

export type Entry = { account: Account; token: string } | { error: string };

const hashToken = (token: string) => new Bun.CryptoHasher("sha256").update(token).digest("hex");

async function openSession(accountId: string): Promise<Entry> {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  await sql`
    insert into sessions (token_hash, account_id, expires_at)
    values (${hashToken(token)}, ${accountId}, now() + ${SESSION_DAYS} * interval '1 day')`;
  return { account: (await accountOf(token))!, token };
}

const isCurated = (suit: unknown): suit is number => Number.isInteger(suit) && (suit as number) >= COLOR_SUITS && (suit as number) < SUITS;
const wearable = (suit: unknown, suits: number[]): suit is number => (Number.isInteger(suit) && (suit as number) >= 0 && (suit as number) < COLOR_SUITS) || suits.includes(suit as number);

/** `guest` is what the player had before the account: its curated suits are kept, and the suit worn if it is one of them. */
export async function signUp(username: string, password: string, words: Words = en, guest?: Partial<GuestSuits>): Promise<Entry> {
  username = username.trim().toLowerCase();
  if (!USERNAME.test(username)) return { error: words.account.badName };
  if (password.length < PASSWORD_MIN) return { error: words.account.shortPassword(PASSWORD_MIN) };
  if (password.length > PASSWORD_MAX) return { error: words.account.longPassword(PASSWORD_MAX) };
  const suits = [...new Set(Array.isArray(guest?.suits) ? guest.suits : [])].filter(isCurated);
  const suit = wearable(guest?.suit, suits) ? guest.suit : 0;
  const hash = await Bun.password.hash(password);
  const id = await sql.begin(async (tx) => {
    const [row] = await tx`
      insert into accounts (username, password_hash, suit)
      values (${username}, ${hash}, ${suit})
      on conflict (username) do nothing
      returning id`;
    if (row && suits.length) await tx`insert into account_suits ${tx(suits.map((one) => ({ account_id: row.id, suit: one })))}`;
    return row?.id as string | undefined;
  });
  return id ? openSession(id) : { error: words.account.nameTaken };
}

/** The same refusal for an unknown name and a wrong password, so neither tells who has an account. */
export async function signIn(username: string, password: string, words: Words = en): Promise<Entry> {
  username = username.trim().toLowerCase();
  const [row] = await sql`select id, password_hash from accounts where username = ${username}`;
  const known = row?.password_hash && password.length <= PASSWORD_MAX && (await Bun.password.verify(password, row.password_hash));
  if (!known) return { error: words.account.wrong };
  await sql`delete from sessions where expires_at < now()`;
  return openSession(row.id);
}

export const SIGN_IN_TRIES = 10;
const SIGN_IN_MINUTES = 15;
/** Failed sign-ins per address, each count kept for SIGN_IN_MINUTES from the first. Lost on restart. */
const tries = new Map<string, { failed: number; since: number }>();

export async function signInFrom(address: string, username: string, password: string, words: Words = en): Promise<Entry> {
  const now = Date.now();
  for (const [key, entry] of tries) if (now - entry.since > SIGN_IN_MINUTES * 60_000) tries.delete(key);
  const counted = tries.get(address) ?? { failed: 0, since: now };
  if (counted.failed >= SIGN_IN_TRIES) {
    const minutes = Math.ceil((counted.since + SIGN_IN_MINUTES * 60_000 - now) / 60_000);
    return { error: words.account.tooManyTries(minutes) };
  }
  // Counted before the password is checked, so tries sent all at once cannot slip past the limit.
  counted.failed++;
  tries.set(address, counted);
  const entry = await signIn(username, password, words);
  if (!("error" in entry)) counted.failed--;
  return entry;
}

export async function accountOf(token: string | null): Promise<Account | null> {
  if (!token) return null;
  const [row] = await sql`
    select username, admin, suit, discord_id is not null as discord, password_hash is not null as password,
      array(select suit from account_suits where account_suits.account_id = accounts.id order by suit) as suits,
      exists (select from keys where keys.account_id = accounts.id and provider = 'anthropic') as anthropic,
      exists (select from keys where keys.account_id = accounts.id and provider = 'jev') as jev,
      (select failed from keys where keys.account_id = accounts.id and provider = 'anthropic') as anthropic_failed,
      (select failed from keys where keys.account_id = accounts.id and provider = 'jev') as jev_failed
    from sessions join accounts on accounts.id = account_id
    where token_hash = ${hashToken(token)} and expires_at > now()`;
  if (!row) return null;
  return {
    username: row.username,
    admin: row.admin,
    keys: { anthropic: row.anthropic, jev: row.jev },
    failed: { anthropic: row.anthropic_failed, jev: row.jev_failed },
    suit: row.suit,
    suits: [...row.suits].map(Number),
    discord: row.discord,
    password: row.password,
  };
}

/** Opens a session for the account linked to this Discord user, or says there is none. */
export async function signInWithDiscord(discordId: string): Promise<Entry | null> {
  const [row] = await sql`select id from accounts where discord_id = ${discordId}`;
  if (!row) return null;
  await sql`delete from sessions where expires_at < now()`;
  return openSession(row.id);
}

export async function accountIdOfDiscord(discordId: string): Promise<string | null> {
  const [row] = await sql`select id from accounts where discord_id = ${discordId}`;
  return row?.id ?? null;
}

/**
 * A new account for a Discord user, with no password. Its name is made from their Discord username, which may have
 * letters a ze_llion name cannot (`_` and `.`), and digits are added to it while it is taken.
 */
export async function signUpWithDiscord(discordId: string, discordName: string, words: Words = en, guest?: Partial<GuestSuits>): Promise<Entry> {
  const base = discordName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, USERNAME_MAX).padEnd(3, "0");
  const suits = [...new Set(Array.isArray(guest?.suits) ? guest.suits : [])].filter(isCurated);
  const suit = wearable(guest?.suit, suits) ? guest.suit : 0;
  for (let tries = 0; tries < 20; tries++) {
    const username = tries ? `${base.slice(0, USERNAME_MAX - 4)}${Math.floor(Math.random() * 10_000)}` : base;
    const made = await sql.begin(async (tx) => {
      const [taken] = await tx`select from accounts where discord_id = ${discordId}`;
      if (taken) return "linked" as const;
      const [row] = await tx`
        insert into accounts (username, discord_id, suit)
        values (${username}, ${discordId}, ${suit})
        on conflict (username) do nothing
        returning id`;
      if (row && suits.length) await tx`insert into account_suits ${tx(suits.map((one) => ({ account_id: row.id, suit: one })))}`;
      return row?.id as string | undefined;
    });
    if (made === "linked") return { error: words.account.discordTaken };
    if (made) return openSession(made);
  }
  return { error: words.account.nameTaken };
}

/** `taken`: another account has this Discord user. `other`: this account has another one. */
export async function linkDiscord(accountId: string, discordId: string): Promise<"taken" | "other" | null> {
  const [other] = await sql`select from accounts where discord_id = ${discordId} and id <> ${accountId}`;
  if (other) return "taken";
  const [row] = await sql`update accounts set discord_id = ${discordId} where id = ${accountId} and (discord_id is null or discord_id = ${discordId}) returning id`;
  return row ? null : "other";
}

/** False for an account without a password, which keeps its Discord: it could not sign in again without it. */
export async function unlinkDiscord(accountId: string): Promise<boolean> {
  const [row] = await sql`update accounts set discord_id = null where id = ${accountId} and password_hash is not null returning id`;
  return !!row;
}

/**
 * Keeps the curated suits a dive unlocked. A guest's are kept in the browser instead, so the server trusts the page for
 * these as for them: suits change only how a diver looks.
 */
export async function unlockSuits(accountId: string, suits: unknown) {
  const curated = [...new Set(Array.isArray(suits) ? suits : [])].filter(isCurated);
  if (curated.length) await sql`insert into account_suits ${sql(curated.map((suit) => ({ account_id: accountId, suit })))} on conflict do nothing`;
}

/** For developer mode: the suit is locked again, and taken off if worn. */
export async function relockSuit(accountId: string, suit: number) {
  await sql`delete from account_suits where account_id = ${accountId} and suit = ${suit}`;
  await sql`update accounts set suit = 0 where id = ${accountId} and suit = ${suit}`;
}

/** False if the account has not unlocked the suit. */
export async function wearSuit(accountId: string, suit: unknown): Promise<boolean> {
  const suits = (await sql`select suit from account_suits where account_id = ${accountId}`).map((row: { suit: number }) => row.suit);
  if (!wearable(suit, suits)) return false;
  await sql`update accounts set suit = ${suit} where id = ${accountId}`;
  return true;
}

/** The account's id never goes to the browser. */
export async function accountIdOf(token: string | null): Promise<string | null> {
  if (!token) return null;
  const [row] = await sql`select account_id from sessions where token_hash = ${hashToken(token)} and expires_at > now()`;
  return row?.account_id ?? null;
}

export async function isAdmin(token: string | null): Promise<boolean> {
  if (!token) return false;
  const [row] = await sql`
    select admin from sessions join accounts on accounts.id = account_id
    where token_hash = ${hashToken(token)} and expires_at > now()`;
  return row?.admin === true;
}

/** The database deletes the account's sessions, packs, keys, suits and pack being written with it; its daily dives are named by a string. */
export async function deleteAccount(accountId: string) {
  await sql.begin(async (tx) => {
    await tx`delete from daily_runs where player = ${`a${accountId}`}`;
    await tx`delete from accounts where id = ${accountId}`;
  });
}

export async function signOut(token: string) {
  await sql`delete from sessions where token_hash = ${hashToken(token)}`;
}
