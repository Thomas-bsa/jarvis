import type { Metadata } from "next";
import { RELEASES } from "@/core/news";
import { longDay } from "@/core/time";
import { requireOwner } from "@/server/auth";
import { ReadNews, StartTour, Try } from "@/ui/news";
import { Page } from "@/ui/page";

export const metadata: Metadata = { title: "Nouveautés" };

/** What Delta has learnt, and how to try it. */
export default async function Nouveautes() {
  await requireOwner();
  return (
    <Page title="Nouveautés" note="Ce que Delta a appris, et de quoi l'essayer." action={<StartTour />}>
      <ReadNews />
      {RELEASES.map((r) => (
        <section key={r.id} className="mt-9">
          <h2 className="font-serif text-xl">{r.title}</h2>
          <p className="text-sm text-brume first-letter:uppercase">{longDay(r.date)}</p>
          <ul className="mt-3 divide-y divide-trait border-y border-trait">
            {r.items.map((x) => (
              <li key={x.title} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-4">
                <div className="min-w-0 flex-[1_1_20rem]">
                  <h3 className="font-medium">{x.title}</h3>
                  <p className="mt-0.5 max-w-prose text-[0.9375rem] text-brume">{x.text}</p>
                </div>
                <Try say={x.say} path={x.path} title={x.title} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Page>
  );
}
