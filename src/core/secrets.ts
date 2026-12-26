// Passwords, keys, card numbers and one-time codes, recognised by their shape. They are
// hidden before anything is kept, written in the log, or shown to an artificial intelligence.

export const HIDDEN = "[caché]";

/** Secrets wherever they stand: nobody writes these by accident. */
const SHAPES: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:sk|rk|pk)[-_](?:[A-Za-z]+[-_])*[A-Za-z0-9_-]{16,}/g,
  /\bnvapi-[\w-]{20,}|\bgsk_\w{20,}|\btvly-[\w-]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_\w{20,}|\bglpat-[\w-]{16,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[\w-]{30,}|\bya29\.[\w-]{20,}|\bGOCSPX-[\w-]{16,}/g,
  /\bxox[abeoprs]-[\w-]{10,}/g,
  /\b\d{8,12}:AA[\w-]{30,}/g,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g,
];

// The words that announce a secret, a little room ("de mon compte Netflix"), then the sign
// or the verb that gives it.
const ROOM = "(?:\\s+[^\\n:=,.;!?]{1,40}?)?";
const GIVES = "\\s*(?:[:=→]|\\s(?:est|c['’ ]?est|is|sera|vaut)(?=\\s))\\s*(?:est\\s+)?";
const OPEN = "[\"'«“`]?\\s*";

const PASSWORD = "(?:mots?\\s+de\\s+passe|mdp|password|passwd|passphrase|phrase\\s+secr[èe]te|cl[ée]s?\\s+(?:api|secr[èe]tes?|priv[ée]es?|wi-?fi|wpa2?|wep)|api\\s*key|secret\\s*key|access\\s*key|client\\s+secret|jeton|token)";
const DIGITS = "(?:(?:code\\s+)?(?:pin|puk|cvv2?|cvc)|cryptogramme|code\\s+(?:secret|confidentiel|(?:de\\s+)?(?:ma|la|ta|votre)\\s+carte|de\\s+carte)|otp)";

/** "mot de passe : azerty", "mon mot de passe est Ab12!". A sentence about passwords is not one. */
const NAMED = new RegExp(`(\\b${PASSWORD}${ROOM}${GIVES}${OPEN})([^\\s"'»”\`]{3,})`, "gi");
/** "code PIN 1234", "cryptogramme : 123". */
const NUMBERED = new RegExp(`(\\b${DIGITS}\\b[^\\d\\n]{0,24}?)(\\d(?:[ -]?\\d){2,7})(?!\\d)`, "gi");
/** "Votre code de vérification est 482913", "utilisez le code 482 913 pour vous connecter". */
const ONCE = /((?:\bcode\b|\bG-)[^\d\n]{0,60}?)(\d{3}[ -]?\d{3,5}|\d{4})(?!\d)/gi;
const REVERSED = /\b(\d{3}[ -]?\d{3,5}|\d{4})(\s+(?:est|is)\s+(?:votre|ton|le|your|the)\b[^.\n]{0,40}?\bcode\b)/gi;
const ONE_TIME = /v[ée]rif|valid|confirm|connex|connect|s[ée]curit[ée]|security|usage unique|one-time|expire|sign.?in|log.?in|authentif|acc[èe]der [àa] (?:votre|ton) compte/i;

/** Long numbers that a bank would accept. */
const CARD = /(?<![\d.,])\d(?:[ -]?\d){12,18}(?![\d])/g;

function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = Number(digits[digits.length - 1 - i]);
    if (i % 2 && (n *= 2) > 9) n -= 9;
    sum += n;
  }
  return sum % 10 === 0 && !/^0+$/.test(digits);
}

/** After "est", an ordinary word may follow: "est trop court". A secret ends the sentence, or does not look like a word. */
function looksSecret(given: string, value: string, after: string): boolean {
  const v = value.replace(/[.,;!?]+$/, "");
  if (v === HIDDEN || v.startsWith("[")) return false;
  if (/[:=→]\s*["'«“`]?\s*$/.test(given) || /["'«“`]\s*$/.test(given)) return true;
  if (/[\d@#$%&*_!?+]/.test(v) || (/[a-z]/.test(v) && /[A-Z]/.test(v.slice(1)))) return true;
  return v.length >= 5 && /^\s*(?:[.,;!?)\n]|$)/.test(`${value.slice(v.length)}${after}`);
}

export function scrub(text: string): string {
  if (!text) return text;
  let out = text;
  for (const shape of SHAPES) out = out.replace(shape, HIDDEN);
  out = out.replace(/\b(Bearer|Basic)\s+[\w.~+/=-]{16,}/g, `$1 ${HIDDEN}`);
  out = out.replace(CARD, (all) => (luhn(all.replace(/\D/g, "")) ? HIDDEN : all));
  out = out.replace(NUMBERED, (_, label: string) => `${label}${HIDDEN}`);
  out = out.replace(NAMED, (all, given: string, value: string, at: number, whole: string) => {
    if (!looksSecret(given, value, whole.slice(at + all.length, at + all.length + 3))) return all;
    return `${given}${HIDDEN}${/[.,;!?]+$/.exec(value)?.[0] ?? ""}`;
  });
  // A number called "code" is a secret only where someone signs in: a door or a postcode may stay.
  if (ONE_TIME.test(out)) {
    const near = (at: number) => ONE_TIME.test(out.slice(Math.max(0, at - 140), at + 160));
    const source = out;
    out = source.replace(ONCE, (all, before: string, _code: string, at: number) => (near(at) && !/postal|promo|barre/i.test(before) ? `${before}${HIDDEN}` : all));
    out = out.replace(REVERSED, (_, _code: string, rest: string) => `${HIDDEN}${rest}`);
  }
  return out;
}

export const hasSecret = (text: string) => scrub(text) !== text;

/** The same, all the way down: arguments and results of tools. */
export function scrubAll<T>(value: T): T {
  if (typeof value === "string") return scrub(value) as T;
  if (Array.isArray(value)) return value.map(scrubAll) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, typeof v === "string" && /^(?:pass|mot_?de_?passe|mdp|secret|token|jeton|pin|cvv|api_?key|authorization)/i.test(k) ? HIDDEN : scrubAll(v)])
    ) as T;
  }
  return value;
}
