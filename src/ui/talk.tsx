"use client";

import { useEffect, useRef, useState } from "react";
import type { Profile } from "@/core/types";
import { canFloat, isPhone } from "@/voice/appareil";
import type { EngineState, Said } from "@/voice/engine";
import { engine, useEngine } from "./engine";
import { Icon, type IconName } from "./icons";
import { Button, IconButton, Sheet } from "./kit";
import { FileInput } from "./papers";

// The conversation on screen: what is said, in subtitles, and the few buttons it takes.

/** What Delta is doing, in one or two words. */
export function stateWords(s: EngineState, tone: Profile["tone"]): string {
  if (s.repairing) return "Je rétablis la ligne";
  switch (s.phase) {
    case "veille":
      return "En veille";
    case "reveil":
      return "Un instant";
    case "reflexion":
      return s.doing ?? "Je réfléchis";
    case "parole":
      return "Je parle";
    case "ecoute":
      if (s.doing) return s.doing;
      if (s.stranger) return s.stranger === "court" ? "Trop court pour être sûr : fais une phrase" : tone === "vous" ? "Ce n'était pas votre voix" : "Ce n'était pas ta voix";
      return s.muted ? "Micro coupé" : tone === "vous" ? "Je vous écoute" : "Je t'écoute";
  }
}

/** A dot whose colour says who has the floor: ice for you, amber for Delta. */
export function StateLine({ tone, className = "" }: { tone: Profile["tone"]; className?: string }) {
  const words = useEngine((s) => stateWords(s, tone));
  const speaking = useEngine((s) => s.phase === "parole");
  const active = useEngine((s) => s.phase !== "veille" && !(s.phase === "ecoute" && s.muted));
  return (
    <p className={`flex items-center gap-2 text-sm text-brume ${className}`} aria-live="polite">
      <span className={`size-1.5 rounded-full ${speaking ? "bg-ambre" : active ? "animate-pouls bg-glace" : "bg-brume/60"}`} />
      {words}
    </p>
  );
}

/** The owner was not recognised: one touch, and Delta hears the sentence after all. */
export function ItWasMe() {
  const stranger = useEngine((s) => s.stranger && s.phase === "ecoute");
  if (!stranger) return null;
  return (
    <button type="button" onClick={() => void engine.itWasMe()} className="min-h-8 px-1 text-sm text-glace underline decoration-glace/40 underline-offset-3 hover:decoration-glace">
      C&apos;était moi
    </button>
  );
}

const Words = ({ text }: { text: string }) =>
  text.split(/(?<=\s)/).map((w, i) => (
    <span key={i} className="animate-mot">
      {w}
    </span>
  ));

/** The last exchange, as subtitles. `small` leaves room for a panel on a phone. */
export function Captions({ tone, small = false }: { tone: Profile["tone"]; small?: boolean }) {
  const lines = useEngine((s) => s.lines);
  const interim = useEngine((s) => s.interim);
  const [all, setAll] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const last = lines[lines.length - 1];
  const hers = last?.who === "delta" ? last : null;
  const mine = hers ? lines.findLast((l) => l.who === "moi" && l.id < hers.id && l === lines[lines.indexOf(hers) - 1]) : last;
  const words = interim || mine?.text;

  // The end of a long answer stays in sight.
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" });
  }, [last?.text]);

  return (
    <div className={`flex min-h-0 flex-col items-center text-center lg:gap-3 ${small ? "gap-1" : "gap-3"}`}>
      <div className="flex flex-wrap items-center justify-center gap-x-3">
        <StateLine tone={tone} />
        <ItWasMe />
        {small && lines.length > 2 && (
          <button type="button" onClick={() => setAll(true)} className="min-h-8 px-1 text-[0.8125rem] text-brume underline decoration-trait-fort underline-offset-3 hover:text-encre lg:hidden">
            Relire
          </button>
        )}
      </div>
      <div
        ref={box}
        className={`w-full max-w-2xl overflow-y-auto [mask-image:linear-gradient(transparent,black_1.25rem,black_calc(100%-.75rem),transparent)] px-1 py-3 [scrollbar-width:none] lg:max-h-[26dvh] ${small ? "max-h-24" : "max-h-[32dvh]"}`}
      >
        {words && <p className="mx-auto max-w-xl font-serif text-[1.0625rem] leading-snug text-glace italic">{words}</p>}
        {hers && !interim && (
          <p key={hers.id} className={`mt-2 font-serif leading-[1.35] text-balance lg:text-[1.625rem] ${small ? "text-lg" : "text-[1.375rem]"}`}>
            <Words text={hers.cut ? hers.text.trimEnd() : hers.text} />
            {hers.cut && <span className="text-brume">…</span>}
          </p>
        )}
      </div>
      {lines.length > 2 && (
        <button type="button" onClick={() => setAll(true)} className={`-mt-1 min-h-8 px-2 text-[0.8125rem] text-brume hover:text-encre ${small ? "max-lg:hidden" : ""}`}>
          Relire la conversation
        </button>
      )}
      {all && (
        <Sheet title="Conversation en cours" onClose={() => setAll(false)}>
          <Transcript lines={lines} />
        </Sheet>
      )}
    </div>
  );
}

