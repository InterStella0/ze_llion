import type { Finish, Mode } from "../../shared/room";
import { COLOR_SUITS } from "../../shared/suits";
import { HUMANS_AT_START, METERS_PER_POINT, TIERS } from "../../shared/types";
import { formatMeters, lightOf } from "../depth";
import { siteHost } from "../discord";
import { t } from "../language";
import { CHAOS_AIR_SECONDS, humansWon, lostDive, survivors, type Daily, type Game } from "../state";
import { FONTS, drawText, fit, measure, pitch, plain, rise, wrap, type Font, type TextColor } from "./font";
import { Frame, PALETTE, dither, hash, nameInk, still, type Light } from "./frame";
import { themeOf } from "./themes";
import { SMALL_TRIGGER_UNPRESSED, TRIGGER_UNPRESSED, drawPressedTrigger, pressedTrigger, triggerLight } from "./triggers";
import { tierGlow, tierInk, tierNote } from "./tiers";
import { SUIT_COLORS } from "./skins";
import { humanGlow, humanRows } from "./people";
import { ZOMBIES } from "./zombies";
import { drawMark } from "./ui";
import type { Wardrobe } from "./wardrobe";

/** `host` is the id of the room's host as the dive ended. */
export type RoomLog = { mode: Mode; host?: number; divers: (Finish & { name: string; suit: number })[] };
export type Log = Game | RoomLog;
export const isRoom = (log: Log): log is RoomLog => "divers" in log;

/** `answer` is null when the air ran out first. `answers` are all of a swarm's right answers to the prompt, the rarest first. */
/** `meters` is how far a right answer took the humans, its quickness among them; without it, its points' worth. */
export type Hung = { prompt: string; pack: string | null; answer: string | null; rarity: number; answers?: string[]; meters?: number };
type Diver = RoomLog["divers"][number];
/** A row of triggers on screen: `count` triggers of one line from its `from`th, wired to a conduit along the wall at `y`. */
type Row = { line: number; from: number; count: number; y: number };
type Lamp = { line: number; lamp: number };
/** A lamp, a suit the dive unlocked, the line that shares a daily dive's result, or the line back. */
type Spot = Lamp | { suit: number } | "share" | "back";
const isLamp = (spot: Spot): spot is Lamp => typeof spot === "object" && "line" in spot;

/** How long the sea takes to fade to black once the divers are back at the surface, and each lamp to rise into its row. */
export const FADE_SECONDS = 1;
const RISE_SECONDS = 0.7;
/** When the first lamp starts to rise, and the most time between one lamp and the next. */
const RISE_FROM = 0.35;
const STAGGER = 0.06;
/**
 * Once the lamps have arrived the words come in, each part this many seconds after the lamps: the head, what is under
 * it, the names or numbers of the lamps, the details of the lamp in focus and the line back.
 */
const WORDS_AT = { head: 0, under: 0.1, names: 0.2, details: 0.3, back: 0.45 };
const WORDS_SECONDS = 0.4;
/** How far a part of the words that comes in at `at` has come, `after` seconds after the lamps arrived: 1 once it is whole. */
const coming = (after: number, at: number) => (after - at) / WORDS_SECONDS;
/** How many pixels of cable run from the conduit down to a trigger's panel. */
const CABLE = 4;
const UNDER = [".a.", "a.a"];
/** An eye with a slit pupil, looking left (-1), ahead (0) or right (1). */
const EYE = (look: number) => [".777.", "77777", ".777."].map((row, j) => row.slice(0, look + 2) + (j === 1 ? "0" : "x") + row.slice(look + 3));
const EYE_SHUT = [".....", "r...r", ".rrr."];
/** Where the eyes open, as shares of the screen's width and height: in the dark the words and lamps leave free. */
const EYES_WIDE: [number, number][] = [[0.08, 0.12], [0.84, 0.17], [0.05, 0.62], [0.9, 0.68], [0.18, 0.9], [0.76, 0.92]];
const EYES_NARROW: [number, number][] = [[0.12, 0.05], [0.8, 0.08], [0.06, 0.42], [0.88, 0.46], [0.18, 0.8], [0.76, 0.84]];
/** How long the lamps take to sink into the dark when the suits a dive unlocked follow them, and between one suit coming and the next. */
const SWAP_SECONDS = 0.5;
const SUIT_STAGGER = 0.35;
/** How long a new suit takes to rise into its place, and how far it rises. */
const SUIT_RISE = 0.6;
const SUIT_FROM = 14;
const BURST_SECONDS = 0.8;
/** How long the line that shares says it copied, and how long a refusal stands when the browser would not. */
const COPIED_SECONDS = 2;
const REFUSED_SECONDS = 4;
/** Between the line that shares and the line back, where they stand side by side. */
const LEAVING_GAP = 24;
const SPARK = ["a.a", ".c.", "a.a"];
/** The picture shared of a daily dive: its frame's size, and how many pixels of the picture make one of the frame (1200 by 632 in all, as a link preview is). */
const CARD = { width: 300, height: 158, scale: 4 };
/** Long enough after the divers surfaced for the whole screen to have come in. */
const LONG_AFTER = 10;
/** How bright the map stays behind the end screen, as a share of its colours. */
const DIM = 0.2;
/** For each colour, the one nearest to it at `DIM` of its brightness: the map behind the end screen in those. */
const DIMMED = (() => {
  const rgb = PALETTE.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  return Uint8Array.from(rgb, (c) => {
    let best = 0;
    let far = Infinity;
    rgb.forEach((o, k) => {
      const d = o.reduce((sum, v, j) => sum + (v - c[j]! * DIM) ** 2, 0);
      if (d < far) (far = d), (best = k);
    });
    return best;
  });
})();

/**
 * The banner at the top, as a ZE server ends a round: a plate that says which side won with a fact of the round under
 * it, then a strip with the round's MVP. Heights in pixels, and the gap between the two.
 */
const PLATE = 24;
const STRIP = 21;
const BANNER_GAP = 3;
const BANNER = PLATE + BANNER_GAP + STRIP;
/** The MVP's picture, a square with a border. */
const AVATAR = 16;
const CHEVRONS = ["x..x..", ".x..x.", "..x..x", ".x..x.", "x..x.."];
/** Each side's colours: the plate, its mesh and its ends, the fact, the strip and its squares, and the MVP's name and the line under it. */
const SIDES = {
  humans: { plate: 3, mesh: 4, edge: 7, title: 7, fact: 7, strip: 4, cells: 5, name: 7, under: 6 },
  zombies: { plate: 12, mesh: 13, edge: 15, title: 15, fact: 16, strip: 12, cells: 13, name: 16, under: 14 },
};
/** What the banner says: who won, a fact, the MVP's name and picture (with the characters of it that glow), and a line about them. */
type Round = { side: keyof typeof SIDES; fact: string; mvp: string; avatar: string[]; glows?: string; under: string };

