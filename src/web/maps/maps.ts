import { dayOf, numberOf } from "../../shared/day";
import { en } from "../../shared/words/en";
import { THEMES, riseAt, themeOf, type Theme } from "../pixel/themes";
import { createPreview } from "./preview";
import { createWalker, type Walker } from "./walker";

/**
 * The developer's look at every map (`/dev/maps`): the whole of one, section after section, at any height and zoom,
 * without diving through it. Each section is drawn by the theme itself, as the game draws it: every floor the map
 * climbs to, the frame's rows over the top one, and its gates as far gone as the slider says.
 */

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const pickTheme = $<HTMLSelectElement>(".theme");
const pickDay = $<HTMLInputElement>(".day");
const ofDay = $<HTMLElement>(".of-day");
const heightInput = $<HTMLInputElement>(".height");
const floorInput = $<HTMLInputElement>(".floor");
const zoomInput = $<HTMLInputElement>(".zoom");
const zoomValue = $<HTMLElement>(".zoom-value");
const glowInput = $<HTMLInputElement>(".glow");
const gatesInput = $<HTMLInputElement>(".gates");
const gatesValue = $<HTMLElement>(".gates-value");
const wrapInput = $<HTMLInputElement>(".wrap");
const readout = $<HTMLElement>(".readout");
const nav = $<HTMLElement>(".sections");
const strip = $<HTMLElement>(".strip");
const labels = $<HTMLElement>(".labels");
const canvas = $<HTMLCanvasElement>(".map");

/** Kept for the viewer only: what was last looked at, so a reload stays there. */
const STORED = "ze_llion.dev.maps";
type Settings = { theme: string; height: number; floor: number; zoom: number; glow: boolean; wrap: boolean; gates: number; scroll: number };
function load(): Partial<Settings> {
  try {
    return JSON.parse(localStorage.getItem(STORED) ?? "{}") as Partial<Settings>;
  } catch {
    return {};
  }
}
function save() {
  try {
    localStorage.setItem(STORED, JSON.stringify({ ...settings, scroll: strip.scrollLeft } satisfies Settings));
  } catch {}
}

const placesOf = (theme: Theme): string[] => en.dive.places[theme.id] ?? [];
const today = dayOf();
const stored = load();
const settings = {
  theme: THEMES.some((theme) => theme.id === stored.theme) ? stored.theme! : (themeOf(today)?.id ?? THEMES[0]!.id),
  height: stored.height ?? 180,
  floor: stored.floor ?? 150,
  zoom: stored.zoom ?? 0,
  glow: stored.glow ?? true,
  wrap: stored.wrap ?? true,
  gates: stored.gates ?? 0,
};
const themeNow = () => THEMES.find((theme) => theme.id === settings.theme)!;
/** The zoom last drawn at: the one chosen, or else the one that fits. */
let shown = 1;

for (const theme of THEMES) pickTheme.append(new Option(theme.name, theme.id));
pickTheme.value = settings.theme;
pickDay.value = today;
heightInput.value = String(settings.height);
floorInput.value = String(settings.floor);
glowInput.checked = settings.glow;
wrapInput.checked = settings.wrap;
gatesInput.value = String(settings.gates);

/** The zoom that fits the map's rows into the strip's height, when none was chosen. */
function fittingZoom(): number {
  return Math.max(1, Math.min(8, Math.floor((strip.clientHeight - labels.offsetHeight) / (settings.height + themeNow().climb))));
}

function showDay() {
  const day = pickDay.value || today;
  const theme = themeOf(day);
  ofDay.textContent = `#${numberOf(day)}${day === today ? " (today)" : ""} → ${theme?.name ?? "the sea"}`;
}

/** The human walked along the map, once it is first drawn: their gates open as they come to them. */
let walker: Walker | null = null;
/** How far a section's gate is drawn as gone: the slider's or the human's, whichever is further. */
function gateOf(i: number): number {
  if (!themeNow().gates.some((gate) => gate.section === i)) return 0;
  return Math.max(settings.gates, walker?.gate(i) ?? 0);
}

/** The map as last drawn at 1×: its colours, and its glowing pixels alone, so a section can be drawn again by itself. */
let flat = new OffscreenCanvas(1, 1);
let bloom = new OffscreenCanvas(1, 1);
/** The drawing's rows (the frame's, and over them the floors the map climbs), and its ground floor's row. */
const rowsOf = (theme: Theme) => settings.height + theme.climb;
const groundOf = (theme: Theme) => settings.floor + theme.climb;
const countOf = (theme: Theme) => theme.sections + (settings.wrap ? 1 : 0);

