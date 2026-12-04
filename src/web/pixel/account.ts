import { MAX_KEY_LENGTH, PASSWORD_MAX, PROVIDERS, USERNAME_MAX, type Account, type Provider } from "../../shared/types";
import { inDiscord, openLink, signInThroughDiscord, siteAddress, siteHost } from "../discord";
import { t } from "../language";
import type { Part, Step, Ui } from "./ui";
import { forgetGuest, guestSuits } from "./wardrobe";

export class AccountPanel {
  account: Account | null = null;
  loaded: Promise<void>;
  /** The player's name on Discord, once Discord has said, inside it. */
  discordName: string | null = null;
  /** Whether players may sign in with Discord, as the server's config says. */
  discordSignIn = false;
  /** The name of the Discord user who signed in with Discord and has no account yet. */
  private waiting: string | null = null;
  private creating = false;
  private error = "";
  /** Good news, where `error` is bad. */
  private notice = "";
  /** "Delete account" was pressed once, and asks "Sure?". */
  private doomed = false;
  private busy = false;

  /** `changed` is called whenever the account is another one, or its key comes or goes. */
  constructor(
    private ui: Ui,
    private changed: () => void,
  ) {
    this.loaded = fetch("/api/account")
      .then((res) => res.json() as Promise<Account | null>)
      .then((account) => {
        this.account = account;
        changed();
      });
  }

  /** Called after a dive too, which may have used the keys and changed how they last went. */
  refresh() {
    if (this.busy) return;
    void fetch("/api/account")
      .then((res) => res.json() as Promise<Account | null>)
      .then((account) => {
        const other = account?.username !== this.account?.username;
        this.account = account;
        if (other) this.changed();
      });
  }

  /** What the title menu says when keys failed the last time they were used. Short, to fit under the menu on a low screen. */
  trouble(): string | undefined {
    const failed = PROVIDERS.filter((provider) => this.account?.failed[provider]).length;
    if (failed) return t().account.trouble(failed);
  }

  show(key?: Provider) {
    this.creating = false;
    this.error = "";
    this.notice = "";
    this.doomed = false;
    this.ui.go(key && this.account ? this.keys[key] : this.step);
  }

  /** Inside Discord: signs in to the account that has the player's Discord, or learns that none has it yet. */
  async throughDiscord() {
    if (this.busy) return;
    this.busy = true;
    // Discord refuses when the player declines to let the game know who they are.
    const entry = await signInThroughDiscord().catch(() => ({ error: t().account.discordOutcomes.cancelled }));
    this.busy = false;
    if ("error" in entry) {
      this.error = entry.error;
      return;
    }
    this.error = "";
    this.discordName = entry.name;
    this.waiting = entry.account ? null : entry.name;
    const other = entry.account?.username !== this.account?.username;
    this.account = entry.account;
    if (other) this.changed();
  }

  /** The website is back from Discord's sign-in page, and its address says how that went. */
  async landed(outcome: string) {
    const words = t().account;
    const bad: Record<string, string> = { cancelled: words.discordOutcomes.cancelled, taken: words.discordTaken, other: words.otherDiscord, failed: words.discordFailed };
    if (outcome === "new") this.waiting = (await (await fetch("/api/discord/waiting")).json()) as string | null;
    else if (outcome !== "linked" && !bad[outcome]) return;
    this.show();
    if (outcome === "linked") this.notice = words.discordOutcomes.linked;
    else if (outcome === "new" && !this.waiting) this.error = words.discordAgain;
    else this.error = bad[outcome] ?? "";
  }

  private keyStep(provider: Provider): Step {
    const kept = this.account?.keys[provider];
    const failed = this.account?.failed[provider];
    const field = `${provider}-key`;
    const words = t().account;
    const trouble = failed && words.failed(words.failures[failed].what, words.failures[failed].fix);
    const about = kept ? words.kept : words.keys[provider].use;
    return {
      title: words.keys[provider].name,
      busy: this.busy,
      rows: [
        // Not a password field, or the browser would offer the account's password for it. It is drawn as dots anyway.
        { kind: "field", id: field, label: words.apiKey, max: MAX_KEY_LENGTH, dots: true, autocomplete: "off" },
        { kind: "note", text: this.error || trouble || about, bad: this.error !== "" || !!trouble },
        [
          { kind: "press", id: "keep", label: words.keep, press: () => void this.setKey(provider, { method: "PUT", body: JSON.stringify({ key: this.ui.value(field) }) }) },
          ...(kept ? [{ kind: "press", id: "forget", label: words.forget, press: () => void this.setKey(provider, { method: "DELETE" }) } as Part] : []),
        ],
      ],
    };
  }

  private keys: Record<Provider, () => Step> = { anthropic: () => this.keyStep("anthropic"), jev: () => this.keyStep("jev") };

