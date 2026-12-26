// Everything Delta knows, in one place. Dates written by people are local
// strings ("2026-12-24T08:30"), read in the owner's time zone: a weekly 8:00
// stays at 8:00 all year, whatever happens to the clocks.

import type { ComputerAction, ComputerState } from "./computer";
import type { HealthDays, Topic } from "./health";

export type Day = string; // "YYYY-MM-DD"
export type Local = string; // "YYYY-MM-DDTHH:MM"

// ---------- Owner ----------

export type Gender = "f" | "m";

export interface Voice {
  /** Speaker name sent to Gemini. */
  id: string;
  label: string;
  gender: Gender;
  /** A few French words on how it sounds. */
  style: string;
}

export interface City {
  name: string;
  lat: number;
  lon: number;
  tz: string;
}

/** Colours of Delta's light, and the shapes it can take. */
export const COLOURS = ["glace", "ambre", "rubis", "emeraude", "amethyste", "rose", "platine"] as const;
export type Colour = (typeof COLOURS)[number];
export const SHAPES = ["delta", "orbe", "visage"] as const;
export type Shape = (typeof SHAPES)[number];
export interface Look {
  colour: Colour;
  shape: Shape;
}

export interface Profile {
  born: boolean;
  name: string;
  /** How Delta addresses the owner: "Thomas", "Monsieur", "Patron"… */
  callMe: string;
  tone: "tu" | "vous";
  /** Grammatical agreement: masculine, feminine, or avoided. */
  grammar: "m" | "f" | "n";
  city: City;
  voice: Voice;
  traits: { humour: number; candour: number; brevity: number };
  /** Keep the text of conversations. */
  keepTalks: boolean;
  /** Learn lasting facts from conversations. */
  learn: boolean;
  /** May Delta speak of what Google Health measured? */
  health: boolean;
  /** Can the owner cut Delta off by speaking? Off = better on noisy speakers. */
  bargeIn: boolean;
  sounds: boolean;
  /** Minutes of warning before an appointment, 0 = never. */
  warnBefore: number;
  /** One small step at a time, for a mind that wanders. */
  focus: boolean;
  /** Always French, or the language in which Delta is spoken to. */
  tongue: "fr" | "auto";
  look: Look;
}

// ---------- Agenda ----------

export const REPEATS = ["jamais", "jour", "ouvres", "semaine", "mois", "an"] as const;
export type Repeat = (typeof REPEATS)[number];

export interface AgendaEvent {
  title: string;
  start: Local;
  end: Local | null;
  allDay: boolean;
  place: string;
  notes: string;
  repeat: Repeat;
  /** Days removed from a series. */
  except: Day[];
}

/** "autre": a series whose rule was set elsewhere, and that Delta leaves as it is. */
export type Cadence = Repeat | "autre";

/** One dated appearance of an event, from Delta's agenda or a linked calendar. */
export interface Occurrence {
  id: string;
  title: string;
  start: Local;
  end: Local | null;
  allDay: boolean;
  place: string;
  repeat: Cadence;
  /** Name of the linked calendar, or null for Delta's own agenda. */
  calendar: string | null;
  /** Only for Google Agenda: where to find it, to change it. */
  google?: GoogleRef;
}

export interface GoogleRef {
  calendar: string;
  event: string;
  /** The series this day belongs to. */
  series: string | null;
  /** Can it be changed from here? An invitation, for example, cannot. */
  editable: boolean;
  /** In the account's own calendar: its name goes without saying. */
  main: boolean;
}

/** An event as a form shows it. */
export interface EventDraft {
  title: string;
  start: Local;
  end: Local | null;
  allDay: boolean;
  place: string;
  notes: string;
  repeat: Cadence;
}

export interface Reminder {
  text: string;
  at: Local;
  repeat: Repeat;
  /** Set once the last notification has gone out. */
  sent: string | null;
  /** Backs up a countdown on screen, in case the app is closed by then. */
  timer?: boolean;
}

export interface Calendar {
  name: string;
  url: string;
}

// ---------- Lists, notes, memory ----------

export interface ListItem {
  list: string;
  text: string;
  done: boolean;
  due: Day | null;
}

export interface Note {
  title: string;
  body: string;
}

