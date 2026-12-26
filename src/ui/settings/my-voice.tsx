"use client";

import { useEffect, useState } from "react";
import { SENTENCES } from "@/voice/oreille";
import { Lesson } from "@/voice/lecon";
import { useStore } from "@/voice/store";
import { engine, useEngine } from "../engine";
import { Button, Problem, Remove, Sheet, Switch } from "../kit";

/** Kept on this device only: neither the voice nor its print ever leaves it. */
export function MyVoice() {
  const { known, only } = useEngine((s) => s.ear);
  const [learning, setLearning] = useState(false);
  return (
    <div id="ma-voix" className="mt-8 scroll-mt-6 border-y border-trait">
      {known ? (
        <>
          <Switch
            label="N'écouter que ma voix"
            hint="Sur cet appareil, la télévision, un proche ou un passant restent sans réponse. Avec « Répondre à son nom », attends que Delta te réponde, puis dis ta demande."
            checked={only}
            onChange={(on) => engine.listenOnly(on)}
          />
          <div className="flex flex-wrap items-center gap-2 pb-3">
            <Button onClick={() => setLearning(true)}>Réapprendre ma voix</Button>
            <Remove label="Oublier ma voix" onConfirm={() => engine.forgetVoice()} />
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3">
          <p className="max-w-prose min-w-0 flex-1 basis-72">
            Reconnaître ma voix
            <span className="mt-0.5 block text-[0.8125rem] leading-snug text-brume">Delta peut ne répondre qu&apos;à toi, et laisser parler la télévision ou les autres. Il lui faut trois phrases, lues à voix haute.</span>
          </p>
          <Button onClick={() => setLearning(true)}>Apprendre ma voix</Button>
        </div>
      )}
      {learning && <Learning onClose={() => setLearning(false)} />}
    </div>
  );
}

function Learning({ onClose }: { onClose: () => void }) {
  const [lesson] = useState(() => new Lesson(engine));
  const s = useStore(lesson.store, (x) => x);
  useEffect(() => () => lesson.stop(), [lesson]);
  return (
    <Sheet title="Apprendre ma voix" onClose={onClose}>
      <div className="min-h-64 space-y-5">
        {s.step === "debut" && (
          <>
            <p>Lis trois phrases à voix haute, comme tu parles d&apos;habitude, là où tu te sers de Delta le plus souvent.</p>
            <p className="text-[0.9375rem] text-brume">
              Ta voix ne quitte pas cet appareil. Il n&apos;en garde pas le son, seulement une suite de nombres qui la distingue des autres. La première fois, il télécharge de quoi faire ce calcul : environ 32 Mo.
            </p>
            <Button tone="plein" icon="micro" onClick={() => void lesson.start()}>
              Commencer
            </Button>
          </>
        )}

        {s.step === "prepare" && (
          <div role="status">
            <p>{s.share > 0 && s.share < 1 ? "Je télécharge de quoi reconnaître une voix" : "Je me prépare"}</p>
            <progress value={s.share} max={1} className="barre mt-3 w-full" aria-label="Téléchargement" />
          </div>
        )}

        {s.step === "phrase" && (
          <>
            <p className="text-sm text-brume">
              Phrase {s.at + 1} sur {SENTENCES.length}
            </p>
            <p className="font-serif text-[1.375rem] leading-snug text-balance">{SENTENCES[s.at]}</p>
            <Loudness level={s.level} words={s.thinking ? "Un instant" : "Lis-la à voix haute, je t'écoute"} />
            <Problem>{s.note}</Problem>
          </>
        )}

        {s.step === "essai" && (
          <>
            <p className="font-serif text-[1.375rem] leading-snug">Je connais ta voix.</p>
            <p className="text-[0.9375rem] text-brume">Dis quelque chose pour essayer, puis fais parler quelqu&apos;un d&apos;autre.</p>
            <Loudness level={s.level} words={s.thinking ? "Un instant" : "Je t'écoute"} />
            <p role="status" className={`min-h-7 text-lg ${s.heard === "toi" ? "text-sauge" : "text-ambre"}`}>
              {s.heard === "toi" ? "C'est toi." : s.heard === "autre" ? "Ce n'est pas toi." : ""}
            </p>
            <Button tone="plein" onClick={onClose}>
              Terminer
            </Button>
          </>
        )}

        {s.step === "echec" && (
          <>
            <Problem>{s.note}</Problem>
            <Button onClick={() => void lesson.start()}>Réessayer</Button>
          </>
        )}
      </div>
    </Sheet>
  );
}

const BARS = 24;

/** The microphone hears something: the bars say so. */
function Loudness({ level, words }: { level: number; words: string }) {
  return (
    <div>
      <div className="flex h-10 items-center gap-1" aria-hidden>
        {Array.from({ length: BARS }, (_, i) => {
          const far = Math.abs(i - (BARS - 1) / 2) / (BARS / 2);
          return <span key={i} className="flex-1 rounded-full bg-glace transition-[height] duration-100" style={{ height: `${Math.max(8, level * 100 * (1 - far * far) * (0.7 + 0.3 * Math.sin(i * 2.4)))}%` }} />;
        })}
      </div>
      <p className="mt-2 text-sm text-brume">{words}</p>
    </div>
  );
}
