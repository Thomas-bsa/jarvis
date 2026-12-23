"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Delta } from "./icons";
import { Button } from "./kit";

/** Something broke: say it simply, and offer a way out. */
export function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;
  return (
    <Lost title="Delta a perdu le fil" text="La base de données ou le réseau n'a pas répondu à temps. Une base Supabase gratuite s'endort après une semaine sans visite : dans ce cas, rouvre-la sur supabase.com.">
      <Button tone="plein" onClick={() => retry()}>
        Réessayer
      </Button>
      {digest && <p className="releve mt-8 text-brume/70">{digest}</p>}
    </Lost>
  );
}

export function Lost({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-content-center justify-items-center px-6 text-center">
      <Delta className="size-24 text-glace/50" />
      <h1 className="mt-6 font-serif text-3xl">{title}</h1>
      <p className="mt-2 mb-6 text-brume">{text}</p>
      {children}
    </main>
  );
}

export function LostPage() {
  return (
    <Lost title="Rien ici" text="Cette page n'existe pas, ou ce qu'elle montrait a été supprimé.">
      <Link href="/" className="inline-flex min-h-10 items-center rounded-[10px] bg-glace px-4 font-medium text-nuit hover:bg-white">
        Revenir à Delta
      </Link>
    </Lost>
  );
}
