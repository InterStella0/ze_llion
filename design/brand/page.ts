import { Display, Frame, type Light } from "../../src/web/pixel/frame";
import { drawBackground, drawBanner, drawCover } from "./discord";
import { drawOg } from "./og";

/** Each image's frame and how many times larger it is drawn: the link preview is 1200 by 630, Discord's art 1024 by 576, the bot's banner 680 by 240. */
const IMAGES: Record<string, { width: number; height: number; scale: number; draw: (frame: Frame) => Light[] }> = {
  og: { width: 240, height: 126, scale: 5, draw: drawOg },
  cover: { width: 256, height: 144, scale: 4, draw: drawCover },
  background: { width: 256, height: 144, scale: 4, draw: drawBackground },
  banner: { width: 170, height: 60, scale: 4, draw: drawBanner },
};
const image = IMAGES[location.search.slice(1) || "og"]!;

// Sized by hand: `Display.fit` would size it to the window the screenshot is taken in.
const [pixels, glow] = [...document.querySelectorAll("canvas")] as [HTMLCanvasElement, HTMLCanvasElement];
const frame = new Frame();
const display = new Display(pixels, glow);
frame.resize(image.width, image.height);
display.scale = image.scale;
display.size(image.width, image.height, image.scale);
display.present(frame, image.draw(frame));
