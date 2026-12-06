import { Converter } from "opencc-js/t2cn";
import { SWARM_LEAST_ANSWERS, SWARM_LEAST_KNOWN } from "../shared/room";
import { answerSuit } from "../shared/suits";
import { PLAYS, TIERS, type Answer, type GamePrompt, type Pack, type PackSummary, type Play, type Prompt, type Verdict } from "../shared/types";

/** `play` is the prompt's own, or for one without, what `unmarkedPlay` makes of it. `family` is its pack's id and its family. */
export type PromptEntry = { prompt: GamePrompt; play: Play[]; family?: string; answers: Map<string, Answer> };
export type PromptIndex = Map<string, PromptEntry>;
const simplified = Converter({ from: "t", to: "cn" });
/** Starts the prompt ids of a player's own pack. No built-in pack's id can hold a colon. */
export const OWN = "own:";
/**
 * The pack developer mode adds to the built-in ones, for trying out a map (dev/ze-draft.json): a round of it alone asks
 * the same prompts in the same order every time, so you know which answers set off what.
 */
export const DEV_PACK_ID = "ze-draft";

/**
 * Reduce an answer to a comparison key: no case, accents, punctuation, spaces or leading "the",
 * and Chinese in simplified characters, so "關" and "关" are the same answer.
 * Only Latin letters lose their accents: in other scripts the marks tell words apart.
 */
