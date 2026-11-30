import { SWARM_STEP, playbackSeconds, type Scored, type SwarmView } from "../shared/room";
import { createGame, type Game } from "./state";

/**
 * A swarm of a room, as a `Game` that the words and the sound already know how to show: the prompt and the air while
 * everyone answers ("ask"), then each diver's answers played back ("verdict", with no result of its own). The depth and
 * lamps are those of the diver in focus. The scene draws every diver from the room itself.
 */
export class RoomSwarm {
  game: Game = createGame();
  /** Which part of the swarm is on screen ("round:phase:diver"), and since when, in seconds. */
  private shown = "";
  private since = 0;
  private agains = 0;
  /** How many of the player's answers to the prompt have been heard, so that each new one is heard once. */
  private heard = 0;
  /** The player's answers to the prompt that have come back right, and wrong, since the last frame. */
  fresh = { right: 0, wrong: 0 };
  /** Whether the answer last said briefly was one given again, not a wrong one. */
  repeated = false;
  /**
   * How the playback of the diver showing stands: their scored answers, how many of them are out, and whether the
   * camera has come to them; null while the air lasts. `rung` holds the answers that have come out since the last frame.
   */
  played: { scored: Scored[]; out: number; started: boolean } | null = null;
  rung: Scored[] = [];
  private playing = "";
  /** Whether the air of the prompt has just run out on this screen; and the round it last ran out in. */
  ranOut = false;
  private outRound = -1;

  reset() {
    this.game = createGame();
    this.shown = "";
    this.agains = 0;
    this.heard = 0;
    this.outRound = -1;
  }

  /** `sent` is when the server sent `swarm`, in seconds like `now`; `focus` is the diver the camera is on. */
  update(swarm: SwarmView, sent: number, now: number, focus: number): Game {
    const game = this.game;
    const typing = swarm.phase === "typing";
    const part = `${swarm.round}:${swarm.phase}:${swarm.showing ?? ""}`;
    if (part !== this.shown) {
      this.shown = part;
      this.since = now;
    }
    // A new prompt starts with no answers.
    if (swarm.mine.length < this.heard) this.heard = 0;
    game.phase = typing ? "ask" : "verdict";
    game.phaseTime = now - this.since;
    game.prompts = Array.from({ length: swarm.rounds }, () => swarm.prompt);
    game.round = swarm.round;
    game.air = typing ? Math.max(0, swarm.left - (now - sent)) : 0;
    this.ranOut = typing && game.air <= 0 && this.outRound !== swarm.round;
    if (this.ranOut) this.outRound = swarm.round;
    game.judging = null;
    game.result = null;
    // A wrong answer is said briefly, as in a dive; so is one given again, which counts for nothing.
    const fresh = swarm.mine.slice(this.heard);
    this.heard = swarm.mine.length;
    this.fresh = { right: fresh.filter((one) => one.answer !== null).length, wrong: fresh.filter((one) => one.answer === null).length };
    const wrong = fresh.findLast((one) => one.answer === null);
    if (wrong) {
      game.rejected = { text: wrong.text, at: game.phaseTime };
      this.repeated = false;
    }
    if (swarm.again && swarm.again.count !== this.agains) {
      game.rejected = { text: swarm.again.text, at: game.phaseTime };
      this.repeated = true;
    }
    this.agains = swarm.again?.count ?? 0;
    if (!typing) game.rejected = null;
    this.play(swarm, sent, now, part);
    const diver = swarm.divers.find((one) => one.id === focus) ?? { depth: 0, lamps: [] };
    game.depth = diver.depth;
    game.lamps = diver.lamps;
    return game;
  }

  /** The playback is timed by the server's `left`, so every screen plays the same answer at the same moment. */
  private play(swarm: SwarmView, sent: number, now: number, part: string) {
    const was = this.played?.out ?? 0;
    const scored = swarm.divers.find((one) => one.id === swarm.showing)?.scored;
    if (swarm.phase !== "playback" || !scored) {
      this.played = null;
      this.rung = [];
      return;
    }
    const elapsed = playbackSeconds(scored.length, swarm.lead) - Math.max(0, swarm.left - (now - sent));
    const out = elapsed < swarm.lead ? 0 : Math.min(scored.length, Math.floor((elapsed - swarm.lead) / SWARM_STEP) + 1);
    // A new diver's playback starts from none out.
    const before = part === this.playing ? was : 0;
    this.playing = part;
    this.rung = scored.slice(before, out);
    this.played = { scored, out, started: elapsed >= swarm.lead };
  }
}
