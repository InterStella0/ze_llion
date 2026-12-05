// Sounds of the map ze_mars_escape, not ze_llion's own and not covered by its licence: see ASSETS.md.
import page from "./mars/sfx_off2.mp3";
import termination from "./mars/vox_premature_mission_termination.mp3";
import zero from "./mars/countdown_0.mp3";
import one from "./mars/countdown_1.mp3";
import two from "./mars/countdown_2.mp3";
import three from "./mars/countdown_3.mp3";
import four from "./mars/countdown_4.mp3";
import five from "./mars/countdown_5.mp3";
import explosion from "./mars/explode_6.mp3";

/**
 * The map's nuke, as the map plays it: the loudspeakers click on, the announcer calls a premature mission termination
 * and counts down from five, and the base goes up. Each is the URL of its file.
 */
export const MARS_NUKE = { page, termination, count: [five, four, three, two, one, zero], explosion };