const nameHash = (name: string) => [...name].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7);

/** A square of `size` from the top of a sprite, around its head. */
function portrait(rows: string[], size = AVATAR - 2): string[] {
  const top = Math.max(0, rows.findIndex((row) => /[^.]/.test(row)));
  let from = Infinity;
  let to = -1;
  for (const row of rows.slice(top, top + 6)) {
    for (let i = 0; i < row.length; i++) if (row[i] !== ".") (from = Math.min(from, i)), (to = Math.max(to, i));
  }
  const left = Math.round((from + to + 1 - size) / 2);
  return rows.slice(top, top + size).map((row) => Array.from({ length: size }, (_, i) => row[left + i] ?? ".").join(""));
}
const humanAvatar = (suit: number) => {
  return { avatar: portrait(humanRows(suit, 0, 0, true)), glows: humanGlow(suit) };
};
const zombieAvatar = (name: string) => {
  const all = Object.values(ZOMBIES);
  const zombie = all[nameHash(name) % all.length]!;
  return { avatar: portrait(zombie.frames[0]!), glows: zombie.glow };
};

const { tiny, medium, large } = FONTS;

/** `text` cut to `width`, ending in dots when it was cut. */
function clip(font: Font, text: string, width: number): string {
  if (measure(font, text) <= width) return text;
  const chars = [...text];
  while (chars.length > 1 && measure(font, `${chars.join("")}...`) > width) chars.pop();
  return `${chars.join("").trimEnd()}...`;
}

function dailyWords({ number, scored, depth, streak }: Daily): string {
  const words = t().ending;
  if (scored) return streak > 1 ? `${words.daily(number)} ~ ${words.streak(streak)}` : words.daily(number);
  return [words.daily(number), words.notScored, ...(depth === null ? [] : [words.scoredDive(formatMeters(depth))])].join(" ~ ");
}
const amber = (tall: number) => (row: number) => (row < tall * 0.3 ? 16 : row < tall * 0.8 ? 15 : 14);
const ease = (t: number) => 1 - (1 - t) ** 3;
/** How rare a lamp burns: a swarm's lamp holds the points of all a diver's answers to a prompt, which can pass the rarest answer's. */
const glow = (hung: Hung) => Math.min(TIERS.gem, hung.rarity);

/** By how many tiers an answer reached, as its lamp burns: 0 is a lamp left unlit, 5 a gem. */
const SHARED_LAMPS = ["⬛", "🟫", "🟧", "🟨", "🟩", "💎"];

/** A daily dive's result as text to paste elsewhere: the dive, its depth, a square for each lamp, and where to play. */
export function sharedText(game: Game, address: string): string {
  const lamps = game.results.map((result) => SHARED_LAMPS[result.correct ? Object.values(TIERS).filter((points) => points <= result.rarity).length : 0]);
  return [t().ending.shared(game.daily!.number), [formatMeters(game.depth), themeOf(game.daily!.day).name].join(" ~ "), lamps.join(""), address].join("\n");
}

/**
 * The screen that ends a dive. The lamp in focus says what lit it. In a room every diver has a row of their own, the
 * winner's first. Left and Right move along a row, Up and Down between rows and to the line that leads back.
 */
export class Ending {
  /** Every line of lamps: the player's own, or one for each diver of the room in the order they finished. */
  private lines: Hung[][];
  private divers: Diver[] = [];
  private spot: Spot = "back";
  /** The lamp last in focus: the line back keeps its details on the screen. */
  private lastLamp: Lamp | null = null;
  /** The frame's colours as the map was last drawn under the end screen. */
  private map: { width: number; height: number; color: Uint8Array } | null = null;

  /**
   * The map as the scene last drew it under its words, `width` pixels wide: it stays behind the end screen, dimmed, as
   * a ZE round ends over the map where the humans escaped.
   */
  keepMap(color: Uint8Array, width: number) {
    this.map = { width, height: color.length / width, color: color.slice() };
  }
  /** Likewise the new suit last in focus, whose way of unlocking stays on the screen. */
  private lastSuit: number | null = null;
  /** In a room whose rows are longer than the screen, the first lamp shown. */
  private offset = 0;
  /** Where the lamps and the line back were last drawn, for the pointer. */
  private spots: { spot: Spot; x: number; y: number; w: number; h: number }[] = [];
  /** The span the words take on each row of the frame, which the tape of a chaos dive leaves readable. */
  wordsFrom = new Int16Array(0);
  wordsTo = new Int16Array(0);
  /** Where the focus is on the frame: the tape's faults gather there, and the eyes look at it. */
  point = { x: 0, y: 0 };
  /** When the lamps gave way to the suits the dive unlocked, in the seconds of `draw`'s `time`. */
  private unveiled: number | null = null;
  /** What sharing last said, when, in the same seconds, and whether it was a refusal. */
  private told: { at: number; words: string; refused: boolean } | null = null;
  /** The picture of the result, made once, as soon as all it shows is known. */
  private picture: Promise<Blob> | null = null;
  /** Drawn as that picture: without the details of a lamp or the lines under the lamps, and with the game's name. */
  private pictured = false;
  /** Discord shows the game in its small floating window, where nothing can be pressed: only the result is drawn. */
  glance = false;
  /** Given what a daily dive's result shares once it is made, for the server to keep for /share in Discord. */
  keep?: (day: string, picture: Blob, text: string) => void;
  /** Called once, as the banner's title saying which side won starts to show. */
  won?: (side: "humans" | "zombies") => void;
  private calledWin = false;

  constructor(
    private log: Log,
    /** In a room, the diver whose row has the focus first: the player's own, or the winner for one who only watched. */
    follow?: number,
    /** The suits the dive unlocked, shown after the lamps, where they can be put on. */
    private fresh: number[] = [],
    private wardrobe?: Pick<Wardrobe, "worn" | "wear">,
  ) {
    if (isRoom(log)) {
      this.divers = log.divers.toSorted((a, b) => a.place - b.place);
      this.lines = this.divers.map((diver) => diver.said.map((said) => ({ prompt: said.prompt, pack: null, answer: said.answer, rarity: said.rarity, answers: said.answers, meters: said.meters })));
    } else {
      this.lines = [log.prompts.slice(0, log.results.length).map((prompt, i) => {
        const result = log.results[i]!;
        return { prompt: prompt.text, pack: prompt.pack, answer: result.correct ? result.answer : null, rarity: result.correct ? result.rarity : 0, answers: result.answers, meters: result.meters };
      })];
    }
    // The focus starts on the rarest lamp of the player's own line: the answer to remember.
    const line = Math.max(0, this.divers.findIndex((diver) => diver.id === follow));
    const lamps = this.lines[line] ?? [];
    const rarest = lamps.reduce((best, hung, i) => (hung.rarity > (lamps[best]?.rarity ?? -1) ? i : best), 0);
    this.focus = lamps.length ? { line, lamp: rarest } : "back";
  }

