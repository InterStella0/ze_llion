import { PALETTE, SPRITE_COLORS } from "../pixel/frame";
import { HUMANS, type Human } from "../pixel/humans";
import { humanRows, humanWalk, standing, type HumanKind } from "../pixel/people";
import type { Theme } from "../pixel/themes";

/**
 * A human on the map viewer (`/dev/maps`) to walk along it with the keys, as the game moves them: on the floor under
 * their middle, up the stairs, held at a gate until it is done, carried up by the lift, and down the ramp at the end.
 * Gates are set off as the human comes to them and set again once they are back before them, as in the game.
 */

/** Columns a second, walking and with Shift held. */
const WALK = 45;
const RUN = 140;
/** A human's middle is this far from their left edge, as in the game (scene.ts). */
const MIDDLE = 10;
/** How much of the strip, from either side, the human is kept out of by scrolling. */
const MARGIN = 0.3;

export type MapView = {
  theme: () => Theme;
  /** The row the ground floor is on in the drawing, and how many columns are drawn. */
  ground: () => number;
  columns: () => number;
  zoom: () => number;
  /** How far the slider has set the gates: a gate is drawn as the further gone of this and the human's. */
  slider: () => number;
  canvas: HTMLCanvasElement;
  strip: HTMLElement;
  /** A section's gate has moved on: draw it again. */
  redraw: (section: number) => void;
};

export type Walker = {
  /** How far a section's gate has gone, by the human, from 0 to 1. */
  gate: (section: number) => number;
  /** Put the human where they are again, after the map is drawn again (another zoom, height or map). */
  place: () => void;
  /** Back to the way in, every gate shut. */
  reset: () => void;
};

const STORED = "ze_llion.dev.maps.walker";
type Saved = { along: number; kind: HumanKind; ramp: boolean };
function load(): Partial<Saved> {
  try {
    return JSON.parse(localStorage.getItem(STORED) ?? "{}") as Partial<Saved>;
  } catch {
    return {};
  }
}

