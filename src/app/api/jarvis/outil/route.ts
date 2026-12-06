import { isAuthed } from "@/lib/auth";
import { runTool } from "@/lib/jarvis";

// Runs one of Jarvis's tools (log work, remember a fact…) when the live voice model asks for it.
export async function POST(req: Request) {
  if (!(await isAuthed())) return Response.json({ error: "non autorisé" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { name?: string; args?: Record<string, unknown> };
  if (typeof body.name !== "string") return Response.json({ ok: false, message: "outil manquant" }, { status: 400 });
  try {
    return Response.json(await runTool(body.name, body.args && typeof body.args === "object" ? body.args : {}));
  } catch (e) {
    console.error(e);
    return Response.json({ ok: false, message: "erreur de l'outil" });
  }
}
