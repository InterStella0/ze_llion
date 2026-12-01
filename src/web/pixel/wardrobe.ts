import { COLOR_SUITS, SUIT, SUITS, earned, type DiveRecord } from "../../shared/suits";
import { TIERS, type Account, type GuestSuits } from "../../shared/types";
import { t } from "../language";
import type { AccountPanel } from "./account";
import { isRoom, type Log } from "./ending";
import { suitRows } from "./suits";
import type { Part, Step, Ui } from "./ui";

const WORN = "hadal.suit";
const OWNED = "hadal.suits";
const ALL = Array.from({ length: SUITS }, (_, suit) => suit);
const isColor = (suit: number) => Number.isInteger(suit) && suit >= 0 && suit < COLOR_SUITS;

/** A guest's suits, kept in this browser until an account is made, which takes them. */
const guest: GuestSuits = { suit: 0, suits: (JSON.parse(localStorage.getItem(OWNED) ?? "[]") as number[]).filter((suit) => !isColor(suit) && ALL.includes(suit)) };
// Hadal and Challenger could be earned in a swarm until 2026-12-01, so a guest's are taken back, once. Accounts lost
// theirs by hand in the database.
const RETAKEN = "hadal.depthSuitsRetaken";
if (localStorage.getItem(RETAKEN) === null) {
  guest.suits = guest.suits.filter((suit) => suit !== SUIT.hadal && suit !== SUIT.challenger);
  localStorage.setItem(OWNED, JSON.stringify(guest.suits));
  localStorage.setItem(RETAKEN, "1");
}
const stored = Number(localStorage.getItem(WORN));
if (isColor(stored) || guest.suits.includes(stored)) guest.suit = stored;

export const guestSuits = (): GuestSuits => guest;

/** Once the guest's suits are the new account's, the browser starts again as a new guest. */
export function forgetGuest() {
  localStorage.removeItem(WORN);
  localStorage.removeItem(OWNED);
  Object.assign(guest, { suit: 0, suits: [] });
}

/** In a swarm `rarity` is the points of all a prompt's answers, so none of them is told for a gem. */
const gem = ({ rarity, answers }: { rarity: number; answers?: string[] }) => !answers && rarity === TIERS.gem;

/** A dive as the player `you` of a room saw it end, or as a single player did. */
export function recordOf(log: Log, you?: number): DiveRecord {
  if (!isRoom(log)) {
    const said = log.results.map((result) => ({ lit: result.correct, right: result.answers?.length ?? Number(result.correct), gem: gem(result), suits: result.suits ?? [] }));
    return { chaos: log.chaos, swarm: !!log.swarm, divers: 1, ghost: false, host: false, depth: log.depth, said, streak: log.daily?.streak ?? 0 };
  }
  const me = log.divers.find((diver) => diver.id === you);
  const said = (me?.said ?? []).map((one) => ({ lit: one.answer !== null, right: one.answers?.length ?? Number(one.answer !== null), gem: gem(one), suits: one.suits ?? [] }));
  return { chaos: log.mode === "chaos", swarm: log.mode === "swarm", divers: log.divers.length, ghost: !me, host: log.host === you, depth: me?.depth ?? 0, said, streak: 0 };
}

/** The suits of the account signed in, or else of the guest. */
export class Wardrobe {
  /** Why the suit last pressed could not be worn. */
  private refused = "";

  constructor(
    private ui: Ui,
    private account: AccountPanel,
  ) {}

  private get kept(): GuestSuits {
    return this.account.account ?? guest;
  }

  get worn(): number {
    return this.kept.suit;
  }

  has(suit: number): boolean {
    return isColor(suit) || this.kept.suits.includes(suit);
  }

  show() {
    this.refused = "";
    this.ui.go(this.step, `suit:${this.worn}`);
  }

  /** Keeps the suits a dive unlocked that the player did not have, and returns them. */
  earn(dive: DiveRecord): number[] {
    const fresh = earned(dive).filter((suit) => !this.has(suit));
    this.unlock(fresh);
    return fresh;
  }

  /** An account's are kept on the server too; if it cannot be reached they are kept in the page until it is next loaded. */
  unlock(suits: number[]) {
    if (!suits.length) return;
    const account = this.account.account;
    this.kept.suits = [...new Set([...this.kept.suits, ...suits])].sort((a, b) => a - b);
    if (!account) return localStorage.setItem(OWNED, JSON.stringify(guest.suits));
    void fetch("/api/account/suits", { method: "POST", body: JSON.stringify({ suits }) }).catch(() => {});
  }

  /** For developer mode: the suit is locked again, and taken off if worn. */
  relock(suit: number) {
    const account = this.account.account;
    if (account) {
      void fetch(`/api/dev/suit/${suit}`, { method: "DELETE" });
    } else {
      localStorage.setItem(OWNED, JSON.stringify(guest.suits.filter((one) => one !== suit)));
      if (guest.suit === suit) localStorage.removeItem(WORN);
    }
    const kept = this.kept;
    kept.suits = kept.suits.filter((one) => one !== suit);
    if (kept.suit === suit) kept.suit = 0;
  }

  /** Worn at once; an account's is put back if the server will not keep it. */
  wear(suit: number) {
    this.refused = "";
    if (!this.has(suit) || suit === this.worn) return;
    const account = this.account.account;
    if (!account) {
      guest.suit = suit;
      localStorage.setItem(WORN, String(suit));
      return;
    }
    const was = account.suit;
    account.suit = suit;
    void fetch("/api/account/suit", { method: "PUT", body: JSON.stringify({ suit }) })
      .then(async (res) => {
        const body = (await res.json()) as Account | { error: string };
        if ("error" in body) throw new Error(body.error);
      })
      .catch((error: Error) => {
        if (account.suit === suit) account.suit = was;
        this.refused = error.message || t().noAnswer;
      });
  }

  private step = (): Step => {
    const words = t().suits;
    const cells: Part[] = ALL.map((suit) => {
      const has = this.has(suit);
      const worn = suit === this.worn;
      const way = words.ways[suit - COLOR_SUITS] ?? "";
      return { kind: "suit", id: `suit:${suit}`, rows: suitRows(suit), dark: !has, worn, press: () => this.wear(suit), says: has ? words.says(words.names[suit]!, worn) : words.lockedSays(way) };
    });
    // The foot tells of the suit in focus, or of the one worn while the pointer is over nothing.
    const shown = ALL.find((suit) => this.ui.focused(`suit:${suit}`)) ?? this.worn;
    const way = words.ways[shown - COLOR_SUITS];
    return {
      title: words.title,
      rows: [cells],
      foot: [
        { kind: "summary", facts: [{ text: this.has(shown) ? words.names[shown]! : words.unknown }], value: shown === this.worn ? words.worn : undefined },
        ...(way ? [{ kind: "note", text: way } satisfies Part] : []),
        ...(this.refused ? [{ kind: "note", text: this.refused, bad: true } satisfies Part] : []),
      ],
    };
  };
}