/** The `s`th section drawn, from the way in, onto the 1× drawings. */
function drawPart(s: number) {
  const theme = themeNow();
  const H = rowsOf(theme);
  const i = s % theme.sections;
  // The repeat is drawn as the start is, before any gate.
  const { color, glow } = theme.draw(i, H, groundOf(theme), s < theme.sections ? gateOf(i) : 0);
  const rgb = theme.colors.map((hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)));
  const base = new ImageData(theme.section, H);
  const lit = new ImageData(theme.section, H);
  for (let p = 0; p < color.length; p++) {
    const c = rgb[color[p]!]!;
    base.data.set([c[0]!, c[1]!, c[2]!, 255], p * 4);
    const g = glow[p]!;
    if (g) lit.data.set([...rgb[g - 1]!, 255], p * 4);
  }
  flat.getContext("2d")!.putImageData(base, s * theme.section, 0);
  bloom.getContext("2d")!.putImageData(lit, s * theme.section, 0);
}

/** Columns `from` to `to` of the 1× drawings onto the page, with the glow of what is either side bleeding in. */
function show(from: number, to: number) {
  const H = rowsOf(themeNow());
  const ctx = canvas.getContext("2d")!;
  const zoom = shown;
  ctx.save();
  ctx.beginPath();
  ctx.rect(from * zoom, 0, (to - from) * zoom, H * zoom);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(flat, from, 0, to - from, H, from * zoom, 0, (to - from) * zoom, H * zoom);
  if (settings.glow) {
    // The game's bloom, roughly: the glowing pixels blurred and added over the map.
    const a = Math.max(0, from - 16);
    const b = Math.min(bloom.width, to + 16);
    ctx.globalCompositeOperation = "lighter";
    ctx.filter = `blur(${zoom * 2}px)`;
    ctx.globalAlpha = 0.9;
    ctx.drawImage(bloom, a, 0, b - a, H, a * zoom, 0, (b - a) * zoom, H * zoom);
  }
  ctx.restore();
}

/** A section whose gate has moved on, drawn again by itself. */
function redraw(i: number) {
  const theme = themeNow();
  if (i >= theme.sections) return;
  drawPart(i);
  show(i * theme.section, (i + 1) * theme.section);
}

/** Every section, at the height, floor and zoom chosen. */
function render() {
  const theme = themeNow();
  const H = rowsOf(theme);
  const zoom = (shown = settings.zoom || fittingZoom());
  zoomInput.value = String(zoom);
  zoomValue.textContent = `${zoom}×`;
  gatesValue.textContent = settings.gates >= 1 ? "open" : settings.gates > 0 ? `${Math.round(settings.gates * 100)}%` : "shut";
  const count = countOf(theme);
  const W = theme.section * count;
  flat = new OffscreenCanvas(W, H);
  bloom = new OffscreenCanvas(W, H);
  for (let s = 0; s < count; s++) drawPart(s);
  canvas.width = W * zoom;
  canvas.height = H * zoom;
  show(0, W);

  const places = placesOf(theme);
  labels.style.width = `${canvas.width}px`;
  labels.replaceChildren();
  nav.replaceChildren();
  for (let s = 0; s < count; s++) {
    const i = s % theme.sections;
    const wrapped = s >= theme.sections;
    const name = `${i + 1}. ${places[i] ?? `Section ${i + 1}`}`;
    const label = document.createElement("span");
    label.textContent = wrapped ? `↻ ${name} (repeats)` : name;
    if (wrapped) label.className = "wrap";
    label.style.left = `${s * theme.section * zoom}px`;
    labels.append(label);
    if (wrapped) continue;
    const go = document.createElement("button");
    go.textContent = name;
    go.addEventListener("click", () => strip.scrollTo({ left: i * theme.section * zoom, behavior: "smooth" }));
    nav.append(go);
  }
  markSection();
}

/** Which section is at the left of the strip. */
function markSection() {
  const theme = themeNow();
  const zoom = shown;
  const at = Math.min(theme.sections - 1, Math.floor((strip.scrollLeft + 1) / (theme.section * zoom)));
  [...nav.children].forEach((button, i) => button.classList.toggle("here", i === at));
}

