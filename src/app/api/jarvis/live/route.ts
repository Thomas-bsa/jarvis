import { isAuthed } from "@/lib/auth";
import { createLiveToken, hasGemini, LIVE_VOICE, LIVE_WS, liveModels } from "@/lib/gemini";
import { liveSystem, TOOLS } from "@/lib/jarvis";
import type { LiveConfig } from "@/lib/live-protocol";

// Gives the phone what it needs to open a real-time voice conversation with Gemini:
// a single-use key (the real key stays here), the best model names, and Jarvis's instructions.
export async function POST(req: Request) {
  if (!(await isAuthed())) return Response.json({ error: "non autorisé" }, { status: 401 });
  if (!hasGemini()) return Response.json({ error: "cle" }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { mode?: string };
  try {
    const [token, models, system] = await Promise.all([
      createLiveToken(),
      liveModels(),
      liveSystem(body.mode === "bilan" ? "bilan" : "libre"),
    ]);
    if (!models.length) return Response.json({ error: "aucun modèle vocal disponible" }, { status: 502 });
    const config: LiveConfig = { token, models, system, tools: [...TOOLS, { googleSearch: {} }], voice: LIVE_VOICE(), ws: LIVE_WS };
    return Response.json(config);
  } catch (e) {
    console.error(e);
    return Response.json({ error: String((e as Error).message ?? e).slice(0, 300) }, { status: 502 });
  }
}
