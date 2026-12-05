import { answer, chrome, dive, type Page } from "./chrome";

// Run with `bun design/brand/screens.ts` while `bun dev` runs with ZE_LLION_DEV_MODE=1. It plays the game in Google Chrome
// and keeps screenshots for its listing on Discord: 1280 by 720, the game drawn 4 times larger.
const out = `${import.meta.dir}/discord/screens`;
const [WIDTH, HEIGHT] = [1280, 720];
/** Guests' suits are kept in the browser, so a page may wear any. By their numbers in shared/suits.ts. */
const SUITS = { captain: 23, pirate: 19, jellyfish: 18, shark: 26, nautilus: 32 };
const wearing = (suit: number) => ({ "ze_llion.suit": String(suit), "ze_llion.suits": JSON.stringify([suit]) });

const browser = await chrome();

/** A dive of mixed answers: a gem lit deep down, and the screen that ends the dive. */
async function descent() {
  const page = await browser.page(WIDTH, HEIGHT, wearing(SUITS.captain));
  await page.open();
  await dive(page, "descend");
  const rarities = [100, 85, 100, 60, 100, 30, 85, 100, 10, 100];
  for (const [i, rarity] of rarities.entries()) {
    await answer(page, rarity);
    if (i === 4) {
      // Long enough for the diver to sink and the lamp to burn bright.
      await Bun.sleep(2500);
      await page.shot(`${out}/gem.png`);
    } else await Bun.sleep(900);
    await page.key("Enter");
  }
  await page.until(`ze_llion.game.phase === "done"`);
  await Bun.sleep(5000);
  await page.shot(`${out}/ending.png`);
  await page.close();
}

/** A room of four before its dive: two lanterns lit, and one diver talking. */
async function room() {
  const enter = async (page: Page, nickname: string) => {
    await page.run(`ze_llion.ui.controls.get("name").value = ${JSON.stringify(nickname)}`);
    await page.run(`ze_llion.ui.top().rows.flat().find((row) => row.id === "enter").press()`);
    await page.until(`!!ze_llion.room.view`);
  };
  const host = await browser.page(WIDTH, HEIGHT, wearing(SUITS.pirate));
  await host.open();
  await host.run(`ze_llion.multiplayer.show()`);
  await host.run(`ze_llion.ui.top().rows.flat().find((row) => row.id === "create").press()`);
  await Bun.sleep(300);
  await enter(host, "marlin");
  const code = await host.run<string>(`ze_llion.room.view.code`);
  const guests: Page[] = [];
  for (const [nickname, suit] of [["kelp", SUITS.jellyfish], ["nautilus", SUITS.nautilus], ["abyss", SUITS.shark]] as const) {
    const guest = await browser.page(WIDTH, HEIGHT, wearing(suit));
    await guest.open(`/?room=${code}`);
    await enter(guest, nickname);
    guests.push(guest);
  }
  await guests[0]!.run(`ze_llion.room.send({ type: "ready", ready: true })`);
  await guests[2]!.run(`ze_llion.room.send({ type: "ready", ready: true })`);
  await Bun.sleep(1500);
  await guests[1]!.run(`ze_llion.multiplayer.talk("one more and we dive")`);
  await Bun.sleep(1500);
  await host.shot(`${out}/room.png`);
  for (const page of [host, ...guests]) await page.close();
}

/**
 * The giant anglerfish of a chaos dive, closing in. Prompts are answered at once until its lure is seen, so the tank is
 * full while it comes; then nothing is typed until it has the diver.
 */
async function chaos() {
  const page = await browser.page(WIDTH, HEIGHT, wearing(SUITS.captain));
  await page.open();
  await dive(page, "chaos");
  const giant = `ze_llion.scene.ambient.creatures.find((creature) => creature.kind === "leviathan")?.age ?? 0`;
  while (!(await page.run<number>(giant))) {
    if (await page.run<boolean>(`["ascent", "done", "lost"].includes(ze_llion.game.phase)`)) throw new Error("the chaos dive ended before the anglerfish came");
    if (await page.run<boolean>(`ze_llion.game.phase === "ask"`)) await answer(page, 60);
    // A verdict uses no air: lingering there makes the ten prompts last until it comes.
    else if (await page.run<boolean>(`ze_llion.game.phase === "verdict" && ze_llion.game.phaseTime > 3`)) await page.key("Enter");
    await Bun.sleep(30);
  }
  // Its jaws round the diver, a moment before the screen cuts to dark.
  await page.until(`(${giant}) >= 9.5`);
  await page.shot(`${out}/chaos.png`);
  await page.close();
}

/** The link preview: the title screen, the crowd of humans on the map over the game's name and its menu. */
async function og() {
  const page = await browser.page(1200, 630);
  await page.open();
  await Bun.sleep(1500);
  await page.shot(`${import.meta.dir}/../../src/web/og-3.png`);
  await page.close();
}

/** All of them, or those named: `bun design/brand/screens.ts chaos`. */
const asked = process.argv.slice(2);
for (const [name, take] of Object.entries({ descent, room, chaos, og })) if (!asked.length || asked.includes(name)) await take();
await browser.close();
console.log(`screenshots in design/brand/discord/screens, the link preview in src/web/og-3.png`);