  private step = (): Step => {
    const account = this.account;
    const words = t().account;
    const refusal: Part[] = this.error ? [{ kind: "note", text: this.error, bad: true }] : [];
    if (account) {
      return {
        title: account.username,
        busy: this.busy,
        rows: [
          ...PROVIDERS.map((provider): Part => ({
            kind: "press",
            id: provider,
            label: `${words.keys[provider].name}${account.failed[provider] ? ` ~ ${words.failures[account.failed[provider]].short}` : account.keys[provider] ? ` ~ ${words.keptShort}` : ""}`,
            press: () => {
              this.error = "";
              this.ui.go(this.keys[provider]);
            },
          })),
          ...this.linking(account),
          ...refusal,
          ...(this.notice ? [{ kind: "note", text: this.notice } satisfies Part] : []),
          { kind: "gap" },
          { kind: "press", id: "leave", label: words.signOut, press: () => void this.send() },
          {
            kind: "press",
            id: "delete",
            label: this.doomed ? t().packs.sure : words.deleteAccount,
            danger: this.doomed,
            press: () => void this.deleteAccount(),
            left: () => (this.doomed = false),
          },
          ...(this.doomed ? [{ kind: "note", text: words.deleteWhat, bad: true } satisfies Part] : []),
        ],
      };
    }
    // Inside Discord nobody is asked for a password: a page in Discord that asks for one looks like a trap.
    if (inDiscord && this.discordSignIn) return this.discordStep(refusal);
    const waiting: Part[] = this.waiting
      ? [
          { kind: "note", text: words.discordNew(this.waiting) },
          { kind: "press", id: "discord-create", label: words.createDiscord, press: () => void this.createWithDiscord() },
          { kind: "note", text: words.discordOrSignIn },
        ]
      : [];
    const discord: Part[] =
      this.discordSignIn && !this.waiting ? [{ kind: "press", id: "discord", label: words.signInDiscord, press: () => location.assign("/api/discord/start") }] : [];
    return {
      title: this.creating ? words.newAccount : words.signIn,
      busy: this.busy,
      rows: [
        ...waiting,
        { kind: "field", id: "username", label: words.name, max: USERNAME_MAX, autocomplete: "username" },
        { kind: "field", id: "password", label: words.password, max: PASSWORD_MAX, dots: true, password: true, autocomplete: this.creating ? "new-password" : "current-password" },
        ...refusal,
        { kind: "gap" },
        { kind: "press", id: "send", label: this.creating ? words.create : words.signIn, submit: true, press: () => void this.send() },
        {
          kind: "press",
          id: "other",
          label: this.creating ? words.haveOne : words.newHere,
          press: () => {
            this.creating = !this.creating;
            this.error = "";
          },
        },
        ...discord,
      ],
    };
  };

  /** On the website, an account links Discord, or unlinks it if it has a password to sign in with instead. */
  private linking(account: Account): Part[] {
    const words = t().account;
    if (inDiscord || !this.discordSignIn) return [];
    if (!account.discord) return [{ kind: "press", id: "link", label: words.linkDiscord, press: () => location.assign("/api/discord/start") }];
    return account.password ? [{ kind: "press", id: "unlink", label: words.unlinkDiscord, press: () => void this.unlink() }] : [];
  }

  private discordStep(refusal: Part[]): Step {
    const words = t().account;
    const again: Part = { kind: "press", id: "discord", label: this.waiting ? words.linkedIt : words.signInDiscord, press: () => void this.throughDiscord() };
    if (!this.waiting) return { title: words.signIn, busy: this.busy, rows: [again, ...refusal] };
    return {
      title: words.signIn,
      busy: this.busy,
      rows: [
        { kind: "note", text: words.discordNew(this.waiting) },
        { kind: "press", id: "discord-create", label: words.createDiscord, press: () => void this.createWithDiscord() },
        { kind: "gap" },
        { kind: "press", id: "link-here", label: words.linkHere, press: () => openLink(siteAddress()) },
        { kind: "note", text: words.linkHereHow(siteHost()) },
        again,
        ...refusal,
      ],
    };
  }

  private async createWithDiscord() {
    const res = await this.ask("/api/discord/create", { method: "POST", body: JSON.stringify({ guest: guestSuits() }) });
    if (!res) return;
    forgetGuest();
    this.entered((await res.json()) as Account);
  }

  private async deleteAccount() {
    if (!this.doomed) return void (this.doomed = true);
    this.doomed = false;
    if (!(await this.ask("/api/account/delete", { method: "POST" }))) return;
    this.account = null;
    this.changed();
    this.ui.close();
  }

  private async unlink() {
    const res = await this.ask("/api/discord/unlink", { method: "POST" });
    if (res) this.account = (await res.json()) as Account;
  }

  /** Signed in, the player goes back to where they came from. */
  private entered(account: Account) {
    this.waiting = null;
    this.account = account;
    this.ui.clear("password");
    this.changed();
    if (this.ui.top === this.step) this.ui.back();
  }

  private async ask(path: string, request: RequestInit): Promise<Response | null> {
    if (this.busy) return null;
    this.busy = true;
    this.notice = "";
    const res = await fetch(path, request);
    this.busy = false;
    this.error = res.ok ? "" : ((await res.json()) as { error: string }).error;
    return res.ok ? res : null;
  }

  private async setKey(provider: Provider, request: RequestInit) {
    const res = await this.ask(`/api/account/key/${provider}`, request);
    if (!res) return;
    this.account = (await res.json()) as Account;
    this.ui.clear(`${provider}-key`);
    this.ui.focus(`${provider}-key`);
    this.changed();
  }

  private async send() {
    const leaving = this.account !== null;
    // A new account takes the guest's suits; signing in to one that exists leaves them to come back after signing out.
    const creating = !leaving && this.creating;
    const res = await this.ask(`/api/account/${leaving ? "signout" : creating ? "signup" : "signin"}`, {
      method: "POST",
      body: leaving ? null : JSON.stringify({ username: this.ui.value("username"), password: this.ui.value("password"), ...(creating ? { guest: guestSuits() } : {}) }),
    });
    if (!res) return;
    if (creating) forgetGuest();
    if (!leaving) return this.entered((await res.json()) as Account);
    this.account = null;
    this.changed();
    this.ui.close();
  }
}