export function normalize(text: string): string {
  return simplified(text)
    .normalize("NFD")
    .replace(/(?<=\p{Script=Latin})\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim()
    .replace(/^the /, "")
    .replaceAll(" ", "");
}

/**
 * The answers to a prompt that a text names: as whole words (up to 8 together), or anywhere in it for one written without
 * spaces (Chinese). It keeps what players say in a dive from giving an answer away.
 */
export function named(entry: PromptEntry, text: string): Answer[] {
  const words = text.split(/[^\p{L}\p{N}\p{M}]+/u).map(normalize).filter(Boolean);
  const found = new Set<Answer>();
  for (let i = 0; i < words.length; i++) {
    let key = "";
    for (let j = i; j < Math.min(words.length, i + 8); j++) {
      key += words[j];
      const answer = entry.answers.get(key);
      if (answer) found.add(answer);
    }
  }
  const whole = normalize(text);
  for (const [key, answer] of entry.answers) if (/\p{Script=Han}/u.test(key) && whole.includes(key)) found.add(answer);
  return [...found];
}

/** Expects valid packs. `prefix` keeps a player's own packs' ids apart from the built-in ones. */
export function buildIndex(packs: Pack[], prefix = ""): PromptIndex {
  const index: PromptIndex = new Map();
  for (const pack of packs) {
    for (const prompt of pack.prompts) {
      const id = `${prefix}${pack.id}/${prompt.id}`;
      const answers = new Map<string, Answer>();
      for (const answer of prompt.answers) {
        for (const spelling of [answer.text, ...(answer.aliases ?? [])]) answers.set(normalize(spelling), answer);
      }
      const family = prompt.family === undefined ? {} : { family: `${prefix}${pack.id}/${prompt.family}` };
      index.set(id, { prompt: { id, text: prompt.text, pack: pack.name }, play: playOf(prompt), ...family, answers });
    }
  }
  return index;
}

export const playOf = (prompt: Prompt): Play[] =>
  prompt.play ?? unmarkedPlay(prompt.answers.length, prompt.answers.filter((answer) => answer.tier === "common" || answer.tier === "familiar").length);

/** A prompt with no `play` is asked in normal play, and in swarm too with answers enough for one, and enough that players know. */
export const unmarkedPlay = (answers: number, known: number): Play[] =>
  answers >= SWARM_LEAST_ANSWERS && known >= SWARM_LEAST_KNOWN ? ["normal", "swarm"] : ["normal"];

/** How many prompts there are, of each prompt's play given, and how many of them each kind of play asks. */
export function countPlays(plays: Play[][]): Pick<PackSummary, "prompts" | "plays"> {
  return { prompts: plays.length, plays: Object.fromEntries(PLAYS.map((play) => [play, plays.filter((one) => one.includes(play)).length])) as Record<Play, number> };
}

export function playable(index: PromptIndex, play: Play): PromptIndex {
  return new Map([...index].filter(([, entry]) => entry.play.includes(play)));
}

export function shuffle<T>(things: T[], random = Math.random): T[] {
  const shuffled = [...things];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  return shuffled;
}

/**
 * Every pack gives one prompt first, while the dive has room for them all (when it has not, a bigger
 * pack is likelier to get a place). After that a pack's chance is the prompts it has left, divided by
 * one more than the prompts it has given: big packs give the most, but each prompt they give makes
 * the next one less likely, and a tiny pack seldom gives a second.
 *
 * A prompt whose family has given one already (or is in `families`) is held back until no other is left, and
 * two of one family are then never asked one after the other where it can be helped.
 */
export function pickPrompts(index: PromptIndex, count: number, families: ReadonlySet<string> = new Set()): GamePrompt[] {
  type Pick = { prompt: GamePrompt; family?: string };
  const byPack = new Map<string, Pick[]>();
  for (const [id, { prompt, family }] of index) {
    const pack = id.slice(0, id.indexOf("/"));
    byPack.set(pack, [...(byPack.get(pack) ?? []), { prompt, family }]);
  }
  const dev = byPack.get(DEV_PACK_ID);
  if (dev && byPack.size === 1) return dev.slice(0, count).map(({ prompt }) => prompt);
  const taken = new Set(families);
  const held: Pick[] = [];
  const packs = [...byPack.values()].map((prompts) => ({ left: shuffle(prompts), given: 0 }));
  const firstRound = Math.min(count, packs.length);
  const picked: Pick[] = [];
  while (picked.length < count) {
    for (const pack of packs) {
      held.push(...pack.left.filter(({ family }) => family !== undefined && taken.has(family)));
      pack.left = pack.left.filter(({ family }) => family === undefined || !taken.has(family));
    }
    if (!packs.some((pack) => pack.left.length)) break;
    const weights = packs.map((pack) =>
      picked.length < firstRound ? (pack.given ? 0 : pack.left.length) : pack.left.length / (1 + pack.given),
    );
    let roll = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
    let i = 0;
    while (roll >= weights[i]! || !packs[i]!.left.length) roll -= weights[i++]!;
    const pack = packs[i]!;
    const pick = pack.left.pop()!;
    picked.push(pick);
    if (pick.family !== undefined) taken.add(pick.family);
    pack.given++;
  }
  picked.push(...shuffle(held).slice(0, count - picked.length));
  // Shuffled, or the one-from-each round would always open the dive.
  return spread(shuffle(picked), (pick) => pick.family).map(({ prompt }) => prompt);
}

/**
 * `things` in their order, but for moves that keep two of one family (none for an undefined family) from being next
 * to each other: each place takes the first thing left that is not of the last one's family and leaves the rest still
 * able to be spread. Where it cannot be helped, they come together.
 */
export function spread<T>(things: T[], familyOf: (thing: T) => string | undefined): T[] {
  const spreadable = (rest: T[], last: string | undefined) => {
    const counts = new Map<string, number>();
    for (const thing of rest) {
      const family = familyOf(thing);
      if (family !== undefined) counts.set(family, (counts.get(family) ?? 0) + 1);
    }
    return [...counts].every(([family, count]) => count <= (family === last ? Math.floor(rest.length / 2) : Math.ceil(rest.length / 2)));
  };
  const rest = [...things];
  const order: T[] = [];
  while (rest.length) {
    const last = order.length ? familyOf(order.at(-1)!) : undefined;
    const apart = (i: number) => familyOf(rest[i]!) === undefined || familyOf(rest[i]!) !== last;
    const fits = (i: number) => apart(i) && spreadable(rest.toSpliced(i, 1), familyOf(rest[i]!));
    const next = rest.findIndex((_, i) => fits(i));
    order.push(...rest.splice(next >= 0 ? next : Math.max(rest.findIndex((_, i) => apart(i)), 0), 1));
  }
  return order;
}

export function nearestAnswer(index: PromptIndex, promptId: string, rarity: number, given: string[] = []): string | null {
  const answers = [...(index.get(promptId)?.answers.values() ?? [])].filter((answer) => !given.includes(answer.text));
  const off = (answer: Answer) => Math.abs(TIERS[answer.tier] - rarity);
  const nearest = answers.reduce<Answer | null>((best, answer) => (best && off(best) <= off(answer) ? best : answer), null);
  return nearest?.text ?? null;
}

/** How many typos separate two spellings: a letter added, dropped or changed, or two neighbours swapped. */
export function typos(a: string, b: string): number {
  let before: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      let count = Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) count = Math.min(count, before[j - 2]! + 1);
      row.push(count);
    }
    before = previous;
    previous = row;
  }
  return previous[b.length]!;
}