export interface Fact {
  text: string;
  /** Told by the owner, or picked up by Delta after a conversation. */
  from: "dit" | "appris";
  /** What it said before a later conversation corrected it. */
  was?: string;
}

export const MEMORY_VIEWS = ["faits", "notes", "documents", "conversations"] as const;
export type MemoryView = (typeof MEMORY_VIEWS)[number];

export interface Line {
  who: "moi" | "delta";
  text: string;
}

export interface Talk {
  start: string;
  end: string;
  lines: Line[];
  title: string;
  summary: string;
  /** Has Delta written the title, the summary and the facts? */
  digested: boolean;
}

// ---------- Protocols and connections ----------

export interface Protocol {
  name: string;
  /** "je rentre": said or written, it starts the protocol. */
  phrase?: string;
  /** Secret end of the address that starts it from outside: an automation, a sticker, a button. */
  door?: string | null;
  instruction: string;
  /** "07:15", or null when it only runs on request. */
  time: string | null;
  /** 1 = Monday … 7 = Sunday. */
  days: number[];
  active: boolean;
}

/** What a scheduled protocol produced while nobody was there. */
export interface Brief {
  protocol: string;
  title: string;
  text: string;
  at: string;
  heard: boolean;
}

/** Something Delta keeps an eye on, and speaks about only when it changes. */
export interface Watch {
  /** "le prix de la Switch 2 passe sous 400 euros" */
  what: string;
  /** A page to read instead of searching the web. */
  page: string | null;
  /** Hours between two looks. */
  every: number;
  /** Stops by itself once it has happened. */
  once: boolean;
  active: boolean;
  /** Next look. */
  next: string;
  last: string | null;
  /** What was true at the last look. */
  known: string;
  /** What was announced last, and when. */
  news: string;
  newsAt: string | null;
  failures: number;
}

/** A long search that goes on by itself. */
export interface Quest {
  question: string;
  state: "cherche" | "ecrit" | "fini" | "rate";
  plan: string[];
  found: { question: string; answer: string; sources: Source[] }[];
  /** The note that holds the report. */
  note: string | null;
  summary: string;
  tries: number;
  /** Last sign of life: a search that stopped halfway is taken up again. */
  beat: string;
}

export interface Source {
  title: string;
  url: string;
}

/** A file whose words Delta has read. The file itself stays where it was. */
export interface Paper {
  name: string;
  kind: "pdf" | "texte" | "tableur" | "presentation" | "image" | "page";
  pages: number;
  text: string;
  summary: string;
  /** Where a web page came from. */
  url?: string;
}

/** One thing Delta did, and how it ended. */
export interface Trace {
  tool: string;
  what: string;
  said: string;
  ok: boolean;
  /** Something is no longer as it was. */
  changed: boolean;
  place: Place;
}

/** From where Delta is being talked to. "raccourci": Siri, an automation, a sticker. "seul": nobody is there. */
export const PLACES = ["voix", "ecrit", "telegram", "raccourci", "seul"] as const;
export type Place = (typeof PLACES)[number];

/** Something outside Delta that it can trigger: lights, a scenario, a script… */
export interface Connection {
  name: string;
  description: string;
  url: string;
  method: "GET" | "POST" | "PUT";
  /** JSON or text; {valeur} is replaced by what was asked. */
  body: string;
  /** One header, e.g. "Authorization: Bearer …". */
  header: string;
}

// ---------- What Delta puts on screen ----------

export interface WeatherHour {
  time: string;
  temp: number;
  rain: number;
  sky: Sky;
}
export interface WeatherDay {
  day: Day;
  min: number;
  max: number;
  rain: number;
  sky: Sky;
}
export type Sky = "soleil" | "nuit" | "eclaircies" | "nuages" | "brume" | "pluie" | "averses" | "neige" | "orage";

export interface Weather {
  place: string;
  now: { temp: number; feels: number; wind: number; sky: Sky; words: string };
  hours: WeatherHour[];
  days: WeatherDay[];
  sunrise: string;
  sunset: string;
}

export interface NewsItem {
  title: string;
  source: string;
  url: string;
  at: string;
}

