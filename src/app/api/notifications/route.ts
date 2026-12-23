import type { Kinds } from "@/server/db";
import { owned } from "@/server/auth";
import { addDevice, knownDevice, notify, publicKey, removeDevice } from "@/server/push";

export const GET = owned(async (request) => {
  const endpoint = new URL(request.url).searchParams.get("appareil");
  return Response.json({ key: await publicKey(), known: endpoint ? await knownDevice(endpoint) : false });
});

export const POST = owned(async (request) => {
  const { subscription, label } = (await request.json()) as { subscription?: Kinds["device"]["subscription"]; label?: string };
  if (!subscription?.endpoint?.startsWith("https://") || !subscription.keys?.p256dh || !subscription.keys.auth) {
    return Response.json({ error: "Abonnement illisible." }, { status: 400 });
  }
  await addDevice({ endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } }, String(label ?? "").slice(0, 60));
  return Response.json({ ok: true });
});

export const DELETE = owned(async (request) => {
  const { endpoint } = (await request.json()) as { endpoint?: string };
  if (endpoint) await removeDevice(endpoint);
  return Response.json({ ok: true });
});

/** A trial run. */
export const PUT = owned(async () => {
  const sent = await notify({ title: "Delta", body: "Je t'entends, et tu m'entends. Tout est en place.", url: "/", tag: "essai" });
  return Response.json({ sent });
});
