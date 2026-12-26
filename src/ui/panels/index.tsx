"use client";

import dynamic from "next/dynamic";
import { useOptimistic, useState } from "react";
import { addDays, clock, covers, dayOf, hourOf, longDay, nearDay, noAnswer } from "@/core/time";
import type { Panel, Weather } from "@/core/types";
import { changeItem } from "@/server/actions/agenda";
import { saveNote } from "@/server/actions/memory";
import { engine } from "../engine";
import { Icon, SkyIcon } from "../icons";
import { Button, IconButton, useAct } from "../kit";
import { Approval, Copyable, Draft, Mail, Mails, Paste, Web } from "./answers";
import { CheckUp } from "./computer";

// What Delta puts in front of you while it speaks.

const waiting = () => <p className="animate-pouls text-sm text-brume">Je prépare l&apos;affichage.</p>;
const Markdown = dynamic(() => import("./markdown"), { loading: waiting });
const Plot = dynamic(() => import("./plot"), { loading: waiting });
const Health = dynamic(() => import("./health"), { loading: waiting });

type Body<K extends Panel["kind"]> = Extract<Panel, { kind: K }>;

export function PanelCard({ panel, today }: { panel: Panel; today: string }) {
  return (
    <article className="cadre animate-monter">
      <header className="flex items-center gap-1 py-1.5 pr-1.5 pl-4">
        <h3 className="min-w-0 flex-1 truncate font-medium">{panel.title}</h3>
        {(panel.kind === "tableau" || panel.kind === "web") && <Keep panel={panel} />}
        <IconButton icon="fermer" label="Fermer ce panneau" onClick={() => engine.dismiss(panel.id)} />
      </header>
      <div className="px-4 pb-4">
        <Content panel={panel} today={today} />
      </div>
    </article>
  );
}

