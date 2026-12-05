// All rights reserved, not under the AGPL: see ASSETS.md.
import type { Frame } from "../../src/web/pixel/frame";
import { FONTS, drawText, measure } from "../../src/web/pixel/font";

/** ze_llion's logo: "ZE", the start of the name as the title screen has it, in Jersey 10 and the title's ambers. */
export const LOGO = "ZE";

/** The logo in the middle of `frame`, over midnight water, glowing as the title does where `glow` is set. */
export function drawLogo(frame: Frame, glow: boolean) {
  const font = FONTS.large;
  frame.color.fill(2);
  frame.emit = glow ? 110 : 0;
  const tall = font.height;
  drawText(frame, font, LOGO, Math.floor((frame.width - measure(font, LOGO)) / 2), Math.floor((frame.height - tall) / 2), (row) => (row < tall * 0.3 ? 16 : row < tall * 0.8 ? 15 : 14));
  frame.emit = 0;
}
