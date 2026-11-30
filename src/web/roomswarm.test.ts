import { expect, test } from "bun:test";
import type { SwarmView } from "../shared/room";
import { RoomSwarm } from "./roomswarm";

const prompt = { id: "food/dessert", text: "Name a dessert", pack: "Food" };
const view = (changes: Partial<SwarmView>): SwarmView => ({
  prompt, round: 0, rounds: 10, order: [0, 1], phase: "typing", left: 30, showing: null, mine: [], again: null,
  divers: [{ id: 0, depth: 0, lamps: [], points: 0, count: 0, scored: null }, { id: 1, depth: 550, lamps: [{ depth: 550, lit: true }], points: 50, count: 0, scored: null }],
  ...changes,
});

test("while the air lasts the swarm is asked, with the air counted from when it was sent", () => {
  const swarm = new RoomSwarm();
  const game = swarm.update(view({}), 10, 14, 0);
  expect(game).toMatchObject({ phase: "ask", round: 0, air: 26, depth: 0 });
  expect(game.prompts).toHaveLength(10);
  // The playback is no question: there is no air, and the depth is that of the diver on screen.
  expect(swarm.update(view({ phase: "playback", showing: 1, left: 2 }), 20, 21, 1)).toMatchObject({ phase: "verdict", air: 0, depth: 550 });
});

test("each answer of the player's is heard once: a right one counted, a wrong one or one given again said briefly (timed from the prompt's first frame)", () => {
  const swarm = new RoomSwarm();
  swarm.update(view({ mine: [{ text: "cake", answer: "Cake" }] }), 0, 1, 0);
  expect(swarm.fresh).toEqual({ right: 1, wrong: 0 });
  let game = swarm.update(view({ mine: [{ text: "cake", answer: "Cake" }, { text: "flan", answer: null }] }), 0, 2, 0);
  expect(swarm.fresh).toEqual({ right: 0, wrong: 1 });
  expect(game.rejected).toEqual({ text: "flan", at: 1 });
  expect(swarm.repeated).toBe(false);
  game = swarm.update(view({ mine: [{ text: "cake", answer: "Cake" }, { text: "flan", answer: null }], again: { text: "Cake", count: 1 } }), 0, 3, 0);
  expect(swarm.fresh).toEqual({ right: 0, wrong: 0 });
  expect(game.rejected).toEqual({ text: "Cake", at: 2 });
  expect(swarm.repeated).toBe(true);
  // The next prompt starts with no answers, and its first is news again.
  swarm.update(view({ round: 1, mine: [{ text: "pie", answer: "Pie" }] }), 0, 4, 0);
  expect(swarm.fresh).toEqual({ right: 1, wrong: 0 });
});
