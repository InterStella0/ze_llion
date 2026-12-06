# Art and sound

ze_llion's code is free software under the GNU Affero General Public License, version 3 ([LICENSE](LICENSE)). Its art
and sound are not. They are a separate work, the AGPL does not apply to them, and all rights to them are reserved: you
may not copy, change or use them elsewhere, in whole or in part, without written permission from their owner.

## What is art and sound

Copyright © 2026 InterStella0:

- `src/web/pixel/humans.ts`: the humans
- `src/web/pixel/zombies.ts`: the zombies
- `src/web/pixel/skins.ts`: the suits, as humans in colours of their own (the troll's and the brawler's characters
  excepted, see below)
- `src/web/pixel/themes/mars.ts`: the Mars base as the game draws it
- `src/web/pixel/icons.ts`: the icons
- `src/web/sound.ts`: the sounds played live, and how every sound is mixed
- `src/web/sfx.ts`: the bank of sounds rendered into samples (footsteps, gunshots, the reload, the scream as a human
  turns, the panel's buttons, the chaos round's signal faults) and the music
- `src/web/buttons.ts`: the maps' buttons, levers and consoles, each made after a button sound of the same name
- `src/web/sounds/announcer/` and `src/web/sounds/announcer.ts`: the announcer calling a round's winner, made by
  `tools/announcer.ts` from lines spoken by eSpeak NG
- `design/brand/logo.ts`: the logo
- `design/humans/`, `design/zombies/`, `design/walk/` and `design/environments/`: the scripts that draw the humans,
  the zombies, everyone's walk cycles and the backdrops, and their previews (the fan art's excepted, see below)
- `src/web/favicon.png`, `src/web/apple-touch-icon.png` and `src/web/og-3.png`
- in every other file, the sprites: the lists of pixel rows, such as `HEART` in `src/web/pixel/scene.ts`. The code
  around them is under the AGPL.

## Hadal

ze_llion began as a fork of [Hadal](https://github.com/seriaati/hadal) by seria, whose code it keeps under the AGPL.
Hadal's art and sound (the diver and its suits, the sea creatures, the icons, the sounds and the music) and the sea
creatures NekuMeow drew for it have all been removed: none of them is in this version. They remain in this
repository's history, where Hadal's terms for them still apply.

The name "Hadal" and its logo belong to seria and are not used by ze_llion.

## Fan art

`src/web/pixel/fanart.ts`, `design/fanart/` and the troll and brawler previews in `design/walk/previews/` draw
characters that belong to other people: the trollface and Tifa Lockhart. Nothing above reserves them, and the rights
to the characters stay with their owners.

## Sounds of other games

`src/web/sounds/mars/` holds sounds of the map ze_mars_escape, played as the base is nuked at the end of a round
(`src/web/sounds/mars.ts`), and `src/web/sounds/cs2/` one of Counter-Strike 2's, a rifle clicking empty, played as the
air runs out (`src/web/sounds/cs2.ts`). They are not ze_llion's: nothing above reserves them, the AGPL does not cover
them, and the rights to them stay with their owners.

## Fonts

GNU Unifont, which the game loads from `@fontsource/unifont`, is not part of ze_llion and keeps its own license.

The large letters are Jersey 10 by The Soft Type Project Authors, turned into pixels by `tools/jersey.py`
(`src/web/pixel/jersey.ts`). They are not part of ze_llion and keep the SIL Open Font License 1.1
([licenses/OFL-jersey-10.txt](licenses/OFL-jersey-10.txt)).

## Name and logo

The name "ze_llion" and its logo are not licensed to anyone. A modified version must use its own name and logo.

## Forks

You may fork and run the code under the AGPL. Before you publish a fork or run it for others, replace everything
listed under "What is art and sound" with your own.

To ask for permission, open an issue on GitHub.
