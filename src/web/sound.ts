// All rights reserved, not under the AGPL: see ASSETS.md.
import { SCARE, type CreatureKind } from "./pixel/creatures";
import { DARK_AT, OFF_AT, type Glitch } from "./pixel/glitch";
import type { Scene } from "./pixel/scene";
import { MARS_NUKE } from "./sounds/mars";
import { ROUND_WIN } from "./sounds/announcer";
import { DRY_FIRE } from "./sounds/cs2";
import { AMBIENCE_RATE, ambience, renderBank, type Bank, type Panel, type Surface } from "./sfx";
import { TIERS } from "../shared/types";
import { humansWon, SLAIN_FROM, type Game, type Phase } from "./state";

/** Each level runs from 0 to 1. */
export const LEVELS = ["master", "music", "effects", "ambient"] as const;
export type Level = (typeof LEVELS)[number];
type Kind = Exclude<Level, "master">;

const STORED = "ze_llion.soundLevels";
/** Browsers allow a page no sound until the player has pressed a key, clicked or tapped. */
const GESTURES = ["keydown", "mousedown", "touchend"];


type Rig = ReturnType<typeof build>;

function build() {
  const context = new AudioContext();
  const gains = Object.fromEntries(LEVELS.map((name) => [name, new GainNode(context)])) as Record<Level, GainNode>;
  // Many sounds at once at full master volume can clip; the limiter holds the peaks down.
  const limiter = new DynamicsCompressorNode(context, { threshold: -6, knee: 6, ratio: 20, attack: 0.002, release: 0.15 });
  for (const name of LEVELS) gains[name].connect(name === "master" ? limiter : gains.master);
  limiter.connect(context.destination);

  const hiss = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
  const samples = hiss.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const noise = (kind: Kind, type: BiquadFilterType, frequency: number) => {
    const source = new AudioBufferSourceNode(context, { buffer: hiss, loop: true });
    const filter = new BiquadFilterNode(context, { type, frequency, Q: 0.7 });
    const gain = new GainNode(context, { gain: 0 });
    source.connect(filter).connect(gain).connect(gains[kind]);
    source.start(0, Math.random() * 4);
    return { filter, gain };
  };

  const surface = noise("ambient", "lowpass", 500);
  const swell = new OscillatorNode(context, { frequency: 0.13 });
  swell.connect(new GainNode(context, { gain: 300 })).connect(surface.filter.frequency);
  swell.start();

  // On the music's home note; the two voices are 12 cents apart so they slowly beat.
  const drone = new GainNode(context, { gain: 0 });
  const muffle = new BiquadFilterNode(context, { type: "lowpass", frequency: 260 });
  muffle.connect(drone).connect(gains.ambient);
  for (const detune of [0, 12]) {
    const voice = new OscillatorNode(context, { type: "sawtooth", frequency: 55, detune });
    voice.connect(muffle);
    voice.start();
  }

  const deep = noise("ambient", "lowpass", 600);
  const rush = noise("effects", "bandpass", 600);

  const hum = new GainNode(context, { gain: 0 });
  hum.connect(gains.ambient);
  for (const [frequency, share] of [[60, 1], [120, 0.5], [180, 0.25]] as const) {
    const voice = new OscillatorNode(context, { frequency });
    voice.connect(new GainNode(context, { gain: share })).connect(hum);
    voice.start();
  }
  const tapeHiss = noise("ambient", "highpass", 4500);
  const wash = noise("effects", "bandpass", 1100);
  // A chaos dive's music runs through the tape.
  const tape = new BiquadFilterNode(context, { type: "lowpass", frequency: 20000 });
  const musicBus = new GainNode(context);
  // The ambience (see `ambience` in sfx.ts) is the game's music, as a zombie mod's plays under every map. A ZE map's
  // round mostly has no score: `score` brings it down under the round's own sounds while one is on.
  const score = new GainNode(context);
  musicBus.connect(score).connect(tape).connect(gains.music);

  // A map's base: its air handling, a low rumble of moving air and the hum of its machines, a little out of tune.
  const station = new GainNode(context, { gain: 0 });
  station.connect(gains.ambient);
  const vents = noise("ambient", "lowpass", 220);
  vents.gain.disconnect();
  vents.gain.gain.value = 1;
  vents.gain.connect(station);
  const machines = new BiquadFilterNode(context, { type: "lowpass", frequency: 400 });
  machines.connect(new GainNode(context, { gain: 0.5 })).connect(station);
  for (const [frequency, share] of [[59, 0.5], [118.6, 0.35], [121, 0.2]] as const) {
    const voice = new OscillatorNode(context, { type: "triangle", frequency });
    voice.connect(new GainNode(context, { gain: share })).connect(machines);
    voice.start();
  }
  // The bunker's floor door grinding shut.
  const grind = noise("effects", "bandpass", 170);
  grind.filter.Q.value = 3;
  const waver = (frequency: number) => {
    const depth = new GainNode(context, { gain: 0 });
    const swing = new OscillatorNode(context, { frequency });
    swing.connect(depth);
    swing.start();
    return depth;
  };
  const wow = waver(0.6);
  const flutter = waver(7);
  return { context, gains, hiss, surface, deep, rush, drone, hum, tapeHiss, wash, tape, musicBus, score, station, grind, wow, flutter };
}

