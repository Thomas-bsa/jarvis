import type { LiveAttempt, LiveTicket } from "@/core/types";
import { base64ToPcm, pcmToBase64 } from "./audio";
import { post, type LineContext, type LineEvents, type TalkLine, type ToolAnswer } from "./line";
import { closeReason, hear, micClosed, readMessage, say, see, type ServerMessage } from "./wire";

const SETUP_TIMEOUT = 9000;
const BACKLOG = 120; // slices of 40 ms kept while the line is being repaired
const SILENT = "A".repeat(1708); // 40 ms of nothing: tells Gemini we are still there

/** The live conversation: sound goes both ways without waiting for turns. */
export class DirectLine implements TalkLine {
  readonly kind = "direct" as const;
  private events: LineEvents;
  private context: LineContext;
  private ticket: LiveTicket | null;
  private ws: WebSocket | null = null;
  private index = 0;
  private handle: string | null = null;
  private live = false;
  private closed = false;
  private repairing = false;
  private cuts: number[] = [];
  private failures: { label: string; reason: string }[] = [];
  private waiting: object[] = [];
  private leaving: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private lastSent = 0;
  /** Changes when Gemini has forgotten the session: older tool calls mean nothing to it. */
  private epoch = 0;
  private asked = new Map<string, number>();

  constructor(events: LineEvents, context: LineContext, ticket: LiveTicket | null) {
    this.events = events;
    this.context = context;
    this.ticket = ticket;
  }

  private get attempt(): LiveAttempt {
    return this.ticket!.attempts[this.index];
  }

  async open(): Promise<void> {
    this.ticket ??= await post<LiveTicket>("/api/voix/session", {});
    if (this.closed) return;
    await this.connect(false);
    this.heartbeat = setInterval(() => {
      // Gemini hangs up after two minutes without a sign of life.
      if (this.live && Date.now() - this.lastSent > 20000) this.send(hear(SILENT));
    }, 5000);
  }

  /** Tries every remaining way in, best first. */
  private async connect(again: boolean): Promise<void> {
    while (!this.closed && this.index < this.ticket!.attempts.length) {
      const reason = await this.dial(this.setup());
      if (this.closed) return;
      if (!reason) {
        if (!again || this.failures.length) this.report(this.attempt.label);
        if (again && !this.handle) this.epoch++;
        this.live = true;
        this.repairing = false;
        this.events.ready({ model: this.attempt.model, again });
        const backlog = this.waiting;
        this.waiting = [];
        backlog.forEach((m) => this.send(m));
        return;
      }
      if (this.handle) {
        // The interrupted session cannot be found again: start afresh, with a recap.
        this.handle = null;
        continue;
      }
      this.giveUp(reason);
    }
    if (this.closed) return;
    this.report(null);
    const last = this.failures[this.failures.length - 1]?.reason ?? "aucune ligne";
    this.shut();
    this.events.lost(last, /quota/.test(last) ? "quota" : undefined);
  }

  /** On to the next way in. An exhausted model is exhausted whatever the options, web search aside: it has its own quota. */
  private giveUp(reason: string) {
    const { model, label } = this.attempt;
    const { attempts } = this.ticket!;
    const all = /quota/.test(reason) && !label.includes("+web");
    do this.failures.push({ label: attempts[this.index++].label, reason });
    while (all && attempts[this.index]?.model === model);
  }

  private setup(): Record<string, unknown> {
    const setup = structuredClone(this.attempt.setup) as Record<string, unknown>;
    setup.sessionResumption = this.handle ? { handle: this.handle } : {};
    // Gemini knows nothing of a talk that began elsewhere: on a lost session, or with another voice.
    if (!this.handle) {
      const recap = this.context
        .lines()
        .slice(-12)
        .map((l) => `${l.who === "moi" ? "La personne" : "Toi"} : ${l.text}`)
        .join("\n");
      if (recap) {
        const system = setup.systemInstruction as { parts: { text: string }[] };
        system.parts.push({ text: `# Conversation en cours\nLa ligne a été coupée une seconde. Reprends naturellement, sans saluer de nouveau.\n${recap}` });
      }
    }
    return setup;
  }

  /** Opens one connection. Resolves to null when Gemini is listening, or to what went wrong. */
  private dial(setup: object): Promise<string | null> {
    return new Promise((done) => {
      const ws = new WebSocket(this.ticket!.url);
      ws.binaryType = "arraybuffer";
      this.ws = ws;
      let settled = false;
      const settle = (reason: string | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (reason) {
          if (this.ws === ws) this.ws = null;
          ws.close();
        }
        done(reason);
      };
      const timer = setTimeout(() => settle("pas de réponse"), SETUP_TIMEOUT);
      let chain = Promise.resolve();
      ws.onopen = () => ws.send(JSON.stringify({ setup }));
      ws.onerror = () => settle("connexion impossible");
      ws.onclose = (e) => {
        const reason = closeReason(e.code, e.reason);
        if (!settled) settle(reason);
        else if (this.ws === ws) this.dropped(e.code, reason);
      };
      ws.onmessage = (e) => {
        // One after the other: words and sound must not overtake each other.
        chain = chain.then(async () => {
          const m = await readMessage(e.data).catch(() => null);
          if (!m || this.ws !== ws) return;
          if (m.setupComplete) return settle(null);
          if (m.error && !settled) return settle(m.error.message ?? "refus");
          this.receive(m);
        });
      };
    });
  }