function Content({ panel, today }: { panel: Panel; today: string }) {
  switch (panel.kind) {
    case "tableau":
      return <Markdown text={panel.markdown} />;
    case "courbe":
      return <Plot functions={panel.functions} min={panel.min} max={panel.max} />;
    case "sante":
      return <Health panel={panel} />;
    case "agenda":
      return <Agenda panel={panel} today={today} />;
    case "liste":
      return <List panel={panel} today={today} />;
    case "meteo":
      return <Forecast weather={panel.weather} today={today} />;
    case "actualites":
      return (
        <ul className="divide-y divide-trait">
          {panel.items.map((n) => (
            <li key={n.url}>
              <a href={n.url} target="_blank" rel="noreferrer" className="group block py-2.5">
                <span className="leading-snug group-hover:text-glace">{n.title}</span>
                {n.source && <span className="mt-0.5 block text-[0.8125rem] text-brume">{n.source}</span>}
              </a>
            </li>
          ))}
        </ul>
      );
    case "fiche":
      return (
        <div>
          {panel.image && (
            // eslint-disable-next-line @next/next/no-img-element -- a remote thumbnail, already small
            <img src={panel.image} alt="" className="float-right mb-2 ml-4 max-h-40 w-28 rounded-lg object-cover" referrerPolicy="no-referrer" />
          )}
          <p className="text-[0.9375rem] leading-relaxed">{panel.text}</p>
          <a href={panel.url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm text-glace hover:underline">
            Lire l&apos;article sur Wikipédia
            <Icon name="dehors" className="size-4" />
          </a>
        </div>
      );
    case "lien":
      return (
        <div>
          {panel.detail && <p className="mb-3 text-sm whitespace-pre-wrap text-brume">{panel.detail}</p>}
          <a
            href={panel.url}
            {...(panel.url.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}
            className="flex min-h-12 items-center justify-center gap-2 rounded-[10px] bg-glace px-4 font-medium text-nuit hover:bg-white"
          >
            {panel.label}
            <Icon name="dehors" className="size-[1.125rem]" />
          </a>
        </div>
      );
    case "web":
      return <Web panel={panel} />;
    case "accord":
      return <Approval panel={panel} />;
    case "brouillon":
      return <Draft key={panel.held} panel={panel} />;
    case "mails":
      return <Mails panel={panel} today={today} />;
    case "mail":
      return <Mail panel={panel} today={today} />;
    case "copie":
      return <Copyable panel={panel} />;
    case "coller":
      return <Paste />;
    case "ordinateur":
      return (
        <div>
          {panel.state.systeme && <p className="mb-1 text-sm text-brume">{panel.state.systeme}</p>}
          <CheckUp state={panel.state} />
        </div>
      );
    case "geste":
      return (
        <div>
          <p className="text-[0.9375rem] text-brume">{panel.why}</p>
          <Button
            tone="plein"
            className="mt-3"
            onClick={() => {
              engine.effect(panel.effect, true);
              engine.dismiss(panel.id);
            }}
          >
            {panel.label}
          </Button>
        </div>
      );
    case "photo":
      // eslint-disable-next-line @next/next/no-img-element -- a picture held in memory
      return <img src={panel.src} alt="La photo montrée à Delta" className="max-h-80 w-full rounded-lg object-contain" />;
  }
}

const withSources = (p: Body<"tableau"> | Body<"web">) =>
  p.kind === "web" && p.sources.length ? `${p.markdown}\n\n## Sources\n${p.sources.map((s, i) => `${i + 1}. [${s.title.replace(/[[\]]/g, "")}](${s.url})`).join("\n")}` : p.markdown;

/** The board can be copied, or kept as a note. */
function Keep({ panel }: { panel: Body<"tableau"> | Body<"web"> }) {
  const [copied, setCopied] = useState(false);
  const { run, busy, said } = useAct();
  return (
    <>
      <IconButton
        icon={copied ? "coche" : "copier"}
        label={copied ? "Copié" : "Copier"}
        onClick={() => {
          void navigator.clipboard?.writeText(panel.markdown).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          });
        }}
      />
      <IconButton
        icon={said ? "coche" : "memoire"}
        label={said ?? "Garder dans mes notes"}
        disabled={busy || Boolean(said)}
        onClick={() => run(async () => ({ ...(await saveNote(null, { title: panel.title, body: withSources(panel) })), say: "Gardé dans tes notes" }))}
      />
    </>
  );
}