/** It only listens to the game and the scene, never changes them. */
export class Sound {
  levels: Record<Level, number> = { master: 0.5, music: 1, effects: 1, ambient: 1, ...JSON.parse(localStorage.getItem(STORED) ?? "{}") };
  private rig: Rig | null = null;
  // The game as it was a frame ago, to hear what has changed since.
  private phase: Phase = "title";
  private rejected: Game["rejected"] = null;
  private results = 0;
  private lit = 0;
  /** In a single player's swarm: right answers to the prompt so far, whether its air is out, and how many have been played back. */
  private right = 0;
  private spent = false;
  private played = 0;
  private depth = 0;
  private beat = 0;
  private bubble = 0;
  private typed = "";
  private seen = new WeakSet<object>();
  private scares = new WeakSet<object>();
  private faults = 0;
  private losses = 0;
  private turns = 0;
  /** The prompt of a room's dive last heard, counted from 0. */
  private round = 0;
  private klaxon = 0;
  private off = false;
  /** In the audio clock's seconds. */
  private stung = -Infinity;
  private turned = -Infinity;
  private typedOut = 0;
  private scared = false;
  /** A map's round as last heard (see `Scene.noise`), and the chat lines already heard over the radio. */
  private heard: Scene["noise"] | null = null;
  private radioed = new WeakSet<object>();
  /** In the audio clock's seconds: the last shot, radio call, footsteps and scream; and shots fired since the last reload. */
  private shotTime = -Infinity;
  private radioTime = -Infinity;
  private stepTime = -Infinity;
  private screamTime = -Infinity;
  /** The base's countdown to the nuke while it is under way (see `countdown`): what is still to be heard of it. */
  private nuking: { sources: AudioBufferSourceNode[]; at: number } | null = null;
  private shuffleTime = -Infinity;
  private magazine = 0;
  private guesses = 0;
  /** In the audio clock's seconds: when the last trigger's beeps end. */
  private pressed = -Infinity;
  /** The bank's sounds, rendered once the audio starts; each as the audio's buffer once played; the variant last taken of each. */
  private bank: Bank | null = null;
  private buffers = new WeakMap<Float32Array, AudioBuffer>();
  /** Sound files (a map's own, see sounds/), decoded, by URL. */
  private files = new Map<string, AudioBuffer>();
  private taken = new Map<string, number>();

  constructor() {
    for (const type of GESTURES) addEventListener(type, this.wake);
    document.addEventListener("visibilitychange", this.rest);
  }

  setLevel(name: Level, value: number) {
    this.levels[name] = value;
    localStorage.setItem(STORED, JSON.stringify(this.levels));
    this.apply();
  }

