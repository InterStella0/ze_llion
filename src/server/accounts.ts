import { COLOR_SUITS, SUITS } from "../shared/suits";
import { PASSWORD_MAX, PASSWORD_MIN, USERNAME, type Account, type GuestSuits } from "../shared/types";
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
  const known = row && password.length <= PASSWORD_MAX && (await Bun.password.verify(password, row.password_hash));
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
    select username, admin, suit,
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
  };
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

export async function signOut(token: string) {
  await sql`delete from sessions where token_hash = ${hashToken(token)}`;
}
