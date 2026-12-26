import type { Metadata } from "next";
import Link from "next/link";
import { clock, dayOf, hourOf, nearDay, now, toLocal } from "@/core/time";
import type { Place } from "@/core/types";
import { requireOwner } from "@/server/auth";
import { db } from "@/server/db";
import { LOG_DAYS } from "@/server/log";
import { getProfile } from "@/server/profile";
import { Icon } from "@/ui/icons";
import { Nothing, Page } from "@/ui/page";
import { did } from "@/voice/labels";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Journal" };

const VIEWS = { tout: "Tout", change: "Ce qui a changé", refus: "Ce qui n'a pas marché" } as const;
type View = keyof typeof VIEWS;
const FROM: Record<Place, string> = { voix: "À voix haute", ecrit: "Par écrit", telegram: "Sur Telegram", raccourci: "Par un raccourci", seul: "Automatiquement" };

/** Everything Delta did, in plain sight. */
export default async function Journal({ searchParams }: PageProps<"/journal">) {
  await requireOwner();
  const { vue } = await searchParams;
  const view: View = typeof vue === "string" && vue in VIEWS ? (vue as View) : "tout";
  const [log, profile] = await Promise.all([db.all("log", { newest: true, limit: 500 }), getProfile()]);
  const tz = profile.city.tz;
  const today = dayOf(now(tz));
  const lines = log
    .filter((l) => (view === "tout" ? true : view === "change" ? l.ok && l.changed : !l.ok))
    .slice(0, 200)
    .map((l) => ({ ...l, at: toLocal(new Date(l.created), tz) }));
  const days = [...new Set(lines.map((l) => dayOf(l.at)))];
  return (
    <>
      <Link href="/reglages#donnees" className="mx-auto -mb-4 flex min-h-10 max-w-5xl items-center gap-1 px-4 pt-[calc(1rem+env(safe-area-inset-top))] text-sm text-brume hover:text-encre lg:px-9 lg:pt-6">
        <Icon name="gauche" className="size-4" /> Réglages
      </Link>
      <Page title="Journal" note={`Tout ce que Delta a fait, gardé ${LOG_DAYS} jours. Ce que contiennent tes messages, tes documents et tes mesures de santé n'y est pas recopié, et les mots de passe n'y entrent jamais.`}>
        <nav aria-label="Filtre" className="mt-6 flex flex-wrap gap-1.5">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Link
              key={v}
              href={v === "tout" ? "/journal" : `/journal?vue=${v}`}
              scroll={false}
              aria-current={v === view ? "page" : undefined}
              className="flex min-h-10 items-center rounded-[10px] border border-trait px-3.5 text-[0.9375rem] text-brume hover:text-encre aria-[current]:border-glace aria-[current]:text-glace"
            >
              {VIEWS[v]}
            </Link>
          ))}
        </nav>
        {!lines.length && <Nothing>{view === "tout" ? "Rien encore. Chaque action de Delta s'inscrira ici." : "Rien de tel ces derniers jours."}</Nothing>}
        {days.map((day) => (
          <section key={day} className="mt-7">
            <h2 className="text-sm text-brume first-letter:uppercase">{nearDay(day, today)}</h2>
            <ul className="mt-1 divide-y divide-trait">
              {lines
                .filter((l) => dayOf(l.at) === day)
                .map((l) => (
                  <li key={l.id} className="grid grid-cols-[3.5rem_1fr] items-baseline gap-3 py-3">
                    <span className="releve text-brume">{clock(hourOf(l.at))}</span>
                    <div className="min-w-0">
                      <p className="leading-snug">
                        {did(l.tool)}
                        {l.what && <span className="text-brume"> : {l.what}</span>}
                      </p>
                      <p className={`mt-0.5 text-[0.8125rem] break-words ${l.ok ? "text-brume" : "text-braise"}`}>
                        {l.said}
                        <span className="text-brume/80"> {FROM[l.place]}.</span>
                      </p>
                    </div>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </Page>
    </>
  );
}
