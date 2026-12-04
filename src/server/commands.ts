import { LANGUAGES, isLanguage, wordsIn } from "../shared/language";
import type { Words } from "../shared/words/en";
import { accountIdOfDiscord } from "./accounts";
import { beaten, cardOf, dayOf, standing, streakOf } from "./daily";

const PUBLIC_KEY = process.env.HADAL_DISCORD_PUBLIC_KEY ?? "";
/** Discord sends the game's commands only to an instance that can check they came from Discord. */
export const DISCORD_COMMANDS = !!PUBLIC_KEY;

// Discord's numbers: https://discord.com/developers/docs/interactions/receiving-and-responding
const PING = 1;
const PONG = 1;
const MESSAGE = 4;
const LAUNCH_ACTIVITY = 12;
const SUPPRESS_EMBEDS = 1 << 2;
const EPHEMERAL = 1 << 6;

const NAMES = ["hadal", "status", "share"] as const;

/** The commands as Discord keeps them: each one wherever the app is installed (to a server or to a user) and used. */
export function commands() {
  return NAMES.map((name) => ({
    name,
    type: 1,
    description: wordsIn("en").commands[name],
    description_localizations: Object.fromEntries(LANGUAGES.filter((language) => language !== "en").map((language) => [language, wordsIn(language).commands[name]])),
    integration_types: [0, 1],
    contexts: [0, 1, 2],
  }));
}

let key: Promise<CryptoKey> | undefined;

/** Whether Discord signed this request: it sends ones signed wrongly too, and stops sending any if they are answered. */
export async function fromDiscord(req: Request, body: string): Promise<boolean> {
  const signature = req.headers.get("x-signature-ed25519");
  const timestamp = req.headers.get("x-signature-timestamp");
  if (!signature || !timestamp) return false;
  key ??= crypto.subtle.importKey("raw", Buffer.from(PUBLIC_KEY, "hex"), { name: "Ed25519" }, false, ["verify"]);
  return crypto.subtle.verify("Ed25519", await key, Buffer.from(signature, "hex"), new TextEncoder().encode(timestamp + body));
}

type Interaction = { type: number; locale?: string; data?: { name: string }; member?: { user: { id: string } }; user?: { id: string } };

const privately = (content: string) => Response.json({ type: MESSAGE, data: { content, flags: EPHEMERAL } });

export async function interact(interaction: Interaction): Promise<Response> {
  if (interaction.type === PING) return Response.json({ type: PONG });
  const name = interaction.data?.name;
  if (name === "hadal") return Response.json({ type: LAUNCH_ACTIVITY });
  const words = wordsIn(isLanguage(interaction.locale) ? interaction.locale : "en");
  // `member` in a server where the app is installed, `user` everywhere else.
  const discordId = (interaction.member?.user ?? interaction.user)?.id;
  const accountId = discordId && (await accountIdOfDiscord(discordId));
  if (!accountId) return privately(words.commands.notLinked);
  const player = `a${accountId}`;
  if (name === "status") return privately(await status(player, words));
  if (name === "share") {
    const card = await cardOf(player);
    return card ? shared(card) : privately(words.commands.nothingToShare);
  }
  return new Response("Unknown command", { status: 400 });
}

async function status(player: string, words: Words): Promise<string> {
  const day = dayOf();
  const { number, dived, depth } = await standing(player, day);
  if (!dived) return words.commands.notDived(number);
  if (depth === null) return words.commands.diving(number);
  const [streak, percent] = await Promise.all([streakOf(player, day), beaten(player, day)]);
  return [words.commands.dived(number, words.meters(depth)), streak > 1 && words.ending.streak(streak), percent !== null && words.ending.beaten(percent)].filter(Boolean).join("\n");
}

/**
 * The end screen's picture and text, posted for the channel to see. The text came from the player's browser, so it
 * mentions no one; and the game's address at its end would otherwise unfold into the site's preview under the picture.
 */
function shared(card: { picture: Uint8Array<ArrayBuffer>; text: string }): Response {
  const form = new FormData();
  const data = { content: card.text, flags: SUPPRESS_EMBEDS, allowed_mentions: { parse: [] }, attachments: [{ id: 0, filename: "hadal.png" }] };
  form.set("payload_json", JSON.stringify({ type: MESSAGE, data }));
  form.set("files[0]", new Blob([card.picture], { type: "image/png" }), "hadal.png");
  return new Response(form);
}