  private receive(m: ServerMessage) {
    const c = m.serverContent;
    if (c) {
      if (c.interrupted) this.events.interrupted();
      if (c.interimInputTranscription?.text) this.events.heard(c.interimInputTranscription.text, true);
      if (c.inputTranscription?.text) this.events.heard(c.inputTranscription.text, false);
      for (const p of c.modelTurn?.parts ?? []) {
        const d = p.inlineData;
        if (d?.data && (!d.mimeType || d.mimeType.startsWith("audio/"))) {
          this.events.audio(base64ToPcm(d.data), Number(/rate=(\d+)/.exec(d.mimeType ?? "")?.[1] ?? 24000));
        }
      }
      if (c.outputTranscription?.text) this.events.said(c.outputTranscription.text);
      const links = (c.groundingMetadata?.groundingChunks ?? []).flatMap((g) => (g.web?.uri ? [{ title: g.web.title ?? g.web.uri, url: g.web.uri }] : []));
      if (links.length) this.events.sources(links);
      if (c.turnComplete) {
        this.events.turn();
        if (this.leaving) this.renew();
      }
    }
    const calls = m.toolCall?.functionCalls?.map((f) => ({ id: f.id ?? "", name: f.name ?? "", args: f.args ?? {} }));
    if (calls?.length) {
      for (const call of calls) this.asked.set(call.id, this.epoch);
      this.events.tools(calls);
    }
    if (m.toolCallCancellation?.ids?.length) this.events.cancelled(m.toolCallCancellation.ids);
    if (m.sessionResumptionUpdate?.resumable && m.sessionResumptionUpdate.newHandle) this.handle = m.sessionResumptionUpdate.newHandle;
    if (m.goAway && !this.leaving) {
      // Gemini will soon close this connection: move to a new one between two sentences.
      const left = Number.parseFloat(m.goAway.timeLeft ?? "") || 10;
      this.leaving = setTimeout(() => this.renew(), Math.max(500, (left - 4) * 1000));
    }
  }

  private renew() {
    if (this.leaving) clearTimeout(this.leaving);
    this.leaving = null;
    const old = this.ws;
    this.ws = null;
    old?.close();
    void this.repair();
  }

  private dropped(code: number, reason: string) {
    if (this.closed || this.repairing) return;
    const now = Date.now();
    this.cuts = [...this.cuts.filter((t) => now - t < 60000), now];
    // Refused in the middle of a conversation (quota, forbidden search…): try the next way.
    const refused = ![1000, 1001, 1005, 1006, 1012].includes(code);
    if (refused || this.cuts.length > 3) {
      if (/quota/.test(reason) || this.cuts.length > 1) this.handle = null;
      if (this.handle) this.failures.push({ label: this.attempt.label, reason });
      else this.giveUp(reason);
    }
    void this.repair();
  }

  private async repair() {
    this.repairing = true;
    this.live = false;
    this.events.repairing();
    try {
      if (this.ticket!.expires - Date.now() < 60000) {
        const pass = await post<{ url: string; expires: number }>("/api/voix/session", { renouveler: true });
        this.ticket = { ...this.ticket!, ...pass };
      }
      await this.connect(true);
    } catch (e) {
      if (!this.closed) {
        this.shut();
        this.events.lost((e as Error).message);
      }
    }
  }

  private send(message: object) {
    if (!this.live || this.ws?.readyState !== WebSocket.OPEN) {
      this.waiting.push(message);
      if (this.waiting.length > BACKLOG) this.waiting.shift();
      return;
    }
    this.lastSent = Date.now();
    this.ws.send(JSON.stringify(message));
  }

  hear(pcm: Int16Array) {
    this.send(hear(pcmToBase64(pcm)));
  }
  say(text: string) {
    this.send(say(text));
  }
  see(jpeg: string) {
    if (this.live) this.send(see(jpeg)); // a late picture is worth nothing
  }
  /** The microphone was cut: whatever was being said is over. */
  pause() {
    if (this.live) this.send(micClosed);
  }

  answer(all: ToolAnswer[]) {
    const known = (a: ToolAnswer) => this.asked.get(a.id) === this.epoch;
    for (const a of all.filter((x) => !known(x))) this.say(`(Résultat de ${a.name}, demandé avant la coupure : ${a.message})`);
    const answers = all.filter(known);
    answers.forEach((a) => this.asked.delete(a.id));
    if (!answers.length) return;
    const async = this.attempt.async;
    this.send({
      toolResponse: {
        functionResponses: answers.map((a) => ({
          ...(a.id ? { id: a.id } : {}),
          name: a.name,
          response: { [a.ok ? "output" : "error"]: a.message },
          ...(async && a.timing ? { scheduling: a.timing } : {}),
        })),
      },
    });
  }

  private report(ok: string | null) {
    const echecs = this.failures.splice(0);
    void fetch("/api/voix/session", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok, echecs }),
      keepalive: true,
    }).catch(() => {});
  }

  private shut() {
    this.closed = true;
    this.live = false;
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.leaving) clearTimeout(this.leaving);
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
  close() {
    this.shut();
  }
}
