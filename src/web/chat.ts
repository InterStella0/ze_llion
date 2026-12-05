import { tierOf } from "./pixel/tiers";
import type { Crowd } from "./crowd";

/**
 * The game's chat, as a ZE server's: the map's own messages, and the other players calling out as the humans go on
 * between prompts. The map speaks as "Console"; a player's name is in their side's colour, as in the kill feed.
 */
export type ChatLine = { name: string | null; side: "human" | "zombie"; text: string; wait: number; age: number };

/** How long a line stays. */
export const CHAT_SECONDS = 7;
/** The most lines kept, the newest. */
const KEPT = 6;

/** What the players say, by when they say it: see `chat` in the words. */
export type Callouts = {
  /** At a prompt, as the humans stop. */
  hold: string[];
  /** Once the zombies are close behind. */
  coming: string[];
  /** After a right answer, as they go on: by its tier, from the commonest to the rarest. */
  go: string[][];
  /** After a Solo, the rarest tier, many at once: the chat floods with them. */
  solo: string[];
  /** After a missed prompt. */
  fallback: string[];
  /** The newly infected. */
  infected: string[];
  /** At a door that holds them back. */
  door: string[];
};

const pick = <T>(list: T[], random: () => number): T => list[Math.floor(random() * list.length)]!;

/** What is said, after the lines already waiting, `delay` seconds after the last of them. */
function add(chat: ChatLine[], line: Omit<ChatLine, "wait" | "age">, delay: number) {
  const last = Math.max(0, ...chat.map((one) => one.wait));
  chat.push({ ...line, wait: last + delay, age: 0 });
}

/** The map says `text`, at once. */
export function mapSays(chat: ChatLine[], text: string) {
  chat.push({ name: null, side: "human", text, wait: 0, age: 0 });
}

/** One of the humans still standing, or of the zombies, says one of `lines`; there is nobody to say it with none left. */
export function someoneSays(chat: ChatLine[], crowd: Crowd, side: ChatLine["side"], lines: string[], random: () => number = Math.random, delay = 0.6) {
  const who = side === "human" ? crowd.alive : crowd.zombies;
  if (!who.length || !lines.length) return;
  add(chat, { name: pick(who, random), side, text: pick(lines, random) }, delay);
}

/** What the players say once a prompt is played: a right answer of `rarity` points, or a missed one. */
export function chatter(chat: ChatLine[], crowd: Crowd, callouts: Callouts, rarity: number, correct: boolean, random: () => number = Math.random) {
  if (correct && tierOf(rarity) === callouts.go.length - 1) soloSpam(chat, crowd, callouts.solo, random);
  else if (correct) someoneSays(chat, crowd, "human", callouts.go[tierOf(rarity)] ?? [], random, 0.5);
  else someoneSays(chat, crowd, "human", callouts.fallback, random, 0.3);
  // Now and then one of the newly infected gloats: those turned by this prompt turn a moment after.
  if (crowd.doomed.length && random() < 0.6) add(chat, { name: pick(crowd.doomed, random), side: "zombie", text: pick(callouts.infected, random) }, 1.4);
}

/** How many humans vote a new leader in: from the least to the most. */
export const LEADER_VOTES: [number, number] = [4, 7];

/**
 * A Leader answer, as a ZE server's chat greets a player fit to lead: one human after another types the vote for them,
 * `!vl` and their name, each a different human. Returns in how many seconds the last vote shows; 0 with nobody to vote.
 */
export function voteLeader(chat: ChatLine[], crowd: Crowd, name: string, random: () => number = Math.random): number {
  const who = [...crowd.alive];
  const [least, most] = LEADER_VOTES;
  const count = Math.min(who.length, least + Math.floor(random() * (most - least + 1)));
  for (let i = 0; i < count; i++) {
    const [voter] = who.splice(Math.floor(random() * who.length), 1);
    add(chat, { name: voter!, side: "human", text: `!vl ${name}` }, i === 0 ? 0.7 : 0.25 + random() * 0.45);
  }
  return Math.max(0, ...chat.map((one) => one.wait));
}

/** How many lines a Solo floods the chat with: from the least to the most. */
export const SOLO_SPAM: [number, number] = [5, 10];

/** A Solo, as a server's chat greets one: line after line from all over the crowd, close together, never twice running from the same human. */
function soloSpam(chat: ChatLine[], crowd: Crowd, lines: string[], random: () => number) {
  const who = crowd.alive;
  if (!who.length || !lines.length) return;
  const [least, most] = SOLO_SPAM;
  const count = least + Math.floor(random() * (most - least + 1));
  let last: string | null = null;
  for (let i = 0; i < count; i++) {
    const name = who.length > 1 ? pick(who.filter((one) => one !== last), random) : who[0]!;
    add(chat, { name, side: "human", text: pick(lines, random) }, i === 0 ? 0.4 : 0.12 + random() * 0.3);
    last = name;
  }
}

/** Lines come as they are due, and go once old. */
export function tickChat(chat: ChatLine[], dt: number): ChatLine[] {
  for (const line of chat) {
    if (line.wait > 0) line.wait -= dt;
    else line.age += dt;
  }
  const left = chat.filter((line) => line.age < CHAT_SECONDS);
  const due = left.filter((line) => line.wait <= 0);
  // Past the most kept, the oldest go first.
  const drop = new Set(due.slice(0, Math.max(0, due.length - KEPT)));
  return left.filter((line) => !drop.has(line));
}

/** The lines said so far, oldest first. */
export const shownChat = (chat: ChatLine[]) => chat.filter((line) => line.wait <= 0 && line.age < CHAT_SECONDS);