export function createWalker(map: MapView, controls: HTMLElement): Walker {
  const saved = load();
  let along = saved.along ?? MIDDLE + 20;
  let kind: HumanKind = saved.kind && saved.kind in HUMANS ? saved.kind : "armoured";
  let takeRamp = saved.ramp ?? true;
  let facing = 1;
  /** Whether the human moved in the last step, and so walks rather than standing, and how far they have walked. */
  let walking = false;
  let walked = 0;
  let time = 0;
  /** When each section's gate was set off, by `time`. */
  const gates = new Map<number, number>();
  /** The state each gate was last drawn at, so a section is drawn again only when its gate has moved. */
  const drawnAt = new Map<number, number>();
  const held = new Set<string>();

  const sprite = document.createElement("canvas");
  sprite.className = "walker";
  Object.assign(sprite.style, { position: "absolute", imageRendering: "pixelated", pointerEvents: "none", zIndex: "0" });
  map.strip.append(sprite);

  const pick = document.createElement("select");
  for (const name of Object.keys(HUMANS)) pick.append(new Option(name, name));
  pick.value = kind;
  pick.addEventListener("change", () => ((kind = pick.value as HumanKind), save(), draw()));
  const ramp = document.createElement("input");
  ramp.type = "checkbox";
  ramp.checked = takeRamp;
  ramp.addEventListener("change", () => ((takeRamp = ramp.checked), step(0), save()));
  const back = document.createElement("button");
  back.textContent = "Back to start";
  back.addEventListener("click", () => reset());
  const where = document.createElement("span");
  where.className = "walker-at";
  const label = (text: string, ...inside: HTMLElement[]) => {
    const made = document.createElement("label");
    made.append(text, ...inside);
    return made;
  };
  const rampLabel = label("", ramp);
  rampLabel.append(" Take the ramp");
  controls.append(label("Player ", pick), rampLabel, back, where);

  function save() {
    try {
      localStorage.setItem(STORED, JSON.stringify({ along, kind, ramp: takeRamp } satisfies Saved));
    } catch {}
  }

  const length = () => map.theme().section * map.theme().sections;
  const sectionOf = (col: number) => Math.floor((col % length()) / map.theme().section);
  const gateOf = (section: number) => {
    const theme = map.theme();
    const gate = theme.gates.find((one) => one.section === section);
    const at = gates.get(section);
    return gate && at !== undefined ? Math.min(1, Math.max(0, (time - at - gate.wait) / gate.open)) : 0;
  };
  /** What the map is drawn with: the slider or the human, whichever has it further gone. */
  const shown = (section: number) => {
    const theme = map.theme();
    return theme.gates.some((gate) => gate.section === section) ? Math.max(map.slider(), gateOf(section)) : 0;
  };

  /** Rows above the ground floor the floor is under the human's middle, and rows under it on the ramp. */
  function floorAt(col: number): number {
    const theme = map.theme();
    const local = col % length();
    let rows = theme.rise(local, shown);
    if (takeRamp && local >= theme.ramp.from && local < theme.ramp.to) rows -= Math.floor(Math.min(local - theme.ramp.from, theme.ramp.run) / 2);
    return rows;
  }

  /** Where the human may go towards `to`: gates are set off as they are come to and hold the human back till done. */
  function keep(from: number, to: number): number {
    const theme = map.theme();
    if (to > from) {
      for (const gate of theme.gates) {
        // Only the first run is drawn with its gates; the repeat after it has none in it.
        if (to >= gate.trigger && !gates.has(gate.section)) gates.set(gate.section, time);
        if (from <= gate.stop && to > gate.stop && Math.max(map.slider(), gateOf(gate.section)) < 1) to = gate.stop;
      }
      // Down the ramp the round ends, at the door at its foot.
      if (takeRamp && from < theme.ramp.to && to > theme.ramp.to - MIDDLE - 2) to = Math.max(from, Math.min(to, theme.ramp.to - MIDDLE - 2));
    }
    return Math.max(MIDDLE, Math.min(map.columns() - MIDDLE - 1, to));
  }

  function step(dt: number) {
    const dir = (held.has("right") ? 1 : 0) - (held.has("left") ? 1 : 0);
    if (dir) facing = dir;
    const speed = held.has("run") ? RUN : WALK;
    const before = along;
    along = keep(along, along + dir * speed * dt);
    walking = along !== before;
    walked += Math.abs(along - before);
    // A gate is set again once the human is back before it.
    for (const gate of map.theme().gates) if (along < gate.trigger) gates.delete(gate.section);
    for (const gate of map.theme().gates) {
      const state = shown(gate.section);
      if (drawnAt.get(gate.section) !== state) {
        drawnAt.set(gate.section, state);
        map.redraw(gate.section);
      }
    }
  }

  function draw() {
    const zoom = map.zoom();
    const human: Human = HUMANS[kind];
    const idle = walking ? humanWalk(kind, walked) : humanRows(kind, time, 0, false);
    const rows = facing < 0 ? idle.map((row) => [...row].reverse().join("")) : idle;
    const w = rows[0]!.length;
    const left = Math.round(along) - MIDDLE;
    const feet = map.ground() - floorAt(Math.round(along));
    const { top } = standing(kind, left, feet, rows);
    if (sprite.width !== w || sprite.height !== rows.length) [sprite.width, sprite.height] = [w, rows.length];
    const ctx = sprite.getContext("2d")!;
    ctx.clearRect(0, 0, w, rows.length);
    rows.forEach((row, y) =>
      [...row].forEach((char, x) => {
        if (char === ".") return;
        ctx.fillStyle = PALETTE[SPRITE_COLORS[char] ?? 0]!;
        ctx.fillRect(x, y, 1, 1);
      }),
    );
    // The suit's glow, roughly as the game blooms it.
    sprite.style.filter = human.glow ? `drop-shadow(0 0 ${zoom * 1.5}px ${PALETTE[SPRITE_COLORS[human.glow]!]}aa)` : "";
    Object.assign(sprite.style, {
      left: `${map.canvas.offsetLeft + left * zoom}px`,
      top: `${map.canvas.offsetTop + top * zoom}px`,
      width: `${w * zoom}px`,
      height: `${rows.length * zoom}px`,
    });
    const theme = map.theme();
    const gate = theme.gates.find((one) => one.section === sectionOf(along));
    const waiting = gate && gates.has(gate.section) && gateOf(gate.section) < 1 ? ` · gate ${gateOf(gate.section) > 0 ? `${Math.round(gateOf(gate.section) * 100)}%` : "waiting"}` : "";
    where.textContent = `col ${Math.round(along)} · ${floorAt(Math.round(along))} rows up${waiting}`;
  }

  /** Keeps the human in view while they move. */
  function follow() {
    const x = (map.canvas.offsetLeft + along * map.zoom()) - map.strip.scrollLeft;
    const width = map.strip.clientWidth;
    if (x > width * (1 - MARGIN)) map.strip.scrollLeft += x - width * (1 - MARGIN);
    else if (x < width * MARGIN) map.strip.scrollLeft -= width * MARGIN - x;
  }

  const KEYS: Record<string, string> = { ArrowRight: "right", d: "right", D: "right", ArrowLeft: "left", a: "left", A: "left", Shift: "run" };
  document.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    const key = KEYS[event.key];
    if (!key) return;
    event.preventDefault();
    held.add(key);
  });
  document.addEventListener("keyup", (event) => {
    const key = KEYS[event.key];
    if (key) held.delete(key);
  });
  addEventListener("blur", () => held.clear());
  // A click on the map puts the human there, with every gate before it done.
  map.canvas.addEventListener("click", (event) => {
    const theme = map.theme();
    const col = Math.floor(event.offsetX / map.zoom());
    gates.clear();
    for (const gate of theme.gates) if (col >= gate.stop) gates.set(gate.section, -Infinity);
    along = Math.max(MIDDLE, Math.min(map.columns() - MIDDLE - 1, col));
    step(0);
    save();
  });

  let last = performance.now();
  let moving = false;
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    time += dt;
    const was = along;
    step(dt);
    draw();
    if (along !== was) follow();
    // Saved once the human stops, not every frame.
    if (moving && along === was) save();
    moving = along !== was;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  function reset() {
    along = MIDDLE + 20;
    facing = 1;
    gates.clear();
    step(0);
    map.strip.scrollLeft = 0;
    save();
  }

  return { gate: gateOf, place: draw, reset };
}
