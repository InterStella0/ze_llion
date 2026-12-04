import { COLOR_SUITS, SUITS } from "../shared/suits";
import { TIERS } from "../shared/types";
import { glancing, setGlancing } from "./discord";
import { t } from "./language";
import type { CreatureKind } from "./pixel/creatures";
import type { Frame } from "./pixel/frame";
import type { MultiplayerPanel } from "./pixel/multiplayer";
import type { Scene } from "./pixel/scene";
import type { Wardrobe } from "./pixel/wardrobe";
import { pressEnter, type Game } from "./state";

export type DevTools = { game: Game; scene: Scene; frame: Frame; multiplayer: MultiplayerPanel; wardrobe: Wardrobe; takeKeys: () => void };

/** From a verdict, this first moves on to the next prompt. */
function asking(game: Game): boolean {
  if (game.phase === "verdict") pressEnter(game);
  return game.phase === "ask" && !game.judging;
}

/** A correct answer to a prompt worth about these points, other than those `given`, which only the server can name. */
async function correct(promptId: string, rarity: number, given: string[] = []): Promise<string | null> {
  const query = new URLSearchParams({ promptId, rarity: String(rarity) });
  for (const one of given) query.append("given", one);
  const res = await fetch(`/api/dev/answer?${query}`);
  return res.ok ? ((await res.json()) as { answer: string }).answer : null;
}

async function answer({ game, multiplayer }: DevTools, rarity: number) {
  if (multiplayer.diving) {
    const view = multiplayer.client.view;
    const prompt = view?.dive?.prompt ?? view?.swarm?.prompt;
    // A swarm takes many answers to one prompt, and turns away one given again.
    const given = view?.swarm?.mine.flatMap((one) => (one.answer === null ? [] : [one.answer])) ?? [];
    const text = multiplayer.yours && prompt && (await correct(prompt.id, rarity, given));
    if (text) multiplayer.answer(text);
    return;
  }
  if (!asking(game)) return;
  const given = game.swarm?.mine.flatMap((one) => (one.answer === null ? [] : [one.answer]));
  const text = await correct(game.prompts[game.round]!.id, rarity, given);
  if (!text || game.phase !== "ask" || game.judging) return;
  game.input = text;
  pressEnter(game);
}

/** The end screen then holds only the prompts that were finished. */
function endDive(game: Game) {
  const diving = game.phase === "ask" || game.phase === "verdict";
  if (!diving || game.judging) return;
  game.prompts = game.prompts.slice(0, game.results.length);
  game.round = game.prompts.length;
  game.result = null;
  game.phase = "ascent";
  game.phaseTime = 0;
}

const CREATURES: [kind: CreatureKind, name: string][] = [["angler", "Anglerfish"], ["eyes", "Eyes"], ["serpent", "Eel"], ["whale", "Whale"], ["fish", "Fish"], ["leviathan", "Giant anglerfish"], ["nautilus", "Nautilus"], ["squid", "Squid"], ["dumbo", "Dumbo octopus"], ["angel", "Sea angel"], ["dragon", "Blue dragon"]];

/** Storage may be closed (a private window): then the menu starts open. */
const FOLDED = "ze_llion.dev.folded";
function stored(): boolean {
  try {
    return localStorage.getItem(FOLDED) === "1";
  } catch {
    return false;
  }
}

function button(label: string, press: () => void): HTMLButtonElement {
  const made = document.createElement("button");
  made.textContent = label;
  made.addEventListener("click", press);
  return made;
}

function line(label: string, controls: HTMLElement[]): HTMLDivElement {
  const made = document.createElement("div");
  made.append(label, ...controls);
  return made;
}

function creatures({ scene, frame, takeKeys }: DevTools): HTMLSelectElement {
  const made = document.createElement("select");
  made.ariaLabel = "Spawn a creature";
  made.append(new Option("Spawn", ""), ...CREATURES.map(([kind, name]) => new Option(name, kind)));
  // The game keeps the keys by cancelling every mousedown, which would keep the list from opening.
  made.addEventListener("mousedown", (event) => event.stopPropagation());
  made.addEventListener("change", () => {
    scene.ambient.spawn(made.value as CreatureKind, frame.width, frame.height, scene.depth);
    // Back to "Spawn", so the same creature can be picked again.
    made.value = "";
    takeKeys();
  });
  return made;
}

/** A curated suit to unlock or lock again, for the account signed in or else the guest. */
function suits({ wardrobe }: DevTools): HTMLElement[] {
  const pick = document.createElement("select");
  pick.ariaLabel = "Suit to unlock or lock again";
  for (let suit = COLOR_SUITS; suit < SUITS; suit++) pick.append(new Option(t().suits.names[suit]!, String(suit)));
  pick.addEventListener("mousedown", (event) => event.stopPropagation());
  const all = Array.from({ length: SUITS - COLOR_SUITS }, (_, i) => COLOR_SUITS + i);
  return [
    pick,
    button("Unlock", () => wardrobe.unlock([Number(pick.value)])),
    button("Relock", () => wardrobe.relock(Number(pick.value))),
    button("Unlock all", () => wardrobe.unlock(all)),
  ];
}

export function showDevMenu(parent: HTMLElement, tools: DevTools) {
  const { game } = tools;
  const menu = document.createElement("aside");
  menu.className = "dev";
  menu.dataset.keepsFocus = "";
  parent.append(menu);
  const show = (folded: boolean) => {
    try {
      localStorage.setItem(FOLDED, folded ? "1" : "0");
    } catch {}
    if (folded) return menu.replaceChildren(button("Dev", () => show(false)));
    const hide = button("Hide", () => show(true));
    hide.className = "fold";
    hide.ariaLabel = "Hide the developer menu";
    menu.replaceChildren(
      hide,
      line("Answer in tier", Object.entries(TIERS).map(([tier, points]) => button(tier, () => void answer(tools, points)))),
      line("Hold", [button("Run out", () => asking(game) && (game.air = 0))]),
      line("Dive", [button("End", () => endDive(game))]),
      line("Creature", [creatures(tools)]),
      line("Suit", suits(tools)),
      line("Discord", [button("PiP", () => setGlancing(!glancing()))]),
      line("Maps", [button("View all", () => window.open("/dev/maps", "_blank"))]),
    );
  };
  show(stored());
}
