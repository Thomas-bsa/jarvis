"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { leave } from "@/server/actions/access";
import { closeOtherDevices, inviteDevice, newCode } from "@/server/actions/settings";
import { engine } from "../engine";
import { Button, Field, Problem, Remove, useAct } from "../kit";
import { Section } from "../page";
import { QrCode } from "../qr";

export interface OpenDevice {
  label: string;
  seen: string;
  current: boolean;
}

export function Access({ devices, minCode }: { devices: OpenDevice[]; minCode: number }) {
  const { run, busy, error } = useAct();
  const [doing, setDoing] = useState<"code" | "appareil" | null>(null);
  return (
    <Section id="acces" title="Accès">
      <ul className="divide-y divide-trait border-y border-trait">
        {devices.map((d, i) => (
          <li key={i} className="flex items-center justify-between gap-4 py-2.5">
            {d.label}
            <span className="text-sm text-brume">{d.current ? "cet appareil" : d.seen}</span>
          </li>
        ))}
      </ul>
      <Problem>{error}</Problem>
      {doing === "code" ? (
        <CodeForm minCode={minCode} onDone={() => setDoing(null)} />
      ) : doing === "appareil" ? (
        <Invite devices={devices.length} onDone={() => setDoing(null)} />
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button icon="code" onClick={() => setDoing("appareil")}>
            Ajouter un appareil
          </Button>
          <Button onClick={() => setDoing("code")}>Changer de code</Button>
          {devices.length > 1 && <Remove label="Déconnecter les autres appareils" busy={busy} onConfirm={() => run(closeOtherDevices)} />}
          <Button
            tone="nu"
            icon="sortir"
            onClick={() => {
              engine.sleep();
              // A voice is not something to leave behind on a borrowed computer.
              engine.forgetVoice();
              void leave();
            }}
          >
            Se déconnecter
          </Button>
        </div>
      )}
    </Section>
  );
}

/** Another phone or computer comes in by aiming at a picture, with nothing to type. */
function Invite({ devices, onDone }: { devices: number; onDone: () => void }) {
  const router = useRouter();
  const { run, busy, error } = useAct();
  const [code, setCode] = useState("");
  const [link, setLink] = useState<{ url: string; before: number } | null>(null);
  const arrived = link !== null && devices > link.before;
  const waiting = link !== null && !arrived;

  useEffect(() => {
    if (!waiting) return;
    const look = setInterval(() => router.refresh(), 4000);
    const stop = setTimeout(() => setLink(null), 5 * 60000);
    return () => {
      clearInterval(look);
      clearTimeout(stop);
    };
  }, [waiting, router]);

  if (arrived) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <p className="text-sauge">C&apos;est fait : Delta est ouvert sur ton autre appareil.</p>
        <Button tone="nu" onClick={onDone}>
          Fermer
        </Button>
      </div>
    );
  }
  if (link) {
    return (
      <div className="mt-5 flex flex-wrap items-center gap-6">
        <QrCode text={link.url} label="Lien pour ouvrir Delta sur un autre appareil" />
        <div className="max-w-sm space-y-2">
          <p>Vise ce code avec l&apos;appareil photo de l&apos;autre appareil, puis touche le lien.</p>
          <p className="text-sm text-brume">Il ne sert qu&apos;une fois, pendant cinq minutes. Sur iPhone, l&apos;application posée sur l&apos;écran d&apos;accueil te demandera quand même ton code, une seule fois.</p>
          <Button tone="nu" onClick={onDone} className="-ml-2">
            Annuler
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form
      className="mt-4 max-w-xs space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const { token, ...o } = await inviteDevice(code);
          if (o.ok) setLink({ url: `${location.origin}/entrer#passage=${token}`, before: devices });
          return o;
        });
      }}
    >
      <Field label="Ton code, pour confirmer">
        <input type="password" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus autoComplete="current-password" className="champ" />
      </Field>
      <Problem>{error}</Problem>
      <div className="flex gap-2">
        <Button type="submit" tone="plein" busy={busy}>
          Montrer le lien
        </Button>
        <Button tone="nu" onClick={onDone}>
          Annuler
        </Button>
      </div>
    </form>
  );
}

function CodeForm({ minCode, onDone }: { minCode: number; onDone: () => void }) {
  const { run, busy, error, said } = useAct();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  if (said) return <p className="mt-4 text-sauge">{said}</p>;
  return (
    <form
      className="mt-4 max-w-xs space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => newCode(current, next));
      }}
    >
      <Field label="Code actuel">
        <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoFocus autoComplete="current-password" className="champ" />
      </Field>
      <Field label="Nouveau code" hint={`Au moins ${minCode} caractères.`}>
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={minCode} maxLength={200} autoComplete="new-password" className="champ" />
      </Field>
      <Problem>{error}</Problem>
      <div className="flex gap-2">
        <Button type="submit" tone="plein" busy={busy}>
          Changer
        </Button>
        <Button tone="nu" onClick={onDone}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
