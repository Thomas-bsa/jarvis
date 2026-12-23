"use client";

import { useSyncExternalStore } from "react";
import { Button } from "../kit";
import { Section } from "../page";
import { installOffer, isApple, isInstalled } from "./device";

type Way = "faite" | "apple" | "offre" | "menu";
const way = (): Way => (isInstalled() ? "faite" : isApple() ? "apple" : installOffer.available() ? "offre" : "menu");

/** Delta as a real application, with its icon. Hidden once it is done. */
export function Installation() {
  const how = useSyncExternalStore<Way>(installOffer.subscribe, way, () => "faite");
  if (how === "faite") return null;
  return (
    <Section title="Installer l'application" note="Delta s'ouvre alors en plein écran, avec son icône, et peut t'envoyer des notifications.">
      {how === "offre" ? (
        <Button tone="plein" icon="telecharger" onClick={() => void installOffer.accept()}>
          Installer Delta
        </Button>
      ) : how === "apple" ? (
        <ol className="list-decimal space-y-1 pl-5 marker:text-brume">
          <li>Ouvre cette page dans Safari.</li>
          <li>Touche le bouton Partager, puis « Sur l&apos;écran d&apos;accueil ».</li>
          <li>Ouvre Delta par sa nouvelle icône : le code te sera demandé une fois.</li>
        </ol>
      ) : (
        <p className="text-brume">Dans le menu de ton navigateur, choisis « Installer Delta » ou « Ajouter à l&apos;écran d&apos;accueil ».</p>
      )}
    </Section>
  );
}