function changed(scrollTo?: number) {
  const theme = themeNow();
  // Keep the same column at the left across a change of zoom.
  const column = strip.scrollLeft / shown;
  settings.height = Math.max(60, Math.min(600, Number(heightInput.value) || 180));
  settings.floor = Math.max(10, Math.min(settings.height - 1, Number(floorInput.value) || settings.height - 30));
  floorInput.value = String(settings.floor);
  render();
  strip.scrollLeft = scrollTo ?? Math.min(column, theme.section * theme.sections) * shown;
  walker?.place();
  save();
}

pickTheme.addEventListener("change", () => {
  settings.theme = pickTheme.value;
  changed(0);
});
pickDay.addEventListener("change", () => {
  showDay();
  const theme = themeOf(pickDay.value || today);
  if (!theme) return;
  pickTheme.value = settings.theme = theme.id;
  changed(0);
});
heightInput.addEventListener("change", () => {
  // The floor keeps its distance from the bottom, as the game's does.
  const before = settings.height;
  const next = Number(heightInput.value) || before;
  floorInput.value = String(settings.floor + next - before);
  changed();
});
floorInput.addEventListener("change", () => changed());
zoomInput.addEventListener("input", () => {
  settings.zoom = Number(zoomInput.value);
  changed();
});
glowInput.addEventListener("change", () => {
  settings.glow = glowInput.checked;
  changed();
});
gatesInput.addEventListener("input", () => {
  settings.gates = Number(gatesInput.value);
  changed();
});
wrapInput.addEventListener("change", () => {
  settings.wrap = wrapInput.checked;
  changed();
});

// A mouse wheel goes along the map; shift or a trackpad's sideways swipe still work as they do.
strip.addEventListener(
  "wheel",
  (event) => {
    if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    event.preventDefault();
    strip.scrollLeft += event.deltaY;
  },
  { passive: false },
);
// Page Up/Down a section at a time; the arrow keys walk the human (walker.ts).
document.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  const step = themeNow().section * shown;
  const keys: Record<string, number> = { PageDown: step, PageUp: -step, End: Infinity, Home: -Infinity };
  const by = keys[event.key];
  if (by === undefined) return;
  event.preventDefault();
  if (Math.abs(by) === Infinity) strip.scrollLeft = by > 0 ? strip.scrollWidth : 0;
  else if (Math.abs(by) === step) strip.scrollTo({ left: (Math.round(strip.scrollLeft / step) + Math.sign(by)) * step, behavior: "smooth" });
});
let saving = 0;
strip.addEventListener("scroll", () => {
  markSection();
  clearTimeout(saving);
  saving = window.setTimeout(save, 200);
});
canvas.addEventListener("mousemove", (event) => {
  const theme = themeNow();
  const col = Math.floor(event.offsetX / shown);
  const row = Math.floor(event.offsetY / shown);
  const i = Math.floor(col / theme.section);
  const place = placesOf(theme)[i % theme.sections] ?? `Section ${(i % theme.sections) + 1}`;
  // The repeat is drawn as the first run is, not a run higher.
  const opened = (_: number, section: number) => gateOf(section);
  const up = riseAt(theme, col % (theme.section * theme.sections), opened);
  const floor = settings.floor + theme.climb - up;
  readout.textContent = `col ${col} (${place} +${col - i * theme.section}) · row ${row}${row === floor ? " (floor)" : ""} · floor ${up} rows up`;
});
canvas.addEventListener("mouseleave", () => (readout.textContent = ""));
addEventListener("resize", () => {
  if (!settings.zoom) changed();
});

// Before the map is first drawn, so the zoom that fits counts its row.
const player = document.createElement("div");
player.className = "player";
const hint = document.createElement("span");
hint.className = "hint";
hint.textContent = "←/→ or A/D walk · hold Shift to run · click the map to put them there";
player.append(hint);
nav.after(player);
showDay();
render();
strip.scrollLeft = stored.scroll ?? 0;
markSection();
walker = createWalker(
  {
    theme: themeNow,
    ground: () => groundOf(themeNow()),
    columns: () => themeNow().section * countOf(themeNow()),
    zoom: () => shown,
    slider: () => settings.gates,
    canvas,
    strip,
    redraw,
  },
  player,
);
createPreview({ theme: themeNow, zoom: () => shown, canvas, strip }, walker, player);
// Its row takes height from the strip: the zoom that fits is found again.
if (!settings.zoom) changed();
