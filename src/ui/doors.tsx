"use client";

import { openProtocolDoor, openTalkDoor } from "@/server/actions/automation";
import { Icon } from "./icons";
import { Button, Problem, Remove, useAct } from "./kit";
import { Copy } from "./settings/parts";

// Delta called from outside the application: Siri, an automation of the phone, a sticker.

const Steps = ({ children }: { children: React.ReactNode }) => <ol className="mt-2 max-w-prose list-decimal space-y-1.5 pl-5 text-[0.9375rem] text-brume marker:text-brume">{children}</ol>;
const Say = ({ children }: { children: React.ReactNode }) => <span className="text-encre">{children}</span>;

function How({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group border-t border-trait py-1 last:border-b">
      <summary className="flex min-h-11 list-none items-center gap-2 text-[0.9375rem] [&::-webkit-details-marker]:hidden">
        <Icon name="droite" className="size-4 text-brume transition-transform group-open:rotate-90" />
        {title}
      </summary>
      <div className="pb-4 pl-6">{children}</div>
    </details>
  );
}

/** The address of one protocol, and what to do with it. */
export function ProtocolDoor({ id, name, door, site }: { id: string; name: string; door: string | null; site: string }) {
  const { run, busy, error } = useAct();
  const address = door && `${site}/api/declencher/${door}`;
  return (
    <section className="border-t border-trait pt-4">
      <h3 className="font-medium">Le lancer sans ouvrir Delta</h3>
      <p className="mt-1 max-w-prose text-[0.9375rem] text-brume">En arrivant chez toi, en montant en voiture, en posant le téléphone sur une étiquette NFC, à l&apos;arrêt du réveil. Il te faut une adresse secrète, que ton téléphone appellera.</p>
      {!address ? (
        <Button className="mt-3" icon="prise" busy={busy} onClick={() => run(() => openProtocolDoor(id, true))}>
          Créer l&apos;adresse
        </Button>
      ) : (
        <>
          <Copy label={`Adresse secrète du protocole ${name}`} text={address} />
          <p className="mt-2 text-sm text-brume">
            Elle suffit pour lancer ce protocole, et rien d&apos;autre : garde-la pour toi. Ajoute <Say>?voix=1</Say> à la fin pour recevoir la voix de Delta au lieu du texte.
          </p>
          <div className="mt-3">
            <How title="iPhone : une automatisation">
              <Steps>
                <li>
                  Ouvre l&apos;application <Say>Raccourcis</Say>, onglet <Say>Automatisation</Say>, puis <Say>+</Say>.
                </li>
                <li>
                  Choisis le moment : <Say>Arrivée</Say>, <Say>Départ</Say>, <Say>CarPlay</Say>, <Say>NFC</Say>, <Say>Alarme</Say> ou <Say>Sommeil</Say>. Coche <Say>Exécuter immédiatement</Say>.
                </li>
                <li>
                  Ajoute l&apos;action <Say>Obtenir le contenu de l&apos;URL</Say> et colle l&apos;adresse.
                </li>
                <li>
                  Pour l&apos;entendre : adresse avec <Say>?voix=1</Say>, puis l&apos;action <Say>Lire le son</Say>. Sinon, la réponse arrive en notification.
                </li>
              </Steps>
            </How>
            <How title="Android">
              <Steps>
                <li>
                  Installe <Say>MacroDroid</Say> (gratuit), et crée une macro.
                </li>
                <li>
                  Déclencheur : un lieu, le Bluetooth de la voiture, une étiquette NFC, une heure.
                </li>
                <li>
                  Action : <Say>Requête HTTP</Say>, méthode GET, avec l&apos;adresse. La réponse arrive en notification.
                </li>
              </Steps>
            </How>
            <How title="Maison connectée">
              <p className="max-w-prose text-[0.9375rem] text-brume">Home Assistant, Homey, Jeedom, IFTTT : tout ce qui sait appeler un webhook peut lancer cette adresse, en GET ou en POST. Le texte envoyé dans « texte » est transmis à Delta comme une information.</p>
            </How>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button busy={busy} onClick={() => run(() => openProtocolDoor(id, true))}>
              Changer l&apos;adresse
            </Button>
            <Remove label="Fermer l'accès" busy={busy} onConfirm={() => run(() => openProtocolDoor(id, false))} />
          </div>
        </>
      )}
      <Problem>{error}</Problem>
    </section>
  );
}

/** "Dis Siri, parle à Delta": the nearest thing to a name that always listens. */
export function SiriDoor({ door, site }: { door: string | null; site: string }) {
  const { run, busy, error } = useAct();
  if (!door) {
    return (
      <>
        <Button icon="micro" busy={busy} onClick={() => run(() => openTalkDoor(true))}>
          Créer l&apos;adresse
        </Button>
        <Problem>{error}</Problem>
      </>
    );
  }
  return (
    <div>
      <Copy label="Adresse secrète pour parler à Delta" text={`${site}/api/declencher/${door}?voix=1`} />
      <p className="mt-2 max-w-prose text-sm text-brume">Cette adresse permet de parler à Delta à ta place : ne la donne à personne. Si elle a circulé, change-la, l&apos;ancienne meurt aussitôt.</p>
      <div className="mt-4 max-w-2xl">
        <How title="iPhone : « Dis Siri, parle à Delta »">
          <Steps>
            <li>
              Dans <Say>Raccourcis</Say>, crée un raccourci nommé <Say>Parle à Delta</Say> : ce nom est la phrase à dire à Siri.
            </li>
            <li>
              Ajoute l&apos;action <Say>Dicter du texte</Say>, en français.
            </li>
            <li>
              Ajoute <Say>Obtenir le contenu de l&apos;URL</Say> : colle l&apos;adresse, méthode <Say>POST</Say>, corps <Say>JSON</Say>, un champ texte nommé <Say>texte</Say> dont la valeur est <Say>Texte dicté</Say>.
            </li>
            <li>
              Ajoute <Say>Lire le son</Say>. C&apos;est la voix de Delta qui répond, même téléphone en poche.
            </li>
            <li>
              Pour enchaîner sans redire la phrase, termine par <Say>Exécuter le raccourci</Say> sur lui-même.
            </li>
          </Steps>
        </How>
        <How title="iPhone : le bouton Action, ou un tapotement au dos">
          <p className="max-w-prose text-[0.9375rem] text-brume">
            Le même raccourci se lance d&apos;un appui : Réglages, <Say>Bouton Action</Say>, <Say>Raccourci</Say> ; ou Réglages, Accessibilité, Toucher, <Say>Toucher le dos de l&apos;appareil</Say>.
          </p>
        </How>
        <How title="Android">
          <Steps>
            <li>
              Installe <Say>HTTP Shortcuts</Say> (gratuit), et crée un raccourci avec l&apos;adresse, en POST.
            </li>
            <li>
              Paramètre de formulaire <Say>texte</Say> : une variable de type « saisie vocale ». Réponse : lire le son, ou afficher le texte si tu retires <Say>?voix=1</Say>.
            </li>
            <li>Pose-le sur l&apos;écran d&apos;accueil ou dans les réglages rapides.</li>
          </Steps>
        </How>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button busy={busy} onClick={() => run(() => openTalkDoor(true))}>
          Changer l&apos;adresse
        </Button>
        <Remove label="Fermer l'accès" busy={busy} onConfirm={() => run(() => openTalkDoor(false))} />
      </div>
      <Problem>{error}</Problem>
    </div>
  );
}
