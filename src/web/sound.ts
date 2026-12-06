// All rights reserved, not under the AGPL: see ASSETS.md.
import { DARK_AT, OFF_AT, type Glitch } from "./pixel/glitch";
import type { Scene } from "./pixel/scene";
import { todaysTheme, type Theme } from "./pixel/themes";
import { renderButton, type Button } from "./buttons";
import { selection } from "./pixel/ui";
import { MARS_NUKE } from "./sounds/mars";
import { ROUND_WIN } from "./sounds/announcer";
import { DRY_FIRE } from "./sounds/cs2";
import { AMBIENCE_RATE, ambience, renderBank, type Bank, type Panel, type Signal, type Surface } from "./sfx";
import { TIERS } from "../shared/types";
import { humansWon, SLAIN_FROM, type Game, type Phase } from "./state";

/**
 * The game's sound. Almost everything heard is a sample from the bank (sfx.ts), rendered once the audio starts; the
 * few sounds made live here are the round's own placeholders (gunfire's lasers, the horn, the radio and the like), the
 * base's air, and what a chaos round's failing set does to the music.
 */

/** The sliders of the settings, each from 0 to 1: everything, then the three buses under it. */
export const LEVELS = ["master", "music", "effects", "ambient"] as const;
export type Level = (typeof LEVELS)[number];
type Bus = Exclude<Level, "master">;

const SAVED = "ze_llion.soundLevels";

function savedLevels(): Record<Level, number> {
  const levels: Record<Level, number> = { master: 0.5, music: 1, effects: 1, ambient: 1 };
  try {
    Object.assign(levels, JSON.parse(localStorage.getItem(SAVED) ?? "{}"));
  } catch {}
  return levels;
}

/**
 * Everything the audio is wired with, made on the player's first key, click or tap (a browser lets a page make no
 * sound before one):
 * - a bus for each level, all into the master's, which goes through a limiter so that a pile of sounds does not clip;
 * - the music's chain: the ambience into `score` (low while a round is on), then `tone`, the failing set's dull filter;
 * - the base's air: rumbling vents and the machines' hum, out of tune with each other;
 * - the bunker door's grinding, and the chaos round's set: its noise and its static, both loops of the bank.
 */
class Rig {
  readonly context = new AudioContext();
  readonly bus: Record<Level, GainNode>;
  readonly bank: Bank;
  /** A second of white noise, for every noise made live. */
  readonly noise: AudioBuffer;
  readonly music: GainNode;
  readonly score: GainNode;
  readonly tone: BiquadFilterNode;
  readonly station: GainNode;
  readonly grind: GainNode;
  readonly deck: GainNode;
  readonly snow: GainNode;
  /** How far and how fast the failing tape pulls the music's pitch about. */
  readonly warble: { depth: GainNode; rate: OscillatorNode };

  constructor() {
    const c = this.context;
    this.bank = renderBank(c.sampleRate);
    const master = new GainNode(c);
    master.connect(new DynamicsCompressorNode(c, { threshold: -5, knee: 4, ratio: 16, attack: 0.003, release: 0.2 })).connect(c.destination);
    this.bus = { master } as Record<Level, GainNode>;
    for (const name of LEVELS) if (name !== "master") (this.bus[name] = new GainNode(c)).connect(master);

    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    this.noise.getChannelData(0).forEach((_, i, data) => (data[i] = Math.random() * 2 - 1));

    // The ambience is the game's music, as a zombie mod's plays under every map. A ZE map's round mostly has no score,
    // so `score` brings it down under the round's own sounds while one is on.
    this.music = new GainNode(c);
    this.score = new GainNode(c);
    this.tone = new BiquadFilterNode(c, { type: "lowpass", frequency: 20000, Q: 0.5 });
    this.music.connect(this.score).connect(this.tone).connect(this.bus.music);

    // A map's base: its air handling, a low rumble of moving air and the hum of its machines, a little out of tune.
    this.station = new GainNode(c, { gain: 0 });
    this.station.connect(this.bus.ambient);
    this.looped(this.noise, this.station, { type: "lowpass", frequency: 220 });
    const machines = new GainNode(c, { gain: 0.5 });
    machines.connect(this.station);
    const smooth = new BiquadFilterNode(c, { type: "lowpass", frequency: 400 });
    smooth.connect(machines);
    for (const [frequency, share] of [[59, 0.5], [118.6, 0.35], [121, 0.2]] as const) {
      const hum = new OscillatorNode(c, { type: "triangle", frequency });
      hum.connect(new GainNode(c, { gain: share })).connect(smooth);
      hum.start();
    }

    // The bunker's floor door grinding shut.
    this.grind = this.looped(this.noise, this.bus.effects, { type: "bandpass", frequency: 170, Q: 3 }, 0);
    this.deck = this.looped(this.buffer(this.bank.deck), this.bus.ambient, null, 0);
    this.snow = this.looped(this.buffer(this.bank.snow), this.bus.effects, null, 0);

    // One wobble for both wow and flutter: slow and shallow as the tape starts to go, fast and deep at its worst.
    const rate = new OscillatorNode(c, { frequency: 0.5 });
    const depth = new GainNode(c, { gain: 0 });
    rate.connect(depth);
    rate.start();
    this.warble = { depth, rate };
  }

