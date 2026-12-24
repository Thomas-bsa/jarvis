import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MIN_CODE, hasOwner, isOwner } from "@/server/auth";
import { databaseMissing } from "@/server/db";
import { Threshold } from "@/ui/threshold";
import { Door } from "@/ui/door";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Entrer" };

export default async function Entrer() {
  if (databaseMissing()) return <MissingDatabase />;
  let known: boolean;
  try {
    const [owner, exists] = await Promise.all([isOwner(), hasOwner()]);
    if (owner) redirect("/");
    known = exists;
  } catch (e) {
    if (e instanceof Error && !("digest" in e)) return <SilentDatabase detail={e.message} />;
    throw e;
  }
  return (
    <Threshold>
      <h1 className="font-serif text-4xl leading-tight">{known ? "Te revoilà." : "Bienvenue chez toi."}</h1>
      <p className="mt-3 text-brume">
        {known ? "Entre ton code pour ouvrir Delta." : "Delta sera à une seule personne : toi. Choisis le code qui en gardera l'accès sur tous tes appareils."}
      </p>
      <Door known={known} min={MIN_CODE} />
    </Threshold>
  );
}

function MissingDatabase() {
  return (
    <Threshold>
      <h1 className="font-serif text-4xl leading-tight">Il manque une mémoire à Delta</h1>
      <p className="mt-3 text-brume">Relie une base Supabase, gratuite, à ce projet Vercel. Le reste se crée automatiquement.</p>
      <ol className="mt-6 list-decimal space-y-3 pl-5 marker:text-brume">
        <li>Sur Vercel, ouvre le projet, puis l&apos;onglet Storage.</li>
        <li>Choisis Create Database, puis Supabase, et valide l&apos;offre gratuite.</li>
        <li>Relie la base au projet, puis lance un nouveau déploiement (Deployments, Redeploy).</li>
      </ol>
    </Threshold>
  );
}

function SilentDatabase({ detail }: { detail: string }) {
  return (
    <Threshold>
      <h1 className="font-serif text-4xl leading-tight">La mémoire de Delta ne répond pas</h1>
      <p className="mt-3 text-brume">
        Une base Supabase gratuite s&apos;endort après une semaine sans visite. Ouvre-la sur supabase.com, touche « Resume project » ou « Restore project », patiente quelques minutes, puis recharge cette page.
      </p>
      <p className="releve mt-6 text-brume">{detail}</p>
    </Threshold>
  );
}
