import type { Line } from "@/core/types";

// The device keeps a conversation until the server says it has it. A tunnel, a closed tab,
// a phone that freezes its pages: none of them may make Delta forget.

export interface Kept {
  id: string;
  debut: string;
  /** When its last word was said. */
  vers: string;
  lignes: Line[];
  fin: boolean;
}

const KEY = "delta-conversation:";
const WEEK = 7 * 24 * 3600 * 1000;
/** Browsers deliver no more than this for a page that closes. */
const PARTING = 60000;

export class Notebook {
  private owed = new Map<string, Kept>();

  /** Finds what an earlier visit could not send. */
  restore() {
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(KEY)) continue;
        const talk = JSON.parse(localStorage.getItem(key) ?? "null") as Kept | null;
        if (talk?.id && Array.isArray(talk.lignes) && Date.now() - Date.parse(talk.vers) < WEEK) this.owed.set(talk.id, talk);
        else localStorage.removeItem(key);
      }
    } catch {}
  }

  write(talk: Kept) {
    this.owed.set(talk.id, talk);
    try {
      localStorage.setItem(KEY + talk.id, JSON.stringify(talk));
    } catch {}
  }

  /** The most recent conversation the server may not know yet. */
  get latest(): Kept | null {
    return [...this.owed.values()].sort((a, b) => b.vers.localeCompare(a.vers))[0] ?? null;
  }

  async send(id: string): Promise<void> {
    const talk = this.owed.get(id);
    if (!talk) return;
    const body = JSON.stringify(talk);
    const res = await fetch("/api/conversation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: new Blob([body]).size < PARTING,
    }).catch(() => null);
    if (res?.ok) this.settle(talk);
  }
  sendAll() {
    for (const id of this.owed.keys()) void this.send(id);
  }

  /** The server has it. More may have been said in the meantime: that stays to be sent. */
  settle(talk: Kept) {
    if (this.owed.get(talk.id) !== talk) return;
    this.owed.delete(talk.id);
    try {
      localStorage.removeItem(KEY + talk.id);
    } catch {}
  }

  /** The page closes or goes to sleep: the browser delivers these for us, without an answer. */
  leave() {
    for (const talk of this.owed.values()) {
      const body = new Blob([JSON.stringify(talk)], { type: "application/json" });
      if (body.size < PARTING) navigator.sendBeacon("/api/conversation", body);
    }
  }
}
