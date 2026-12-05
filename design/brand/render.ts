import { $ } from "bun";
import { deflateSync } from "node:zlib";
import { Frame, PALETTE } from "../../src/web/pixel/frame";
import { drawLogo } from "./logo";

// Run with `bun design/brand/render.ts`; all but the favicon need Google Chrome. The link preview is a screenshot of the
// title screen, which `bun design/brand/screens.ts og` takes.
const here = import.meta.dir;
const web = `${here}/../../src/web`;

// Too small for the glow, which would only blur it.
const favicon = new Frame();
favicon.resize(32, 32);
drawLogo(favicon, false);
await Bun.write(`${web}/favicon.png`, png(favicon));
console.log("src/web/favicon.png");

await $`bun build ${here}/page.ts --outfile=${here}/out/page.js --format=iife`.quiet();
/** The touch icon, and the art of Discord's Activity and bot, which is uploaded to its Developer Portal by hand. */
const SHOTS = [
  { image: "icon", size: "180,180", to: `${web}/apple-touch-icon.png`, name: "src/web/apple-touch-icon.png" },
  { image: "cover", size: "1024,576", to: `${here}/discord/cover.png`, name: "design/brand/discord/cover.png" },
  { image: "background", size: "1024,576", to: `${here}/discord/background.png`, name: "design/brand/discord/background.png" },
  { image: "banner", size: "680,240", to: `${here}/discord/banner.png`, name: "design/brand/discord/banner.png" },
];
for (const { image, size, to, name } of SHOTS) {
  await $`google-chrome --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=${size} --virtual-time-budget=1000 --screenshot=${to} ${`file://${here}/index.html?${image}`}`.quiet();
  console.log(name);
}


/** The frame's colours as a PNG, a pixel for each. */
function png(frame: Frame): Uint8Array {
  const { width, height } = frame;
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = y * (width * 4 + 1) + 1 + x * 4;
      const color = PALETTE[frame.color[y * width + x]!]!;
      raw.set([1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)), o);
      raw[o + 3] = 255;
    }
  }
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, width);
  new DataView(header.buffer).setUint32(4, height);
  header.set([8, 6], 8); // 8 bits a channel, RGBA
  return concat([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array())]);
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, Bun.hash.crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  parts.reduce((at, part) => (out.set(part, at), at + part.length), 0);
  return out;
}
