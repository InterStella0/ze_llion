/**
 * Makes the announcer's calls of a round's winner in src/web/sounds/announcer/: each line spoken by eSpeak NG in a low
 * voice, then crushed small, an old game's sampled voice: 11025 Hz and 5 bits, in 8-bit WAV files.
 *
 *     bun tools/announcer.ts
 *
 * Needs espeak-ng and ffmpeg on the PATH.
 */

const OUT = `${import.meta.dir}/../src/web/sounds/announcer`;

/** Each file and what it says. */
const LINES: Record<string, string> = {
  "humans-win": "Humans win!",
  "zombies-win": "Zombies win!",
};

const CRUSH = [
  "silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=1:stop_threshold=-45dB:stop_silence=0.05",
  "highpass=f=150",
  "loudnorm=I=-14:TP=-1",
  "aresample=11025",
  "acrusher=bits=5:mode=lin:mix=1:aa=0",
].join(",");

async function run(command: string[], stdin?: Uint8Array): Promise<Uint8Array> {
  const process = Bun.spawn(command, { stdin: stdin ?? "ignore", stdout: "pipe", stderr: "inherit" });
  const out = new Uint8Array(await new Response(process.stdout).arrayBuffer());
  if ((await process.exited) !== 0) throw new Error(`${command[0]} failed`);
  return out;
}

for (const [name, text] of Object.entries(LINES)) {
  const spoken = await run(["espeak-ng", "-v", "en-us+m7", "-p", "25", "-s", "135", "--stdout", text]);
  await run(["ffmpeg", "-v", "error", "-y", "-i", "pipe:0", "-af", CRUSH, "-ar", "11025", "-ac", "1", "-c:a", "pcm_u8", `${OUT}/${name}.wav`], spoken);
  console.log(`${name}.wav: ${JSON.stringify(text)}`);
}
