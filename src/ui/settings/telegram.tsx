"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { newPairing, plugRobot, setTelegram, unplugRobot } from "@/server/actions/telegram";
import type { TelegramState } from "@/server/telegram/link";
import { Icon } from "../icons";
import { Button, Field, Problem, Remove, Switch, useAct } from "../kit";
import { Section } from "../page";
import { QrCode } from "../qr";
import { Light } from "./parts";

/** Delta in a messenger: from a watch, a car, or a borrowed computer. */
export function Telegram({ telegram, trial }: { telegram: TelegramState; trial: boolean }) {
  return (
    <Section id="telegram" title="Telegram" note="Écris ou parle à Delta depuis Telegram, envoie-lui des photos et des documents, et reçois-y tes rappels. C'est la même mémoire, et le robot ne répond qu'à toi.">
      {trial ? <p className="max-w-prose">Tu es dans une version d&apos;essai. Telegram se reliera à l&apos;adresse définitive de Delta, après sa mise en ligne.</p> : telegram.bot ? <Plugged telegram={telegram} bot={telegram.bot} /> : <Assistant />}
    </Section>
  );
}

const Outside = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-glace hover:underline">
    {children} <Icon name="dehors" className="size-4" />
  </a>
);

function Assistant() {
  const { run, busy, error } = useAct();
  const [token, setToken] = useState("");
  return (
    <div className="space-y-5">
      <ol className="max-w-prose list-decimal space-y-2 pl-5 text-[0.9375rem] text-brume marker:text-brume">
        <li>
          Ouvre <Outside href="https://t.me/BotFather">BotFather</Outside>, le robot officiel de Telegram, et envoie-lui <span className="text-encre">/newbot</span>.
        </li>
        <li>
          Donne-lui un nom (Delta), puis un identifiant libre qui se termine par <span className="text-encre">bot</span>.
        </li>
        <li>Copie la clé qu&apos;il te répond, une longue suite de chiffres et de lettres, et colle-la ici.</li>
      </ol>
      <form
        className="max-w-lg space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => plugRobot(token));
        }}
      >
        <Field label="Clé du robot">
          <input value={token} onChange={(e) => setToken(e.target.value)} required type="password" autoComplete="off" spellCheck={false} placeholder="123456789:AA…" className="champ" />
        </Field>
        <Problem>{error}</Problem>
        <Button type="submit" tone="plein" busy={busy}>
          {busy ? "Telegram vérifie" : "Relier le robot"}
        </Button>
      </form>
    </div>
  );
}

function Plugged({ telegram, bot }: { telegram: TelegramState; bot: string }) {
  const router = useRouter();
  const { run, busy, error } = useAct();
  const waiting = !telegram.who;

  // The owner opens the link on a phone: show here that Delta has recognised them.
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => router.refresh(), 4000);
    const stop = setTimeout(() => clearInterval(timer), 15 * 60000);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [waiting, router]);

  return (
    <div className="space-y-6">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <Light on={!waiting}>{waiting ? `@${bot} attend que tu te présentes` : `@${bot} ne répond qu'à ${telegram.who}`}</Light>
        <Remove label="Débrancher" busy={busy} onConfirm={() => run(unplugRobot)} />
      </div>
      {waiting &&
        (telegram.pair ? (
          <div className="flex flex-wrap items-center gap-6">
            <QrCode text={telegram.pair} label="Lien vers ton robot Telegram" />
            <div className="max-w-sm space-y-2">
              <p>Vise ce code avec ton téléphone, puis appuie sur « Démarrer » dans Telegram.</p>
              <Outside href={telegram.pair}>Ou ouvre-le sur cet appareil</Outside>
              <p className="text-sm text-brume">Ce lien ne sert qu&apos;une fois, pendant un quart d&apos;heure. Il dit à Delta que c&apos;est toi.</p>
            </div>
          </div>
        ) : (
          <div>
            <p className="max-w-prose text-brume">Le lien a expiré avant d&apos;être ouvert.</p>
            <Button className="mt-2" tone="plein" busy={busy} onClick={() => run(newPairing)}>
              Refaire un lien
            </Button>
          </div>
        ))}
      {!waiting && (
        <div className="divide-y divide-trait border-y border-trait">
          <Switch label="Rappels et messages sur Telegram" hint="Rendez-vous, rappels, protocoles, veilles et recherches, en plus des notifications." checked={telegram.alerts} onChange={(alerts) => run(() => setTelegram({ alerts }))} />
          <Switch label="Répondre à voix haute" hint="À un message vocal, Delta répond par un message vocal, avec le texte dessous." checked={telegram.voice} onChange={(voice) => run(() => setTelegram({ voice }))} />
        </div>
      )}
      <Problem>{error}</Problem>
    </div>
  );
}
