import { COMPANION, companionFor, readState, sayState, type ComputerAction, type ComputerState, type System } from "@/core/computer";
import { isPhone } from "./appareil";

// The companion of this computer. The page reaches it on the machine itself: what is said
// to it never leaves the computer, and the key that opens it never leaves this browser.

const KEY = "delta-compagnon";

export type Refusal = "ferme" | "demande" | "interdit" | "cle";
export const WHY: Record<Refusal, string> = {
  ferme: "Le compagnon ne répond pas. Il doit être ouvert sur cet ordinateur.",
  demande: "Je n'ai pas pu joindre le compagnon. Accepte quand le navigateur demande l'accès aux applications de cet appareil, et vérifie que le compagnon est ouvert.",
  interdit: "Le navigateur empêche Delta de joindre le compagnon. Clique sur l'icône à gauche de l'adresse, puis autorise l'accès aux applications de cet appareil.",
  cle: "Le compagnon ouvert ici a été fait pour un autre navigateur. Télécharge-le de nouveau depuis les réglages.",
};

export interface Obeyed {
  ok: boolean;
  message: string;
  refusal?: Refusal;
  state?: ComputerState;
}

const stored = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

const agent = () => (typeof navigator === "undefined" ? "" : navigator.userAgent);
/** The computers for which a companion exists. */
export const systemHere = (): System | null => (isPhone() ? null : /Windows/.test(agent()) ? "windows" : /Macintosh/.test(agent()) ? "mac" : null);
/** Safari keeps secure pages from talking to the machine they run on. */
export const isSafari = () => /Safari\//.test(agent()) && !/Chrom|Edg|Firefox|Android/.test(agent());

/** Set up in this browser. It may be closed for now. */
export const hasCompanion = () => !isPhone() && stored() !== null;

const watchers = new Set<() => void>();
const announce = () => watchers.forEach((w) => w());
export const watchCompanion = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};

function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The program, written here for this very browser: the server never sees its key. */
export async function downloadCompanion(system: System): Promise<void> {
  const res = await fetch(`/compagnon/${system}.txt`, { cache: "no-store" }).catch(() => null);
  if (!res?.ok) throw new Error("Le programme n'a pas pu être téléchargé. Réessaie dans un instant.");
  const key = stored() ?? newKey();
  const program = companionFor(await res.text(), system, location.origin, key);
  try {
    localStorage.setItem(KEY, key);
  } catch {
    throw new Error("Ce navigateur ne garde rien pour ce site : le compagnon ne pourrait pas le reconnaître.");
  }
  const url = URL.createObjectURL(new Blob([program], { type: "application/octet-stream" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = FILES[system];
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
  announce();
}
export const FILES: Record<System, string> = { windows: "compagnon-delta.ps1", mac: "compagnon-delta.pl" };

/** The program already downloaded no longer obeys: its key is lost. */
export function forgetCompanion() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
  announce();
}

/** Chrome asks its user before a page may reach the programs of the machine. */
async function permission(): Promise<PermissionState | null> {
  for (const name of ["loopback-network", "local-network-access"]) {
    const status = await navigator.permissions?.query({ name: name as PermissionName }).catch(() => null);
    if (status) return status.state;
  }
  return null;
}

/** Says where the request goes, for the browsers that want to know. An older one would choke on it. */
function towardsMachine(): object {
  const hint = { targetAddressSpace: "loopback" };
  try {
    new Request(COMPANION, hint as RequestInit);
    return hint;
  } catch {
    return {};
  }
}

async function call(path: string, body?: object): Promise<{ data: unknown } | { refusal: Refusal }> {
  const key = stored();
  if (!key) return { refusal: "ferme" };
  const init = {
    method: body ? "POST" : "GET",
    headers: { "X-Delta": key, ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    // While the browser asks its question, the order waits for the answer.
    signal: AbortSignal.timeout((await permission()) === "prompt" ? 90000 : 15000),
    ...towardsMachine(),
  } as RequestInit;
  const res = await fetch(COMPANION + path, init).catch(() => null);
  if (!res) return { refusal: ({ denied: "interdit", prompt: "demande", granted: "ferme" } as const)[(await permission()) ?? "granted"] };
  if (res.status === 401) return { refusal: "cle" };
  return { data: await res.json().catch(() => null) };
}

const refused = (refusal: Refusal): Obeyed => ({ ok: false, message: WHY[refusal], refusal });

export async function orderComputer(action: ComputerAction, value = ""): Promise<Obeyed> {
  const r = await call(...((action === "etat" ? ["/etat"] : ["/agir", { action, valeur: value }]) as [string, object?]));
  if ("refusal" in r) return refused(r.refusal);
  if (action === "etat") {
    const state = readState(r.data);
    return state ? { ok: true, message: sayState(state), state } : { ok: false, message: "L'ordinateur n'a pas su dire comment il va." };
  }
  const { ok, message } = (r.data ?? {}) as { ok?: unknown; message?: unknown };
  return { ok: ok === true, message: typeof message === "string" && message ? message.slice(0, 700) : "L'ordinateur a répondu, mais je n'ai pas compris." };
}
