import { dayOf, numberOf } from "../../shared/day";
import { en } from "../../shared/words/en";
import { THEMES, themeOf, type Theme } from "../pixel/themes";

/**
 * The developer's look at every map (`/dev/maps`): the whole of one, section after section, at any height and zoom,
 * without diving through it. Each section is drawn by the theme itself, as the game draws it.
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
const wrapInput = $<HTMLInputElement>(".wrap");
const readout = $<HTMLElement>(".readout");
const nav = $<HTMLElement>(".sections");
const strip = $<HTMLElement>(".strip");
const labels = $<HTMLElement>(".labels");
const canvas = $<HTMLCanvasElement>(".map");

/** Kept for the viewer only: what was last looked at, so a reload stays there. */
const STORED = "ze_llion.dev.maps";
type Settings = { theme: string; height: number; floor: number; zoom: number; glow: boolean; wrap: boolean; scroll: number };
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
};
const themeNow = () => THEMES.find((theme) => theme.id === settings.theme)!;
/** The zoom last drawn at: the one chosen, or else the one that fits. */
let shown = 1;

for (const theme of THEMES) pickTheme.append(new Option(theme.id, theme.id));
pickTheme.value = settings.theme;
pickDay.value = today;
heightInput.value = String(settings.height);
floorInput.value = String(settings.floor);
glowInput.checked = settings.glow;
wrapInput.checked = settings.wrap;

/** The zoom that fits the map's rows into the strip's height, when none was chosen. */
function fittingZoom(): number {
  return Math.max(1, Math.min(8, Math.floor((strip.clientHeight - labels.offsetHeight) / settings.height)));
}

function showDay() {
  const day = pickDay.value || today;
  const theme = themeOf(day);
  ofDay.textContent = `#${numberOf(day)}${day === today ? " (today)" : ""} → ${theme?.id ?? "the sea"}`;
}

/** Each section's colours as RGB, and its glow, at the height and floor chosen. */
function render() {
  const theme = themeNow();
  const { height: H, floor } = settings;
  const zoom = (shown = settings.zoom || fittingZoom());
  zoomInput.value = String(zoom);
  zoomValue.textContent = `${zoom}×`;
  const count = theme.sections + (settings.wrap ? 1 : 0);
  const W = theme.section * count;
  const rgb = theme.colors.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  const base = new ImageData(W, H);
  const glow = new ImageData(W, H);
  for (let s = 0; s < count; s++) {
    const { color, glow: bloom } = theme.draw(s % theme.sections, H, floor);
    for (let y = 0; y < H; y++) {
      for (let k = 0; k < theme.section; k++) {
        const from = y * theme.section + k;
        const to = (y * W + s * theme.section + k) * 4;
        const c = rgb[color[from]!]!;
        base.data.set([c[0]!, c[1]!, c[2]!, 255], to);
        const g = bloom[from]!;
        if (g) glow.data.set([...rgb[g - 1]!, 255], to);
      }
    }
  }

  canvas.width = W * zoom;
  canvas.height = H * zoom;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  const one = new OffscreenCanvas(W, H);
  const oneCtx = one.getContext("2d")!;
  oneCtx.putImageData(base, 0, 0);
  ctx.drawImage(one, 0, 0, W * zoom, H * zoom);
  if (settings.glow) {
    // The game's bloom, roughly: the glowing pixels blurred and added over the map.
    oneCtx.clearRect(0, 0, W, H);
    oneCtx.putImageData(glow, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.filter = `blur(${zoom * 2}px)`;
    ctx.globalAlpha = 0.9;
    ctx.drawImage(one, 0, 0, W * zoom, H * zoom);
    ctx.filter = "none";
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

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
// Arrow keys a little at a time, Page Up/Down a section at a time.
document.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  const step = themeNow().section * shown;
  const keys: Record<string, number> = { ArrowRight: 40, ArrowLeft: -40, PageDown: step, PageUp: -step, End: Infinity, Home: -Infinity };
  const by = keys[event.key];
  if (by === undefined) return;
  event.preventDefault();
  if (Math.abs(by) === Infinity) strip.scrollLeft = by > 0 ? strip.scrollWidth : 0;
  else if (Math.abs(by) === step) strip.scrollTo({ left: (Math.round(strip.scrollLeft / step) + Math.sign(by)) * step, behavior: "smooth" });
  else strip.scrollLeft += by;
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
  readout.textContent = `col ${col} (${place} +${col - i * theme.section}) · row ${row}${row === settings.floor ? " (floor)" : ""}`;
});
canvas.addEventListener("mouseleave", () => (readout.textContent = ""));
addEventListener("resize", () => {
  if (!settings.zoom) changed();
});

showDay();
render();
strip.scrollLeft = stored.scroll ?? 0;
markSection();
