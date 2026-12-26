import "server-only";
import { MEASURES, TOPICS, lighter, tellHealth, type Topic } from "@/core/health";
import { addDays, dayOf, daysBetween, longDay, nearDay, now, parseLocal } from "@/core/time";
import type { Day, Profile } from "@/core/types";
import { healthBetween, healthState, syncHealth, type HealthState } from "../google/health";
import { getLink, has } from "../google/link";
import { choice, no, oneOf, text, yes, type Tool } from "./kit";

const NAMES: Record<Topic, string> = { tout: "Santé", sommeil: "Sommeil", activite: "Activité", coeur: "Cœur", sport: "Sport", poids: MEASURES.poids.label };

/** "18 décembre": the name of the weekday would not fit in a title. */
const short = (day: Day) => longDay(day).replace(/^\S+ /, "");

/** The newest measures, without letting anyone wait for long. */
async function freshen(profile: Profile): Promise<HealthState> {
  let timer: NodeJS.Timeout;
  const work = syncHealth(profile, 10).catch(() => healthState());
  const late = new Promise<HealthState>((ok) => (timer = setTimeout(() => ok(healthState()), 6000)));
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export const healthTools: Tool[] = [
  {
    name: "sante",
    about: "Lit ce que la montre ou le téléphone ont mesuré (sommeil, pas, cœur, sport, poids), le compare aux habitudes et l'affiche.",
    reads: true,
    args: {
      quoi: choice(TOPICS, "tout par défaut"),
      du: text("AAAA-MM-JJ, aujourd'hui par défaut. Une nuit porte la date du matin"),
      au: text("AAAA-MM-JJ compris ; le même jour par défaut"),
    },
    async run(args, { profile }) {
      if (!profile.health) return no("La personne ne souhaite pas que tu parles de sa santé. Cela se change dans les réglages, partie Google.");
      const link = await getLink();
      const state = has(link, "sante") ? await freshen(profile) : await healthState();
      const today = dayOf(now(profile.city.tz));
      const topic = oneOf(args.quoi, TOPICS, "tout");
      const asked = dayOf(parseLocal(args.du) ?? `${today}T00:00`);
      const until = dayOf(parseLocal(args.au) ?? `${asked}T00:00`);
      let to = until < asked ? asked : until > today ? today : until;
      let from = asked > to ? to : asked < addDays(to, -399) ? addDays(to, -399) : asked;
      // Enough of the past to say what is usual, and to compare with the period before.
      const days = await healthBetween(addDays(from, -Math.max(28, daysBetween(from, to) + 1)), to);
      let said = tellHealth(days, from, to, today, topic);
      if (!said && from === to) {
        const last = lastTold(days, to, today, topic);
        if (last) {
          said = `Rien pour ${nearDay(to, today)}. Dernière mesure :\n${tellHealth(days, last, last, today, topic)}`;
          from = to = last;
        }
      }
      if (!said) {
        if (!has(link, "sante")) return no("Google Health n'est pas relié. Cela se fait une fois pour toutes dans les réglages, partie Google.");
        return no(state.trouble ? `Google Health n'a pas pu être lu : ${state.trouble}` : "Aucune mesure de ce genre sur cette période.");
      }
      return yes(`${said}${state.trouble ? `\n(La dernière lecture de Google Health a échoué : ${state.trouble})` : ""}`, {
        panel: {
          kind: "sante",
          title: `${NAMES[topic]}, ${from === to ? nearDay(from, today) : to === today ? `${daysBetween(from, to) + 1} derniers jours` : `du ${short(from)} au ${short(to)}`}`,
          topic, from, to, today,
          days: lighter(days),
        },
      });
    },
  },
];

function lastTold(days: Parameters<typeof tellHealth>[0], to: Day, today: Day, topic: Topic): Day | null {
  for (let i = 1; i <= 21; i++) if (tellHealth(days, addDays(to, -i), addDays(to, -i), today, topic)) return addDays(to, -i);
  return null;
}
