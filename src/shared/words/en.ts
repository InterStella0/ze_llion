import { MAX_GHOSTS, MAX_PLAYERS, type Hearts, type Mode, type Refusal } from "../room";
import { NICKNAME_MAX, USERNAME_MAX, type Play } from "../types";

/**
 * Every other language has the same keys, which the compiler checks. Words on screen are drawn
 * in the 3 by 5 capitals, so their case only shows to a screen reader.
 */
export const en = {
  /** The language's own name, as the setting shows it. */
  name: "English",
  /** "ben", "ben and cal", "ana, ben and cal". */
  list: (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`),
  meters: (meters: number) => `${Math.round(meters).toLocaleString("en-US")}\u00a0m`,
  /** "Geography ~ 3 of 10". */
  count: (n: number, of: number) => `${n} of ${of}`,
  noAnswer: "no answer came from the server: try again",

  page: { answer: "Your answer", menu: "Menu", back: "Back", copyLink: (code: string) => `Copy the link to room ${code}` },
  title: {
    tagline: "Rare answers keep humans alive",
    single: "Singleplayer",
    multiplayer: "Multiplayer",
    packs: "Packs",
    suits: "Suits",
    signIn: "Sign in",
    account: "Account",
  },
  single: {
    /** The number is not known until the server has said. */
    daily: (number: number | null) => (number ? `Daily round #${number}` : "Daily round"),
    dailyHow: "New prompts every day",
    dailyDived: (depth: string) => `You scored ${depth} today`,
    dailyLeft: "You have played today",
    descend: "Escape",
    descendHow: (count: number) => `Answer ${count} prompts from the curated packs`,
    swarm: "Swarm",
    swarmHow: "Answer as many as you can",
    chaos: "Chaos",
    chaosHow: "First time out of ammo ends the run",
    custom: "Custom",
    customHow: "Play from packs you choose",
    noPacks: "no pack is chosen: choose some above",
    noSwarm: "these packs have no prompt asked in a swarm: choose others",
  },
  /** Under the description of chaos mode. */
  horror: "Warning: minor horror elements",
  suits: {
    title: "Suits",
    /** Against the right edge, under the suit the player wears. */
    worn: "Worn",
    /** The name of a suit the player has not unlocked. */
    unknown: "???",
    /** By the suit's number. */
    names: ["Steel", "Teal", "Pale", "Green", "Violet", "Rose", "Yellow", "Mint", "Lime", "White", "Christmas", "Crewmate", "Sardine", "Hadal", "Anglerfish", "Ghost", "Octopus", "Daily Runner", "Jellyfish", "Pirate", "Narwhal", "Gilded", "Trigger Happy", "Captain", "Candy", "Challenger", "Shark", "Mermaid", "Pumpkin", "Dragon", "Sailfish", "Last Breath", "Nautilus"],
    /** How each curated suit is unlocked, from the first after the colour suits. */
    ways: [
      'Give a right answer with "Christmas" in it',
      "Finish a multiplayer round with another player",
      "Give more than 10 right answers to one prompt in a swarm",
      "Reach 6,000 m in one round (not a swarm)",
      "Press 5 triggers in one chaos round",
      "Watch a multiplayer round as a ghost",
      'Give a right answer with "Octopus" in it',
      "Play the daily round 7 days in a row",
      'Give a right answer with "Jellyfish" in it',
      'Give a right answer with "Pirate" in it',
      'Give a right answer with "Narwhal" in it',
      "Give 3 answers worth 100 points each in one round",
      "Press all 10 triggers in one round",
      "Host a multiplayer round with at least 3 players",
      'Give a right answer with "Candy" in it',
      "Reach 10,935 m in one round (not in a swarm)",
      'Give a right answer with "Shark" in it',
      'Give a right answer with "Mermaid" in it',
      'Give a right answer with "Pumpkin" in it',
      'Give a right answer with "Dragon" in it',
      "Give 5 right answers in one round, each within 3 seconds (not in a swarm)",
      "Give a right answer with less than 1 second of hold left (not in a swarm)",
      'Press 20 triggers in one "Longest" multiplayer round',
    ],
    says: (name: string, worn: boolean) => (worn ? `${name}, worn` : `Wear ${name}`),
    lockedSays: (way: string) => `A locked suit: ${way}`,
    notYours: "you have not unlocked that suit",
  },
  about: { link: "Open source on GitHub", madeBy: "ze_llion is based on Hadal by seria", source: "Open the source code on GitHub", terms: "Terms of service", privacy: "Privacy policy" },
  leaving: {
    title: "Leave the round?",
    stay: "Continue",
    end: "End the round",
    leave: "Leave the round",
  },
  settings: {
    title: "Settings",
    language: "Language",
    levels: { master: "Master", music: "Music", effects: "Effects", ambient: "Ambient" },
    glow: "Glow",
    glows: { auto: "Auto", high: "High", mid: "Medium", low: "Low", autoAt: (level: string) => `Auto ~ ${level}` },
    credits: "Credits",
  },

  dive: {
    /** The parts of each day's map, from the way in onwards: on the floor where each begins. */
    places: {
      mars: ["Red yard", "Cargo bay", "Shutter hall", "Concrete tunnel", "Airlock", "Lift", "Vending room", "Bunker"],
    },
    /** A correct answer's tier, from the commonest answers to the rarest. */
    /** Each map's last stand, over its end: while the humans hold it, and once the zombies have taken it. */
    lastStand: {
      mars: { hold: "Hold the ramp", fell: "Zombies took the ramp" },
    },
    tiers: ["Doorhugger", "Defender", "Item Holder", "Leader", "Solo"],
    distance: "Distance",
    humans: "Humans",
    air: "Hold",
    watching: (n: number) => `${n} watching`,
    taken: (answers: string) => `Taken ~ ${answers}`,
    yourTurn: "Your turn",
    /** In a swarm, where "Your turn" is in a round: everyone answers at once. */
    answerAll: "Answer all you can",
    /** In a swarm, once the air is out, while the last answers are waited on. */
    timesUp: "Time's up",
    /** In a swarm, after an answer the diver has given already. */
    saidAlready: "said already",
    /** In a swarm, while a diver's answers are played back. */
    answersOf: (name: string) => `${name}'s answers`,
    /** In a swarm, after the gain of an answer that more than one diver gave. */
    sharedBy: (divers: number) => `shared by ${divers}`,
    /** In a swarm, what a diver's answers to the prompt have gained so far as they are played back. */
    inAll: (gain: string) => `${gain} in all`,
    watcher: "Watching",
    takenAnswer: "taken",
    /** Under a right answer's gain, what its quickness added to it. */
    quick: (gain: string) => `${gain} quick`,
    noLight: "Missed",
    outOfAir: "Out of ammo",
    endDive: "End the round",
    keepGoing: "Keep going",
  },
  /** The chat on a map, as a ZE server's: what the map says as "Console", and what the other players call out. */
  chat: {
    console: "Console",
    /** At a prompt, as the humans stop. */
    hold: ["defend here", "hold here", "stay together", "dont doorhug", "camp this spot", "everyone hold"],
    /** Once the zombies are close behind. */
    coming: ["zm coming", "zombies behind", "shoot left", "they are close", "zm zm zm", "watch the back"],
    /** A zombie got in among the humans as they held. */
    breach: ["zm in", "they got in", "shoot inside", "zm inside!!", "who let him in", "stop reloading shoot"],
    /** After a right answer, as the humans go on: by its tier, from the commonest to the rarest. */
    go: [
      ["move", "ok go", "go go"],
      ["go go go", "push", "follow leader"],
      ["nice one", "good call", "keep moving"],
      ["leader pls", "huge", "we can win this"],
      ["HOLY SOLO", "SOLO WTF", "INSANE SOLO", "CARRY US"],
    ],
    /** After a Solo, the chat floods with these. */
    solo: ["SOLO", "HOLY SOLO", "SOLOOOOO", "SOLO WTF", "INSANE SOLO", "CARRY US", "SOLO SOLO SOLO", "W", "GG", "?????", "LETS GOOOO", "HOLY", "no way", "goat"],
    /** After a missed prompt. */
    fallback: ["fallback", "fall back!", "run", "retreat retreat", "we lost the spot", "rip"],
    /** The newly infected. */
    infected: ["ez", "too slow", "free kills", "i am zm now", "come here", "brains"],
    /** At a door that holds the humans back. */
    door: ["wait for door", "door opening hold", "hold till it opens", "no rush, door"],
    /** Each map's own messages: as a round starts, one for each of its gates, and as the humans reach the end. */
    maps: {
      mars: {
        start: "** Reach the bunker before the zombies do **",
        gates: ["** Airlock door opening **", "** Lift is going up **"],
        end: "** Bunker door closing **",
      },
    },
  },
  /** Said in the dark when a chaos round is lost. A line that scares ends with the eyes bursting out of the dark. */
  lastWords: {
    calm: [
      "the horde is still watching you",
      "the dark stares back at you",
      "nobody is coming for you",
      "you were never alone in here",
      "the lights go out one by one",
      "it knows your name now",
      "the dark was patient",
      "something took your gun",
      "you will come back. they always do",
      "the door is shut. no one is opening it",
      "in here, nobody hears the radio",
      "it was waiting behind that door",
      "you were always one mag short",
    ],
    scary: [
      "a little too confident, huh?",
      "did you hear that?",
      "look behind you",
      "it was right next to you",
      "you should not have looked back",
      "don't make a sound",
      "it's still here",
    ],
  },
  ending: {
    humansWin: "Humans win the round",
    zombiesWin: "Zombies win the round",
    mvp: "MVP",
    /** The player, as the MVP of a round they played alone. */
    you: "You",
    survived: (zombies: number) => `survived attacks from ${zombies} ${zombies === 1 ? "zombie" : "zombies"}`,
    motherZombie: "the mother zombie",
    rarest: (answer: string) => `rarest answer: ${answer}`,
    newSuit: "New suit",
    newSuits: "New suits",
    wear: "Wear it",
    why: (deepest: boolean): string => (deepest ? "went furthest" : "lasted longest"),
    backToRoom: "Back to the room",
    backToTitle: "Back to the title",
    chaosRoom: "Chaos ~ out of ammo once and out",
    signalLost: "Chaos ~ signal lost",
    humansLeft: (left: number, of: number) => `${left} of ${of} humans left`,
    chaosAir: (air: number) => `Chaos ~ ${air}-second holds`,
    stillIn: "still in",
    outAt: (prompt: number) => `out at prompt ${prompt}`,
    points: (points: number) => `${points} points`,
    daily: (number: number) => `Daily round #${number}`,
    notScored: "not scored",
    scoredDive: (depth: string) => `your scored round: ${depth}`,
    /** Under the daily round's number: days in a row, today among them, from 2. */
    streak: (days: number) => `${days} days in a row`,
    beaten: (percent: number) => `further than ${percent}% of today's players`,
    share: "Share the result",
    copied: "Copied",
    notCopied: "the browser would not copy it",
    notShared: "the browser would not share it",
    /** The first line of the result shared as text, over the depth, the lamps and the game's address. */
    shared: (number: number) => `ze_llion ~ daily round #${number}`,
    /** In a swarm, after the answers to a prompt that fit on the end screen: how many more there are. */
    moreAnswers: (n: number) => `${n} more`,
  },

  /** What Discord shows the player doing, under the game's name. */
  presence: { surface: "In the menu", room: "Waiting in a room" },

  /** The game's commands in Discord: what each does, as Discord lists it (at most 100 letters), and their replies. */
  commands: {
    hadal: "Play ze_llion",
    status: "See how you stand in today's daily round",
    share: "Share your result in today's daily round",
    notLinked: "Your Discord account is not linked to a ze_llion account yet: open ze_llion and sign in with Discord",
    notDived: (number: number) => `You have not played daily round #${number} yet`,
    diving: (number: number) => `You are playing daily round #${number}`,
    dived: (number: number, depth: string) => `Daily round #${number}: ${depth}`,
    nothingToShare: "Nothing to share yet: finish today's daily round in ze_llion first",
  },

  account: {
    keys: {
      anthropic: { name: "Anthropic key", use: "An Anthropic key lets Claude write packs, and judge answers the packs miss" },
      jev: { name: "Jev key", use: "A Jev key lets Jev judge answers the packs miss" },
    },
    /** How a key's last failure is told: after its line, in its step, and at the title. */
    failures: {
      refused: { short: "refused", what: "was refused", fix: "check it, or type a new one" },
      limited: { short: "at its limit", what: "hit its limit", fix: "check its credit and rate limit" },
      unanswered: { short: "no answer", what: "got no answer", fix: "the service may have been down" },
    },
    trouble: (keys: number) => `Your ${keys > 1 ? "keys" : "key"} failed: see Account`,
    failed: (what: string, fix: string) => `It ${what} when it last judged an answer: ${fix}`,
    kept: "A key is kept. Type a new one to replace it",
    keptShort: "kept",
    apiKey: "API key",
    keep: "Keep key",
    forget: "Forget key",
    signOut: "Sign out",
    deleteAccount: "Delete account",
    deleteWhat: "Your packs, keys, suits and daily rounds go with it, for good",
    newAccount: "New account",
    signIn: "Sign in",
    name: "Name",
    password: "Password",
    create: "Create account",
    haveOne: "Have an account? Sign in",
    newHere: "New here? Create an account",
    /** The refusals of the server. */
    badName: `A name is 3 to ${USERNAME_MAX} letters or digits`,
    shortPassword: (min: number) => `A password is at least ${min} characters`,
    longPassword: (max: number) => `A password is at most ${max} characters`,
    nameTaken: "That name is taken",
    wrong: "Wrong name or password",
    tooManyTries: (minutes: number) => `Too many wrong tries. Wait ${minutes} min`,
    notKey: "That does not look like an API key",
    noSecret: "This server cannot keep keys: its owner has not set ZE_LLION_SECRET",
    signInFirst: "Sign in first",
    signInDiscord: "Sign in with Discord",
    createDiscord: "Create an account with Discord",
    discordNew: (name: string) => `No account here has ${name}'s Discord yet`,
    discordOrSignIn: "Or sign in below to link it to an account you have",
    linkDiscord: "Link Discord",
    unlinkDiscord: "Unlink Discord",
    linkHere: "Link an account you have",
    linkHereHow: (site: string) => `Sign in at ${site}, open Account and press Link Discord, then come back`,
    linkedIt: "I have linked it",
    /** After the website's way through Discord's sign-in page. */
    discordOutcomes: { linked: "Discord is linked to this account", cancelled: "Signing in with Discord was cancelled" },
    discordTaken: "That Discord is linked to another account",
    otherDiscord: "This account has another Discord linked",
    discordFailed: "Discord did not answer: try again",
    discordAgain: "That took too long: sign in with Discord again",
    needsDiscord: "An account made from Discord has no password, so it keeps its Discord",
  },

  packs: {
    title: "Packs",
    signInToKeep: "Sign in to keep packs of your own",
    diveIn: (pack: string) => `Play ${pack}`,
    download: "Download",
    downloadPack: (pack: string) => `Download ${pack}`,
    remove: "Remove",
    removePack: (pack: string) => `Remove ${pack}`,
    dive: "Play",
    rename: "Rename",
    renamePack: (pack: string) => `Rename ${pack}`,
    name: "Name",
    saveName: "Save name",
    notRenamed: (pack: string) => `${pack} was not renamed`,
    /** How many prompts a pack has, and how many of them each kind of play asks. */
    prompts: (n: number) => `${n} ${n === 1 ? "prompt" : "prompts"}`,
    normal: (n: number) => `${n} normal`,
    swarm: (n: number) => `${n} swarm`,
    created: (when: Date) => `Created ${when.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`,
    updated: (when: Date) => `Updated ${when.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`,
    sure: "Sure?",
    none: "No packs yet",
    add: "Add a pack",
    write: "Write a pack",
    anotherFile: "Choose another file",
    backToPacks: "Back to packs",
    more: (n: number) => `and ${n} more`,
    notAdded: (file: string) => `${file} was not added`,
    notRemoved: (pack: string) => `${pack} was not removed`,
    writing: (topic: string) => `Claude is writing a pack about ${topic}`,
    progress: (n: number, of: number) => `prompt ${n} of ${of}`,
    spent: (dollars: number) => `${dollars.toFixed(2)} US dollars of your key spent so far`,
    stop: "Stop writing",
    needsKey: "Writing a pack takes an Anthropic API key of your own",
    addKey: "Add a key",
    withSkill: "Or have an AI you already use write one with ze_llion's skill, then add the file it gives you",
    getSkill: "Get the skill",
    downloadSkill: "Download the skill for writing packs",
    howToUse: "How to use?",
    giveSkill: "Upload the file to your AI, or paste what it holds into the chat",
    skillPlace: "If the AI tool has a place for skills, add it there instead",
    thenAsk: "Then ask it for a pack, such as",
    askExample: (language: string) => `"Create a pack about Anime, in ${language}, 20 questions"`,
    topic: "A pack about",
    instructions: "Notes for Claude",
    count: "Prompts",
    search: "Search the web",
    unwritten: (why: string) => `No pack was written: ${why}`,
    how: (low: number, high: number) => `Claude writes it in the background with your key, for about ${low.toFixed(2)} to ${high.toFixed(2)} US dollars. You may close the game meanwhile`,
    send: "Write it",
    /** The refusals of the server. */
    signInFirst: "sign in first",
    tooBig: (mb: number) => `a pack file is at most ${mb} MB`,
    notJson: (why: string) => `the file is not valid JSON (${why})`,
    tooMany: (max: number) => `an account keeps at most ${max} packs: remove one first`,
    stillWriting: "Claude is still writing your last pack: wait for it, or stop it",
    badTopic: (max: number) => `a topic is 1 to ${max} characters`,
    badInstructions: (max: number) => `notes for Claude are at most ${max} characters`,
    badCount: (choices: number[]) => `a pack has ${choices.slice(0, -1).join(", ")} or ${choices.at(-1)} prompts`,
    keyNeeded: "writing a pack takes an Anthropic API key of your own: keep one under your name in the menu",
    stopped: "the writing was stopped",
    keyRefused: "Anthropic did not accept your API key",
    rateLimit: "your API key has reached its rate limit: try again in a minute",
    unreachable: "Anthropic could not be reached: try again",
    noCredit: "the Anthropic account behind your API key is out of credit",
    apiError: (status: number | undefined) => `Anthropic answered with an error (${status}): try again later`,
    declined: "Claude declined to write a pack about that",
    tooLong: "the pack came out too long: try a narrower topic",
    unusable: "the pack that came back could not be used: try again",
  },

  /** What is wrong with a pack file, for its author. `where` is one of the places below. */
  check: {
    pack: "the pack",
    id: "the pack's id",
    name: "the pack's name",
    prompts: "the pack's prompts",
    prompt: (n: number) => `prompt ${n}`,
    promptNamed: (id: string) => `prompt "${id}"`,
    answer: (where: string, n: number) => `${where}, answer ${n}`,
    answerNamed: (where: string, text: string) => `${where}, answer "${text}"`,
    /** A field of the file, by its name in the file. */
    field: (where: string, field: string) => `${where}: ${field}`,
    everySpelling: (where: string) => `${where}: every spelling`,
    object: (where: string) => `${where} must be an object`,
    unknownField: (where: string, key: string) => `${where} has an unknown field "${key}"`,
    text: (where: string, max: number) => `${where} must be text of 1 to ${max} characters`,
    slug: (where: string) => `${where} must be lower-case letters and digits joined by hyphens, like "asia-countries"`,
    list: (where: string, min: number) => `${where} must be a list${min ? ` of at least ${min}` : ""}`,
    sameId: (where: string) => `${where}: another prompt already has this id`,
    tier: (where: string, tiers: string[]) => `${where}: tier must be one of ${tiers.map((tier) => `"${tier}"`).join(", ")}`,
    play: (where: string, plays: readonly string[]) => `${where}: play, if given, must list one or more of ${plays.map((play) => `"${play}"`).join(", ")}, each once`,
    noLetters: (where: string, spelling: string) => `${where}: "${spelling}" has no letters or digits`,
    twice: (where: string, spelling: string) => `${where}: "${spelling}" is already an answer to this prompt`,
    gem: (where: string) => `${where}: at least one answer must have the tier "gem"`,
  },

  rooms: {
    title: "Multiplayer",
    create: "Create a room",
    join: "Join a room",
    name: "Name",
    suit: "Suit",
    createIt: "Create the room",
    code: "Room code",
    noCode: "type the room's code",
    codeLetters: "a room code has only the letters A to Z",
    codeLength: (n: number) => `a room code has ${n} letters`,
    joinIt: "Join the room",
    channel: "Join this channel's room",
    channelHow: "Everyone who opens ze_llion in this channel plays in one room",
    room: "Room",
    start: "Start the round",
    /** Said for "Start the round" while some are not ready: a press rings for them. */
    callSays: (names: string) => `Start the round: waiting for ${names}, a press calls them`,
    setUp: "Set up the room",
    putOut: "Unready",
    light: "Ready up",
    putOutSays: "Unready: not ready",
    lightSays: "Ready up: ready",
    /** A ghost takes no place among the players and only watches the rounds. */
    becomeGhost: "Become a ghost",
    becomeDiver: "Become a player",
    joinAsGhost: "Join as a ghost",
    /** The line that says how many ghosts a room has, and opens who they are. */
    ghosts: "Ghosts",
    air: (seconds: number) => `${seconds} s holds`,
    liveJudging: "Live judging",
    copied: "Link copied",
    leave: "Leave",
    change: "Change",
    /** Said in the set-up while anyone is ready: a change makes them unready. */
    putsOut: (lit: number) => `changing these unreadies ${lit} ${lit === 1 ? "player" : "players"}`,
    lost: "the connection to the server was lost",
    /** Said while the page is getting back into the room, or the server has gone quiet. */
    reconnecting: "connection lost ~ reconnecting",
    /** The line where a player types what they say to the room, and the line on their own human that opens it. */
    say: "Say",
    sayIt: "Say something",
    /** The key that opens the line, shown at its right. */
    sayKey: "Tab",
    /** Read out to a screen reader when another player says something. */
    heard: (name: string, text: string) => `${name} says: ${text}`,
    removedYou: "the host removed you from the room",
    bannedYou: "the host banned you from the room",
    playerSays: (name: string, diver: boolean) => `${name}: transfer host, kick, ban${diver ? ", mute or make a ghost" : " or mute"}`,
    ownSays: (name: string) => `${name}: say something or become a ghost`,
    makeHost: "Transfer host",
    makeGhost: "Make a ghost",
    mute: "Mute",
    unmute: "Unmute",
    remove: "Kick",
    ban: "Ban",
    copyFailed: (code: string) => `the browser would not copy it: the code is ${code}`,
    mode: "Mode",
    airLabel: "Hold",
    seconds: (seconds: number) => `${seconds} s`,
    /** How easily a new heart is won in "longest". */
    heartsLabel: "New hearts",
    hearts: { easy: "easy", medium: "medium", hard: "hard" } as Record<Hearts, string>,
    newHearts: (level: string) => `new hearts ${level}`,
    packs: "Packs",
    on: "on",
    off: "off",
    keepAKey: "keep a key to judge unlisted answers",
    chosen: "chosen",
    builtIn: "Built-in packs",
    all: "all",
    allLine: "All",
    none: "none",
    signInForOwn: "sign in to play packs of your own",
    /** How many prompts packs have for the play they are chosen for ("41 prompts"), or for each kind while that is not known ("41 · 12 swarm"). */
    prompts: (plays: Record<Play, number>, play?: Play) =>
      play ? `${plays[play]} ${plays[play] === 1 ? "prompt" : "prompts"}` : `${plays.normal} · ${plays.swarm} swarm`,
    /** Which packs a room plays: in a few words for the host's set-up ("3 built-in + 2"), and in full for the others. */
    packsShort: (built: number | "all", own: number) =>
      built ? `${built === "all" ? "" : `${built} `}built-in${own ? ` + ${own}` : ""}` : own ? `${own} of yours` : "none",
    packsFull: (built: number | "all", own: number) =>
      [
        built ? `${built === "all" ? "" : `${built} `}built-in ${built === 1 ? "pack" : "packs"}` : "",
        own ? `${own} of the host's ${own === 1 ? "pack" : "packs"}` : "",
      ]
        .filter(Boolean)
        .join(" + ") || "no packs",
    /** [name, how it is played] */
    modes: {
      deepest: ["Furthest", "10 prompts answered in turns, and the player who goes furthest wins"],
      longest: ["Longest", "two hearts each: running out of ammo costs one, rare answers win more, and the last human standing wins"],
      chaos: ["Chaos", "short holds: running out of ammo once puts a player out, and the last human standing wins"],
      swarm: ["Swarm", "10 prompts answered by everyone at once, as often as you can: shared answers split their points"],
    } as Record<Mode, [string, string]>,
    refusals: {
      "no-room": "no room has that code",
      full: `that room is full: a room holds ${MAX_PLAYERS} players`,
      "ghosts-full": `that room is full, ghosts too: a room holds ${MAX_GHOSTS} ghosts`,
      "no-place": `every place is taken: a room holds ${MAX_PLAYERS} players`,
      "no-divers": "everyone is a ghost: a round needs a player",
      "name-taken": "name is taken",
      "bad-name": `a name is up to ${NICKNAME_MAX} letters or digits`,
      "bad-suit": "there is no such suit",
      "not-host": "only the host sets up the room",
      "bad-settings": "the room cannot be set up that way",
      "no-packs": "no pack is chosen: choose some in the set-up",
      "no-prompts": "these packs have no prompt with an answer for everyone: choose others",
      banned: "the host of that room has banned you",
      "gives-answer": "that would give an answer away",
      muted: "the host has muted you",
    } as Record<Refusal, string>,
  },
};

export type Words = typeof en;