export function Transcript({ lines }: { lines: Pick<Said, "who" | "text">[] }) {
  return (
    <div className="space-y-4">
      {lines.map((l, i) => (
        <p key={i} className={`font-serif text-[1.0625rem] leading-relaxed whitespace-pre-line ${l.who === "moi" ? "text-glace italic" : ""}`}>
          <span className="sr-only">{l.who === "moi" ? "Toi : " : "Delta : "}</span>
          {l.text}
        </p>
      ))}
    </div>
  );
}

function Round({ icon, label, on = false, danger = false, onClick }: { icon: IconName; label: string; on?: boolean; danger?: boolean; onClick: () => void }) {
  const look = danger ? "border-braise/60 text-braise hover:bg-braise/15" : on ? "border-glace bg-glace/15 text-glace" : "border-trait-fort text-encre hover:border-encre/60";
  return (
    <button type="button" onClick={onClick} aria-pressed={danger ? undefined : on} aria-label={label} title={label} className={`grid size-13 place-items-center rounded-full border transition-colors ${look}`}>
      <Icon name={icon} className="size-[1.375rem]" />
    </button>
  );
}

const canShareScreen = () => typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getDisplayMedia) && !isPhone();

/** Shown only during a conversation, so reading the device here never disagrees with the server. */
export function Controls({ writing, onWrite }: { writing: boolean; onWrite: () => void }) {
  const muted = useEngine((s) => s.muted);
  const sight = useEngine((s) => s.sight);
  const floating = useEngine((s) => s.floating);
  return (
    <div className="flex items-center justify-center gap-3" role="group" aria-label="Commandes de la conversation">
      <Round icon={muted ? "micro-coupe" : "micro"} label={muted ? "Rouvrir le micro (M)" : "Couper le micro (M)"} on={!muted} onClick={() => engine.mute()} />
      <Round
        icon="camera"
        label={sight === "camera" ? "Fermer la caméra" : "Montrer avec la caméra"}
        on={sight === "camera"}
        onClick={() => (sight === "camera" ? engine.closeEyes() : void engine.vision(true))}
      />
      {canShareScreen() && (
        <Round
          icon="ecran"
          label={sight === "ecran" ? "Ne plus montrer mon écran" : "Montrer mon écran"}
          on={sight === "ecran"}
          onClick={() => (sight === "ecran" ? engine.closeEyes() : void engine.see("ecran"))}
        />
      )}
      {canFloat() && (
        <Round
          icon="fenetre"
          label={floating ? "Fermer la petite fenêtre" : "Garder Delta au-dessus des autres fenêtres"}
          on={Boolean(floating)}
          onClick={() => engine.effect({ do: "fenetre", on: !floating }, true)}
        />
      )}
      <Round icon="clavier" label={writing ? "Fermer le clavier" : "Écrire"} on={writing} onClick={onWrite} />
      <Round icon="fermer" label="Terminer la conversation (Échap)" danger onClick={() => engine.sleep()} />
    </div>
  );
}

/** Writing instead of speaking, and handing over photos and documents. */
export function Composer({ onSend, autoFocus = false }: { onSend?: () => void; autoFocus?: boolean }) {
  const [text, setText] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const awake = useEngine((s) => s.phase !== "veille");

  const send = () => {
    if (!text.trim()) return;
    engine.write(text);
    setText("");
    if (area.current) area.current.style.height = "";
    onSend?.();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      data-visite="ecrire"
      className="mx-auto flex w-full max-w-xl items-end gap-1 rounded-2xl border border-trait bg-nuit-3/70 p-1 transition-colors focus-within:border-glace/70"
    >
      <IconButton icon="trombone" label="Joindre une photo ou un document" onClick={() => file.current?.click()} />
      <FileInput input={file} onTaken={onSend} />
      {!awake && <IconButton icon="camera" label="Montrer avec la caméra" onClick={() => void engine.vision(true)} />}
      <textarea
        ref={area}
        value={text}
        rows={1}
        autoFocus={autoFocus}
        aria-label="Écrire à Delta"
        placeholder="Écrire à Delta"
        enterKeyHint="send"
        className="max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2 leading-6 outline-none"
        onChange={(e) => {
          setText(e.target.value);
          e.target.style.height = "";
          e.target.style.height = `${e.target.scrollHeight}px`;
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
      />
      <Button type="submit" tone="plein" aria-label="Envoyer" disabled={!text.trim()} className="size-10 !rounded-xl !px-0">
        <Icon name="envoyer" />
      </Button>
    </form>
  );
}
