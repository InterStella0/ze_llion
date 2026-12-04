import { Display, Frame, frameScale } from "../pixel/frame";
import { drawCog } from "../pixel/icons";
import { Scene, depthOnMap, type Menu } from "../pixel/scene";
import type { Theme } from "../pixel/themes";
import { createGame, fullAir } from "../state";
import type { Walker } from "./walker";

/**
 * The map viewer's screen (`/dev/maps`): the game's own scene, drawn as a screen of the size chosen would show it with
 * the human where the walker is, asking a prompt with an answer being typed. On the map, the part of it the screen
 * shows is outlined, and where its words stand is marked, so the art that falls behind them can be found.
 */

type Screen = { name: string; width: number; height: number; ratio: number };
const SCREENS: Screen[] = [
  { name: "Desktop 1920×1080", width: 1920, height: 1080, ratio: 1 },
  { name: "Desktop 2560×1440", width: 2560, height: 1440, ratio: 1 },
  { name: "Laptop 1366×768", width: 1366, height: 768, ratio: 1 },
  { name: "Laptop 1440×900 @2x", width: 1440, height: 900, ratio: 2 },
  { name: "Phone 390×844 @3x", width: 390, height: 844, ratio: 3 },
  { name: "Phone sideways 844×390 @3x", width: 844, height: 390, ratio: 3 },
];

export type PreviewMap = {
  theme: () => Theme;
  zoom: () => number;
  canvas: HTMLCanvasElement;
  strip: HTMLElement;
};

const STORED = "ze_llion.dev.maps.preview";
type Saved = { screen: string; prompt: string; answer: string; open: boolean; outline: boolean; width: number };
function load(): Partial<Saved> {
  try {
    return JSON.parse(localStorage.getItem(STORED) ?? "{}") as Partial<Saved>;
  } catch {
    return {};
  }
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const made = Object.assign(document.createElement(tag), props);
  made.append(...children);
  return made;
}