  get focus(): Spot {
    return this.spot;
  }

  set focus(spot: Spot) {
    this.spot = spot;
    if (isLamp(spot)) this.lastLamp = spot;
    else if (typeof spot === "object") this.lastSuit = spot.suit;
  }

  /** The lamp whose details are shown: the one in focus, or the one last in focus while the line back has it. */
  get focused(): Hung | null {
    return this.lastLamp && this.lines[this.lastLamp.line]![this.lastLamp.lamp]!;
  }

  /** Only the player's scored daily dive offers its result to share. */
  private get shares(): boolean {
    return !isRoom(this.log) && !!this.log.daily?.scored;
  }

  private labels() {
    const words = t().ending;
    return { share: words.share, back: isRoom(this.log) ? words.backToRoom : words.backToTitle };
  }

  /** The rows of lines under the lamps: the line that shares stands beside the line back where both fit, or else over it. */
  private leaving(W: number): ("share" | "back")[][] {
    if (!this.shares) return [["back"]];
    const { share, back } = this.labels();
    return measure(tiny, share) + LEAVING_GAP + measure(tiny, back) <= W - 16 ? [["share", "back"]] : [["share"], ["back"]];
  }

  /** Says whether the focus moved. */
  move(way: "up" | "down" | "left" | "right", frame: Frame): boolean {
    const rows = this.rows(frame);
    const leaving = this.leaving(frame.width);
    const was = this.focus;
    if (this.unveiled !== null) return this.moveAmongSuits(way);
    const at = rows.findIndex((row) => isLamp(was) && row.line === was.line && was.lamp >= row.from && was.lamp < row.from + row.count);
    if (way === "left" || way === "right") {
      const by = way === "left" ? -1 : 1;
      if (!isLamp(was)) {
        const row = leaving.find((lines) => lines.some((line) => line === was));
        const next = row?.[row.indexOf(was as "share" | "back") + by];
        if (!next) return false;
        this.focus = next;
        return true;
      }
      const lamp = was.lamp + by;
      if (lamp < 0 || lamp >= this.lines[was.line]!.length) return false;
      this.focus = { line: was.line, lamp };
    } else {
      // Up and Down go round: from the last row of lamps to the lines under them, and from there to the first row.
      const stops = [...rows.map((_, i) => i), ...leaving.map((_, i) => -1 - i)];
      const from = isLamp(was) ? at : rows.length + leaving.findIndex((lines) => lines.some((line) => line === was));
      const next = stops[(from + (way === "up" ? -1 : 1) + stops.length) % stops.length]!;
      if (next < 0) {
        const lines = leaving[-1 - next]!;
        this.focus = lines.includes("back") ? "back" : lines[0]!;
      } else {
        const row = rows[next]!;
        // The lamp in the same column, or the row's last if it is shorter.
        const column = isLamp(was) ? was.lamp - rows[at]!.from : 0;
        this.focus = { line: row.line, lamp: row.from + Math.max(0, Math.min(row.count - 1, column)) };
      }
    }
    return true;
  }

  /** Left and Right go along the new suits; Up and Down between them and the line back. */
  private moveAmongSuits(way: "up" | "down" | "left" | "right"): boolean {
    const was = this.focus;
    if (way === "up" || way === "down") {
      this.focus = was === "back" ? { suit: this.fresh[0]! } : "back";
      return true;
    }
    if (typeof was !== "object" || !("suit" in was)) return false;
    const suit = this.fresh[this.fresh.indexOf(was.suit) + (way === "left" ? -1 : 1)];
    if (suit === undefined) return false;
    this.focus = { suit };
    return true;
  }

  /**
   * Leaving the lamps of a dive that unlocked suits shows those suits first, on a screen of their own. Says whether it
   * did, so that leaving goes on only from there.
   */
  unveil(time: number): boolean {
    if (!this.fresh.length || !this.wardrobe || this.unveiled !== null) return false;
    this.unveiled = time;
    this.focus = { suit: this.fresh[0]! };
    this.spots = [];
    return true;
  }

  at(x: number, y: number): Spot | null {
    return this.spots.find((spot) => x >= spot.x && x < spot.x + spot.w && y >= spot.y && y < spot.y + spot.h)?.spot ?? null;
  }

  choose(spot: Spot) {
    this.focus = spot;
  }

  /** Enter on a new suit puts it on, and on the line that shares shares. Says whether it was either, so that Enter elsewhere leaves the screen. */
  enter(): boolean {
    const spot = this.focus;
    if (spot === "share") {
      this.share();
      return true;
    }
    if (typeof spot !== "object" || !("suit" in spot)) return false;
    this.wardrobe?.wear(spot.suit);
    return true;
  }

