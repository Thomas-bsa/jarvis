"use client";

import { useState } from "react";
import { Button } from "../kit";

/** A small light: on, off, or in trouble. */
export function Light({ on, trouble = false, children }: { on: boolean; trouble?: boolean; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2 text-sm">
      <span className={`size-2 shrink-0 rounded-full ${trouble ? "bg-braise" : on ? "bg-sauge" : "border border-brume"}`} />
      {children}
    </span>
  );
}

/** A value to carry elsewhere, exactly as it is. */
export function Copy({ label, text }: { label: string; text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="mt-2 flex items-center gap-2">
      <input readOnly value={text} onFocus={(e) => e.target.select()} aria-label={label} className="champ font-mono !text-[0.8125rem]" />
      <Button
        icon={done ? "coche" : "copier"}
        aria-label={`Copier : ${label}`}
        onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 2000);
          });
        }}
      >
        {done ? "Copié" : "Copier"}
      </Button>
    </div>
  );
}
