import { $ } from "bun";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { answer, chrome, dive } from "./chrome";

// Run with `bun design/brand/record.ts` while `bun dev` runs with ZE_LLION_DEV_MODE=1. It plays a dive in Google Chrome and
// makes the video Discord shows of the Activity: 640 by 360, at most 10 seconds and 0.5 MB. Needs ffmpeg.
const here = import.meta.dir;
const SECONDS = 10;

const browser = await chrome();
const page = await browser.page(640, 360);
await page.open();
const frames: { at: number; data: string }[] = [];
page.hear((data, at) => frames.push({ at, data }));
await page.to("Page.startScreencast", { format: "png", everyNthFrame: 1 });
await Bun.sleep(1200);
await dive(page, "descend");
await page.until(`ze_llion.game.phase === "ask"`);
await Bun.sleep(600);
// A Solo, the rarest kind of answer, which loses no humans.
const said = await answer(page, 100);
while (frames.at(-1)!.at - frames[0]!.at < SECONDS + 0.5) await Bun.sleep(100);
await page.to("Page.stopScreencast");
await browser.close();

// Frames come when the page changes, not at a steady rate: each is shown until the next.
const dir = await mkdtemp(`${tmpdir()}/ze_llion-record-`);
const list = await Promise.all(
  frames.map(async (frame, i) => {
    const name = `${dir}/${String(i).padStart(5, "0")}.png`;
    await Bun.write(name, Buffer.from(frame.data, "base64"));
    return `file '${name}'\nduration ${((frames[i + 1]?.at ?? frame.at + 0.1) - frame.at).toFixed(4)}`;
  }),
);
await Bun.write(`${dir}/frames.txt`, list.join("\n"));
const out = `${here}/discord/preview.mp4`;
await $`ffmpeg -y -loglevel error -f concat -safe 0 -i ${dir}/frames.txt -t ${SECONDS} -vf fps=30,format=yuv420p -c:v libx264 -preset veryslow -crf 30 -an -movflags +faststart ${out}`;
await rm(dir, { recursive: true });
console.log(`design/brand/discord/preview.mp4 (${Math.round(Bun.file(out).size / 1024)} KB, "${said}")`);
