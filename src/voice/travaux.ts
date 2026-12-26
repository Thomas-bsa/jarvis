// Long searches go on by themselves, on the server. The device keeps an eye on them, to
// tell when they are done, even if the page was reloaded in the meantime.

const KEY = "delta-travaux";
const PACE = 6000;
const DAY = 24 * 3600 * 1000;

export interface Work {
  id: string;
  title: string;
  since: number;
  /** "2 questions sur 5" */
  step: string;
}

/** What the server says of a search. */
export interface Progress {
  id: string;
  etat: "cherche" | "ecrit" | "fini" | "rate";
  titre: string;
  etape: string;
  /** Once finished: what to say, what to show, and the note that keeps it. */
  resume?: string;
  rapport?: string;
  note?: string | null;
}

export class Works {
  private list: Work[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private onChange: (list: Work[]) => void;
  private onEnd: (p: Progress) => void;

  constructor(onChange: (list: Work[]) => void, onEnd: (p: Progress) => void) {
    this.onChange = onChange;
    this.onEnd = onEnd;
  }

  restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Work[];
      this.set(saved.filter((w) => Date.now() - w.since < DAY));
    } catch {}
  }

  follow(id: string, title: string) {
    if (this.list.some((w) => w.id === id)) return;
    this.set([...this.list, { id, title, since: Date.now(), step: "" }]);
  }
  forget(id: string) {
    this.set(this.list.filter((w) => w.id !== id));
  }

  private set(list: Work[]) {
    this.list = list;
    try {
      if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
      else localStorage.removeItem(KEY);
    } catch {}
    this.onChange(list);
    if (list.length && !this.timer) this.timer = setTimeout(() => void this.look(), PACE);
  }

  private async look() {
    const ids = this.list.map((w) => w.id);
    // A page in the background asks nothing: a notification will tell.
    const found =
      document.visibilityState === "hidden"
        ? null
        : await fetch(`/api/travaux?ids=${ids.join(",")}`)
            .then((r) => (r.ok ? (r.json() as Promise<{ travaux: Progress[] }>) : null))
            .catch(() => null);
    this.timer = null;
    if (!found) return this.set(this.list);
    const over = found.travaux.filter((p) => p.etat === "fini" || p.etat === "rate");
    this.set(
      this.list.flatMap((w) => {
        const p = found.travaux.find((x) => x.id === w.id);
        // Gone from the server: nothing more to wait for.
        if (ids.includes(w.id) && (!p || over.includes(p))) return [];
        return [p ? { ...w, step: p.etape } : w];
      })
    );
    over.forEach(this.onEnd);
  }
}