export function createPreview(map: PreviewMap, walker: Walker, controls: HTMLElement) {
  const saved = load();
  const settings: Saved = {
    screen: SCREENS.some((one) => one.name === saved.screen) ? saved.screen! : SCREENS[0]!.name,
    prompt: saved.prompt ?? "Name a zombie escape map that ends with a boss fight",
    answer: saved.answer ?? "ze_paranoid_rezurrection",
    open: saved.open ?? true,
    outline: saved.outline ?? true,
    width: saved.width ?? 640,
  };
  const save = () => {
    try {
      localStorage.setItem(STORED, JSON.stringify(settings));
    } catch {}
  };

  // Its controls, in the player's row.
  const pickScreen = make("select");
  for (const one of SCREENS) pickScreen.append(new Option(one.name, one.name));
  pickScreen.value = settings.screen;
  pickScreen.addEventListener("change", () => ((settings.screen = pickScreen.value), save()));
  const prompt = make("input", { type: "text", value: settings.prompt, placeholder: "Prompt", className: "wide" });
  prompt.addEventListener("input", () => ((settings.prompt = prompt.value), save()));
  const answer = make("input", { type: "text", value: settings.answer, placeholder: "Answer being typed" });
  answer.addEventListener("input", () => ((settings.answer = answer.value), save()));
  const open = make("input", { type: "checkbox", checked: settings.open });
  open.addEventListener("change", () => ((settings.open = open.checked), save()));
  const outline = make("input", { type: "checkbox", checked: settings.outline });
  outline.addEventListener("change", () => ((settings.outline = outline.checked), save()));
  const row = make("div", { className: "screen-controls" });
  row.append(
    make("label", {}, "Screen ", pickScreen),
    make("label", {}, "Prompt ", prompt),
    make("label", {}, "Answer ", answer),
    make("label", {}, open, " Show the screen"),
    make("label", {}, outline, " Outline it on the map"),
  );
  controls.after(row);

  // The screen: the game's two canvases, crisp pixels and the soft light over them.
  const pixels = make("canvas", { className: "pixels" });
  const glow = make("canvas", { className: "glow" });
  const box = make("div", { className: "screen-box" }, pixels, glow);
  const title = make("div", { className: "screen-title" });
  const panel = make("aside", { className: "screen" }, title, box);
  panel.style.width = `${settings.width}px`;
  document.body.append(panel);
  // The panel can be dragged wider or narrower by its corner.
  new ResizeObserver(() => {
    if (!panel.offsetWidth) return;
    settings.width = panel.offsetWidth;
    save();
  }).observe(panel);

  // On the map: the screen's edges, and its words.
  const marks = make("canvas", { className: "screen-marks" });
  Object.assign(marks.style, { position: "absolute", imageRendering: "pixelated", pointerEvents: "none" });
  map.strip.append(marks);

  const frame = new Frame();
  const display = new Display(pixels, glow);
  const scene = new Scene();
  const game = createGame();
  const menu: Menu = { items: [], choice: 0 };
  let last = performance.now();
  let time = 0;
  let size = "";

  const tick = (now: number) => {
    requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    time += dt;
    panel.hidden = !settings.open;
    marks.hidden = !settings.open || !settings.outline;
    if (!settings.open) return;
    const screen = SCREENS.find((one) => one.name === settings.screen)!;
    const scale = frameScale(screen.width, screen.height, screen.ratio);
    const W = Math.max(1, Math.ceil(screen.width / scale));
    const H = Math.max(1, Math.ceil(screen.height / scale));
    // As wide as the panel, or as tall as the window leaves room for.
    const shownScale = Math.min((box.clientWidth || settings.width) / W, (innerHeight * 0.6) / H);
    const key = `${W}x${H}@${shownScale}`;
    if (key !== size) {
      size = key;
      frame.resize(W, H);
      display.size(W, H, shownScale);
      box.style.height = `${H * shownScale}px`;
    }
    title.textContent = `${screen.name} → frame ${W}×${H} at ${scale}× · ${W >= 300 ? "wide" : "narrow"} layout`;

    const theme = map.theme();
    scene.theme = theme;
    scene.suit = walker.suit();
    // The map's gates as the viewer has them, in the first run of the sections; the repeat after it is before any.
    scene.gatesShown = (run, section) => (run === 0 ? walker.shown(section) : 0);
    game.phase = "ask";
    game.phaseTime = 10;
    game.prompts = [{ id: "dev", text: settings.prompt || " ", pack: "dev" }];
    game.round = 0;
    game.input = settings.answer;
    game.air = fullAir(game);
    game.depth = depthOnMap(walker.along(), W);
    // At once, not eased there as in a dive.
    scene.depth = game.depth;
    const lights = scene.draw(frame, game, menu, dt, time, false);
    drawCog(frame, false);
    display.present(frame, lights);
    if (settings.outline) mark(W, H);
  };
  requestAnimationFrame(tick);

  /**
   * The screen on the map: the human in focus is where the walker is, so a pixel of the frame is as far from the map's
   * pixel under the walker as it is from the human there. Their feet are 17 rows under the middle the scene keeps.
   */
  function mark(W: number, H: number) {
    const zoom = map.zoom();
    const left = walker.along() - scene.focus.x;
    const top = walker.feet() - (scene.focus.y + 17);
    if (marks.width !== W || marks.height !== H) [marks.width, marks.height] = [W, H];
    Object.assign(marks.style, {
      left: `${map.canvas.offsetLeft + left * zoom}px`,
      top: `${map.canvas.offsetTop + top * zoom}px`,
      width: `${W * zoom}px`,
      height: `${H * zoom}px`,
    });
    const ctx = marks.getContext("2d")!;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(245, 193, 90, 0.35)";
    for (let y = 0; y < H; y++) {
      const from = Math.max(0, scene.wordsFrom[y] ?? W);
      const to = Math.min(W - 1, scene.wordsTo[y] ?? -1);
      if (to >= from) ctx.fillRect(from, y, to - from + 1, 1);
    }
    ctx.strokeStyle = "rgba(245, 193, 90, 0.9)";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
  }
}
