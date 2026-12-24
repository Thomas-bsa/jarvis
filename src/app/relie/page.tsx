import type { Metadata } from "next";
import Link from "next/link";
import { ENDINGS, endingOf } from "@/core/linking";
import { Threshold } from "@/ui/threshold";

export const metadata: Metadata = { title: "Google" };

/** Where Google leaves someone who opened it from the installed application. */
export default async function Relie({ searchParams }: PageProps<"/relie">) {
  const ending = endingOf((await searchParams).etat) ?? "expire";
  return (
    <Threshold>
      <h1 className="font-serif text-4xl leading-tight">{ending === "ok" ? "C'est relié." : "Pas encore relié"}</h1>
      <p className="mt-3 text-brume">{ending === "ok" ? "Ferme cette fenêtre et reviens dans Delta : ton agenda et ta santé y arrivent." : ENDINGS[ending]}</p>
      <Link href="/reglages#google" className="mt-6 inline-flex min-h-11 items-center rounded-[10px] bg-glace px-5 font-medium text-nuit hover:bg-white">
        Ouvrir Delta
      </Link>
    </Threshold>
  );
}