  /** `samples` as the audio's buffer, at the audio's rate. */
  buffer(samples: Float32Array, rate = this.context.sampleRate): AudioBuffer {
    const buffer = this.context.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    return buffer;
  }

  /** `buffer` played round and round, filtered as `shape` says (if at all), into `to` at `gain`. Returns its gain. */
  private looped(buffer: AudioBuffer, to: AudioNode, shape: BiquadFilterOptions | null, gain = 1): GainNode {
    const c = this.context;
    const source = new AudioBufferSourceNode(c, { buffer, loop: true });
    const level = new GainNode(c, { gain });
    (shape ? source.connect(new BiquadFilterNode(c, shape)) : source).connect(level).connect(to);
    source.start(0, Math.random() * buffer.duration);
    return level;
  }

  /** `param` eased towards `value`, about two thirds of the way there after `time` seconds. */
  ease(param: AudioParam, value: number, time = 0.25) {
    param.setTargetAtTime(value, this.context.currentTime, time);
  }
}

/** What the sound heard of the game last frame: each sound is set off by a change from it. */
type Heard = {
  phase: Phase;
  guesses: number;
  typed: string;
  /** The letters selected in the line of typing that has the focus, as "from:to"; "" if none are. */
  selected: string;
  /** The prompt of a room's round or a swarm, counted from 0; 0 otherwise. */
  round: number;
  rejected: Game["rejected"];
  results: number;
  lit: number;
  /** In a single player's swarm: right answers to the prompt so far, whether its air is out, and how many were played back. */
  right: number;
  spent: boolean;
  played: number;
  /** A chaos round's set: its faults and losses of signal so far, whether it is off, the letters typed, the eyes. */
  faults: number;
  losses: number;
  off: boolean;
  letters: number;
  scared: boolean;
};

const UNHEARD: Heard = { phase: "title", guesses: 0, typed: "", selected: "", round: 0, rejected: null, results: 0, lit: 0, right: 0, spent: false, played: 0, faults: 0, losses: 0, off: false, letters: 0, scared: false };

/** The game's ears: each frame it reads the game and the scene and plays what changed in them, and changes neither. */
export class Sound {
  levels = savedLevels();
  private rig?: Rig;
  private heard: Heard = { ...UNHEARD };
  /** A map's round as last heard (see `Scene.noise`), and the chat lines already heard over the radio. */
  private noise: Scene["noise"] | null = null;
  private radioed = new WeakSet<object>();
  /** In the audio clock's seconds: the last shot, radio call, footsteps, zombie's step, scream and loss of signal. */
  private shotTime = -Infinity;
  private radioTime = -Infinity;
  private stepTime = -Infinity;
  private selectTime = -Infinity;
  private hoverTime = -Infinity;
  private shuffleTime = -Infinity;
  private screamTime = -Infinity;
  private droppedTime = -Infinity;
  /** In the audio clock's seconds: when another human around the player runs dry (see `dry`). */
  private dryTime = 0;
  /** Shots fired since the last reload. */
  private magazine = 0;
  /** The base's countdown to the nuke while it is under way (see `nuke`): what is still to be heard of it. */
  private nuking: { sources: AudioBufferSourceNode[]; at: number } | null = null;
  /** In a chaos round's drop, the second of it at which the klaxon blares next. */
  private klaxon = 0;
  /** In the audio clock's seconds: when the last trigger's beeps end. */
  private pressed = -Infinity;
  /** Each bank sound as the audio's buffer once played, and the variant last taken of each. */
  private buffers = new WeakMap<Float32Array, AudioBuffer>();
  private taken = new Map<string, number>();
  /** Sound files (a map's own, see sounds/), decoded, by URL. */
  private files = new Map<string, AudioBuffer>();
  /** The map's buttons (buttons.ts), each rendered the first time it is pressed, and the one pressed last of each kind. */
  private buttons = new Map<Button, AudioBuffer>();
  private lastButton = new Map<string, Button>();
  /** The round whose prompt was last pressed in (see `update`). */
  private asked = -1;
  /** The map being played, as last heard. */
  private theme: Theme | null = null;

