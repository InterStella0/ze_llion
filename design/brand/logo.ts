// All rights reserved, not under the AGPL: see ASSETS.md.
import { nameInk, type Frame } from "../../src/web/pixel/frame";
import { FONTS, drawText, measure } from "../../src/web/pixel/font";

/** ze_llion's logo: "ZE", the start of the name as the title screen has it, in Jersey 10 and the name's pale-to-gold. */
export const LOGO = "ZE";

/** The logo in the middle of `frame`, over midnight water, glowing as the title does where `glow` is set. */
export function drawLogo(frame: Frame, glow: boolean) {
  const font = FONTS.large;
  frame.color.fill(2);
  frame.emit = glow ? 110 : 0;
  const tall = font.height;
  const [wide, left] = [measure(font, LOGO), Math.floor((frame.width - measure(font, LOGO)) / 2)];
  drawText(frame, font, LOGO, left, Math.floor((frame.height - tall) / 2), nameInk(left, wide));
  frame.emit = 0;
}
