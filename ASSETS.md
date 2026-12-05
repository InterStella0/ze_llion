# Art and sound

Hadal's code is free software under the GNU Affero General Public License, version 3
([LICENSE](LICENSE)). Its art and sound are not. They are a separate work, the AGPL does not apply
to them, and all rights to them are reserved: you may not copy, change or use them elsewhere, in
whole or in part, without written permission from their owner.

This applies to versions of Hadal published from 3 December 2026 on. Earlier versions were
published entirely under the AGPL and stay that way.

## What is art and sound

Copyright © 2026 seria:

- `src/web/pixel/suits.ts`: the diver and every suit
- `src/web/pixel/creatures.ts`: the sea creatures drawn in code
- `src/web/pixel/icons.ts`: the icons
- `src/web/sound.ts`: every sound and the music
- `src/web/sounds/announcer/` and `src/web/sounds/announcer.ts`: the announcer calling a round's winner, made by `tools/announcer.ts` from lines spoken by eSpeak NG
- `src/web/sfx.ts`: the bank of sounds rendered into samples (footsteps, gunshots, the reload, the scream as a human turns, the panel's buttons)
- `design/brand/logo.ts`: the logo
- `src/web/pixel/humans.ts`: the humans
- `design/humans/`: the scripts that draw the humans, and their previews
- `src/web/pixel/zombies.ts`: the zombies
- `src/web/pixel/skins.ts`: the suits, as humans in colours of their own (the troll's and the brawler's characters excepted)
- `design/zombies/`: the scripts that draw the zombies, and their previews
- `design/walk/`: the script that draws everyone's walk cycles, and their previews (the fan art's, as below, excepted)
- `design/environments/`: the scripts that draw the backdrops (the Mars base), and their previews
- `src/web/pixel/themes/mars.ts`: the Mars base as the game draws it
- `src/web/favicon.png`, `src/web/apple-touch-icon.png` and `src/web/og-3.png`
- `design/brand/discord/`: the Discord Activity's cover art, background and video
- in every other file, the sprites: the lists of pixel rows, such as `LAMP_LIT` in
  `src/web/pixel/scene.ts`. The code around them is under the AGPL.

Copyright © 2026 NekuMeow:

- `src/web/pixel/drawn.ts`: the sea creatures NekuMeow drew

## Fan art

`src/web/pixel/fanart.ts`, `design/fanart/` and the troll and brawler previews in `design/walk/previews/` draw
characters that belong to other people: the trollface and Tifa Lockhart. Nothing above reserves them, and the rights
to the characters stay with their owners.

## Sounds of other games

`src/web/sounds/mars/` holds sounds of the map ze_mars_escape, played as the base is nuked at the end of a round
(`src/web/sounds/mars.ts`), and `src/web/sounds/cs2/` one of Counter-Strike 2's, a rifle clicking empty, played as the air
runs out (`src/web/sounds/cs2.ts`). They are not ze_llion's: nothing above reserves them, the AGPL does not cover them,
and the rights to them stay with their owners.

## Name and logo

The name "Hadal" and its logo are not licensed to anyone. A modified version must use its own
name and logo.

## Forks

You may fork and run the code under the AGPL. Before you publish a fork or run it for others,
replace everything listed above with your own art and sound.

GNU Unifont, which the game loads from `@fontsource/unifont`, is not part of Hadal and keeps its
own license.

The large letters are Jersey 10 by The Soft Type Project Authors, turned into pixels by
`tools/jersey.py` (`src/web/pixel/jersey.ts`). They are not part of Hadal and keep the SIL Open Font
License 1.1 ([licenses/OFL-jersey-10.txt](licenses/OFL-jersey-10.txt)).

To ask for permission, open an issue on GitHub.