  constructor() {
    for (const gesture of ["keydown", "mousedown", "touchend"]) addEventListener(gesture, this.wake);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) void this.rig?.context.suspend();
      else void this.rig?.context.resume();
    });
  }

  setLevel(name: Level, value: number) {
    this.levels = { ...this.levels, [name]: value };
    try {
      localStorage.setItem(SAVED, JSON.stringify(this.levels));
    } catch {}
    this.mix();
  }

  /** Something that can be pressed lit, by the pointer or the keys: a lighter detent than a slider's. */
  hover() {
    const clock = this.rig?.context.currentTime ?? 0;
    if (!this.playing || clock - this.hoverTime < 0.04) return;
    this.hoverTime = clock;
    this.play("notch", 0.16, 1.5 + 0.08 * Math.random());
  }

  /** Something pressed, by the pointer or the keys: the detent pushed home, lower and firmer than a hover's. */
  press() {
    this.play("notch", 0.38, 0.85 + 0.06 * Math.random());
  }

  /** A slider moved a step. */
  tick() {
    this.play("notch", 0.4);
  }

  /** A pack file written: taken, or not a pack. */
  written(pack: boolean) {
    if (pack) this.accepted(TIERS.rare);
    else this.button("denied", 0.4);
  }

  /** The host changed the room's settings and everyone stood down. */
  reset() {
    this.button("blip", 0.3, 1.2);
    this.button("blip", 0.3, 0.9, 0.12);
  }

  /** The room's host called on the players who are not ready. */
  call() {
    this.button("alarm", 0.32);
  }

  /** A player readied up in the room, or stood down. */
  lantern(lit: boolean) {
    this.button(lit ? "ready" : "unready", 0.35);
  }

  /** A right answer in a swarm, heard at once, keeping its tier's beeps for when it is played back. */
  noted() {
    this.button("blip", 0.22, 1.5);
  }

  /** The air is out, as a gun out of bullets: its trigger pulled on an empty magazine, and pulled again. */
  empty() {
    const buffer = this.playing ? this.files.get(DRY_FIRE) : undefined;
    if (!buffer) return;
    this.sample(buffer, 0.8);
    this.sample(buffer, 0.7, 0.97, 0.24);
  }

  /** A right answer played back in a swarm (or the end's rarest unveiled): its tier's beeps. */
  chime(rarity: number) {
    this.accepted(rarity, 0.32);
  }

  /** A guess sent: each presses one of the map's triggers. A single player's are heard from `Game.guesses`. */
  trigger() {
    const buffer = this.button("trigger", 0.4);
    if (buffer) this.pressed = this.rig!.context.currentTime + buffer.duration;
  }

  /** A heart gained in the room: two blips going up. */
  heart() {
    this.button("blip", 0.3, 1.5, 0.3);
    this.button("blip", 0.3, 2, 0.42);
  }

  /** The announcer calls the round's winner, as the end screen's title saying so shows: "Humans win", "Zombies win". */
  won(side: "humans" | "zombies") {
    const buffer = this.playing ? this.files.get(ROUND_WIN[side]) : undefined;
    if (buffer) this.sample(buffer, 0.7);
  }

  /**
   * Whether sounds can be heard now. A suspended context's clock does not move, so sounds made while it is would all
   * start together once it resumed: it is suspended while the page is hidden, and before the browser lets it start.
   */
  private get playing() {
    return this.rig?.context.state === "running";
  }

  /** Each bus at its slider's level squared, as loudness is heard in ratios. */
  private mix() {
    const { rig, levels } = this;
    if (rig) for (const name of LEVELS) rig.ease(rig.bus[name].gain, levels[name] ** 2, 0.03);
  }

  private wake = () => {
    const rig = (this.rig ??= this.start());
    if (rig.context.state !== "running") void rig.context.resume();
  };

  /** The rig made, its levels set, the map's sound files fetched and the music started. */
  private start(): Rig {
    const rig = (this.rig = new Rig());
    this.mix();
    void this.load([MARS_NUKE.page, MARS_NUKE.termination, ...MARS_NUKE.count, MARS_NUKE.explosion, ROUND_WIN.humans, ROUND_WIN.zombies, DRY_FIRE]);
    // The ambience takes a few hundred milliseconds to render: not while the key that woke the sound is handled.
    setTimeout(() => this.music(), 50);
    return rig;
  }

  /** The ambience, played round and round from when it is ready, fading in. A chaos round's tape pulls its pitch about. */
  private music() {
    const rig = this.rig!;
    const source = new AudioBufferSourceNode(rig.context, { buffer: rig.buffer(ambience(), AMBIENCE_RATE), loop: true });
    rig.warble.depth.connect(source.detune);
    const fade = new GainNode(rig.context, { gain: 0 });
    rig.ease(fade.gain, 0.55, 1.5);
    source.connect(fade).connect(rig.music);
    source.start();
  }

  /** Each frame, once the scene is drawn: what changed in the game is heard. */
  update(game: Game, scene: Scene, glitch?: Glitch) {
    const { rig } = this;
    if (rig?.context.state !== "running") return;
    // The map's base is heard, and the round's own sounds (see `fight`). The menu and the end have the ambience to
    // themselves; in a round it is low, under the base's hum.
    const round = game.phase !== "title" && game.phase !== "done";
    const theme = (this.theme = scene.theme ?? todaysTheme());
    rig.ease(rig.score.gain, round ? 0.4 : 1);
    rig.ease(rig.station.gain, round ? 0.16 : 0.07);
    this.fight(game, scene);
    this.nuke(game);

    const was = this.heard;
    const swarm = game.swarm;
    const selected = selection(document.activeElement);
    const now: Heard = {
      ...was,
      phase: game.phase,
      guesses: game.guesses,
      typed: game.input,
      selected: selected ? selected.join(":") : "",
      round: scene.turn || swarm ? game.round : 0,
      rejected: game.rejected,
      results: game.results.length,
      lit: scene.lit,
      right: swarm?.mine.filter((one) => one.answer !== null).length ?? 0,
      spent: !!swarm && game.phase === "ask" && game.air <= 0,
      played: swarm?.played?.out ?? 0,
    };
    this.heard = now;

    if (now.guesses > was.guesses) this.trigger();
    if (now.typed !== was.typed) this.play(this.pick(rig.bank.keys, "key"), 0.25, 0.92 + 0.16 * Math.random());
    // Letters selected, or the selection grown or shrunk: a slider's detent, higher the more is taken. A drag across
    // the line moves it every frame, so one in 0.05 s is heard.
    else if (selected && now.selected !== was.selected && rig.context.currentTime - this.selectTime >= 0.05) {
      this.selectTime = rig.context.currentTime;
      this.play("notch", 0.22, 1.2 + Math.min(0.6, 0.03 * (selected[1] - selected[0])));
    }
    // Each prompt comes up as one of the map's buttons is pressed: a round's first, each after a verdict alone, and in
    // a room or a swarm each as the round moves on. In a chaos round the button is doubled out of tune. A swarm's
    // prompt ends as its trigger is lit, whose beeps say so already; a button over them would only clash.
    // A room's phase and round come from the server and may change a frame apart: each prompt is pressed once.
    const first = now.phase === "ask" && (was.phase === "title" || was.phase === "drop");
    const next = ((now.phase === "ask" && was.phase === "verdict") || now.round > was.round) && game.round !== this.asked;
    if (first || next) this.asked = game.round;
    if (first || (next && now.lit <= was.lit)) {
      const pressed = this.mapButton(theme.buttons.pressed, "pressed", 0.55);
      if (pressed && game.chaos) this.sample(pressed, 0.4, 1.06);
    }
    if (now.rejected && now.rejected !== was.rejected) this.denied();
    // Alone in a swarm, a player hears it as a room's players do (see `MultiplayerPanel.game`).
    if (now.right > was.right) this.noted();
    if (now.spent && !was.spent) this.empty();
    for (const one of swarm?.played?.scored.slice(Math.max(was.played, now.played - 2), now.played) ?? []) this.chime(one.rarity);
    // A wrong result only comes once the air is out. A swarm's prompt always ends so, and was heard above.
    if (now.results > was.results && !game.results.at(-1)!.correct && !swarm) this.empty();
    // A swarm's trigger holds all its answers' points, which can pass the rarest tier's.
    if (now.lit > was.lit) this.accepted(Math.min(TIERS.gem, game.results.findLast((result) => result.correct)?.rarity ?? 0));
    this.dry(scene.alarm);
    if (glitch) this.failing(game, glitch, was, now);
  }

  /**
   * A chaos round, as if on a set that is failing: the tape's noise and its wobble on the music grow with the glitch,
   * each fault crackles, a loss of signal stutters out into static, and once the round is lost the set is switched off,
   * the last words are typed out, and for some the eyes come. `now` takes what was heard of the set this frame.
   */
  private failing(game: Game, glitch: Glitch, was: Heard, now: Heard) {
    const rig = this.rig!;
    const clock = rig.context.currentTime;
    // Once a lost round's screen has gone dark, nothing is left of the set, nor of the music.
    const dark = glitch.lostFor >= DARK_AT;
    const level = dark ? 0 : glitch.level;
    rig.ease(rig.deck.gain, level > 0 ? 0.05 + 0.12 * level : 0, 0.1);
    rig.ease(rig.snow.gain, glitch.lost > 0 ? 0.22 : 0, 0.03);
    rig.ease(rig.warble.depth.gain, 55 * level, 0.1);
    rig.ease(rig.warble.rate.frequency, 0.5 + 6 * level, 0.1);
    rig.ease(rig.tone.frequency, level > 0 ? 7000 - 5500 * level : 20000, 0.1);
    rig.ease(rig.music.gain, dark ? 0 : glitch.lost > 0 ? 0.1 : 1, 0.05);

    Object.assign(now, { faults: glitch.count, losses: glitch.losses, off: glitch.lostFor >= OFF_AT, letters: glitch.typed, scared: glitch.scared });
    if (now.faults > was.faults) this.play(this.pick(rig.bank.faults, "fault"), 0.2 + 0.3 * level, 0.8 + 0.45 * Math.random());
    // A loss of signal is harsh, so it is heard at most every 30 seconds.
    if (now.losses > was.losses && clock - this.droppedTime >= 30) {
      this.droppedTime = clock;
      this.play("dropout", 0.45);
    }
    // The klaxon blares while the drop holds the player.
    if (game.chaos && game.phase === "drop") {
      if (game.phaseTime < 2.4 && game.phaseTime >= this.klaxon) {
        this.klaxon = game.phaseTime + 0.6;
        this.play("klaxon", 0.3);
      }
    } else this.klaxon = 0;
    if (now.off && !was.off) this.play("poweroff", 0.5);
    if (now.letters > was.letters) this.play(this.pick(rig.bank.letters, "letter"), 0.2, 0.95 + 0.1 * Math.random());
    // Unlike a loss of signal, the eyes are never held back.
    if (now.scared && !was.scared) this.play("scare", 0.6);
  }

  /**
   * A round on a map, as a ZE round sounds: footsteps, gunfire and reloads, zombies shot dead, humans turning with a
   * scream, the radio, a horn as a gate is set off, and the bunker's door grinding shut. Every sound here is a placeholder.
   */
  private fight(game: Game, scene: Scene) {
    const rig = this.rig!;
    const now = rig.context.currentTime;
    const noise = scene.noise;
    const was = this.noise ?? noise;
    this.noise = { ...noise };

    // A few of each at most in one frame: past that it is only louder, not more.
    const times = (key: "steps" | "shuffles" | "shots" | "lasers" | "kills" | "infections" | "gates") => Math.min(3, Math.max(0, noise[key] - was[key]));
    // Running, feet come down faster than they can be told apart: one in 0.1 s is heard.
    if (times("steps") && now - this.stepTime >= 0.1) {
      this.stepTime = now;
      this.footstep(noise.ground, Math.random());
    }
    if (times("shuffles") && now - this.shuffleTime >= 0.12) {
      this.shuffleTime = now;
      this.shamble(noise.rot, noise.walkers);
    }
    const shots = times("shots") + times("lasers");
    for (let i = times("shots"); i > 0; i--) this.gunshot(0.55 / Math.sqrt(shots), Math.random() * 0.03);
    for (let i = times("lasers"); i > 0; i--) this.laser();
    if (shots) {
      this.shotTime = now;
      this.magazine += shots;
    }
    // Once the shooting stops after a burst, the guns are reloaded.
    if (this.magazine >= 6 && now - this.shotTime > 0.7) {
      this.magazine = 0;
      this.reload();
    }
    if (times("kills")) this.splat();
    // As the zombies overrun the humans many turn at once: a scream at most every 0.3 s, the rest lost in them.
    if (times("infections") && now - this.screamTime >= 0.3) {
      this.screamTime = now;
      this.scream();
    }
    if (times("gates")) this.horn();

    rig.ease(rig.grind.gain, noise.door > 0 && noise.door < 1 ? 0.22 : 0, 0.05);
    if (noise.door >= 1 && was.door < 1) {
      this.voice({ shape: "triangle", from: 95, to: 32, level: 0.5, seconds: 0.9 });
      this.rush({ shape: "lowpass", frequency: 500, level: 0.4, seconds: 0.25 });
    }

    // The radio: a call for each line said in the chat, the map's (the console's) in its own two tones. A flood of
    // lines (a Solo's) is heard as a few calls.
    for (const line of game.chat) {
      if (line.wait > 0 || this.radioed.has(line)) continue;
      this.radioed.add(line);
      if (now - this.radioTime < 0.25 || line.age > 0.5) continue;
      this.radioTime = now;
      this.radio(line.name === null);
    }
  }

  /** One human's foot down on the floor they are on, with now and then another's just after it. `share` varies how hard it lands. */
  private footstep(ground: Surface, share: number) {
    const level = 0.32 + 0.12 * share;
    this.sample(this.pick(this.rig!.bank.steps[ground], "step"), level, 0.95 + 0.1 * Math.random());
    if (Math.random() < 0.4) this.sample(this.pick(this.rig!.bank.steps[ground], "step"), level * 0.45, 0.93 + 0.12 * Math.random(), 0.06 + Math.random() * 0.06);
  }

  /** The foremost zombie's foot down on the floor it is on: the same floor's step, heavier and lower, and dragged; louder the more of them are walking. */
  private shamble(ground: Surface, walkers: number) {
    const level = Math.min(0.6, 0.3 * Math.sqrt(walkers));
    this.sample(this.pick(this.rig!.bank.steps[ground], "rot"), level, 0.68 + 0.08 * Math.random());
    this.rush({ shape: "bandpass", frequency: 1100, level: level * 0.12, seconds: 0.2, delay: 0.05 });
  }

  private gunshot(level: number, delay: number) {
    this.sample(this.pick(this.rig!.bank.gun, "gun"), level, 0.94 + 0.12 * Math.random(), delay);
  }

  /** A Leader's laser. */
  private laser() {
    this.voice({ shape: "square", from: 1900, to: 380, level: 0.035, seconds: 0.14, attack: 0.002 });
    this.voice({ shape: "sine", from: 950, to: 190, level: 0.06, seconds: 0.18, attack: 0.002 });
  }

  /** A zombie shot dead. */
  private splat() {
    this.rush({ shape: "lowpass", frequency: 600, level: 0.3, seconds: 0.18 });
    this.voice({ shape: "sawtooth", from: 190, to: 55, level: 0.07, seconds: 0.35 });
    this.voice({ shape: "triangle", from: 120, to: 40, level: 0.3, seconds: 0.3 });
  }

  /** A gate set off: a low horn, as a ZE map sounds when its doors start to move. */
  private horn() {
    for (const [frequency, level] of [[73.4, 0.2], [73.8, 0.2], [146.8, 0.1]] as const) {
      this.voice({ shape: "sawtooth", from: frequency, to: frequency * 0.99, level: level * 0.4, seconds: 3.6, attack: 0.25 });
      this.voice({ shape: "triangle", from: frequency, to: frequency * 0.99, level, seconds: 3.6, attack: 0.25 });
    }
  }

  /** A radio call: a squelch and a beep; the map's has two. */
  private radio(console: boolean) {
    this.rush({ shape: "bandpass", frequency: 2400, level: 0.12, seconds: 0.08 });
    this.voice({ shape: "square", from: 1450, to: 1450, level: 0.025, seconds: 0.07, attack: 0.002, delay: 0.04 });
    if (console) this.voice({ shape: "square", from: 1930, to: 1930, level: 0.025, seconds: 0.07, attack: 0.002, delay: 0.13 });
    this.rush({ shape: "bandpass", frequency: 2000, level: 0.06, seconds: 0.06, delay: console ? 0.22 : 0.13 });
  }

  /** A human infected, turning into a zombie: each a little higher or lower than the last. */
  private scream() {
    this.sample(this.pick(this.rig!.bank.scream, "scream"), 0.45, 0.94 + 0.12 * Math.random());
  }

  /**
   * As the air runs low (`alarm`, 0 to 1), the humans around the player run out of bullets: here and there, near and
   * far, a trigger is pulled on an empty magazine (now and then twice), and mostly the gun is reloaded after it. Rare
   * at first, then more and more often until the air is out, when the player's own gun clicks empty (`empty`).
   */
  private dry(alarm: number) {
    const now = this.rig!.context.currentTime;
    const buffer = this.files.get(DRY_FIRE);
    if (alarm <= 0.05 || !buffer) {
      this.dryTime = now + 0.3 + Math.random() * 0.5;
      return;
    }
    if (now < this.dryTime) return;
    // Every 1.6 s or so at first, every 0.25 s at the end, never quite in step.
    this.dryTime = now + (1.6 - 1.35 * alarm) * (0.5 + Math.random());
    const near = Math.random();
    const level = 0.15 + 0.4 * near * (0.6 + 0.4 * alarm);
    this.sample(buffer, level, 0.93 + 0.14 * Math.random());
    if (Math.random() < 0.3) this.sample(buffer, level * 0.9, 0.93 + 0.14 * Math.random(), 0.2 + Math.random() * 0.1);
    if (Math.random() < 0.65) this.sample(this.pick([this.rig!.bank.reload], "reload"), level * 0.8, 0.97 + 0.06 * Math.random(), 0.35 + Math.random() * 0.35);
  }

  private reload() {
    this.sample(this.pick([this.rig!.bank.reload], "reload"), 0.35, 0.97 + 0.06 * Math.random());
  }

  /**
   * A round the humans won on a map ends with the base nuked, as the bunker's door shuts on the zombies, in the map's
   * own sounds (sounds/mars.ts): the loudspeakers click on, the announcer calls a premature mission termination and
   * counts down from five, a number a second, and at `SLAIN_FROM` seconds into the end it goes off. Joined late, only
   * what is still to come is heard; skipped to the end screen before it goes off, it is not heard at all.
   */
  private nuke(game: Game) {
    const now = this.rig!.context.currentTime;
    const due = game.phase === "ascent" && humansWon(game);
    if (due && !this.nuking) {
      const count = MARS_NUKE.count.map((url, i): [string, number, number] => [url, SLAIN_FROM - 0.5 - (5 - i), 0.6]);
      const plan: [string, number, number][] = [[MARS_NUKE.page, 0, 0.45], [MARS_NUKE.termination, 0.35, 0.6], ...count, [MARS_NUKE.explosion, SLAIN_FROM, 0.9]];
      const sources = plan.flatMap(([url, at, level]) => {
        const buffer = this.files.get(url);
        return buffer && at >= game.phaseTime ? [this.sample(buffer, level, 1, at - game.phaseTime)] : [];
      });
      this.nuking = { sources, at: now + SLAIN_FROM - game.phaseTime };
    }
    if (!due && this.nuking) {
      if (now < this.nuking.at) for (const source of this.nuking.sources) source.stop();
      this.nuking = null;
    }
  }

  /** Each sound file at `urls`, fetched and decoded into `files`; one that will not load is left out, and not heard. */
  private async load(urls: string[]) {
    const context = this.rig!.context;
    await Promise.all(
      urls.map(async (url) => {
        try {
          this.files.set(url, await context.decodeAudioData(await (await fetch(url)).arrayBuffer()));
        } catch {}
      }),
    );
  }

  /**
   * A wrong guess: the trigger cannot be pressed yet, and one of the map's refusing buttons says so. Heard once the
   * trigger's own beeps are done, as the verdict comes back sooner.
   */
  private denied() {
    if (this.rig && this.theme) this.mapButton(this.theme.buttons.denied, "denied", 0.5, Math.max(0, this.pressed - this.rig.context.currentTime - 0.02));
  }

  /** One of `names`, the map's buttons, never the one pressed last for `use` (if there is another). Returns what it played. */
  private mapButton(names: Button[], use: string, level: number, delay = 0): AudioBuffer | null {
    if (!this.playing || names.length === 0) return null;
    const last = this.lastButton.get(use);
    const choices = names.length > 1 ? names.filter((name) => name !== last) : names;
    const name = choices[Math.floor(Math.random() * choices.length)]!;
    this.lastButton.set(use, name);
    let buffer = this.buttons.get(name);
    if (!buffer) this.buttons.set(name, (buffer = this.rig!.buffer(renderButton(name, this.rig!.context.sampleRate))));
    this.sample(buffer, level, 1, delay);
    return buffer;
  }

  /** One of the panel's sounds (see `PANEL` in sfx.ts), once the sound is playing. Returns what it played. */
  private button(name: Panel, level: number, rate = 1, delay = 0): AudioBuffer | null {
    if (!this.playing) return null;
    const buffer = this.pick([this.rig!.bank[name]], name);
    this.sample(buffer, level, rate, delay);
    return buffer;
  }

  /** A trigger taken: one beep for each tier `rarity` reaches. */
  private accepted(rarity: number, level = 0.38) {
    if (!this.playing) return;
    const bank = this.rig!.bank;
    const tier = Math.max(0, Math.min(bank.accepted.length - 1, Math.round(rarity / 20)));
    this.sample(this.pick([bank.accepted[tier]!], `accepted${tier}`), level);
  }

  /** One of the bank's signals (see `SIGNALS` in sfx.ts), or a buffer already picked, once the sound is playing. */
  private play(sound: Signal | AudioBuffer, level: number, rate = 1) {
    if (!this.playing) return;
    this.sample(typeof sound === "string" ? this.pick([this.rig!.bank[sound]], sound) : sound, level, rate);
  }

  /** A variant of a sound in the bank, never the one taken last time for `use`. */
  private pick(variants: Float32Array[], use: string): AudioBuffer {
    const last = this.taken.get(use) ?? -1;
    const i = (last + 1 + Math.floor(Math.random() * (variants.length - 1))) % variants.length;
    this.taken.set(use, i);
    const samples = variants[i]!;
    let buffer = this.buffers.get(samples);
    if (!buffer) {
      buffer = this.rig!.buffer(samples);
      this.buffers.set(samples, buffer);
    }
    return buffer;
  }

  /** A sound from the bank, `rate` times as fast (and as high). */
  private sample(buffer: AudioBuffer, level: number, rate = 1, delay = 0) {
    const { context, bus } = this.rig!;
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate: rate });
    source.connect(new GainNode(context, { gain: level })).connect(bus.effects);
    source.start(context.currentTime + delay);
    return source;
  }

  /** A tone made live: `from` Hz gliding to `to`, swelling for `attack` seconds, then dying away by `seconds`. */
  private voice({ shape, from, to, level, seconds, attack = 0.005, delay = 0 }: { shape: OscillatorType; from: number; to: number; level: number; seconds: number; attack?: number; delay?: number }) {
    const { context, bus } = this.rig!;
    const at = context.currentTime + delay;
    const oscillator = new OscillatorNode(context, { type: shape, frequency: from });
    if (to !== from) oscillator.frequency.exponentialRampToValueAtTime(to, at + seconds);
    const envelope = new GainNode(context, { gain: 0 });
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(level, at + attack);
    // Down to a thousandth by its end: past a few time constants there is nothing left to hear.
    envelope.gain.setTargetAtTime(0, at + attack, Math.max(0.001, (seconds - attack) / 6.9));
    oscillator.connect(envelope).connect(bus.effects);
    oscillator.start(at);
    oscillator.stop(at + seconds);
  }

  /** A rush of noise made live, filtered as `shape` says, dying away by `seconds`. */
  private rush({ shape, frequency, level, seconds, delay = 0 }: { shape: BiquadFilterType; frequency: number; level: number; seconds: number; delay?: number }) {
    const { context, bus, noise } = this.rig!;
    const at = context.currentTime + delay;
    const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
    const envelope = new GainNode(context, { gain: level });
    envelope.gain.setTargetAtTime(0, at, seconds / 6.9);
    source.connect(new BiquadFilterNode(context, { type: shape, frequency })).connect(envelope).connect(bus.effects);
    source.start(at, Math.random() * noise.duration);
    source.stop(at + seconds);
  }
}