function Agenda({ panel, today }: { panel: Body<"agenda">; today: string }) {
  const days: string[] = [];
  for (let d = panel.from; d <= panel.to; d = addDays(d, 1)) {
    const busy = panel.items.some((o) => covers(o, d)) || panel.reminders.some((r) => dayOf(r.at) === d);
    if (busy) days.push(d);
  }
  const missing = panel.silent?.length ? <p className="text-brume">{noAnswer(panel.silent)}.</p> : null;
  if (!days.length) return missing ?? <p className="text-brume">Rien de prévu.</p>;
  return (
    <div className="space-y-4">
      {days.map((d) => (
        <section key={d}>
          {panel.from !== panel.to && <h4 className="mb-1 text-sm text-brume first-letter:uppercase">{nearDay(d, today)}</h4>}
          <ul className="space-y-1.5">
            {panel.items
              .filter((o) => covers(o, d))
              .map((o, i) => (
                <li key={i} className="grid grid-cols-[4.25rem_1fr] items-baseline gap-2">
                  <span className="releve text-brume">{o.allDay ? "journée" : clock(hourOf(o.start))}</span>
                  <span>
                    {o.title}
                    {o.place && <span className="text-brume">, {o.place}</span>}
                  </span>
                </li>
              ))}
            {panel.reminders
              .filter((r) => dayOf(r.at) === d)
              .map((r, i) => (
                <li key={`r${i}`} className="grid grid-cols-[4.25rem_1fr] items-baseline gap-2">
                  <span className="releve text-brume">{clock(hourOf(r.at))}</span>
                  <span className="flex items-baseline gap-1.5">
                    <Icon name="cloche" className="size-3.5 translate-y-0.5 text-brume" />
                    {r.text}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      ))}
      {missing}
    </div>
  );
}

function List({ panel, today }: { panel: Body<"liste">; today: string }) {
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [shown, guess] = useOptimistic(done, (now, change: Record<string, boolean>) => ({ ...now, ...change }));
  const { run } = useAct();
  const several = new Set(panel.items.map((i) => i.list)).size > 1;
  if (!panel.items.length) return <p className="text-brume">La liste est vide.</p>;
  return (
    <ul>
      {panel.items.map((i) => {
        const on = shown[i.id] ?? i.done;
        return (
          <li key={i.id}>
            <label className="flex items-start gap-3 py-1.5">
              <input
                type="checkbox"
                checked={on}
                onChange={() =>
                  run(async () => {
                    guess({ [i.id]: !on });
                    const o = await changeItem(i.id, { done: !on });
                    if (o.ok) setDone((d) => ({ ...d, [i.id]: !on }));
                    return o;
                  })
                }
                className="mt-1 size-4 shrink-0"
              />
              <span className={on ? "text-brume line-through" : ""}>
                {i.text}
                {(i.due || several) && (
                  <span className="ml-2 text-[0.8125rem] text-brume">{[several && i.list, i.due && nearDay(i.due, today)].filter(Boolean).join(", ")}</span>
                )}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

export function Forecast({ weather: w, today }: { weather: Weather; today: string }) {
  const low = Math.min(...w.days.map((d) => d.min));
  const high = Math.max(...w.days.map((d) => d.max));
  const place = (t: number) => ((t - low) / Math.max(1, high - low)) * 100;
  const wet = w.hours.some((h) => h.rain >= 30);
  return (
    <div>
      <div className="flex items-center gap-4">
        <SkyIcon sky={w.now.sky} className="size-12 text-glace" />
        <div>
          <p className="text-4xl leading-none font-medium">{w.now.temp}°</p>
          <p className="mt-1.5 text-sm text-brume first-letter:uppercase">
            {w.now.words}, ressenti {w.now.feels}°, vent {w.now.wind} km/h
          </p>
        </div>
      </div>
      <ul className="-mx-4 mt-4 flex gap-1 overflow-x-auto px-4 pb-1" tabIndex={0} aria-label="Heure par heure">
        {w.hours.map((h) => (
          <li key={h.time} className="flex w-12 shrink-0 flex-col items-center gap-1.5 py-1 text-sm">
            <span className="releve text-brume">{Number(h.time.slice(0, 2))} h</span>
            <SkyIcon sky={h.sky} />
            <span>{h.temp}°</span>
            {wet && <span className={`releve ${h.rain >= 30 ? "text-glace" : "invisible"}`}>{h.rain} %</span>}
          </li>
        ))}
      </ul>
      <ul className="mt-2 divide-y divide-trait text-sm">
        {w.days.map((d) => (
          <li key={d.day} className="grid grid-cols-[5.5rem_1.25rem_2.75rem_2rem_1fr_2rem] items-center gap-2 py-2">
            <span className="truncate first-letter:uppercase">{d.day === today ? "aujourd'hui" : longDay(d.day).split(" ").slice(0, 2).join(" ")}</span>
            <SkyIcon sky={d.sky} />
            <span className={`releve ${d.rain >= 30 ? "text-glace" : "text-brume"}`}>{d.rain} %</span>
            <span className="text-right text-brume tabular-nums">{d.min}°</span>
            <span className="relative h-1 rounded-full bg-white/8" aria-hidden>
              <span className="absolute inset-y-0 rounded-full bg-courbe-1" style={{ left: `${place(d.min)}%`, right: `${100 - place(d.max)}%` }} />
            </span>
            <span className="tabular-nums">{d.max}°</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[0.8125rem] text-brume">
        Soleil de {clock(w.sunrise)} à {clock(w.sunset)}. Prévisions Open-Meteo.
      </p>
    </div>
  );
}
