import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";

/** `bun dev`, which must run with ZE_LLION_DEV_MODE=1: the scripts ask it for correct answers. */
export const GAME = "http://localhost:3000";

/**
 * Google Chrome without a window, driven through the DevTools protocol. Each page is in a browser context of its own,
 * so it has its own cookies and storage, as another player's browser would.
 */
export async function chrome(port = 9333) {
  const dir = await mkdtemp(`${tmpdir()}/ze_llion-chrome-`);
  // A page out of sight would be given fewer frames, and the game's creatures keep time by its frames.
  const flags = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"];
  const browser = Bun.spawn(["google-chrome", "--headless=new", ...flags, `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, "about:blank"], {
    stdout: "ignore",
    stderr: "ignore",
  });
  let address: string | undefined;
  while (!address) {
    address = await fetch(`http://127.0.0.1:${port}/json/version`)
      .then((res) => res.json() as Promise<{ webSocketDebuggerUrl: string }>)
      .then((version) => version.webSocketDebuggerUrl)
      .catch(() => undefined);
    if (!address) await Bun.sleep(100);
  }
  const socket = new WebSocket(address);
  await new Promise((open) => socket.addEventListener("open", open, { once: true }));
  let id = 0;
  const answers = new Map<number, (message: any) => void>();
  const hearers = new Map<string, (method: string, params: any) => void>();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id) answers.get(message.id)?.(message);
    else if (message.sessionId) hearers.get(message.sessionId)?.(message.method, message.params);
  });
  const send = (method: string, params: object = {}, sessionId?: string) =>
    new Promise<any>((answer, fail) => {
      answers.set(++id, (message) => (message.error ? fail(new Error(`${method}: ${message.error.message}`)) : answer(message.result)));
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });

  /** A page of `width` by `height` showing the game, with `storage` in its localStorage before the game starts. */
  async function page(width: number, height: number, storage: Record<string, string> = {}) {
    const { browserContextId } = await send("Target.createBrowserContext");
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const to = (method: string, params: object = {}) => send(method, params, sessionId);
    const run = async <T>(expression: string): Promise<T> => (await to("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result.value;
    const until = async (expression: string) => {
      while (!(await run<boolean>(expression))) await Bun.sleep(50);
    };
    await to("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await to("Page.enable");
    await to("Page.bringToFront");
    const filled = Object.entries(storage).map(([key, value]) => `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)});`);
    if (filled.length) await to("Page.addScriptToEvaluateOnNewDocument", { source: filled.join("\n") });
    return {
      to,
      run,
      until,
      /** Opens `path` of the game once it has started, without the developer menu. */
      async open(path = "/") {
        await to("Page.navigate", { url: `${GAME}${path}` });
        await until(`!!window.ze_llion`);
        await Bun.sleep(2000);
        await run(`document.querySelector(".dev")?.remove()`);
      },
      async key(name: string) {
        for (const type of ["keyDown", "keyUp"]) await to("Input.dispatchKeyEvent", { type, key: name, code: name, windowsVirtualKeyCode: name === "Enter" ? 13 : 0 });
      },
      /** Typed letter by letter, `every` milliseconds apart, into the field that has the focus. */
      async type(text: string, every = 90) {
        for (const letter of text) {
          await to("Input.insertText", { text: letter });
          await Bun.sleep(every);
        }
      },
      /** Each frame the page paints, with when it was painted in seconds. */
      hear(frame: (data: string, at: number) => void) {
        hearers.set(sessionId, (method, params) => {
          if (method !== "Page.screencastFrame") return;
          frame(params.data, params.metadata.timestamp);
          void to("Page.screencastFrameAck", { sessionId: params.sessionId });
        });
      },
      async close() {
        hearers.delete(sessionId);
        await send("Target.disposeBrowserContext", { browserContextId });
      },
      async shot(path: string) {
        const { data } = await to("Page.captureScreenshot", { format: "png" });
        await Bun.write(path, Buffer.from(data, "base64"));
      },
    };
  }

  return {
    page,
    async close() {
      browser.kill();
      await browser.exited;
      await rm(dir, { recursive: true, force: true });
    },
  };
}

export type Page = Awaited<ReturnType<Awaited<ReturnType<typeof chrome>>["page"]>>;

/** Answers the prompt on screen with a correct answer worth about `rarity` points, and waits for its verdict. */
export async function answer(page: Page, rarity: number) {
  await page.until(`ze_llion.game.phase === "ask"`);
  const text = await page.run<string>(`
    fetch("/api/dev/answer?" + new URLSearchParams({ promptId: ze_llion.game.prompts[ze_llion.game.round].id, rarity: "${rarity}" }))
      .then((res) => res.json()).then((body) => body.answer)`);
  await page.type(text);
  await page.key("Enter");
  await page.until(`ze_llion.game.phase === "verdict"`);
  return text;
}

/** Starts a single player's dive of `mode` from the title. */
export async function dive(page: Page, mode: "descend" | "chaos") {
  await page.key("Enter");
  await Bun.sleep(300);
  await page.run(`ze_llion.ui.top().rows.flat().find((row) => row.id === "mode:${mode}").press()`);
}