const digits = (text: string) => text.replace(/\P{N}/gu, "");

/**
 * The answer that `typed` misspells, if there is exactly one nearest. Short answers forgive
 * nothing ("Iran" is not "Iraq"), and the first letter and any digits must be right: those are
 * rarely typos and often another word ("Beach" is not "Peach", "Apollo 12" is not "Apollo 11").
 */
function misspelled(answers: Map<string, Answer>, typed: string): Answer | undefined {
  let nearest: Answer | undefined;
  let fewest = Infinity;
  let tied = false;
  for (const [spelling, answer] of answers) {
    if (spelling[0] !== typed[0] || digits(spelling) !== digits(typed)) continue;
    const allowed = spelling.length < 5 ? 0 : spelling.length < 9 ? 1 : 2;
    const count = typos(spelling, typed);
    if (count > allowed || count > fewest) continue;
    if (count < fewest) tied = false;
    else if (answer !== nearest) tied = true;
    nearest = answer;
    fewest = count;
  }
  return tied ? undefined : nearest;
}

/** A map name's words without its "ze" prefix. */
const mapWords = (text: string) => {
  const words = text.split(/[^\p{L}\p{N}\p{M}]+/u).map(normalize).filter(Boolean);
  return words[0] === "ze" ? words.slice(1) : words;
};
const startsWithWords = (words: string[], start: string[]) => start.length <= words.length && start.every((word, i) => words[i] === word);

/**
 * The map that `input` names by its first whole words ("pirates port" for ze_pirates_port_royal): only map names (texts
 * starting "ze_") complete, as players leave off their versions and suffixes. When several maps start that way, the one
 * whose name starts every other's wins (ze_pirates_port_royal over ze_pirates_port_royal_xmas); otherwise it is null, as
 * "paranoid" could be ze_paranoid_classic or ze_paranoid_rezurrection (and is no misspelt ze_paranoia). Undefined when no map starts so.
 */
function completed(answers: Map<string, Answer>, input: string): Answer | null | undefined {
  const typed = mapWords(input);
  if (typed.join("").length < 3) return undefined;
  const shortest = new Map<Answer, string[]>();
  for (const answer of new Set(answers.values())) {
    if (!/^ze_/i.test(answer.text)) continue;
    for (const spelling of [answer.text, ...(answer.aliases ?? [])]) {
      const words = mapWords(spelling);
      const best = shortest.get(answer);
      if (startsWithWords(words, typed) && (!best || words.length < best.length)) shortest.set(answer, words);
    }
  }
  const [first, ...rest] = [...shortest].sort(([, a], [, b]) => a.length - b.length);
  if (!first) return undefined;
  return rest.some(([, words]) => words.length === first[1].length || !startsWithWords(words, first[1])) ? null : first[0];
}

export function judge(index: PromptIndex, promptId: string, input: string): Verdict | null {
  const entry = index.get(promptId);
  if (!entry) return null;
  const typed = normalize(input);
  const completion = entry.answers.has(typed) ? undefined : completed(entry.answers, input);
  const answer = entry.answers.get(typed) ?? (completion === undefined ? misspelled(entry.answers, typed) : completion);
  if (!answer) return { answer: null, rarity: 0 };
  const suit = answerSuit([answer.text, ...(answer.aliases ?? [])]);
  return { answer: answer.text, rarity: TIERS[answer.tier], ...(suit === undefined ? {} : { suit }) };
}
