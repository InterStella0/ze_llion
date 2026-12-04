// All rights reserved, not under the AGPL: see ASSETS.md.
/**
 * Whether the game draws the Mars base as mars.py does: `bun design/environments/check.ts`. It has the script build the
 * base for a frame 180 rows high, with the airlock's door, the lift's car and the bunker's floor door shut, half way and
 * open, and compares every pixel, and every glow, with the game's own drawing (src/web/pixel/themes/mars.ts). Run it
 * after changing either.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { CLIMB, COLORS, GATES, RAMP, SECTIONS, SECTION, drawSection } from "../../src/web/pixel/themes/mars";

const H = 180 + CLIMB;
const STATES = [0, 0.5, 1];
const dir = await mkdtemp(`${tmpdir()}/ze_llion-mars-`);
const dump = `
import json, runpy, sys
sys.argv = ["mars.py", ${JSON.stringify(dir)}]
script = runpy.run_path(${JSON.stringify(`${import.meta.dir}/mars.py`)})
out = []
for k in ${JSON.stringify(STATES)}:
    s = script["build"](${H}, k, k, k)
    out.append({"floor": s.floor, "g": s.g, "glow": [[x, y, c] for (x, y), c in s.glow.items()]})
print(json.dumps(out))
`;
const made = Bun.spawnSync(["python3", "-I", "-c", dump]);
await rm(dir, { recursive: true, force: true });
if (made.exitCode !== 0) throw new Error(made.stderr.toString());
const wants = JSON.parse(made.stdout.toString()) as { floor: number; g: string[][]; glow: [number, number, string][] }[];

const names = COLORS.map(([name]) => name);
let wrong = 0;
for (const [n, want] of wants.entries()) {
  const state = STATES[n]!;
  const glows = new Map(want.glow.map(([x, y, c]) => [`${x},${y}`, c]));
  for (let i = 0; i < SECTIONS; i++) {
    const { color, glow } = drawSection(i, H, want.floor, GATES.some((gate) => gate.section === i) || i === Math.floor(RAMP.from / SECTION) ? state : 0);
    for (let y = 0; y < H; y++) {
      for (let k = 0; k < SECTION; k++) {
        const x = i * SECTION + k;
        const got = names[color[y * SECTION + k]!];
        const bloom = glow[y * SECTION + k]! ? names[glow[y * SECTION + k]! - 1] : undefined;
        if (got !== want.g[y]![x] || bloom !== glows.get(`${x},${y}`)) {
          if (wrong++ < 10) console.log(`at ${state}, (${x}, ${y}): the game has ${got}${bloom ? ` glowing ${bloom}` : ""}, the script ${want.g[y]![x]}${glows.has(`${x},${y}`) ? ` glowing ${glows.get(`${x},${y}`)}` : ""}`);
        }
      }
    }
  }
}
console.log(wrong ? `${wrong} pixels differ` : `the same, all ${SECTIONS * SECTION} by ${H}, at ${STATES.join(", ")}`);
process.exit(wrong ? 1 : 0);