  tick() {
    if (this.playing) this.burst("bandpass", 2000, 0.3, 0.06);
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

  /** The host called those not ready in the room. */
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

  /** A wrong guess: the trigger cannot be pressed yet. Heard once the trigger's own beeps are done, as the verdict comes back sooner. */
  private denied() {
    if (this.rig) this.button("denied", 0.4, 1, Math.max(0, this.pressed - this.rig.context.currentTime - 0.02));
  }

  /** A heart gained in the room: two blips going up. */
  heart() {
    this.button("blip", 0.3, 1.5, 0.3);
    this.button("blip", 0.3, 2, 0.42);
  }

  /** One of the panel's sounds (see `PANEL` in sfx.ts), once the sound is playing. Returns what it played. */
  private button(name: Panel, level: number, rate = 1, delay = 0): AudioBuffer | null {
    if (!this.playing || !this.bank) return null;
    const buffer = this.pick([this.bank[name]], name);
    this.sample(buffer, level, rate, delay);
    return buffer;
  }

  /** A trigger taken: one beep for each tier `rarity` reaches. */
  private accepted(rarity: number, level = 0.38) {
    if (!this.playing || !this.bank) return;
    const tier = Math.max(0, Math.min(this.bank.accepted.length - 1, Math.round(rarity / 20)));
    this.sample(this.pick([this.bank.accepted[tier]!], `accepted${tier}`), level);
  }

  /** Ears hear loudness in ratios, so a slider's value is squared. */
  private apply() {
    const rig = this.rig;
    if (!rig) return;
    for (const name of LEVELS) rig.gains[name].gain.setTargetAtTime(this.levels[name] ** 2, rig.context.currentTime, 0.03);
  }

  private wake = () => {
    if (!this.rig) {
      this.rig = build();
      this.bank = renderBank(this.rig.context.sampleRate);
      this.apply();
      void this.load([MARS_NUKE.page, MARS_NUKE.termination, ...MARS_NUKE.count, MARS_NUKE.explosion, ROUND_WIN.humans, ROUND_WIN.zombies, DRY_FIRE]);
      // The ambience takes a few hundred milliseconds to render: not while the key that woke the sound is handled.
      setTimeout(() => this.loop(), 50);
    }
    if (this.rig.context.state !== "running") void this.rig.context.resume();
  };

  /** The ambience, played round and round from when it is ready, fading in. A chaos dive's tape warbles it. */
  private loop() {
    const { context, musicBus, wow, flutter } = this.rig!;
    const samples = ambience();
    const buffer = context.createBuffer(1, samples.length, AMBIENCE_RATE);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const source = new AudioBufferSourceNode(context, { buffer, loop: true });
    wow.connect(source.detune);
    flutter.connect(source.detune);
    const fade = new GainNode(context, { gain: 0 });
    fade.gain.setTargetAtTime(0.55, context.currentTime, 1.5);
    source.connect(fade).connect(musicBus);
    source.start();
  }

  /**
   * A suspended context's clock stands still, so every sound made meanwhile would start at the same moment once it
   * resumes, all at once and far too loud. It is suspended while the page is hidden, while resuming, and when the browser
   * would not let it start (a key such as Ctrl or Alt wakes it, but does not count as the player's gesture).
   */
  private get playing() {
    return this.rig?.context.state === "running";
  }

  /** A hidden page stops drawing, so its sound stops too. */
  private rest = () => void (document.hidden ? this.rig?.context.suspend() : this.rig?.context.resume());

  /** Called once a frame, after the scene is drawn. */
  update(game: Game, scene: Scene, dt: number, glitch?: Glitch) {
    const rig = this.rig;
    if (!rig || !this.playing) return;
    const steer = (param: AudioParam, value: number) => param.setTargetAtTime(value, rig.context.currentTime, 0.25);
    const depth = scene.depth;
    // On a map the sea is not heard: its base is, and the round's own sounds (see `fight`).
    const sea = scene.noise.map ? 0 : 1;

    steer(rig.surface.gain.gain, sea * 0.2 * Math.max(0, 1 - depth / 150));
    steer(rig.deep.gain.gain, sea * Math.min(1, depth / 150) * (0.22 + 0.18 * Math.min(1, depth / 6000)));
    steer(rig.deep.filter.frequency, 600 * 0.27 ** Math.min(1, depth / 6000));
    steer(rig.drone.gain, sea * 0.14 * Math.max(0, Math.min(1, (depth - 200) / 3800)));
    const speed = Math.min(1, Math.abs(depth - this.depth) / Math.max(dt, 0.001) / 1200);
    steer(rig.rush.gain.gain, sea * 0.18 * Math.sqrt(speed));
    steer(rig.rush.filter.frequency, 400 + 700 * speed);
    this.depth = depth;
    // The menu and the end have the ambience to themselves; in a round on a map it is low, under the base's hum.
    const round = scene.noise.map && game.phase !== "title" && game.phase !== "done";
    steer(rig.score.gain, round ? 0.4 : 1);
    steer(rig.station.gain, scene.noise.map ? (round ? 0.16 : 0.07) : 0);
    this.fight(game, scene);
    this.nuke(game, scene);

    if (game.guesses > this.guesses) this.trigger();
    this.guesses = game.guesses;
    if (game.input !== this.typed) this.burst("bandpass", 1800 + Math.random() * 600, 0.3, 0.06);
    this.typed = game.input;

    // A round's first prompt comes up: a lever thrown; in a chaos dive its beeps are out of tune.
    if (game.phase === "ask" && (this.phase === "title" || this.phase === "drop")) this.button(game.chaos ? "cracked" : "start", 0.42);
    this.phase = game.phase;
    // In a room or a swarm the prompt changes by itself: two blips say so. A swarm's prompt ends as its trigger is
    // lit, whose beeps say so already; blips over them would only clash.
    if ((scene.turn || game.swarm) && game.round > this.round && scene.lit <= this.lit) {
      this.button("blip", 0.35, 0.9);
      this.button("blip", 0.35, 1.2, 0.11);
    }
    this.round = scene.turn || game.swarm ? game.round : 0;
    if (glitch) this.tape(game, scene, glitch);

    if (game.rejected && game.rejected !== this.rejected) this.denied();
    this.rejected = game.rejected;

    // A single player's swarm is heard as a room's is (see `MultiplayerPanel.game`).
    const swarm = game.swarm;
    const right = swarm?.mine.filter((one) => one.answer !== null).length ?? 0;
    if (right > this.right) this.noted();
    this.right = right;
    const spent = !!swarm && game.phase === "ask" && game.air <= 0;
    if (spent && !this.spent) this.empty();
    this.spent = spent;
    const played = swarm?.played?.out ?? 0;
    for (const one of swarm?.played?.scored.slice(Math.max(this.played, played - 2), played) ?? []) this.chime(one.rarity);
    this.played = played;

    // A result that is not correct means the air ran out: in a swarm it always does, and has been heard already.
    if (game.results.length > this.results && !game.results.at(-1)!.correct && !game.swarm) this.empty();
    this.results = game.results.length;

    if (scene.lit > this.lit) {
      // A swarm's trigger holds all its answers' points, which can pass the rarest tier's.
      this.accepted(Math.min(TIERS.gem, game.results.findLast((result) => result.correct)?.rarity ?? 0));
    }
    this.lit = scene.lit;

    // In step with the red pulse on screen.
    const beat = Math.floor((scene.pulse - 0.6) / (Math.PI * 2));
    if (beat !== this.beat && scene.alarm > 0.05) {
      const level = 0.25 + 0.35 * scene.alarm;
      this.note("effects", "triangle", 120, 55, level, 0.2);
      this.note("effects", "triangle", 100, 50, level * 0.6, 0.18, 0.005, 0.13);
    }
    this.beat = beat;

    this.bubble -= dt;
    if (this.bubble <= 0 && game.phase !== "done" && sea) {
      this.bubble = (0.5 + Math.random() * 0.9) * (1 - 0.7 * scene.panic);
      const blip = 300 + Math.random() * 300;
      this.note("ambient", "sine", blip, blip * 1.7, 0.035, 0.07);
    }

    // A kind is heard once, however many of it arrived together. Creatures that come once the sea is hidden (a lost
    // dive gone dark, or the end screen) are not heard.
    const hidden = glitch?.blackout || game.phase === "done";
    const arrived = new Set<CreatureKind>();
    for (const creature of scene.ambient.creatures) {
      if (!this.seen.has(creature) && !hidden) arrived.add(creature.kind);
      this.seen.add(creature);
    }
    for (const kind of arrived) {
      if (kind === "angler") {
        this.note("ambient", "triangle", 130, 123, 0.26, 7, 2.5);
        this.note("ambient", "triangle", 138, 130, 0.26, 7, 2.5);
      } else if (kind === "serpent") {
        this.note("ambient", "triangle", 220, 95, 0.22, 8, 3);
        this.note("ambient", "triangle", 223, 96, 0.22, 8, 3);
      } else if (kind === "whale") {
        this.note("ambient", "sine", 140, 210, 0.12, 3, 1.5);
        this.note("ambient", "sine", 210, 110, 0.1, 5, 2, 3);
      } else if (kind === "leviathan") {
        this.note("ambient", "triangle", 73, 69, 0.3, 13, 9);
        this.note("ambient", "triangle", 78, 73, 0.3, 13, 9);
        this.note("ambient", "sine", 180, 120, 0.08, 4, 1.5, 6);
      } else if (kind === "eyes") {
        this.note("ambient", "sine", 1480, 1480, 0.03, 4.5, 1.5);
        this.note("ambient", "sine", 1487, 1487, 0.03, 4.5, 1.5);
      }
    }
    this.leviathan(scene, hidden);
  }

  /**
   * A round on a map, as a ZE round sounds: footsteps, gunfire and reloads, zombies shot dead, humans turning with a
   * scream, the radio, a horn as a gate is set off, and the bunker's door grinding shut. Every sound here is a placeholder.
   */
  private fight(game: Game, scene: Scene) {
    const rig = this.rig!;
    const now = rig.context.currentTime;
    const noise = scene.noise;
    const was = this.heard ?? noise;
    this.heard = { ...noise };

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

    rig.grind.gain.gain.setTargetAtTime(noise.door > 0 && noise.door < 1 ? 0.22 : 0, now, 0.05);
    if (noise.door >= 1 && was.door < 1) {
      this.note("effects", "triangle", 95, 32, 0.5, 0.9);
      this.burst("lowpass", 500, 0.4, 0.25);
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
    this.sample(this.pick(this.bank!.steps[ground], "step"), level, 0.95 + 0.1 * Math.random());
    if (Math.random() < 0.4) this.sample(this.pick(this.bank!.steps[ground], "step"), level * 0.45, 0.93 + 0.12 * Math.random(), 0.06 + Math.random() * 0.06);
  }

  /** The foremost zombie's foot down on the floor it is on: the same floor's step, heavier and lower, and dragged; louder the more of them are walking. */
  private shamble(ground: Surface, walkers: number) {
    const level = Math.min(0.6, 0.3 * Math.sqrt(walkers));
    this.sample(this.pick(this.bank!.steps[ground], "rot"), level, 0.68 + 0.08 * Math.random());
    this.burst("bandpass", 1100, level * 0.12, 0.2, 0.05);
  }

  private gunshot(level: number, delay: number) {
    this.sample(this.pick(this.bank!.gun, "gun"), level, 0.94 + 0.12 * Math.random(), delay);
  }

  /** A Leader's laser. */
  private laser() {
    this.note("effects", "square", 1900, 380, 0.035, 0.14, 0.002);
    this.note("effects", "sine", 950, 190, 0.06, 0.18, 0.002);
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
   * A round the humans won on a map ends with the base nuked, as the bunker's door shuts on the zombies, in the map's
   * own sounds (sounds/mars.ts): the loudspeakers click on, the announcer calls a premature mission termination and
   * counts down from five, a number a second, and at `SLAIN_FROM` seconds into the end it goes off. Joined late, only
   * what is still to come is heard; skipped to the end screen before it goes off, it is not heard at all.
   */
  private nuke(game: Game, scene: Scene) {
    const now = this.rig!.context.currentTime;
    const due = scene.noise.map && game.phase === "ascent" && humansWon(game);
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


  /** The announcer calls the round's winner, as the end screen's title saying so shows: "Humans win", "Zombies win". */
  won(side: "humans" | "zombies") {
    const buffer = this.playing ? this.files.get(ROUND_WIN[side]) : undefined;
    if (buffer) this.sample(buffer, 0.7);
  }

  /** A human infected, turning into a zombie: each a little higher or lower than the last. */
  private scream() {
    this.sample(this.pick(this.bank!.scream, "scream"), 0.45, 0.94 + 0.12 * Math.random());
  }

  private reload() {
    this.sample(this.pick([this.bank!.reload], "reload"), 0.35, 0.97 + 0.06 * Math.random());
  }

  /** A variant of a sound in the bank, never the one taken last time for `use`. */
  private pick(variants: Float32Array[], use: string): AudioBuffer {
    const last = this.taken.get(use) ?? -1;
    const i = (last + 1 + Math.floor(Math.random() * (variants.length - 1))) % variants.length;
    this.taken.set(use, i);
    const samples = variants[i]!;
    let buffer = this.buffers.get(samples);
    if (!buffer) {
      buffer = this.rig!.context.createBuffer(1, samples.length, this.rig!.context.sampleRate);
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
      this.buffers.set(samples, buffer);
    }
    return buffer;
  }

  /** A sound from the bank, `rate` times as fast (and as high). */
  private sample(buffer: AudioBuffer, level: number, rate = 1, delay = 0) {
    const { context, gains } = this.rig!;
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate: rate });
    source.connect(new GainNode(context, { gain: level })).connect(gains.effects);
    source.start(context.currentTime + delay);
    return source;
  }

  /** A zombie shot dead. */
  private splat() {
    this.burst("lowpass", 600, 0.3, 0.18);
    this.note("effects", "sawtooth", 190, 55, 0.07, 0.35, 0.005);
    this.note("effects", "triangle", 120, 40, 0.3, 0.3);
  }

  /** A gate set off: a low horn, as a ZE map sounds when its doors start to move. */
  private horn() {
    for (const [frequency, level] of [[73.4, 0.2], [73.8, 0.2], [146.8, 0.1]] as const) {
      this.note("effects", "sawtooth", frequency, frequency * 0.99, level * 0.4, 3.6, 0.25);
      this.note("effects", "triangle", frequency, frequency * 0.99, level, 3.6, 0.25);
    }
  }

  /** A radio call: a squelch and a beep; the map's has two. */
  private radio(console: boolean) {
    this.burst("bandpass", 2400, 0.12, 0.08);
    this.note("effects", "square", 1450, 1450, 0.025, 0.07, 0.002, 0.04);
    if (console) this.note("effects", "square", 1930, 1930, 0.025, 0.07, 0.002, 0.13);
    this.burst("bandpass", 2000, 0.06, 0.06, console ? 0.22 : 0.13);
  }

  private leviathan(scene: Scene, hidden: boolean) {
    for (const creature of scene.ambient.creatures) {
      if (creature.kind !== "leviathan" || creature.age < SCARE || this.scares.has(creature)) continue;
      this.scares.add(creature);
      if (hidden) continue;
      this.burst("highpass", 1000, 0.5, 0.45);
      this.note("effects", "triangle", 160, 40, 0.4, 0.5, 0.005, 0.38);
      this.note("effects", "sawtooth", 330, 60, 0.08, 0.9, 0.005);
      this.note("effects", "sawtooth", 349, 63, 0.08, 0.9, 0.005);
      this.note("effects", "triangle", 90, 30, 0.45, 1.6);
    }
  }

  /** The sounds of a chaos dive. */
  private tape(game: Game, scene: Scene, glitch: Glitch) {
    const rig = this.rig!;
    const steer = (param: AudioParam, value: number, time = 0.1) => param.setTargetAtTime(value, rig.context.currentTime, time);
    // Once a lost dive's screen has gone dark, only the sea is left.
    const dark = glitch.lostFor >= DARK_AT;
    const level = dark ? 0 : glitch.level;
    steer(rig.hum.gain, 0.03 * level);
    steer(rig.tapeHiss.gain.gain, level > 0 ? 0.03 + 0.05 * level : 0);
    steer(rig.wash.gain.gain, glitch.lost > 0 ? 0.18 : 0, 0.03);
    steer(rig.wow.gain, 45 * level);
    steer(rig.flutter.gain, 10 * level);
    steer(rig.tape.frequency, level > 0 ? 6000 - 4500 * level : 20000);
    steer(rig.musicBus.gain, dark ? 0 : glitch.lost > 0 ? 0.1 : 1, 0.05);

    if (glitch.count > this.faults) {
      this.burst("bandpass", 1500 + Math.random() * 4000, 0.15 + 0.25 * level, 0.04 + Math.random() * 0.2);
      this.burst("highpass", 6000, 0.08, 0.03);
    }
    this.faults = glitch.count;
    // The loss-of-signal sting is harsh, so it is heard at most every 30 seconds.
    if (glitch.losses > this.losses && rig.context.currentTime - this.stung >= 30) {
      this.stung = rig.context.currentTime;
      this.burst("highpass", 1000, 0.35, 0.3);
      this.note("effects", "sine", 400, 60, 0.07, 0.9);
    }
    this.losses = glitch.losses;
    // Glitches turn creatures often, so a turn is heard at most every 15 seconds.
    if (scene.ambient.turns > this.turns && !glitch.blackout && rig.context.currentTime - this.turned >= 15) {
      this.turned = rig.context.currentTime;
      this.note("effects", "sawtooth", 260, 65, 0.05, 1.2, 0.02);
      this.note("effects", "sawtooth", 276, 69, 0.05, 1.2, 0.02);
      this.note("effects", "triangle", 90, 38, 0.3, 1.6);
    }
    this.turns = scene.ambient.turns;
    // The klaxon sounds while the submarine's lights blink and it holds the diver.
    if (game.chaos && game.phase === "drop" && game.phaseTime < 2.4 && game.phaseTime >= this.klaxon) {
      this.klaxon = game.phaseTime + 0.66;
      this.note("effects", "square", 440, 330, 0.035, 0.5, 0.02);
    }
    if (game.phase !== "drop") this.klaxon = 0;
    const off = glitch.lostFor >= OFF_AT;
    if (off && !this.off) {
      this.burst("lowpass", 300, 0.5, 0.2);
      this.note("effects", "sine", 7800, 5000, 0.015, 1.2);
    }
    this.off = off;
    if (glitch.typed > this.typedOut) {
      this.burst("bandpass", 2400 + Math.random() * 600, 0.12, 0.03);
      this.note("effects", "triangle", 140, 90, 0.05, 0.06);
    }
    this.typedOut = glitch.typed;
    // Unlike a loss of signal, this sting is never held back.
    if (glitch.scared && !this.scared) {
      this.burst("highpass", 1000, 0.45, 0.4);
      this.note("effects", "sine", 400, 50, 0.1, 0.9);
      this.note("effects", "sawtooth", 260, 50, 0.06, 0.9, 0.01);
      this.note("effects", "sawtooth", 276, 53, 0.06, 0.9, 0.01);
      this.note("effects", "triangle", 80, 30, 0.4, 1.8);
    }
    this.scared = glitch.scared;
  }

  /** One voice: it swells for `attack` seconds and has died away after `seconds`. */
  private note(kind: Kind, shape: OscillatorType, from: number, to: number, level: number, seconds: number, attack = 0.005, delay = 0) {
    const { context, gains } = this.rig!;
    const start = context.currentTime + delay;
    const voice = new OscillatorNode(context, { type: shape, frequency: from });
    const gain = new GainNode(context, { gain: 0 });
    voice.frequency.setValueAtTime(from, start);
    voice.frequency.exponentialRampToValueAtTime(to, start + seconds);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    voice.connect(gain).connect(gains[kind]);
    voice.start(start);
    voice.stop(start + seconds);
  }

  private burst(type: BiquadFilterType, frequency: number, level: number, seconds: number, delay = 0) {
    const { context, gains, hiss } = this.rig!;
    const now = context.currentTime + delay;
    const source = new AudioBufferSourceNode(context, { buffer: hiss });
    const filter = new BiquadFilterNode(context, { type, frequency });
    const gain = new GainNode(context, { gain: level });
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    source.connect(filter).connect(gain).connect(gains.effects);
    source.start(now, Math.random() * 3);
    source.stop(now + seconds);
  }
}
