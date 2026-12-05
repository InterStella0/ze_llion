# ze_llion

<p align="center"><img src="src/web/og-3.png" alt="ze_llion: a crowd of humans running across Mars to a base, over the title screen"></p>

*ze_llion* is a zombie escape word game in the browser. Each prompt asks you to name something from ZE, and the rarer
your answer, the further the humans get through the map. The longer you take, the more the humans' guns run dry and the
more zombies get in among them. Too many common or slow answers, and the zombies win.

It is a fork of [Hadal](https://github.com/seriaati/hadal) by seria. Since December 2026 it has been reworked into a
game of its own, with a new theme, maps, characters, modes and sound.

## Features

- Custom maps: each round is played on a ZE map redrawn in pixel art, with its own triggers, doors to hold and
  ending.
- Built-in packs about zombie escape maps, from CS:S, CS:GO, CS2 and TF2.
- Single player:
  - Daily: one shared round for everyone each day.
  - Escape: prompts from the curated packs.
  - Swarm: as many right answers as you can.
  - Chaos: short holds, and you are out the first time you run out of ammo. Contains minor horror elements.
  - Custom: play the packs you choose.
- Multiplayer for up to 6 players plus 10 ghosts watching, in Furthest, Longest, Chaos and Swarm modes, with map chat.
- Custom packs ([docs/PACKS.md](docs/PACKS.md)), and a [skill](skills/write-ze-llion-pack/SKILL.md) for writing them
  with an AI.
- Answers a pack doesn't list are judged live by Jev or Claude, using an API key the player adds.
- 33 suits for your human, each with its own way to unlock.
- Interface in English, Simplified Chinese and Traditional Chinese. The built-in packs are in English; players can
  write packs in any of the three.
- Runs as a Discord Activity, with Discord sign-in.
- Original pixel art, music and sound, apart from two fan-art suits and a few sounds from ze_mars_escape and
  Counter-Strike 2.
- Open source and self-hostable, with no ads.

## Self-hosting

You need [Bun](https://bun.sh) and a Postgres database. The game creates its own tables when it starts.

```sh
bun install
echo 'DATABASE_URL=postgres://ze_llion:secret@localhost:5432/ze_llion' > .env
bun dev
```

For production, set `DATABASE_URL` and `ZE_LLION_SECRET` (32+ characters; it seals the API keys players save), then
run `docker compose up -d --build`. [compose.yaml](compose.yaml) documents the optional settings: Discord
(`ZE_LLION_DISCORD_CLIENT_ID`, `ZE_LLION_DISCORD_CLIENT_SECRET`) and the Cloudflare cache purge (`ZE_LLION_URL`,
`CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_PURGE_TOKEN`).

## Credits

- [Hadal](https://github.com/seriaati/hadal) by seria: the original game and code.
- Prompt data: [zegraph](https://zegraph.xyz/hub), cs2ze.org, s2ze, cybo and upkk.
- [Jersey 10](https://fonts.google.com/specimen/Jersey+10) font (SIL OFL, [licenses/](licenses/)) and
  [eSpeak NG](https://github.com/espeak-ng/espeak-ng) for the announcer's voice.
- Sounds from the map ze_mars_escape and from Counter-Strike 2 belong to their owners. See [ASSETS.md](ASSETS.md).

## License

The code is under the [GNU AGPL v3](LICENSE). The art and sound are not: [ASSETS.md](ASSETS.md) lists them and who
owns them. The name "Hadal" and its logo belong to seria and are not used for this game.
