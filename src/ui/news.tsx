"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { newsRead } from "@/server/actions/settings";
import { engine } from "./engine";
import { Button } from "./kit";

/** Once read, the console stops announcing them. */
export function ReadNews() {
  useEffect(() => {
    void newsRead().catch(() => {});
  }, []);
  return null;
}

export function StartTour() {
  return <Button onClick={() => engine.visit()}>Visite guidée</Button>;
}

export function Try({ say, path, title }: { say?: string; path?: string; title: string }) {
  const router = useRouter();
  if (path) {
    return (
      <Link href={path} aria-label={`Ouvrir : ${title}`} className="inline-flex min-h-10 items-center rounded-[10px] border border-trait-fort px-4 text-[0.9375rem] hover:border-glace hover:text-glace">
        Ouvrir
      </Link>
    );
  }
  if (!say) return null;
  return (
    <Button
      aria-label={`Essayer : ${title}`}
      onClick={() => {
        engine.write(say);
        router.push("/");
      }}
    >
      Essayer
    </Button>
  );
}
