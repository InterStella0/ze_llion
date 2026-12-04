import { $ } from "bun";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";

// Run with `bun design/brand/record.ts` while `bun dev` runs with HADAL_DEV_MODE=1, which names a correct answer. It plays
// a dive in Google Chrome and makes the video Discord shows of the Activity: 640 by 360, at most 10 seconds and 0.5 MB.
const here = import.meta.dir;
const GAME = "http://localhost:3000";
const PORT = 9333;
const [WIDTH, HEIGHT] = [640, 360];
const SECONDS = 10;
/** Points of the answer typed: a gem, since rarer answers sink deeper. */
const RARITY = 100;

const dir = await mkdtemp(`${tmpdir()}/hadal-record-`);
const chrome = Bun.spawn(["google-chrome", "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}/profile`, `--window-size=${WIDTH},${HEIGHT}`, "about:blank"], {
  stdout: "ignore",
  stderr: "ignore",
});

type Target = { type: string; webSocketDebuggerUrl: string };
let target: Target | undefined;
while (!target) {
  target = await fetch(`http://127.0.0.1:${PORT}/json/list`)
    .then((res) => res.json() as Promise<Target[]>)
    .then((targets) => targets.find((one) => one.type === "page"))
    .catch(() => undefined);
  if (!target) await Bun.sleep(100);
}

// The DevTools protocol: commands answered by id, and the screencast's frames, each acknowledged so the next comes.
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((open) => socket.addEventListener("open", open, { once: true }));
let id = 0;
const answers = new Map<number, (result: any) => void>();
const frames: { at: number; data: string }[] = [];
socket.addEventListener("message", (event) => {
  const message = JSON.parse(String(event.data));
  if (message.id) answers.get(message.id)?.(message.result);
  else if (message.method === "Page.screencastFrame") {
    frames.push({ at: message.params.metadata.timestamp, data: message.params.data });
    void send("Page.screencastFrameAck", { sessionId: message.params.sessionId });
  }
});
const send = (method: string, params: object = {}) =>
  new Promise<any>((answer) => {
    answers.set(++id, answer);
    socket.send(JSON.stringify({ id, method, params }));
  });
const run = async <T>(expression: string): Promise<T> => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result.value;
const until = async (expression: string) => {
  while (!(await run<boolean>(expression))) await Bun.sleep(50);
};
const key = async (name: string) => {
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: name, code: name, windowsVirtualKeyCode: name === "Enter" ? 13 : 0 });
};

await send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
await send("Page.enable");
await send("Page.navigate", { url: GAME });
await until(`!!window.hadal`);
await Bun.sleep(2500);
await run(`document.querySelector(".dev")?.remove()`);

await send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
await Bun.sleep(1200);
await key("Enter");
await Bun.sleep(500);
await run(`hadal.ui.top().rows.flat().find((row) => row.id === "mode:descend").press()`);
await until(`hadal.game.phase === "ask"`);
await Bun.sleep(600);
const answer = await run<string>(`
  fetch("/api/dev/answer?" + new URLSearchParams({ promptId: hadal.game.prompts[hadal.game.round].id, rarity: "${RARITY}" }))
    .then((res) => res.json()).then((body) => body.answer)`);
for (const letter of answer) {
  await send("Input.insertText", { text: letter });
  await Bun.sleep(110);
}
await Bun.sleep(300);
await key("Enter");
const started = frames[0]!.at;
while (frames.at(-1)!.at - started < SECONDS + 0.5) await Bun.sleep(100);
await send("Page.stopScreencast");
chrome.kill();

// Frames come when the page changes, not at a steady rate: each is shown until the next.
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
console.log(`design/brand/discord/preview.mp4 (${Math.round(Bun.file(out).size / 1024)} KB, "${answer}")`);
