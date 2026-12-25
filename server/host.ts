import { randomUUID } from "node:crypto";
import { version } from "./version";
import { platform } from "node:os";
import { view, type Change, type Compose, type Remote, type Reply, type View } from "../shared/switchboard";
import { Denied, routeAllowed, validateProject, type Api } from "./access";
import { connect, fingerprint, pair, type Profile, type State } from "./device.js";
import type { Request } from "../shared/management";
import { checkRelease } from "./hub-release";
import { manage, pairedClient, readHub } from "./management";
import { discover, projectsFor } from "./projects";
import { report } from "./log";
import { transmit, type Caller, type Client, type Session } from "./messages";
import { receive } from "./receive";
import { initial, Store } from "./store";

function publishable(store: Store, state: State): Profile {
  const { profile: { description, tags }, paused } = store.current;
  const endpoints = projectsFor(store, state).flatMap(p => {
    if (paused || p.mode === "off" || state.excluded?.includes(p.project) ||
        (!state.allowAll && !Object.hasOwn(state.self.projects, p.project))) return [];
    if (state.allowAll && !p.agents.length && p.project !== "general" &&
        !store.current.projects.some(saved => saved.project === p.project)) return [];
    return [{address: "owner", agentId: ""}, ...p.agents].map(({address, agentId}) => ({
      project: p.project, address, title: address === "owner" ? "Inbox" :
        (state.allowAll && store.opened.get(agentId)?.title) || address,
      capabilities: ["message", "ask", "delegate", "reply"],
    }));
  });
  return { description, tags, platform: platform(), endpoints };
}

export class Host {
  private api?: Api;
  private client?: Client;
  private state?: State;
  private timer?: ReturnType<typeof setInterval>;
  private unwatch?: () => void;
  private status = "Not paired";
  private warning = "";
  private published = "";
  private readonly boot = randomUUID();
  private reportedTo?: Client;
  private nextDiscovery = 0;
  private running?: Promise<void>;
  private again = false;
  private sending = false;
  private stopped = false;

  constructor(readonly store = new Store()) {}

  start(): void {
    const { credentials } = this.store.current;
    if (credentials) {
      this.client = connect(credentials);
      this.status = "Connecting";
      void this.refresh();
    }
    this.timer = setInterval(() => { void this.refresh(); }, 15000);
  }

  stop(): void {
    this.stopped = true;
    clearInterval(this.timer);
    this.unwatch?.();
    this.client = undefined;
    this.api = undefined;
  }

  attach(api: Api): void {
    const waiting = !this.api;
    this.api = api;
    if (waiting && (this.state?.allowAll || this.store.current.entries.some(e => e.status === "Waiting for Paseo"))) void this.refresh();
  }

  private disconnect(status: string): void {
    this.store.opened.clear();
    this.nextDiscovery = 0;
    this.store.update(initial(this.store.current.revision + 1));
    this.unwatch?.();
    this.unwatch = this.client = this.state = undefined;
    this.published = this.warning = "";
    this.status = status;
  }

  release(id: string) {
    const { credentials } = this.store.current;
    const client = pairedClient(this.client, credentials?.id, id);
    return checkRelease(client, credentials!.url);
  }

  hub(id: string) {
    return readHub(pairedClient(this.client, this.store.current.credentials?.id, id));
  }

  async manage(input: Request) {
    const client = pairedClient(this.client, this.store.current.credentials?.id, input.host);
    const result = await manage(client, input);
    if (this.client === client && !result.error) await this.refresh();
    return result;
  }

  async read(): Promise<View> {
    const active = projectsFor(this.store, this.state);
    const { credentials, revision, paused, profile, projects, entries } = this.store.current;
    const device = credentials ? { url: credentials.url, name: credentials.name, id: credentials.id,
      fingerprint: await fingerprint(credentials.key) } : null;
    return view.parse({ device, ssh: this.store.current.ssh.map(({ project, name, host }) => ({ project, name, host })), revision, paused, profile, projects, status: paused ? "Paused" : this.status,
      admin: !!this.state?.admin, allowAll: !!this.state?.allowAll,
      self: this.state?.self ?? null, peers: this.state?.peers ?? [], warning: this.warning,
      entries: entries.filter(e => {
        if (!this.state || paused || e.expires <= Date.now() || ["dispatch", "decision"].includes(e.kind)) return false;
        const p = active.find(p => p.project === e.project);
        return p && routeAllowed(this.state, p, e, e.incoming) && (e.local === "owner" ||
          p.agents.some(a => a.address === e.local && a.agentId === e.agentId));
      }).slice(-100) });
  }

  private failure(error: unknown): void {
    const code = (error as { status?: number })?.status;
    if (code === 401) return this.disconnect("Revoked");
    this.state = undefined;
    this.published = this.warning = "";
    this.status = code === 409 ? "Awaiting approval" : code === 403 ? "Hub paused" : code === 423 ? "Locked" :
      code === 503 ? "Hub lockdown" : "Reconnecting";
    if (code !== 409) report("Sync failed", error);
  }

  async session(): Promise<Session> {
    const client = this.client;
    const { revision, credentials, paused } = this.store.current;
    if (!client || !credentials || paused) throw new Denied("Switchboard unavailable.");
    const check = () => {
      if (client !== this.client || revision !== this.store.current.revision) throw new Denied("Access changed. Refresh and retry.");
    };
    let state: State;
    try {
      state = await client.state();
      if (state.self.id !== credentials.id) throw new Denied("Check the host identity.");
    } catch (error) {
      check();
      this.failure(error);
      throw error;
    }
    check();
    return { store: this.store, client, state, check };
  }

