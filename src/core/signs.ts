// Signs made with the hand in front of the camera. A sign must be steady, then held: a hand
// that only passes by means nothing.

export const SIGNS = ["paume", "index", "victoire"] as const;
export type Sign = (typeof SIGNS)[number];

/** The names MediaPipe gives them. */
const NAMES: Record<string, Sign> = { Open_Palm: "paume", Pointing_Up: "index", Victory: "victoire" };

const SURE = 0.6;
/** Share of the picture's height: someone in the background does not give orders. */
const NEAR = 0.16;
const WINDOW = 6;
const ENOUGH = 4;

export interface Hand {
  points: { x: number; y: number }[];
  name: string;
  score: number;
}

export const isNear = (h: Hand) => {
  const y = h.points.map((p) => p.y);
  return Math.max(...y) - Math.min(...y) > NEAR;
};

/** The sign seen in most of the last pictures. */
export class Steady {
  private seen: (Sign | null)[] = [];

  push(hands: Hand[]): Sign | null {
    const best = hands.filter(isNear).reduce<Hand | null>((a, h) => (!a || h.score > a.score ? h : a), null);
    this.seen.push((best && best.score >= SURE && NAMES[best.name]) || null);
    if (this.seen.length > WINDOW) this.seen.shift();
    return SIGNS.find((s) => this.seen.filter((x) => x === s).length >= ENOUGH) ?? null;
  }
}

/** How long each sign must be held. */
export const HOLD: Record<Sign, number> = { paume: 600, index: 900, victoire: 900 };
/** After an order, the hand has time to come down. */
const REST = 1800;

export class Hold {
  private since: { sign: Sign; at: number } | null = null;
  private rest = 0;

  /** `share` fills up from 0 to 1; `done` is given once, when it is full. An open palm only stops what is going on. */
  update(sign: Sign | null, now: number, busy: boolean): { sign: Sign; share: number; done: boolean } | null {
    const usable = sign && now >= this.rest && (sign === "paume") === busy;
    if (!usable) {
      this.since = null;
      return null;
    }
    if (this.since?.sign !== sign) this.since = { sign, at: now };
    const share = Math.min(1, (now - this.since.at) / HOLD[sign]);
    if (share < 1) return { sign, share, done: false };
    this.since = null;
    this.rest = now + REST;
    return { sign, share: 1, done: true };
  }
}

/** The everyday objects the small model knows, in French. People are left out: they are not things. */
export const THINGS: Record<string, string> = {
  bicycle: "vélo", car: "voiture", motorcycle: "moto", airplane: "avion", bus: "bus", train: "train", truck: "camion", boat: "bateau",
  "traffic light": "feu tricolore", "fire hydrant": "bouche d'incendie", "stop sign": "panneau stop", "parking meter": "parcmètre", bench: "banc",
  bird: "oiseau", cat: "chat", dog: "chien", horse: "cheval", sheep: "mouton", cow: "vache", elephant: "éléphant", bear: "ours", zebra: "zèbre", giraffe: "girafe",
  backpack: "sac à dos", umbrella: "parapluie", handbag: "sac à main", tie: "cravate", suitcase: "valise", frisbee: "frisbee", skis: "skis", snowboard: "snowboard",
  "sports ball": "ballon", kite: "cerf-volant", "baseball bat": "batte", "baseball glove": "gant de baseball", skateboard: "skateboard", surfboard: "planche de surf",
  "tennis racket": "raquette", bottle: "bouteille", "wine glass": "verre à vin", cup: "tasse", fork: "fourchette", knife: "couteau", spoon: "cuillère", bowl: "bol",
  banana: "banane", apple: "pomme", sandwich: "sandwich", orange: "orange", broccoli: "brocoli", carrot: "carotte", "hot dog": "hot-dog", pizza: "pizza", donut: "donut", cake: "gâteau",
  chair: "chaise", couch: "canapé", "potted plant": "plante", bed: "lit", "dining table": "table", toilet: "toilettes", tv: "écran", laptop: "ordinateur", mouse: "souris",
  remote: "télécommande", keyboard: "clavier", "cell phone": "téléphone", microwave: "micro-ondes", oven: "four", toaster: "grille-pain", sink: "évier", refrigerator: "réfrigérateur",
  book: "livre", clock: "horloge", vase: "vase", scissors: "ciseaux", "teddy bear": "peluche", "hair drier": "sèche-cheveux", toothbrush: "brosse à dents",
};

export interface Thing {
  label: string;
  /** Shares of the picture. */
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
}

/** What is being shown: big, sure, but not the whole scene, and seen twice in a row or so. */
export class Shown {
  private seen: string[] = [];

  push(things: Thing[]): Thing | null {
    const best = things
      .filter((t) => t.score >= 0.5 && t.w * t.h < 0.6 && t.label in THINGS)
      .sort((a, b) => b.score * b.w * b.h - a.score * a.w * a.h)[0];
    this.seen.push(best?.label ?? "");
    if (this.seen.length > 3) this.seen.shift();
    return best && this.seen.filter((l) => l === best.label).length >= 2 ? best : null;
  }
}
