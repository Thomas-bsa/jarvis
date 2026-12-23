"use client";

import { useRouter } from "next/navigation";
import { deleteTalk } from "@/server/actions/memory";
import { engine } from "./engine";
import { Button, Problem, Remove, useAct } from "./kit";

export function TalkActions({ id, title, summary }: { id: string; title: string; summary: string }) {
  const router = useRouter();
  const { run, busy, error } = useAct();
  return (
    <div className="mt-10 border-t border-trait pt-5">
      <div className="flex flex-wrap gap-2">
        <Button
          icon="micro"
          onClick={() => {
            void engine.wake({ say: `(Reprenons notre conversation « ${title} ».${summary ? ` Pour mémoire : ${summary}` : ""} Rappelle en une phrase où nous en étions, puis continue.)`, hidden: true });
            router.push("/");
          }}
        >
          Reprendre cette conversation
        </Button>
        <Remove label="Supprimer" busy={busy} onConfirm={() => run(() => deleteTalk(id))} />
      </div>
      <Problem>{error}</Problem>
    </div>
  );
}
