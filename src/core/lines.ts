// Google's live voices: which to talk to, in what order, and where to go after a refusal.

/** When Google's own list cannot be read. */
const KNOWN = ["gemini-live-1", "gemini-4-live", "gemini-3.8-live", "gemini-3.1-flash-live-preview", "gemini-2.5-flash-native-audio-latest"];
/** "duplex" cannot take written turns, and the others are not assistants. */
const NOT_FOR_US = /translate|transcribe|tts|image|music|robotics|duplex|avatar|thinking|embedding/;

/** Models of the 2.5 and 3.1 generations know neither spoken languages nor slow tools. */
export const modern = (name: string) => /^gemini-live-/.test(name) || Number(/^gemini-(\d+(?:\.\d+)?)/.exec(name)?.[1] ?? 0) >= 3.5;

/** "gemini-live-2" over "gemini-live-1" over "gemini-4-live" over the older previews. */
function rank(name: string): number {
  const live = /^gemini-live-(\d+(?:\.\d+)?)/.exec(name);
  const dated = /^gemini-(\d+(?:\.\d+)?)/.exec(name);
  let score = live ? 1000 + Number(live[1]) * 10 : Number(dated?.[1] ?? 0) * 10;
  if (/native-audio/.test(name)) score -= 100;
  if (/preview|exp/.test(name)) score -= 5;
  return score;
}

/** The three best, then two of the older generation: less gifted, but they ask for less and refuse less. */
export function chooseModels(names: string[]): string[] {
  const usable = [...new Set(names)].filter((n) => !NOT_FOR_US.test(n));
  const sorted = (usable.length ? usable : [...KNOWN]).sort((a, b) => rank(b) - rank(a));
  return [...sorted.filter(modern).slice(0, 3), ...sorted.filter((n) => !modern(n)).slice(0, 2)];
}

export const EXHAUSTED = "quota épuisé";
export const GONE = "modèle indisponible";
/** Google never answered the call: the network's doing, not the model's. */
export const UNREACHED = "connexion impossible";

/** Why a line was cut, in words that help. Google names its method, "bidiGenerateContent", in many refusals. */
export function closeReason(code: number, reason: string): string {
  if (/quota|exhausted|\brate.?limit|too many requests/i.test(reason)) return EXHAUSTED;
  if (/\bis not found\b/i.test(reason)) return GONE;
  return reason ? `refus : ${reason.slice(0, 160)}` : `ligne coupée (${code})`;
}

/**
 * The next way in after a refusal. An exhausted or missing model is passed over whatever its
 * options; web search has a quota of its own, so without it the same model may still answer.
 */
export function wayAfter(ways: { label: string; model: string }[], index: number, reason: string): number {
  const { label, model } = ways[index];
  const whole = reason === GONE || (reason === EXHAUSTED && !label.includes("+web"));
  let next = index + 1;
  while (whole && ways[next]?.model === model) next++;
  return next;
}

/** "gemini-4-live+web", for a human. */
export const wayInWords = (label: string) => label.replace("+web", " avec recherche web").replace("-classique", " avec une voix standard").replace("-simple", " sans options");
