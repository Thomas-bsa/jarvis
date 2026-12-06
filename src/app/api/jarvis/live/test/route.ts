import { connection } from "next/server";
import { createLiveToken, hasGemini, LIVE_VOICE, LIVE_WS, liveModels } from "@/lib/gemini";
import { TOOLS } from "@/lib/jarvis";
import { liveUrl, setupMessage, textTurn, type LiveConfig, type LiveServerMessage } from "@/lib/live-protocol";

export const maxDuration = 60;

type Result = { modele: string; resultat: string; audio_ko?: number; texte?: string; ms: number };

/** Opens a real Gemini Live conversation from the server and asks for one sentence. */
async function tryModel(model: string): Promise<Result> {
  const t0 = Date.now();
  const c: LiveConfig = {
    token: await createLiveToken(),
    models: [model],
    system: "Tu es JARVIS. Tu vouvoies Thomas et l'appelles Monsieur. Réponds en français.",
    tools: [...TOOLS, { googleSearch: {} }],
    voice: LIVE_VOICE(),
    ws: LIVE_WS,
  };
  return new Promise<Result>((resolve) => {
    let audio = 0;
    let text = "";
    let settled = false;
    const ws = new WebSocket(liveUrl(c));
    const finish = (resultat: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {}
      resolve({ modele: model, resultat, audio_ko: Math.round(audio / 1024), texte: text.trim().slice(0, 200), ms: Date.now() - t0 });
    };
    const timer = setTimeout(() => finish(audio ? "OK (lent)" : "pas de réponse en 15 s"), 15_000);
    ws.onopen = () => ws.send(JSON.stringify(setupMessage(c, model)));
    ws.onmessage = async (ev) => {
      const raw = typeof ev.data === "string" ? ev.data : await new Response(ev.data as Blob).text();
      const m = JSON.parse(raw) as LiveServerMessage;
      if (m.setupComplete) ws.send(JSON.stringify(textTurn("Dites bonjour à Monsieur en une phrase.")));
      for (const p of m.serverContent?.modelTurn?.parts ?? []) if (p.inlineData?.data) audio += (p.inlineData.data.length * 3) / 4;
      if (m.serverContent?.outputTranscription?.text) text += m.serverContent.outputTranscription.text;
      if (m.serverContent?.turnComplete) finish(audio ? "OK" : "réponse sans son");
    };
    ws.onerror = () => finish("erreur de connexion");
    ws.onclose = (e) => finish(`fermé ${e.code} ${e.reason}`.slice(0, 300));
  });
}

// Diagnostic: Thomas opens /api/jarvis/live/test and pastes the result back.
export async function GET() {
  await connection();
  if (!hasGemini()) return Response.json({ gemini: false });
  try {
    const models = await liveModels();
    const tests: Result[] = [];
    for (const m of models.slice(0, 3)) {
      const r = await tryModel(m).catch((e) => ({ modele: m, resultat: String((e as Error).message).slice(0, 300), ms: 0 }));
      tests.push(r);
      if (r.resultat.startsWith("OK")) break;
    }
    return Response.json({ voix: LIVE_VOICE(), modeles_vocaux: models, tests });
  } catch (e) {
    return Response.json({ erreur: String((e as Error).message ?? e).slice(0, 400) });
  }
}
