// Gives the instance's Discord app the game's commands (/hadal, /status, /share), or updates them: run it again after
// changing them in src/server/commands.ts. Takes HADAL_DISCORD_CLIENT_ID and HADAL_DISCORD_CLIENT_SECRET.
import { commands } from "../src/server/commands";

const API = "https://discord.com/api/v10";
const id = process.env.HADAL_DISCORD_CLIENT_ID;
const secret = process.env.HADAL_DISCORD_CLIENT_SECRET;
if (!id || !secret) {
  console.error("HADAL_DISCORD_CLIENT_ID and HADAL_DISCORD_CLIENT_SECRET are needed");
  process.exit(1);
}

const granted = await fetch(`${API}/oauth2/token`, {
  method: "POST",
  headers: { authorization: `Basic ${btoa(`${id}:${secret}`)}` },
  body: new URLSearchParams({ grant_type: "client_credentials", scope: "applications.commands.update" }),
});
if (!granted.ok) {
  console.error(`Discord refused the app's id and secret: ${granted.status} ${await granted.text()}`);
  process.exit(1);
}
const { access_token: token } = (await granted.json()) as { access_token: string };

// One at a time, which adds a command or updates the one of its name. Replacing the whole list at once would also have
// to name the Activity's entry point command, or Discord would refuse it.
for (const command of commands()) {
  const res = await fetch(`${API}/applications/${id}/commands`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(command),
  });
  console.log(`/${command.name}: ${res.ok ? "done" : `${res.status} ${await res.text()}`}`);
}
