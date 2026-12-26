import "server-only";
import { GoogleError, accessToken, host } from "./link";

// One way of talking to Google, and of understanding its refusals.

const SERVICES = {
  agenda: { base: () => `${host("www.googleapis.com")}/calendar/v3`, name: "Google Calendar API", id: "calendar-json.googleapis.com", box: "ton agenda" },
  courrier: { base: () => `${host("gmail.googleapis.com")}/gmail/v1`, name: "Gmail API", id: "gmail.googleapis.com", box: "ton courrier" },
  sante: { base: () => `${host("health.googleapis.com")}/v4`, name: "Google Health API", id: "health.googleapis.com", box: "ta santé" },
} as const;
export type Service = keyof typeof SERVICES;

interface Options {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | string[] | undefined>;
  body?: unknown;
  timeout?: number;
  /** A question asked with POST: it changes nothing, so it can be asked again. */
  harmless?: boolean;
}

export async function google<T>(service: Service, path: string, { method = "GET", query = {}, body, timeout = 9000, harmless = method === "GET" }: Options = {}): Promise<T> {
  const params = new URLSearchParams(Object.entries(query).flatMap(([k, v]) => (v === undefined ? [] : Array.isArray(v) ? v.map((x) => [k, x]) : [[k, String(v)]])));
  const url = `${SERVICES[service].base()}/${path}${params.size ? `?${params}` : ""}`;
  let token = await accessToken();
  for (let turn = 0; ; turn++) {
    let failure: GoogleError;
    try {
      const res = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(timeout),
      });
      if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
      failure = understand(service, res.status, await res.text().catch(() => ""));
    } catch (e) {
      if (e instanceof GoogleError) throw e;
      failure = new GoogleError("reseau", "Google ne répond pas.");
    }
    if (turn) throw failure;
    if (failure.status === 401) token = await accessToken(true);
    // Asking again costs nothing; writing twice could.
    else if (harmless && (failure.trouble === "quota" || failure.trouble === "reseau")) await new Promise((ok) => setTimeout(ok, 500));
    else throw failure;
  }
}

interface Refusal {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    errors?: { reason?: string }[];
    details?: { reason?: string; metadata?: Record<string, string> }[];
  };
}

function understand(service: Service, status: number, text: string): GoogleError {
  const { name, id, box } = SERVICES[service];
  let refusal: Refusal = {};
  try {
    refusal = JSON.parse(text) as Refusal;
  } catch {}
  const e = refusal.error ?? {};
  const reasons = [...(e.details ?? []).map((d) => d.reason), ...(e.errors ?? []).map((x) => x.reason), e.status].filter(Boolean).join(" ");
  const said = (e.message ?? "").replace(/\s+/g, " ").slice(0, 200);
  if (status === 401) return new GoogleError("coupe", "Google refuse l'autorisation de Delta.", 401);
  if (/SERVICE_DISABLED|accessNotConfigured/.test(reasons)) {
    const project = (e.details ?? []).map((d) => d.metadata?.consumer).find(Boolean)?.replace("projects/", "");
    return new GoogleError(
      "api",
      `« ${name} » n'est pas activée dans ton projet Google. Active-la, puis attends une minute.`,
      status,
      `https://console.cloud.google.com/apis/library/${id}${project && /^[\w-]+$/.test(project) ? `?project=${project}` : ""}`
    );
  }
  if (/SCOPE_INSUFFICIENT|insufficientPermissions/i.test(reasons)) return new GoogleError("case", `Google n'a pas ouvert ${box} à Delta : une case est restée vide. Relie de nouveau ton compte et coche tout.`, status);
  if (/not linked to Google Health/i.test(said)) return new GoogleError("compte", "Ce compte n'utilise pas encore Google Health. Ouvre l'application Google Health avec ce même compte, termine l'inscription, puis réessaie.", status);
  if (status === 429 || /rateLimitExceeded|RATE_LIMIT|QUOTA_EXCEEDED|RESOURCE_EXHAUSTED/i.test(reasons)) return new GoogleError("quota", "Google demande de patienter un peu.", status);
  if (status >= 500) return new GoogleError("reseau", "Google ne répond pas.", status);
  if (/forbiddenForNonOrganizer|requiredAccessLevel/.test(reasons)) return new GoogleError("refus", "Seule la personne qui organise peut changer ce rendez-vous.", status);
  if (status === 404 || status === 410) return new GoogleError("refus", "Google ne trouve plus cet élément.", status);
  return new GoogleError("refus", `Google refuse${said ? ` : ${said}` : ` (${status}).`}`, status);
}
