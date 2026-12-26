import { hostOf, unnumbered } from "./citations";
import { clip } from "./text";
import { clock, dayOf, hourOf, longDay, nearDay, noAnswer } from "./time";
import type { Day, NewPanel } from "./types";

// What the board shows, told in a Telegram message.

export interface Button {
  text: string;
  /** A page, or what Delta receives when the button is touched. */
  url?: string;
  callback_data?: string;
}

export interface Told {
  /** Markdown. */
  text: string;
  buttons?: Button[];
}

const web = (url: string) => /^https?:\/\//.test(url);
const round = (n: number) => `${Math.round(n)}°`;

/** Null when the panel has nothing to say away from the screen. */
export function tell(p: NewPanel, today: Day): Told | null {
  const title = `**${p.title}**`;
  switch (p.kind) {
    case "tableau":
      return { text: `${title}\n\n${p.markdown}` };
    case "agenda": {
      const lines: string[] = [];
      let day = "";
      const all = [
        ...p.items.map((o) => ({ at: o.start, say: o.allDay ? `${o.title} (toute la journée)` : `${clock(hourOf(o.start))}${o.end ? ` à ${clock(hourOf(o.end))}` : ""} : ${o.title}${o.place ? `, ${o.place}` : ""}` })),
        ...p.reminders.map((r) => ({ at: r.at, say: `${clock(hourOf(r.at))} : rappel, ${r.text}` })),
      ].sort((a, b) => (a.at < b.at ? -1 : 1));
      for (const x of all) {
        if (dayOf(x.at) !== day) lines.push(`${lines.length ? "\n" : ""}**${longDay((day = dayOf(x.at)), today)}**`);
        lines.push(`- ${x.say}`);
      }
      if (p.silent?.length) lines.push(`${lines.length ? "\n" : `${title}\n\n`}${noAnswer(p.silent)}.`);
      return { text: lines.length ? lines.join("\n") : `${title}\n\nRien de prévu.` };
    }
    case "liste":
      return { text: `${title}\n\n${p.items.map((i) => `- ${i.done ? `~~${i.text}~~` : i.text}${i.due && !i.done ? ` (${nearDay(i.due, today)})` : ""}`).join("\n") || "La liste est vide."}` };
    case "meteo": {
      const { place, now, days } = p.weather;
      return { text: `**${place}** : ${round(now.temp)}, ${now.words.toLowerCase()}\n\n${days.slice(0, 5).map((d) => `- ${nearDay(d.day, today)} : ${round(d.min)} à ${round(d.max)}${d.rain >= 20 ? `, pluie ${d.rain} %` : ""}`).join("\n")}` };
    }
    case "actualites":
      return { text: `${title}\n\n${p.items.slice(0, 8).map((n) => `- [${n.title}](${n.url}), ${n.source}`).join("\n")}` };
    case "fiche":
      return { text: `${title}\n\n${clip(p.text, 1500)}`, buttons: web(p.url) ? [{ text: "Lire la page", url: p.url }] : [] };
    case "web":
      return { text: `${title}\n\n${unnumbered(p.markdown)}${p.sources.length ? `\n\n${p.sources.slice(0, 6).map((s) => `- [${clip(s.title || hostOf(s.url), 70)}](${s.url})`).join("\n")}` : ""}` };
    case "lien":
      return web(p.url) ? { text: `${title}${p.detail ? `\n\n${p.detail}` : ""}`, buttons: [{ text: p.label, url: p.url }] } : { text: `${title}\n\n${p.detail}` };
    case "mails":
      return { text: `${title}\n\n${p.mails.map((m) => `- **${m.from}**, ${nearDay(dayOf(m.at), today)} : ${m.subject || "sans objet"}`).join("\n")}` };
    case "mail":
      return { text: `**${p.mail.subject || "Sans objet"}**\n${p.mail.from}, ${nearDay(dayOf(p.mail.at), today)} à ${clock(hourOf(p.mail.at))}\n\n${clip(p.body, 3000)}` };
    case "brouillon":
      return {
        text: `**${p.title}**\nÀ : ${p.to}\nObjet : ${p.subject}\n\n${p.body}`,
        buttons: [
          { text: "Envoyer", callback_data: `oui:${p.held}` },
          { text: "Annuler", callback_data: `non:${p.held}` },
        ],
      };
    case "accord":
      return {
        text: `Je vais ${p.what}. D'accord ?`,
        buttons: [
          { text: p.button, callback_data: `oui:${p.held}` },
          { text: "Non", callback_data: `non:${p.held}` },
        ],
      };
    case "copie":
      return { text: `${title}\n\n\`\`\`\n${p.text.replace(/```/g, "'''")}\n\`\`\`` };
    default:
      return null;
  }
}

/** The same words without the signs, for an application that would show them as they are. */
export const bare = (markdown: string) =>
  markdown
    .replace(/```[^\n]*\n?([\s\S]*?)```/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, words: string, url: string) => (words === url ? url : `${words} (${url})`))
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*\n]+)\*\*|__([^_\n]+)__|~~([^~\n]+)~~|`([^`\n]+)`/g, (_, a, b, c, d) => a ?? b ?? c ?? d)
    .replace(/^[ \t]*[-*][ \t]+/gm, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Telegram stops at 4096 characters: longer texts are cut between two paragraphs, or two sentences. */
export function inPieces(text: string, max = 4000): string[] {
  const out: string[] = [];
  let left = text.trim();
  while (left.length > max) {
    const page = left.slice(0, max);
    const at = [page.lastIndexOf("\n\n"), page.lastIndexOf("\n"), page.lastIndexOf(". ") + 1, page.lastIndexOf(" ")].find((i) => i > max * 0.4) ?? max;
    out.push(left.slice(0, at).trim());
    left = left.slice(at).trim();
  }
  return left ? [...out, left] : out;
}