export type PanelBody =
  | { kind: "tableau"; markdown: string }
  | { kind: "agenda"; from: Day; to: Day; items: Occurrence[]; reminders: { text: string; at: Local }[]; silent?: string[] }
  | { kind: "liste"; items: { id: string; text: string; done: boolean; due: Day | null; list: string }[] }
  | { kind: "meteo"; weather: Weather }
  | { kind: "actualites"; items: NewsItem[] }
  | { kind: "fiche"; text: string; image: string | null; url: string }
  | { kind: "courbe"; functions: string[]; min: number; max: number }
  | { kind: "sante"; topic: Topic; from: Day; to: Day; today: Day; days: HealthDays }
  | { kind: "lien"; label: string; url: string; detail: string }
  | { kind: "photo"; src: string }
  | { kind: "web"; markdown: string; sources: Source[]; searches: string[] }
  | { kind: "mails"; mails: MailLine[] }
  | { kind: "mail"; mail: MailLine; body: string; files: string[] }
  | { kind: "brouillon"; held: string; to: string; subject: string; body: string; from: string }
  | { kind: "accord"; held: string; what: string; button: string }
  | { kind: "copie"; text: string }
  | { kind: "coller" }
  | { kind: "ordinateur"; state: ComputerState }
  /** The browser wants a finger for this: here is the button. */
  | { kind: "geste"; why: string; label: string; effect: Effect };

export interface MailLine {
  id: string;
  from: string;
  address: string;
  subject: string;
  at: Local;
  preview: string;
  unread: boolean;
}

export type Panel = { id: string; title: string } & PanelBody;
export type NewPanel = { title: string } & PanelBody;

/** Which side the camera looks at: the owner, the world, or both at once. */
export type Facing = "user" | "environment" | "both";

/** What the device says of itself, so that Delta does not guess. */
export interface DeviceState {
  /** 0 to 100; null when the browser keeps it to itself. */
  battery: number | null;
  charging: boolean;
  /** Loudness of Delta's voice, 0 to 100. */
  volume: number;
  torch: boolean;
  phone: boolean;
  /** The owner has set up a companion in this browser: Delta may act on the computer itself. */
  computer?: boolean;
}

/** Something only the device can do. */
export type Effect =
  | { do: "minuteur"; id: string; name: string; end: number; total: number }
  | { do: "arreter-minuteur"; name: string }
  /** What was waiting for a yes is done: its panel can go. */
  | { do: "regle" }
  /** Hear the owner alone, or anyone. */
  | { do: "ecoute"; only: boolean }
  | { do: "camera"; on: boolean; facing: "user" | "environment" }
  /** The camera takes the whole screen, with what it is good for under the thumb. */
  | { do: "vision"; on: boolean; facing?: Facing }
  /** Keeps what the camera sees, as a file. */
  | { do: "photo" }
  | { do: "torche"; on: boolean }
  | { do: "volume"; to?: number; by?: number }
  | { do: "vibrer" }
  | { do: "plein-ecran"; on: boolean }
  /** A small window that stays above the other applications. */
  | { do: "fenetre"; on: boolean }
  /** An order for the computer itself, carried by its companion. */
  | { do: "ordinateur"; action: ComputerAction; value: string }
  | { do: "effacer" }
  | { do: "page"; path: string }
  /** Something goes on without Delta: say when it is done. */
  | { do: "travail"; id: string; title: string }
  /** Start the conversation again at once, with the new voice. */
  | { do: "relancer" }
  | { do: "terminer" };

export interface ToolResult {
  ok: boolean;
  /** What Delta hears back. */
  message: string;
  panel?: NewPanel;
  effect?: Effect;
  /** The pages on screen show data that has just changed. */
  changed?: boolean;
}

// ---------- Live voice ----------

export interface LiveAttempt {
  label: string;
  model: string;
  /** Slow tools may answer later, with a chosen timing. */
  async: boolean;
  setup: Record<string, unknown>;
}

export interface LiveTicket {
  url: string;
  attempts: LiveAttempt[];
  expires: number;
  /** Tools that work while Delta keeps talking. */
  aside: string[];
  /** Tools that need the owner's own words, whole. */
  guarded: string[];
  /** The conversation sent along with the request is now safe. */
  kept?: boolean;
}

/** Tools that run while Delta keeps talking, and how their answer lands. */
export type Timing = "SILENT" | "WHEN_IDLE" | "INTERRUPT";