  private async sync(): Promise<void> {
    const { revision, paused } = this.store.current;
    const client = this.client;
    if (!client || paused || this.stopped) return;
    let session: Session | undefined;
    try {
      session = await this.session();
      session.check();
      if (session.state.updates && this.reportedTo !== client) {
        try {
          const os = platform();
          await client.reportVersion({ version, boot: this.boot,
            platform: (os === "linux" || os === "darwin" || os === "win32") && process.getuid?.() !== 0 ? os : "manual" });
          this.reportedTo = client;
        } catch (error) {
          report("Plugin version report failed", error);
        }
        session.check();
      }
      if (!session.state.allowAll) {
        this.store.opened.clear();
        this.nextDiscovery = 0;
      } else if (this.api && Date.now() >= this.nextDiscovery) {
        await discover(this.store, session.state, this.api, session.check);
        this.nextDiscovery = Date.now() + 15000;
      } else if (!this.api && session.state.self.endpoints.some(e => e.address.startsWith("agent-"))) {
        // Keep queued agent mail intact until Paseo gives the plugin its API.
        this.state = session.state;
        this.status = "Connected";
        return;
      }
      const profile = publishable(this.store, session.state);
      const text = JSON.stringify(profile);
      if (text !== this.published) {
        await client.publish(profile);
        session.check();
        this.published = text;
        session.state.self.endpoints = profile.endpoints;
      }
      this.state = session.state;
      this.status = "Connected";
      this.unwatch ??= client.watch(() => { void this.refresh(); });
      const warning = await receive(session, this.api);
      session.check();
      this.warning = warning;
    } catch (error) {
      if (!session || revision !== this.store.current.revision || client !== this.client) return;
      if (this.state === session.state && !(error as { status?: number })?.status) {
        report("Refresh incomplete", error);
        this.warning = "Sync incomplete. Check the hub and Dispatch connection.";
      } else this.failure(error);
    }
  }

  refresh(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.sync().finally(() => {
      this.running = undefined;
      if (this.again) { this.again = false; void this.refresh(); }
    });
    return this.running;
  }

  async send(project: string, input: Compose | Reply | Remote, caller?: Caller) {
    if (this.sending) throw new Denied("Another message is sending. Retry shortly.");
    this.sending = true;
    const client = this.client;
    try {
      return await transmit(await this.session(), project, input, caller);
    } catch (error) {
      if (client === this.client && (error as { status?: number })?.status === 401) this.failure(error);
      throw error;
    } finally {
      this.sending = false;
    }
  }

  private async apply(revision: number, change: Change): Promise<void> {
    const data = this.store.current;
    if (revision !== data.revision) throw new Denied("Settings changed. Refresh and retry.");
    const next = revision + 1;
    if (change.action === "refresh") { this.nextDiscovery = 0; return this.refresh(); }
    if (change.action === "disconnect") return this.disconnect("Not paired");
    if (change.action === "pair") {
      if (data.credentials) throw new Denied("Disconnect the current host first.");
      const credentials = await pair(change.url, change.code, change.name, "host");
      if (this.store.current.revision !== revision) throw new Denied("Pairing changed.");
      this.store.update({ revision: next, credentials });
      this.client = connect(credentials);
      this.status = "Connecting";
      return this.refresh();
    }
    if (!data.credentials) throw new Denied("Pair this host first.");
    if (change.action === "remote" || change.action === "send" || change.action === "reply") {
      await this.send(change.project, change);
      return;
    }
    if (change.action === "ssh-add" || change.action === "ssh-remove") {
      const { project, name } = change.action === "ssh-add" ? change.job : change;
      const ssh = data.ssh.filter(j => j.project !== project || j.name !== name);
      if (change.action === "ssh-add") {
        if (this.state?.self.projects[project] !== "full") throw new Denied("Full project access required.");
        if (ssh.length !== data.ssh.length || ssh.length >= 64) throw new Denied("Check the job name and limit.");
        ssh.push(change.job);
      }
      this.store.update({ revision: next, ssh });
      return;
    }
    if (change.action === "pause") {
      this.store.update({ revision: next, paused: change.paused, entries: data.entries.filter(e => !e.remote) });
      this.unwatch?.();
      this.unwatch = undefined;
      this.published = "";
      if (change.paused) {
        this.state = undefined;
        return;
      }
    } else if (change.action === "profile") {
      const { description, tags } = change.profile;
      if (Buffer.byteLength(description) > 1024 || tags.some(t => Buffer.byteLength(t) > 80)) throw new Denied("Shorten description or tags.");
      this.store.update({ revision: next, profile: change.profile });
    } else {
      const slug = change.action === "remove" ? change.project : change.project.project;
      const projects = data.projects.filter(p => p.project !== slug);
      if (change.action === "project") projects.push(validateProject(projects, change.project, this.state?.allowAll));
      const entries = data.entries.filter(e => e.project !== slug || (change.action !== "remove" && !e.remote));
      const ssh = change.action === "remove" ? data.ssh.filter(j => j.project !== slug) : data.ssh;
      this.store.update({ revision: next, projects, entries, ssh });
    }
    void this.refresh();
  }

  async change(revision: number, change: Change) {
    let error = "";
    try {
      await this.apply(revision, change);
    } catch (reason) {
      if (!(reason instanceof Denied)) report("Change failed", reason);
      error = reason instanceof Denied ? reason.message : change.action === "pair" ? "Check the hub URL, name and code." :
        "Change unconfirmed. Refresh before retrying.";
    }
    return { view: await this.read(), error };
  }
}
