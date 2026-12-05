// The built-in packs, for an admin. Its words are English in every language of the game (owner, 2026-11-24).
import { LANGUAGES, type Language } from "../../shared/language";
import type { SystemPackSummary, ZeData, ZePrompt, ZeSource } from "../../shared/types";
import type { Part, Step, Ui } from "./ui";

/** Of a refused file's problems, as many as fit on the shortest screen. */
const SHOWN_PROBLEMS = 4;
const SHOWN_PROMPTS = 4;
/** Short enough to sit beside "Language" on one line. */
const NAMES: Record<Language, string> = { en: "English", "zh-CN": "Simplified Chinese", "zh-TW": "Traditional Chinese" };

type Held = { file: File; removes: string[] };

/** How often the ZE data is read again while it is shown, so a refresh is seen to run and end. */
const ZE_REREAD_MS = 3000;
const NEXT_STATUS: Record<ZePrompt["status"], ZePrompt["status"]> = { proposed: "approved", approved: "dropped", dropped: "proposed" };

/** "just now", "12 min ago", "3 h ago", "2 d ago". */
function ago(at: string | null): string {
  if (!at) return "never";
  const minutes = Math.round((Date.now() - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} d ago`;
}

function stateOf(source: ZeSource): string {
  if (source.running) return "running";
  if (source.requested) return "queued";
  return source.ok === false ? `failed ${ago(source.finishedAt)}` : ago(source.finishedAt);
}

export class AdminPanel {
  private packs: SystemPackSummary[] = [];
  private language: Language = "en";
  private busy = false;
  /** Of the last upload: the files refused, each with its problems, and those that would remove prompts. */
  private refused: { name: string; problems: string[] }[] = [];
  private held: Held[] = [];
  /** The name of the held file that one more press of its "Replace anyway" uploads. */
  private doomed = "";
  private ze: ZeData = { sources: [], prompts: [] };
  private zeTimer: ReturnType<typeof setInterval> | undefined;

  constructor(private ui: Ui) {}

  get showing() {
    return this.ui.top === this.list;
  }

  show() {
    void this.load();
    this.ui.go(this.list);
  }

  private async load() {
    const res = await fetch("/api/admin/packs");
    if (res.ok) this.packs = (await res.json()) as SystemPackSummary[];
  }

  private list = (): Step => {
    const shift = (way: -1 | 1) => (this.language = LANGUAGES[(LANGUAGES.indexOf(this.language) + way + LANGUAGES.length) % LANGUAGES.length]!);
    const packs = this.packs.filter((pack) => pack.language === this.language);
    return {
      title: "Admin",
      busy: this.busy,
      rows: [
        { kind: "press", id: "language", label: "Language", value: NAMES[this.language], press: () => shift(1), shift },
        { kind: "gap" },
        // No note stands in for an empty list: a step keeps the room its words took, so the packs would come in under a gap.
        ...packs.map((pack): Part => ({
          kind: "press",
          id: `download:${pack.id}`,
          label: pack.name,
          value: `${pack.prompts} prompts · ${pack.plays.swarm} swarm`,
          says: `Download ${pack.name}`,
          press: () => Object.assign(document.createElement("a"), { href: `/api/admin/packs/${pack.language}/${pack.id}`, download: `${pack.id}.json` }).click(),
        })),
      ],
      foot: [
        { kind: "gap" },
        { kind: "press", id: "upload", label: "Upload packs", multiple: true, file: (files) => void this.upload(files) },
        { kind: "press", id: "ze", label: "ZE data", says: "The ZE data's sources and prompts", press: () => this.showZe() },
      ],
    };
  };

  private showZe() {
    void this.loadZe();
    clearInterval(this.zeTimer);
    this.zeTimer = setInterval(() => {
      if (this.ui.top === this.zeSources || this.ui.top === this.zePrompts) void this.loadZe();
      else clearInterval(this.zeTimer);
    }, ZE_REREAD_MS);
    this.ui.go(this.zeSources);
  }

  private async loadZe() {
    const res = await fetch("/api/admin/ze");
    if (res.ok) this.ze = (await res.json()) as ZeData;
  }

  /** Each source with how many prompts use it and when it last ran; pressing one asks zellion-scrape to refresh it now. */
  private zeSources = (): Step => {
    const approved = this.ze.prompts.filter((prompt) => prompt.status === "approved");
    return {
      title: "ZE data",
      busy: this.busy,
      rows: [
        ...this.ze.sources.flatMap((source): Part[] => [
          {
            kind: "press",
            id: `source:${source.name}`,
            label: source.name,
            value: `${source.name === "playing" ? "dive names" : `${source.usedBy} prompts`} · ${stateOf(source)}`,
            says: `${source.label}. Refetch now`,
            press: () => void this.refetch(source),
          },
          ...(source.ok === false && !source.running ? [{ kind: "note", text: source.result, bad: true } satisfies Part] : []),
        ]),
        { kind: "gap" },
        {
          kind: "press",
          id: "ze-prompts",
          label: "Prompts",
          value: `${approved.length} approved · ${approved.filter((prompt) => prompt.answers > 0).length} with answers`,
          press: () => this.ui.go(this.zePrompts),
        },
      ],
    };
  };

  /** Every prompt with its status and answers: pressing one moves it on, proposed → approved → dropped. */
  private zePrompts = (): Step => ({
    title: "ZE prompts",
    busy: this.busy,
    rows: this.ze.prompts.map((prompt): Part => ({
      kind: "press",
      id: `prompt:${prompt.id}`,
      label: `${prompt.num}. ${prompt.text}`,
      value: `${prompt.status} · ${prompt.template ? "template" : prompt.hasQuery ? `${prompt.answers}` : "no data"}`,
      says: `${prompt.text}: ${prompt.status}. Make it ${NEXT_STATUS[prompt.status]}`,
      danger: prompt.status === "dropped",
      press: () => void this.setStatus(prompt, NEXT_STATUS[prompt.status]),
    })),
  });

  private async refetch(source: ZeSource) {
    if (source.running || source.requested) return;
    const res = await fetch(`/api/admin/ze/sources/${encodeURIComponent(source.name)}`, { method: "POST" });
    if (res.ok) this.ze = (await res.json()) as ZeData;
  }

  private async setStatus(prompt: ZePrompt, status: ZePrompt["status"]) {
    this.busy = true;
    const res = await fetch(`/api/admin/ze/prompts/${encodeURIComponent(prompt.id)}`, { method: "POST", body: JSON.stringify({ status }) });
    if (res.ok) this.ze = (await res.json()) as ZeData;
    this.busy = false;
  }

  private result = (): Step => ({
    title: "Upload",
    busy: this.busy,
    rows: [
      ...this.held.flatMap((held): Part[] => [
        { kind: "note", text: `${held.file.name} would remove ${held.removes.length} prompts the pack has now`, warm: true },
        ...held.removes.slice(0, SHOWN_PROMPTS).map((text): Part => ({ kind: "note", text: `- ${text}` })),
        ...(held.removes.length > SHOWN_PROMPTS ? [{ kind: "note", text: `and ${held.removes.length - SHOWN_PROMPTS} more` } satisfies Part] : []),
        {
          kind: "press",
          id: `replace:${held.file.name}`,
          label: this.doomed === held.file.name ? "Sure?" : "Replace anyway",
          danger: this.doomed === held.file.name,
          press: () => void this.replace(held),
          left: () => this.busy || (this.doomed = ""),
        },
        { kind: "gap" },
      ]),
      ...this.refused.flatMap(({ name, problems }): Part[] => [
        { kind: "note", text: `${name} was not uploaded`, bad: true },
        ...problems.slice(0, SHOWN_PROBLEMS).map((text): Part => ({ kind: "note", text: `- ${text}` })),
        ...(problems.length > SHOWN_PROBLEMS ? [{ kind: "note", text: `and ${problems.length - SHOWN_PROBLEMS} more` } satisfies Part] : []),
        { kind: "gap" },
      ]),
    ],
  });

  /** One file at a time: what each did is told together at the end. */
  private async upload(files: File[]) {
    this.busy = true;
    this.refused = [];
    this.held = [];
    for (const file of files) await this.send(file, false);
    this.busy = false;
    if (this.refused.length || this.held.length) this.ui.go(this.result);
  }

  private async send(file: File, replace: boolean) {
    const url = `/api/admin/packs/${this.language}${replace ? "?replace=1" : ""}`;
    let body: SystemPackSummary[] | { problems: string[] } | { removes: string[] };
    try {
      body = (await (await fetch(url, { method: "POST", body: file })).json()) as typeof body;
    } catch {
      body = { problems: ["the server did not answer"] };
    }
    if (Array.isArray(body)) this.packs = body;
    else if ("problems" in body && !body.problems.length) return;
    else if ("removes" in body) this.held.push({ file, removes: body.removes });
    else this.refused.push({ name: file.name, problems: body.problems });
  }

  /** Replacing asks first: the second press in a row is the one that uploads. */
  private async replace(held: Held) {
    if (this.doomed !== held.file.name) {
      this.doomed = held.file.name;
      return;
    }
    this.busy = true;
    // The pressed row stays until the upload ends: the dots that show it waits are drawn after it.
    await this.send(held.file, true);
    this.held = this.held.filter((one) => one !== held);
    this.doomed = "";
    this.busy = false;
    if (!this.held.length && !this.refused.length) this.ui.back();
  }
}
