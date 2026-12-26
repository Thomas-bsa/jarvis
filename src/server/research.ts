import "server-only";
import { linked, onlyCited, unnumbered } from "@/core/citations";
import { clip } from "@/core/text";
import { dayOf, longDay, now } from "@/core/time";
import type { Profile, Source } from "@/core/types";
import { db, type Doc } from "./db";
import { think, thinkJson } from "./gemini";
import { nameOf } from "./memory";
import { notify } from "./push";
import { searchWeb } from "./sources/search";

// A long search, that Delta carries out by itself: it cuts the question into pieces, searches
// each one, then writes a report that quotes its sources. Every step is written down, so that
// a server stopped halfway does not lose the work: the clock takes it up again.

const STALE = 4 * 60 * 1000;
const TRIES = 3;

const beat = () => new Date().toISOString();

export async function startQuest(question: string): Promise<string> {
  return db.add("quest", { question, state: "cherche", plan: [], found: [], note: null, summary: "", tries: 0, beat: beat() });
}

export async function runQuest(id: string, profile: Profile): Promise<void> {
  const q = await db.get("quest", id);
  if (!q || q.state === "fini" || q.state === "rate") return;
  await db.patch("quest", id, { tries: q.tries + 1, beat: beat() });
  try {
    const plan = q.plan.length ? q.plan : await makePlan(q.question, profile);
    await db.patch("quest", id, { plan, beat: beat() });
    const found = await gather(id, plan, q.found, profile);
    const useful = found.filter((f) => f.sources.length);
    if (!useful.length) throw new Error("La recherche sur le web n'a rien donné.");
    await db.patch("quest", id, { state: "ecrit", beat: beat() });
    await write(q, useful, profile);
  } catch (e) {
    console.error("quest", id, e);
    if (q.tries + 1 < TRIES) return void (await db.patch("quest", id, { beat: beat() }));
    await db.patch("quest", id, { state: "rate", summary: (e as Error).message });
    await notify({ title: "Recherche interrompue", body: `« ${clip(q.question, 80)} » : ${(e as Error).message}`, url: "/", tag: `recherche-${id}` });
  }
}

/** Searches that stopped halfway, for the clock to take up again. */
export async function resumeQuests(profile: Profile): Promise<number> {
  const waiting = (await db.all("quest")).filter((q) => (q.state === "cherche" || q.state === "ecrit") && Date.now() - Date.parse(q.beat) > STALE);
  for (const q of waiting.slice(0, 1)) {
    if (q.tries >= TRIES) await db.patch("quest", q.id, { state: "rate", summary: "La recherche n'a pas abouti." });
    else if (await db.claim("mark", `recherche:${q.id}:${q.beat}`, {})) await runQuest(q.id, profile);
  }
  return waiting.length;
}

async function makePlan(question: string, profile: Profile): Promise<string[]> {
  const today = dayOf(now(profile.city.tz));
  const { questions } = await thinkJson<{ questions?: string[] }>({
    strong: false,
    timeout: 20000,
    json: { type: "OBJECT", properties: { questions: { type: "ARRAY", items: { type: "STRING" } } }, required: ["questions"] },
    system: `Tu prépares une recherche approfondie sur le web. Découpe la demande en trois à six questions précises, qui se complètent et se cherchent séparément : les faits, les chiffres récents, les avis contraires, ce qui change selon le cas. Chaque question se comprend seule. Nous sommes le ${longDay(today)} ${today.slice(0, 4)}, à ${profile.city.name}.`,
    contents: [{ role: "user", parts: [{ text: question }] }],
  });
  const plan = (questions ?? []).map((x) => clip(String(x), 240)).filter((x) => x.length > 5).slice(0, 6);
  return plan.length ? plan : [question];
}

/** Two at a time: quick enough, and kind to the free allowance. */
async function gather(id: string, plan: string[], known: Doc<"quest">["found"], profile: Profile): Promise<Doc<"quest">["found"]> {
  const found = [...known];
  const left = plan.filter((p) => !found.some((f) => f.question === p));
  const worker = async () => {
    for (let question = left.shift(); question; question = left.shift()) {
      const r = await searchWeb(question, profile, 30000).catch((e: Error) => {
        console.error("quest search", e.message);
        return null;
      });
      found.push({ question, answer: r?.text ?? "", sources: r?.sources ?? [] });
      await db.patch("quest", id, { found, beat: beat() });
    }
  };
  await Promise.all([worker(), worker()]);
  return found;
}

const WRITER = `Tu écris le rapport d'une recherche que tu viens de mener. On te donne la demande, puis les réponses trouvées, avec des sources numérotées.
- Commence par la réponse à la demande, en un court paragraphe. Puis développe en parties, avec des titres (##). Compare dans un tableau quand cela aide.
- Après chaque fait, mets le numéro de sa source entre crochets : [3]. N'avance rien qui ne soit pas dans les réponses, n'invente aucune source.
- Dis ce qui est contesté, ancien ou incertain, et ce que la recherche n'a pas trouvé.
- Français clair, sans remplissage. N'écris ni adresse web ni liste de sources : elle est ajoutée ensuite.
Avant le rapport, écris ce que Delta dira à voix haute : l'essentiel en deux ou trois phrases, sans numéro ni symbole. Sépare les deux par une ligne qui contient seulement ===`;

async function write(q: Doc<"quest">, found: Doc<"quest">["found"], profile: Profile): Promise<void> {
  const sources: Source[] = [];
  const numberOf = (s: Source) => {
    const i = sources.findIndex((x) => x.url === s.url);
    return i >= 0 ? i + 1 : sources.push(s);
  };
  const given = found.map((f) => {
    const numbers = f.sources.map(numberOf);
    return `### ${f.question}\n${f.answer.replace(/\[(\d{1,3})\]/g, (_, n: string) => (numbers[Number(n) - 1] ? `[${numbers[Number(n) - 1]}]` : ""))}`;
  });
  const { text } = await think({
    system: WRITER,
    effort: "HIGH",
    deep: true,
    timeout: 110000,
    contents: [{ role: "user", parts: [{ text: `Demande de ${nameOf(profile)} : ${q.question}\n\n${given.join("\n\n")}\n\nSources :\n${sources.map((s, i) => `[${i + 1}] ${s.title}`).join("\n")}` }] }],
  });
  const [said, ...rest] = text.split(/^\s*={3,}\s*$/m);
  const body = rest.join("\n").trim() || text;
  const cited = onlyCited(body, sources);
  const shown = cited.sources.length ? cited : { markdown: body, sources };
  const report = `${linked(shown.markdown, shown.sources)}\n\n## Sources\n${shown.sources.map((s, i) => `${i + 1}. [${s.title.replace(/[[\]]/g, "")}](${s.url})`).join("\n")}`;
  const summary = clip(unnumbered(rest.length ? said : body).replace(/[#*_|]/g, "").trim(), 600);
  const note = await db.add("note", { title: clip(`Recherche : ${q.question}`, 120), body: report });
  await db.patch("quest", q.id, { state: "fini", note, summary, beat: beat() });
  await notify({ title: "Ta recherche est prête", body: clip(summary, 180), full: summary, url: `/memoire?vue=notes&note=${note}`, tag: `recherche-${q.id}` });
}
