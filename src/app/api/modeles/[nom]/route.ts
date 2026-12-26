import { MODELS, PART, partsOf, type ModelName } from "@/core/models";
import { owned } from "@/server/auth";

export const maxDuration = 60;

/** One part of a small model for the device. Through here, the browser only ever talks to Delta. */
export const GET = owned(async (request) => {
  const url = new URL(request.url);
  const name = url.pathname.split("/").pop() as ModelName;
  if (!Object.hasOwn(MODELS, name)) return Response.json({ error: "Modèle inconnu." }, { status: 404 });
  const model = MODELS[name];
  const part = Number(url.searchParams.get("part") ?? 0);
  if (!Number.isInteger(part) || part < 0 || part >= partsOf(model)) return Response.json({ error: "Morceau inconnu." }, { status: 400 });
  const from = part * PART;
  const to = Math.min(model.bytes, from + PART);
  const res = await fetch(model.url, { headers: { Range: `bytes=${from}-${to - 1}` }, cache: "no-store", signal: AbortSignal.timeout(50000) }).catch(() => null);
  const data = res?.status === 206 ? await res.arrayBuffer().catch(() => null) : null;
  if (data?.byteLength !== to - from) return Response.json({ error: "Le téléchargement n'aboutit pas. Réessaie plus tard." }, { status: 502 });
  return new Response(data, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "private, max-age=31536000, immutable" } });
});