  /**
   * On a phone the picture goes to the share sheet, with the text. Elsewhere both are copied: what they are pasted into
   * takes the picture if it can, and the text if not. Both must start while the press still counts as the player's.
   */
  private share() {
    if (isRoom(this.log)) return;
    const words = t().ending;
    const text = sharedText(this.log, siteHost());
    const picture = this.makePicture();
    // The same clock as the time `draw` is given, which comes from requestAnimationFrame.
    const tell = (said: string, refused: boolean) => (this.told = { at: performance.now() / 1000, words: said, refused });
    const file = (blob: Blob) => new File([blob], "ze_llion.png", { type: "image/png" });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file(new Blob())] })) {
      // Closing the sheet without sharing is no refusal.
      picture
        .then((blob) => navigator.share({ files: [file(blob)], text }))
        .catch((error: unknown) => (error as Error | undefined)?.name !== "AbortError" && tell(words.notShared, true));
      return;
    }
    // A picture still being made is handed over as a promise: Safari copies only what is given during the press itself.
    navigator.clipboard
      .write([new ClipboardItem({ "image/png": picture, "text/plain": new Blob([text], { type: "text/plain" }) })])
      .then(() => tell(words.copied, false), () => tell(words.notCopied, true));
  }

  private makePicture(): Promise<Blob> {
    return (this.picture ??= new Promise((resolve, reject) => {
      const frame = new Frame();
      frame.resize(CARD.width, CARD.height);
      const card = new Ending(this.log);
      card.pictured = true;
      card.focus = "back";
      const lights = card.draw(frame, [], LONG_AFTER, 0);
      still(frame, lights, CARD.scale).toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no picture was made"))), "image/png");
    }));
  }

  private rows(frame: Frame): Row[] {
    const { width: W, height: H } = frame;
    const wide = W >= 300;
    if (!this.divers.length) {
      const count = this.lines[0]!.length;
      const per = wide || this.glance ? count : 5;
      const under = isRoom(this.log) ? 0 : (this.log.chaos ? tiny.height + 3 : 0) + (this.log.daily ? 2 * tiny.height + 6 : 0);
      const top = this.bannerTop(W) + BANNER + 12 + under;
      return Array.from({ length: Math.ceil(count / per) }, (_, i) => ({ line: 0, from: i * per, count: Math.min(per, count - i * per), y: top + i * 60 }));
    }
    const { top, pitch, fit } = this.roomLayout(frame);
    const shown = this.columns(W).shown;
    return this.divers.slice(0, fit).map((_, line) => ({ line, from: this.offset, count: Math.max(0, Math.min(shown, this.lines[line]!.length - this.offset)), y: top + line * pitch }));
  }

  private roomLayout(frame: Frame) {
    const { width: W, height: H } = frame;
    const wide = W >= 300;
    // A glance has no line back and no details: the rows take the whole screen, and as many as fit are shown, from the first place.
    const top = this.headHeight(W) + (wide || this.glance ? 8 : 14);
    const back = this.glance ? H - 4 : H - (wide ? 14 : 22);
    const words = this.glance ? 0 : wide ? 56 : 76;
    const count = this.divers.length;
    const pitch = Math.max(12, Math.min(wide ? 20 : 34, Math.floor((back - words - 10 - top) / count)));
    const fit = this.glance ? Math.max(1, Math.min(count, Math.floor((back - 10 - top) / pitch) + 1)) : count;
    const bottom = top + (count - 1) * pitch + (wide ? 10 : 14);
    return { top, pitch, fit, small: wide, details: bottom + Math.max(6, Math.floor((back - words - bottom) / 2)) };
  }

  /** In a room: where the lamps start (after the names), how far apart they are, and how many fit. */
  private columns(W: number) {
    const names = W >= 300 ? 58 : 52;
    const most = Math.max(1, ...this.lines.map((lamps) => lamps.length));
    const room = W - names - 8;
    const gap = Math.max(8, Math.min(26, Math.floor(room / most)));
    return { left: names + 4, gap, shown: Math.floor(room / gap) };
  }

  /** Where the banner starts. */
  private bannerTop(W: number): number {
    return isRoom(this.log) ? (W >= 300 ? 4 : 8) : W >= 300 ? 8 : this.glance ? 8 : 40;
  }

  /** A wide screen has no room for the strip over six rows of a room: the MVP goes in the plate. */
  private compact(W: number): boolean {
    return W >= 300 && this.divers.length > 3;
  }

  private headHeight(W: number): number {
    return this.bannerTop(W) + (this.compact(W) ? PLATE : BANNER);
  }

  private detailsTop(frame: Frame): number {
    if (!this.divers.length) return this.rows(frame).at(-1)!.y + (frame.width >= 300 ? 44 : 50);
    return this.roomLayout(frame).details;
  }

  /** What won it, and how deep they got. */
  private whyWords(): string {
    if (!isRoom(this.log)) return "";
    const deepest = Math.max(0, ...this.divers.filter((diver) => diver.won).map((diver) => diver.depth));
    return `${t().ending.why(this.log.mode === "deepest" || this.log.mode === "swarm")} ~ ${formatMeters(deepest)}`;
  }

  /**
   * Draw the screen over the sea, `since` seconds after the divers surfaced. The sea already on the frame fades out,
   * and with it the lights it gave (`sea`). Returns the lights to lay over the frame.
   */
  draw(frame: Frame, sea: Light[], since: number, time: number): Light[] {
    const { width: W, height: H } = frame;
    // Made ahead, since the share sheet must be opened during the press, which would not wait for it. Not by the picture
    // itself: it is drawn while its maker's `picture` is still unset, so each picture would make another, without end.
    const log = this.log;
    if (this.shares && !this.pictured && !this.picture && !isRoom(log) && log.daily?.beaten !== undefined) {
      const day = log.daily.day;
      this.makePicture().then((picture) => this.keep?.(day, picture, sharedText(log, siteHost())), () => {});
    }
    if (this.wordsFrom.length !== H) {
      this.wordsFrom = new Int16Array(H);
      this.wordsTo = new Int16Array(H);
    }
    this.wordsFrom.fill(W);
    this.wordsTo.fill(-1);
    this.point = { x: W >> 1, y: H >> 1 };
    const swapped = this.unveiled === null ? 0 : (time - this.unveiled) / SWAP_SECONDS;
    if (swapped >= 1) {
      this.dark(frame, 1);
      return this.drawSuits(frame, time - this.unveiled! - SWAP_SECONDS, time);
    }
    const fade = Math.min(1, since / FADE_SECONDS);
    this.dark(frame, fade);
    const lights: Light[] = sea.map((light) => ({ ...light, strength: light.strength * (1 - fade) }));
    const shown = this.drawLamps(frame, lights, since, time);
    if (!swapped) return shown;
    this.dark(frame, swapped);
    this.wordsFrom.fill(W);
    this.wordsTo.fill(-1);
    return shown.map((light) => ({ ...light, strength: light.strength * (1 - swapped) }));
  }

  /** The map the run ended on, dimmed, over `fade` of the frame's pixels; plain dark where there is none, or the frame has changed size. */
  private dark(frame: Frame, fade: number) {
    const { width: W, height: H } = frame;
    const map = this.map?.width === W && this.map.height === H ? this.map.color : null;
    frame.block = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) if (fade >= 1 || dither(x, y, fade)) frame.put(x, y, map ? DIMMED[map[y * W + x]!]! : dither(x, y, 0.5 + 0.5 * Math.abs(y / H - 0.4)) ? 0 : 1);
    }
    frame.block = -1;
  }

  private drawLamps(frame: Frame, lights: Light[], since: number, time: number): Light[] {
    const { width: W, height: H } = frame;
    const wide = W >= 300;
    const log = this.log;
    const chaos = isRoom(log) ? log.mode === "chaos" : log.chaos;
    const lost = !isRoom(log) && lostDive(log);

    if (this.divers.length && isLamp(this.focus)) {
      // A row too long for the screen moves along with the focus.
      const { shown } = this.columns(W);
      const lamp = this.focus.lamp;
      if (lamp < this.offset) this.offset = lamp;
      if (lamp >= this.offset + shown) this.offset = lamp - shown + 1;
    }
    const rows = this.rows(frame);
    this.spots = [];
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    const stagger = Math.min(STAGGER, 0.8 / Math.max(1, total));
    const arrived = RISE_FROM + stagger * total + RISE_SECONDS;
    let order = 0;
    const room = this.divers.length > 0;
    const small = room && this.roomLayout(frame).small;
    const cable = small ? 2 : CABLE;
    for (const row of rows) {
      const cols = this.columns(W);
      const gap = room ? cols.gap : Math.min(wide ? 28 : 34, Math.floor((W - 16) / Math.max(1, row.count)));
      const xs = Array.from({ length: row.count }, (_, k) => (room ? cols.left + k * gap + ((gap - 5) >> 1) : Math.round(W / 2 + (k - (row.count - 1) / 2) * gap) - 2));
      const left = room ? cols.left - 4 : 0;
      // A lost run's conduit is torn off after its last trigger, the cable hanging loose out of it.
      const cut = lost && row.from + row.count === this.lines[0]!.length ? xs.at(-1)! + 9 : W;
      if (since > RISE_FROM) {
        for (let x = left; x < cut; x++) {
          const live = since > arrived && xs.some((lx, k) => this.lines[row.line]![row.from + k]!.answer && Math.abs(lx + 2 - x) < 6);
          const clamp = (x - left) % 24 === 12;
          frame.put(x, row.y, clamp ? 6 : live ? 14 : 5);
          frame.put(x, row.y + 1, clamp ? 5 : live ? 13 : 3);
        }
        if (cut < W) for (let j = 2; j < 12; j++) frame.put(cut + (j > 7 ? 1 : 0), row.y + j, j % 3 === 2 ? 3 : 4);
      }
      this.reveal(frame, coming(since - arrived, WORDS_AT.names));
      if (room) this.drawName(frame, row, since > arrived);
      frame.veil = null;
      xs.forEach((lx, k) => {
        const lamp = row.from + k;
        const hung = this.lines[row.line]![lamp]!;
        const rarity = glow(hung);
        const on = !this.glance && isLamp(this.focus) && this.focus.line === row.line && this.focus.lamp === lamp;
        const top = row.y + 1;
        const t = Math.max(0, Math.min(1, (since - RISE_FROM - stagger * order++) / RISE_SECONDS));
        if (t <= 0) return;
        const y = Math.round(top + cable + 1 + (1 - ease(t)) * (H - top + 10));
        if (t >= 1) for (let j = 1; j <= cable; j++) frame.put(lx + 2, top + j, hung.answer ? (j % 2 ? 13 : 12) : 3);
        frame.block = 166;
        if (small) {
          frame.emit = hung.answer ? 60 + rarity * 1.9 : 0;
          const pressed = pressedTrigger(rarity, true);
          frame.sprite(hung.answer ? pressed.rows : SMALL_TRIGGER_UNPRESSED, lx + 1, y, hung.answer ? pressed.glow : undefined);
          frame.emit = 0;
          if (hung.answer) lights.push({ x: lx + 2.5, y: y + 2, radius: 6 + rarity * 0.12, rgb: triggerLight(rarity), strength: 0.06 + (rarity / 100) * 0.25 });
        } else if (hung.answer && chaos && hash(lamp * 13 + 5, Math.floor(time * 9)) < 0.06) {
          drawPressedTrigger(frame, rarity, lx, y, time, true);
        } else if (hung.answer) {
          frame.emit = 100 + rarity;
          drawPressedTrigger(frame, rarity, lx, y, time);
          frame.emit = 0;
          // Rows of a room hang close together, and their light would run into one glare.
          lights.push({ x: lx + 2.5, y: y + 3, radius: (12 + rarity * 0.22) * (room ? 0.8 : 1.3), rgb: triggerLight(rarity), strength: (0.1 + (rarity / 100) * 0.4) * (room ? 0.6 : 1) });
        } else frame.sprite(TRIGGER_UNPRESSED, lx, y);
        frame.block = -1;
        if (on) this.point = { x: lx + 2, y: y + 3 };
        if (since < arrived) return;
        this.reveal(frame, coming(since - arrived, WORDS_AT.names));
        if (room) {
          if (on) {
            frame.emit = 220;
            frame.sprite(UNDER, lx + 1, y + (small ? 5 : 8));
            frame.emit = 0;
          }
          this.spots.push({ spot: { line: row.line, lamp }, x: lx + 2 - (gap >> 1), y: top - 2, w: gap, h: small ? 11 : 16 });
        } else {
          const label = String(lamp + 1);
          const ny = y + 14;
          if (on) drawMark(frame, lx + 3 - (measure(tiny, label) >> 1) - 6, ny + 1);
          this.say(frame, tiny, label, lx + 3, ny, on ? 16 : hung.answer ? 6 : 4, true, on ? 70 : 0);
          this.spots.push({ spot: { line: row.line, lamp }, x: lx + 2 - (gap >> 1), y: top - 4, w: gap, h: 30 });
        }
        frame.veil = null;
      });
    }
    if (since < arrived) return lights;

    // Each part leaves its veil on the frame for the next to replace.
    this.drawHead(frame, since - arrived);
    if (this.pictured) this.drawSignature(frame);
    else if (!this.glance) {
      this.drawDetails(frame, since - arrived);
      this.drawLeaving(frame, since - arrived, time);
    }
    if (chaos) this.drawEyes(frame, since - arrived, time, lost);
    return lights;
  }

  /** The game's name and where it is played, under the lamps of the picture shared. */
  private drawSignature(frame: Frame) {
    const { width: W, height: H } = frame;
    this.say(frame, large, "ZE_LLION", W >> 1, H - 40, nameInk((W >> 1) - (measure(large, "ZE_LLION") >> 1), measure(large, "ZE_LLION")), true, 110);
    this.say(frame, tiny, siteHost().toUpperCase(), W >> 1, H - 18, 6, true);
  }

  /** The lines under the lamps: the one that shares a daily dive's result, and the one back. */
  private drawLeaving(frame: Frame, after: number, time: number) {
    const { width: W, height: H } = frame;
    const backY = H - (W >= 300 ? 14 : 22);
    const labels = this.labels();
    const leaving = this.leaving(W);
    const lines = leaving.flatMap((row, r) => {
      const y = backY - (leaving.length - 1 - r) * 16;
      let x = (W >> 1) - ((row.reduce((sum, line) => sum + measure(tiny, labels[line]), 0) + LEAVING_GAP * (row.length - 1)) >> 1);
      return row.map((line) => {
        const at = { line, x, y };
        x += measure(tiny, labels[line]) + LEAVING_GAP;
        return at;
      });
    });
    const told = this.told;
    const since = told ? time - told.at : Infinity;
    this.reveal(frame, coming(after, WORDS_AT.back));
    for (const { line, x, y } of lines) {
      const on = this.focus === line;
      const label = labels[line];
      if (on) drawMark(frame, x - 6, y + 1);
      if (on) this.point = { x: x + (measure(tiny, label) >> 1), y: y + 3 };
      this.say(frame, tiny, line === "share" && told && !told.refused && since < COPIED_SECONDS ? told.words : label, x, y, on ? 16 : 7, false, on ? 70 : 0);
      // Room for a fingertip around the line.
      this.spots.push({ spot: line, x: x - 10, y: y - 6, w: measure(tiny, label) + 20, h: 17 });
    }
    if (told?.refused && since < REFUSED_SECONDS) this.centred(frame, tiny, told.words, lines[0]!.y - 12, 18);
    frame.veil = null;
  }

  /** The suits the dive unlocked, `after` seconds after the lamps sank away. */
  private drawSuits(frame: Frame, after: number, time: number): Light[] {
    const { width: W, height: H } = frame;
    const words = t();
    const lights: Light[] = [];
    const per = Math.max(1, Math.min(this.fresh.length, Math.floor((W - 16) / 48)));
    const cell = Math.min(72, Math.floor((W - 16) / per));
    const rowsOf = Math.ceil(this.fresh.length / per);
    const pitch = 80;
    const top = Math.max(8, Math.round(H / 2 - (rowsOf * pitch + 22 + 12) / 2));
    this.spots = [];
    this.reveal(frame, coming(after, 0));
    const heading = this.fresh.length > 1 ? words.ending.newSuits : words.ending.newSuit;
    this.say(frame, medium, heading.toUpperCase(), W >> 1, top, amber(medium.height), true, 255);
    frame.veil = null;
    this.fresh.forEach((suit, i) => {
      const row = Math.floor(i / per);
      const inRow = Math.min(per, this.fresh.length - row * per);
      const cx = Math.round(W / 2 + (i - row * per - (inRow - 1) / 2) * cell);
      const feet = top + 22 + row * pitch + 38;
      const since = after - 0.2 - i * SUIT_STAGGER;
      if (since <= 0) return;
      const risen = ease(Math.min(1, since / SUIT_RISE));
      const on = !this.glance && typeof this.focus === "object" && "suit" in this.focus && this.focus.suit === suit;
      const bob = risen >= 1 ? Math.round(Math.sin(time * 1.6 + i * 2)) : 0;
      const sprite = humanRows(suit, time, i, false);
      const y = feet - sprite.length + Math.round((1 - risen) * SUIT_FROM) + bob;
      this.burst(frame, cx, feet - 14, since, i);
      this.twinkle(frame, cx, feet - 14, time, i, risen);
      this.reveal(frame, risen);
      frame.emit = on ? 50 : 30;
      frame.sprite(sprite, cx - (sprite[0]!.length >> 1), y, humanGlow(suit));
      frame.emit = 0;
      frame.veil = null;
      lights.push({ x: cx, y: feet - 14, radius: 26 + (on ? 6 : 0), rgb: [255, 190, 110], strength: (on ? 0.4 : 0.28) * risen });
      if (since < SUIT_RISE) return;
      this.reveal(frame, coming(since - SUIT_RISE, 0));
      this.say(frame, tiny, plain(words.suits.names[suit]!), cx, feet + 5, 16, true, 70);
      const worn = this.wardrobe!.worn === suit;
      const line = worn ? words.suits.worn : words.ending.wear;
      const ly = feet + 15;
      if (on) {
        drawMark(frame, cx - (measure(tiny, line) >> 1) - 6, ly + 1);
        this.point = { x: cx, y: ly + 3 };
      }
      // Nothing is put on from a glance.
      if (!this.glance) this.say(frame, tiny, line, cx, ly, on ? 16 : worn ? 6 : 7, true, on ? 70 : 0);
      frame.veil = null;
      this.spots.push({ spot: { suit }, x: cx - (cell >> 1), y: feet - 40, w: cell, h: ly + 12 - (feet - 40) });
    });
    const shown = after - 0.2 - (this.fresh.length - 1) * SUIT_STAGGER - SUIT_RISE;
    if (shown < 0 || this.glance) return lights;
    const way = this.lastSuit === null ? undefined : words.suits.ways[this.lastSuit - COLOR_SUITS];
    this.reveal(frame, coming(shown, WORDS_AT.details));
    if (way) this.centred(frame, tiny, way, top + 22 + rowsOf * pitch - 6, 6);
    this.reveal(frame, coming(shown, WORDS_AT.back));
    const backY = H - (W >= 300 ? 14 : 22);
    const back = isRoom(this.log) ? t().ending.backToRoom : t().ending.backToTitle;
    const on = this.focus === "back";
    const bx = (W >> 1) - (measure(tiny, back) >> 1);
    if (on) drawMark(frame, bx - 6, backY + 1);
    if (on) this.point = { x: W >> 1, y: backY + 3 };
    this.say(frame, tiny, back, bx, backY, on ? 16 : 7, false, on ? 70 : 0);
    frame.veil = null;
    this.spots.push({ spot: "back", x: bx - 10, y: backY - 6, w: measure(tiny, back) + 20, h: 17 });
    return lights;
  }

  /** The sparks a suit throws out as it arrives, `since` seconds ago, from around (`cx`, `cy`). */
  private burst(frame: Frame, cx: number, cy: number, since: number, seed: number) {
    const t = (since - SUIT_RISE * 0.6) / BURST_SECONDS;
    if (t < 0 || t >= 1) return;
    frame.emit = 200;
    for (let k = 0; k < 10; k++) {
      const angle = (k / 10) * Math.PI * 2 + hash(seed, k) * 0.5;
      const reach = (14 + hash(k, seed + 3) * 14) * ease(t);
      const x = Math.round(cx + Math.cos(angle) * reach);
      const y = Math.round(cy + Math.sin(angle) * reach * 0.8);
      if (t < 0.4) frame.sprite(SPARK, x - 1, y - 1);
      else if (dither(x, y, 1 - (t - 0.4) / 0.6)) frame.put(x, y, t < 0.7 ? 16 : 15);
    }
    frame.emit = 0;
  }

  private twinkle(frame: Frame, cx: number, cy: number, time: number, seed: number, risen: number) {
    if (risen < 1) return;
    for (let k = 0; k < 4; k++) {
      const beat = time * 0.9 + hash(seed, k + 20) * 4;
      const phase = beat % 1;
      if (phase > 0.35) continue;
      const n = Math.floor(beat);
      const angle = hash(n, k + seed * 7) * Math.PI * 2;
      const reach = 16 + hash(k, n + seed) * 10;
      const x = Math.round(cx + Math.cos(angle) * reach);
      const y = Math.round(cy + Math.sin(angle) * reach);
      frame.emit = 160;
      if (phase > 0.1 && phase < 0.25) frame.sprite(SPARK, x - 1, y - 1);
      else frame.put(x, y, 15);
      frame.emit = 0;
    }
  }

  /** The bloodshot eyes of a chaos dive's end, `since` seconds after its lamps have arrived. */
  private drawEyes(frame: Frame, since: number, time: number, lost: boolean) {
    const { width: W, height: H } = frame;
    (W >= 300 ? EYES_WIDE : EYES_NARROW).slice(0, lost ? 6 : 3).forEach(([fx, fy], i) => {
      const open = since - 1.5 - i * 1.6;
      if (open < 0) return;
      const ex = Math.round(fx * W);
      const ey = Math.round(fy * H);
      for (let y = ey; y < ey + 3; y++) if (this.wordsFrom[y]! <= ex + 13 && this.wordsTo[y]! >= ex) return;
      const shut = open < 0.12 || hash(i * 7, Math.floor(time * 1.7)) < 0.08;
      const look = Math.max(-1, Math.min(1, Math.round((this.point.x - ex) / 40)));
      frame.emit = 50;
      for (const dx of [0, 8]) frame.sprite(shut ? EYE_SHUT : EYE(look), ex + dx, ey, "x");
      frame.emit = 0;
    });
  }

  /** Words drawn from now on show on only `share` of their pixels, in a dither: none at 0, all at 1. */
  private reveal(frame: Frame, share: number) {
    frame.veil = share >= 1 ? null : (x, y) => !dither(x, y, share);
  }

  private say(frame: Frame, font: Font, text: string, x: number, y: number, color: TextColor, center = false, glow = 0): number {
    frame.emit = glow;
    const from = center ? x - (measure(font, text) >> 1) : x;
    const end = drawText(frame, font, text, from, y, color);
    frame.emit = 0;
    for (let row = Math.max(0, y - 2); row <= Math.min(this.wordsFrom.length - 1, y + font.height + 2); row++) {
      this.wordsFrom[row] = Math.min(this.wordsFrom[row]!, from - 3);
      this.wordsTo[row] = Math.max(this.wordsTo[row]!, end + 2);
    }
    return end;
  }

  /** Returns the y under the last line. */
  private centred(frame: Frame, font: Font, text: string, y: number, color: number | ((row: number) => number), glow = 0, gap = font.height + 4): number {
    for (const line of wrap(font, text, frame.width - 16)) {
      this.say(frame, font, line, frame.width >> 1, y, color, true, glow);
      y += pitch(font, text, gap);
    }
    return y;
  }

  private drawHead(frame: Frame, after: number) {
    const W = frame.width;
    const log = this.log;
    const zone = this.drawBanner(frame, after) + 4;
    if (isRoom(log)) return;
    this.reveal(frame, coming(after, WORDS_AT.under));
    const chaos = lostDive(log) ? t().ending.signalLost : t().ending.chaosAir(CHAOS_AIR_SECONDS);
    const after_ = log.chaos ? this.centred(frame, tiny, chaos, zone + rise(tiny, chaos), 18) - 1 : zone;
    if (log.daily) {
      const daily = dailyWords(log.daily);
      const under = this.centred(frame, tiny, daily, after_ + rise(tiny, daily), 6);
      // The share of other divers comes once the dive's depth is kept, and room for it is left in the meantime.
      const beaten = log.daily.beaten == null ? "" : t().ending.beaten(log.daily.beaten);
      if (beaten) this.centred(frame, tiny, beaten, under - 1 + rise(tiny, beaten), 6);
    }
  }

  /** Which side won the round, and who was its MVP. */
  private round(): Round {
    const words = t().ending;
    const log = this.log;
    if (isRoom(log)) {
      const winners = this.divers.filter((diver) => diver.won);
      const mvp = winners[0] ?? this.divers[0];
      // The humans win while one of them is still in: in a dive that puts divers out, the zombies win once all are.
      const allOut = (log.mode === "longest" || log.mode === "chaos") && this.divers.every((diver) => diver.outAt !== null);
      const rarest = this.lines.flat().reduce<Hung | null>((best, hung) => (hung.answer && (!best || hung.rarity > best.rarity) ? hung : best), null);
      return {
        side: allOut ? "zombies" : "humans",
        fact: log.mode === "chaos" ? words.chaosRoom : rarest ? words.rarest(plain(rarest.answer!)) : "",
        mvp: winners.length ? t().list(winners.map((diver) => plain(diver.name))) : plain(mvp?.name ?? ""),
        ...humanAvatar(mvp?.suit ?? 0),
        under: this.whyWords(),
      };
    }
    // Once the zombies have won they infect every human left: none are.
    const left = humansWon(log) ? survivors(log) : 0;
    const fact = `${words.humansLeft(left, HUMANS_AT_START)} ~ ${formatMeters(log.depth)}`;
    if (humansWon(log)) return { side: "humans", fact, mvp: words.you, ...humanAvatar(this.wardrobe?.worn ?? 0), under: words.survived(HUMANS_AT_START - left) };
    // The zombies' MVP is the mother zombie, the first to turn.
    const mother = log.crowd.zombies[0] ?? log.crowd.doomed[0];
    return { side: "zombies", fact, mvp: mother ? plain(mother) : words.you, ...zombieAvatar(mother ?? ""), under: mother ? words.motherZombie : t().dive.outOfAir };
  }

  /** The banner from the top: the plate, and the strip with the MVP unless the screen is too short for it. Returns the y under it. */
  private drawBanner(frame: Frame, after: number): number {
    const W = frame.width;
    const top = this.bannerTop(W);
    const round = this.round();
    const side = SIDES[round.side];
    const words = t().ending;
    const compact = this.compact(W);
    const fact = compact ? [`${words.mvp} ${round.mvp}`, round.under].join(" ~ ") : round.fact;

    // The plate: the title spread out between chevrons where it fits, closer together where it does not.
    const title = (round.side === "humans" ? words.humansWin : words.zombiesWin).toUpperCase();
    const chars = [...title];
    const room = W - 8;
    // On the narrowest screens the title is in the tiny capitals, set as high as the larger letters' middle.
    const spreadIn = (font: Font, gap: number) => chars.reduce((sum, char) => sum + measure(font, char), 0) + (font.gap + gap) * (chars.length - 1);
    const big = spreadIn(medium, 0) + 12 <= room ? medium : tiny;
    const spread = (gap: number) => spreadIn(big, gap);
    const titleTop = top + 3 + ((medium.height - big.height) >> 1);
    const gap = [2, 1, 0].find((gap) => spread(gap) + 2 * 14 + 12 <= room) ?? 0;
    const titleWidth = spread(gap);
    const chevrons = titleWidth + 2 * 14 + 12 <= room;
    const factLine = clip(tiny, fact, room - 12);
    const width = Math.min(room, Math.max(titleWidth + (chevrons ? 2 * 14 : 0) + 12, measure(tiny, factLine) + 16));
    const left = (W - width) >> 1;
    this.reveal(frame, coming(after, WORDS_AT.head));
    if (!this.calledWin && coming(after, WORDS_AT.head) > 0) {
      this.calledWin = true;
      this.won?.(round.side);
    }
    for (let y = top; y < top + PLATE; y++) {
      for (let x = left; x < left + width; x++) {
        const end = x - left < 2 || left + width - 1 - x < 2;
        frame.put(x, y, end ? side.edge : dither(x, y, 0.125) ? side.mesh : side.plate);
      }
    }
    let x = (W - titleWidth) >> 1;
    if (chevrons) {
      this.chevrons(frame, x - 13, top + 6, side.title, false);
      this.chevrons(frame, x + titleWidth + 7, top + 6, side.title, true);
    }
    for (const char of chars) {
      this.say(frame, big, char, x, titleTop, side.title, false, 110);
      x += measure(big, char) + big.gap + gap;
    }
    this.say(frame, tiny, factLine, W >> 1, top + 16, side.fact, true);
    frame.veil = null;
    if (compact) return top + PLATE;

    // The strip, fading out to both sides, with the MVP's picture, the tag, their name and a line under it.
    const y0 = top + PLATE + BANNER_GAP;
    this.reveal(frame, coming(after, WORDS_AT.under));
    const fadeOver = W * 0.2;
    for (let y = y0; y < y0 + STRIP; y++) {
      for (let x = 0; x < W; x++) {
        if (!dither(x, y, Math.min(1, Math.min(x, W - 1 - x) / fadeOver))) continue;
        const cx = Math.floor(x / 6);
        const cy = Math.floor((y - y0) / 6);
        const cell = x % 6 !== 5 && (y - y0) % 6 !== 5 && hash(cx, cy + 31) < 0.3 && dither(x, y, 0.5);
        frame.put(x, y, cell ? side.cells : side.strip);
      }
    }
    const tag = words.mvp;
    const tagWidth = measure(tiny, tag) + 4;
    const textRoom = room - AVATAR - 4;
    const name = clip(medium, round.mvp, textRoom - tagWidth - 3);
    const under = clip(tiny, round.under, textRoom);
    const group = AVATAR + 4 + Math.max(tagWidth + 3 + measure(medium, name), measure(tiny, under));
    const ax = (W - group) >> 1;
    for (let j = 0; j < AVATAR; j++) for (let i = 0; i < AVATAR; i++) frame.put(ax + i, y0 + 1 + j, i % (AVATAR - 1) && j % (AVATAR - 1) ? 1 : side.edge);
    frame.emit = 40;
    frame.sprite(round.avatar, ax + 1, y0 + 2, round.glows);
    frame.emit = 0;
    const tx = ax + AVATAR + 4;
    for (let j = 0; j < tiny.height + 2; j++) for (let i = 0; i < tagWidth; i++) frame.put(tx + i, y0 + 2 + j, side.edge);
    this.say(frame, tiny, tag, tx + 2, y0 + 3, side.plate);
    this.say(frame, medium, name, tx + tagWidth + 3, y0 + 1, side.name, false, 70);
    this.say(frame, tiny, under, tx, y0 + 12, side.under);
    frame.veil = null;
    return y0 + STRIP;
  }

  /** Two chevrons pointing in to the title: right from its left, or left (`back`) from its right. */
  private chevrons(frame: Frame, x: number, y: number, color: number, back: boolean) {
    frame.emit = 110;
    CHEVRONS.forEach((row, j) => [...row].forEach((char, i) => char === "x" && frame.put(x + (back ? row.length - 1 - i : i), y + j, color)));
    frame.emit = 0;
  }

  private drawName(frame: Frame, row: Row, ready: boolean) {
    if (!ready) return;
    const diver = this.divers[row.line]!;
    const on = isLamp(this.focus) && this.focus.line === row.line;
    // Winners of a tie are all first, though the server numbers them one after another.
    this.say(frame, tiny, String(diver.won ? 1 : diver.place), 6, row.y - 2, diver.won ? 15 : 6, true, diver.won ? 70 : 0);
    for (let j = 0; j < tiny.height; j++) for (let k = 0; k < 3; k++) frame.put(10 + k, row.y - 2 + j, SUIT_COLORS[diver.suit]!);
    let name = plain(diver.name);
    const room = this.columns(frame.width).left - 22;
    while (name.length > 1 && measure(tiny, name) > room) name = name.slice(0, -1);
    this.say(frame, tiny, name, 16, row.y - 2, on ? 16 : diver.won ? 15 : 7, false, on || diver.won ? 70 : 0);
  }

  private drawDetails(frame: Frame, after: number) {
    const hung = this.focused;
    const at = this.lastLamp;
    if (!hung || !at) return;
    const { width: W } = frame;
    this.reveal(frame, coming(after, WORDS_AT.details));
    let y = this.detailsTop(frame);
    if (this.divers.length) {
      const diver = this.divers[at.line]!;
      const out = isRoom(this.log) && (this.log.mode === "longest" || this.log.mode === "chaos") ? (diver.outAt === null ? t().ending.stillIn : t().ending.outAt(diver.outAt)) : "";
      y = this.centred(frame, tiny, [plain(diver.name), formatMeters(diver.depth), t().ending.points(diver.points), out].filter(Boolean).join(" ~ "), y, 6);
    } else {
      y = this.centred(frame, tiny, `${plain(hung.pack ?? "")} ~ ${t().count(at.lamp + 1, this.lines[0]!.length)}`, y, 6);
    }
    y = this.centred(frame, medium, plain(hung.prompt), y + 2, 7, 0, medium.height + 4) + 3;
    const lines = hung.answers?.length ? this.listed(hung.answers, W - 16) : [hung.answer ? plain(hung.answer) : t().dive.outOfAir];
    const font = lines.length > 1 ? tiny : fit([large, medium, tiny], lines[0]!, W - 16);
    lines.forEach((line, i) => {
      if (i) y += pitch(tiny, line, tiny.height + 4);
      this.say(frame, font, line, W >> 1, y, hung.answer ? tierInk(glow(hung), font.height) : 18, true, hung.answer ? tierGlow(glow(hung)) : 0);
    });
    const gain = `+${formatMeters(hung.meters ?? hung.rarity * METERS_PER_POINT)}`;
    const light = lightOf(glow(hung));
    const note = `${gain} ~ ${light}`;
    y += font.height + 5 + rise(tiny, hung.answer ? note : t().dive.noLight);
    if (!hung.answer) {
      this.centred(frame, tiny, t().dive.noLight, y, 18);
      return;
    }
    const ink = tierNote(glow(hung));
    if (measure(tiny, note) <= W - 16) this.centred(frame, tiny, note, y, ink);
    else this.centred(frame, tiny, light, this.centred(frame, tiny, gain, y, ink) + rise(tiny, light), ink);
  }

  /** A swarm's answers to a prompt on one line, or as many as two lines of the smallest letters hold, then how many more. */
  private listed(answers: string[], width: number): string[] {
    for (let shown = answers.length; ; shown--) {
      const rest = answers.length - shown;
      const text = t().list([...answers.slice(0, shown).map(plain), ...(rest ? [t().ending.moreAnswers(rest)] : [])]);
      const lines = wrap(tiny, text, width);
      if (lines.length === 1) return [text];
      if (lines.length === 2 || shown === 1) return lines;
    }
  }
}
