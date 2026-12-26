import { entities } from "./text";
import { Archive } from "./zip";

// The words of a Word, Excel, PowerPoint or OpenDocument file: headings, lists and tables
// stay recognisable, everything else (fonts, pictures, colours) is left behind.

export interface Reading {
  kind: "texte" | "tableur" | "presentation";
  /** Sheets, slides, or pages when the file tells. */
  pages: number;
  text: string;
}

const attribute = (tag: string, name: string) => new RegExp(`(?:^|\\s)(?:[\\w]+:)?${name}="([^"]*)"`).exec(tag)?.[1] ?? "";
const tidy = (s: string) => s.replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const number = (path: string) => Number(/(\d+)\.xml$/.exec(path)?.[1] ?? 0);

/** What a relations file says: "rId3" → "worksheets/sheet1.xml". */
async function relations(zip: Archive, path: string): Promise<Map<string, string>> {
  const xml = (await zip.text(path)) ?? "";
  return new Map([...xml.matchAll(/<Relationship\s([^>]*)>/g)].map(([, tag]) => [attribute(tag, "Id"), attribute(tag, "Target").replace(/^\//, "")]));
}

// ---------- Word ----------

function wordParagraph(xml: string): string {
  let out = "";
  for (const [, tag, words] of xml.matchAll(/<w:(tab|br|cr|noBreakHyphen)\b[^>]*\/>|<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)) {
    out += tag === "tab" ? " " : tag === "noBreakHyphen" ? "-" : tag ? "\n" : entities(words ?? "");
  }
  const text = tidy(out);
  if (!text) return "";
  const style = /<w:pStyle\s[^>]*w:val="([^"]+)"/.exec(xml)?.[1] ?? "";
  if (/^(?:heading|titre|title|berschrift)/i.test(style)) return `## ${text}`;
  return /<w:numPr\b/.test(xml) || /^(?:list|puce)/i.test(style) ? `- ${text}` : text;
}

/** Tables hold paragraphs, and sometimes other tables: walk through them in order. */
function wordBody(xml: string): string {
  const out: string[] = [];
  let depth = 0;
  let row: string[] | null = null;
  let cell: string[] = [];
  const marks = /<w:tbl[ >]|<\/w:tbl>|<w:tr[ >]|<\/w:tr>|<w:tc[ >]|<\/w:tc>|<w:p(?:\s[^>]*)?\/>|<w:p[ >][\s\S]*?<\/w:p>/g;
  for (const [m] of xml.matchAll(marks)) {
    if (m.startsWith("<w:tbl")) depth++;
    else if (m === "</w:tbl>") {
      if (--depth === 0) out.push("");
    } else if (depth > 1 && !m.startsWith("<w:p")) continue;
    else if (m.startsWith("<w:tr")) row = [];
    else if (m === "</w:tr>") {
      if (row?.some(Boolean)) out.push(row.join(" | "));
      row = null;
    } else if (m.startsWith("<w:tc")) cell = [];
    else if (m === "</w:tc>") row?.push(cell.join(" ").replace(/\s+/g, " "));
    else {
      const text = wordParagraph(m);
      if (!depth) out.push(text);
      else if (text) cell.push(text.replace(/^(?:## |- )/, ""));
    }
  }
  return tidy(out.map((x, i) => (x.startsWith("- ") && out[i + 1]?.startsWith("- ") ? x : / \| /.test(x) && / \| /.test(out[i + 1] ?? "") ? x : `${x}\n`)).join("\n"));
}

async function word(zip: Archive): Promise<Reading> {
  const body = (await zip.text("word/document.xml")) ?? "";
  const notes = (await zip.text("word/footnotes.xml")) ?? "";
  const extra = wordBody(notes);
  const pages = Number(/<Pages>(\d+)<\/Pages>/.exec((await zip.text("docProps/app.xml")) ?? "")?.[1] ?? 0);
  return { kind: "texte", pages, text: `${wordBody(body)}${extra ? `\n\n## Notes\n${extra}` : ""}` };
}

// ---------- Excel ----------

/** Formats 14 to 22 and 45 to 47 are dates and times; the others say so with their letters. */
function dateStyles(xml: string): boolean[] {
  const own = new Map([...xml.matchAll(/<numFmt\s([^>]*)\/?>/g)].map(([, t]) => [Number(attribute(t, "numFmtId")), entities(attribute(t, "formatCode"))]));
  const cells = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? "";
  return [...cells.matchAll(/<xf\s([^>]*?)\/?>/g)].map(([, t]) => {
    const id = Number(attribute(t, "numFmtId"));
    if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47)) return true;
    return /[ymdhs]/i.test((own.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""));
  });
}

function excelDate(n: number, since1904: boolean): string {
  // Day 60 of 1900 never existed: Excel counts it all the same.
  const days = since1904 ? n + 1462 : n < 60 ? n + 1 : n;
  const at = new Date(Math.round((days - 25569) * 86400) * 1000);
  if (Number.isNaN(at.getTime())) return String(n);
  const iso = at.toISOString();
  if (n < 1) return iso.slice(11, 16);
  return n % 1 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

const column = (ref: string) => [...(/^[A-Z]+/.exec(ref)?.[0] ?? "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const inner = (xml: string) => entities([...xml.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => m[1]).join(""));

async function excel(zip: Archive): Promise<Reading> {
  const book = (await zip.text("xl/workbook.xml")) ?? "";
  const links = await relations(zip, "xl/_rels/workbook.xml.rels");
  const strings = [...((await zip.text("xl/sharedStrings.xml")) ?? "").matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => inner((m[1] ?? "").replace(/<rPh[\s\S]*?<\/rPh>/g, "")));
  const dates = dateStyles((await zip.text("xl/styles.xml")) ?? "");
  const since1904 = /<workbookPr[^>]*date1904="(?:1|true)"/.test(book);
  const sheets: string[] = [];
  for (const [, tag] of book.matchAll(/<sheet\s([^>]*)\/?>/g)) {
    const target = links.get(attribute(tag, "id")) ?? "";
    const xml = await zip.text(target.startsWith("xl/") ? target : `xl/${target}`);
    if (!xml) continue;
    const rows: string[] = [];
    for (const [, cells] of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const line: string[] = [];
      for (const [, t, body = ""] of cells.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = attribute(t, "t");
        const raw = /<v>([^<]*)<\/v>/.exec(body)?.[1] ?? "";
        const value =
          type === "s" ? (strings[Number(raw)] ?? "")
          : type === "inlineStr" ? inner(body)
          : type === "b" ? (raw === "1" ? "vrai" : "faux")
          : raw && (!type || type === "n") && dates[Number(attribute(t, "s") || -1)] ? excelDate(Number(raw), since1904)
          : /^-?\d+\.\d{6,}(?:E.*)?$/.test(raw) ? String(Number(Number(raw).toPrecision(12)))
          : entities(raw);
        const at = column(attribute(t, "r"));
        line[at >= 0 && at < 500 ? at : line.length] = value.replace(/\s+/g, " ").trim();
      }
      if (line.some(Boolean)) rows.push(Array.from(line, (x) => x ?? "").join(" | "));
    }
    if (rows.length) sheets.push(`## Feuille ${entities(attribute(tag, "name"))}\n${rows.join("\n")}`);
  }
  return { kind: "tableur", pages: sheets.length, text: sheets.join("\n\n") };
}

// ---------- PowerPoint ----------

const slideText = (xml: string) =>
  [...xml.replace(/<a:fld\b[\s\S]*?<\/a:fld>/g, "").matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)]
    .map(([, p]) => entities([...p.matchAll(/<a:t>([^<]*)<\/a:t>|<a:br\b/g)].map((m) => m[1] ?? " ").join("")).trim())
    .filter(Boolean)
    .join("\n");

async function powerpoint(zip: Archive): Promise<Reading> {
  const slides = zip.names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => number(a) - number(b));
  // The files are numbered as they were created: the presentation knows their real order.
  const links = await relations(zip, "ppt/_rels/presentation.xml.rels");
  const order = [...((await zip.text("ppt/presentation.xml")) ?? "").matchAll(/<p:sldId\s([^>]*)\/?>/g)].flatMap(([, t]) => {
    const target = links.get(/r:id="([^"]+)"/.exec(t)?.[1] ?? "");
    return target ? [`ppt/${target.replace(/^ppt\//, "")}`] : [];
  });
  const sorted = order.length === slides.length ? order : slides;
  const parts: string[] = [];
  for (const [i, path] of sorted.entries()) {
    const said = slideText((await zip.text(path)) ?? "");
    const notes = [...(await relations(zip, path.replace("slides/", "slides/_rels/") + ".rels")).values()].find((t) => /notesSlide/.test(t));
    const spoken = notes ? slideText((await zip.text(`ppt/${notes.replace(/^\.\.\//, "")}`)) ?? "").replace(/(?:^|\n)\d+$/, "") : "";
    parts.push(`## Diapositive ${i + 1}\n${said}${spoken.trim() ? `\nCommentaires : ${spoken.trim()}` : ""}`);
  }
  return { kind: "presentation", pages: sorted.length, text: parts.join("\n\n") };
}

// ---------- OpenDocument ----------

async function openDocument(zip: Archive): Promise<Reading> {
  const type = (await zip.text("mimetype")) ?? "";
  const xml = ((await zip.text("content.xml")) ?? "").replace(/<office:annotation[\s\S]*?<\/office:annotation>|<text:page-number\b[\s\S]*?<\/text:page-number>/g, "");
  const kind = /spreadsheet/.test(type) ? "tableur" : /presentation/.test(type) ? "presentation" : "texte";
  let pages = 0;
  const text = xml
    .replace(/[\s\S]*?<office:body>/, "")
    .replace(/<text:(?:s|tab)\b[^>]*\/>/g, " ")
    .replace(/<text:line-break\/>/g, "\n")
    .replace(/<table:table\s([^>]*)>/g, (_, t: string) => (kind === "tableur" ? (pages++, `\n\n## Feuille ${attribute(t, "name")}\n`) : "\n"))
    .replace(/<draw:page\s[^>]*>/g, () => `\n\n## Diapositive ${++pages}\n`)
    .replace(/<\/text:p>\s*(?=<\/table:table-cell>)/g, "")
    .replace(/<\/table:table-cell>|<table:table-cell[^>]*\/>/g, " | ")
    .replace(/<\/table:table-row>/g, "\n")
    .replace(/<text:h\b[^>]*>/g, "\n\n## ")
    .replace(/<text:list-item\b[^>]*>/g, "\n- ")
    .replace(/<\/text:(?:p|h)>/g, "\n")
    .replace(/<[^>]+>/g, "");
  return { kind, pages, text: tidy(entities(text).replace(/(?: \| ?)+(?=\n|$)/g, "").replace(/^- \n+/gm, "- ")) };
}

/** Null when this archive is not an office file. */
export async function readOffice(data: ArrayBuffer): Promise<Reading | null> {
  const zip = new Archive(data);
  const names = new Set(zip.names);
  if (names.has("word/document.xml")) return word(zip);
  if (names.has("xl/workbook.xml")) return excel(zip);
  if (names.has("ppt/presentation.xml")) return powerpoint(zip);
  if (names.has("content.xml") && names.has("mimetype")) return openDocument(zip);
  return null;
}
