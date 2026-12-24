"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MEASURES, lastWith, series, sportsBetween, usual, type HealthDays, type Measure } from "@/core/health";
import { capital } from "@/core/text";
import { addDays, longDay } from "@/core/time";
import type { Day } from "@/core/types";
import { syncNow } from "@/server/actions/google";
import { engine } from "../engine";
import { Icon } from "../icons";
import { Button, Choice, Problem, useAct } from "../kit";
import { Nothing, Page, Section } from "../page";
import { Charts, NightView, Sports, Tiles, nightName, tilesFor } from "./parts";

export interface HealthPageProps {
  today: Day;
  days: HealthDays;
  linked: boolean;
  /** When Google was last read, in words. */
  last: string | null;
  /** Long enough ago to read it again at once. */
  stale: boolean;
  trouble: { say: string; link: string | null } | null;
  /** May Delta speak of it? */
  speaks: boolean;
}

const MOVES: Measure[] = ["pas", "distance", "actif", "kcal", "etages"];
const BODY: Measure[] = ["repos", "vfc", "spo2", "souffle", "vo2", "poids"];
const DRAWN: Measure[] = ["sommeil", "pas", "actif", "repos", "vfc", "poids"];
const TABLE: Measure[] = ["sommeil", "pas", "distance", "actif", "kcal", "repos", "vfc", "spo2", "souffle", "poids"];

export function HealthPage({ today, days, linked, last, stale, trouble, speaks }: HealthPageProps) {
  const router = useRouter();
  const [span, setSpan] = useState(30);
  const { run, busy, error } = useAct();
  const asked = useRef(false);

  // What is known shows at once; what is new arrives a moment later.
  useEffect(() => {
    if (!linked || !stale || asked.current) return;
    asked.current = true;
    run(syncNow);
  });

  const from = addDays(today, 1 - span);
  const night = lastWith(days, "sommeil");
  const sports = sportsBetween(days, from, today);
  const moves = tilesFor(days, MOVES, today, today);
  const body = tilesFor(days, BODY, today, today).filter((t) => (lastWith(days, t.measure)?.day ?? "") >= addDays(today, -45));
  const any = Object.keys(days).length > 0;

  return (
    <Page
      title="Santé"
      note={busy ? "Je lis Google Health" : last ? `Google Health, lu ${last}` : undefined}
      action={
        linked && (
          <Button icon="retourner" busy={busy} onClick={() => run(syncNow)} className="max-sm:!px-3" aria-label="Relire Google Health">
            <span className="max-sm:hidden">Relire</span>
          </Button>
        )
      }
    >
      {(error || trouble) && (
        <div className="mt-4 max-w-prose">
          <Problem>{error ?? trouble?.say}</Problem>
          {trouble?.link && (
            <a href={trouble.link} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-sm text-glace hover:underline">
              Ouvrir la page <Icon name="dehors" className="size-4" />
            </a>
          )}
        </div>
      )}

      {!any && (
        <div className="mt-6">
          <Nothing>
            {!linked
              ? "Relie Google Health pour retrouver ici ton sommeil, tes pas, ton cœur, ton sport et ton poids, et pour en parler avec Delta."
              : busy || !last
                ? "Première lecture : trois mois de mesures arrivent, encore quelques secondes."
                : "Google Health ne contient aucune mesure des trois derniers mois. Ouvre l'application sur ton téléphone et vérifie que ta montre ou ton téléphone y envoie ses données."}
          </Nothing>
          {!linked && (
            <Link href="/reglages#google" className="mt-3 inline-flex min-h-10 items-center rounded-[10px] bg-glace px-4 font-medium text-nuit hover:bg-white">
              Relier Google Health
            </Link>
          )}
        </div>
      )}

      {any && (
        <>
          <div className="mt-8 grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            {night && night.day >= addDays(today, -14) && (
              <Section title={nightName(night.day, today)}>
                <NightView night={days[night.day].night!} habit={usual(days, "sommeil", night.day)} />
              </Section>
            )}
            {moves.length > 0 && (
              <Section title="Aujourd'hui" className="lg:row-span-2">
                <Tiles list={moves} />
              </Section>
            )}
            {body.length > 0 && (
              <Section title="Ton corps">
                <Tiles list={body} className="sm:grid-cols-3" />
              </Section>
            )}
          </div>

          <div className="mt-14 border-t border-trait pt-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <Choice
                label="Évolution"
                value={span}
                options={[
                  { value: 7, label: "7 jours" },
                  { value: 30, label: "30 jours" },
                  { value: 90, label: "3 mois" },
                ]}
                onChange={setSpan}
              />
              {speaks && (
                <Button
                  icon="micro"
                  onClick={() => {
                    void engine.wake({ say: "(Regarde ma santé des sept derniers jours avec ton outil, puis dis-moi en trois phrases ce qui ressort, comparé à mes habitudes.)", hidden: true });
                    router.push("/");
                  }}
                >
                  En parler avec Delta
                </Button>
              )}
            </div>
            <Charts days={days} measures={DRAWN} from={from} to={today} today={today} className="mt-8 grid gap-x-14 gap-y-10 lg:grid-cols-2" />
          </div>

          {sports.length > 0 && (
            <Section title="Sport" className="mt-12 max-w-2xl">
              <Sports sports={sports} today={today} />
            </Section>
          )}

          <Numbers days={days} from={from} to={today} />
          <p className="mt-10 max-w-prose text-sm text-brume">Ces mesures viennent de Google Health, et sont gardées dans ta base. Delta compare et raconte ; pour un avis médical, vois un médecin.</p>
        </>
      )}
    </Page>
  );
}

/** Every number behind the curves. */
function Numbers({ days, from, to }: { days: HealthDays; from: Day; to: Day }) {
  const kept = TABLE.filter((m) => series(days, m, from, to).length);
  const rows = Object.keys(days).filter((d) => d >= from && d <= to).sort().reverse();
  return (
    <details className="mt-10 text-[0.9375rem]">
      <summary className="w-fit text-brume hover:text-encre">Tous les chiffres</summary>
      <div className="mt-3 overflow-x-auto">
        <table className="tabular-nums">
          <thead className="text-sm text-brume">
            <tr>
              <th className="py-1.5 pr-6 text-left font-normal">Jour</th>
              {kept.map((m) => (
                <th key={m} className="py-1.5 pr-6 text-right font-normal whitespace-nowrap">
                  {MEASURES[m].label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d} className="border-t border-trait">
                <th className="py-1.5 pr-6 text-left font-normal whitespace-nowrap">{capital(longDay(d))}</th>
                {kept.map((m) => {
                  const v = MEASURES[m].of(days[d]);
                  return (
                    <td key={m} className="py-1.5 pr-6 text-right whitespace-nowrap">
                      {v === undefined ? "" : MEASURES[m].say(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
