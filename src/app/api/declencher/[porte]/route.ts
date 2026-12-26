import { asSound, behind, hearBehind, mayPass, runBehind } from "@/server/doors";
import { GeminiError } from "@/server/gemini";

// No session here: the address itself is the key (see server/doors.ts).
export const maxDuration = 300;

const plain = (text: string, status = 200) =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

/** The sentence, however the shortcut has sent it. */
async function sentence(request: Request): Promise<string> {
  const url = new URL(request.url).searchParams;
  const inUrl = url.get("texte") ?? url.get("text") ?? "";
  if (request.method === "GET") return inUrl.trim();
  const kind = request.headers.get("content-type") ?? "";
  const body = await (async () => {
    if (/json/.test(kind)) {
      const data = (await request.json()) as Record<string, unknown> | string;
      return typeof data === "string" ? data : String(data?.texte ?? data?.text ?? Object.values(data ?? {})[0] ?? "");
    }
    if (/form/.test(kind)) {
      const form = await request.formData();
      const given = form.get("texte") ?? form.get("text") ?? [...form.values()][0];
      return typeof given === "string" ? given : "";
    }
    return request.text();
  })().catch(() => "");
  return (body || inUrl).trim().slice(0, 8000);
}

async function pass(request: Request, { params }: RouteContext<"/api/declencher/[porte]">) {
  const { porte } = await params;
  const found = await behind(porte);
  // The same words whatever is wrong: nothing to learn by knocking.
  if (!found) return plain("Cette adresse ne mène nulle part. Refais-la dans Delta.", 404);
  if (!(await mayPass(porte))) return plain("Doucement : réessaie dans une minute.", 429);
  const aloud = /^(?:1|oui|true)$/.test(new URL(request.url).searchParams.get("voix") ?? "");
  try {
    const words = await sentence(request);
    if (found.kind === "parole" && !words) return plain("Je n'ai rien entendu. Le raccourci doit envoyer ta phrase dans « texte ».", 400);
    const said = found.kind === "parole" ? await hearBehind(words) : await runBehind(found.protocol, words, aloud);
    if (!aloud) return plain(said);
    const sound = await asSound(said).catch((e) => void console.error("door voice", (e as Error).message));
    if (!sound) return plain(said);
    return new Response(new Uint8Array(sound), { headers: { "Content-Type": "audio/mpeg", "Content-Disposition": 'inline; filename="delta.mp3"', "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
  } catch (e) {
    if (e instanceof GeminiError) return plain(e.message, 502);
    console.error("door", e);
    return plain("Quelque chose m'a échappé. Recommence dans un instant.", 500);
  }
}

export const GET = pass;
export const POST = pass;
/** Some applications look at an address before calling it: looking starts nothing. */
export const HEAD = async () => new Response(null, { status: 204 });
